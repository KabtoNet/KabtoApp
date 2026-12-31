// The same worker, the same model and the same questions in Node, without a browser: the numbers are compared with those a browser gave.
// node tests/repeat_node.mjs folder asks.json        asks.json: [{ask, ...what repeat() of browser.js gave}], or only [{ask}]: then it prints them.
// The folder is the one of tests/repeat_model.py. Node uses the engine of Chromium (V8), so this is another program, not another engine.
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { Readable } from 'node:stream';
const [folder, list] = process.argv.slice(2), asks = JSON.parse(readFileSync(list, 'utf8')), most = 160, waiting = new Map(); let bad = 0;
const file = (name) => { const path = `${folder}/${name.replaceAll('__', '/')}`; return { size: statSync(path).size, stream: () => Readable.toWeb(createReadStream(path)) }; };
const dir = { getDirectoryHandle: async () => dir, getFileHandle: async (name) => ({ getFile: async () => file(name) }) };
Object.defineProperty(process, 'release', { value: { name: 'browser' } }); // or the library looks for its other engine, the one for servers
globalThis.self = globalThis; self.crossOriginIsolated = false;
Object.defineProperty(navigator, 'storage', { value: { getDirectory: async () => dir } });
self.postMessage = (m) => { const w = waiting.get(m.id); if (m.type === 'run') w.run = m.run; if (m.type === 'end') w.yes(w.run); if (m.type === 'error') w.no(new Error(m.message)); };
await import('../app/js/browser-worker.js');
let id = 0; const job = (m) => new Promise((yes, no) => { waiting.set(++id, { yes, no }); self.onmessage({ data: { ...m, id } }); });
const files = ['config.json', 'generation_config.json', 'tokenizer_config.json', 'tokenizer.json', 'onnx/model_quantized.onnx'];
await job({ type: 'start', model: { id: 'm', repo: 'a/b', revision: 'c'.repeat(40), dtype: 'q8', gpu: false, files, hub: 'https://huggingface.co', root: 'r', folder: 'f', maxPrompt: 2500, maxNew: 768 } });
for (const { ask, ...was } of asks) {
  const run = await job({ type: 'repeat', ask, most }).catch((e) => ({ error: e.message })), keys = Object.keys(was), same = keys.every((k) => was[k] === run[k]);
  bad += !same; console.log(!keys.length ? JSON.stringify({ ask, ...run }) : `${same ? 'ok   ' : 'FAIL '} ${JSON.stringify(ask.slice(0, 50))} ${run.error ?? `${run.tokens} words ${run.numbers.slice(0, 12)}`}`);
}
process.exit(bad ? 1 : 0);
