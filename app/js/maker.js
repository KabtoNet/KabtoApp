// maker.js: the keys of the person who seals. The daily key stays in this browser, locked with a key that the browser does
// not hand out. The second key is only in the backup file, behind a password: who steals the browser cannot end the maker,
// and who loses the browser can.
import { b64, codeOf, makerOf, unb64 } from './seal.js';
import { crew } from './seal-work.js';

const DB = 'kabto-maker', ROUNDS = 600_000;
export const LEAST = 10; // letters in a password

export const { work } = crew();

/* ---------- what this browser keeps ---------- */
function open() {
  return new Promise((yes, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('me'); };
    r.onsuccess = () => yes(r.result);
    r.onerror = () => no(new Error('storage'));
    r.onblocked = () => no(new Error('storage'));
  });
}
async function store(mode, act) {
  const db = await open();
  try { return await new Promise((yes, no) => { const t = db.transaction('me', mode), r = act(t.objectStore('me')); t.oncomplete = () => yes(r?.result); t.onerror = t.onabort = () => no(new Error('storage')); }); } finally { db.close(); }
}
/** {id, key, backup, code, at} or null. The secret is not in it. */
export async function me() { try { const m = await store('readonly', (s) => s.get('me')); return m ? { id: m.id, key: m.key, backup: m.backup, code: codeOf(m.id), at: m.at } : null; } catch { return null; } }
export const forgetMe = () => store('readwrite', (s) => s.delete('me'));

async function keep(one, key, backup) {
  const lock = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']), iv = crypto.getRandomValues(new Uint8Array(12));
  const id = await makerOf(key, backup);
  const secret = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, lock, one));
  await store('readwrite', (s) => s.put({ id, key, backup, lock, iv, secret, at: Date.now() }, 'me'));
}
export async function sign(message) {
  const m = await store('readonly', (s) => s.get('me'));
  const one = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: m.iv }, m.lock, m.secret));
  return (await work('sign', { one, message })).signature;
}

/* ---------- the backup file ---------- */
async function lockFor(password, salt, rounds) {
  const from = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, from, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
/** Makes a maker. Resolves with the text of the backup file: nothing is kept here before `saved` has said yes to it. */
export async function makeMe(password, saved) {
  const { one, two, key, backup } = await work('make'), id = await makerOf(key, backup);
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), both = new Uint8Array(80);
  both.set(one); both.set(two, 32);
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await lockFor(password, salt, ROUNDS), both));
  const code = codeOf(id);
  const file = `${JSON.stringify({ kabto_maker_backup: 1, code, about: 'The two keys of a maker for Kabto Seal, behind a password. Keep it safe and give it to nobody.', rounds: ROUNDS, salt: b64(salt), iv: b64(iv), data: b64(data) }, null, 1)}\n`;
  if (!await saved(file, code)) return null;
  await keep(one, key, backup);
  one.fill(0); two.fill(0); both.fill(0);
  return code;
}
/** Opens a backup: {one, two, key, backup, id}. Throws 'backup' for another file and 'password' for a wrong password. */
export async function openBackup(raw, password) {
  let o, salt, iv, data;
  try { o = JSON.parse(raw); if (o.kabto_maker_backup !== 1 || !Number.isInteger(o.rounds) || o.rounds < 100_000 || o.rounds > 5_000_000) throw new Error('no'); salt = unb64(o.salt, 16); iv = unb64(o.iv, 12); data = unb64(o.data, 96); } catch { throw new Error('backup'); }
  let both; try { both = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await lockFor(password, salt, o.rounds), data)); } catch { throw new Error('password'); }
  const one = both.slice(0, 32), two = both.slice(32), pub = await work('keys', { one, two });
  return { one, two, ...pub, id: await makerOf(pub.key, pub.backup) };
}
export async function restoreMe(raw, password) { const b = await openBackup(raw, password); await keep(b.one, b.key, b.backup); return codeOf(b.id); }
