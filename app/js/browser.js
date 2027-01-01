// browser.js: a model that runs inside this browser, with nothing to install.
//
// Model files come from huggingface.co, once, and only inside load(), which must be called from a click.
// They are kept in this browser's private file system (OPFS). After that no request leaves the page:
// chat() never downloads anything. A stopped download goes on where it stopped.
//
// For callers:
// - load(id, {onProgress, signal}): onProgress gets {phase, loaded, total} in bytes.
//   phase 'download' then 'check' (compares with the published checksum) then 'start' (no numbers).
// - chat({model, messages, tools, signal}) yields the raw text of the model, calls included. A model that is on disk but not started is started first.
// - Errors are LlmError. `e.reason` says more: 'unsupported' 'memory' 'storage' 'busy' 'missing' 'crash' 'long' 'length'
//   'parts' (a file of the app that runs the model is not on this device, and there is no network).
//   'long': the question does not fit. 'length': the text already yielded is good, only cut.
// - When `signal` is aborted both throw a DOMException named 'AbortError'.
import { LlmError } from './llm.js';
import { W } from './words.js';

const MB = 1_000_000;
export const HUB = 'https://huggingface.co';
const ROOT = 'kabto-models';
const { good: GOOD, needs: NEEDS, cannot: CANNOT } = W.connect.browser;

// sizeMB is the real download (all files, decimal megabytes), read from the file listing in December 2026.
// The revision is pinned, so the files cannot change under us.
// maxPrompt is in tokens. budgetChars is what to give buildMessages() for this model.
// use: what it is for, a word in W.models.easy.uses. sees: it can look at a picture. tools: it can use extensions. tests/browser_model.py tries both for real.
const QWEN35 = (dtype) => ['config.json', 'generation_config.json', 'tokenizer_config.json', 'tokenizer.json', 'chat_template.jinja', 'preprocessor_config.json', 'processor_config.json',
  ...['embed_tokens', 'vision_encoder', 'decoder_model_merged'].flatMap((part) => [`onnx/${part}_${dtype}.onnx`, `onnx/${part}_${dtype}.onnx_data`])];
