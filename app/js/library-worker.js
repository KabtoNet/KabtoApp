// library-worker.js: the documents that stay. Keeps them in their own database, makes their index and searches it, away from
// the page. Answers one question at a time: {id, what, with} gives {id, done} or {id, failed: kind}.
//
// Database "kabto-library":
//   collections  {id, name, createdAt, rev}                 rev changes with every document added or removed
//   docs         {id, coll, name, path, added, size, chars, bytes, parts, passages, cut, print, lang}
//   texts        {id, parts: [{at, text}]}
//   indexes      {id, index}                                made from the text, see passages.js
import { languageOf } from './answers.js';
import { searchMore } from './search-words.js';
import { INDEX, choose, index, placeOf, samples, search, textOf } from './passages.js';

const DB = 'kabto-library', STORES = ['collections', 'docs', 'texts', 'indexes'];
const MOST_TEXT = 200_000_000; // characters in all: more would not fit in one saved file

const fail = (kind) => Object.assign(new Error(kind), { kind }); // 'storage' | 'full' | 'most' | 'gone' | 'name'
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
const isId = (v) => typeof v === 'string' && /^[\w-]{1,64}$/.test(v);
const line = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/* ---------- the database ---------- */

let opening = null;
function open() {
  opening ??= new Promise((resolve, reject) => {
    const late = setTimeout(() => reject(fail('storage')), 6000);
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      for (const s of STORES) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: 'id' });
      const docs = req.transaction.objectStore('docs');
      if (!docs.indexNames.contains('coll')) docs.createIndex('coll', 'coll');
    };
    req.onerror = () => { clearTimeout(late); reject(fail('storage')); };
    req.onsuccess = () => {
      clearTimeout(late);
      req.result.onversionchange = () => { req.result.close(); opening = null; }; // another tab deletes everything
      req.result.onclose = () => { opening = null; };
      resolve(req.result);
    };
  }).catch((e) => { opening = null; throw e.kind ? e : fail('storage'); });
  return opening;
}

const full = (e) => e?.name === 'QuotaExceededError' || /quota|disk/i.test(e?.message ?? '');
// Runs work(stores) in one transaction: all of it is on disk, or nothing.
async function run(mode, names, work) {
  for (let again = 0; ; again++) {
    const db = await open();
    let tx;
    try { tx = db.transaction(names, mode); } catch (e) { opening = null; if (again) throw fail('storage'); continue; }
    return new Promise((resolve, reject) => {
      let out, wrong = null;
      tx.oncomplete = () => resolve(out);
      tx.onerror = () => { wrong ??= tx.error; };
      tx.onabort = () => reject(wrong?.kind ? wrong : fail(full(tx.error ?? wrong) ? 'full' : 'storage'));
      Promise.resolve(work(Object.fromEntries(names.map((n) => [n, tx.objectStore(n)])))).then((v) => { out = v; }, (e) => { wrong = e; try { tx.abort(); } catch { reject(wrong.kind ? wrong : fail(full(e) ? 'full' : 'storage')); } });
    });
  }
}
const ask = (req) => new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });

const cleanColl = (c) => ({ id: c.id, name: line(c.name, 80) || 'Documents', createdAt: +c.createdAt || 0, rev: +c.rev || 0 });
const bump = async (s, id) => { const c = await ask(s.collections.get(id)); if (!c) throw fail('gone'); await ask(s.collections.put({ ...cleanColl(c), rev: (+c.rev || 0) + 1 })); };

/* ---------- searching: the index of one collection stays in memory ---------- */

let kept = null; // {id, rev, docs: [{id, name, index}], langs}

// The language of a document, from pieces of its beginning, its middle and its end. '' when it is not clear.
const langOf = (parts) => { const some = [0, 0.5, 0.95].map((k) => parts[Math.floor(k * parts.length)].text), piece = (t, k) => t.slice(Math.floor(t.length * k), Math.floor(t.length * k) + 650); return languageOf(parts.length > 2 ? some.map((t) => piece(t, 0)).join('\n') : [0, 0.4, 0.8].map((k) => piece(some[0], k)).join('\n')); };
/** The languages of a collection, the most common first, three at most. Documents from an older version are looked at once, 30 at most. */
async function languages(coll) {
  if (kept?.id === coll && kept.langs) return kept.langs;
  const metas = await run('readonly', ['docs'], (s) => ask(s.docs.index('coll').getAll(coll))), n = new Map();
  let look = 30;
  for (const m of metas) {
    if (typeof m.lang !== 'string' && look-- > 0) { const parts = (await run('readonly', ['texts'], (s) => ask(s.texts.get(m.id))))?.parts; m.lang = parts?.length ? langOf(parts) : ''; }
    if (m.lang) n.set(m.lang, (n.get(m.lang) ?? 0) + 1);
  }
  const langs = [...n].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([l]) => l);
  if (kept?.id === coll) kept.langs = langs;
  return langs;
}

