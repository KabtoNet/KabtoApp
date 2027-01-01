// store.js: everything the app remembers, in this browser only.
//
// Chats:    IndexedDB, two stores written in one transaction: "chats" (full) and "heads" (sidebar rows).
//           A chat that cannot be written stays in `pending` (memory) and is retried on the next save.
// Projects: IndexedDB, store "projects". A chat names its project.
// Settings: localStorage, checked field by field on every read, so a second tab is always seen.
// Connections: every model server the person has set up is kept in the settings, so switching needs no typing.
// API keys: sessionStorage and memory, one for each connection. Never in IndexedDB, localStorage, the export, an error or the console.
//
// saveChat() resolves to {id,title,skill,createdAt,updatedAt,persisted}. persisted:false means
// "kept in memory, lost when this tab closes": tell the user.
// Refused input throws an Error with a .code:
//   'bad-provider' | 'bad-url' | 'insecure-url' | 'bad-model' | 'bad-key' | 'bad-chat' | 'storage'

import { TABLE, isBridge, isFixed } from './providers.js';
import { cleanResult, cleanTables } from './table-tool.js';

const DB_NAME = 'kabto';
const STORES = ['chats', 'heads', 'projects'];
const SETTINGS_KEY = 'kabto.settings';
const OPEN_TIMEOUT = 4000;
const OPEN_RETRY = 10000;
const MAX_CONTENT = 2_000_000;
const DAY = 86_400_000;

// The model that runs inside this page is the default: nothing to install, no address.
const FIRST_PROVIDER = 'browser';
const BASE_URLS = Object.fromEntries(TABLE.map((p) => [p.id, p.base]));
const MAX_SAVED = 20;
const DEFAULT_RPC = 'https://rpc.xlayer.tech';
const ROLES = ['user', 'assistant', 'token', 'tool', 'summary', 'launch']; // launch: the place of a launch in a chat. What it says is kept by launch-view.js
const MAX_CALLS = 16;
const STATES = ['ok', 'flag', 'note', 'unknown'];

function fail(code, message) {
  const e = new Error(message);
  e.name = 'StoreError';
  e.code = code;
  return e;
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isId = (v) => typeof v === 'string' && /^[\w-]{1,128}$/.test(v);
const time = (v) => (Number.isFinite(v) && v > 0 && v < 8.64e15 ? v : 0);

export function newId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // randomUUID is missing on plain-http pages.
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}

/* ---------- checking chats ---------- */

// A plain copy that both IndexedDB and JSON accept.
function plain(v, depth = 0) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'bigint') return v.toString();
  if (typeof v !== 'object' || depth > 12) return undefined;
  if (Array.isArray(v)) return v.map((x) => plain(x, depth + 1) ?? null);
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    const c = plain(x, depth + 1);
    if (c !== undefined && k !== '__proto__') out[k] = c;
  }
  return out;
}

// What is drawn later as it is: an object in the place of a word would stop the drawing of the whole chat.
const flat = (v, kinds = ['string', 'boolean', 'number']) => Object.fromEntries(Object.entries(v).filter(([, x]) => x === null || kinds.includes(typeof x)));

function cleanReport(v) {
  if (!isObject(v) || typeof v.address !== 'string') return undefined;
  const r = flat(plain(v));
  if (Array.isArray(v.facts)) r.facts = v.facts.slice(0, 20).filter((f) => Array.isArray(f) && typeof f[0] === 'string').map(([a, b, code]) => [a.slice(0, 60), typeof b === 'string' ? b.slice(0, 200) : null, ...(Array.isArray(code) ? [plain(code)] : [])]);
  if (Array.isArray(v.say)) r.say = plain(v.say); // the same as codes, for another language: see report-words.js
  for (const k of ['name', 'symbol']) if (typeof r[k] !== 'string') r[k] = null;
  r.checks = (Array.isArray(v.checks) ? plain(v.checks) : []).filter(isObject).map((c) => ({
    ...c,
    id: String(c.id ?? ''),
    title: String(c.title ?? ''),
    text: String(c.text ?? ''),
    state: STATES.includes(c.state) ? c.state : 'unknown',
  }));
  return r;
}

// Fields of a chat or a message that this version does not know were written by a newer one. They are not used here, but stay
// with it as `later`, and a version that knows them puts them back. When writing, only `later` counts: what else is on a
// message then is of this page alone.
const CHAT = new Set('id title skill updatedAt pinned project library pages createdAt messages unknown later'.split(' '));
const MESSAGE = new Set('id role content ts launch model skill calls keep callId name isError state call page error stopped files images lost library web sources read learned remembered without words how next reviewOf ms tokens about missed work table n alts report holders flows before later'.split(' '));
/** Gives [v with what is known again, what is still not known or null]. */
function sinceLater(v, known, strict) {
  const back = {}, later = {};
  let size = 0;
  const put = (k, x) => {
    if (x === undefined || !/^[A-Za-z]\w{0,39}$/.test(k) || (size += JSON.stringify(x).length) > 200_000) return;
    later[k] = x;
  };
  for (const [k, x] of Object.entries(isObject(v.later) ? v.later : {})) if (!known.has(k)) put(k, plain(x)); else if (k !== 'later' && !Object.hasOwn(v, k)) back[k] = x;
  if (!strict) for (const [k, x] of Object.entries(v)) if (!known.has(k)) put(k, plain(x));
  return [Object.keys(back).length ? { ...v, ...back } : v, Object.keys(later).length ? later : null];
}

