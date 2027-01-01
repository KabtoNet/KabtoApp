// Measures the search over documents: node tests/library_test.mjs [--all] [--module path/to/passages.js]
// The documents and questions are in tests/library/. For every question one passage is right. Counted: how often it is
// among the first 1, 3 and 5, and how often it is in what the model gets, for a small room (2,400 characters, a small
// model in the browser) and a larger one (8,400). For questions without an answer: how often the search says so.
// --all lists the misses of "tune", --held those of "held" too: whoever looks at them should write new ones.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const HERE = new URL('./library/', import.meta.url);
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : ''; };
const P = await import(arg('--module') ? pathToFileURL(resolve(arg('--module'))).href : '../app/js/passages.js');

/* ---------- the documents ---------- */

const pagesOf = (text) => (text.includes('\f') ? text.split('\f').map((t, i) => ({ at: `page ${i + 1}`, text: t.trim() })) : [{ at: '', text: text.trim() }]);
const docs = readdirSync(HERE).filter((f) => !['questions.txt', 'words.txt'].includes(f)).sort().map((name) => ({ name, parts: pagesOf(readFileSync(new URL(name, HERE), 'utf8')) }));
const real = docs.length;

// Others around them, written by rule: leases of the same house with other numbers, and letters that use the same words
// and answer nothing. A search that only works in an empty room is of no use.
let seed = 7;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
const flat14 = docs.find((d) => d.name === 'lease-flat-14.txt');
for (let n = 15; n < 27; n++) docs.push({ name: `lease-flat-${n}.txt`, parts: flat14.parts.map((p) => ({ at: p.at, text: p.text.replace(/\b14\b/g, n).replace('1,120', `1,${n}5`).replace('2,240', `2,${n}0`).replace('fourth', 'fifth') })) });
const SAY = {
  en: ['Thank you for your letter about the {a}.', 'We have asked the office to look at the {a} and the {b} again.', 'The {a} was on the list for the last meeting, but nobody had time for it.', 'My neighbour had the same trouble with the {a} last year.', 'Could you send me a copy of what you wrote about the {b}?', 'As for the {b}, I leave the choice to you.', 'I will be away for a while, so please write to my sister if the {a} comes up.', 'There is nothing new to say about the {b} at the moment.'],
  fr: ['Merci pour votre lettre au sujet de {a}.', 'Nous avons parlé de {a} et de {b} avec les voisins.', 'Je vous écrirai de nouveau quand je saurai plus sur {b}.', 'Pour {a}, il faut encore attendre une décision.'],
  de: ['Vielen Dank für Ihren Brief wegen {a}.', 'Über {a} und {b} haben wir im Büro gesprochen.', 'Wegen {b} melde ich mich wieder, sobald ich mehr weiß.', 'Mein Bruder kennt sich mit {a} besser aus als ich.'],
};
const ABOUT = {
  en: 'deposit,rent,key,door,battery,holiday,hotel,boiler,fridge,light,seat,pump,compost,plot,station,lamp,keeper,furniture,guarantee,wages,fire,discount,hedge,fee,garden,ship,lighthouse,limit,call,doctor,noise,price,stock,brake,day,month,city,bike'.split(','),
  fr: 'la piscine,la caution,le contrat,les lunettes,la porte,la garantie,la cotisation,le certificat,les enfants,la chambre'.split(','),
  de: 'der Garage,der Miete,der Kaution,der Kündigung,dem Schlüssel,dem Schnee,der Heizung,der Versicherung'.split(','),
};
for (let n = 0; n < 60; n++) {
  const lang = n % 4 === 1 ? 'fr' : n % 4 === 3 ? 'de' : 'en', one = () => ABOUT[lang][rnd(ABOUT[lang].length)];
  docs.push({ name: `letter-${n + 1}.txt`, parts: [{ at: '', text: Array.from({ length: 4 }, () => Array.from({ length: 6 }, () => SAY[lang][rnd(SAY[lang].length)].replaceAll('{a}', one()).replaceAll('{b}', one())).join(' ')).join('\n\n') }] });
}