export const BROWSER_MODELS = [
  {
    id: 'qwen2.5-0.5b', use: 'anywhere', name: 'Qwen 2.5 0.5B', sizeMB: 519, gpu: false,
    needs: NEEDS.plain, license: 'Apache-2.0', good: GOOD['qwen2.5-0.5b'],
    repo: 'onnx-community/Qwen2.5-0.5B-Instruct', revision: '22942cb7d7ba4cc81bb4673549ca4d4614469b5e', dtype: 'q8',
    files: ['config.json', 'generation_config.json', 'tokenizer_config.json', 'tokenizer.json', 'onnx/model_quantized.onnx'],
    minMemoryGB: 4, maxPrompt: 3000, budgetChars: 4000, maxNew: 768,
  },
  {
    id: 'qwen3-0.6b', use: 'everyday', name: 'Qwen3 0.6B', sizeMB: 579, gpu: true, minBufferMB: 312,
    needs: NEEDS.chip, license: 'Apache-2.0', good: GOOD['qwen3-0.6b'],
    repo: 'onnx-community/Qwen3-0.6B-ONNX', revision: '79346d370dfae34801d26993fda9ae2372900fd0', dtype: 'q4f16',
    files: ['config.json', 'generation_config.json', 'tokenizer_config.json', 'tokenizer.json', 'chat_template.jinja', 'onnx/model_q4f16.onnx'],
    minMemoryGB: 4, maxPrompt: 6000, budgetChars: 10000, maxNew: 1536,
  },
  {
    id: 'qwen3-1.7b', use: 'careful', name: 'Qwen3 1.7B', sizeMB: 1435, gpu: true, minBufferMB: 623,
    needs: NEEDS.strong, license: 'Apache-2.0', good: GOOD['qwen3-1.7b'],
    repo: 'onnx-community/Qwen3-1.7B-ONNX', revision: '3231b522c6e703b2f9b3cd8ea27426a1289a02f2', dtype: 'q4f16',
    files: ['config.json', 'generation_config.json', 'tokenizer_config.json', 'tokenizer.json', 'chat_template.jinja', 'onnx/model_q4f16.onnx'],
    minMemoryGB: 8, maxPrompt: 6000, budgetChars: 12000, maxNew: 1536,
  },
  {
    id: 'qwen3.5-0.8b', use: 'pictures', name: 'Qwen3.5 0.8B', sizeMB: 665, gpu: true, minBufferMB: 160, sees: true, tools: true,
    needs: NEEDS.chip, license: 'Apache-2.0', good: GOOD['qwen3.5-0.8b'],
    repo: 'onnx-community/Qwen3.5-0.8B-ONNX-OPT', revision: 'fafab72d87a9e6be3925b38caf48286d2838f2d0', dtype: 'q4f16', files: QWEN35('q4f16'),
    minMemoryGB: 4, maxPrompt: 8000, budgetChars: 16000, maxNew: 1536,
  },
  {
    id: 'qwen3.5-2b', use: 'strongest', name: 'Qwen3.5 2B', sizeMB: 1600, gpu: true, minBufferMB: 320, sees: true, tools: true,
    needs: NEEDS.strong, license: 'Apache-2.0', good: GOOD['qwen3.5-2b'],
    repo: 'onnx-community/Qwen3.5-2B-ONNX-OPT', revision: 'ed446636739bf426e73c5a00714fd8e010d36c21', dtype: 'q4f16', files: QWEN35('q4f16'),
    minMemoryGB: 8, maxPrompt: 8000, budgetChars: 20000, maxNew: 2048,
  },
  {
    id: 'smollm2-360m', use: 'smallest', name: 'SmolLM2 360M', sizeMB: 367, gpu: false,
    needs: NEEDS.light, license: 'Apache-2.0', good: GOOD['smollm2-360m'],
    repo: 'HuggingFaceTB/SmolLM2-360M-Instruct', revision: 'a10cc1512eabd3dde888204e902eca88bddb4951', dtype: 'q8',
    files: ['config.json', 'generation_config.json', 'tokenizer_config.json', 'tokenizer.json', 'onnx/model_quantized.onnx'],
    minMemoryGB: 4, maxPrompt: 2500, budgetChars: 4000, maxNew: 768,
  },
  {
    id: 'granite-4.0-1b', use: 'texts', name: 'Granite 4.0 1B', sizeMB: 1252, gpu: true, minBufferMB: 412,
    needs: NEEDS.strong, license: 'Apache-2.0', good: GOOD['granite-4.0-1b'],
    repo: 'onnx-community/granite-4.0-1b-ONNX-web', revision: 'd65b1a480bfab70bc828208d7903cf9de4bdfaa1', dtype: 'q4f16',
    files: ['config.json', 'generation_config.json', 'tokenizer_config.json', 'tokenizer.json', 'chat_template.jinja', 'onnx/model_q4f16.onnx', 'onnx/model_q4f16.onnx_data'],
    minMemoryGB: 8, maxPrompt: 6000, budgetChars: 12000, maxNew: 1536,
  },
  {
    id: 'qwen2.5-coder-1.5b', use: 'code', name: 'Qwen 2.5 Coder 1.5B', sizeMB: 1356, gpu: true, minBufferMB: 467,
    needs: NEEDS.strong, license: 'Apache-2.0', good: GOOD['qwen2.5-coder-1.5b'],
    repo: 'onnx-community/Qwen2.5-Coder-1.5B-Instruct', revision: '774cc908b6c2be23bc4e8d4e401e4f8b8fba7daf', dtype: 'q4f16',
    files: ['config.json', 'generation_config.json', 'tokenizer_config.json', 'tokenizer.json', 'onnx/model_q4f16.onnx'],
    minMemoryGB: 8, maxPrompt: 6000, budgetChars: 12000, maxNew: 1536,
  },
  // One bit for each weight. Its cache stays in 32 bits, so the room for a chat is kept smaller. minBufferMB: the whole weight file, so any one table fits.
  {
    id: 'bonsai-1.7b', use: 'light', name: 'Bonsai 1.7B', sizeMB: 301, gpu: true, minBufferMB: 291,
    needs: NEEDS.chip, license: 'Apache-2.0', good: GOOD['bonsai-1.7b'],
    repo: 'onnx-community/Bonsai-1.7B-ONNX', revision: '89d9efdafdad2249a8c8f1568ecf2f1707866d31', dtype: 'q1',
    files: ['config.json', 'generation_config.json', 'tokenizer_config.json', 'tokenizer.json', 'chat_template.jinja', 'onnx/model_q1.onnx', 'onnx/model_q1.onnx_data'],
    minMemoryGB: 4, maxPrompt: 4000, budgetChars: 6500, maxNew: 1024,
  },
  // Two models of Liquid AI, under its own license (LFM Open License v1.0). Files, sizes and revisions read on huggingface.co on 1 January 2027.
  // LFM3: short convolutions between its attention layers; it writes calls as <tool_call><function=…>, which read-calls.js knows. minBufferMB: its table of 128,000 words in 16 bits.
  {
    id: 'lfm3-1.7b', use: 'languages', name: 'LFM3 1.7B', sizeMB: 1107, gpu: true, minBufferMB: 525, tools: true,
    needs: NEEDS.strong, license: 'LFM Open License v1.0', good: GOOD['lfm3-1.7b'],
    repo: 'onnx-community/LFM3-1.7B-ONNX', revision: 'ab9fec4c681a25bec3b48b0b97a62fc2660a2985', dtype: 'q4f16',
    files: ['config.json', 'generation_config.json', 'tokenizer_config.json', 'tokenizer.json', 'chat_template.jinja', 'onnx/model_q4f16.onnx', 'onnx/model_q4f16.onnx_data'],
    minMemoryGB: 8, maxPrompt: 6000, budgetChars: 12000, maxNew: 1536,
  },
  {
    id: 'lfm2.5-350m', use: 'small', name: 'LFM2.5 350M', sizeMB: 514, gpu: false,
    needs: NEEDS.light, license: 'LFM Open License v1.0', good: GOOD['lfm2.5-350m'],
    repo: 'onnx-community/LFM2.5-350M-ONNX', revision: '7dd4999565b0342c381ba90a3d8fc467d6df19c4', dtype: 'q8',
    files: ['config.json', 'generation_config.json', 'tokenizer_config.json', 'tokenizer.json', 'chat_template.jinja', 'onnx/model_quantized.onnx', 'onnx/model_quantized.onnx_data'],
    minMemoryGB: 4, maxPrompt: 3000, budgetChars: 4000, maxNew: 768,
  },
];

