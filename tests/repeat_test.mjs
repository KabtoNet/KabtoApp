// An answer others can check: the record, how it is read, and what a second run says. No model runs here: tests/repeat_model.py does that.
import a from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ASK_MOST, ENGINE, RECORD_MOST, WRITE_MOST, canRepeat, compareRun, modelOf, readAnswer, writeAnswer } from '../app/js/repeat.js';
let n = 0; const ok = (what, f) => { f(); n++; console.log('ok   ', what); };
const model = { repo: 'HuggingFaceTB/SmolLM2-360M-Instruct', revision: 'a'.repeat(40), dtype: 'q8', gpu: false }, run = { answer: 'Paris is the capital. 🧀', tokens: 7, numbers: 'b'.repeat(64), end: 'stop' };
const record = writeAnswer({ model, ask: 'What is the capital of France?', run }), r = readAnswer(record);
ok('a record comes back as it was', () => { a.equal(r.answer, run.answer); a.equal(r.model, model.repo); a.equal(r.engine, ENGINE); a.equal(r.most, WRITE_MOST); });
ok('the engine is the one that is shipped', () => a.equal(createHash('sha256').update(readFileSync(new URL('../app/vendor/ort-wasm-simd-threaded.wasm', import.meta.url))).digest('hex'), ENGINE));
ok('one way to write it: spaces, another order, an extra part, a second name are refused', () => {
  const o = JSON.parse(record);
  for (const bad of [JSON.stringify(o, null, 1), ` ${record}`, JSON.stringify({ ...o, note: 'hi' }), JSON.stringify(Object.fromEntries(Object.entries(o).reverse())), record.replace('"tokens":7', '"tokens":7,"tokens":7'), record.replace('Paris', '\\u0050aris')]) a.equal(readAnswer(bad), null, bad.slice(0, 80));
});
ok('wrong values are refused', () => {
  const o = JSON.parse(record), w = (x) => readAnswer(JSON.stringify({ ...o, ...x }));
  a.ok(w({})); for (const x of [{ model: 'evil' }, { model: '../a/b' }, { revision: 'main' }, { engine: 'x' }, { numbers: '' }, { tokens: 0 }, { tokens: 1e9 }, { most: 99999 }, { end: 'x' }, { ask: '' }, { ask: 'x'.repeat(ASK_MOST + 1) }, { answer: 5 }, { answer: '\ud800' }, { answer: 'x'.repeat(RECORD_MOST) }, { kabto_answer: 2 }]) a.equal(w(x), null, JSON.stringify(x).slice(0, 60));
  for (const x of [null, undefined, 5, '', '{}', 'hello', '{"kabto_answer":1,']) a.equal(readAnswer(x), null);
});
ok('an empty answer cannot be sealed', () => a.throws(() => writeAnswer({ model, ask: 'x', run: { ...run, answer: '' } })));
ok('only the exact files of a model on the processor count', () => { a.equal(modelOf(r, [model]), model); a.equal(modelOf(r, [{ ...model, revision: 'c'.repeat(40) }]), null); a.equal(modelOf(r, [{ ...model, gpu: true }]), null); a.equal(canRepeat({ gpu: false, hears: true }), false); });
ok('the second run: the same, other numbers, another answer and where it starts', () => {
  a.deepEqual(compareRun(r, run), { state: 'same', at: -1 }); a.equal(compareRun(r, { ...run, numbers: 'c'.repeat(64) }).state, 'words');
  a.deepEqual(compareRun(r, { ...run, answer: 'Paris was the capital. 🧀' }), { state: 'other', at: 6 }); a.equal(compareRun(r, { ...run, tokens: 8 }).state, 'other');
});
console.log(`${n} passed`);