/* ---------- the questions ---------- */

const questions = readFileSync(new URL('questions.txt', HERE), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => {
  const [set, lang, doc, has, ...q] = l.split('|').map((x) => x.trim());
  return { set, lang, doc: doc === '-' ? '' : doc, has, q: q.join('|') };
});
const flatten = (t) => t.replace(/\s+/g, ' ');
const wrong = [];
for (const q of questions) if (q.doc) {
  const d = docs.find((x) => x.name === q.doc);
  if (!d?.parts.some((p) => flatten(p.text).includes(q.has))) wrong.push(`${q.doc} does not hold: ${q.has}`);
}
if (wrong.length) { console.log(wrong.join('\n')); process.exit(1); }

/* ---------- measured through find(), what a chat uses ---------- */

const right = (p, q) => p.file === q.doc && flatten(p.text).includes(q.has.replace(/^\| /, ''));
const ranks = (q) => { const { passages } = P.find(docs, q.q, 40_000); return passages.filter((p) => p.score > 0).sort((a, b) => b.score - a.score).findIndex((p) => right(p, q)) + 1; };
const says = (g) => g.fits ?? g.found; // the first version only had found
const measured = questions.map((q) => {
  const small = P.find(docs, q.q, 2400), large = P.find(docs, q.q, 8400);
  return { ...q, rank: q.doc ? ranks(q) : 0, small: q.doc && small.fits !== false && small.passages.some((p) => right(p, q)), large: q.doc && large.fits !== false && large.passages.some((p) => right(p, q)), found: says(small) };
});
const share = (list, test) => (list.length ? `${String(Math.round((100 * list.filter(test).length) / list.length)).padStart(3)}%` : '  - ');
const table = [];
const line = (name, list) => {
  const has = list.filter((r) => r.doc), none = list.filter((r) => !r.doc);
  table.push(`${name.padEnd(22)} ${String(has.length).padStart(3)} questions   first ${share(has, (r) => r.rank === 1)}   in 3 ${share(has, (r) => r.rank && r.rank <= 3)}   in 5 ${share(has, (r) => r.rank && r.rank <= 5)}   given, small room ${share(has, (r) => r.small)}   larger ${share(has, (r) => r.large)}`
    + (none.length ? `   no answer: said so ${none.filter((r) => !r.found).length} of ${none.length}` : '') + (has.length ? `   wrongly refused ${has.filter((r) => !r.found).length}` : ''));
};
const of = (...sets) => measured.filter((r) => sets.includes(r.set));
console.log(`${docs.length} documents (${real} written, ${docs.length - real} made around them), ${questions.length} questions`);
line('tune', of('tune')); line('held', of('held')); line('tune + held', of('tune', 'held'));
line('  English', of('tune', 'held').filter((r) => r.lang === 'en')); line('  other languages', of('tune', 'held').filter((r) => r.lang !== 'en')); line('cross (not counted)', of('cross'));
console.log(table.join('\n'));
if (process.argv.includes('--cover')) for (const q of questions) if (q.set === 'tune') { const { hits } = P.search(docs.map((d) => ({ name: d.name, index: P.index(d.parts, d.name) })), q.q); console.log((hits[0]?.cover ?? 0).toFixed(2), Math.max(0, ...hits.slice(0, 5).map((h) => h.cover)).toFixed(2), q.doc ? '' : 'NONE', q.q, P.keyWords(q.q).join(' ')); }
if (process.argv.includes('--all')) for (const r of measured.filter((x) => process.argv.includes('--held') || x.set !== 'held')) if (r.doc ? r.rank !== 1 || !r.small : r.found) console.log(`${r.set} ${r.doc ? `rank ${r.rank || '-'}${r.small ? '' : ', not in the small room'}${r.found ? '' : ', refused'}` : 'found something'}: ${r.q}`);