// strict (writing): a message we would lose is an error. Otherwise (reading): skip it, keep the rest.
function cleanMessage(raw, strict) {
  const [m, later] = isObject(raw) ? sinceLater(raw, MESSAGE, strict) : [raw];
  const content = isObject(m) ? (m.content ?? (strict ? '' : undefined)) : undefined;
  if (typeof content !== 'string' || !ROLES.includes(m.role)) {
    if (strict) throw fail('bad-chat', 'A message has no valid role or content.');
    return null;
  }
  if (strict && content.length > MAX_CONTENT) throw fail('bad-chat', 'A message is too long to save.');
  const out = { id: isId(m.id) ? m.id : newId(), role: m.role, content, ts: time(m.ts) || (strict ? Date.now() : 0) };
  if (m.role === 'launch') out.launch = String(m.launch ?? '').slice(0, 60);
  if (typeof m.model === 'string') out.model = m.model.slice(0, 300);
  if (isObject(m.skill) && typeof m.skill.name === 'string') out.skill = { id: String(m.skill.id ?? ''), name: m.skill.name.slice(0, 200), auto: m.skill.auto === true };
  // An answer that asks for tools, and what came back. A 'tool' message without its call is of no use.
  if (m.role === 'assistant' && Array.isArray(m.calls) && m.calls.length) {
    out.calls = m.calls.slice(0, MAX_CALLS).filter((c) => isObject(c) && typeof c.id === 'string').map((c) => plain(c));
    if (isObject(m.keep)) out.keep = plain(m.keep);
  }
  if (m.role === 'tool') {
    if (typeof m.callId !== 'string') return null;
    Object.assign(out, { callId: m.callId, name: String(m.name ?? ''), isError: m.isError === true, state: String(m.state ?? 'done') });
    if (isObject(m.call)) out.call = flat(m.call, ['string', 'boolean']);
    if (isWeb(m.page)) out.page = m.page; // of the web, in chat.pages
  }
  if (m.error) {
    const error = isObject(m.error) ? { ...flat(m.error), ...(isObject(m.error.at) ? { at: flat(m.error.at) } : {}) } : plain(m.error);
    if (error !== undefined) out.error = strict ? withoutKey(error) : error; // services can echo a key in an error
  }
  if (m.stopped) out.stopped = ['length', 'repeat'].includes(m.stopped) ? m.stopped : true; // 'length': a good answer, cut by the model's limit. 'repeat': cut here, because it went round in a circle
  // The text of attached files stays with the question, the passages that were used with the answer.
  const strings = (o, max) => isObject(o) && typeof o.text === 'string' && { at: String(o.at ?? '').slice(0, 80), text: o.text.slice(0, max) };
  if (m.role === 'user' && Array.isArray(m.files)) {
    const files = m.files.slice(0, 10).filter((f) => isObject(f) && Array.isArray(f.parts)).map((f) => ({ name: String(f.name ?? 'file').slice(0, 120), parts: f.parts.slice(0, 2000).map((p) => strings(p, 2_000_000)).filter(Boolean), ...(Array.isArray(f.tables) ? { tables: cleanTables(f.tables) } : {}) }));
    if (files.length) out.files = files;
  }
  // Pictures are kept as small JPEG files inside the message. Nothing but such a picture gets through.
  if ((m.role === 'user' || m.role === 'assistant') && Array.isArray(m.images)) { // of an answer: a picture that ChatGPT made, from an export
    const images = m.images.slice(0, 10).filter((p) => isObject(p) && typeof p.url === 'string' && p.url.length < 3_000_000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(p.url)).map((p) => ({ name: String(p.name ?? 'picture').slice(0, 120), url: p.url, w: +p.w || 0, h: +p.h || 0 }));
    if (images.length) out.images = images;
  }
  // Pictures and files that an export of ChatGPT or Claude names and does not hold: only their names, see import-chats.js.
  if ((m.role === 'user' || m.role === 'assistant') && Array.isArray(m.lost)) {
    const lost = m.lost.slice(0, 20).filter(isObject).map((f) => ({ name: String(f.name ?? '').slice(0, 120), picture: f.picture === true }));
    if (lost.length) out.lost = lost;
  }
  // What an extension sent. extensions.js looked at these already; an imported file may hold anything.
  if (m.role === 'tool' && Array.isArray(m.images)) {
    const images = m.images.slice(0, 4).filter((p) => isObject(p) && typeof p.url === 'string' && p.url.length < 3_000_000 && /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(p.url)).map((p) => ({ url: p.url }));
    if (images.length) out.images = images;
  }
  const library = cleanLibrary(m.library), web = m.role === 'assistant' && m.web === true; // web: its numbers are passages of pages
  if (web) out.web = true;
  if (library && (m.role === 'user' || m.role === 'assistant')) out.library = library;
  // An answer from the library names its passages by their number, so none may be left out.
  if (m.role === 'assistant' && Array.isArray(m.sources)) out.sources = m.sources.slice(0, web ? 140 : library ? 40 : 3).filter((s) => strings(s, 1)).map((s) => ({ file: String(s.file ?? '').slice(0, 120), ...strings(s, 2000), ...(isId(s.doc) && Number.isSafeInteger(s.p) ? { doc: s.doc, p: s.p } : {}), ...(isWeb(s.url) ? { url: s.url } : {}) }));
  if (m.role === 'assistant' && isObject(m.read)) out.read = { n: +m.read.n || 0, all: +m.read.all || 0, found: m.read.found !== false };
  if (m.role === 'assistant' && Number.isSafeInteger(m.learned) && m.learned > 0) out.learned = Math.min(m.learned, 9);
  if (m.role === 'assistant' && Number.isSafeInteger(m.remembered) && m.remembered > 0) out.remembered = Math.min(m.remembered, 9); // notes from memory
  if (m.role === 'assistant' && typeof m.without === 'string' && m.without) out.without = m.without.slice(0, 80); // the collection that had nothing about the question
  if (m.role === 'assistant' && Array.isArray(m.words)) { const words = m.words.filter((t) => typeof t === 'string' && t.trim()).slice(0, 8).map((t) => t.slice(0, 40)); if (words.length) out.words = words; } // search words of the model, see search-words.js
  if (m.role === 'assistant' && ['shorter', 'longer', 'simpler'].includes(m.how)) out.how = m.how; // asked for in the menu beside "Try again"
  if (m.role === 'assistant' && Array.isArray(m.next)) { const next = m.next.filter((t) => typeof t === 'string' && t.trim()).slice(0, 3).map((t) => t.slice(0, 160)); if (next.length) out.next = next; }
  if (isId(m.reviewOf)) out.reviewOf = m.reviewOf; // this answer checks that one
  // How long the answer took, its tokens (`about`: counted here, not by the server), and how many messages did not fit.
  for (const k of ['ms', 'tokens', 'missed']) if (m.role === 'assistant' && Number.isFinite(m[k]) && m[k] > 0) out[k] = Math.round(m[k]);
  if (out.tokens && m.about) out.about = true;
  // The line above the answer: what it did and how long that took, see worked.js.
  if (m.role === 'assistant' && isObject(m.work) && Array.isArray(m.work.steps)) out.work = cleanWork(m.work);
  if (m.role === 'assistant' && m.table) { const table = cleanResult(m.table); if (table) out.table = table; } // what Kabto worked out by itself, see tables-ask.js
  if (m.role === 'summary') out.n = Math.max(0, Math.round(+m.n) || 0); // the messages above it that it stands for
  const alts = cleanAlts(m.alts, strict);
  if (alts) out.alts = alts;
  const report = cleanReport(m.report);
  if (report) out.report = report;
  for (const k of ['holders', 'flows', 'before']) if (report && isObject(m[k])) { const text = JSON.stringify(m[k]); if (text.length < 20_000) out[k] = JSON.parse(text); }
  if (later) out.later = later;
  return out;
}

