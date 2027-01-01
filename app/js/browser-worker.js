// browser-worker.js: downloads, checks, starts and runs one model, away from the page.
// It talks only to browser.js. The one network address it uses is the model's repository, during 'download'.

const VENDOR = new URL('../vendor/', import.meta.url);
const FLUSH = 32_000_000;
const TELL_MS = 150;
const RETRIES = 4;
const STALL_MS = 30_000; // a line that stays open and sends nothing: after this long without a byte, the rest is asked for again

let model = null, tokenizer = null, processor = null, spec = null, lib = null;
let current = null; // {id, ctl, stop}

class Problem extends Error {
  constructor(kind, message, reason) { super(message); this.kind = kind; this.reason = reason; }
}

self.onmessage = async ({ data }) => {
  if (data.type === 'stop') { if (current?.id === data.id) { current.ctl.abort(); current.stop?.(); } return; }
  const post = (m) => self.postMessage({ ...m, id: data.id });
  const mine = { id: data.id, ctl: new AbortController(), stop: null };
  current = mine;
  try {
    if (data.type === 'download') await download(data.model, post, mine.ctl.signal);
    else if (data.type === 'start') await startModel(data.model);
    else if (data.type === 'hear') await hear(data, post, mine);
    else if (data.type === 'repeat') await again(data, post, mine);
    else if (data.type === 'chat') await answer(data.messages, data.tools ?? [], post, mine, data.push, data.wish);
    post({ type: 'end' });
  } catch (e) {
    if (mine.ctl.signal.aborted) { post({ type: 'end' }); return; }
    if (!(e instanceof Problem)) console.error(e);
    const p = e instanceof Problem ? e : explain(e, data.type);
    post({ type: 'error', kind: p.kind, message: p.message, reason: p.reason });
  } finally { if (current === mine) current = null; }
};

function explain(e, step) {
  const text = `${e?.name ?? ''} ${e?.message ?? e}`;
  if (e?.name === 'QuotaExceededError') return full();
  if (/CompileError|Content Security Policy|unsafe-eval/i.test(text)) {
    return new Problem('bad', 'This site or this browser does not allow a model to run here (WebAssembly is blocked). Use another choice in settings.', 'unsupported');
  }
  if (step === 'start' && /Failed to fetch|dynamically imported module|importing a module|NetworkError|Load failed|both async and sync fetching/i.test(text)) {
    return new Problem('offline', 'A part of the app did not load. Check your connection, then try again. The model files are kept.', 'parts');
  }
  if (/out of memory|OOM\b|bad_alloc|allocation failed|failed to allocate|could not allocate|memory access out of bounds|invalid (typed )?array length|RangeError|OperationError.*size|buffer size/i.test(text)) {
    return new Problem('limit', 'There is not enough memory for this model. Close other tabs, or choose a smaller model.', 'memory');
  }
  if (/device.*(lost|destroyed|hung)|GPUDevice|webgpu/i.test(text)) {
    return new Problem('server', 'The graphics chip stopped working on this model. Try again, or choose the small model.', 'crash');
  }
  if (step === 'start') return new Problem('server', 'The model did not start. Reload the page and try again, or choose another model.', 'crash');
  return new Problem('server', 'The model stopped with an error. Try again.', 'crash');
}
const full = () => new Problem('limit', 'There is not enough free disk space for this model in this browser. Free some space and try again. What was downloaded is kept.', 'storage');

/* ---------- files ---------- */

const flat = (path) => path.replaceAll('/', '__');

async function openDir(m, create) {
  const root = await (await navigator.storage.getDirectory()).getDirectoryHandle(m.root, { create });
  return { root, dir: await root.getDirectoryHandle(m.folder, { create }) };
}
const readFile = async (dir, name) => (await dir.getFileHandle(name)).getFile();

async function writeText(dir, name, text) {
  const handle = await (await dir.getFileHandle(name, { create: true })).createSyncAccessHandle();
  try { handle.truncate(0); handle.write(new TextEncoder().encode(text), { at: 0 }); handle.flush(); } finally { handle.close(); }
}

const hex = (buffer) => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');

