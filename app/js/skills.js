// skills.js: skills are text for the model, one page for one kind of task. Nothing in a skill is run, and it gives no right.
//
// Format, read 2026-12-29: https://github.com/agentskills/agentskills/blob/main/docs/specification.mdx
//   "---", then `name` and `description`, then "---", then the instructions. `license` and `metadata: author` are shown when
//   they are there. All other keys are ignored here.
//
// Built in:   ../skills.json, made from the folders in skills/ by skills/build.mjs. They can be turned off, never changed or removed.
// The rest:   localStorage, one key for each skill, so two tabs never overwrite each other's skills.
//             What the browser refuses to write stays in memory and is tried again at the next write.
//
// All text given back is outside text: show it with textContent, and show the body as it is, not as rendered Markdown.

const SKILL_KEY = 'kabto.skill.'; // + id
const ON_KEY = 'kabto.skill-on.'; // + id, only when it differs from the default
const MAX_BYTES = 64 * 1024; // a whole SKILL.md
const MAX_NAME = 64; // both from the format
const MAX_DESCRIPTION = 1024;
const MAX_FROM = 500;
const MAX_ABOUT = 120; // author, license
const FETCH_MS = 15_000;
const OWN_ID = /^u-[0-9a-f]{32}$/;
const MAKER = /^[0-9A-Z]{4}(?:-[0-9A-Z]{4}){3}$/; // the code of a maker, from codeOf() in seal.js
// What the seal of an imported skill said when it came, from skillSeal() in skill-seal.js. 'edited': it was good, then the person
// changed the text. A skill is never refused for its seal: the seal is only shown.
const SEALS = ['none', 'good', 'changed', 'false', 'unread', 'edited'];
const sealOf = (seal, maker) => (seal === 'good' || (seal === undefined && maker) ? (MAKER.test(maker) ? 'good' : 'none') : SEALS.includes(seal) ? seal : 'none');

/**
 * kind: 'format' | 'name' | 'taken' | 'body' | 'tooLong' | 'address' | 'offline' | 'missing' | 'unknown', the keys of
 * W.skills.errors, or 'builtIn' when someone tries to change or remove a built-in skill.
 * The message is plain English and never holds text from the file.
 */
export class SkillError extends Error {
  constructor(kind, message) {
    super(message);
    this.name = 'SkillError';
    this.kind = kind;
  }
}

/* ---------- text ---------- */

const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
// Characters nobody can see, or that reorder the text around them. They can hide orders from the person who reads the skill.
const HIDDEN = /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\u3164\uFEFF\uFFA0\uFFF0-\uFFFB\u{E0000}-\u{E0FFF}]/gu;
// One joiner or variation selector is honest (emoji, Persian). Several in a row only carry hidden data.
const HIDDEN_RUN = /[\u200C\u200D\uFE00-\uFE0F]{3,}/g;

const lines = (text) => text.replace(/\r\n?|[\u2028\u2029]/g, '\n');
const wellFormed = (s) => (typeof s.toWellFormed === 'function' ? s.toWellFormed() : s);
const clean = (text) => wellFormed(lines(String(text ?? '')).replace(CONTROL, '').replace(HIDDEN, '').replace(HIDDEN_RUN, ''));
const oneLine = (text) => clean(text).replace(/\s+/g, ' ').trim();
const cleanBody = (text) => clean(text).replace(/^(?:[ \t]*\n)+/, '').trimEnd();
const bytes = (text) => new TextEncoder().encode(text).length;
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/* ---------- SKILL.md ---------- */