if (arg('--module')) process.exit(0);

/* ---------- the parts, one by one ---------- */

let bad = 0;
const ok = (what, yes, more = '') => { if (!yes) { bad++; console.log('FAIL ', what, more); } };
const one = (text, name = 'a.txt', at = '') => [{ at, text }].flatMap((p) => P.split([p], name).map((x) => ({ ...x, text: P.textOf([p], x) })));

const long = one(`${'A sentence that says very little about anything at all. '.repeat(120)}`);
ok('no passage is longer than the limit', long.every((p) => p.text.length <= 1001) && long.length > 5, long.map((p) => p.text.length));
ok('nothing is lost', long.map((p) => p.text).join(' ').replace(/\s+/g, '') === 'A sentence that says very little about anything at all.'.repeat(120).replace(/\s+/g, ''));
ok('text without a space or an end is cut', one('x'.repeat(5000)).every((p) => p.text.length <= 1001));
const rows = one(`Item | Cost\n${Array.from({ length: 80 }, (_, i) => `Thing number ${i} | ${i * 3}`).join('\n')}`);
ok('every piece of a table starts with its first row', rows.length > 1 && rows.every((p) => p.text.startsWith('Item | Cost')));
ok('a numbered list is not a row of headings', one('1. Buy milk\n2. Buy bread\n3. Go home').length === 1);
ok('code has no headings', one('IMPORTANT_NAME\n\ndef f():\n    return 1 and something that is long enough to be a line', 'a.py').every((p) => !p.head.length));
const paged = Array.from({ length: 5 }, (_, i) => ({ at: `page ${i + 1}`, text: `Yearly report\nThis is what page ${i + 1} says about the matter in some more words than one.\n${i + 1} / 5` }));
ok('what stands on every page is counted once', P.split(paged, 'a.pdf').filter((p) => P.textOf(paged, p).includes('Yearly report')).length === 1 && !P.split(paged, 'a.pdf').some((p) => / \/ 5/.test(P.textOf(paged, p))));
ok('empty documents', P.split([{ at: '', text: '' }]).length === 0 && P.index([], 'x').passages.length === 0 && P.search([], 'what').hits.length === 0 && P.search([{ name: 'a', index: P.index([{ at: '', text: 'word' }]) }], '?!').hits.length === 0);

for (const [a, b, least, most] of [['cancel', 'cancelled', 0.9, 1], ['fee', 'fees', 0.9, 1], ['key', 'keys', 0.9, 1], ['pay', 'paid', 0.9, 1], ['frist', 'kundigungsfrist', 0.5, 0.5], ['resilier', 'resiliation', 0.6, 0.9], ['month', 'monte', 0, 0], ['lease', 'least', 0, 0], ['1450', '1451', 0, 0], ['a12', 'a13', 0, 0], ['car', 'care', 0, 0]]) { const k = P.alike(a, b); ok(`${a} and ${b}`, k >= least && k <= most, k); }
ok('numbers', P.words('1,450 euros, 1.450 Euro, 3,5 %, v2').join(' ') === '1450 euros 1450 euro 3.5 v2', P.words('1,450 euros, 1.450 Euro, 3,5 %, v2').join(' '));

const twice = [{ name: 'a.txt', parts: docs[0].parts }, { name: 'copy of a.txt', parts: docs[0].parts }], got = P.find(twice, 'How many calls a minute are allowed?', 1200).passages.map((p) => p.text);
ok('a second copy of a document adds nothing', got.length && new Set(got).size === got.length, got.length);
const small = [{ name: 'x', index: P.index([{ at: '', text: '# One\n\nThe first part speaks about apples and how they are stored in winter, in a dry and cool room.\n\n# Two\n\nThe second part speaks about pears, which do not keep and are eaten soon after they are picked.' }]) }];
ok('another ranking can join', P.search(small, 'zebra', { more: [['0:1']] }).hits[0]?.p === 1 && P.search(small, 'zebra').hits.length === 0);

