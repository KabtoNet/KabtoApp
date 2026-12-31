// memory.js: short notes that the person asked Kabto to keep, such as "I am vegetarian". They stay in this browser.
// The notes that fit go to the model with each question of an ordinary chat and each turn of the Agent: those that share words with the question first,
// then the newest. A temporary chat neither reads nor writes them. Nothing is kept that looks like a key or a secret phrase.
import { words } from './learned.js';

const KEY = 'kabto.memory';
const ON_KEY = 'kabto.memoryOn';
export const MOST = 200;
export const MAX_NOTE = 300;
const ROOM = 1200; // characters of notes that go with one question, at most

let inTab = null; // used only while localStorage refuses to write

const clean = (t) => String(t ?? '').replace(/\s+/g, ' ').trim();
const valid = (n) => n && typeof n.id === 'string' && typeof n.text === 'string' && n.text.trim() && Number.isFinite(n.ts);

/** Newest first. */
export function notes() {
  if (inTab) return inTab.slice();
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(list) ? list.filter(valid).slice(0, MOST) : [];
  } catch { return []; }
}
function save(list) {
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list)); else localStorage.removeItem(KEY);
    inTab = null;
    return true;
  } catch { inTab = list; return false; }
}

/** Off only when the person turned it off. */
export function isOn() { try { return localStorage.getItem(ON_KEY) !== 'off'; } catch { return true; } }
export function setOn(on) { try { if (on) localStorage.removeItem(ON_KEY); else localStorage.setItem(ON_KEY, 'off'); return true; } catch { return false; } }

// A private key, an API key, a password or a list of twelve or more short lowercase words (a recovery phrase).
const SECRET = [
  /\b(?:0x)?[0-9a-f]{64}\b/i,
  /(?<![0-9A-Za-z])[1-9A-HJ-NP-Za-km-z]{86,88}(?![0-9A-Za-z])/, /\[\s*(?:\d{1,3}\s*,\s*){63}\d{1,3}\s*\]/, // a key of Solana, as letters and as numbers
  /\bA(?:KIA|SIA)[0-9A-Z]{16}\b/,
  /\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}|\bhf_[A-Za-z0-9]{16,}|\bgh[pousr]_[A-Za-z0-9]{20,}|\bAIza[0-9A-Za-z_-]{30,}|\bxox[abprs]-[A-Za-z0-9-]{10,}/,
  /\b(?:github_pat|glpat|gsk|npm|nvapi|xai|pplx|r8|[sr]k_(?:live|test)|whsec)[_-][A-Za-z0-9_-]{16,}|\beyJ[\w-]{8,}\.eyJ[\w-]{8,}\.[\w-]{8,}|\b\d{8,10}:[A-Za-z0-9_-]{35}(?![\w-])/, // more services, a signed login, a bot of Telegram
  /\b[xyz]prv[1-9A-HJ-NP-Za-km-z]{100,}|(?<![0-9A-Za-z])(?:5[1-9A-HJ-NP-Za-km-z]{50}|[KL][1-9A-HJ-NP-Za-km-z]{51})(?![0-9A-Za-z])/, // keys of Bitcoin
  /\b(?:password|passwd|passcode|mot de passe|contraseña|senha|passwort|seed phrase|recovery phrase|secret phrase|private key|clé privée)\b/i,
  /парол[ьяюе]|сид[- ]фраз|приватн\S* ключ|パスワード|秘密鍵|密码|密碼|私钥|助记词/i, // \b knows only Latin letters
];
const PLAIN = new Set(['the', 'and', 'for', 'from', 'with', 'your', 'their', 'are', 'was', 'not', 'but', 'our', 'its', 'has', 'who', 'une', 'des', 'les', 'pour', 'qui', 'que', 'con', 'para', 'los', 'las']);
// The number of a payment card: its last figure fits the others.
const isCard = (t) => (t.match(/(?<![\d+])\d(?:[ -]?\d){14,15}(?!\d)/g) ?? []).some((n) => [...n.replace(/\D/g, '')].reverse().reduce((sum, d, i) => sum + (i % 2 ? (d * 2 > 9 ? d * 2 - 9 : d * 2) : +d), 0) % 10 === 0);
export function looksSecret(text) {
  const t = String(text ?? '').normalize('NFKC');
  if (SECRET.some((r) => r.test(t)) || isCard(t)) return true;
  // Twelve words of a phrase or more, also numbered or with capitals. With a common word among them it is a sentence. launch.js asks the same.
  let run = 0;
  for (const w of t.toLowerCase().replace(/\d+\s*[.):]?/g, ' ').split(/[\s,;:_|/-]+/)) { if (!w) continue; run = /^[a-z]{3,8}$/.test(w) && !PLAIN.has(w) ? run + 1 : 0; if (run >= 12) return true; }
  return false;
}

/**
 * {ok, why?, note?, kept}. why: 'empty' | 'long' | 'secret' | 'full'. kept: false when this browser does not save, so the note
 * is gone when the tab closes. The same note again moves to the top and is not kept twice.
 */
