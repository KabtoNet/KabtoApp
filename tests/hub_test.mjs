// Any model from Hugging Face: what is read from its lists, and which files make a model that runs here. node tests/hub_test.mjs
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { KINDS, entry, plan, read } from '../app/js/hub.js';

// The names are what people paste
for (const [text, want] of [['Qwen/Qwen3-4B', 'Qwen/Qwen3-4B'], [' https://huggingface.co/Qwen/Qwen3-4B/tree/main?x=1#a ', 'Qwen/Qwen3-4B'], ['hf.co/a/b.c-d_e', 'a/b.c-d_e']]) assert.equal(read(text).repo, want);
for (const text of ['llama 3', 'qwen', '../../etc/passwd', 'a/b c', '<img src=x>/y', 'https://evil.example/a/b']) assert.equal(read(text).repo, undefined, text);

// Every kind that we name is one that the library in vendor/ can start
const lib = readFileSync(new URL('../app/vendor/transformers.min.js', import.meta.url), 'utf8'), at = lib.indexOf('["qwen3","Qwen3ForCausalLM"]');
const known = new Set([...lib.slice(lib.lastIndexOf('new Map([', at), lib.indexOf('])', at)).matchAll(/\["([a-z0-9_]+)","/g)].map((m) => m[1]));
assert.ok(known.size > 60); for (const k of KINDS) assert.ok(known.has(k), k);

// A list entry, with everything that can be wrong in it
const live = { provider: 'x', status: 'live', task: 'conversational' };
assert.equal(entry({ id: 'a/b', inferenceProviderMapping: { x: { status: 'live', task: 'conversational' }, y: { status: 'error', task: 'conversational' } } }).online, 1);
assert.equal(entry({ id: 'a/b', inferenceProviderMapping: [live, live], tags: ['gguf', 7, 'license:mit'], safetensors: { total: 7e9 } }).license, 'mit');
for (const bad of [null, {}, { id: 'x' }, { id: '../x' }, { id: 'a/<b>' }]) assert.equal(entry(bad), null);

// From files to a model
const sha = '0'.repeat(40), config = { model_type: 'llama', vocab_size: 128256, hidden_size: 2048, max_position_embeddings: 131072 };
const files = (...more) => [['config.json', 900], ['tokenizer.json', 9e6], ['tokenizer_config.json', 5e4], ['chat_template.jinja', 4e3], ['README.md', 1], ...more].map(([path, size]) => ({ path, size }));
const big = files(['onnx/model_q4.onnx', 3e5], ['onnx/model_q4.onnx_data', 17e8], ['onnx/model_q4f16.onnx', 3e5], ['onnx/model_q4f16.onnx_data', 6e8], ['onnx/model_q4f16.onnx_data_1', 5e8], ['onnx/model_quantized.onnx', 12e8]);
const { model } = plan('Some/Llama-3.2-1B-ONNX', sha, big, config, { gpu: true });
assert.deepEqual([model.id, model.name, model.dtype, model.data, model.gpu, model.sizeMB, model.minBufferMB], ['some--llama-3.2-1b-onnx', 'Llama-3.2-1B', 'q4f16', 2, true, 1110, 526]);
assert.ok(model.files.includes('onnx/model_q4f16.onnx_data_1') && !model.files.includes('README.md'));
assert.deepEqual(plan('a/b', sha, big, config, { gpu: false }), { no: 'big', sizeMB: 1210 });
assert.equal(plan('a/b', sha, files(['onnx/model_quantized.onnx', 1.4e8]), config, { gpu: true }).model.gpu, false); // only the form for the processor is there
assert.equal(plan('a/b', sha, files(['onnx/model_q4f16.onnx', 3e9]), config, { gpu: true }).no, 'big');
assert.equal(plan('a/b', sha, files(), config, { gpu: true }).no, 'files');
assert.equal(plan('a/b', sha, big, { model_type: 'something_new' }, { gpu: true }).no, 'kind');
assert.equal(plan('a/b', sha, big.filter((f) => f.path !== 'chat_template.jinja'), config, { gpu: true }).no, 'talk');
assert.ok(plan('a/b', sha, big, { ...config, max_position_embeddings: 2048 }, { gpu: true }).model.maxPrompt === 1536);
console.log('hub: all good');