async function load(coll) {
  const now = await run('readonly', ['collections'], (s) => ask(s.collections.get(coll)));
  if (!now) throw fail('gone');
  if (kept?.id === coll && kept.rev === now.rev) return kept;
  const metas = (await run('readonly', ['docs'], (s) => ask(s.docs.index('coll').getAll(coll)))).sort((a, b) => a.added - b.added || (a.id < b.id ? -1 : 1));
  const before = new Map(kept?.id === coll ? kept.docs.map((d) => [d.id, d]) : []), docs = [];
  for (const m of metas) {
    const old = before.get(m.id);
    if (old) { docs.push(old); continue; }
    let x = (await run('readonly', ['indexes'], (s) => ask(s.indexes.get(m.id))))?.index;
    if (x?.v !== INDEX) { // written by an older version of the app, or lost
      const text = await run('readonly', ['texts'], (s) => ask(s.texts.get(m.id)));
      if (!text) continue;
      x = index(text.parts, m.name);
      await run('readwrite', ['indexes'], (s) => ask(s.indexes.put({ id: m.id, index: x }))).catch(() => {}); // no room: made again next time
    }
    docs.push({ id: m.id, name: m.name, index: x });
  }
  return (kept = { id: coll, rev: now.rev, docs });
}

// A short sign of a text, to see that the same document is here already.
function print(parts) {
  let a = 0x811c9dc5, b = 0x1b873593, n = 0;
  for (const p of parts) for (let i = 0; i < p.text.length; i++) { const c = p.text.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x5bd1e995) ^ (b >>> 13); n++; }
  return `${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}-${n}`;
}
const weigh = (parts, x) => { const coder = new TextEncoder(); let n = x.post.byteLength + x.count.byteLength + x.start.byteLength + x.size.byteLength + x.passages.length * 60; for (const t of x.terms) n += t.length + 2; for (const p of parts) n += coder.encode(p.text).length; return n; };

/* ---------- what the page can ask for ---------- */

