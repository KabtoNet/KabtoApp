// agent-check.js: holds what a model wrote against what it really has: the words of the person, the files, the answers of the
// tools. Plain rules, no second model. It finds a number or an address that stands nowhere, a step that was only announced,
// and a tool that the step names and nobody called. It cannot see whether a sentence is true: a number that is found
// can still stand in the wrong place. Only text in and text out. Tested in tests/agent_test.mjs.

const LINK = /https?:\/\/[^\s<>()[\]"'`|]+/gi, HASH = /0x[\da-f]{8,}/gi;
const NUMBER = /(?<![\p{L}\d_#.,/-]|\p{L}-)[-−+]?(\d+(?:[.,'’\u00a0\u202f]\d+|[ \u00a0\u202f]\d{3}(?!\d))*)(?!\d)/gu;
const ABOUT = /(?:about|around|roughly|nearly|almost|over|under|approximately|approx\.?|circa|ca\.|environ|presque|etwa|rund|ungefähr|unos|unas|cerca de|circa|quasi|[~≈])\s*(?:[$€£]\s*)?$/iu;
const SCALE = [[/^\s?(?:k(?![\p{L}])|thousand|mille|tausend|mil(?![\p{L}])|mila)/iu, 1e3], [/^\s?(?:m(?![\p{L}])|mio|million|millones|milion|milhões)/iu, 1e6], [/^\s?(?:bn|billion|milliard|mrd|miliard)/iu, 1e9]];
const linkKey = (u) => u.replace(/[.,;:!?*_]+$/, '').replace(/^https?:\/\/(www\.)?/i, '').replace(/[/#]+$/, '').toLowerCase();

/** What a written number can mean: "1,250" is 1250 or 1.25. [{value, places}] */
function readings(raw) {
  const s = raw.replace(/['’ \u00a0\u202f]/g, ''), marks = s.match(/[.,]/g) ?? [], out = [], add = (t) => out.push({ value: Number(t), places: (t.split('.')[1] ?? '').length });
  if (!marks.length) add(s);
  else if (new Set(marks).size === 2) { const last = marks.at(-1), at = s.lastIndexOf(last); add(`${s.slice(0, at).replace(/[.,]/g, '')}.${s.slice(at + 1)}`); } else {
    if (/^\d{1,3}([.,]\d{3})+$/.test(s)) add(s.replace(/[.,]/g, ''));
    if (marks.length === 1) add(s.replace(',', '.'));
  }
  return out.filter((r) => Number.isFinite(r.value));
}
const clear = (text) => String(text ?? '').replace(LINK, ' ').replace(HASH, ' ');
/** The numbers in a text: [{raw, readings, about, scale}] */
function numbersIn(text) {
  const s = clear(text), out = [];
  for (const m of s.matchAll(NUMBER)) {
    const after = s.slice(m.index + m[0].length, m.index + m[0].length + 14);
    out.push({ raw: m[1], readings: readings(m[1]), about: ABOUT.test(s.slice(Math.max(0, m.index - 20), m.index)), scale: SCALE.find(([re]) => re.test(after))?.[1] ?? 1 });
  }
  return out;
}

/** What can be looked up in: every number, address and hash of these texts. */
export function sourceOf(texts) {
  const all = texts.filter(Boolean).map(String), values = new Set(), links = new Set(), hashes = new Set();
  for (const t of all) {
    for (const n of numbersIn(t)) for (const r of n.readings) values.add(r.value * n.scale);
    for (const [u] of t.matchAll(LINK)) links.add(linkKey(u));
    for (const [h] of t.matchAll(HASH)) hashes.add(h.toLowerCase());
  }
  const list = [...values], made = new Set();
  if (list.length <= 14) for (const a of list) for (const b of list) { made.add(a + b); made.add(a - b); made.add(a * b); if (b) made.add(a / b); } // one step of arithmetic is no invention. With many numbers nearly everything would fit
  return { values: list, made: [...made], links, hashes };
}

/** {n: how many numbers and links were looked up, unseen: those that stand nowhere}. Small whole numbers, the marks of a list and code are left out. */
export function lookUp(text, source) {
  const s = String(text ?? '').replace(/```[\s\S]*?(?:```|$)/g, ' ').replace(/^\s*(?:[*_#>]*\s*)?\d{1,2}[.)]\s/gm, ' ');
  const unseen = new Set(), seen = new Set();
  const tell = (what, found) => (found ? seen : unseen).add(what);
  for (const [u] of s.matchAll(LINK)) tell(u.replace(/[.,;:!?*_]+$/, ''), source.links.has(linkKey(u)));
  for (const [h] of s.matchAll(HASH)) if (!/https?:\S*$/.test(s.slice(0, s.indexOf(h)))) tell(h, source.hashes.has(h.toLowerCase()));
  for (const { raw, readings: can, about, scale } of numbersIn(s)) {
    if (!can.length || can.every(({ value }) => Number.isInteger(value) && (value <= 12 || value === 100) && scale === 1)) continue;
    tell(raw, can.some(({ value, places }) => {
      const a = value * scale, half = 0.5 * 10 ** -places * scale + 1e-9, near = about ? Math.max(half, a * 0.05) : half;
      return source.values.some((v) => Math.abs(v - a) <= near || Math.abs(v * 100 - a) <= half) // 0.25 is 25 %
        || source.made.some((v) => Math.abs(Math.abs(v) - a) <= (about ? near : places || scale > 1 ? half : 1e-6));
    }));
  }
  for (const x of unseen) seen.delete(x);
  return { n: seen.size + unseen.size, unseen: [...unseen] };
}

const PROMISE = /^(?:(?:ok(?:ay)?|sure|certainly|of course|first|now|great|d'accord|bien sûr|gut|natürlich|claro)\b[\s,.!:]*)*(?:i(?:'|’)ll|i will|i(?:'|’)m going to|i am going to|i need to|i should|let me|let(?:'|’)s|we need to|to do this,? i|je vais|je dois|ich werde|ich muss|lass mich|voy a|vamos a|debo|vou|preciso|devo|ora (?:cerco|calcolo)|sto per)(?![\p{L}])/iu;
/** The answer only says what the model is about to do. */
export const onlyPromised = (text) => { const s = String(text ?? '').replace(/^[\s*_#>]+/, ''); return s.length < 400 && PROMISE.test(s) && !/\n.*\d/.test(s); };

/** The tools that the words of a step name, as the plan was asked to. "weather" alone is a word, "with weather" or open_page is a tool. */
export const namedIn = (step, names) => names.filter((n) => new RegExp(n.includes('_') ? `(?<![\\w])${n}(?![\\w])` : `(?:with|use|using|via|call|tool|avec|mit|con|com|utilise[rz]?)\\s+(?:the\\s+)?(?:tool\\s+)?["'(]?${n.replace(/[^\w-]/g, '')}(?![\\w])`, 'i').test(step));
/** Names in a plan that look like a tool and are none. */
export const inventedIn = (steps, names) => [...new Set(steps.flatMap((t) => clear(t).match(/(?<![\w./@-])[a-z]+(?:_[a-z]+)+(?![\w./-])/g) ?? []))].filter((w) => !names.some((n) => n.includes(w)));