/* ---------- models that the person added from Hugging Face: see hub.js ---------- */

const ADDED = 'kabto.added';
const TEXT = ['id', 'name', 'repo', 'revision', 'dtype', 'good', 'needs', 'license'], COUNT = ['data', 'sizeMB', 'minBufferMB', 'minMemoryGB', 'maxPrompt', 'budgetChars', 'maxNew'];
// The list can be damaged, or come with a backup of somebody else: only the exact shape is taken.
const sound = (m) => !!m && TEXT.every((k) => typeof m[k] === 'string' && m[k].length < 300) && COUNT.every((k) => Number.isFinite(m[k]) && m[k] >= 0) && typeof m.gpu === 'boolean'
  && /^[\w.-]+\/[\w.-]+$/.test(m.repo) && m.id === m.repo.toLowerCase().replace('/', '--') && /^[0-9a-f]{40}$/.test(m.revision) && ['q4f16', 'q4', 'q8'].includes(m.dtype)
  && Array.isArray(m.files) && m.files.length < 20 && m.files.every((f) => /^(onnx\/)?[\w.-]+$/.test(f)) && !m.files.some((f) => f.includes('..'));
const pickOne = (m) => ({ ...Object.fromEntries([...TEXT, ...COUNT, 'gpu', 'files'].map((k) => [k, m[k]])), added: true });
const keepAdded = () => { try { localStorage.setItem(ADDED, JSON.stringify(BROWSER_MODELS.filter((m) => m.added))); } catch { /* full or blocked: for this visit only */ } };
try { for (const m of JSON.parse(localStorage.getItem(ADDED) ?? '[]')) if (sound(m) && !BROWSER_MODELS.some((o) => o.id === m.id)) BROWSER_MODELS.push(pickOne(m)); } catch { /* damaged or blocked */ }

/** Puts a model into the list. Returns its id, or '' when this device cannot run it. */
export async function addModel(m) {
  if (!sound(m)) return '';
  const at = BROWSER_MODELS.findIndex((o) => o.id === m.id), before = BROWSER_MODELS[at];
  if (before && !before.added) return before.id;
  if (at < 0) BROWSER_MODELS.push(pickOne(m)); else BROWSER_MODELS[at] = pickOne(m);
  if (!(await support()).models?.includes(m.id)) { if (at < 0) BROWSER_MODELS.splice(BROWSER_MODELS.findIndex((o) => o.id === m.id), 1); else BROWSER_MODELS[at] = before; return ''; }
  keepAdded();
  return m.id;
}

