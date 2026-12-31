// repeat.js: an answer that anybody can check by asking the same model again. The record says which files of the model answered,
// which engine did the sums, the question, the answer, and one fingerprint over every number the model gave on the way.
// Nothing in the choice of words is left to chance, and the model runs on the processor. There the same files and the same engine
// gave the same numbers, bit for bit, wherever it was measured: docs/repeat-proof.md says where, and where it can fail.
// It shows that this model gives this answer to this question. It does not show that the answer is right, or how often somebody
// changed the question until the answer was the one they wanted.
export const ANSWER_NAME = 'answer.json', MAKER = 'Kabto answer v1';
export const ASK_MOST = 500, WRITE_MOST = 160, RECORD_MOST = 4000; // letters, words of the model, letters of the whole record
/** SHA-256 of these files of app/vendor one after the other: what cuts the question into pieces and picks each word counts as much as what
 *  does the sums. tests/repeat_test.mjs compares it. */
export const ENGINE_FILES = ['transformers.min.js', 'ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm'], ENGINE = '781c15ad844ee6a7f951194d61a871401999ae2a652487dc5bf5c0e6312d51d8';

const HEX = /^[0-9a-f]{64}$/, KEYS = ['kabto_answer', 'model', 'revision', 'dtype', 'engine', 'most', 'ask', 'answer', 'tokens', 'numbers', 'end'];
const text = (v, most) => typeof v === 'string' && v.length > 0 && v.length <= most && !/\p{Cs}/u.test(v), fits = (rule, v) => typeof v === 'string' && rule.test(v);
// An emoji can be made of several letters, and some of them cannot be seen alone. Every other letter without a shape of its own can hide something.
const UNSEEN = /\p{Extended_Pictographic}\ufe0f?\p{Emoji_Modifier}?(?:\u200d\p{Extended_Pictographic}\ufe0f?\p{Emoji_Modifier}?)*|[0-9#*]\ufe0f\u20e3|[\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}\p{Cn}\p{Co}\p{Zl}\p{Zp}\p{Zs}\u2800]/gu;
/** A question with every letter written out that nobody can see, or '' when it has none. The model reads those letters too. */
export function unseen(ask) {
  const out = ask.replace(UNSEEN, (c) => (c === ' ' || c === '\n' || /^[\p{Extended_Pictographic}0-9#*]/u.test(c) ? c : `\\u{${c.codePointAt(0).toString(16)}}`));
  return out === ask ? '' : out;
}
/** A question as it is asked: no half letters, only one kind of space, nothing at the ends. */
export const tidyAsk = (ask) => ask.replace(/\p{Cs}/gu, '').replace(/\p{Zs}/gu, ' ').replace(/\r\n?/g, '\n').trim();
/** The models that can do it: on the processor, for text. */
export const canRepeat = (m) => !m.gpu && !m.hears && !m.sees;

const lay = (r) => JSON.stringify(Object.fromEntries(KEYS.map((k) => [k, r[k]])));
/** model: an entry of BROWSER_MODELS. run: what repeat() of browser.js gives. */
export function writeAnswer({ model, ask, run }) {
  const out = lay({ kabto_answer: 1, model: model.repo, revision: model.revision, dtype: model.dtype, engine: ENGINE, most: WRITE_MOST, ask, answer: run.answer, tokens: run.tokens, numbers: run.numbers, end: run.end });
  if (!readAnswer(out)) throw new Error('answer');
  return out;
}
/** The record, or null when the text is anything else. One record has one way to be written, so nothing can hide in it. */
export function readAnswer(raw) {
  if (typeof raw !== 'string' || raw.length > RECORD_MOST || !raw.startsWith('{"kabto_answer":1,')) return null;
  let r; try { r = JSON.parse(raw); } catch { return null; }
  // The length is fixed: whoever could choose it would cut "Yes, but it is dangerous" after the first word.
  const good = fits(/^[\w.-]+\/[\w.-]+$/, r.model) && r.model.length < 120 && fits(/^[0-9a-f]{40}$/, r.revision) && ['q8', 'q4', 'q4f16'].includes(r.dtype) && fits(HEX, r.engine) && fits(HEX, r.numbers)
    && r.most === WRITE_MOST && Number.isInteger(r.tokens) && r.tokens > 0 && (r.end === 'length' ? r.tokens === r.most : r.end === 'stop' && r.tokens < r.most) && text(r.ask, ASK_MOST) && r.ask === r.ask.trim() && text(r.answer, RECORD_MOST);
  return good && lay(r) === raw ? r : null;
}
/** The model of this app that the record names, or null. Only the exact files count. */
export const modelOf = (r, models) => models.find((m) => canRepeat(m) && m.repo === r.model && m.revision === r.revision && m.dtype === r.dtype) ?? null;
/** What the second run says about the record: 'same', 'words' (the same words, other numbers) or 'other', and the first letter that differs. */
export function compareRun(r, run) {
  if (run.answer === r.answer && run.tokens === r.tokens && run.end === r.end) return { state: run.numbers === r.numbers ? 'same' : 'words', at: -1 };
  const a = [...r.answer], b = [...run.answer]; let at = 0;
  while (at < a.length && at < b.length && a[at] === b[at]) at++;
  return { state: 'other', at };
}