const count = (v) => (Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
const WORK = ['start', 'think', 'write', 'library', 'files', 'connect', 'tool', 'ask'];
const cleanWork = (w) => ({
  ms: count(w.ms), ...(count(w.tokens) ? { tokens: count(w.tokens), about: w.about === true } : {}), ...(w.stopped === true ? { stopped: true } : {}),
  steps: w.steps.slice(0, 200).filter((s) => isObject(s) && WORK.includes(s.k)).map((s) => ({ k: s.k, ms: count(s.ms), ...(typeof s.name === 'string' ? { name: s.name.slice(0, 80) } : {}), ...(Number.isFinite(s.n) ? { n: count(s.n) } : {}) })),
});

// The other versions of a chat from this message on: {at, all}. all[at] is null: that one is in the chat itself. Each other
// one is a list of messages, as they were when a new answer, or an edited question, took their place.
function cleanAlts(v, strict) {
  if (!isObject(v) || !Array.isArray(v.all)) return null;
  const all = [];
  let at = -1;
  v.all.forEach((tail, i) => {
    if (i === v.at && !Array.isArray(tail)) { at = all.push(null) - 1; return; }
    const list = (Array.isArray(tail) ? tail : []).map((m) => cleanMessage(m, strict)).filter(Boolean);
    if (list.length) all.push(list);
  });
  if (at < 0) at = all.push(null) - 1; // damaged: what is in the chat still counts as one
  return all.length > 1 ? { at, all } : null;
}
// The collection of the library that a question searched, see library.js.
const cleanLibrary = (v) => (isObject(v) && isId(v.id) ? { id: v.id, name: String(v.name ?? '').slice(0, 80), ...(v.anyway === true ? { anyway: true } : {}) } : null);

const isWeb = (v) => typeof v === 'string' && v.length <= 6000 && /^https?:\/\/[^\s"<>]+$/.test(v);
// The pages of the web that were read in this chat, see web-tools.js. Only text, and not more than it may be.
export function cleanPages(v) {
  let left = 700_000;
  return (Array.isArray(v) ? v : []).slice(-60).filter((p) => isObject(p) && isWeb(p.url)).reverse().map((p) => {
    const text = typeof p.text === 'string' && p.text.length <= Math.min(left, 130_000) ? p.text : '';
    left -= text.length;
    const links = (Array.isArray(p.links) ? p.links : []).slice(0, 150).filter((l) => isObject(l) && isWeb(l.url)).map((l) => ({ text: String(l.text ?? '').slice(0, 120), url: l.url }));
    return { url: p.url, ...(isWeb(p.from) ? { from: p.from } : {}), title: String(p.title ?? '').slice(0, 300), text, links, at: time(p.at), cut: p.cut === true, by: String(p.by ?? '').slice(0, 20) };
  }).reverse();
}

function cleanHead(v) {
  if (!isObject(v) || !isId(v.id)) return null;
  return {
    id: v.id,
    title: typeof v.title === 'string' ? v.title.slice(0, 200) : '',
    skill: typeof v.skill === 'string' ? v.skill : '',
    updatedAt: time(v.updatedAt),
    pinned: v.pinned === true,
    ...(isId(v.project) ? { project: v.project } : {}),
  };
}

function cleanChat(raw, strict = false) {
  if (!cleanHead(raw)) return null;
  const [v, later] = sinceLater(raw, CHAT, strict), head = cleanHead(v);
  if (strict && v.messages != null && !Array.isArray(v.messages)) throw fail('bad-chat', 'messages must be a list.');
  const { messages, unknown } = sortOut(v, strict);
  const { id, title, skill, updatedAt, pinned, project } = head;
  const library = cleanLibrary(v.library), pages = cleanPages(v.pages);
  return { id, title, skill, pinned, ...(project ? { project } : {}), ...(library ? { library } : {}), ...(pages.length ? { pages } : {}), createdAt: time(v.createdAt) || updatedAt, updatedAt, messages, ...(unknown.length ? { unknown } : {}), ...(later ? { later } : {}) };
}

// A message of a kind that this version does not know was written by a newer one: another tab, or before somebody went back to
// an older app. It is not shown, but it stays with the chat as {after: the id before it, m}, and comes back when it is known.
function sortOut(v, strict) {
  const messages = [], unknown = [];
  const aside = (m, after) => {
    if (!isObject(m) || typeof m.role !== 'string' || ROLES.includes(m.role) || unknown.length >= 200) return;
    const copy = plain(m);
    if (JSON.stringify(copy).length < MAX_CONTENT) unknown.push({ after, m: copy });
  };
  for (const m of Array.isArray(v.messages) ? v.messages : []) {
    const ok = !strict && isObject(m) && !ROLES.includes(m.role) ? null : cleanMessage(m, strict);
    if (ok) messages.push(ok); else aside(m, messages.at(-1)?.id ?? null);
  }
  for (const o of Array.isArray(v.unknown) ? v.unknown.filter(isObject) : []) {
    const ok = isObject(o.m) && ROLES.includes(o.m.role) ? cleanMessage(o.m, false) : null, after = isId(o.after) ? o.after : null;
    if (!ok) { aside(o.m, after); continue; }
    if (!messages.some((m) => m.id === ok.id)) messages.splice(after === null ? 0 : messages.findIndex((m) => m.id === after) + 1 || messages.length, 0, ok);
  }
  return { messages, unknown };
}

/* ---------- IndexedDB ---------- */

let opening = null; // Promise<IDBDatabase|null>
let retryAt = 0; // on performance.now(): the clock of the computer can be set back
let everOpened = false;
let warned = false;

function warn(e) {
  if (warned) return;
  warned = true;
  console.warn('KABTO: browser storage failed, using memory.', e?.name || 'unknown error');
}

function openOnce(version) {
  return new Promise((resolve, reject) => {
    let late = false;
    const req = indexedDB.open(DB_NAME, version); // may throw: that rejects too
    const timer = setTimeout(() => {
      late = true;
      reject(fail('storage', 'Storage did not open in time.'));
    }, OPEN_TIMEOUT);
    req.onupgradeneeded = () => {
      for (const s of STORES) {
        if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: 'id' });
      }
    };
    req.onerror = (e) => {
      e.preventDefault();
      clearTimeout(timer);
      reject(req.error);
    };
    req.onsuccess = () => {
      clearTimeout(timer);
      if (late) req.result.close();
      else resolve(req.result);
    };
  });
}

function forget(db) {
  db?.close();
  opening = null;
}

// The open database, or null when this browser gives us none.
function open() {
  if (opening) return opening;
  if (performance.now() < retryAt) return Promise.resolve(null);
  opening = (async () => {
    try {
      let db = await openOnce();
      if (!STORES.every((s) => db.objectStoreNames.contains(s))) {
        const next = db.version + 1;
        db.close();
        db = await openOnce(next);
      }
      db.onversionchange = () => forget(db); // never block another tab
      db.onclose = () => { opening = null; };
      everOpened = true;
      return db;
    } catch (e) {
      warn(e);
      opening = null;
      retryAt = performance.now() + OPEN_RETRY;
      return null;
    }
  })();
  return opening;
}

