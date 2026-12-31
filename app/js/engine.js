// engine.js: the page's side of Kabto's Rust engine: starts the workers, gives them work, keeps the model in this browser.
let compiled = null;
const code = () => (compiled ??= WebAssembly.compileStreaming(fetch(new URL('../engine/kabto.wasm', import.meta.url))).catch(async () => WebAssembly.compile(await (await fetch(new URL('../engine/kabto.wasm', import.meta.url))).arrayBuffer())).catch((e) => { compiled = null; throw e; }));

/** What the workers train together. rate: how large a step is, lines: how many pieces of the text each step reads. */
export const SIZES = {
  small: { tokens: 512, dim: 128, layers: 3, heads: 4, hidden: 336, ctx: 64 },
  medium: { tokens: 1024, dim: 192, layers: 4, heads: 6, hidden: 512, ctx: 96 },
};
// Measured on four texts with the same seed and the same time (crates/engine/README.md): a short text learns more with fewer
// pieces of words and a smaller model, a long one with more pieces. Shorter lines give more steps in the same time.
const TINY = { tokens: 320, dim: 96, layers: 2, heads: 4, hidden: 256, ctx: 64 }, MIDDLE = { tokens: 512, dim: 96, layers: 3, heads: 4, hidden: 256, ctx: 64 };

/** The size that learns most from a text of this many characters in the same time. */
export const fit = (chars) => (chars < 20_000 ? TINY : chars < 60_000 ? MIDDLE : { ...SIZES.small, tokens: 1024 });

/** The engine tests itself on the last tenth of what it gets. The end of a text is often unlike the rest (a list of names, a
 *  footer), and then the test misleads. So pieces from everywhere go to the end: every tenth one. */
export function spread(text) {
  const size = Math.max(100, Math.ceil(text.length / 100)), learn = [], test = [];
  for (let at = 0, i = 0; at < text.length; i++) {
    let to = Math.min(text.length, at + size);
    const line = text.indexOf('\n', to - 1), space = text.indexOf(' ', to);
    if (to === text.length) { /* the end */ } else if (line >= 0 && line < to + size / 2) to = line + 1; else if (space >= 0 && space < to + size / 2) to = space; else if (/[\udc00-\udfff]/.test(text[to] ?? '')) to++;
    (i % 10 === 5 ? test : learn).push(text.slice(at, to));
    at = to;
  }
  return learn.concat(test).join('');
}

// How many lines one step reads, as measured: 8 for the middle size (0.3 to 0.5 million weights), 4 for the others.
const lines = (weights) => (weights > 300_000 && weights < 500_000 ? 8 : 4);

class Helper {
  constructor() {
    this.w = new Worker(new URL('./engine-worker.js', import.meta.url));
    this.wait = new Map();
    this.n = 0;
    this.onNote = () => {};
    this.w.onmessage = ({ data }) => {
      if (!data.done) { this.onNote(data); return; }
      const p = this.wait.get(data.done);
      this.wait.delete(data.done);
      if (data.error) p?.reject(new Error(data.error)); else p?.resolve(data.out);
    };
    this.w.onerror = (e) => { for (const p of this.wait.values()) p.reject(new Error(e.message || 'worker')); this.wait.clear(); };
  }
  async do(job, more = {}, move = []) {
    if (more.text) more = { ...more, text: spread(more.text) };
    const module = await code();
    const id = ++this.n;
    return new Promise((resolve, reject) => { this.wait.set(id, { resolve, reject }); this.w.postMessage({ job, id, module, ...more }, move); });
  }
  stop() { this.w.postMessage({ job: 'stop' }); }
  end() { this.w.terminate(); for (const p of this.wait.values()) p.reject(new DOMException('', 'AbortError')); this.wait.clear(); }
}

/** A 3D file of a scene. kind: 'glb' or 'stl'. */
export async function mesh(numbers, kind, cells = 200) {
  const h = new Helper();
  try { return await h.do('mesh', { numbers, cells, kind: kind === 'glb' ? 0 : 1 }); } finally { h.end(); }
}

/** Light models for the games. list: [{numbers, cells}]. Gives [{data, idx, size, h}], or null where nothing came out. */
export async function smallMeshes(list) {
  const team = Array.from({ length: Math.max(1, Math.min(4, list.length, (navigator.hardwareConcurrency || 2) - 1)) }, () => new Helper()), out = [];
  let next = 0;
  const work = async (h) => {
    while (next < list.length) {
      const i = next++, { file } = await h.do('mesh', { ...list[i], kind: 2 });
      if (!file) { out[i] = null; continue; }
      const v = new DataView(file.buffer), n = v.getUint32(0, true), m = v.getUint32(4, true);
      out[i] = { data: file.slice(16, 16 + n * 16), idx: n < 65536 ? Uint16Array.from(new Uint32Array(file.slice(16 + n * 16).buffer, 0, m)) : new Uint32Array(file.slice(16 + n * 16).buffer, 0, m), size: v.getFloat32(8, true), h: v.getFloat32(12, true) };
    }
  };
  try { await Promise.all(team.map(work)); } finally { for (const h of team) h.end(); }
  return out;
}