const find = (id) => {
  const model = BROWSER_MODELS.find((m) => m.id === id);
  if (!model) throw fail('model', 'Choose one of the models that run in this browser.', 'missing');
  return model;
};
const folder = (m) => `${m.id}@${m.revision.slice(0, 12)}`;
const aborted = () => new DOMException('Stopped.', 'AbortError');
function fail(kind, message, reason) {
  const e = new LlmError(kind, message);
  if (reason) e.reason = reason;
  return e;
}

/* ---------- what this browser can do ---------- */

// A tiny module that uses one SIMD instruction.
const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

async function gpuLimits() {
  try {
    const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter || !adapter.features.has('shader-f16')) return 0;
    return Math.min(adapter.limits.maxStorageBufferBindingSize, adapter.limits.maxBufferSize);
  } catch { return 0; }
}

// The models to begin with, from the largest to the smallest. The others are for people who look for them.
export const STARTERS = ['qwen3-0.6b', 'qwen2.5-0.5b', 'smollm2-360m'];
/**
 * The one to propose. A weak device begins with the smallest, when the person uses English: that model knows nothing else.
 * What does not fit on the disk is not proposed while a smaller one fits. `not`: one that just failed here.
 */
export function starter({ models, webgpu, phone, weak, english, freeMB, not = '' }) {
  const order = weak && english ? ['smollm2-360m', 'qwen2.5-0.5b'] : webgpu && !phone && !weak ? STARTERS : STARTERS.slice(1);
  const list = order.slice(order.indexOf(not) + 1).filter((id) => models.includes(id));
  return list.find((id) => freeMB === null || find(id).sizeMB <= freeMB) ?? list[0] ?? null;
}

// {ok, webgpu, reason, recommended, next, phone, weak, freeMB}. `reason` is a sentence for the user, or ''. next(id): what to try after id.
// When ok is false nothing runs here. When webgpu is false only models with gpu:false run.
export async function support() {
  const no = (reason) => ({ ok: false, webgpu: false, reason, recommended: null, phone: false, freeMB: null });
  if (!globalThis.isSecureContext) return no(CANNOT.address);
  if (typeof Worker === 'undefined' || typeof WebAssembly === 'undefined' || !WebAssembly.validate(SIMD)) {
    return no(CANNOT.old);
  }
  try { await (await navigator.storage.getDirectory()).getDirectoryHandle(ROOT, { create: true }); } catch {
    return no(CANNOT.files);
  }
  const phone = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
  const memory = navigator.deviceMemory; // Chrome only, rounded
  const small = Math.min(...BROWSER_MODELS.map((m) => m.minMemoryGB));
  if (memory && memory < small) return no(CANNOT.memory(memory, small));
  const buffer = await gpuLimits();
  const fits = (m) => !m.gpu || (buffer >= m.minBufferMB * MB && !(memory && memory < m.minMemoryGB));
  const webgpu = BROWSER_MODELS.some((m) => m.gpu && fits(m));
  let freeMB = null;
  try { const { quota, usage } = await navigator.storage.estimate(); freeMB = Math.max(0, Math.round((quota - usage) / MB)); } catch { /* not known */ }
  let reason = '';
  if (phone) reason = CANNOT.phone;
  else if (!webgpu) reason = CANNOT.chip;
  const models = BROWSER_MODELS.filter(fits).map((m) => m.id), cores = navigator.hardwareConcurrency || 8;
  const weak = memory <= 4 || (!webgpu && cores <= 4); // little memory, or no graphics chip and an old processor
  const english = /^en\b/i.test(navigator.language || 'en') && /^(en\b|$)/i.test(globalThis.document?.documentElement.lang ?? '');
  const about = { models, webgpu, phone, weak, english, freeMB };
  return { ok: true, webgpu, reason, phone, weak, freeMB, models, recommended: starter(about), next: (id) => (STARTERS.includes(id) ? starter({ ...about, weak: false, webgpu: true, phone: false, not: id }) : starter(about)) };
}

// The line as the browser sees it, only for advice. mbit: 0 when it does not say (Firefox, Safari). Some browsers
// do not say more than 10, so most: true means "10 or faster". metered: mobile data, or the person asked the browser to save data.
export function line() {
  const c = navigator.connection;
  const mbit = c?.downlink > 0 ? c.downlink : 0;
  return { mbit, most: mbit >= 10, metered: c?.saveData === true || c?.type === 'cellular' };
}

/* ---------- files on disk ---------- */

async function dirOf(model) {
  const root = await (await navigator.storage.getDirectory()).getDirectoryHandle(ROOT);
  return root.getDirectoryHandle(folder(model));
}
const flat = (path) => path.replaceAll('/', '__');