const bad = (message) => new SkillError('format', message);
const KEY = /^(["']?)([A-Za-z_][\w-]*)\1[ \t]*:(?=[ \t]|$)/;
const ESCAPES = { 0: '', a: '', b: '', e: '', v: '', f: '', t: '\t', n: '\n', r: '\n', N: '\n', L: '\n', P: '\n', _: ' ' };

// Text in quotes, starting at the quote. It may go on over several lines.
function quoted(key, text) {
  const q = text[0];
  let out = '';
  let i = 1;
  for (; ; i++) {
    if (i >= text.length) throw bad(`The ${key} starts with a quote that is never closed.`);
    const c = text[i];
    if (c === q) {
      if (q === '"' || text[i + 1] !== q) break;
      out += q; // '' inside single quotes
      i++;
    } else if (c === '\\' && q === '"') {
      const e = text[++i];
      const digits = { x: 2, u: 4, U: 8 }[e];
      if (digits) {
        const hex = text.slice(i + 1, i + 1 + digits);
        const code = /^[0-9a-fA-F]+$/.test(hex) && hex.length === digits ? parseInt(hex, 16) : Infinity;
        if (code > 0x10ffff) throw bad(`The ${key} has a "\\" code that cannot be read.`);
        // Two \u codes can be one character, so halves are joined as they are.
        out += digits === 4 ? String.fromCharCode(code) : String.fromCodePoint(code);
        i += digits;
      } else if (e === '\n') {
        while (text[i + 1] === ' ' || text[i + 1] === '\t') i++; // the line goes on with no space
      } else {
        out += Object.hasOwn(ESCAPES, e ?? '') ? ESCAPES[e] : e ?? '';
      }
    } else {
      out += c;
    }
  }
  const after = text.slice(i + 1);
  if (!/^[ \t\n]*$/.test(after) && !/^\s+#/.test(after)) throw bad(`The ${key} has text after its closing quote.`);
  return out;
}

// One value. `rest` is what follows the colon, `more` the lines up to the next key.
// Line breaks do not matter: the name and the description are shown on one line.
function valueOf(key, rest, more) {
  const first = rest.trim();
  if (/^["']/.test(first)) return quoted(key, [first, ...more].join('\n'));
  if (/^[|>][-+0-9]{0,2}(?:[ \t]+#.*)?$/.test(first)) return more.join('\n');
  // Anything else is taken as it is written: no lists, anchors, tags or other YAML features.
  const said = [first, ...more].filter((l) => !/^\s*#/.test(l)).map((l) => l.replace(/\s#.*$/, ''));
  const text = said.join('\n').trim();
  return text === '~' || text === 'null' ? '' : text;
}

// Who wrote it and under which license, as the file says it. Nobody checked that.
function about(found, key, rest, more) {
  if (key === 'license') { if (!found.has('license')) found.set('license', valueOf(key, rest, more)); return; }
  for (const l of more) {
    const m = /^[ \t]+(["']?)author\1[ \t]*:(?=[ \t]|$)(.*)$/.exec(l.slice(0, 2000));
    if (m && !found.has('author')) found.set('author', valueOf('author', m[2], []));
  }
}

function frontMatter(head) {
  const found = new Map();
  for (let i = 0; i < head.length;) {
    const m = KEY.exec(head[i]);
    const start = i++;
    if (!m) continue;
    const key = m[2];
    const rest = head[start].slice(m[0].length);
    const wanted = key === 'name' || key === 'description';
    const extra = key === 'license' || key === 'metadata';
    const inQuotes = wanted && /^\s*["']/.test(rest);
    if (inQuotes) i += extraLines([rest.trim(), ...head.slice(i)].join('\n')); // a line in quotes can look like a key
    while (i < head.length && !KEY.test(head[i])) i++;
    if (extra) { try { about(found, key, rest, head.slice(start + 1, i)); } catch { /* badly written: left out, the skill still works */ } }
    if (!wanted) continue;
    if (found.has(key)) throw bad(`This file has two lines "${key}:". It is not clear which one counts.`);
    const more = head.slice(start + 1, i);
    if (!inQuotes && more.some((l) => /^[^\s#]/.test(l))) throw bad(`The lines after "${key}:" must start with a space to belong to it.`);
    found.set(key, valueOf(key, rest, more));
  }
  return found;
}

// How many line breaks come before the closing quote.
function extraLines(text) {
  let n = 0;
  for (let i = 1; i < text.length; i++) {
    if (text[i] === '\\' && text[0] === '"' && text[i + 1] !== '\n') i++;
    else if (text[i] === '\n') n++;
    else if (text[i] === text[0]) {
      if (text[0] === '"' || text[i + 1] !== "'") return n;
      i++; // '' inside single quotes
    }
  }
  return n;
}

// Signs that a skill comes with other files. Lengths are limited so that hostile text cannot make this slow.
const FILES = [
  /\]\((?![a-z][a-z0-9+.-]{0,20}:|\/\/|#)[^()\s]{0,200}\.[a-z0-9]{1,5}(?:#[^()\s]{0,100})?\)/i, // [x](reference/y.md)
  /(?:^|[\s`'"(<])(?:\.\/)?(?:scripts?|references?|assets|templates|examples|resources|agents|core)\/(?:[\w./-]{0,120}\.\w{1,5}\b|[`\s])/i,
  /`(?:\.\/)?[\w-]{1,60}\/(?:[\w./-]{0,120}\.\w{1,5})?`/, // `themes/`
  /\b(?!SKILL\.md|README\.md)[A-Z][A-Z_-]{2,40}\.md\b/, // REFERENCE.md
  /\b(?:python3?|bash|sh|node|source)[ \t]{1,4}(?:\.\/)?[\w./-]{1,120}\.(?:py|sh|m?js)\b/i,
];

/**
 * Reads a SKILL.md: {name, description, body, author, license, note, hidden}. Nothing is saved or run.
 * note: '' or a sentence to show. hidden: true when characters nobody can see were removed (W.skills.look.warns.hidden).
 */
export function parseSkillMd(text) {
  if (typeof text !== 'string') throw bad('This is not a text file.');
  if (text.length > MAX_BYTES || bytes(text) > MAX_BYTES) throw new SkillError('tooLong', 'This file is larger than 64 KB.');
  const raw = lines(text.replace(/^\uFEFF/, ''));
  const all = clean(raw);
  const rows = all.split('\n');
  let top = 0;
  while (top < rows.length && !rows[top].trim()) top++;
  if (rows[top]?.trimEnd() !== '---') throw bad('A SKILL.md starts with a line "---", then name and description. This file does not.');
  let end = top + 1;
  while (end < rows.length && !/^(?:---|\.\.\.)\s*$/.test(rows[end])) end++;
  if (end >= rows.length) throw bad('The second line "---", which ends the name and description, is missing.');

  const found = frontMatter(rows.slice(top + 1, end));
  const name = oneLine(found.get('name'));
  let description = oneLine(found.get('description'));
  const body = cleanBody(rows.slice(end + 1).join('\n'));
  if (!name) throw bad('This file has no name.');
  if (!/[\p{L}\p{N}]/u.test(name)) throw bad('The name of this skill has no letter or number.');
  if (name.length > MAX_NAME) throw new SkillError('tooLong', `The name of this skill is longer than ${MAX_NAME} characters.`);
  if (!description) throw bad('This file has no description.');
  if (!body) throw bad('This file has a name and a description, but no instructions.');

  const notes = [];
  if (FILES.some((f) => f.test(body))) {
    notes.push('This skill mentions scripts or other files. They are not loaded and nothing is run, so parts of it may not work here.');
  }
  if (description.length > MAX_DESCRIPTION) {
    description = `${wellFormed(description.slice(0, MAX_DESCRIPTION - 3)).trimEnd()}...`;
    notes.push(`Its description was longer than ${MAX_DESCRIPTION} characters and was cut.`);
  }
  // Escapes such as "\u202e" in quotes are cleaned too, after they are decoded.
  const decoded = [...found.values()].join('\n');
  const says = (key) => oneLine(found.get(key)).slice(0, MAX_ABOUT);
  return { name, description, body, author: says('author'), license: says('license'), note: notes.join(' '), hidden: all !== wellFormed(raw) || clean(decoded) !== wellFormed(lines(decoded)) };
}

// The format wants small letters, numbers and single hyphens. Letters of any alphabet are kept.
function slug(name) {
  const s = oneLine(name).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').slice(0, MAX_NAME).replace(/^-|-$/g, '');
  return wellFormed(s) || 'skill';
}

/** The skill as a SKILL.md. The name becomes `write-an-email`, as the format asks. */
export function toSkillMd(skill) {
  const name = slug(skill?.name);
  // Without quotes, other programs would read these as a number or as yes and no.
  const plain = /^[\p{L}]/u.test(name) && !/^(?:true|false|null|yes|no|on|off|y|n)$/.test(name);
  const description = oneLine(skill?.description) || `Use when the user asks for this: ${oneLine(skill?.name)}`;
  const license = oneLine(skill?.license).slice(0, MAX_ABOUT), author = oneLine(skill?.author).slice(0, MAX_ABOUT);
  const more = `${license ? `license: ${JSON.stringify(license)}\n` : ''}${author ? `metadata:\n  author: ${JSON.stringify(author)}\n` : ''}`;
  return `---\nname: ${plain ? name : JSON.stringify(name)}\ndescription: ${JSON.stringify(description)}\n${more}---\n\n${cleanBody(skill?.body)}\n`;
}

/* ---------- GitHub ---------- */

const RAW = 'https://raw.githubusercontent.com/';

// The one address to read, built by us from the parts of the one that was given. What follows "?" can hold a key: dropped.
function rawAddress(input) {
  const no = (message) => new SkillError('address', message);
  let text = String(input ?? '').trim();
  if (text.length > 2000) throw no('This address is too long.');
  if (/^(?:github\.com|raw\.githubusercontent\.com)\//i.test(text)) text = `https://${text}`;
  let u;
  try { u = new URL(text); } catch { throw no('This is not a valid address.'); }
  if (u.protocol !== 'https:') throw no('The address must start with https://.');
  if (u.username || u.password) throw no('The address must not contain a user name or password.');
  if (u.host !== 'github.com' && u.host !== 'raw.githubusercontent.com') throw no('Only addresses on github.com and raw.githubusercontent.com can be read.');

  let parts;
  try { parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent); } catch { throw no('This is not a valid address.'); }
  if (parts.some((p) => p === '.' || p === '..' || /[\\/\u0000-\u001f\u007f]/.test(p))) throw no('This is not a valid address.');
  const [owner, repo, ...rest] = parts;
  if (!repo || !/^[\w.-]+$/.test(owner) || !/^[\w.-]+$/.test(repo)) throw no('This address does not name a project on GitHub.');

  const isFile = /\.md$/i.test(rest.at(-1) ?? '');
  let path; // branch, then the place in the project
  if (u.host === 'raw.githubusercontent.com') {
    if (!rest.length) throw no('This address does not lead to a file.');
    path = isFile && rest.length > 1 ? rest : [...rest, 'SKILL.md'];
  } else if (!rest.length) {
    path = ['HEAD', 'SKILL.md'];
  } else if (rest[0] === 'tree' && rest.length > 1) {
    path = [...rest.slice(1), 'SKILL.md'];
  } else if ((rest[0] === 'blob' || rest[0] === 'raw') && rest.length > 2 && isFile) {
    path = rest.slice(1);
  } else {
    throw no('This address does not lead to a SKILL.md file, a folder or a project.');
  }
  return RAW + [owner, u.host === 'github.com' ? repo.replace(/\.git$/, '') : repo, ...path].map(encodeURIComponent).join('/');
}

// Reads at most 64 KB of one file on GitHub. Every way it can fail is a SkillError, or an AbortError when `signal` aborts.
async function download(from, signal) {
  const stop = new AbortController();
  const onAbort = () => stop.abort();
  const stopped = () => new DOMException('Stopped.', 'AbortError');
  if (signal?.aborted) throw stopped();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(onAbort, FETCH_MS);
  const tooLong = () => new SkillError('tooLong', 'This file is larger than 64 KB.');
  try {
    const res = await fetch(from, { signal: stop.signal, redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
    if (res.status === 404) throw new SkillError('missing', 'There is no SKILL.md at this address, or it is private.');
    if (!res.ok) throw new SkillError('offline', `GitHub answered with error ${res.status}. Try again later.`);
    if (Number(res.headers.get('content-length')) > MAX_BYTES) throw tooLong();
    const chunks = [];
    let size = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_BYTES) throw tooLong();
      chunks.push(value);
    }
    const data = new Uint8Array(size);
    let at = 0;
    for (const c of chunks) { data.set(c, at); at += c.length; }
    return data;
  } catch (e) {
    if (e instanceof SkillError) throw e;
    if (signal?.aborted) throw stopped();
    throw new SkillError('offline', stop.signal.aborted ? 'GitHub did not answer in time.' : 'GitHub could not be reached.');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
    stop.abort(); // ends a download that was refused half way
  }
}
const utf8 = (data) => { try { return new TextDecoder('utf-8', { fatal: true }).decode(data); } catch { throw bad('This is not a text file.'); } };

/**
 * Reads a skill from GitHub, without saving it: what parseSkillMd() gives, plus source 'imported', `from`, the address
 * that was read, and `raw`, the bytes of the file. Show it first, then give the same object to saveSkill().
 */
export async function fetchSkill(url, { signal } = {}) {
  const from = rawAddress(url);
  const raw = await download(from, signal);
  return { ...parseSkillMd(utf8(raw)), source: 'imported', from, raw };
}

/** The seal that lies beside a skill on GitHub, SKILL.md.seal.json, as text. '' when there is none or it cannot be read. */
export async function fetchSeal(from, { signal } = {}) {
  try { return utf8(await download(`${rawAddress(from)}.seal.json`, signal)); } catch (e) { if (e?.name === 'AbortError') throw e; return ''; }
}

/* ---------- storage ---------- */

const waiting = new Map(); // key -> text, or null for "removed": what localStorage refused

function readKey(key) {
  if (waiting.has(key)) return waiting.get(key);
  try { return localStorage.getItem(key); } catch { return null; }
}

function writeOne(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    waiting.delete(key);
    return true;
  } catch {
    waiting.set(key, value);
    return false;
  }
}

function writeKey(key, value) {
  const ok = writeOne(key, value);
  if (ok) for (const [k, v] of [...waiting]) if (!writeOne(k, v)) break;
  return ok;
}

function keysWith(prefix) {
  const keys = new Set();
  try {
    for (let i = 0; i < localStorage.length; i++) keys.add(localStorage.key(i));
  } catch { /* blocked: only what is in memory */ }
  for (const [k, v] of waiting) {
    if (v === null) keys.delete(k);
    else keys.add(k);
  }
  return [...keys].filter((k) => k.startsWith(prefix));
}

function isOn(id, byDefault) {
  const v = readKey(ON_KEY + id);
  return v === '1' || v === '0' ? v === '1' : byDefault;
}

const text = (v) => (typeof v === 'string' ? oneLine(v).slice(0, MAX_ABOUT) : '');
// One stored skill, checked field by field, or null.
function readOwn(id) {
  if (!OWN_ID.test(id)) return null;
  let v;
  try { v = JSON.parse(readKey(SKILL_KEY + id)); } catch { return null; }
  if (!isObject(v) || typeof v.body !== 'string' || typeof v.name !== 'string' || !v.name) return null;
  const imported = v.source !== 'yours'; // when in doubt, someone else wrote it
  return {
    id, name: v.name, description: typeof v.description === 'string' ? v.description : '', body: v.body, example: '',
    source: imported ? 'imported' : 'yours', from: typeof v.from === 'string' ? v.from : '', enabled: isOn(id, !imported),
    author: text(v.author), license: text(v.license), maker: imported && MAKER.test(v.maker) ? v.maker : '',
    seal: imported ? sealOf(v.seal, v.maker) : '',
    savedAt: Number.isFinite(v.savedAt) ? v.savedAt : 0,
  };
}

const shown = ({ savedAt, ...skill }) => skill;
const ownSkills = () => keysWith(SKILL_KEY).map((k) => readOwn(k.slice(SKILL_KEY.length))).filter(Boolean)
  .sort((a, b) => a.savedAt - b.savedAt || (a.id < b.id ? -1 : 1));

let loading = null;
function builtIn() {
  loading ??= (async () => {
    const res = await fetch(new URL('../skills.json', import.meta.url));
    if (!res.ok) throw new Error(`skills.json: ${res.status}`);
    return await res.json();
  })().catch((e) => {
    loading = null; // try again next time
    console.warn('KABTO: the built-in skills could not be loaded.', e?.name || 'unknown error');
    return [];
  });
  return loading;
}

/* ---------- skills ---------- */

/** Built-in skills first, then the user's in the order they were saved. An imported skill starts off. */
export async function listSkills() {
  const ours = (await builtIn()).map(({ id, name, group, description, body, example, author, license }) => (
    { id, name, group, description, body, example, author, license, maker: '', source: 'built-in', from: '', enabled: isOn(id, true) }));
  return [...ours, ...ownSkills().map(shown)];
}

export async function getSkill(id) {
  return (await listSkills()).find((s) => s.id === id) ?? null;
}

/**
 * Saves a new skill, or changes one of the user's when `id` is given (fields left out stay as they are).
 * Where a skill came from never changes: an imported one stays imported. `maker` is the code of a seal that was good, `seal` what
 * the seal said: 'none', 'good', 'changed', 'false' or 'unread' (see skill-seal.js). Both only for an imported skill.
 * Resolves to the skill plus `persisted`. false means "in memory, lost when this tab closes": show W.skills.errors.storage.
 */
export async function saveSkill(input) {
  if (!isObject(input)) throw new SkillError('unknown', 'saveSkill needs a skill.');
  const { id, source, from, maker, seal } = input;
  const given = { name: input.name, description: input.description, body: input.body, author: input.author, license: input.license }; // copied before the first await
  const ours = await builtIn();
  if (ours.some((s) => s.id === id)) throw new SkillError('builtIn', 'A built-in skill cannot be changed. Save a copy with another name.');

  // From here to the write there is no await, so two saves cannot mix.
  const old = typeof id === 'string' ? readOwn(id) : null;
  const name = oneLine(given.name ?? old?.name);
  const description = oneLine(given.description ?? old?.description);
  const body = cleanBody(given.body ?? old?.body);
  if (!/[\p{L}\p{N}]/u.test(name)) throw new SkillError('name', 'Give the skill a name.');
  if (!body) throw new SkillError('body', 'Write the instructions first.');
  if (name.length > MAX_NAME) throw new SkillError('tooLong', `The name can have ${MAX_NAME} characters at most.`);
  if (description.length > MAX_DESCRIPTION) throw new SkillError('tooLong', `The description can have ${MAX_DESCRIPTION} characters at most.`);
  // Measured as the file it would become, so that every saved skill can be exported and imported again.
  if (bytes(toSkillMd({ name, description, body })) > MAX_BYTES) throw new SkillError('tooLong', 'A skill can have 64 KB at most.');
  const same = slug(name);
  if ([...ours, ...ownSkills()].some((s) => s.id !== old?.id && slug(s.name) === same)) {
    throw new SkillError('taken', 'There is already a skill with this name. Choose another name.');
  }

  const newId = `u-${Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')}`;
  const record = {
    name, description, body,
    source: old ? old.source : source === 'imported' ? 'imported' : 'yours',
    from: old ? old.from : source === 'imported' ? oneLine(from).slice(0, MAX_FROM) : '',
    author: text(given.author ?? old?.author), license: text(given.license ?? old?.license),
    // The seal was good for the text as it came. After a change it says nothing about it any more.
    maker: old ? (old.description === description && old.body === body ? old.maker : '') : source === 'imported' && MAKER.test(maker) ? maker : '',
    seal: old ? (old.description === description && old.body === body ? old.seal : old.seal === 'good' ? 'edited' : old.seal) : source === 'imported' ? sealOf(seal === 'edited' ? 'none' : seal, maker) : '',
    savedAt: old ? old.savedAt : Date.now(),
  };
  const key = old ? old.id : newId;
  const persisted = writeKey(SKILL_KEY + key, JSON.stringify(record));
  return { ...shown(readOwn(key)), persisted };
}

export function setEnabled(id, on) {
  if (typeof id === 'string' && /^[a-z0-9-]{1,64}$/.test(id)) writeKey(ON_KEY + id, on ? '1' : '0');
}

export async function removeSkill(id) {
  if (OWN_ID.test(id)) {
    writeKey(SKILL_KEY + id, null);
    writeKey(ON_KEY + id, null);
  } else if ((await builtIn()).some((s) => s.id === id)) {
    throw new SkillError('builtIn', 'A built-in skill cannot be deleted. Turn it off instead.');
  }
}

/** For "Delete everything": the user's skills, and every on or off. Resolves to false when the browser refused. */
export async function clearSkills() {
  let ok = true;
  for (const k of [...keysWith(SKILL_KEY), ...keysWith(ON_KEY)]) ok = writeKey(k, null) && ok;
  return ok;
}

/* ---------- choosing one ---------- */

// Words that say nothing about the task. Question words and "not" are left out on purpose: a message that starts with
// one of them is a question or a refusal, not a request for a skill.
const THINGS = 'a an the this that these those my your our his her their its some any it he she they une des les mon ma mes una los las der die das ein eine'.split(' ');
const FILLER = new Set([...THINGS, ...('me us i you we to of for in on at by with from into as and or so please pls hi hello hey ok okay can could would '
  + 'will do want need like id help let lets im just now give quick short long good bad nice polite formal friendly brief small new following attached first next '
  + 'pour avec').split(' ')]);
// "My project plan failed" begins with a thing, so it is not a request.
const THING = new Set(THINGS);
// "Email is down" speaks about a thing. "Email my boss" asks for something.
const STATES = new Set('is are was were has have had does did isnt arent wasnt doesnt keeps means makes works needs'.split(' '));
// Two words that are one thing: a cover letter is not any letter, and a license plate is not a license.
const ONE_THING = /\b(?:(cover|application) (?=letters?\b)|(license) (?=plates?\b)|(table) (?=tennis\b)|(driving) (?=licen[cs]es?\b))/g;
// Words that join a sentence. They give no points, so "Check if the shop is open" is not a wish to check a shop.
const JOINS = new Set('if what which how who when where why that it is are be was do does did not no so than then there here more most other another one its about between'.split(' '));
// How a request begins. "Job interview tomorrow, wish me luck" begins with a thing. Only asked of built-in skills: the
// person's own can be in any language.
const ACTIONS = new Set(('answer ask build calculate change check choose clean compare complain compose convert cook correct create debug decide describe design draft edit '
  + 'estimate explain find fix format generate improve make organize plan polish practize prepare proofread put quiz read remind repair reply respond review rewrite '
  + 'sell shorten show simplify solve sort summarize teach test translate turn understand write').split(' '));
const NAME_POINTS = 3;
const CLEAR = 4;
const HEAD = 240;

const wordsOf = (text) => (clean(text).toLowerCase().replace(ONE_THING, (_, a, b, c, d) => (a ? 'cover' : b || c || d)).match(/[\p{L}\p{M}\p{N}]+(?:['\u2019][\p{L}]+)*/gu) ?? []).map((w) => w.replace(/['\u2019]/g, ''));
const stem = (w) => {
  const s = w.length > 3 && /[^s]s$/.test(w) ? (w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.slice(0, -1)) : w;
  return s.replace(/ise$|(?<=pract)ice$/, 'ize'); // summarise, practice
};
const keyWords = (text) => new Set(wordsOf(text).filter((w) => !FILLER.has(w) && !JOINS.has(w) && !/^\d+$/.test(w) && w !== 'use' && w !== 'user').map(stem));

function pickFrom(head, cards) {
  const said = wordsOf(head);
  const first = said.findIndex((w) => !FILLER.has(w));
  const at = said.map((w, i) => i).filter((i) => i === first || (!FILLER.has(said[i]) && !JOINS.has(said[i])));
  if (!at.length || STATES.has(said[at[0] + 1]) || said.slice(0, at[0]).some((w) => THING.has(w))) return null;
  const words = at.map((i) => stem(said[i]));
  const all = new Set(words);
  const start = new Set(words.slice(0, 3));

  const fits = [];
  for (const c of cards) {
    const points = (w) => (c.name.has(w) ? NAME_POINTS : c.about.has(w) ? c.weight : 0);
    if (!points(words[0])) continue; // the message must begin with the task
    if (c.skill.source === 'built-in' && !ACTIONS.has(words[0])) continue;
    const alone = c.name.size === 1 && c.name.has(words[0]); // "Translate ..."
    const pair = words.length > 1 && points(words[1]) > 0 && (!STATES.has(said[at[1] + 1]) || c.name.has(words[2])); // "Write an email ..."
    const spread = c.name.size > 2 && [...c.name].every((w) => all.has(w)); // "Explain ... in simple words"
    if (!alone && !pair && !spread) continue;
    let score = 0;
    for (const w of all) score += points(w);
    if (alone || score >= CLEAR) fits.push({ skill: c.skill, score });
  }
  fits.sort((a, b) => b.score - a.score);
  // A copy the person made and changed goes before the skill it was made from. Any other draw is not clear.
  const top = fits.filter((f) => f.score === fits[0]?.score), own = top.filter((f) => f.skill.source === 'yours');
  if (own.length === 1 && top.length > 1) fits.unshift(own[0]);
  else if (top.length !== 1) return null;
  // "Write code review rules" names two skills: not clear.
  const rival = cards.some((c) => !top.some((f) => f.skill === c.skill) && c.name.size > 1 && [...c.name].every((w) => start.has(w)));
  return rival ? null : fits[0].skill;
}

/**
 * The skill that clearly fits the message, or null. A wrong one is worse than none, so it wants a message that begins
 * with the task ("Write an email to ..."), in the words of the skill's name or description. Skills turned off are left out.
 * Same message, same skills, same answer: no model is asked. Only the first line, and the last one after an empty line, are read.
 */
export function pick(text, skills) {
  const cards = (Array.isArray(skills) ? skills : []).filter((s) => isObject(s) && s.enabled !== false).map((skill) => {
    const name = keyWords(oneLine(skill.name).slice(0, MAX_NAME));
    const about = keyWords(oneLine(String(skill.description ?? '').slice(0, 2 * MAX_DESCRIPTION)));
    return { skill, name, about, weight: about.size <= 24 ? 2 : 1 }; // a long description matches almost anything
  });
  const whole = String(text ?? '');
  // Lines from the two ends only: the message can be a pasted book, with the request above it, or below after an empty line.
  const first = whole.slice(0, 4 * HEAD).trimStart().split(/[\r\n]/)[0];
  const last = /\n[ \t\r]*\n[ \t]*([^\n]+)$/.exec(whole.slice(-4 * HEAD).trimEnd())?.[1] ?? '';
  // What follows a colon or stands in quotes is material, not the request.
  const request = (line) => line.slice(0, HEAD).split(/:(?:\s|$)|["\u201c\u00ab]/)[0];
  const a = pickFrom(request(first), cards);
  const b = pickFrom(request(last), cards);
  return a && b && a !== b ? null : a ?? b;
}