const three = [{ at: 'page 2', text: 'On signing, the tenant hands over a security deposit of 1,880 euros.' }, { at: '', text: 'Small repairs are for the tenant: light bulbs, tap washers.' }];
for (const [said, want] of [
  ['The deposit is 1,880 euros. The sky is blue.', 'The deposit is 1,880 euros [1]. The sky is blue.'],
  ['Light bulbs are small repairs for the tenant [1].', 'Light bulbs are small repairs for the tenant [2].'],
  ['Something else [9].', 'Something else.'],
  ['```\nsecurity deposit 1,880 [1]\n```', '```\nsecurity deposit 1,880 [1]\n```'],
  ['I did not find this in the documents.', 'I did not find this in the documents.'], ['', '']]) { const { text } = P.cite(said, three.map((p) => ({ file: 'a', ...p }))); ok(`the marks of: ${said}`, text === want, text); }

/* ---------- search words from a model: found before, found after, with words written by hand in the place of a model ---------- */

const S = await import('../app/js/search-words.js'), { languageOf } = await import('../app/js/answers.js');
const hard = readFileSync(new URL('words.txt', HERE), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => { const [set, kind, doc, has, q, w] = l.split('|').map((x) => x.trim()); return { set, kind, doc: doc === '-' ? '' : doc, has, q, w: w.split(',').map((x) => x.trim()) }; });
const shelf = docs.map((d) => ({ ...d, index: P.index(d.parts, d.name), lang: languageOf(d.parts[0].text) }));
for (const q of hard) if (q.doc && !shelf.find((d) => d.name === q.doc)?.parts.some((p) => flatten(p.text).includes(q.has))) ok(`${q.doc} holds: ${q.has}`, false);
// The steps of readLibrary() in library-chat.js. few: only the first two words, as from a model that understood little.
const asked = (q, few) => {
  // A question in another language goes to the documents of one language: that is when it is a question in another language.
  const own = q.kind === 'language' ? shelf.filter((d) => d.lang === shelf.find((x) => x.name === q.doc).lang) : shelf, langs = [...new Set(own.map((d) => d.lang))].filter(Boolean).slice(0, 3);
  const good = (g) => g.found && P.choose(own, g.hits.slice(0, 80), 2400).some((p) => right(p, q)), plain = P.search(own, q.q), why = S.needsWords({ found: plain.found, langs }, q.q);
  const more = why ? S.searchMore(own, q.q, S.readWords((few ? q.w.slice(0, 2) : q.w).join(', '), q.q)) : plain, after = more.found ? more : plain;
  return { before: good(plain), after: good(after), saidBefore: plain.found, saidAfter: after.found, asks: !!why };
};
const both = (set, few) => { const l = hard.filter((q) => q.set === set).map((q) => ({ ...q, ...asked(q, few) })), n = (f) => l.filter(f).length, line = (k, name) => `${name}: ${n((q) => q.kind === k && q.before)} -> ${n((q) => q.kind === k && q.after)} of ${n((q) => q.kind === k)}`; return { l, text: `${line('language', 'another language')}   ${line('words', 'other words')}   no answer, said so: ${n((q) => !q.doc && !q.saidBefore)} -> ${n((q) => !q.doc && !q.saidAfter)} of ${n((q) => !q.doc)}`, found: n((q) => q.doc && q.after), before: n((q) => q.doc && q.before), of: n((q) => q.doc), none: n((q) => !q.doc && !q.saidAfter), empty: n((q) => !q.doc) }; };
console.log('\nSearch words, written by hand as a STAND-IN for a model: given to a small model, before -> after');
for (const few of [false, true]) for (const set of ['tune', 'held']) { const r = both(set, few); console.log(`${set}${few ? ', only two words' : ''}`.padEnd(22), r.text); if (process.argv.includes('--all')) for (const q of r.l) if (q.doc ? !q.after : q.saidAfter) console.log('   ', q.q, '|', q.asks ? 'asked' : 'not asked'); }
{ const a = both('held', false), few = both('held', true); ok('with search words nearly all of the hard questions find their passage', a.found >= a.of - 1 && a.found >= a.before * 2, `${a.before} ${a.found}`); ok('two words are better than none', few.found > few.before, few.found); ok('a question without an answer mostly still has none: 4 of 6 today, 5 of 6 before', a.none >= a.empty - 2 && few.none >= few.empty - 1, `${a.none} ${few.none}`); }
{ const easy = questions.filter((q) => q.doc && q.set !== 'cross').map((q) => { const d = shelf.find((x) => x.name === q.doc), own = shelf.filter((x) => x.lang === d.lang), g = P.search(own, q.q); return S.needsWords({ found: g.found, langs: [d.lang].filter(Boolean) }, q.q); }); ok('an ordinary question does not ask the model for words', easy.filter(Boolean).length <= easy.length * 0.1, `${easy.filter(Boolean).length} of ${easy.length}`); }
for (const [said, want] of [['Kaution, Mietvertrag, Garage', 'Kaution|Mietvertrag|Garage'], ['Here are the words: Kaution, Miete.', 'Kaution|Miete'], ['1. Kaution\n2. **Miete**\n- Garage', 'Kaution|Miete|Garage'], ['The deposit is 1,880 euros. The weather is lovely [99]. A dog or a cat is allowed.', ''], ['<think>Kaution, no</think>押金、合同', '押金|合同'], ['<think>Kaution, Miete', ''], ['', ''], [null, ''], ['deposit, DEPOSIT, deposits', ''], [`a${',b'.repeat(5000)}`, ''], ['w1x, w2x, w3x, w4x, w5x, w6x, w7x, w8x, w9x', 'w1x|w2x|w3x|w4x|w5x|w6x|w7x|w8x']]) { const got = S.readWords(said, 'How much is the deposit?').join('|'); ok(`words in: ${String(said).slice(0, 40)}`, got === want, got); }