// Runs work(tx) and resolves with its return value once the transaction is on disk.
async function run(mode, work) {
  for (let attempt = 0; ; attempt++) {
    const db = await open();
    if (!db) throw fail('storage', 'Browser storage is not available.');
    let tx;
    try {
      tx = db.transaction(STORES, mode);
    } catch (e) {
      forget(db); // closed under us, by another tab or the browser: open again, once
      if (attempt) throw e;
      continue;
    }
    return new Promise((resolve, reject) => {
      let out;
      tx.oncomplete = () => resolve(out);
      tx.onabort = () => reject(tx.error || fail('storage', 'The write was cancelled.'));
      try {
        out = work(tx);
      } catch (e) {
        reject(e);
        try { tx.abort(); } catch { /* already over */ }
      }
    });
  }
}

// One unreadable record must not cancel the whole transaction.
function read(request, then) {
  request.onsuccess = () => then(request.result);
  request.onerror = (e) => { e.preventDefault(); e.stopPropagation(); then(undefined); };
}

const headOf = ({ id, title, skill, updatedAt, pinned, project }) => ({ id, title, skill, updatedAt, pinned: pinned === true, ...(project ? { project } : {}) });

/* ---------- chats ---------- */

const pending = new Map(); // id -> chat not on disk yet
const newest = (a, b) => (!a || (b && b.updatedAt >= a.updatedAt) ? b || null : a);

// Writes run one after another, so a slow save cannot bring back what a later delete removed.
let queue = Promise.resolve();
function inOrder(job) {
  const p = queue.then(job);
  queue = p.catch(() => {});
  return p;
}

/* ---------- the same chat in two tabs ---------- */

// What this tab last knew of a chat on disk. When the disk has something newer at the next save, another tab wrote it:
// what is new there is put into the chat, never written over.
const bases = new Map(); // id -> {at, title, texts: Map(message id -> its text)}
const gone = new Set();  // deleted in a tab: an answer that comes later does not bring them back
const withVersions = (list) => list.flatMap((m) => [m, ...(m.alts?.all ?? []).flatMap((tail) => (tail ? withVersions(tail) : []))]);

/** Say this when a chat from getChat() is put on the page: from now on it is what this tab works with. */
export function hold(chat) {
  if (pending.has(chat.id)) return;
  gone.delete(chat.id); // it is there again, from a backup
  bases.delete(chat.id);
  bases.set(chat.id, { at: chat.updatedAt, title: chat.title, texts: new Map(withVersions(chat.messages).map((m) => [m.id, m.content])) });
  if (bases.size > 30) bases.delete(bases.keys().next().value);
}

// The messages on disk that this tab never had, or that only the other tab changed: [{after, m}].
// Messages from before they had an id get a new one at every reading: they are never news.
function newsOf(raw, mine, texts) {
  const disk = cleanChat({ ...raw, messages: (Array.isArray(raw?.messages) ? raw.messages : []).filter((m) => isId(m?.id)) })?.messages ?? [];
  const have = new Map(withVersions(mine).map((m) => [m.id, m]));
  return disk.flatMap((m, i) => {
    const own = have.get(m.id), was = texts.get(m.id);
    return (own ? own.content === was && m.content !== was : was === undefined) ? [{ after: disk[i - 1]?.id ?? null, m }] : [];
  });
}

/** Puts such messages into a list: each one after the message it followed, but never between a question and its answer. */
export function weave(list, news) {
  for (const { after, m } of news) {
    const own = list.find((o) => o.id === m.id);
    if (own) { for (const k of Object.keys(own)) delete own[k]; Object.assign(own, m); continue; }
    let at = after === null ? 0 : list.findIndex((o) => o.id === after) + 1 || list.length;
    while (at < list.length && list[at].role !== 'user' && list[at].role !== 'summary') at++;
    list.splice(at, 0, m);
  }
}

// Other tabs hear what was written and deleted here, and drop their memory copy of what was deleted.
let channel = null;
let heard = () => {};
/** f({type, id}): another tab wrote ('save'), renamed or pinned ('change') or deleted ('delete') a chat, or all of them ('clear'). */
export const onOtherTab = (f) => { heard = f; };
try {
  channel = new BroadcastChannel('kabto');
  channel.onmessage = ({ data }) => {
    if (data?.type === 'delete') { pending.delete(data.id); gone.add(data.id); }
    if (data?.type === 'clear') { for (const id of [...bases.keys(), ...pending.keys()]) gone.add(id); forgetAll(); }
    heard(data ?? {});
  };
} catch { /* not available: tabs still share the database */ }
const tell = (msg) => { try { channel?.postMessage(msg); } catch { /* closing */ } };

export async function listChats() {
  const heads = new Map();
  const add = (h) => { if (h) heads.set(h.id, newest(heads.get(h.id), h)); };
  try {
    await run('readonly', (tx) => {
      read(tx.objectStore('heads').getAll(), (rows) => {
        for (const row of rows || []) add(cleanHead(row));
        // A chat whose row is lost or damaged still shows up.
        read(tx.objectStore('chats').getAllKeys(), (keys) => {
          for (const k of keys || []) {
            if (!heads.has(k)) read(tx.objectStore('chats').get(k), (c) => add(cleanHead(c)));
          }
        });
      });
    });
  } catch (e) { warn(e); }
  for (const c of pending.values()) add(headOf(c));
  return [...heads.values()].sort((a, b) => b.pinned - a.pinned || b.updatedAt - a.updatedAt);
}

export async function getChat(id) {
  if (!isId(id)) return null;
  let stored = null, raw;
  try {
    const box = await run('readonly', (tx) => {
      const b = {};
      read(tx.objectStore('chats').get(id), (c) => { b.chat = c; });
      return b;
    });
    raw = box.chat;
    stored = cleanChat(raw);
  } catch (e) { warn(e); }
  const mine = pending.get(id), base = bases.get(id);
  if (mine && stored && base) { // written here while the disk refused, and by another tab on disk
    const both = structuredClone(mine);
    weave(both.messages, newsOf(raw, both.messages, base.texts));
    return both;
  }
  return newest(stored, mine ? structuredClone(mine) : null);
}

// The same export once more, from before pictures came over: they go into the chat that is here, and nothing else changes.
// Only messages of ChatGPT and Claude: their ids are the same every time.
const held = (m) => (m.images?.length ?? 0) + (m.files?.length ?? 0);
function addMedia(old, from) {
  const have = new Map(withVersions(old.messages).map((m) => [m.id, m]));
  let n = 0;
  for (const [i, m] of from.messages.entries()) {
    if (!/^(gpt|claude)-/.test(m.id) || !(m.images || m.files || m.lost)) continue;
    const own = have.get(m.id);
    if (!own) { // only a picture: it was left out then. It goes where it was
      const at = i ? old.messages.findIndex((o) => o.id === from.messages[i - 1].id) + 1 : 0;
      if (!m.content && (at || !i)) { old.messages.splice(at, 0, m); n++; }
      continue;
    }
    const more = held(m) - held(own);
    if (more < 0 || (more === 0 && (own.lost || !m.lost))) continue; // nothing new
    for (const k of ['images', 'files', 'lost']) if (m[k]) own[k] = m[k]; else delete own[k];
    n++;
  }
  return n;
}

