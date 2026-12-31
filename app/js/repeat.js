// repeat.js: an answer that anybody can check by asking the same model again. The record says which files of the model answered,
// which engine did the sums, the question, the answer, and one fingerprint over every number the model gave on the way.
// The model always takes its most likely next word, and runs on the processor: there the same files and the same engine give the
// same numbers on every device, bit for bit. On a graphics chip they do not, so models that need one cannot do this.
// It shows that this model gives this answer. It does not show that the answer is right.
export const ANSWER_NAME = 'answer.json', MAKER = 'Kabto answer v1';
export const ASK_MOST = 500, WRITE_MOST = 160, RECORD_MOST = 4000; // letters, words of the model, letters of the whole record
/** SHA-256 of app/vendor/ort-wasm-simd-threaded.wasm: tests/repeat_test.mjs compares it. */
export const ENGINE = '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d';

const HEX = /^[0-9a-f]{64}$/, KEYS = ['kabto_answer', 'model', 'revision', 'dtype', 'engine', 'most', 'ask', 'answer', 'tokens', 'numbers', 'end'];
const text = (v, most) => typeof v === 'string' && v.length > 0 && v.length <= most && !/\p{Cs}/u.test(v);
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
  const good = /^[\w.-]+\/[\w.-]+$/.test(r.model) && r.model.length < 120 && /^[0-9a-f]{40}$/.test(r.revision) && ['q8', 'q4', 'q4f16'].includes(r.dtype) && HEX.test(r.engine) && HEX.test(r.numbers)
    && Number.isInteger(r.most) && r.most > 0 && r.most <= WRITE_MOST && Number.isInteger(r.tokens) && r.tokens > 0 && r.tokens <= r.most && ['stop', 'length'].includes(r.end) && text(r.ask, ASK_MOST) && text(r.answer, RECORD_MOST);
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
