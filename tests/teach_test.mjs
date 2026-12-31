// Which texts Teach warns about, before anything learns. node tests/teach_test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { look, sentences } from '../app/js/teach-text.js';
import { fit, SIZES, spread } from '../app/js/engine.js';

const file = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const tests = {
  'texts are left alone, in every script'() { for (const f of ['handbook.md', 'fridge-manual.txt', 'piscine.txt', 'mietvertrag.txt', 'prokat.txt', 'library-ja.txt', 'rice-cooker-zh.txt', 'ricette.md', 'lighthouse.txt']) assert.equal(look(file(`library/${f}`)), '', f); assert.equal(look(file('../crates/engine/src/model.rs')), '', 'code'); },
  'pages, data, numbers and blocks are named'() {
    assert.equal(look(file('../site/index.html')), 'page'); assert.equal(look(file('../app/skills.json').slice(0, 200) + JSON.stringify(Array.from({ length: 200 }, (_, i) => ({ id: i, a: 'x' })))), 'data');
    assert.equal(look('12.5;88.1;903\n'.repeat(80)), 'signs'); assert.equal(look('QmFzZTY0aXNub3RhdGV4dGF0YWxsYnV0aXRsb29rc2xpa2VvbmU'.repeat(20)), 'block'); assert.equal(look(''), '');
  },
  'the sentences of data'() {
    assert.equal(sentences('[{"id":"a9","content":{"parts":["Hello, how are you?","ok"]}},{"parts":["It rains again today."]}]'), 'Hello, how are you?\n\nIt rains again today.');
    assert.equal(sentences('{"text":"The first line is here."}\n{"text":"The second one too."}\nbroken'), 'The first line is here.\n\nThe second one too.');
  },
  'every length of text gets a size the engine accepts'() { for (const n of [2000, 10_000, 100_000, 3_000_000]) { const s = fit(n); assert(s.tokens >= 256 && s.dim % s.heads === 0 && (s.dim / s.heads) % 2 === 0, n); } assert(SIZES.medium.dim > SIZES.small.dim); },
  'the part for the test comes from the whole text, and nothing is lost'() {
    for (const t of [file('library/handbook.md'), 'ab 🙂🙂🙂🙂 '.repeat(3000), '🙂'.repeat(4000), Array.from({ length: 5000 }, (_, i) => `line ${i}`).join('\n')]) { const s = spread(t); assert.equal(s.length, t.length); assert(s.isWellFormed()); assert.deepEqual([...s].sort().join(''), [...t].sort().join('')); assert.equal(spread(t), s); }
    const held = spread(Array.from({ length: 5000 }, (_, i) => `line ${i}`).join('\n')).slice(-4000).match(/\d+/g).map(Number); assert(Math.min(...held.slice(1, -1)) < 1500 && Math.max(...held) > 4000);
  },
};
let bad = 0;
for (const [name, run] of Object.entries(tests)) { try { run(); console.log('ok   ', name); } catch (e) { bad++; console.log('FAIL ', name, '\n', e.message); } }
process.exit(bad ? 1 : 0);