// retry: a flush of an old memory copy, or a chat from a file, which must not overwrite a newer one.
// Gives {news, wrote}: what another tab wrote in the meantime, which is in `chat` then and on disk, and whether this was written at
// all. base null: a chat from a file, the newer one stays whole, and only takes the pictures that it lacks.
function put(chat, retry, base = bases.get(chat.id), told = null) {
  let news = [], wrote = false;
  return run('readwrite', (tx) => {
    const write = (old, raw) => {
      if (old && retry && !base && old.updatedAt >= chat.updatedAt) {
        if (addMedia(old, chat)) { tx.objectStore('chats').put(old); tx.objectStore('heads').put(headOf(old)); wrote = true; if (told) told.filled = true; }
        return;
      }
      wrote = true;
      if (base && old && raw) {
        news = newsOf(raw, chat.messages, base.texts);
        weave(chat.messages, news);
        if (chat.title === base.title) chat.title = old.title;
      }
      if (old) chat.pinned = old.pinned || (!!retry && chat.pinned); // only changeChat() pins and unpins: an open copy can be old
      if (old && !retry) { if (old.project) chat.project = old.project; else delete chat.project; } // and only changeChat() moves it to a project or out of one
      if (old && !retry) {
        chat.createdAt = Math.min(chat.createdAt, old.createdAt || chat.createdAt);
        // Keep the order if the clock went back a little; ignore an absurd stored date.
        if (old.updatedAt >= chat.updatedAt && old.updatedAt < chat.updatedAt + DAY) chat.updatedAt = old.updatedAt + 1;
      }
      tx.objectStore('chats').put(chat);
      tx.objectStore('heads').put(headOf(chat));
    };
    read(tx.objectStore('heads').get(chat.id), (row) => {
      const head = cleanHead(row);
      if (head && base?.at === head.updatedAt && base.title === head.title) { write(head); return; } // nobody else wrote: no need to read a chat full of pictures
      read(tx.objectStore('chats').get(chat.id), (raw) => write(cleanChat(raw), raw));
    });
  }).then(() => ({ news, wrote }));
}

/** How many chats are only in the memory of this tab, because the browser refused to write them. */
export const unsaved = () => pending.size;

/** Chats from an export. The newer of two copies stays. Gives how many were added or changed. told.memory: chats the browser refused to keep. */
export async function importChats(list, told = {}) {
  let n = 0;
  for (const raw of Array.isArray(list) ? list.slice(0, 20_000) : []) {
    let chat = null;
    try { chat = cleanChat(raw); } catch { /* damaged beyond reading: the others still come */ }
    if (!chat?.messages.length) continue;
    chat.updatedAt ||= Date.now();
    gone.delete(chat.id);
    // The same copy, or an older one, that is here already is not counted: a file loaded twice adds nothing the second time.
    if (await inOrder(async () => {
      try { const { wrote } = await put(chat, true, null, told); if (pending.get(chat.id)?.updatedAt === chat.updatedAt) pending.delete(chat.id); return wrote; } catch (e) { warn(e); told.memory = (told.memory ?? 0) + 1; pending.set(chat.id, newest(pending.get(chat.id), chat)); return pending.get(chat.id) === chat; }
    })) n++;
  }
  if (n) tell({ type: 'change' });
  return n;
}

/** quiet: a half written answer, which other tabs need not show. `news`: what another tab wrote, for weave(). */
export async function saveChat(input, { quiet = false } = {}) {
  if (!isObject(input)) throw fail('bad-chat', 'saveChat needs a chat.');
  // Copied before the first await: the caller may go on changing its object while an answer streams in.
  const chat = cleanChat({ ...input, id: input.id ?? newId() }, true);
  if (!chat) throw fail('bad-chat', 'The chat id is not valid.');
  chat.updatedAt = Date.now();
  chat.createdAt = time(input.createdAt) || chat.updatedAt;
  const base = bases.get(chat.id); // as it is now: the caller has not seen what a save before this one finds

  return inOrder(async () => {
    if (gone.has(chat.id)) return { ...headOf(chat), createdAt: chat.createdAt, persisted: true, news: [] };
    let news = [];
    const before = pending.get(chat.id);
    if (before) chat.createdAt = Math.min(chat.createdAt, before.createdAt);
    let persisted = true;
    try {
      ({ news } = await put(chat, false, base));
      pending.delete(chat.id);
      hold(chat);
      if (!quiet) tell({ type: 'save', id: chat.id });
    } catch (e) {
      warn(e);
      persisted = false;
      pending.set(chat.id, chat);
    }
    if (persisted) {
      for (const [id, c] of [...pending]) {
        try {
          const { news: more } = await put(c, true);
          pending.delete(id);
          if (!more.length) hold(c); // else the next save finds it again, and tells
        } catch { break; }
      }
    }
    return { ...headOf(chat), createdAt: chat.createdAt, persisted, news };
  });
}

/** Changes the title, the pin or the project ('' takes it out) and nothing else: the chat keeps its messages and its place in time. False: not on disk. */
export function changeChat(id, { title, pinned, project }) {
  const change = (o) => {
    if (typeof title === 'string') o.title = title.slice(0, 200);
    if (typeof pinned === 'boolean') o.pinned = pinned;
    if (isId(project)) o.project = project; else if (project === '') delete o.project;
    return o;
  };
  return inOrder(async () => {
    if (pending.has(id)) change(pending.get(id));
    let found = false;
    try {
      await run('readwrite', (tx) => {
        read(tx.objectStore('chats').get(id), (raw) => {
          if (!cleanHead(raw)) return;
          found = true;
          tx.objectStore('chats').put(change(raw));
          tx.objectStore('heads').put(headOf(cleanHead(raw)));
        });
      });
    } catch (e) { warn(e); return false; }
    if (found) tell({ type: 'change', id });
    return found;
  });
}

/** The words of these chats, for the search: [{id, texts: [{id, text}]}], the second id being the message. One transaction for all. */
export async function chatTexts(ids) {
  const out = [];
  const take = (c) => {
    if (!isObject(c)) return;
    out.push({ id: c.id, texts: (Array.isArray(c.messages) ? c.messages : []).map((m) => ({ id: String(m?.id ?? ''), text: isObject(m) && m.role !== 'tool' && typeof m.content === 'string' ? m.content || (typeof m.report?.summary === 'string' ? m.report.summary : '') : '' })).filter((t) => t.text) });
  };
  try { await run('readonly', (tx) => { for (const id of ids) if (!pending.has(id)) read(tx.objectStore('chats').get(id), take); }); } catch (e) { warn(e); }
  for (const id of ids) if (pending.has(id)) take(pending.get(id));
  return out;
}

