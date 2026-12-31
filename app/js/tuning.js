// tuning.js: what a person asks of every answer in a chat: how long, how much of the chat the model reads, how freely it
// words things, and how long it thinks. Automatic leaves the choice to Kabto and the model. Nothing here is sent by itself.
const KEY = 'kabto.tuning';
const local = { get: () => { try { return localStorage.getItem(KEY); } catch { return null; } }, set: (v) => { try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch { /* blocked */ } } };
export const CHOICES = { // tokens: about three quarters of an English word each
  length: ['', '256', '512', '1024', '2048', '4096', '8192', '16384'],
  room: ['', '2048', '4096', '8192', '16384', '32768', '65536', '131072'],
  wording: ['', 'exact', 'even', 'free'],
  think: ['', 'low', 'medium', 'high'],
};
const HEAT = { exact: 0.2, even: 0.7, free: 1 }, LETTERS = 3.5; // letters in a token, on the low side of English

export function tuning() {
  let v = {};
  try { v = JSON.parse(local.get() || '{}') ?? {}; } catch { /* damaged: automatic */ }
  return Object.fromEntries(Object.entries(CHOICES).map(([k, all]) => [k, all.includes(v[k]) ? v[k] : '']));
}
export function setTuning(patch) { const next = { ...tuning(), ...patch }, set = Object.entries(next).filter(([, v]) => v); local.set(set.length ? JSON.stringify(Object.fromEntries(set)) : ''); }
export const isTuned = () => Object.values(tuning()).some(Boolean);

/** What goes with a question, in the words of the OpenAI format. Null when all is automatic. */
export function wish(t = tuning()) {
  const w = { ...(t.length ? { max_tokens: Number(t.length) } : {}), ...(t.wording ? { temperature: HEAT[t.wording] } : {}), ...(t.think ? { reasoning_effort: t.think } : {}) };
  return Object.keys(w).length ? w : null;
}
/** The letters of a chat that the model gets, or null. `most`: what the model in this browser can read, in tokens. */
export function letters(most = Infinity, t = tuning()) { return t.room ? Math.floor(Math.min(Number(t.room), most) * LETTERS) : null; }