// Large files are listed with their SHA-256, small ones with their git id (SHA-1 over a short header and the bytes).
async function matches(file, entry) {
  if (file.size !== entry.size) return false;
  const bytes = await file.arrayBuffer();
  if (entry.sha256) return hex(await crypto.subtle.digest('SHA-256', bytes)) === entry.sha256;
  const head = new TextEncoder().encode(`blob ${entry.size}\0`);
  const all = new Uint8Array(head.length + bytes.byteLength);
  all.set(head); all.set(new Uint8Array(bytes), head.length);
  return hex(await crypto.subtle.digest('SHA-1', all)) === entry.oid;
}

/* ---------- download ---------- */

async function get(url, signal, headers) {
  return fetch(url, { signal, headers, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
}

function refuse(status) {
  if (status === 429) return new Problem('limit', 'Hugging Face asks us to wait. Try again in a few minutes. What was downloaded is kept.');
  if (status >= 500) return new Problem('server', 'Hugging Face has a problem right now. Try again later. What was downloaded is kept.');
  return new Problem('model', 'This model is not available on Hugging Face any more.', 'missing');
}
const offline = () => new Problem('offline', 'The download stopped because the connection was lost. Start it again and it goes on from there.');

const pause = (ms, signal) => new Promise((resolve, reject) => {
  const timer = setTimeout(resolve, ms);
  signal.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
});

async function listing(m, signal) {
  let res;
  try { res = await get(`${m.hub}/api/models/${m.repo}/tree/${m.revision}?recursive=true`, signal); } catch (e) {
    if (signal.aborted) throw e;
    throw new Problem('offline', 'Hugging Face did not answer. Check your connection, then try again.');
  }
  if (!res.ok) throw refuse(res.status);
  const all = new Map((await res.json()).map((f) => [f.path, { size: f.lfs?.size ?? f.size, sha256: f.lfs?.oid, oid: f.oid }]));
  return m.files.map((path) => {
    const entry = all.get(path);
    if (!entry || !(entry.size > 0)) throw refuse(404);
    return { path, ...entry };
  });
}

async function download(m, post, signal) {
  // Two tabs must not write the same file.
  await navigator.locks.request(`kabto-model-${m.id}`, { ifAvailable: true }, async (lock) => {
    if (!lock) throw new Problem('bad', 'Another tab is already downloading this model.', 'busy');
    const files = await listing(m, signal);
    const { root, dir } = await openDir(m, true);
    for await (const name of root.keys()) { // an older version of the same model
      if (name.startsWith(`${m.id}@`) && name !== m.folder) await root.removeEntry(name, { recursive: true }).catch(() => {});
    }
    const total = files.reduce((n, f) => n + f.size, 0);
    const have = new Map();
    for (const f of files) {
      const size = await readFile(dir, flat(f.path)).then((x) => x.size, () => 0);
      have.set(f.path, size > f.size ? 0 : size);
    }
    const sum = () => [...have.values()].reduce((a, b) => a + b, 0);
    const { quota, usage } = await navigator.storage.estimate().catch(() => ({}));
    if (quota && quota - usage < total - sum()) throw full();

    let told = 0, later = 0; // later: the last number of a burst is still said, or a line that goes quiet shows an old one
    const tell = (phase, loaded, now) => {
      clearTimeout(later);
      if (!now && performance.now() - told < TELL_MS) { later = setTimeout(() => tell(phase, sum(), true), TELL_MS); return; }
      told = performance.now();
      post({ type: 'progress', phase, loaded, total });
    };
    tell('download', sum(), true);
    for (const f of files) await fetchFile(m, dir, f, have, () => tell('download', sum()), signal);

    let checked = 0;
    tell('check', 0, true);
    for (const f of files) {
      signal.throwIfAborted();
      if (!await matches(await readFile(dir, flat(f.path)), f)) {
        await dir.removeEntry(flat(f.path));
        throw new Problem('bad', 'A file arrived damaged and was deleted. Start the download again: only that file is fetched.');
      }
      checked += f.size;
      tell('check', checked, true);
    }
    await writeText(dir, 'done.json', JSON.stringify(Object.fromEntries(files.map((f) => [f.path, f.size]))));
  });
}

// The next piece, or a TypeError when nothing came for STALL_MS: then the loop below asks again from where it is.
function orSilence(reader) {
  let timer;
  const silent = new Promise((_, reject) => { timer = setTimeout(() => { reader.cancel().catch(() => {}); reject(new TypeError('nothing arrived')); }, STALL_MS); });
  return Promise.race([reader.read(), silent]).finally(() => clearTimeout(timer));
}

async function fetchFile(m, dir, f, have, tell, signal) {
  if (have.get(f.path) === f.size) return;
  const url = `${m.hub}/${m.repo}/resolve/${m.revision}/${f.path}`;
  let handle;
  try { handle = await (await dir.getFileHandle(flat(f.path), { create: true })).createSyncAccessHandle(); } catch {
    throw new Problem('bad', 'The model files are in use. Close other Kabto tabs, then try again.', 'busy');
  }
  try {
    if (handle.getSize() > f.size) handle.truncate(0);
    let at = handle.getSize();
    let failures = 0;
    while (at < f.size) {
      const from = at;
      let res = null;
      try {
        if (at) {
          // Some networks and proxies refuse partial requests. Then the whole file is read again and the known part skipped.
          try { res = await get(url, signal, { Range: `bytes=${at}-` }); } catch (e) { if (signal.aborted) throw e; }
          if (res && res.status !== 206 && res.status !== 200) { await res.body?.cancel(); res = null; }
        }
        res ??= await get(url, signal);
        if (!res.ok) throw refuse(res.status);
        let skip = res.status === 206 ? 0 : at;
        let unsaved = 0;
        const reader = res.body.getReader();
        for (;;) {
          const { done, value } = await orSilence(reader);
          if (done) break;
          let bytes = value;
          if (skip) {
            const n = Math.min(skip, bytes.length);
            skip -= n;
            bytes = bytes.subarray(n);
            if (!bytes.length) continue;
          }
          if (at + bytes.length > f.size) throw new Problem('bad', 'Hugging Face sent a file of the wrong size. Try again later.');
          const written = handle.write(bytes, { at });
          if (written !== bytes.length) throw full();
          at += written;
          unsaved += written;
          if (unsaved >= FLUSH) { handle.flush(); unsaved = 0; }
          have.set(f.path, at);
          tell();
        }
      } catch (e) {
        if (signal.aborted || (e instanceof Problem && e.kind !== 'server')) throw e;
        if (e?.name === 'QuotaExceededError') throw full();
        if (!(e instanceof Problem) && !(e instanceof TypeError) && e?.name !== 'NetworkError') throw e;
        if (at > from) failures = 0; // it moved, so the line is only shaky
        if (++failures > RETRIES) throw e instanceof Problem ? e : offline();
        await pause(500 * 2 ** failures, signal);
        continue;
      }
      if (at < f.size && at === from && ++failures > RETRIES) throw offline();
    }
  } finally {
    try { handle.flush(); } finally { handle.close(); }
  }
}

/* ---------- start ---------- */

async function startModel(m) {
  const { dir } = await openDir(m, false);
  lib ??= await import(new URL('transformers.min.js', VENDOR).href);
  const { env, AutoTokenizer, AutoProcessor, AutoModelForCausalLM, AutoModelForImageTextToText, AutoModelForSpeechSeq2Seq, LogLevel } = lib;
  env.logLevel = LogLevel.ERROR;
  env.allowLocalModels = false;
  env.useBrowserCache = false;
  env.useWasmCache = false;
  env.remoteHost = `${m.hub}/`;
  // The library never reaches the network: every file it asks for is read from disk or does not exist.
  env.fetch = async (input) => {
    const url = decodeURIComponent(new URL(String(input)).pathname);
    const path = m.files.find((f) => url.endsWith(`/${m.revision}/${f}`));
    if (!path) return new Response(null, { status: 404 });
    const file = await readFile(dir, flat(path));
    return new Response(file.stream(), { status: 200, headers: { 'Content-Length': String(file.size) } });
  };
  const wasm = env.backends.onnx.wasm;
  const build = m.gpu ? 'ort-wasm-simd-threaded.asyncify' : 'ort-wasm-simd-threaded';
  wasm.wasmPaths = { mjs: new URL(`${build}.mjs`, VENDOR).href, wasm: new URL(`${build}.wasm`, VENDOR).href };
  // Several threads need the COOP and COEP headers. Without them one thread does the work.
  wasm.numThreads = self.crossOriginIsolated ? Math.min(8, Math.max(1, Math.ceil((navigator.hardwareConcurrency || 2) / 2))) : 1;

  const options = { revision: m.revision };
  tokenizer = await AutoTokenizer.from_pretrained(m.repo, options);
  processor = m.sees || m.hears ? await AutoProcessor.from_pretrained(m.repo, options) : null;
  model = await (m.hears ? AutoModelForSpeechSeq2Seq : m.sees ? AutoModelForImageTextToText : AutoModelForCausalLM).from_pretrained(m.repo, { ...options, device: m.gpu ? 'webgpu' : 'wasm', ...(m.data === undefined ? {} : { use_external_data_format: m.data }), dtype: m.sees ? { embed_tokens: m.dtype, vision_encoder: m.dtype, decoder_model_merged: m.dtype } : m.dtype });
  spec = m;

  // On the processor a whole answer would run without a pause, and a stop message would wait for its end.
  const forward = model.forward.bind(model);
  const channel = new MessageChannel();
  model.forward = async (inputs) => {
    await new Promise((resolve) => { channel.port1.onmessage = resolve; channel.port2.postMessage(0); });
    return forward(inputs);
  };
}

/* ---------- hear ---------- */

// Speech to text. sound: 16,000 numbers a second. The model takes 30 seconds at a time, so longer speech is cut at its quietest place.
const RATE = 16000, PIECE = 29 * RATE;
function pieces(sound) {
  const out = [];
  let at = 0;
  while (sound.length - at > PIECE) {
    let best = at + PIECE, least = Infinity;
    for (let i = at + PIECE - 6 * RATE; i < at + PIECE; i += 1600) { let sum = 0; for (let k = i; k < i + 1600; k++) sum += sound[k] * sound[k]; if (sum < least) { least = sum; best = i + 800; } }
    out.push(sound.subarray(at, best)); at = best;
  }
  out.push(sound.subarray(at));
  return out;
}
async function hear({ sound, language }, post, mine) {
  if (!model || !spec.hears) throw new Problem('model', 'The model is not started.', 'missing');
  const criteria = new lib.InterruptableStoppingCriteria();
  mine.stop = () => criteria.interrupt();
  for (const part of pieces(sound)) {
    if (mine.ctl.signal.aborted) return;
    let loud = 0; for (const v of part) loud = Math.max(loud, Math.abs(v));
    if (part.length < RATE / 4 || loud < 0.01) continue; // silence: the model would invent words
    const inputs = await processor(part);
    const ids = await model.generate({ ...inputs, max_new_tokens: 440, language, task: 'transcribe', stopping_criteria: criteria });
    const text = tokenizer.batch_decode(ids, { skip_special_tokens: true })[0].trim();
    if (text && !mine.ctl.signal.aborted) post({ type: 'text', text });
  }
}

/* ---------- answer ---------- */

const PICTURE = 640; // the longest side, in dots: about 300 pieces of the prompt
async function openPicture(url) {
  const bytes = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  const image = await lib.RawImage.fromBlob(new Blob([bytes], { type: /^data:([^;]+)/.exec(url)?.[1] ?? 'image/jpeg' }));
  const k = Math.min(1, PICTURE / Math.max(image.width, image.height));
  return k < 1 ? image.resize(Math.round(image.width * k), Math.round(image.height * k)) : image;
}

// The messages come as a server would get them. The template of a model wants pictures without their data, and calls as objects.
async function prompt(messages, tools) {
  const urls = [];
  const list = messages.map(({ role, content, tool_calls }) => ({
    role,
    content: !Array.isArray(content) ? content : content.map((p) => { if (p.type !== 'image_url') return p; urls.push(p.image_url.url); return { type: 'image' }; }),
    ...(tool_calls ? { tool_calls: tool_calls.map(({ function: f }) => { let args = {}; try { args = JSON.parse(f.arguments || '{}'); } catch { /* it was broken when it came */ } return { type: 'function', function: { name: f.name, arguments: args } }; }) } : {}),
  }));
  const options = { add_generation_prompt: true, enable_thinking: false, ...(tools.length ? { tools } : {}) };
  if (!urls.length || !processor) return tokenizer.apply_chat_template(list, { ...options, return_dict: true });
  const text = tokenizer.apply_chat_template(list, { ...options, tokenize: false });
  return processor(text, await Promise.all(urls.map(openPicture)));
}

// One question, asked so that a second device can compare: nothing by chance, on the processor. Every number the model gives for
// its next word goes into one fingerprint, so a second run compares the sums and not only the words. See repeat.js.
async function again({ ask, most }, post, mine) {
  if (!model || spec.gpu) throw new Problem('model', 'The model is not started.', 'missing');
  if (/strftime_now/.test(tokenizer.get_chat_template())) throw new Problem('model', 'This model is told the date of today, so it can answer in another way tomorrow. Choose another model.', 'date');
  // "<|im_end|>" and the like end the question and begin an answer: the words after it would look as if the model had said them.
  if (tokenizer.encode(ask, { add_special_tokens: false }).some((t) => tokenizer.all_special_ids.includes(Number(t)))) throw new Problem('bad', 'This question holds marks that tell the model who is speaking. With them a question can put words into its mouth, so it is not asked.', 'marks');
  const inputs = await prompt([{ role: 'user', content: ask }], []), before = inputs.input_ids.dims.at(-1);
  if (before > spec.maxPrompt) throw new Problem('limit', 'The question is too long for this model.', 'long');
  const criteria = new lib.InterruptableStoppingCriteria(), forward = model.forward, sha = async (b) => new Uint8Array(await crypto.subtle.digest('SHA-256', b));
  mine.stop = () => criteria.interrupt();
  let chain = new Uint8Array(32), steps = 0;
  model.forward = async (given) => {
    const out = await forward(given), { data, dims } = out.logits, last = data.slice(data.length - dims.at(-1)); // the numbers for the next word
    if (last.some(Number.isNaN)) throw new Problem('model', 'This model worked out something that is not a number, so its answer cannot be compared.', 'nan'); // its bits differ between processors
    chain = await sha(await new Blob([chain, last]).arrayBuffer()); steps++;
    return out;
  };
  const streamer = new lib.TextStreamer(tokenizer, { skip_prompt: true, skip_special_tokens: true, callback_function: (text) => { if (text && !mine.ctl.signal.aborted) post({ type: 'text', text }); } });
  try {
    const ids = (await model.generate({ ...inputs, max_new_tokens: most, do_sample: false, streamer, stopping_criteria: criteria })).tolist()[0].slice(before).map(Number);
    if (mine.ctl.signal.aborted) return;
    const words = tokenizer.decode(ids, { skip_special_tokens: true }), numbers = await sha(await new Blob([chain, Uint32Array.from(ids)]).arrayBuffer());
    post({ type: 'run', run: { answer: words, tokens: ids.length, steps, numbers: Array.from(numbers, (x) => x.toString(16).padStart(2, '0')).join(''), end: ids.length >= most ? 'length' : 'stop' } });
  } finally { model.forward = forward; }
}

async function answer(messages, tools, post, mine, push, wish) {
  const most = Math.min(wish?.max_tokens || spec.maxNew, 4096); // more would fill the memory of a device
  if (!model) throw new Problem('model', 'The model is not started.', 'missing');
  const inputs = await prompt(messages, tools);
  const length = inputs.input_ids.dims.at(-1);
  if (length > spec.maxPrompt) throw new Problem('limit', 'The conversation is too long for this model. Start a new chat, or choose a bigger model.', 'long');
  const criteria = new lib.InterruptableStoppingCriteria();
  mine.stop = () => criteria.interrupt();
  if (mine.ctl.signal.aborted) return;
  let tokens = 0;
  const streamer = new lib.TextStreamer(tokenizer, {
    skip_prompt: true,
    skip_special_tokens: true,
    callback_function: (text) => { if (text && !mine.ctl.signal.aborted) post({ type: 'text', text }); },
    token_callback_function: () => { tokens += 1; },
  });
  // The temperatures are those the makers of these models name. A light push against repeating, unless the model brings its own.
  await model.generate({ ...inputs, max_new_tokens: most, ...(tools.length ? { do_sample: true, temperature: 0.3, top_p: 0.9, top_k: 20 } : { do_sample: true, temperature: 0.7, top_p: 0.8, top_k: 20 }), ...(wish?.temperature ? { temperature: wish.temperature } : {}), ...(push && !(model.generation_config?.repetition_penalty > 1) ? { repetition_penalty: 1.05 } : {}), streamer, stopping_criteria: criteria });
  if (tokens >= most && !mine.ctl.signal.aborted) post({ type: 'length' });
}
