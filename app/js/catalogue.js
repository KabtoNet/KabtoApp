// catalogue.js: the rules of the list of all models. Which are open, which fit a computer, filters, order, suggestions.
// Nothing here draws, asks a site or has words for the person: catalogue-view.js does. Tested by tests/catalogue_test.mjs.
//
// An entry is what listModels() of openrouter.js gives:
// {id, name, context, free, prompt, completion, created, sees, tools, weights, published}, with null for what the list does not say.
import { MAKERS, ONLY, familyOf, makerOf } from './open-models.js';

export const KEEP_MS = 24 * 60 * 60_000; // a copy of the list stays on this device for a day
export const MEMORY = [8, 16, 24, 32, 48, 64, 128]; // GB, what a person can choose
const SYSTEM_GB = 3; // the system and the browser need some of it too
const WORDS = 0.75; // English words in a token, about

/* ---------- facts of one model ---------- */

/** Open: the list says so and where its files are. When it does not say: only from a maker in open-models.js. In doubt: no. */
export function isOpen({ id, weights, published = null }) {
  if (!weights || published === false) return false;
  if (published) return true;
  if (!makerOf(id)) return false;
  const only = ONLY[id.toLowerCase().replace(/^~/, '').split('/')[0]];
  return !only || only.test(id.toLowerCase());
}

const slug = (id) => id.toLowerCase().split('/').at(-1).split(':')[0];

/** "OpenAI: gpt-oss-120b (free)" -> {maker, name}. The badge says free, so the name does not. */
export function nameParts(m) {
  const at = m.name.indexOf(': '), name = at > 0 ? m.name.slice(at + 2) : m.name;
  return { maker: at > 0 ? m.name.slice(0, at) : m.id.includes('/') ? m.id.split('/')[0].replace(/^~/, '') : '', name: name.replace(/\s*\(free\)$/i, '') || m.id };
}

/** Billions of parameters, when the name says it: "qwen3.5-9b" -> 9. A second number, "35b-a3b", is the part at work at a time. */
export function sizeOf({ id }) {
  const m = /(?:^|[-_])(?:(\d+)x)?(\d+(?:\.\d+)?)b(?=$|[-_])/.exec(slug(id));
  return m ? Number(m[2]) * Number(m[1] ?? 1) : null;
}

/** 'code' when the name says it was made for code. 'odd' for one that does not chat: a filter, a reader of scans and the like. */
export function kindOf({ id }) {
  const s = slug(id);
  if (/(^|[-_])(guard|safeguard|moderation|embed\w*|rerank\w*|ocr|base|math|translat\w*|roleplay)(?=$|[-_])|guard/.test(s)) return 'odd';
  return /(^|[-_])cod(e|er|ex|ing)(?=$|[-_\d])|(?<!de|en)coder|devstral|codestral/.test(s) ? 'code' : '';
}

/** Words that fit at once, rounded to two digits: 131072 -> 98000 */
export const wordsIn = (tokens) => (tokens ? round(tokens * WORDS) : null);
const round = (n) => { const p = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1); return Math.round(n / p) * p; };

/** US dollars for a million words: {read, write}, or null when there is no fixed price. */
export function costOf(m) {
  if (m.prompt === null || m.completion === null) return null;
  return { read: Number(m.prompt) * 1e6 / WORDS, write: Number(m.completion) * 1e6 / WORDS };
}
const total = (m) => { const c = costOf(m); return m.free ? 0 : c ? c.read + c.write : Infinity; };

/* ---------- on this computer ---------- */

// "gemma4:12b" is "gemma-4-12b-it" in the list. Only the plain version counts: a tail that is not known may be another model.
const TAIL = /^(it|instruct|chat|a\d+b)$/;
function sameModel(s, ollama) {
  const [family, size] = ollama.split(':'), parts = s.split('-'), plain = (list) => list.join('');
  const want = family.replaceAll('-', '');
  const at = size ? parts.indexOf(size) : parts.findIndex((_, i) => plain(parts.slice(0, i + 1)) === want) + 1;
  if (at < 1) return false;
  return plain(parts.slice(0, at)) === want && parts.slice(size ? at + 1 : at).every((t) => TAIL.test(t));
}

/** The same model in the library of Ollama: {ollama, gb, license}, or null. Only what open-models.js knows. */
export function homeOf({ id }) {
  const maker = MAKERS.find((m) => m.id === makerOf(id));
  const run = maker?.run.find(([name]) => sameModel(slug(id), name));
  return run ? { ollama: run[0], gb: run[1], license: run[2] } : null;
}

/** Does a model that needs gb of free memory fit a computer with `memory` GB? Not known: no. */
export const fits = (gb, memory) => memory > 0 && gb + SYSTEM_GB <= memory;

/* ---------- search, filters, order ---------- */

/** The list with its facts worked out once, so that a filter over thousands is quick. */
export const prepare = (list) => list.map((m) => {
  const { maker, name } = nameParts(m);
  return { ...m, maker, short: name, open: isOpen(m), home: homeOf(m), size: sizeOf(m), kind: kindOf(m), find: plain(`${m.name} ${m.id}`) };
});
const plain = (s) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}.]+/gu, ' ');

