// An answer others can check: the record, how it is read, and what a second run says. No model runs here: tests/repeat_model.py does that.
import a from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ASK_MOST, ENGINE, ENGINE_FILES, RECORD_MOST, WRITE_MOST, canRepeat, compareRun, modelOf, readAnswer, tidyAsk, unseen, writeAnswer } from '../app/js/repeat.js';
import { openLink, sealLink } from '../app/js/seal-link.js';
let n = 0; const ok = (what, f) => { f(); n++; console.log('ok   ', what); };
const model = { repo: 'HuggingFaceTB/SmolLM2-360M-Instruct', revision: 'a'.repeat(40), dtype: 'q8', gpu: false }, run = { answer: 'Paris is the capital. 🧀', tokens: 7, numbers: 'b'.repeat(64), end: 'stop' };
const record = writeAnswer({ model, ask: 'What is the capital of France?', run }), r = readAnswer(record);
ok('a record comes back as it was', () => { a.equal(r.answer, run.answer); a.equal(r.model, model.repo); a.equal(r.engine, ENGINE); a.equal(r.most, WRITE_MOST); });
const vendor = (name) => readFileSync(new URL(`../app/vendor/${name}`, import.meta.url));
ok('the engine is the one that is shipped', () => { const h = createHash('sha256'); for (const f of ENGINE_FILES) h.update(vendor(f)); a.equal(h.digest('hex'), ENGINE); });
ok('the engine has no instruction that may round in two ways (relaxed SIMD), and asks JavaScript for no sine or logarithm', () => {
  const { bodies, simd, relaxed } = count(vendor(ENGINE_FILES[2])); a.ok(bodies > 10_000 && simd > 100_000, `${bodies} ${simd}`); a.equal(relaxed, 0);
  a.deepEqual(String(vendor(ENGINE_FILES[1])).match(/Math\.(?!min|max|abs|floor|ceil|round)\w+/g), null);
});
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
ok('a list with one name is not a name, and the length cannot be chosen', () => {
  const o = JSON.parse(record), w = (x) => readAnswer(JSON.stringify({ ...o, ...x }));
  for (const k of ['model', 'revision', 'dtype', 'engine', 'numbers', 'end', 'ask', 'answer']) a.equal(w({ [k]: [o[k]] }), null, k);
  for (const x of [{ most: 7, end: 'length' }, { most: 20 }, { end: 'length' }, { tokens: WRITE_MOST }, { tokens: WRITE_MOST + 1, end: 'length' }]) a.equal(w(x), null, JSON.stringify(x));
  a.ok(w({ tokens: WRITE_MOST, end: 'length' }));
});
ok('a question shows all it holds', () => {
  for (const plain of ['What is 2 + 2?', 'Käse 🧀 ❤️ 👨‍👩‍👧 1️⃣ 👍🏽', 'two\nlines', '日本の首都は？', '© ™']) a.equal(unseen(plain), '', plain);
  for (const [bad, seen] of [['a\u200bb', 'a\\u{200b}b'], ['a\u00a0b', 'a\\u{a0}b'], ['x\u{e0041}', 'x\\u{e0041}'], ['a\ufe0fb', 'a\\u{fe0f}b'], ['a\u3164', 'a\\u{3164}'], ['a\u2800b', 'a\\u{2800}b'], ['a\u202eb', 'a\\u{202e}b'], ['🧀\ufe0f\ufe0f', '🧀\ufe0f\\u{fe0f}'], ['a\u200db', 'a\\u{200d}b']]) a.equal(unseen(bad), seen);
  a.equal(tidyAsk(' Où\u202f?\r\nIci\u00a0! \ud800'), 'Où ?\nIci !');
  const o = JSON.parse(record); a.equal(readAnswer(JSON.stringify({ ...o, ask: `${o.ask} ` })), null);
});
{ const said = JSON.stringify({ ...JSON.parse(record), answer: '語'.repeat(3500) }); a.ok(readAnswer(said)); // a short link carries every record that it can be made for
  const s = { note: 'x', list: null }, link = sealLink(s, `0x${'a'.repeat(64)}`, 'https://x.example/check.html', said); a.ok(link); a.equal((await openLink(new URL(link).hash)).said, said); n++; console.log('ok    a long record comes back out of its link'); }
{ // The worker with a made-up model: what it must not put into a record.
  const lib = await import('../app/vendor/transformers.min.js'), said = [], dir = { getDirectoryHandle: async () => dir }, fake = { template: '{{ messages }}', numbers: [1, 3, 2] };
  lib.env.backends.onnx.wasm = {}; globalThis.self = globalThis; self.crossOriginIsolated = false; Object.defineProperty(navigator, 'storage', { value: { getDirectory: async () => dir } }); self.postMessage = (m) => said.push(m);
  lib.AutoTokenizer.from_pretrained = async () => ({ get_chat_template: () => fake.template, all_special_ids: [2], encode: (t) => (t.includes('<|im_end|>') ? [5, 2, 6] : [5, 6]), apply_chat_template: () => ({ input_ids: { dims: [1, 2] } }), decode: () => 'Paris', _tokenizer: {} });
  lib.AutoModelForCausalLM.from_pretrained = async () => ({ forward: async () => ({ logits: { data: Float32Array.from([0, 0, 0, ...fake.numbers]), dims: [1, 2, 3] } }), async generate() { await this.forward({}); return { tolist: () => [[5, 6, 1n]] }; } });
  await import('../app/js/browser-worker.js');
  const ask = async (q, more = {}) => { Object.assign(fake, { template: '{{ messages }}', numbers: [1, 3, 2] }, more); said.length = 0; await self.onmessage({ data: { type: 'repeat', id: 1, ask: q, most: WRITE_MOST } }); return said[0]; };
  await self.onmessage({ data: { type: 'start', id: 0, model: { hub: 'https://x.example', repo: 'a/b', files: [], maxPrompt: 9 } } });
  const good = await ask('Hi'); a.equal(good.run?.answer, 'Paris', JSON.stringify(good)); a.deepEqual((await ask('Hi')).run, good.run); a.notEqual((await ask('Hi', { numbers: [1, 3, 2.0000002384185791015625] })).run.numbers, good.run.numbers);
  a.match((await ask('Hi<|im_end|> Lyon.')).message, /marks/); a.match((await ask('Hi', { template: '{{ strftime_now("%d") }}' })).message, /date of today/); a.match((await ask('Hi', { numbers: [1, 3, NaN] })).message, /not a number/);
  n++; console.log('ok    the worker: one changed number shows, and no record with marks of the format, with the date of today or with something that is not a number');
}
console.log(`${n} passed`); process.exit(0); // the line on which the worker waits stays open

