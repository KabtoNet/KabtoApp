// The signs in front of models: each name finds its maker, and each sign that is asked for lies in the file.
import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { markOf } from '../app/js/marks.js'; import { CLOSED, MAKERS } from '../app/js/open-models.js';
const has = new Set([...readFileSync(new URL('../app/icons/makers.svg', import.meta.url), 'utf8').matchAll(/<symbol id="([^"]+)"/g)].map((m) => m[1]));
for (const [name, want] of [['deepseek-r1-distill-qwen:8b', 'deepseek'], ['openai/gpt-oss-20b:free', 'gpt-oss'], ['smollm2-360m', 'smollm'], ['riverai-org/River-1-Base', 'model'], ['bonsai-1.7b', 'model'], ['lfm3-1.7b', 'model'], ['LiquidAI/LFM2.5-350M', 'model'], ['Qwen/Qwen3.5-9B', 'qwen'], ['google/gemma-4-31b', 'gemma'], ['google/gemini-4', 'gemini'], ['llama3.2:3b', 'llama'], ['nvidia/llama-3.3-nemotron', 'nemotron'], ['mistralai/ministral', 'mistral'], ['my-own-model', 'model'], ['', 'model'], ['auto', 'auto'], ['ollama', 'ollama'], ['meta-llama/Llama-4', 'llama'], ['online', 'online'], ['constructor', 'model']]) assert.equal(markOf(name), want, name);
const own = ['model', 'auto', 'computer', 'tune', 'all', 'error', 'online'];
for (const m of [...MAKERS, ...CLOSED]) for (const x of [m.id, ...m.run?.map(([n]) => n) ?? []]) assert.ok(has.has(markOf(x)) || own.includes(markOf(x)), x);
console.log(`ok    ${has.size} signs of makers, and every model of the list has one`);