// A whole file has no gaps: "..." between two pieces says that something was left out, and a model then says that the text is cut off.
{ const page = (w) => Array.from({ length: 60 }, (_, i) => `The ${w} number ${i} says one thing.`).join(' '), notes = { name: 'n.pdf', parts: [{ at: 'page 1', text: page('first') }, { at: 'page 2', text: page('second') }] }, got = P.find([notes], 'Summarize this', 50_000), said = P.withPassages('Summarize this', got);
  ok('a whole page goes in one piece', got.whole && got.passages.length > 2 && said.split('\n...\n').length === 2 && said.split('[page 1]').length === 2 && notes.parts.every((p) => said.replace(/\s+/g, ' ').includes(p.text)));
  const rows = { name: 't.csv', parts: [{ at: '', text: `Name,Amount\n${Array.from({ length: 200 }, (_, i) => `person ${i},${i}`).join('\n')}` }] };
  ok('the head of a whole table stands there once', P.withPassages('x', P.find([rows], 'x', 50_000)).split('Name,Amount').length === 2); ok('some passages keep their gaps', P.withPassages('second', P.find([notes], 'second number 40', 2000)).includes('some passages')); }

// The numbers of today, with a little room. Raise them when the search gets better.
const all = of('tune', 'held'), n = (test, list) => list.filter(test).length / list.length, has = all.filter((r) => r.doc), none = all.filter((r) => !r.doc);
ok('right passage first in 88%', n((r) => r.rank === 1, has) >= 0.88); ok('among five in 95%', n((r) => r.rank && r.rank <= 5, has) >= 0.95); ok('given to a small model in 91%', n((r) => r.small, has) >= 0.91); ok('says that there is no answer in 85%', n((r) => !r.found, none) >= 0.85);
console.log(bad ? `FAILED ${bad}` : 'all passed');
process.exit(bad ? 1 : 0);
