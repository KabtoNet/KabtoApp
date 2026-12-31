// sealed.js: what this person has sealed. The list and the seals stay in this browser; an export is a file of the person's own.
import * as S from './seal.js';
import { WORDS_MOST } from './seal-link.js';
import { readAnswer } from './repeat.js';

const DB = 'kabto-sealed', MOST = 5000;
export const BOOK_MOST = 40_000_000; // letters in an export
function open() {
  return new Promise((yes, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('seals', { keyPath: 'id' }); };
    r.onsuccess = () => yes(r.result);
    r.onerror = r.onblocked = () => no(new Error('storage'));
  });
}
async function store(mode, act) {
  const db = await open();
  try { return await new Promise((yes, no) => { const t = db.transaction('seals', mode), r = act(t.objectStore('seals')); t.oncomplete = () => yes(r?.result); t.onerror = t.onabort = () => no(new Error('storage')); }); } finally { db.close(); }
}
/** One line of the list. tx and time: on record. tx alone: sent, not seen on the chain yet. */
export const lineOf = (s, text, more = {}) => ({ id: S.hex(s.message), maker: S.hex(s.maker), name: s.says.name || '', kind: s.says.kind || 'other', date: s.says.date || '', count: s.count, text, at: Date.now(), tx: null, time: 0, ...more });
export const all = async () => { try { return (await store('readonly', (s) => s.getAll())).sort((a, b) => b.at - a.at); } catch { return []; } };
export const put = (one) => store('readwrite', (s) => s.put(one));
export const drop = (id) => store('readwrite', (s) => s.delete(id));
export const clear = () => store('readwrite', (s) => s.clear());

/** The seal of a line as a file, with its transaction when it is on record. */
export function sealText(one) {
  const o = JSON.parse(one.text); delete o.record;
  if (one.time && one.tx) o.record = { chain: 196, contract: S.CONTRACT, tx: one.tx };
  return `${JSON.stringify(o, null, 1)}\n`;
}
export const write = (list) => `${JSON.stringify({ kabto_sealed: 1, seals: list.map((o) => ({ seal: sealText({ ...o, time: o.tx ? 1 : 0 }), at: o.at, ...(o.said ? { said: o.said } : {}) })) })}\n`;
/** Every seal in the file is read and its signature checked. A date of a record is never taken from the file: X Layer is asked. */
export async function read(raw, work) {
  let o; try { o = JSON.parse(raw); } catch { throw new Error('book'); }
  if (o?.kabto_sealed !== 1 || !Array.isArray(o.seals) || o.seals.length > MOST) throw new Error('book');
  const have = new Set((await all()).map((x) => x.id)), out = { added: 0, had: 0, bad: 0 };
  for (const one of o.seals) {
    try {
      const s = await S.readSeal(one?.seal);
      if (s.lost || s.badList || !(await work('verify', { key: s.key, message: s.message, signature: s.signature })).ok) throw new Error('seal');
      // Sealed words come with the seal, or the link could not show them any more. They have to be the ones that were sealed.
      const said = typeof one.said === 'string' && (one.said.length <= WORDS_MOST || readAnswer(one.said)) && S.hex(await S.sha256(S.utf8(one.said))) === S.hex(s.file) ? { said: one.said } : {};
      const l = lineOf(s, one.seal, { ...said, tx: s.tx ?? null, at: Number.isFinite(one.at) && one.at > 0 && one.at < Date.now() ? one.at : Date.now() });
      if (have.has(l.id)) { out.had++; continue; }
      have.add(l.id); await put(l); out.added++;
    } catch (e) { if (e?.message === 'storage') throw e; out.bad++; }
  }
  return out;
}
