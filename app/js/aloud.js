// aloud.js: reads an answer aloud, with the voices that are already on this device.
// A browser can also offer voices that send the text to a company. Those are left out here.
import { languageOf } from './answers.js';

const say = globalThis.speechSynthesis;
const CODES = { English: 'en', French: 'fr', Spanish: 'es', German: 'de', Italian: 'it', Portuguese: 'pt', Dutch: 'nl', Polish: 'pl', Turkish: 'tr', Swedish: 'sv', Indonesian: 'id', Vietnamese: 'vi', Japanese: 'ja', Korean: 'ko', Chinese: 'zh', Arabic: 'ar', Urdu: 'ur', Persian: 'fa', Ukrainian: 'uk', Russian: 'ru', Greek: 'el', Hebrew: 'he', Thai: 'th', Hindi: 'hi', Bengali: 'bn' };
let now = null; // {stop}

/** The voices on this device. Browsers load the list late, once. */
async function voices() {
  let list = say.getVoices();
  if (!list.length) { await new Promise((ok) => { const done = () => { say.removeEventListener?.('voiceschanged', done); ok(); }; say.addEventListener?.('voiceschanged', done); setTimeout(done, 1500); }); list = say.getVoices(); }
  return list.filter((v) => v.localService === true);
}
const base = (l) => String(l ?? '').toLowerCase().split(/[-_]/)[0];

/** What is worth hearing of an answer on the page: no code, no tables of numbers, no source marks. */
export function heard(body) {
  const copy = body.cloneNode(true);
  for (const n of copy.querySelectorAll('pre, table, button, svg, .cite, [aria-hidden=true], details')) n.remove();
  for (const n of copy.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6, blockquote, div, br')) n.append('\n');
  return copy.textContent.replace(/https?:\/\/\S+/g, '').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
}
/** Short parts: some browsers fall silent in the middle of a long one. */
export function parts(text, most = 220) {
  const out = [];
  for (const line of text.split('\n')) for (const s of line.match(/[^.!?。！？…]+[.!?。！？…]*[)"'”’»]*\s*/gu) ?? []) {
    let rest = s;
    while (rest.length > most) { const at = Math.max(rest.lastIndexOf(', ', most), rest.lastIndexOf(' ', most)); const n = at > 40 ? at + 1 : most; out.push(rest.slice(0, n).trim()); rest = rest.slice(n); }
    if (/[\p{L}\p{N}]/u.test(rest)) out.push(rest.trim());
  }
  return out.filter(Boolean);
}
export const quiet = () => now?.stop();

/** Reads, and calls done(problem) at the end: null, or 'voice' when no voice here speaks this language. False when there is nothing to read. */
export async function readAloud(body, done, fallback = 'en') {
  quiet();
  const list = parts(heard(body));
  if (!list.length) return false;
  let over = false;
  const end = (problem = null) => { if (over) return; over = true; if (now === me) now = null; say.cancel(); done(problem); }, me = { stop: () => end() };
  now = me;
  const lang = CODES[languageOf(list.join(' '))] ?? base(fallback), all = await voices();
  if (over) return true;
  const fit = all.filter((v) => base(v.lang) === lang), voice = fit.find((v) => v.default) ?? fit.find((v) => base(navigator.language) === lang && v.lang.replace('_', '-') === navigator.language) ?? fit[0];
  if (!voice) { end('voice'); return true; }
  say.cancel();
  let i = 0;
  const next = () => {
    if (over) return;
    if (i >= list.length) { end(); return; }
    const u = new SpeechSynthesisUtterance(list[i++]); u.voice = voice; u.lang = voice.lang; u.onend = next; u.onerror = (e) => (/cancel|interrupt/.test(e.error) ? end() : end('failed'));
    me.u = u; say.speak(u); // kept: some browsers drop a spoken part that nothing points to
  };
  next();
  return true;
}
globalThis.addEventListener?.('pagehide', quiet);
