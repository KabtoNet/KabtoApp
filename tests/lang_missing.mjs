// Which sentences a language does not have yet. They stay in English in the app.
// node tests/lang_missing.mjs            how many, for each language and part
// node tests/lang_missing.mjs fr         every one, as the lines that app/js/lang/fr.js needs
// node tests/lang_missing.mjs fr launch  only one part
// node tests/lang_missing.mjs --same fr  the ones that are there, but the same as in English
// The part "reports" is app/js/lang/reports/fr.js: the sentences of report-words.js.
// What stays English on purpose is left out: see STAYS.
import { W, LANGS } from '../app/js/words.js';
import { EN } from '../app/js/report-words.js';
const args = process.argv.slice(2), same = args.includes('--same'), [only, part] = args.filter((a) => a !== '--same');
// Names, signs, what only a model reads, and the examples for a box that reads English (games: French too).
const STAYS = /^(app\.name|connection\.(ok|inBrowser)|connect\.\w+\.name|connect\.browser\.size|web\.places|web\.errors\.(said|forModel)|tools\.deniedForModel|long\.(system|so|part|prompt)|check\.prompt|scene\.(title|placeholder)|game\.placeholder(Next)?|(seal|agent|skills\.seal)\.title|sidebar\.seal|seal\.chain|settings\.(chain|health\.issues)|prize\.text|launch\.(fields\.(x|telegram)|wallet\.part)|extensions\.list\.unix|tables\.is\.[<>]=?|reports\.(n|day|date|locale|percent|glue|titles\.stage))$/;
const leaf = (v) => typeof v === 'string' || typeof v === 'function' || Array.isArray(v); // a list is replaced as a whole
/** The sentences of all that mine has not: [the way to it, the English one] */
export function missing(all, mine, at = [], test = (a, b) => b === undefined) {
  return Object.entries(all).flatMap(([k, v]) => {
    const has = mine?.[k];
    if (leaf(v)) return v !== '' && !STAYS.test([...at, k].join('.')) && test(v, has) ? [[[...at, k], v]] : [];
    return v && typeof v === 'object' ? missing(v, has, [...at, k], test) : [];
  });
}
const langs = LANGS.slice(1).map(([id]) => id).filter((id) => !only || id === only);
if (!langs.length) { console.log(`no language "${only}". There are ${LANGS.slice(1).map(([id]) => id).join(', ')}`); process.exit(1); }
for (const id of langs) {
  const mine = { ...(await import(`../app/js/lang/${id}.js`)).default, reports: (await import(`../app/js/lang/reports/${id}.js`)).default };
  const list = missing({ ...W, reports: EN }, mine, [], same ? (a, b) => typeof a === 'string' && a === b && /[a-z]{3}/i.test(a) : undefined).filter(([way]) => !part || way[0] === part);
  if (only) { for (const [way, v] of list) console.log(`${way.join('.')}: ${typeof v === 'function' ? String(v) : JSON.stringify(v)}`); console.log(`\n${id}: ${list.length} ${same ? 'the same as in English' : 'missing'}`); continue; }
  const parts = {}; for (const [way] of list) parts[way[0]] = (parts[way[0]] ?? 0) + 1;
  console.log(`${id}  ${String(list.length).padStart(4)}  ${Object.entries(parts).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}`);
}