/** The messages with a report of this address, out of all chats on this device, also those in other versions of a chat. */
export async function reportsOf(address) {
  const out = [], want = String(address).toLowerCase(), from = (list) => { for (const m of Array.isArray(list) ? list : []) { if (isObject(m?.report) && String(m.report.address).toLowerCase() === want) { const c = cleanMessage(m, false); if (c) out.push(c); } if (Array.isArray(m?.alts?.all)) m.alts.all.forEach(from); } };
  try { await run('readonly', (tx) => { read(tx.objectStore('chats').getAllKeys(), (keys) => { for (const k of keys || []) if (!pending.has(k)) read(tx.objectStore('chats').get(k), (c) => from(c?.messages)); }); }); } catch (e) { warn(e); }
  for (const c of pending.values()) from(c.messages);
  return out;
}

/* ---------- projects ---------- */

export const PROJECT = { name: 80, instructions: 6000, files: 20, chars: 4_000_000 }; // what fits in one

// Two records for each: the project under its id, and the text of its files under "~id", so that the list never reads the files.
const filesKey = (id) => `~${id}`;
function cleanFiles(v) {
  let left = PROJECT.chars;
  return (Array.isArray(v) ? v : []).slice(0, PROJECT.files).filter((f) => isObject(f) && Array.isArray(f.parts)).map((f) => ({
    name: String(f.name ?? 'file').slice(0, 120),
    parts: f.parts.filter((p) => isObject(p) && typeof p.text === 'string').map((p) => { const text = p.text.slice(0, Math.max(0, left)); left -= text.length; return { at: String(p.at ?? '').slice(0, 80), text }; }).filter((p) => p.text),
  })).filter((f) => f.parts.length);
}
const told = (files) => files.map((f) => ({ name: f.name, chars: f.parts.reduce((n, p) => n + p.text.length, 0) }));
function cleanProject(v) {
  if (!isObject(v) || !isId(v.id)) return null;
  const library = cleanLibrary(v.library);
  return {
    id: v.id, name: String(v.name ?? '').replace(/\s+/g, ' ').trim().slice(0, PROJECT.name) || 'Project', instructions: typeof v.instructions === 'string' ? v.instructions.slice(0, PROJECT.instructions) : '',
    ...(library ? { library: { id: library.id, name: library.name } } : {}),
    files: (Array.isArray(v.files) ? v.files : []).slice(0, PROJECT.files).filter(isObject).map((f) => ({ name: String(f.name ?? 'file').slice(0, 120), chars: +f.chars || 0 })),
    createdAt: time(v.createdAt) || Date.now(), updatedAt: time(v.updatedAt) || Date.now(),
  };
}

/** Every project, the one that was changed last on top. Of the files only {name, chars}: projectFiles() has their text. */
export async function listProjects() {
  let rows = [];
  try { await run('readonly', (tx) => { read(tx.objectStore('projects').getAll(IDBKeyRange.upperBound('~', true)), (all) => { rows = all || []; }); }); } catch (e) { warn(e); }
  return rows.map(cleanProject).filter(Boolean).sort((a, b) => b.updatedAt - a.updatedAt);
}
/** [{name, parts: [{at, text}]}], as files.js reads them. */
export async function projectFiles(id) {
  let found;
  try { await run('readonly', (tx) => { read(tx.objectStore('projects').get(filesKey(id)), (o) => { found = o; }); }); } catch (e) { warn(e); }
  return cleanFiles(found?.files);
}

/** files: the text of all its files, when they changed. Throws 'storage' when the browser does not keep it: a project that is gone with the tab is of no use. */
export function saveProject(input, files) {
  const text = files && cleanFiles(withoutKey(files)), project = cleanProject({ ...withoutKey(input), id: input.id ?? newId(), updatedAt: Date.now(), ...(text ? { files: told(text) } : {}) });
  if (!project) throw fail('bad-chat', 'The project id is not valid.');
  return inOrder(() => putProject(project, text));
}
async function putProject(project, text) {
  try {
    await run('readwrite', (tx) => {
      const box = tx.objectStore('projects');
      box.put(project);
      if (text?.length) box.put({ id: filesKey(project.id), files: text }); else if (text) box.delete(filesKey(project.id));
    });
  } catch (e) { warn(e); throw fail('storage', 'The browser did not save the project.'); }
  return project;
}

/** Deletes a project. chats: its chats go too. Otherwise they stay, without a project. Gives the ids of its chats. */
export function deleteProject(id, { chats = false } = {}) {
  return inOrder(async () => {
    const mine = [];
    await erase((tx) => {
      tx.objectStore('projects').delete(id);
      tx.objectStore('projects').delete(filesKey(id));
      const both = [tx.objectStore('chats'), tx.objectStore('heads')];
      read(both[1].getAll(), (rows) => {
        for (const h of rows || []) if (h?.project === id && isId(h.id)) {
          mine.push(h.id);
          for (const s of both) if (chats) s.delete(h.id); else read(s.get(h.id), (o) => { if (o) { delete o.project; s.put(o); } });
        }
      });
    });
    for (const [key, c] of [...pending]) if (c.project === id) { if (!mine.includes(key)) mine.push(key); if (chats) pending.delete(key); else delete c.project; }
    if (chats) for (const c of mine) tell({ type: 'delete', id: c });
    return mine;
  });
}

/** Projects from an export. The newer of two copies stays. Gives how many were added or changed. */
export async function importProjects(list) {
  const here = new Map((await listProjects()).map((p) => [p.id, p]));
  let n = 0;
  for (const raw of Array.isArray(list) ? list.slice(0, 1000) : []) {
    const text = cleanFiles(raw?.files), project = cleanProject({ ...raw, files: told(text) });
    if (!project || here.get(project.id)?.updatedAt >= project.updatedAt) continue;
    await inOrder(() => putProject(project, text));
    n++;
  }
  return n;
}

// Deleting never pretends: if there was a database and it refuses, this throws 'storage'.
async function erase(work) {
  try {
    await run('readwrite', work);
  } catch (e) {
    warn(e);
    if (everOpened) throw fail('storage', 'The browser refused to delete. Nothing was removed from disk.');
  }
}

export async function deleteChat(id) {
  if (!isId(id)) return;
  await inOrder(async () => {
    await erase((tx) => {
      tx.objectStore('chats').delete(id);
      tx.objectStore('heads').delete(id);
    });
    pending.delete(id);
    gone.add(id);
    tell({ type: 'delete', id });
  });
}

function forgetAll() {
  pending.clear();
  bases.clear();
}

