// The rules of the list of all models: what is open, what fits, filters, order, suggestions, the copy on the device.
// The entries are made up in the shape that the documentation of OpenRouter gives. node tests/catalogue_test.mjs
import { strict as assert } from 'node:assert';
import { choose, costOf, fits, homeOf, isOpen, kindOf, nameParts, pack, pickHere, pickOnline, prepare, sizeOf, unpack, wordsIn, KEEP_MS } from '../app/js/catalogue.js';
import { listModels } from '../app/js/openrouter.js';

const NOW = Date.UTC(2026, 11, 30), days = (n) => Math.floor(NOW / 1000) - n * 86400;
const raw = (id, name, more = {}) => ({ id, name, created: days(30), context_length: 131072, architecture: { input_modalities: ['text'], output_modalities: ['text'] }, pricing: { prompt: '0.0000003', completion: '0.0000006' }, supported_parameters: ['tools'], hugging_face_id: '', ...more });
const nothing = { prompt: '0', completion: '0' }, sees = { input_modalities: ['text', 'image'], output_modalities: ['text'] };
const body = { data: [
  raw('openai/gpt-9', 'OpenAI: GPT-9', { architecture: sees, created: days(1) }),
  raw('openai/gpt-oss-20b:free', 'OpenAI: gpt-oss-20b (free)', { pricing: nothing, hugging_face_id: 'openai/gpt-oss-20b' }),
  raw('google/gemini-9', 'Google: Gemini 9', { hugging_face_id: 'google/wrong' }), // a wrong field must not make it open
  raw('google/gemma-4-12b-it', 'Google: Gemma 4 12B', { architecture: sees, hugging_face_id: 'google/gemma-4-12b-it', created: days(5) }),
  raw('qwen/qwen3.5-9b', 'Qwen: Qwen3.5 9B', { hugging_face_id: 'Qwen/Qwen3.5-9B', created: days(10), pricing: { prompt: '0.0000001', completion: '0.0000001' } }),
  raw('qwen/qwen9-max', 'Qwen: Qwen9 Max', { created: days(2) }),
  raw('mistralai/devstral-9-24b', 'Mistral: Devstral 9', { hugging_face_id: 'mistralai/Devstral-9', created: days(400), context_length: 1_000_000 }),
  raw('meta-llama/llama-guard-9-12b', 'Meta: Llama Guard 9', { hugging_face_id: 'meta-llama/Guard', created: days(1), pricing: nothing }),
  raw('openrouter/auto', 'Auto Router', { pricing: { prompt: '-1', completion: '-1' }, supported_parameters: undefined }),
  raw('stranger/finetune-9b', 'Stranger: Finetune 9B', { hugging_face_id: 'stranger/finetune' }),
  raw('x/painter', 'X: Painter', { architecture: { input_modalities: ['text'], output_modalities: ['image'] } }),
  raw('qwen/qwen3.5-9b:batch', 'Qwen: Qwen3.5 9B (batch)', { hugging_face_id: 'Qwen/Qwen3.5-9B', pricing: { prompt: '0.00000001', completion: '0.00000001' }, endpoints: ['/api/v1/batches'] }), // cannot chat
  null, 7, { id: 5 }, { id: 'has space/x' }, { id: 'bare/one' }, { id: 'qwen/qwen3.5-9b', name: 'twice' },
] };
const answer = (status, text) => { globalThis.fetch = async () => ({ status, text: async () => text }); };
answer(200, JSON.stringify(body));
const read = await listModels(), all = prepare(read), get = (id) => all.find((m) => m.id === id);

// what is read
assert.equal(all.length, 11); // no picture maker, nothing damaged, nothing twice
assert.deepEqual([get('bare/one').context, get('bare/one').prompt, get('bare/one').sees, get('bare/one').tools, get('bare/one').free, get('bare/one').open], [null, null, null, null, false, false]);
assert.equal(get('openrouter/auto').tools, null);
for (const [status, text] of [[200, 'not json'], [200, '{"models":[]}'], [200, '{"data":{}}'], [500, '{}'], [429, '{}']]) { answer(status, text); await assert.rejects(listModels(), { name: 'OpenRouterError' }); }

// open: never a closed one
assert.deepEqual(all.filter((m) => m.open).map((m) => m.id).sort(), ['google/gemma-4-12b-it', 'meta-llama/llama-guard-9-12b', 'mistralai/devstral-9-24b', 'openai/gpt-oss-20b:free', 'qwen/qwen3.5-9b']);
assert.equal(isOpen({ id: '~google/gemini-latest', weights: true }), false);
// what the list says itself comes first
assert.deepEqual([[true, true], [true, false], [true, null], [false, true]].map(([weights, published]) => isOpen({ id: 'new-maker/model', weights, published })), [true, false, false, false]); assert.equal(isOpen({ id: 'qwen/qwen9-max', weights: true, published: false }), false);

// names, sizes, room, price
assert.deepEqual(nameParts({ id: 'openai/gpt-oss-20b:free', name: 'OpenAI: gpt-oss-20b (free)' }), { maker: 'OpenAI', name: 'gpt-oss-20b' });
assert.deepEqual(nameParts({ id: '~a/b', name: 'B' }), { maker: 'a', name: 'B' });
for (const [id, b] of [['q/qwen3.5-9b', 9], ['q/qwen4-35b-a3b', 35], ['m/mixtral-8x7b-instruct', 56], ['l/llama-3.2-1b', 1], ['o/gpt-9', null], ['g/gemma-4-e4b-it', null], ['x/qwen3-0.6b:free', 0.6]]) assert.equal(sizeOf({ id }), b, id);
for (const [id, k] of [['q/qwen3-coder-next', 'code'], ['m/codestral-2508', 'code'], ['m/devstral-small', 'code'], ['m/llama-guard-4-12b', 'odd'], ['o/gpt-oss-safeguard-20b', 'odd'], ['b/deepseek-ocr', 'odd'], ['d/decoder-x', ''], ['q/qwen4', '']]) assert.equal(kindOf({ id }), k, id);
assert.equal(wordsIn(131072), 98000); assert.equal(wordsIn(1_000_000), 750000); assert.equal(wordsIn(null), null);
assert.ok(Math.abs(costOf(get('qwen/qwen3.5-9b')).read - 0.1333) < 0.001); assert.equal(costOf(get('openrouter/auto')), null);

