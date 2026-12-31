// hub.js: any public chat model of huggingface.co. It looks for a model, says in which ways it can answer, and turns a
// repository into a model for browser.js. Nothing here touches the page, and nothing is asked before search() or look().
import { HUB } from './browser.js';

const MB = 1_000_000;
const REPO = /^[A-Za-z0-9][\w.-]{0,95}\/[A-Za-z0-9][\w.-]{0,95}$/;

/** What transformers.min.js in vendor/ can run as text, by config.model_type. tests/hub_test.mjs compares this with the file itself. */
export const KINDS = new Set(['gpt2', 'gpt_oss', 'gptj', 'gpt_neo', 'gpt_neox', 'llama', 'nanochat', 'apertus', 'arcee', 'lfm2', 'lfm2_moe', 'lfm3', 'smollm3', 'exaone', 'olmo', 'olmo2', 'olmo3', 'olmo_hybrid', 'mobilellm', 'granite', 'granitemoehybrid', 'cohere', 'cohere2', 'gemma', 'gemma2', 'vaultgemma', 'gemma3_text', 'gemma3', 'helium', 'glm', 'openelm', 'qwen2', 'qwen2_moe', 'qwen3', 'qwen3_moe', 'qwen3_next', 'phi', 'phi3', 'mistral', 'ministral', 'ministral3', 'ernie4_5', 'starcoder2', 'falcon', 'falcon_h1', 'nemotron_h', 'stablelm', 'hunyuan_v1_dense', 'youtu']);

// The forms of a model that work here, the best first. fp: bytes for each number of its largest table, the words.
const FORMS = {
  gpu: [{ dtype: 'q4f16', end: '_q4f16', fp: 2 }, { dtype: 'q4', end: '_q4', fp: 4 }],
  cpu: [{ dtype: 'q8', end: '_quantized', fp: 1 }],
};
const MOST = { gpu: 2600, cpu: 900 };   // MB of files. More does not fit the memory that a page can have
const ONE = 2000;                       // MB of one file

export class HubError extends Error { constructor(kind) { super(kind); this.name = 'HubError'; this.kind = kind; } }