export function remember(text) {
  const t = clean(text);
  if (!t) return { ok: false, why: 'empty' };
  if (t.length > MAX_NOTE) return { ok: false, why: 'long' };
  if (looksSecret(t)) return { ok: false, why: 'secret' };
  const had = notes(), same = had.find((n) => n.text.toLowerCase() === t.toLowerCase());
  if (!same && had.length >= MOST) return { ok: false, why: 'full' };
  const note = { id: same?.id ?? Math.random().toString(36).slice(2, 10), text: t, ts: Date.now() };
  const kept = save([note, ...had.filter((n) => n !== same)]);
  return { ok: true, note, kept };
}
export const forget = (id) => save(notes().filter((n) => n.id !== id));
export const forgetAll = () => save([]);
/** Changes the words of one note, keeps its place. False when there is no such note or the words cannot be kept. */
export function change(id, text) {
  const t = clean(text), list = notes(), i = list.findIndex((n) => n.id === id);
  if (i < 0 || !t || t.length > MAX_NOTE || looksSecret(t)) return false;
  list[i] = { ...list[i], text: t };
  save(list);
  return true;
}

// "/remember …", "remember that …", "remember: …", and the same in the languages of the interface.
const ASKS = [
  /^\/remember\b[ \t:]*([\s\S]*)$/i,
  /^(?:please[ ,]+)?remember(?:[ \t]+that|[ \t]*:)[ \t]+([\s\S]+)$/i,
  /^(?:souviens[- ]toi|rappelle[- ]toi|retiens(?:[ \t]+bien)?|n'oublie pas)(?:[ \t]+que|[ \t]+qu'|[ \t]*:)[ \t]*([\s\S]+)$/i,
  /^(?:recuerda|acuérdate de|no olvides)(?:[ \t]+que|[ \t]*:)[ \t]+([\s\S]+)$/i,
  /^(?:lembra|lembre-se de|lembra-te de|não esqueças|não esqueça)(?:[ \t]+que|[ \t]*:)[ \t]+([\s\S]+)$/i,
  /^(?:merk dir|merke dir|vergiss nicht)(?:[ \t]*,[ \t]*dass|[ \t]+dass|[ \t]*:)[ \t]+([\s\S]+)$/i,
  /^(?:запомни|запомните|не забудь)(?:[ \t]*,[ \t]*что|[ \t]+что|[ \t]*:)[ \t]+([\s\S]+)$/i,
  /^覚えておいて(?:ください)?[:：、][ \t\u3000]*([\s\S]+)$/, // with a colon: "覚えておいて" alone also starts questions
  /^(?:请)?记住[:：，,][ \t\u3000]*([\s\S]+)$/,
];
/** The note a message asks to keep, '' for a bare "/remember", null when it asks nothing of the kind. */
export function asked(text) {
  const t = String(text ?? '').trim();
  for (const r of ASKS) { const m = r.exec(t); if (m) return clean(m[1]).replace(/^["“«]|["”»]$/g, '').trim(); }
  return null;
}

/** What the model reads before the question, at most `room` characters. '' when there is nothing or it is off. */
export const asText = (question = '', room = ROOM, list = notes()) => chosen(question, room, list).text;

/** The same, with how many notes are in it: {text, n}. */
export function chosen(question = '', room = ROOM, list = notes()) {
  room = Math.min(ROOM, Math.max(0, Math.floor(room) || 0));
  const head = 'The user asked you to keep these notes about them. Use them where they fit. Mention them only when the user asks what you know about them.';
  if (!list.length || !isOn() || room <= head.length) return { text: '', n: 0 };
  // A note that shares a word with the question comes first; a word that few notes have counts more.
  const q = words(String(question).slice(0, 2000)), each = list.map((n) => words(n.text)), seen = new Map();
  for (const w of each) for (const x of w) seen.set(x, (seen.get(x) ?? 0) + 1);
  const score = (w) => [...w].reduce((sum, x) => sum + (q.has(x) ? 1 / seen.get(x) : 0), 0);
  const order = list.map((n, i) => ({ n, i, s: score(each[i]) })).sort((a, b) => b.s - a.s || a.i - b.i).map((o) => o.n);
  const lines = [];
  let used = head.length;
  for (const n of order) { const line = `- ${n.text}`; if (used + line.length + 1 > room) break; lines.push(line); used += line.length + 1; }
  return lines.length ? { text: `${head}\n${lines.join('\n')}`, n: lines.length } : { text: '', n: 0 };
}

/** The notes as a text file that the person can read: one line each, newest first. */
export const asFile = (list = notes()) => `# What Kabto keeps about me\n\n${list.map((n) => `- ${n.text}`).join('\n')}\n`;

/** From an export: the notes that are not there yet. How many were added. */
export function bring(list) {
  if (!Array.isArray(list)) return 0;
  let n = 0;
  for (const x of list.slice(0, MOST).reverse()) { const t = typeof x === 'string' ? x : x?.text; if (typeof t === 'string' && !notes().some((o) => o.text.toLowerCase() === clean(t).toLowerCase()) && remember(t).ok) n++; }
  return n;
}