const TESTS = { free: (m) => m.free, open: (m) => m.open, sees: (m) => m.sees === true, tools: (m) => m.tools === true, fits: (m, memory) => !!m.home && fits(m.home.gb, memory) };
export const FILTERS = Object.keys(TESTS);
const ORDER = {
  newest: (a, b) => (b.created ?? 0) - (a.created ?? 0),
  price: (a, b) => (total(a) === total(b) ? 0 : total(a) - total(b)), // Infinity - Infinity is no number
  room: (a, b) => (b.context ?? 0) - (a.context ?? 0),
};
export const ORDERS = Object.keys(ORDER);

/** Every word must be there, every filter must say yes. */
export function choose(list, { text = '', on = [], order = 'newest', memory = 0 } = {}) {
  const words = plain(text).split(' ').filter(Boolean);
  return list.filter((m) => words.every((w) => m.find.includes(w)) && on.every((f) => TESTS[f](m, memory))).sort(ORDER[order] ?? ORDER.newest);
}

/** What one row of makers offers: the open ones first, of these the free ones first, then the newest. No filters and no readers of scans.
 *  family 'free': every free one, from whoever. */
export function ofFamily(list, family) {
  return list.filter((m) => m.kind !== 'odd' && (family === 'free' ? m.free : familyOf(m.id) === family)).sort((a, b) => b.open - a.open || b.free - a.free || ORDER.newest(a, b));
}

/** The free model to offer after one that refused: another one than those in `tried`, the ones that "Pick for me" would take first. */
export function nextFree(list, tried) {
  const left = list.filter((m) => m.free && !tried.has(m.id));
  return pickOnline(left)[0]?.model ?? ofFamily(left, 'free').find((m) => !m.id.startsWith('openrouter/')) ?? null;
}

/* ---------- pick for me ---------- */

export const PURPOSES = ['everyday', 'code', 'documents', 'pictures', 'tools'];
const MOST = 3;
const YEAR = 365 * 86_400;

// One of each maker, so that the three are really different.
function different(list, maker) {
  const had = new Set();
  return list.filter((m) => !had.has(maker(m)) && had.add(maker(m))).slice(0, MOST);
}

/** At most three open models of the list, from makers that Kabto knows. [{model, why}]; why: 'code', 'room', 'sees', 'tools', 'new' or 'cheap', a fact and not a judgement. */
export function pickOnline(list, { purpose = 'everyday', free = true, now = Date.now() } = {}) {
  let all = list.filter((m) => m.open && makerOf(m.id) && m.kind !== 'odd' && !(m.size && m.size < 4) && (free ? m.free : costOf(m)));
  if (purpose === 'code') { const made = all.filter((m) => m.kind === 'code'); if (made.length) all = made; } else all = all.filter((m) => m.kind !== 'code');
  if (purpose === 'pictures') all = all.filter((m) => m.sees);
  if (purpose === 'tools') all = all.filter((m) => m.tools);
  if (purpose === 'documents') return different(all.filter((m) => m.context).sort((a, b) => ORDER.room(a, b) || ORDER.price(a, b)), (m) => makerOf(m.id)).map((model) => ({ model, why: 'room' }));
  const fresh = all.filter((m) => m.created && now / 1000 - m.created < YEAR);
  all = (fresh.length >= MOST ? fresh : all).sort(ORDER.newest);
  if (!free) all = all.slice(0, 12).sort(ORDER.price); // of the newest, those that cost least
  return different(all, (m) => makerOf(m.id)).map((model) => ({ model, why: purpose === 'code' && model.kind === 'code' ? 'code' : { pictures: 'sees', tools: 'tools' }[purpose] ?? (free ? 'new' : 'cheap') }));
}

/** At most three for this computer, the largest that fit first. [{ollama, gb, license, maker}] */
export function pickHere({ purpose = 'everyday', memory = 0 } = {}) {
  const all = MAKERS.filter((m) => purpose !== 'pictures' || m.sees)
    .flatMap((m) => m.run.filter(([, gb]) => fits(gb, memory)).map(([ollama, gb, license]) => ({ ollama, gb, license, maker: m.name })));
  return different(all.sort((a, b) => b.gb - a.gb), (m) => m.maker);
}

/* ---------- the copy on this device ---------- */

const FIELDS = ['id', 'name', 'context', 'free', 'prompt', 'completion', 'created', 'sees', 'tools', 'weights', 'published'];
/** Text for the storage: the names of the fields once, then only values. */
export const pack = (list, at = Date.now()) => JSON.stringify({ at, fields: FIELDS, rows: list.map((m) => FIELDS.map((f) => m[f] ?? null)) });
/** {at, list}, or null when it is damaged, from another version or older than a day. */
export function unpack(text, now = Date.now()) {
  let kept;
  try { kept = JSON.parse(text); } catch { return null; }
  if (!kept || !(now - kept.at >= 0 && now - kept.at < KEEP_MS) || String(kept.fields) !== String(FIELDS) || !Array.isArray(kept.rows) || !kept.rows.length) return null;
  const list = kept.rows.filter(Array.isArray).map((r) => Object.fromEntries(FIELDS.map((f, i) => [f, r[i]])));
  return list.every((m) => typeof m.id === 'string' && typeof m.name === 'string') ? { at: kept.at, list } : null;
}