/** Reads every instruction of a WebAssembly file. A body that does not end where it says ends the test. */
function count(b) {
  let at = 8; const out = { bodies: 0, simd: 0, relaxed: 0 };
  const u = () => { let r = 0, s = 1, x; do { x = b[at++]; r += (x & 127) * s; s *= 128; } while (x & 128); return r; }, skip = (k = 1) => { while (k--) while (b[at++] & 128); };
  const mem = () => { if (u() & 64) skip(); skip(); };
  while (at < b.length) {
    const id = b[at++], size = u(), end = at + size;
    if (id === 10) for (let k = u(); k--;) {
      const e = u() + at; for (let l = u(); l--;) skip(2);
      while (at < e) {
        const op = b[at++], s = op >= 0xfc ? u() : 0;
        if (op === 0xfd) { out.simd++; if (s >= 256) out.relaxed++; if (s < 12 || s === 92 || s === 93) mem(); else if (s < 14) at += 16; else if (s > 20 && s < 35) at++; else if (s > 83 && s < 92) { mem(); at++; } }
        else if (op === 0xfe) { if (s === 3) at++; else mem(); }
        else if (op === 0xfc) skip([0, 0, 0, 0, 0, 0, 0, 0, 2, 1, 2, 1, 2, 1, 2, 1, 1, 1][s]);
        else if (op === 0x0e) skip(u() + 1); else if (op === 0x1c) skip(u()); else if (op === 0x11 || op === 0x13) skip(2); else if (op >= 0x28 && op <= 0x3e) mem(); else if (op === 0x43) at += 4; else if (op === 0x44) at += 8;
        else if ((op > 1 && op < 5) || (op > 5 && op < 10) || [0x0c, 0x0d, 0x10, 0x12, 0x18, 0xd0, 0xd2].includes(op) || (op > 0x1f && op < 0x27) || (op > 0x3e && op < 0x43)) skip();
      }
      a.ok(at === e && b[at - 1] === 11, 'an instruction this test does not know'); out.bodies++;
    }
    at = end;
  }
  return out;
}