/** "https://huggingface.co/Qwen/Qwen3-4B", "Qwen/Qwen3-4B" or some words: {repo} or {words}. */
export function read(text) {
  const t = String(text).trim().replace(/^(https?:\/\/)?(www\.)?(huggingface\.co|hf\.co)\//i, '').replace(/^models\//, '');
  const repo = t.split(/[?#]/)[0].split('/').slice(0, 2).join('/');
  return REPO.test(repo) && !/\s/.test(t) ? { repo } : { words: t.slice(0, 100) };
}

async function ask(path, signal) {
  let res;
  try { res = await fetch(`${HUB}/${path}`, { signal, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'follow' }); } catch (e) {
    if (signal?.aborted) throw e;
    throw new HubError('offline');
  }
  if (res.status === 429) throw new HubError('limit');
  if ([401, 403, 404].includes(res.status)) throw new HubError('none');
  if (!res.ok) throw new HubError('server');
  try { return await res.json(); } catch { throw new HubError('server'); }
}

const WANT = ['downloads', 'gated', 'tags', 'inferenceProviderMapping', 'safetensors', 'sha'].map((k) => `expand[]=${k}`).join('&');
const tagged = (tags, start) => tags.find((t) => t.startsWith(start))?.slice(start.length) ?? '';

/** One entry of a list, checked: everything in it was written by other people. */
export function entry(m) {
  if (!m || !REPO.test(m.id)) return null;
  const tags = Array.isArray(m.tags) ? m.tags.filter((t) => typeof t === 'string') : [];
  const map = m.inferenceProviderMapping ?? [];
  const at = (Array.isArray(map) ? map : Object.entries(map).map(([provider, v]) => ({ provider, ...v }))).filter((p) => p?.status === 'live' && p.task === 'conversational');
  const total = Number(m.safetensors?.total);
  return {
    id: m.id, by: m.id.split('/')[0], name: m.id.split('/')[1],
    downloads: Number(m.downloads) || 0, asks: !!m.gated, license: tagged(tags, 'license:').slice(0, 40),
    here: tags.includes('transformers.js') || tags.includes('onnx'), gguf: tags.includes('gguf'), online: at.length,
    size: total > 0 ? total : 0, tags,
  };
}

/** where: '' all, 'browser' only what may run in a page. No words: what people take most at the moment. */
export async function search(words, { where = '', signal } = {}) {
  const q = new URLSearchParams({ limit: '30', sort: words ? 'downloads' : 'trendingScore', filter: where === 'browser' ? 'transformers.js,text-generation' : 'conversational' });
  if (words) q.set('search', words);
  const list = await ask(`api/models?${q}&${WANT}`, signal);
  return (Array.isArray(list) ? list : []).map(entry).filter(Boolean);
}
export const one = async (repo, signal) => entry(await ask(`api/models/${repo}?${WANT}`, signal)) ?? (() => { throw new HubError('none'); })();

/** The same model in the two other forms that Kabto knows what to do with, made by its owner or by someone else. */
export async function versions(m, signal) {
  const of = async (filter) => {
    const q = new URLSearchParams({ limit: '20', sort: 'downloads', search: m.name, filter });
    const list = (await ask(`api/models?${q}&${WANT}`, signal)).map(entry).filter(Boolean);
    return list.find((v) => !v.asks && v.tags.some((t) => t === `base_model:${m.id}` || t === `base_model:quantized:${m.id}`)) ?? null;
  };
  const [here, gguf] = await Promise.all([m.here ? m : of('transformers.js'), m.gguf ? m : of('gguf')]);
  return { here, gguf };
}

/**
 * From the files of a repository to an entry for browser.js. files: [{path, size}], config: its config.json.
 * Returns {model}, or {no}: 'kind' 'talk' 'files' 'big', and the size in MB for 'big'.
 */
export function plan(repo, sha, files, config, { gpu, template = false }) {
  const kind = config?.model_type;
  if (!KINDS.has(kind)) return { no: 'kind' };
  const size = new Map(files.map((f) => [f.path, f.size]));
  if (!template && !size.has('chat_template.jinja')) return { no: 'talk' };
  if (!size.has('config.json') || !size.has('tokenizer.json') || !size.has('tokenizer_config.json')) return { no: 'files' };
  const base = ['config.json', 'generation_config.json', 'tokenizer_config.json', 'tokenizer.json', 'chat_template.jinja'].filter((p) => size.has(p));
  let least = 0;
  for (const place of gpu ? ['gpu', 'cpu'] : ['cpu']) for (const { dtype, end, fp } of FORMS[place]) {
    const main = `onnx/model${end}.onnx`;
    if (!size.has(main)) continue;
    const data = [];
    while (size.has(`${main}_data${data.length ? `_${data.length}` : ''}`)) data.push(`${main}_data${data.length ? `_${data.length}` : ''}`);
    const all = [...base, main, ...data], sizeMB = Math.ceil(all.reduce((n, p) => n + size.get(p), 0) / MB);
    if (sizeMB > MOST[place] || all.some((p) => size.get(p) > ONE * MB)) { least = Math.min(least || Infinity, sizeMB); continue; }
    const table = Math.ceil((Number(config.vocab_size) * Number(config.hidden_size) * fp) / MB) || 300, room = Number(config.max_position_embeddings) || 4096;
    return { model: {
      id: repo.toLowerCase().replace('/', '--'), name: repo.split('/')[1].replace(/[-_](ONNX|onnx)(-\w+)*$/, ''), repo, revision: sha, dtype, files: all, data: data.length,
      sizeMB, gpu: place === 'gpu', minBufferMB: table, minMemoryGB: sizeMB > 1200 ? 8 : 4,
      maxPrompt: Math.min(room - 512, place === 'gpu' ? 6000 : 3000), budgetChars: Math.min((room - 512) * 2, place === 'gpu' ? 10_000 : 4000), maxNew: Math.min(room >> 1, place === 'gpu' ? 1536 : 768), added: true,
    } };
  }
  return least ? { no: 'big', sizeMB: least } : { no: 'files' };
}

/** Asks for the files of a repository, then plan(). */
export async function look(repo, { gpu, signal }) {
  const about = await ask(`api/models/${repo}?expand[]=sha&expand[]=gated&expand[]=config`, signal);
  if (about.gated) return { no: 'asks' };
  if (!/^[0-9a-f]{40}$/.test(about.sha)) throw new HubError('server');
  const [files, config] = await Promise.all([ask(`api/models/${repo}/tree/${about.sha}?recursive=true`, signal), ask(`${repo}/resolve/${about.sha}/config.json`, signal)]);
  return plan(repo, about.sha, (Array.isArray(files) ? files : []).filter((f) => f.type === 'file').map((f) => ({ path: f.path, size: f.lfs?.size ?? f.size })), config,
    { gpu, template: !!(about.config?.tokenizer_config?.chat_template || about.config?.chat_template_jinja) });
}