const does = {
  async list() {
    const [colls, docs] = await run('readonly', ['collections', 'docs'], async (s) => [await ask(s.collections.getAll()), await ask(s.docs.getAll())]);
    const sum = new Map(colls.map((c) => [c.id, { n: 0, bytes: 0 }]));
    for (const d of docs) { const x = sum.get(d.coll); if (x) { x.n++; x.bytes += d.bytes; } }
    const collections = colls.map((c) => ({ ...cleanColl(c), docs: sum.get(c.id).n, bytes: sum.get(c.id).bytes })).sort((a, b) => a.createdAt - b.createdAt);
    return { collections, docs: docs.length, bytes: docs.reduce((n, d) => n + (d.bytes || 0), 0) };
  },
  async docs({ coll }) { return (await run('readonly', ['docs'], (s) => ask(s.docs.index('coll').getAll(coll)))).sort((a, b) => b.added - a.added || a.name.localeCompare(b.name)); },
  async create({ name, id }) {
    const c = { id: isId(id) ? id : newId(), name: line(name, 80), createdAt: Date.now(), rev: 0 };
    if (!c.name) throw fail('name');
    await run('readwrite', ['collections'], async (s) => { if (!await ask(s.collections.get(c.id))) await ask(s.collections.add(c)); });
    return c;
  },
  async rename({ coll, name }) {
    const to = line(name, 80);
    if (!to) throw fail('name');
    await run('readwrite', ['collections'], async (s) => { const c = await ask(s.collections.get(coll)); if (!c) throw fail('gone'); await ask(s.collections.put({ ...cleanColl(c), name: to })); });
  },
  async remove({ coll }) {
    await run('readwrite', STORES, async (s) => {
      const ids = await ask(s.docs.index('coll').getAllKeys(coll));
      for (const id of ids) for (const n of ['docs', 'texts', 'indexes']) s[n].delete(id);
      s.collections.delete(coll);
    });
    if (kept?.id === coll) kept = null;
  },
  /** Gives {id}, or {same: true} when this text is in the collection under this name. */
  async put({ coll, name, path = '', size = 0, added = 0, parts, cut = false }) {
    const clean = (Array.isArray(parts) ? parts : []).filter((p) => typeof p?.text === 'string' && p.text.trim()).map((p) => ({ at: line(p.at, 80), text: p.text }));
    if (!clean.length) throw fail('empty');
    const title = line(name, 120) || 'document', chars = clean.reduce((n, p) => n + p.text.length, 0), sign = print(clean);
    const there = await run('readonly', ['collections', 'docs'], async (s) => { if (!await ask(s.collections.get(coll))) throw fail('gone'); return ask(s.docs.getAll()); });
    if (there.some((d) => d.coll === coll && d.name === title && d.print === sign)) return { same: true };
    if (there.reduce((n, d) => n + d.chars, 0) + chars > MOST_TEXT) throw fail('most');
    const x = index(clean, title), id = newId();
    if (!x.passages.length) throw fail('empty');
    const doc = { id, coll, name: title, path: line(path, 300), added: +added > 0 ? +added : Date.now(), size: +size || 0, chars, bytes: weigh(clean, x), parts: clean.length, passages: x.passages.length, cut: !!cut, print: sign, lang: langOf(clean) };
    await run('readwrite', STORES, async (s) => { await bump(s, coll); s.docs.put(doc); s.texts.put({ id, parts: clean }); s.indexes.put({ id, index: x }); });
    return { id };
  },
  async drop({ doc }) {
    await run('readwrite', STORES, async (s) => {
      const d = await ask(s.docs.get(doc));
      if (!d) return;
      for (const n of ['docs', 'texts', 'indexes']) s[n].delete(doc);
      if (await ask(s.collections.get(d.coll))) await bump(s, d.coll);
    });
  },
  /** One document with its text, for a saved file. */
  async whole({ doc }) {
    const [d, t] = await run('readonly', ['docs', 'texts'], async (s) => [await ask(s.docs.get(doc)), await ask(s.texts.get(doc))]);
    return d && t ? { name: d.name, path: d.path, added: d.added, size: d.size, cut: d.cut, parts: t.parts } : null;
  },
  /** One passage, to read: {name, at, text, p, all}. null when the document is gone. */
  async read({ doc, p }) {
    const [d, t, i] = await run('readonly', ['docs', 'texts', 'indexes'], async (s) => [await ask(s.docs.get(doc)), await ask(s.texts.get(doc)), await ask(s.indexes.get(doc))]);
    if (!d || !t) return null;
    const x = i?.index?.v === INDEX ? i.index : index(t.parts, d.name), n = Math.min(Math.max(0, p | 0), x.passages.length - 1), q = x.passages[n];
    return { name: d.name, at: placeOf(t.parts, q, n, x.passages.length), text: textOf(t.parts, q), p: n, all: x.passages.length };
  },
  /**
   * Gives {passages: [{file, at, text, score, doc, p}], all, found, docs}. found is false when too little of the question stands
   * in one place; the closest passages are there all the same. words: search with these in the place of the question, see
   * search-words.js. langs: the languages of the documents. A search by meaning would add its ranking here, as `more`.
   */
  async search({ coll, question, before = '', room = 8000, most = 24, ranked = false, words = null }) {
    const { docs } = await load(coll);
    const got = words ? searchMore(docs, question, words) : search(docs, question, { before }), spread = got.wide;
    const hits = spread ? samples(docs, room) : got.hits.slice(0, 80), need = new Set(hits.map((h) => h.d)), full = docs.map((d) => ({ name: d.name, index: d.index }));
    await run('readonly', ['texts'], (s) => Promise.all([...need].map(async (d) => { full[d].parts = (await ask(s.texts.get(docs[d].id)))?.parts; })));
    let passages = choose(full, hits, room);
    if (passages.length > most) { const best = new Set([...passages].sort((a, b) => b.score - a.score).slice(0, most)); passages = passages.filter((p) => best.has(p)); }
    if (ranked) passages.sort((a, b) => b.score - a.score);
    return { passages: passages.map(({ d, ...p }) => ({ ...p, doc: docs[d].id })), all: got.all, found: spread ? got.all > 0 : got.found, docs: docs.length, langs: await languages(coll) };
  },
  async clear() { kept = null; await run('readwrite', STORES, (s) => { for (const n of STORES) s[n].clear(); }); },
};

let last = Promise.resolve();
onmessage = ({ data }) => {
  last = last.then(async () => {
    try { postMessage({ id: data.id, done: await does[data.what](data.with ?? {}) }); } catch (e) {
      if (!e?.kind) console.error(e);
      postMessage({ id: data.id, failed: e?.kind ?? 'unknown' });
    }
  });
};
