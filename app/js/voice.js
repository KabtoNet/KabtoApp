// voice.js: speak instead of type. The sound is written down by a model on this device and thrown away. Loaded at the first click.
// The model gets a worker of its own, so the model that answers stays where it is, and leaves the memory after a while.
import { spec, support, whole } from './browser.js';
import { LANGS } from './words.js';

/** Whisper base by OpenAI, 74 million numbers, many languages. Sizes and revision were read on 31 December 2026. */
export const HEARS = {
  id: 'whisper-base', name: 'Whisper base', sizeMB: 80, gpu: false, hears: true, license: 'Apache-2.0',
  repo: 'onnx-community/whisper-base', revision: '27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c', dtype: 'int8',
  files: ['config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer_config.json', 'tokenizer.json', 'onnx/encoder_model_int8.onnx', 'onnx/decoder_model_merged_int8.onnx'],
};
export const MOST_S = 180; // seconds in one go
const RATE = 16000, IDLE = 180_000;

/** Can this browser listen at all? Quick, without asking for the microphone. */
export const canListen = () => Boolean(globalThis.isSecureContext && navigator.mediaDevices?.getUserMedia && globalThis.MediaRecorder && globalThis.AudioContext && globalThis.Worker);

/** The language spoken, two letters. The browser knows it better than the app, which many people leave in English. */
export function spoken(list = navigator.languages ?? []) {
  const known = LANGS.map(([v]) => v.slice(0, 2));
  return list.map((l) => l.slice(0, 2).toLowerCase()).find((l) => known.includes(l)) ?? 'en';
}

let worker = null, ready = false, ids = 0, idle = 0;
export function rest() { clearTimeout(idle); worker?.terminate(); worker = null; ready = false; }

function send(message, on, signal, move = []) {
  worker ??= new Worker(new URL('./browser-worker.js', import.meta.url), { type: 'module', name: 'kabto-voice' });
  const mine = worker, id = ++ids;
  return new Promise((resolve, reject) => {
    const stop = () => { mine.postMessage({ type: 'stop', id }); if (message.type !== 'download') rest(); done(); reject(new DOMException('Stopped.', 'AbortError')); };
    const done = () => { signal?.removeEventListener('abort', stop); mine.removeEventListener('message', hear); mine.removeEventListener('error', broke); };
    const hear = ({ data }) => {
      if (data.id !== id) return;
      if (data.type === 'end') { done(); resolve(); } else if (data.type === 'error') { done(); rest(); reject(Object.assign(new Error(data.message), { kind: data.kind, reason: data.reason })); } else on?.(data);
    };
    const broke = (e) => { e.preventDefault?.(); done(); rest(); reject(new Error('worker')); };
    if (signal?.aborted) { reject(new DOMException('Stopped.', 'AbortError')); return; }
    mine.addEventListener('message', hear); mine.addEventListener('error', broke); signal?.addEventListener('abort', stop, { once: true });
    mine.postMessage({ ...message, id }, move);
  });
}

export const here = () => whole(HEARS);
/** Gets the model: once 80 MB. told({phase, loaded, total}). */
export async function get(told, signal) {
  if (!(await support()).ok) throw Object.assign(new Error('unsupported'), { reason: 'unsupported' });
  await send({ type: 'download', model: { ...spec(HEARS), hears: true } }, told, signal);
}

/** The microphone. Gives {stop, drop}: stop() ends and gives the sound as a Blob, drop() throws it away. */
export async function listen({ full } = {}) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
  const parts = [], rec = new MediaRecorder(stream);
  rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  const ended = new Promise((resolve) => { rec.onstop = resolve; });
  const off = () => { clearTimeout(timer); for (const t of stream.getTracks()) t.stop(); };
  const timer = setTimeout(() => full?.(), MOST_S * 1000);
  rec.start(1000);
  return {
    async stop() { if (rec.state !== 'inactive') rec.stop(); await ended; off(); return new Blob(parts, { type: rec.mimeType }); },
    drop() { rec.ondataavailable = null; if (rec.state !== 'inactive') rec.stop(); off(); },
  };
}

/** Any sound the browser can open, as one row of numbers at the speed the model wants. */
export async function numbers(blob) {
  const ctx = new OfflineAudioContext(1, 1, RATE), b = await ctx.decodeAudioData(await blob.arrayBuffer()), out = new Float32Array(b.length);
  for (let c = 0; c < b.numberOfChannels; c++) { const from = b.getChannelData(c); for (let i = 0; i < out.length; i++) out[i] += from[i] / b.numberOfChannels; }
  return out;
}

/** What was said. The model starts from the disk the first time. */
export async function write(blob, { language = spoken(), signal } = {}) {
  clearTimeout(idle);
  const sound = await numbers(blob), said = [];
  if (!ready) { await send({ type: 'start', model: spec(HEARS) }, null, signal); ready = true; }
  await send({ type: 'hear', sound, language }, (d) => { if (d.type === 'text') said.push(d.text); }, signal, [sound.buffer]);
  idle = setTimeout(rest, IDLE);
  return said.join(' ').trim();
}
