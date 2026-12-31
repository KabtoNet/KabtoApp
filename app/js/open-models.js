// open-models.js: who makes open models, which of them fit a computer at home, and which ones only a service can run.
// Read on 29 December 2026 (River on 31 December): names and sizes at ollama.com/library, licenses at each maker's page or in two comparisons (docs/site/models.md).
// run: [name in Ollama, about how many GB of free memory, license]. Memory is worked out: 4 bits for each weight, plus room for a chat.
// from: where the maker is: 'cn' China, 'us' the United States, 'eu' Europe.
// ids: how the maker's models begin in the lists of OpenRouter, Hugging Face and routers. Some of them are closed.
export const MAKERS = [
  { id: 'qwen', from: 'cn', name: 'Qwen', by: 'Alibaba', ids: ['qwen', 'alibaba'], run: [['qwen3.5:4b', 5, 'Apache-2.0'], ['qwen3.5:9b', 8, 'Apache-2.0'], ['qwen3.8:27b', 20, 'Apache-2.0'], ['qwen4', 24, 'Apache-2.0']], online: 'Qwen4 35B, Qwen3.8', sees: true },
  { id: 'deepseek', from: 'cn', name: 'DeepSeek', by: 'DeepSeek', ids: ['deepseek', 'deepseek-ai'], run: [['deepseek-r1:8b', 7, 'MIT'], ['deepseek-r1:14b', 11, 'MIT']], online: 'V4.1 Flash and V4 Pro, MIT' },
  { id: 'glm', from: 'cn', name: 'GLM', by: 'Z.ai', ids: ['z-ai', 'zai-org', 'thudm'], run: [['glm-4.7-flash', 21, 'MIT']], online: 'GLM-5.3 Flash, MIT. GLM-5.3, own license' },
  { id: 'kimi', from: 'cn', name: 'Kimi', by: 'Moonshot AI', ids: ['moonshotai'], run: [], online: 'Kimi K3.1 Pro, own license. K2.7 Code, modified MIT' },
  { id: 'minimax', from: 'cn', name: 'MiniMax', by: 'MiniMax', ids: ['minimax', 'minimaxai'], run: [], online: 'M3.1 Flash, own license' },
  { id: 'mimo', from: 'cn', name: 'MiMo', by: 'Xiaomi', ids: ['xiaomi', 'xiaomimimo'], run: [['mimo-v2.6:9b', 8, '']], online: 'MiMo V2.6 Pro, MIT', sees: true },
  { id: 'hunyuan', from: 'cn', name: 'Hy', by: 'Tencent', ids: ['tencent'], run: [], online: 'Hy4, own license' },
  { id: 'ernie', from: 'cn', name: 'ERNIE', by: 'Baidu', ids: ['baidu'], run: [], online: 'ERNIE 5.5 Flash Preview, Apache-2.0' },
  { id: 'step', from: 'cn', name: 'Step', by: 'StepFun', ids: ['stepfun', 'stepfun-ai'], run: [], online: 'Step 5 Preview, own license' },
  { id: 'gemma', from: 'us', name: 'Gemma', by: 'Google', ids: ['google'], run: [['gemma4:e4b', 5, 'Apache-2.0'], ['gemma4:12b', 10, 'Apache-2.0'], ['gemma4:26b', 19, 'Apache-2.0']], online: 'Gemma 4 31B', sees: true },
  { id: 'gpt-oss', from: 'us', name: 'gpt-oss', by: 'OpenAI', ids: ['openai'], run: [['gpt-oss:20b', 16, 'Apache-2.0']], online: 'gpt-oss 120B, Apache-2.0' },
  { id: 'mistral', from: 'eu', name: 'Mistral', by: 'Mistral AI, France', ids: ['mistralai'], run: [['ministral-3:3b', 4, 'Apache-2.0'], ['ministral-3:8b', 7, 'Apache-2.0'], ['ministral-3:14b', 11, 'Apache-2.0']], online: 'Many sizes, not all open', sees: true },
  { id: 'llama', from: 'us', name: 'Llama', by: 'Meta', ids: ['meta-llama', 'meta'], run: [['llama3.2:3b', 4, 'Llama license'], ['llama3.1:8b', 7, 'Llama license']], online: 'Llama 3.3 70B, Llama 4' },
  { id: 'nemotron', from: 'us', name: 'Nemotron', by: 'NVIDIA', ids: ['nvidia'], run: [['nemotron-3-nano:4b', 5, 'NVIDIA license'], ['nemotron-3-nano:30b', 21, 'NVIDIA license']], online: 'Nemotron 3 Super' },
  { id: 'granite', from: 'us', name: 'Granite', by: 'IBM', ids: ['ibm-granite'], run: [['granite4.1:3b', 4, 'Apache-2.0'], ['granite4.1:8b', 7, 'Apache-2.0']], online: '' },
  { id: 'river', from: 'us', name: 'River', by: 'River AI. Its first model is a base model, for builders to train further', ids: ['riverai-org'], run: [], online: 'River-1-Base, 2.66T, own license: needs data center hardware' },
  { id: 'olmo', from: 'us', name: 'OLMo', by: 'Ai2. Its training data is open too', ids: ['allenai'], run: [['olmo-3:7b', 6, 'Apache-2.0'], ['olmo-3.1:32b', 22, 'Apache-2.0']], online: '' },
];

// Known models whose files are not public. They run at their maker, and Kabto reaches them through OpenRouter.
export const CLOSED = [
  { id: 'gpt', name: 'GPT', by: 'OpenAI', ids: ['openai'] },
  { id: 'claude', name: 'Claude', by: 'Anthropic', ids: ['anthropic'] },
  { id: 'gemini', name: 'Gemini', by: 'Google', ids: ['google'] },
  { id: 'grok', name: 'Grok', by: 'xAI', ids: ['x-ai'] },
];
// These two have far more closed models than open ones: only this family of theirs is open.
export const ONLY = { google: /(^|[/-])gemma/, openai: /(^|[/-])gpt-oss/ };

/** The maker of a model in the list of a service, by the start of its name: "z-ai/glm-5.3" or "Qwen/Qwen3.5-9B". A router can put its own name first. */
export function makerOf(id) {
  const parts = String(id).toLowerCase().split('/').slice(0, -1);
  return MAKERS.find((m) => parts.some((p) => m.ids.includes(p.replace(/^~/, ''))))?.id || '';
}

/** The row of the Models page that a model belongs to: an open maker or a closed family. '' when Kabto does not know it. */
export function familyOf(id) {
  const parts = String(id).toLowerCase().split('/').slice(0, -1).map((p) => p.replace(/^~/, ''));
  const closed = CLOSED.find((m) => parts.some((p) => m.ids.includes(p) && !ONLY[p]?.test(String(id).toLowerCase())));
  return closed?.id ?? makerOf(id);
}
