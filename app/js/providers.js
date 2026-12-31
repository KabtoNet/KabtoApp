// providers.js: the services and programs that can give Kabto a model, in one table. Nothing here talks to anyone.
//
// id     the name in the settings. Never change one: people have it saved.
// base   the address in the OpenAI format, without /chat/completions
// here   it runs on this computer, and its address can be changed
// top    it has a place of its own in Models. The others are under "More".
// key    the page where its keys are made
// needs  it answers nobody without a key
// list   where its models are listed, when that is not base + /models. Must be on the same host as base.
// web    does it answer a web page? 'yes'. 'setup': after a change in its settings. 'bridge': through kabto bridge.
//        '' : not confirmed. Such a service is NOT offered in Models. A person can still type its address in "Other
//        service", and the app then knows its name, its key page and its privacy page, and says what is not known.
// docs   the page that says how to use it, privacy: what it does with messages
//
// The addresses and pages of the online services were read in their own documentation on 30 December 2026. None of them
// says there whether it takes calls from web pages, and two other sites contradict each other. On 31 December 2026 the README
// of the JavaScript package on npm of three of them named web browsers: groq-sdk 1.6.0 ("disabled by default", to protect the
// key), @cerebras/cerebras_cloud_sdk 1.92.0 and together-ai 1.4.0. That is a sign and not a proof, so they are not offered yet. Nobody here has a key,
// so no online service was tried. When one is confirmed, with a real answer in a browser, set web to 'yes': it then
// has its row in Models.
export const TABLE = [
  { id: 'browser', name: 'In this browser', base: '', top: true, web: 'yes' },
  { id: 'openrouter', name: 'OpenRouter', base: 'https://openrouter.ai/api/v1', top: true, needs: true, key: 'https://openrouter.ai/settings/keys', web: 'yes' },
  { id: 'huggingface', name: 'Hugging Face', base: 'https://router.huggingface.co/v1', top: true, needs: true, web: 'yes' },
  { id: 'jan', name: 'Jan', base: 'http://localhost:1337/v1', here: true, top: true, web: 'setup' },
  { id: 'ollama', name: 'Ollama', base: 'http://localhost:11434/v1', here: true, top: true, web: 'setup' },
  { id: 'lmstudio', name: 'LM Studio', base: 'http://localhost:1234/v1', here: true, top: true, web: 'setup' },
  { id: 'custom', name: 'Other service', base: '', top: true, web: 'yes' },

  // Tried for real on Linux, through the bridge: docs/site/works-with.md. The bridge makes a new address at every start.
  { id: '9router', name: '9router', base: '', here: true, web: 'bridge', port: 20128, docs: 'https://github.com/decolua/9router' },

  { id: 'deepseek', name: 'DeepSeek', base: 'https://api.deepseek.com', needs: true, web: '', key: 'https://platform.deepseek.com/api_keys', docs: 'https://api-docs.deepseek.com/', privacy: 'https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html' },
  { id: 'mistral', name: 'Mistral', base: 'https://api.mistral.ai/v1', needs: true, web: '', key: 'https://console.mistral.ai/api-keys', docs: 'https://docs.mistral.ai/api', privacy: 'https://legal.mistral.ai/terms/privacy-policy/' },
  { id: 'moonshot', name: 'Moonshot (Kimi)', base: 'https://api.moonshot.ai/v1', needs: true, web: '', key: 'https://platform.kimi.ai/console/api-keys', docs: 'https://platform.kimi.ai/docs/api/overview', privacy: 'https://platform.kimi.ai/docs/agreement/userprivacy' },
  { id: 'zai', name: 'Z.ai', base: 'https://api.z.ai/api/paas/v4', needs: true, web: '', key: 'https://z.ai/manage-apikey/apikey-list', docs: 'https://docs.z.ai/api-reference/introduction', privacy: 'https://docs.z.ai/legal-agreement/privacy-policy' },
  { id: 'groq', name: 'Groq', base: 'https://api.groq.com/openai/v1', needs: true, web: '', key: 'https://console.groq.com/keys', docs: 'https://console.groq.com/docs/openai', privacy: 'https://console.groq.com/docs/your-data' },
  { id: 'cerebras', name: 'Cerebras', base: 'https://api.cerebras.ai/v1', needs: true, web: '', key: 'https://cloud.cerebras.ai', docs: 'https://inference-docs.cerebras.ai/resources/openai', privacy: 'https://www.cerebras.ai/privacy-policy' },
  { id: 'together', name: 'Together AI', base: 'https://api.together.ai/v1', needs: true, web: '', key: 'https://api.together.ai/settings/projects/~current/api-keys', docs: 'https://docs.together.ai/docs/inference/openai-compatibility', privacy: 'https://www.together.ai/privacy' },
  { id: 'fireworks', name: 'Fireworks AI', base: 'https://api.fireworks.ai/inference/v1', needs: true, web: '', key: 'https://app.fireworks.ai/settings/users/api-keys', docs: 'https://docs.fireworks.ai/tools-sdks/openai-compatibility', privacy: 'https://fireworks.ai/privacy-policy' },
  { id: 'siliconflow', name: 'SiliconFlow', base: 'https://api.siliconflow.com/v1', needs: true, web: '', key: 'https://cloud.siliconflow.com/account/ak', docs: 'https://docs.siliconflow.com/en/userguide/capabilities/text-generation', privacy: 'https://docs.siliconflow.com/en/legals/privacy-policy' },
  { id: 'novita', name: 'Novita AI', base: 'https://api.novita.ai/openai/v1', needs: true, web: '', key: 'https://novita.ai/settings/key-management', docs: 'https://docs.novita.ai/guides/quickstart', privacy: 'https://novita.ai/legal/privacy-policy' },
  { id: 'nebius', name: 'Nebius Token Factory', base: 'https://api.tokenfactory.nebius.com/v1', needs: true, web: '', key: 'https://tokenfactory.nebius.com/project/api-keys', docs: 'https://docs.tokenfactory.nebius.com/api-reference/introduction' }, // its privacy page was not read
  { id: 'deepinfra', name: 'DeepInfra', base: 'https://api.deepinfra.com/v1/openai', list: 'https://api.deepinfra.com/v1/models', needs: true, web: '', key: 'https://deepinfra.com/dash/keys', docs: 'https://docs.deepinfra.com/quickstart', privacy: 'https://docs.deepinfra.com/account/data-privacy' },
];

const byId = new Map(TABLE.map((p) => [p.id, p]));
export const provider = (id) => byId.get(id);
/** The address belongs to the name, so nobody can change it. */
export const isFixed = (id) => id !== 'custom' && !byId.get(id)?.here;
/** What stands under "More services" and "More programs". */
export const more = (here) => TABLE.filter((p) => !p.top && p.web && !!p.here === here);

export const hostOf = (url) => { try { return new URL(url).host; } catch { return ''; } };
export const isLocal = (url) => { try { return ['localhost', '127.0.0.1'].includes(new URL(url).hostname); } catch { return false; } };
/** The address that kabto bridge prints holds its token, which is new at every start. */
export const isBridge = (url) => isLocal(url) && /\/[0-9a-f]{32,}(\/|$)/i.test(url);
/** The online service that a typed address belongs to, by its exact host. */
export const known = (url) => { const h = hostOf(url); return h ? TABLE.find((p) => !p.here && hostOf(p.base) === h) : undefined; };
/** The name a person knows a connection by. */
export const nameOf = ({ provider: id, baseUrl }) => (id === 'custom' ? known(baseUrl)?.name || hostOf(baseUrl) || byId.get(id).name : byId.get(id)?.name ?? id);
