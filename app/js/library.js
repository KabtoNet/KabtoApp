// library.js: the page's side of the library. Reads the files (a worker cannot parse a web page or a Word file), gives their
// text to library-worker.js and asks it for lists and passages. The worker starts with the first use.
import { FileError, readFile } from './files.js';
import { withoutKey } from './store.js';
import { local } from './ui.js';

const LIMITS = { most: 200 * 1024 * 1024, text: 20_000_000, pages: 10_000 };
const HERE = 'kabto.library'; // set when there is a collection: the start does not have to open the database to know

export class LibraryError extends Error { constructor(kind) { super(kind); this.name = 'LibraryError'; this.kind = kind; } } // a key of W.library.errors
export const hasLibrary = () => local.get(HERE) === '1';

/* ---------- the worker ---------- */

let worker = null, next = 0;
const waiting = new Map();
function call(what, data) {
  if (!worker) {
    worker = new Worker(new URL('./library-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data: { id, done, failed } }) => { const w = waiting.get(id); waiting.delete(id); if (failed) w?.reject(new LibraryError(failed)); else w?.resolve(done); };
    worker.onerror = (e) => { e.preventDefault?.(); worker?.terminate(); worker = null; for (const w of waiting.values()) w.reject(new LibraryError('unknown')); waiting.clear(); };
  }
  return new Promise((resolve, reject) => { waiting.set(++next, { resolve, reject }); worker.postMessage({ id: next, what, with: data }); });
}

export async function listLibrary() {
  const all = await call('list');
  local.set(HERE, all.collections.length ? '1' : '');
  return all;
}
export async function createCollection(name, id) { const c = await call('create', { name, id }); local.set(HERE, '1'); return c; }
export const renameCollection = (coll, name) => call('rename', { coll, name });
export const removeCollection = (coll) => call('remove', { coll });
export const listDocs = (coll) => call('docs', { coll });
export const removeDoc = (doc) => call('drop', { doc });
export const readPassage = (doc, p) => call('read', { doc, p });
export const searchLibrary = (coll, question, more = {}) => call('search', { coll, question, ...more });

/* ---------- adding files, one after another ---------- */

// What nobody means when they add a folder.
const NOISE = /(^|\/)(\.|~\$|__MACOSX\/|node_modules\/|Thumbs\.db$|desktop\.ini$)/i;

/** The files of a drop, with those inside folders: [{file, path}]. Call it in the event itself: later the list is empty. */
export function dropped(transfer) {
  const entries = [...(transfer.items ?? [])].filter((i) => i.kind === 'file').map((i) => i.webkitGetAsEntry?.()), plain = [...transfer.files].map((file) => ({ file, path: '' }));
  if (!entries.some((e) => e?.isDirectory)) return Promise.resolve(plain);
  const out = [];
  const walk = async (entry) => {
    if (!entry || out.length > 20_000 || NOISE.test(entry.fullPath)) return;
    if (entry.isFile) { const file = await new Promise((ok, no) => { entry.file(ok, no); }).catch(() => null); if (file) out.push({ file, path: entry.fullPath.replace(/^\//, '') }); return; }
    const reader = entry.createReader();
    for (;;) { // a hundred at a time
      const some = await new Promise((ok) => { reader.readEntries(ok, () => ok([])); });
      if (!some.length) return;
      for (const e of some) await walk(e);
    }
  };
  return (async () => { for (const e of entries) await walk(e); return out; })();
}
export const picked = (files) => [...files].map((file) => ({ file, path: file.webkitRelativePath || '' })).filter((x) => !NOISE.test(x.path || x.file.name));

/** What is being added, for whoever draws it: {coll, name, page, pages, todo, added, same, failed: [{name, kind}], partly: [{name, blank, pages}], over, stopped}. */
export let job = null;
let queue = [], ctl = null, tell = () => {};
export const onJob = (f) => { tell = f; };
export const forgetJob = () => { if (job?.over) job = null; };
export function stopJob() { if (!job || job.over) return; queue = []; job.stopped = true; ctl.abort(); }

/** items: [{file, path}] or [{name, text}]. A second call while files are read puts its own behind them. */
export async function addTo(coll, items) {
  queue.push(...items.map((x) => ({ ...x, coll })));
  if (job && !job.over) { job.todo = queue.length; tell(); return; }
  if (!queue.length) return;
  Promise.resolve(navigator.storage?.persist?.()).catch(() => {}); // asks to keep the documents. Firefox asks the person: the files do not wait for the answer
  ctl = new AbortController();
  job = { coll, name: '', page: 0, pages: 0, todo: queue.length, added: 0, same: 0, failed: [], partly: [], over: false, stopped: false };
  const mine = job, { signal } = ctl;
  let drawn = 0;
  while (queue.length) {
    const x = queue.shift(), name = x.name ?? x.file.name;
    Object.assign(mine, { coll: x.coll, name, page: 0, pages: 0, todo: queue.length });
    tell();
    try {
      const got = x.file ? await readFile(x.file, { ...LIMITS, signal, onPage: (n, all) => { mine.page = n; mine.pages = all; if (performance.now() - drawn > 120) { drawn = performance.now(); tell(); } } }) : { name, parts: [{ at: '', text: x.text }] };
      signal.throwIfAborted();
      const put = await call('put', { coll: x.coll, name: got.name, path: x.path, size: x.file?.size ?? 0, parts: got.parts, cut: got.cut });
      if (put.same) mine.same++;
      else if (signal.aborted) await removeDoc(put.id).catch(() => {}); // it was on its way when Stop was pressed
      else { mine.added++; if (got.blank > 1 || got.blank * 4 >= got.pages) mine.partly.push({ name: x.path || name, blank: got.blank, pages: got.pages }); }
    } catch (e) {
      if (signal.aborted) break;
      const kind = e instanceof FileError ? (e.kind === 'empty' ? 'noText' : e.kind) : e instanceof LibraryError ? (e.kind === 'empty' ? 'noText' : e.kind) : 'broken';
      if (!e?.kind) console.error(e);
      mine.failed.push({ name: x.path || name, kind });
      if (['full', 'most', 'storage', 'gone'].includes(kind)) { queue = []; break; } // the next one would fail as well
    }
    await new Promise((go) => { setTimeout(go); }); // the page draws and hears a click
  }
  mine.over = true;
  tell();
}

/* ---------- a copy to keep, and back ---------- */

/** The library as pieces of JSON, one document at a time: a large one never has to be one string. coll: only this one. */
export async function* libraryJson(coll = '') {
  const text = (v) => JSON.stringify(withoutKey(v));
  const { collections } = await listLibrary();
  yield '[';
  let one = '';
  for (const c of collections.filter((x) => !coll || x.id === coll)) {
    yield `${one}\n{"id":${text(c.id)},"name":${text(c.name)},"createdAt":${c.createdAt},"documents":[`;
    one = ',';
    let sep = '';
    for (const d of (await listDocs(c.id)).reverse()) {
      const whole = await call('whole', { doc: d.id });
      if (whole) { yield `${sep}\n${text(whole)}`; sep = ','; }
    }
    yield ']}';
  }
  yield '\n]';
}
/** Puts the library at the end of an export, `json` being an object written as text. Gives a Blob. */
export async function withLibraryIn(json, coll = '') {
  const pieces = [json.slice(0, json.lastIndexOf('}')).trimEnd(), ',\n"library": '];
  for await (const t of libraryJson(coll)) pieces.push(new Blob([t])); // a Blob can leave the memory of the page
  return new Blob([...pieces, '\n}\n'], { type: 'application/json' });
}

/** Collections from an export. What is here already stays, and is not added twice. Gives the number of documents added. */
export async function importLibrary(list) {
  let n = 0;
  for (const c of Array.isArray(list) ? list.slice(0, 1000) : []) {
    if (typeof c?.name !== 'string' || !Array.isArray(c.documents)) continue;
    const { id } = await createCollection(c.name.trim() || 'Documents', c.id);
    for (const d of c.documents) {
      try { if ((await call('put', { coll: id, name: d?.name, path: d?.path, size: d?.size, added: d?.added, parts: d?.parts, cut: d?.cut })).id) n++; } catch (e) { if (!['empty', 'unknown'].includes(e.kind)) throw e; } // a damaged one does not stop the others
    }
  }
  return n;
}

export async function clearLibrary() {
  if (job && !job.over) stopJob();
  try { await call('clear'); } catch (e) { if (hasLibrary()) throw e; } // no database, and there never was one
  local.set(HERE, '');
}

export const inWords = (bytes) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : bytes >= 1e7 ? `${Math.round(bytes / 1e6)} MB` : bytes >= 1e5 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`);
