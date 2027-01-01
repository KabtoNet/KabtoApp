// marks.js: the small sign in front of a model, so that a list can be read at a glance. The signs of the makers lie in
// icons/makers.svg, which is fetched when the first one is shown. They belong to their owners and only say who made a model.
const NS = 'http://www.w3.org/2000/svg';
// Ours, drawn as lines like the other icons of the app.
const LINES = {
  auto: 'M10 2.800l1.900 5.300 5.300 1.900-5.300 1.900L10 17.200l-1.900-5.300L2.800 10l5.300-1.900z', computer: 'M3 4h14v9H3zM7 16.500h6M10 13v3.500',
  tune: 'M3 6h7M14 6h3M10 4h4v4h-4zM3 14h3M10 14h7M6 12h4v4H6z', all: 'M3 3h5v5H3zM12 3h5v5h-5zM3 12h5v5H3zM12 12h5v5h-5z',
  model: 'M5 5h10v10H5zM8 2v3M12 2v3M8 15v3M12 15v3M2 8h3M2 12h3M15 8h3M15 12h3', online: 'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM3 10h14M10 3c2.500 2 3.500 4.300 3.500 7s-1 5-3.500 7c-2.500-2-3.500-4.300-3.500-7s1-5 3.500-7z', error: 'M10 3l7.500 13.500h-15zM10 8v4M10 14.200v.1',
};
// In this order: "deepseek-r1-distill-qwen" is of DeepSeek, and "gpt-oss" is no GPT of the paid kind but has the same maker.
const KNOWN = [[/^ollama$/, 'ollama'], /* the program, before the models of Meta */ [/deepseek/, 'deepseek'], [/smol/, 'smollm'], [/qwen|qwq/, 'qwen'], [/gpt|openai|(^|\/)o\d/, 'gpt-oss'], [/claude/, 'claude'], [/gemma/, 'gemma'], [/gemini/, 'gemini'], [/grok/, 'grok'], [/glm|z-ai|zai/, 'glm'], [/kimi|moonshot/, 'kimi'],
  [/minimax/, 'minimax'], [/hunyuan|tencent/, 'hunyuan'], [/ernie|baidu/, 'ernie'], [/step/, 'step'], [/mistral|mixtral|codestral|devstral/, 'mistral'], [/nemotron|nvidia/, 'nemotron'], [/llama/, 'llama'], [/granite|ibm/, 'granite'], [/olmo|allenai/, 'olmo'],
  [/^river/, 'model'], [/bonsai|prism-ml/, 'model'], [/(^|\/)lfm|liquid/, 'model'], // makers whose sign is not in the file: the plain one, and none is made up
  [/^(openrouter|free)$/, 'openrouter']];

/** Who made it, by any name of a model, of a row or of a maker. 'model' when Kabto does not know. */
export const markOf = (name) => { const s = String(name).toLowerCase(); return Object.hasOwn(LINES, s) ? s : KNOWN.find(([test]) => test.test(s))?.[1] ?? 'model'; };

/** The sign itself. It says nothing that the name beside it does not say, so a screen reader skips it. */
export function mark(name) {
  const id = markOf(name), own = LINES[id], n = document.createElementNS(NS, 'svg'), part = document.createElementNS(NS, own ? 'path' : 'use');
  n.setAttribute('class', own ? 'icon mark' : `mark is-maker${id === 'granite' ? ' is-wide' : ''}`);
  n.setAttribute('viewBox', own ? '0 0 20 20' : '0 0 24 24');
  n.setAttribute('aria-hidden', 'true');
  if (own) part.setAttribute('d', own); else part.setAttribute('href', new URL(`../icons/makers.svg#${id}`, import.meta.url).href);
  n.append(part);
  return n;
}