// True when every file is here, checked and complete. No network.
export async function cached(id) { try { return await whole(find(id)); } catch { return false; } }
export async function whole(model) {
  try {
    const dir = await dirOf(model);
    const done = JSON.parse(await (await (await dir.getFileHandle('done.json')).getFile()).text());
    for (const path of model.files) {
      const file = await (await dir.getFileHandle(flat(path))).getFile();
      if (!file.size || file.size !== done[path]) return false;
    }
    return true;
  } catch { return false; }
}

// Bytes already on disk, also for a download that was stopped. 0 when there is nothing.
export async function downloaded(id) {
  let bytes = 0;
  try {
    const model = find(id);
    const dir = await dirOf(model);
    for (const path of model.files) {
      try { bytes += (await (await dir.getFileHandle(flat(path))).getFile()).size; } catch { /* not started */ }
    }
  } catch { /* nothing yet */ }
  return bytes;
}

// Deletes the files of one model from this browser. One that was added leaves the list too.
function gone(model) { if (model.added) { BROWSER_MODELS.splice(BROWSER_MODELS.indexOf(model), 1); keepAdded(); } }
export async function remove(id) { // the id of a model, or a model that is not in the list, such as the one for speech
  const model = typeof id === 'string' ? find(id) : id;
  if (ready === model.id) unload();
  let place;
  try { place = await navigator.storage.getDirectory(); } catch { return; } // no place for files at all, so no file: nothing to delete
  try {
    const root = await place.getDirectoryHandle(ROOT);
    await root.removeEntry(folder(model), { recursive: true });
    gone(model);
  } catch (e) {
    if (e?.name === 'NotFoundError') { gone(model); return; }
    throw fail('bad', 'The files are in use. Close other Kabto tabs, then try again.', 'busy');
  }
}

/* ---------- the worker ---------- */

const STOP_MS = 4000; // a worker that has not stopped by then is ended and started again from disk
let worker = null;
let ready = null;    // id of the model that is started
let nextId = 0;
const jobs = new Map();
let tail = Promise.resolve(); // one job at a time

function kill(error) {
  worker?.terminate();
  worker = null;
  ready = null;
  for (const job of [...jobs.values()]) job.end(error ?? fail('server', 'The model was closed.'));
}

function start() {
  if (worker) return worker;
  worker = new Worker(new URL('./browser-worker.js', import.meta.url), { type: 'module', name: 'kabto-model' });
  let heard = false;
  worker.onmessage = ({ data }) => {
    heard = true;
    const job = jobs.get(data.id);
    if (!job) return;
    if (data.type === 'end') job.end();
    else if (data.type === 'error') job.end(fail(data.kind, data.message, data.reason));
    else job.on(data);
  };
  worker.onerror = (event) => {
    event.preventDefault?.();
    // Before its first message, the worker's own file did not load. After it, the model crashed.
    kill(heard
      ? fail('server', 'The model stopped with an error. Try again.', 'crash')
      : fail('offline', 'A part of the app did not load. Check your connection, then try again. The model files are kept.', 'parts'));
  };
  return worker;
}

// Sends one job. `done` settles when the worker is finished with it, also after a stop.
function send(message, on) {
  const id = ++nextId;
  let end;
  const done = new Promise((resolve, reject) => { end = (error) => { jobs.delete(id); if (error) reject(error); else resolve(); }; });
  done.catch(() => {});
  jobs.set(id, { on, end });
  start().postMessage({ ...message, id });
  return {
    done,
    stop() {
      if (!jobs.has(id)) return;
      worker?.postMessage({ type: 'stop', id });
      const timer = setTimeout(() => { if (jobs.has(id)) kill(); }, STOP_MS);
      done.finally(() => clearTimeout(timer)).catch(() => {});
    },
  };
}

// Waits for its turn. Returns the function that gives the turn to the next job.
async function turn(signal) {
  if (signal?.aborted) throw aborted();
  const before = tail;
  let free;
  tail = new Promise((resolve) => { free = resolve; });
  try {
    await Promise.race([before, new Promise((_, reject) => signal?.addEventListener('abort', () => reject(aborted()), { once: true }))]);
  } catch (e) { before.then(free); throw e; }
  return free;
}

// Runs one job to its end, or throws AbortError at once when the signal is aborted.
async function run(message, on, signal) {
  const job = send(message, on);
  let stop;
  try {
    await Promise.race([job.done, new Promise((_, reject) => {
      stop = () => { job.stop(); reject(aborted()); };
      signal?.addEventListener('abort', stop, { once: true });
      if (signal?.aborted) stop();
    })]);
  } finally { signal?.removeEventListener('abort', stop); }
}

