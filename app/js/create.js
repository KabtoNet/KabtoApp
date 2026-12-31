// create.js: a picture or a video from one sentence, made by an open model at a provider of Hugging Face, with the person's own
// token. Nothing here draws. The person is billed at Hugging Face, so nothing is asked twice and nothing starts by itself.
//
// The addresses and the shape of the answers were read on 31 December 2026 in the official client, @huggingface/inference 4.14.3
// on npm (src/providers/fal-ai.ts, wavespeed.ts, providerHelper.ts, lib/getInferenceProviderMapping.ts). They were tried here with
// a stand-in only: whether they answer a web page has to be seen in a real browser.
//   GET  huggingface.co/api/models/<model>?expand[]=inferenceProviderMapping    who runs it. Without the token
//   POST router.huggingface.co/fal-ai/<id>?_subdomain=queue                     {prompt} -> {request_id, status, response_url}
//   GET  router.huggingface.co/fal-ai/<path of response_url>/status?_subdomain=queue, then the same without /status
//   POST router.huggingface.co/wavespeed/api/v3/<id>                            {prompt} -> {data: {urls: {get}}}
//   GET  router.huggingface.co/wavespeed/<path of urls.get>                     {data: {status, outputs: [url], error}}
//   GET  the finished file, at the address the provider gives. Without the token
// The token goes to router.huggingface.co and nowhere else.
import { HUB } from './browser.js';

export const ROUTER = 'https://router.huggingface.co';
/** The first of each kind is the one that is taken when nobody chooses. The names were on huggingface.co on 31 December 2026. */
export const MODELS = [
  { id: 'Qwen/Qwen-Image', name: 'Qwen-Image', by: 'Alibaba', kind: 'picture', license: 'Apache-2.0' },
  { id: 'black-forest-labs/FLUX.1-Krea-dev', name: 'FLUX.1 Krea', by: 'Black Forest Labs', kind: 'picture', license: '' },
  { id: 'black-forest-labs/FLUX.1-dev', name: 'FLUX.1 dev', by: 'Black Forest Labs', kind: 'picture', license: '' },
  { id: 'tencent/HunyuanImage-2.1', name: 'HunyuanImage 2.1', by: 'Tencent', kind: 'picture', license: '' },
  { id: 'Wan-AI/Wan2.2-TI2V-5B', name: 'Wan 2.2 5B', by: 'Alibaba', kind: 'video', license: 'Apache-2.0' },
  { id: 'tencent/HunyuanVideo', name: 'HunyuanVideo', by: 'Tencent', kind: 'video', license: '' },
];
const TASK = { picture: 'text-to-image', video: 'text-to-video' };
export const PROVIDERS = { 'fal-ai': 'fal', wavespeed: 'WaveSpeedAI' };
export const MOST = 2000; // characters
const MOST_BYTES = 200_000_000, ASK_MS = 60_000, FILE_MS = 300_000, LONGEST_MS = 15 * 60_000;

/** Does the sentence ask for something that moves? */
export const kindOf = (text) => (/\b(?:videos?|films?|movies?|clips?|animations?|animated?|footage)\b/i.test(String(text ?? '')) ? 'video' : 'picture');

// kind: 'auth' 'credit' 'limit' 'nobody' 'refused' 'offline' 'blocked' 'late' 'bad'. detail: the words of the service. url: a finished file that could not be read here
export class CreateError extends Error { constructor(kind, more = {}) { super(kind); this.name = 'CreateError'; this.kind = kind; Object.assign(this, more); } }

const line = (v) => String(v ?? '').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
async function ask(url, { key, body, signal, ms = ASK_MS } = {}) {
  const limit = AbortSignal.timeout(ms);
  try {
    return await fetch(url, { method: body ? 'POST' : 'GET', headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}), signal: signal ? AbortSignal.any([signal, limit]) : limit, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', ...(key ? { redirect: 'error' } : {}) });
  } catch { signal?.throwIfAborted(); throw new CreateError(limit.aborted ? 'late' : 'offline'); }
}
async function json(url, options) {
  const res = await ask(url, options);
  let data = null;
  try { data = JSON.parse(await res.text()); } catch { options.signal?.throwIfAborted(); }
  if (res.ok && data && typeof data === 'object') return data;
  const said = data?.error?.message ?? data?.error ?? data?.message ?? (Array.isArray(data?.detail) ? data.detail[0]?.msg : data?.detail);
  throw new CreateError({ 401: 'auth', 402: 'credit', 403: 'auth', 429: 'limit' }[res.status] ?? (res.ok || res.status >= 500 ? 'bad' : 'refused'), { detail: typeof said === 'string' ? line(said) : '' });
}