// Every chat, and with `settings` also the connection settings and the key.
export async function clearAll({ settings = false } = {}) {
  await inOrder(async () => {
    retryAt = 0;
    await erase((tx) => {
      tx.objectStore('chats').clear();
      tx.objectStore('heads').clear();
      if (settings) tx.objectStore('projects').clear();
    });
    if (settings) {
      keys = new Map();
      writeKeys();
      memorySettings = null;
      memoryAbout = null;
      try { localStorage.removeItem(SETTINGS_KEY); localStorage.removeItem(ABOUT_KEY); } catch { /* nothing could be stored there */ }
    }
    forgetAll();
    tell({ type: 'clear' });
  });
}

// Text that grows piece by piece into a Blob, which can leave the memory of the page. A browser has a limit for one text, about 500 MB.
function inPieces() {
  const done = [];
  let held = [], n = 0;
  const flush = () => { done.push(new Blob(held)); held = []; n = 0; };
  return { add(t) { held.push(t); n += t.length; if (n > 4_000_000) flush(); }, end() { flush(); return new Blob(done, { type: 'application/json' }); } };
}

/** Every chat, project and setting as one JSON file, a Blob. `more` is what other modules keep (skills, extensions), `parts` are
 *  long lists that come as pieces of JSON: {name: async pieces}. All of it passes the same filter: never a key. */
export async function exportAll(more = {}, parts = {}) {
  await queue;
  const file = inPieces(), json = (v) => JSON.stringify(withoutKey(v), null, 2);
  // rpcUrl is left out: RPC services put the key inside the address.
  // The address that kabto bridge gives holds its token.
  const { provider, model, ...s } = getSettings();
  const baseUrl = isBridge(s.baseUrl) ? '' : s.baseUrl;
  file.add(json({ app: 'kabto', version: 1, exportedAt: new Date().toISOString(), settings: { provider, baseUrl, model } }).slice(0, -2));
  const list = async (name, each) => {
    file.add(`,\n  "${name}": [`);
    let sep = '\n';
    for await (const write of each) { file.add(sep); write(); sep = ',\n'; }
    file.add('\n  ]');
  };
  await list('projects', (async function* () { for (const p of await listProjects()) { const whole = { ...p, files: await projectFiles(p.id) }; yield () => file.add(json(whole)); } })());
  const rest = json(plain(more));
  if (rest !== '{}') file.add(`,${rest.slice(1, -2)}`);

  // One chat at a time, and of a chat one message at a time.
  const when = new Map(), lost = (e) => { warn(e); if (everOpened) throw fail('storage', 'The browser refused to read your chats, so there is no complete export.'); };
  try {
    await run('readonly', (tx) => {
      read(tx.objectStore('chats').getAllKeys(), (all) => { for (const k of all || []) when.set(k, 0); });
      read(tx.objectStore('heads').getAll(), (rows) => { for (const h of rows || []) if (when.has(h?.id)) when.set(h.id, time(h.updatedAt)); });
    });
  } catch (e) { lost(e); }
  for (const c of pending.values()) when.set(c.id, Math.max(when.get(c.id) ?? 0, c.updatedAt));
  let skipped = 0; // records too damaged to read
  await list('chats', (async function* () {
    for (const [id] of [...when].sort((a, b) => b[1] - a[1])) {
      const box = {};
      try { await run('readonly', (tx) => { read(tx.objectStore('chats').get(id), (raw) => { box.chat = cleanChat(raw); }); }); } catch (e) { lost(e); }
      const chat = newest(box.chat ?? null, pending.get(id));
      if (!chat) { if (!gone.has(id)) skipped++; continue; }
      const { messages, ...about } = chat;
      yield () => {
        file.add(`${json(about).slice(0, -2)},\n  "messages": [`);
        messages.forEach((m, i) => file.add(`${i ? ',' : ''}\n${json(m)}`));
        file.add('\n  ]\n}');
      };
    }
  })());
  file.add(`,\n  "skipped": ${skipped}`);
  for (const [name, pieces] of Object.entries(parts)) {
    file.add(`,\n  "${name}": `);
    for await (const t of pieces) file.add(t);
  }
  file.add('\n}\n');
  return file.end();
}

/* ---------- settings ---------- */

let memorySettings = null; // used only while localStorage refuses to write

const hasProvider = (p) => typeof p === 'string' && Object.hasOwn(BASE_URLS, p);

function cleanUrl(value, { query = false } = {}) {
  let u;
  try { u = new URL(String(value).trim()); } catch { throw fail('bad-url', 'This is not a valid address.'); }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw fail('bad-url', 'The address must start with https:// or http://.');
  if (u.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(u.hostname)) {
    throw fail('insecure-url', 'Plain http is only allowed on this computer. Use https.');
  }
  if (u.username || u.password) throw fail('bad-url', 'The address must not contain a user name or password.');
  if (!query && u.search) throw fail('bad-url', 'The address must not contain a "?" part.');
  u.hash = '';
  return u.search ? u.href : u.href.replace(/\/+$/, '');
}

function cleanModel(v) {
  // eslint-disable-next-line no-control-regex
  if (typeof v !== 'string' || v.length > 300 || /[\x00-\x1f]/.test(v)) throw fail('bad-model', 'This is not a valid model name.');
  return v.trim();
}

const or = (check, fallback) => { try { return check(); } catch { return fallback; } };
const addressOf = (provider, url) => (url && !isFixed(provider) ? or(() => cleanUrl(url), BASE_URLS[provider]) : BASE_URLS[provider]);
// One connection for each provider, but "Other service" can stand for many addresses.
const same = (a, b) => a.provider === b.provider && (a.provider !== 'custom' || a.baseUrl === b.baseUrl);

export function getSettings() {
  let raw = memorySettings;
  if (!raw) {
    try { raw = JSON.parse(localStorage.getItem(SETTINGS_KEY)); } catch { /* damaged or blocked: defaults */ }
  }
  if (!isObject(raw)) raw = {};
  const now = {
    provider: hasProvider(raw.provider) ? raw.provider : FIRST_PROVIDER,
    model: or(() => cleanModel(raw.model), ''),
    rpcUrl: raw.rpcUrl ? or(() => cleanUrl(raw.rpcUrl, { query: true }), DEFAULT_RPC) : DEFAULT_RPC,
  };
  now.baseUrl = addressOf(now.provider, raw.baseUrl);
  const saved = [];
  // Before version 0.2 there was one connection, and the address that needed a key was kept apart.
  const list = Array.isArray(raw.saved) ? raw.saved : [{ ...now, keyed: or(() => localStorage.getItem('kabto.keyFor'), '') === now.baseUrl }];
  for (const c of list) {
    if (!isObject(c) || !hasProvider(c.provider) || c.provider === 'browser') continue;
    const one = { provider: c.provider, baseUrl: addressOf(c.provider, c.baseUrl), model: or(() => cleanModel(c.model), ''), keyed: c.keyed === true };
    if (one.baseUrl && one.model && !saved.some((o) => same(o, one))) saved.push(one);
  }
  now.saved = saved.slice(-MAX_SAVED);
  return now;
}