export const spec = (m) => ({
  id: m.id, repo: m.repo, revision: m.revision, dtype: m.dtype, gpu: m.gpu, files: m.files,
  hub: HUB, root: ROOT, folder: folder(m), maxPrompt: m.maxPrompt, maxNew: m.maxNew, sees: !!m.sees, hears: !!m.hears, data: m.data,
});

async function ensure(model, { download, onProgress, signal }) {
  if (ready === model.id && worker) return;
  const has = await cached(model.id);
  if (!has && !download) throw fail('model', `${model.name} is not in this browser yet. Download it first.`, 'missing');
  const can = await support();
  if (!can.ok) throw fail('bad', can.reason, 'unsupported');
  if (!can.models.includes(model.id)) {
    throw fail('bad', can.webgpu
      ? `${model.name} needs more memory than this device or its graphics chip offers. Choose a smaller model.`
      : `${model.name} needs WebGPU, which is not available here. Choose ${BROWSER_MODELS[0].name}.`, 'unsupported');
  }
  if (ready) kill(); // two models at once would not fit
  const tell = ({ phase, loaded, total }) => { if (!signal?.aborted) onProgress?.({ phase, loaded, total }); };
  if (!has) {
    Promise.resolve(navigator.storage?.persist?.()).catch(() => {}); // asks to keep the files. Firefox asks the person: the download does not wait for the answer
    if (signal?.aborted) throw aborted();
    await run({ type: 'download', model: spec(model) }, tell, signal);
  }
  tell({ phase: 'start' });
  try { await run({ type: 'start', model: spec(model) }, () => {}, signal); } catch (e) {
    kill(); // a half started model keeps its memory
    throw e;
  }
  ready = model.id;
}

/* ---------- what the app calls ---------- */

export async function load(id, { onProgress, signal } = {}) {
  const model = find(id);
  const free = await turn(signal);
  try { await ensure(model, { download: true, onProgress, signal }); } finally { release(free); }
}

export async function* chat({ model: id, messages, tools = [], signal, onProgress, sampling, wish } = {}) {
  const model = find(id);
  const free = await turn(signal);
  // Stops the model when the caller aborts, and also when it leaves its loop early.
  const quit = new AbortController();
  const stop = () => quit.abort();
  signal?.addEventListener('abort', stop, { once: true });
  try {
    await ensure(model, { download: false, onProgress, signal });
    const queue = [];
    let wake = () => {}, finished = false, error = null, cut = false;
    const job = run({ type: 'chat', messages, tools: model.tools ? tools : [], push: !!sampling, wish }, (data) => {
      if (data.type === 'text') queue.push(data.text);
      if (data.type === 'length') cut = true;
      wake();
    }, quit.signal).then(() => {}, (e) => { error = e; }).finally(() => { finished = true; wake(); });
    try {
      for (;;) {
        if (signal?.aborted) throw aborted();
        if (queue.length) { yield queue.splice(0).join(''); continue; }
        if (finished) break;
        await new Promise((resolve) => { wake = resolve; });
      }
    } finally {
      if (!finished) { quit.abort(); await job; }
    }
    if (error) {
      if (error.reason === 'memory' || error.reason === 'crash') kill();
      throw error;
    }
    if (cut) throw fail('limit', 'The answer reached the length limit of this model and stops here. Ask it to go on.', 'length');
  } finally { signal?.removeEventListener('abort', stop); release(free); }
}

/** One question, asked so that everybody gets the same answer to it: see repeat.js. The model has to be here already. */
export async function repeat(id, { ask, most, signal, onProgress, onText }) {
  const model = find(id), free = await turn(signal);
  try {
    await ensure(model, { download: false, onProgress, signal });
    let run_ = null;
    await run({ type: 'repeat', ask, most }, (d) => { if (d.type === 'text') onText?.(d.text); if (d.type === 'run') run_ = d.run; }, signal);
    if (!run_) throw aborted();
    return run_;
  } catch (e) { if (e?.reason === 'memory' || e?.reason === 'crash') kill(); throw e; } finally { release(free); }
}

// The next job starts when the worker has really finished the last one.
function release(free) {
  const busy = [...jobs.keys()];
  if (!busy.length) { free(); return; }
  const wait = () => { if (busy.some((id) => jobs.has(id))) setTimeout(wait, 20); else free(); };
  wait();
}

// Frees the memory. The files stay on disk.
export function unload() { kill(); }