/** Who runs this model now: {provider, id}, the first one that Kabto knows how to ask. */
export async function whoRuns(model, signal) {
  const all = (await json(`${HUB}/api/models/${model.id}?expand[]=inferenceProviderMapping`, { signal })).inferenceProviderMapping ?? {};
  const list = Array.isArray(all) ? all : Object.entries(all).map(([provider, m]) => ({ provider, ...m }));
  for (const provider of Object.keys(PROVIDERS)) {
    const m = list.find((x) => x?.provider === provider && x.status === 'live' && x.task === TASK[model.kind] && !x.adapter);
    if (m && /^[\w.-]+(\/[\w.-]+)*$/.test(m.providerId) && !m.providerId.includes('..')) return { provider, id: m.providerId };
  }
  throw new CreateError('nobody');
}

// Of an address that a provider gives, only the path is used, at the router: the token cannot be sent anywhere else.
const pathOf = (url) => { try { return new URL(url).pathname; } catch { throw new CreateError('bad'); } };
const pause = (ms, signal) => new Promise((go, no) => {
  const stop = () => { clearTimeout(t); no(signal.reason); }, t = setTimeout(() => { signal?.removeEventListener('abort', stop); go(); }, ms);
  if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, { once: true });
});

// Each gives start(id, prompt), the address to look at, and look(address): {url} when it is ready, or {part}: 'line' or 'work'.
const WAYS = {
  'fal-ai': {
    async start(id, prompt, o) { const r = await json(`${ROUTER}/fal-ai/${id}?_subdomain=queue`, { ...o, body: { prompt } }); return `${ROUTER}/fal-ai${pathOf(r.response_url)}`; },
    async look(at, o) {
      const s = await json(`${at}/status?_subdomain=queue`, o);
      if (s.status !== 'COMPLETED') return { part: s.status === 'IN_QUEUE' ? 'line' : 'work' };
      const r = await json(`${at}?_subdomain=queue`, o);
      return { url: r.images?.[0]?.url ?? r.video?.url ?? '' };
    },
  },
  wavespeed: {
    async start(id, prompt, o) { const r = await json(`${ROUTER}/wavespeed/api/v3/${id}`, { ...o, body: { prompt } }); return `${ROUTER}/wavespeed${pathOf(r.data?.urls?.get)}`; },
    async look(at, o) {
      const d = (await json(at, o)).data ?? {};
      if (d.status === 'failed') throw new CreateError('refused', { detail: line(d.error) });
      return d.status === 'completed' ? { url: d.outputs?.[0] ?? '' } : { part: d.status === 'created' ? 'line' : 'work' };
    },
  },
};

/** What the file really is, by its first bytes: 'image/png' and so on, or ''. */
export function typeOf(b) {
  const at = (i, s) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (at(1, 'PNG')) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (at(0, 'RIFF') && at(8, 'WEBP')) return 'image/webp';
  if (at(4, 'ftyp')) return 'video/mp4';
  return b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3 ? 'video/webm' : '';
}

/**
 * Makes it. Resolves with {blob, by}: by is the name of the provider. told({part, by}) while it goes on: 'who' 'line' 'work' 'file'.
 * A CreateError 'blocked' has the address of the finished file: it is paid for, only this page may not read it.
 */
export async function create(model, sentence, { key, signal, told, every = 1500 } = {}) {
  const prompt = String(sentence ?? '').trim().slice(0, MOST);
  told?.({ part: 'who' });
  const { provider, id } = await whoRuns(model, signal), way = WAYS[provider], by = PROVIDERS[provider], o = { key, signal }, until = Date.now() + LONGEST_MS;
  told?.({ part: 'line', by });
  const at = await way.start(id, prompt, o);
  let url = '', missed = 0;
  for (;;) {
    await pause(every, signal);
    if (Date.now() > until) throw new CreateError('late');
    let now;
    try { now = await way.look(at, o); missed = 0; } catch (e) { // a short gap in the line must not lose what is being paid for
      if (!(e instanceof CreateError) || !['offline', 'late', 'bad', 'limit'].includes(e.kind) || ++missed > 4) throw e;
      continue;
    }
    if (now.url !== undefined) { url = String(now.url); break; }
    told?.({ part: now.part, by });
  }
  if (!/^https:\/\//.test(url)) throw new CreateError('bad');
  told?.({ part: 'file', by });
  let bytes = new Uint8Array();
  try {
    const res = await ask(url, { signal, ms: FILE_MS });
    if (res.ok && !(+res.headers.get('content-length') > MOST_BYTES)) bytes = new Uint8Array(await res.arrayBuffer());
  } catch { signal?.throwIfAborted(); }
  const type = typeOf(bytes);
  if (!type) throw new CreateError('blocked', { url, by });
  return { blob: new Blob([bytes], { type }), by };
}