/** One small model: made from a text, or opened from a file. */
export class Brain {
  #team = [];
  constructor() { this.first = new Helper(); this.info = null; this.text = ''; }

  static async open(file, text = '') {
    const b = new Brain();
    try { b.info = await b.first.do('open', { file: file.slice(), text }); } catch (e) { b.end(); throw e; } // a worker that failed gives its memory back
    if (!b.info.weights) { b.end(); throw new Error('format'); }
    b.text = text;
    return b;
  }

  /** Learns until `until` milliseconds of learning are over. A new model: give `size`. To go on with this one: leave it out.
   *  onNote gets {step, used, ms, stale, best, loss, exam?, sample?, last?}: `last` is a file to go on from, `file` the best model so far.
   *  Resolves with {step, used, why, best, stale, last, sample}; why: 'time', 'stop' or 'heart' (it only learned by heart from then on). */
  async train({ text, size, begin, from = 0, used = 0, until, step = 0, best, stale, onNote, onReady = () => {} }) {
    this.text = text;
    if (size) this.info = await this.first.do('start', { text, size, seed: 7 });
    if (!this.info.weights || this.info.tokens <= 16) throw new Error('short');
    const { weights } = this.info;
    // Shared memory is there only when the page is served with the two isolation headers; without it one worker does it all.
    const can = globalThis.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined';
    const team = can ? Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1)) : 1;
    const shared = team > 1 ? new SharedArrayBuffer(64 + 4 * 64 + team * weights * 4) : null;
    if (team > 1) {
      const { file } = await this.first.do('pack');
      this.#team = Array.from({ length: team - 1 }, () => new Helper());
      await Promise.all(this.#team.map((h) => h.do('open', { file: file.slice(), text })));
    }
    this.flags = shared && new Int32Array(shared, 0, 16);
    onReady({ ...this.info, team });
    this.first.onNote = onNote;
    try {
      const work = { team, from, used, until, step, best, stale, start: begin, weights, shared, rate: 2e-3, lines: Math.max(team, lines(weights)) };
      const [end] = await Promise.all([this.first, ...this.#team].map((h, me) => h.do('train', { ...work, me })));
      return end;
    } finally {
      this.first.onNote = () => {};
      for (const h of this.#team) h.end();
      this.#team = [];
      this.flags = null;
    }
  }
  stop() { if (this.flags) Atomics.store(this.flags, 2, 1); else this.first.stop(); }
  async write(start, { count = 80, heat = 0.6, seed = 1 } = {}) { return (await this.first.do('write', { start, count, heat, seed })).text; }
  async teach(ask, answer, onNote = () => {}) { this.first.onNote = onNote; try { return await this.first.do('teach', { ask, answer }); } finally { this.first.onNote = () => {}; } }
  async pack() { return (await this.first.do('pack')).file; }
  async gguf(name) { return (await this.first.do('gguf', { name })).file; }
  end() { this.first.end(); for (const h of this.#team) h.end(); }
}

/* ---------- the models stay in this browser ---------- */

// Two boxes: `list` holds a few words about each model, `models` the model itself with its text. So the list opens at once.
const DB = 'kabto-brain';
const open = () => new Promise((resolve, reject) => {
  const r = indexedDB.open(DB, 2);
  r.onupgradeneeded = () => {
    const db = r.result, t = r.transaction;
    const list = db.createObjectStore('list', { keyPath: 'id' }), models = db.createObjectStore('models', { keyPath: 'id' });
    if (!db.objectStoreNames.contains('one')) return;
    // Before, there was one model without a name.
    const old = t.objectStore('one').get('last');
    old.onsuccess = () => {
      if (old.result?.file) { list.put({ id: 'first', name: '', when: Date.now(), chars: old.result.text?.length ?? 0, why: 'time' }); models.put({ id: 'first', file: old.result.file, text: old.result.text ?? '' }); }
      db.deleteObjectStore('one');
    };
  };
  r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); resolve(r.result); };
  r.onerror = () => reject(r.error);
});
async function box(mode, act) {
  const db = await open();
  try { return await new Promise((resolve, reject) => { const t = db.transaction(['list', 'models'], mode), r = act(t.objectStore('list'), t.objectStore('models')); t.oncomplete = () => resolve(r?.result); t.onerror = () => reject(t.error); t.onabort = () => reject(t.error); }); } finally { db.close(); }
}
/** about: {id, name, when, chars, why, ...}, whole: {file, text, last?, run?}. Leave `whole` out to change only the first. */
export const keep = (about, whole) => box('readwrite', (list, models) => { if (whole) models.put({ ...whole, id: about.id }); return list.put(about); });
/** The newest first. */
export const listKept = async () => (await box('readonly', (list) => list.getAll()).catch(() => [])).sort((a, b) => b.when - a.when);
export const kept = (id) => box('readonly', (list, models) => models.get(id));
export const forgetOne = (id) => box('readwrite', (list, models) => { models.delete(id); return list.delete(id); });
export const forget = () => box('readwrite', (list, models) => { models.clear(); return list.clear(); }).catch(() => {});