/** The connections a person has set up, in the order they were made: [{provider, baseUrl, model, keyed}]. keyed: it needed a key. */
export const connections = () => getSettings().saved;

// All or nothing: one refused field and nothing changes. An empty address means "the default".
// Changing the provider alone also resets the address and the model, which belong to the old one.
// A provider with an address and a model is a connection: it is kept, and can be used again with saveSettings(connection).
export function saveSettings(patch) {
  if (!isObject(patch)) return getSettings();
  const next = getSettings();
  if (patch.provider !== undefined && patch.provider !== next.provider) {
    if (!hasProvider(patch.provider)) throw fail('bad-provider', 'Unknown provider.');
    next.provider = patch.provider;
    next.baseUrl = BASE_URLS[next.provider];
    next.model = '';
  }
  const blank = (v) => v === null || (typeof v === 'string' && !v.trim());
  if (patch.baseUrl !== undefined) {
    const own = BASE_URLS[next.provider];
    const url = blank(patch.baseUrl) ? own : cleanUrl(patch.baseUrl);
    if (isFixed(next.provider) && url !== own) throw fail('bad-url', 'This provider has a fixed address. Choose "Other service" to use another one.');
    next.baseUrl = url;
  }
  if (patch.model !== undefined) next.model = cleanModel(patch.model ?? '');
  if (patch.rpcUrl !== undefined) next.rpcUrl = blank(patch.rpcUrl) ? DEFAULT_RPC : cleanUrl(patch.rpcUrl, { query: true });
  if (next.provider !== 'browser' && next.baseUrl && next.model) {
    const at = next.saved.findIndex((c) => same(c, next));
    const { provider, baseUrl, model } = next;
    const one = { provider, baseUrl, model, keyed: patch.keyed === undefined ? next.saved[at]?.keyed === true : patch.keyed === true };
    if (at < 0) next.saved = [...next.saved, one].slice(-MAX_SAVED); else next.saved[at] = one;
  }
  writeSettings(next);
  return { ...next };
}

function writeSettings(next) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    memorySettings = null;
  } catch (e) {
    warn(e);
    memorySettings = next;
  }
  tidyKeys(next);
}

/** Forgets one connection and its key. When it was in use, no model is. */
export function forgetConnection(c) {
  const next = getSettings();
  next.saved = next.saved.filter((o) => !same(o, c));
  if (same(next, c)) Object.assign(next, { provider: FIRST_PROVIDER, baseUrl: '', model: '' });
  writeSettings(next);
}

/* ---------- what every chat should know ---------- */

const ABOUT_KEY = 'kabto.about';
export const MAX_ABOUT = 2000;
let memoryAbout = null; // used only while localStorage refuses to write

/** {text, on}: what the person wrote about themselves, or about how to answer. It goes to the model with every question. */
export function getAbout() {
  let v = memoryAbout;
  if (!v) try { v = JSON.parse(localStorage.getItem(ABOUT_KEY)); } catch { /* damaged or blocked: nothing */ }
  const text = isObject(v) && typeof v.text === 'string' ? v.text.slice(0, MAX_ABOUT) : '';
  return { text, on: !!text.trim() && v.on !== false };
}

/** False: this browser does not save it, so it is gone when the tab closes. */
export function saveAbout({ text, on = true }) {
  const v = { text: withoutKey(String(text ?? '').trim().slice(0, MAX_ABOUT)), on: !!on };
  memoryAbout = null;
  try {
    if (v.text) localStorage.setItem(ABOUT_KEY, JSON.stringify(v)); else localStorage.removeItem(ABOUT_KEY);
    return true;
  } catch { memoryAbout = v; return false; }
}

/* ---------- API keys ---------- */

// Each key is bound to the provider and the exact address it was given for, and is only ever handed out for that pair.
// So a key never travels to another address, whatever changes here or in another tab.
const SESSION_KEYS = 'kabto.keys';
const OLD_KEY = ['kabto.key', 'kabto.keyBase']; // before version 0.2: one key, and what it was bound to
let keys = null; // null: not looked up yet. Map: "provider address" -> key

const bond = ({ provider, baseUrl }) => `${provider} ${baseUrl}`;

function allKeys() {
  if (keys) return keys;
  keys = new Map();
  try {
    for (const [at, key] of Object.entries(JSON.parse(sessionStorage.getItem(SESSION_KEYS)) ?? {})) if (typeof key === 'string' && key) keys.set(at, key);
  } catch { /* blocked or damaged: no key */ }
  try {
    const [key, at] = OLD_KEY.map((k) => sessionStorage.getItem(k));
    if (key && at && !keys.has(at)) keys.set(at, key);
    if (key !== null) writeKeys();
  } catch { /* blocked */ }
  return keys;
}

function writeKeys() {
  try {
    for (const k of OLD_KEY) sessionStorage.removeItem(k);
    sessionStorage.removeItem(SESSION_KEYS); // never leave an older key behind
    if (keys.size) sessionStorage.setItem(SESSION_KEYS, JSON.stringify(Object.fromEntries(keys)));
  } catch { /* blocked: the keys live in memory */ }
}

// A key whose connection is gone is forgotten too.
function tidyKeys(settings) {
  const wanted = new Set([settings, ...settings.saved].map(bond));
  const before = allKeys().size;
  for (const at of [...keys.keys()]) if (!wanted.has(at)) keys.delete(at);
  if (keys.size !== before) writeKeys();
}

/** The key of the connection in use, or of the one given. '' when there is none for exactly that provider and address. */
export const getKey = (c = getSettings()) => allKeys().get(bond(c)) ?? '';

// Save the provider and address first: the key is bound to what is saved at this moment.
export function setKey(k, c = getSettings()) { // c: another connection than the one in use
  const key = String(k ?? '').trim();
  // Anything else cannot travel in a header, and usually means the wrong text was pasted.
  if (key.length > 4096 || /[^\x21-\x7e]/.test(key)) throw fail('bad-key', 'This does not look like an API key.');
  const at = bond(c);
  if (key) allKeys().set(at, key); else allKeys().delete(at);
  writeKeys();
}

// Blanks every key of this tab wherever it was pasted or echoed. Under 8 characters it is a
// placeholder for a local server ("jan"), and blanking it would eat ordinary words.
export function withoutKey(value) {
  const secret = [...allKeys().values()].filter((k) => k.length >= 8).sort((a, b) => b.length - a.length);
  if (!secret.length) return value;
  const wipe = (t) => secret.reduce((s, k) => s.replaceAll(k, '[key removed]'), t);
  const scrub = (v, name) => {
    if (typeof v === 'string') return name === 'role' ? v : wipe(v);
    if (Array.isArray(v)) return v.map((x) => scrub(x));
    if (isObject(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [wipe(k), scrub(x, k)]));
    return v;
  };
  return scrub(value);
}