// the same model in Ollama: only when it is surely the same
const home = (id) => homeOf({ id })?.ollama;
for (const [id, name] of [['openai/gpt-oss-20b:free', 'gpt-oss:20b'], ['google/gemma-4-12b-it', 'gemma4:12b'], ['meta-llama/llama-3.1-8b-instruct', 'llama3.1:8b'], ['nvidia/nemotron-3-nano-30b-a3b', 'nemotron-3-nano:30b'], ['z-ai/glm-4.7-flash', 'glm-4.7-flash'], ['ibm-granite/granite-4.1-8b', 'granite4.1:8b'],
  ['deepseek/deepseek-r1', undefined], ['openai/gpt-oss-120b', undefined], ['openai/gpt-oss-safeguard-20b', undefined], ['google/gemma-4-12b-it-abliterated', undefined], ['stranger/qwen3.5-9b', undefined], ['qwen/qwen4-coder', undefined], ['qwen/qwen3.5-9b-math', undefined]]) assert.equal(home(id), name, id);
assert.deepEqual([fits(5, 8), fits(6, 8), fits(10, 16), fits(5, 0)], [true, false, true, false]);

// search, filters, order
const ids = (o) => choose(all, o).map((m) => m.id);
assert.deepEqual(ids({ text: ' QWEN  9b ' }), ['qwen/qwen3.5-9b']); assert.deepEqual(ids({ text: 'gpt-oss' }), ['openai/gpt-oss-20b:free']); assert.equal(ids({ text: '  ' }).length, 11); assert.deepEqual(ids({ text: 'zz.*(' }), []);
assert.deepEqual(ids({ on: ['free', 'open'] }).sort(), ['meta-llama/llama-guard-9-12b', 'openai/gpt-oss-20b:free']); assert.deepEqual(ids({ on: ['sees', 'open'] }), ['google/gemma-4-12b-it']);
assert.deepEqual(ids({ on: ['fits'], memory: 16 }), ['google/gemma-4-12b-it', 'qwen/qwen3.5-9b']); assert.deepEqual(ids({ on: ['fits'] }), []);
assert.equal(choose(all, { order: 'price' })[0].free, true); assert.equal(costOf(choose(all, { order: 'price' }).at(-1)), null); assert.equal(ids({ order: 'room' })[0], 'mistralai/devstral-9-24b'); assert.equal(ids({ order: 'newest' }).at(-1), 'bare/one');

// suggestions: open, three at most, never a filter, a reason that is a fact
const pick = (o) => pickOnline(all, { now: NOW, ...o }).map(({ model, why }) => `${model.id} ${why}`);
assert.deepEqual(pick({ free: true }), ['openai/gpt-oss-20b:free new']);
assert.deepEqual(pick({ free: false }), ['openai/gpt-oss-20b:free cheap', 'qwen/qwen3.5-9b cheap', 'google/gemma-4-12b-it cheap']);
assert.deepEqual(pick({ purpose: 'code', free: false }), ['mistralai/devstral-9-24b code']); assert.deepEqual(pick({ purpose: 'pictures', free: false }), ['google/gemma-4-12b-it sees']); assert.deepEqual(pick({ purpose: 'pictures', free: true }), []);
for (const purpose of ['everyday', 'code', 'documents', 'pictures', 'tools']) for (const free of [true, false]) { const got = pickOnline(all, { purpose, free, now: NOW }); assert.ok(got.length <= 3 && got.every(({ model: m }) => m.open && m.kind !== 'odd' && (!free || m.free))); }
for (const memory of [0, 8, 16, 32, 128]) { const got = pickHere({ memory }); assert.ok(got.length <= 3 && got.every((m) => fits(m.gb, memory)) && new Set(got.map((m) => m.maker)).size === got.length, `${memory}`); assert.equal(got.length > 0, memory > 0); }
assert.ok(pickHere({ purpose: 'pictures', memory: 128 }).every((m) => ['Qwen', 'MiMo', 'Gemma', 'Mistral'].includes(m.maker)));

// the copy: the same list a day long, and nothing from a damaged one
const kept = pack(read, NOW);
assert.deepEqual(unpack(kept, NOW + 1000), { at: NOW, list: read }); assert.equal(unpack(kept, NOW + KEEP_MS), null); assert.equal(unpack(kept, NOW - 1), null);
for (const bad of [null, '', '{', '7', 'null', '{"at":"x"}', JSON.stringify({ at: NOW, fields: ['id'], rows: [['a']] }), kept.replace('"openai/gpt-9"', '5')]) assert.equal(unpack(bad, NOW), null);

// many, and quick
const many = prepare(Array.from({ length: 5000 }, (_, i) => ({ ...read[i % read.length], id: `qwen/m${i}-9b`, name: `Qwen: M${i}` }))), t = performance.now();
for (const text of 'model'.split('').map((_, i) => 'm12'.slice(0, i + 1))) choose(many, { text, on: ['tools'], order: 'price' });
assert.ok(performance.now() - t < 500, 'a filter over 5000 takes too long');
console.log('all passed');
process.exit(0); // store.js keeps a channel to other tabs open
