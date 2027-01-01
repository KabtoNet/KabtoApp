// market-find.js: what Kabto Market reads out of the text of a skill, and the search of its sentence "I need my AI to ...". It runs on
// this device and sends nothing. No page is needed to use it: tests/market_find_test.mjs does not have one.

/** The name for people: the format wants small letters and hyphens. */
export const title = (name) => { const t = name.replace(/-+/g, ' ').trim(); return t ? t[0].toLocaleUpperCase() + t.slice(1) : name; };

/** "Turns meeting notes into tasks: who does what" as the end of the sentence: "turn meeting notes into tasks". */
export function jobOf({ name, description }) {
  let d = /^[^.:;(]*/.exec(description.trim())[0].trim();
  if (!d || /^(use|used|when|a|an|the|this|for)\b/i.test(d)) return `use ${title(name)}`;
  if (d.length > 60) d = d.slice(0, 61).replace(/[\s,]+\S*$/, '');
  return d.replace(/^\S+/, (w) => {
    if (!/^[A-Z]?[a-z]+$/.test(w)) return w; const l = w.toLowerCase();
    return /(?:ss|us|is)$/.test(l) || !l.endsWith('s') ? l : l.endsWith('ies') ? `${l.slice(0, -3)}y` : /(?:sh|ch|x|ss|zz)es$/.test(l) ? l.slice(0, -2) : l.slice(0, -1);
  });
}

/* ---------- the example of the maker: the last part of the text ---------- */

const PARTS = ['Request', 'Without', 'With'];
/** {ask, without, with}, or null when the maker wrote none in this form. It is an example of the maker, never an answer that Kabto saw. */
export function exampleOf(body) {
  const at = body.search(/^## Example[ \t]*$/m); if (at < 0) return null;
  const found = Object.fromEntries(body.slice(at).split(/^### /m).slice(1).map((p) => { const i = p.indexOf('\n'); return [p.slice(0, i < 0 ? p.length : i).trim(), i < 0 ? '' : p.slice(i).trim()]; }));
  return PARTS.every((p) => found[p]) ? { ask: found.Request, without: found.Without, with: found.With } : null;
}
export const withExample = (rules, e) => (e ? `${rules.trim()}\n\n## Example\n\nWritten by hand as an example. Its names and numbers are invented: never use them in a real answer.\n\n### Request\n\n${e.ask.trim()}\n\n### Without\n\n${e.without.trim()}\n\n### With\n\n${e.with.trim()}\n` : rules.trim());

/* ---------- the search ---------- */

const SKIP = new Set('a an the to for of on in at and or it its is be i me my mine we our you your this that these with from by into before after when until not no do does can please some any one'.split(' '));
const stem = (w) => (w.length < 4 ? w : w.replace(/ies$/, 'y').replace(/(?:ing|ed|es|s|e)$/, (x, i) => (i > 2 ? '' : x)));
const set = (t) => new Set(t.split(' ').map(stem));
const WEAK = set('read write make find turn help get give need want use explain describe answer check create tell ask say look understand work thing new good'); // they fit almost every job
const SAME = ['contract lease rental agreement nda clause', 'task todo action', 'meeting minutes call', 'customer client complaint complain angry unhappy support buyer', 'letter tax office official administration', 'invoice bill payment unpaid overdue reminder', 'quiz study learn exam revise test school homework', 'report update status summary', 'bug incident outage error crash', 'feedback review comment', 'handover holiday vacation replacement colleague'].map(set);
const words = (t) => (t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => !SKIP.has(w)).map(stem);
/** At most one letter added, lost or changed, or two that changed places. */
function near(a, b) {
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++; const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x === y.slice(1) || x.slice(1) === y || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}
const fit = (q, w) => (q === w ? 1 : SAME.some((g) => g.has(q) && g.has(w)) || (q.length > 2 && w.startsWith(q)) ? 0.7 : near(q, w) ? 0.5 : 0);
/** The words of a skill with their weights, made once. */
export const index = ({ name, description, body }) => [[words(jobOf({ name, description })), 4], [words(name), 4], [words(description), 3], [[...new Set(words(body.slice(0, 6000)))], 1]];
/** list: [{index}]. Without a word that says something, all of them ('start'). Otherwise those that fit, best first ('found'), or 'none'. */
export function find(text, list) {
  const all = words(text.slice(0, 200)), strong = all.filter((w) => !WEAK.has(w) && w.length > 2); if (!strong.length) return { kind: 'start', list };
  const hits = list.map((x) => {
    const score = (q) => Math.max(0, ...x.index.flatMap(([ws, weight]) => ws.map((w) => fit(q, w) * weight))), each = strong.map(score);
    return { x, part: each.filter((n) => n >= 1.5).length / strong.length, score: each.reduce((a, b) => a + b, 0) + all.filter((w) => WEAK.has(w)).reduce((a, q) => a + score(q) / 8, 0) };
  }).filter((h) => h.part >= 0.34).sort((a, b) => b.score - a.score);
  return hits.length ? { kind: 'found', list: hits.map((h) => h.x) } : { kind: 'none', list: [] };
}
