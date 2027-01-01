// seal.js: what a seal is, how it is written down, and how X Layer is asked about it. No page and no key in here:
// the keys are used in seal-worker.js, and a transaction is only ever made by the person's own wallet (seal-view.js).
//
// The contract is contracts/KabtoSeal.sol. Its address follows from its code (CREATE2, by the usual proxy 0x4e59b448…956C),
// so it is known before anyone puts it there, and it is the same on every chain. contracts/test.mjs checks that it fits.
import { CHAIN } from './chain.js';
import { LIST_MOST, readList } from './seal-list.js';

export const CONTRACT = '0x2f9D654C82d59C041d2d51049933100b12747b1C';
export const ML_DSA = '0x786c617965720000000000000000000000000100';
export const SLH_DSA = '0x786c617965720000000000000000000000000101';
export const PROXY = '0x4e59b44847b379578588920cA78FbF26c0B4956C'; // puts any code at an address that follows from the code
export const SELECTORS = { check: '9ae9416b', record: '26c29f56', retire: '771a17fd', look: 'c5c8b4f3' };
export const KINDS = ['game', 'skill', 'model', 'text', 'picture', 'code', 'other'];
export const SIZE = { key: 1952, backup: 32, signature: 3309, end: 7856 };
export const MOST_TEXT = 40_000, MOST_LIST = LIST_MOST + 100_000; // letters in a seal file, without and with a list
export const ORACLE = '0x420000000000000000000000000000000000000F'; // where a chain of the OP Stack says what the data of a transaction costs

/* ---------- bytes ---------- */

const text = new TextEncoder();
export const utf8 = (s) => text.encode(s);
export const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export function unhex(s, size) {
  const t = String(s).replace(/^0x/, '');
  if (!/^(?:[0-9a-f]{2})*$/i.test(t) || (size !== undefined && t.length !== size * 2)) throw new Error('seal');
  return Uint8Array.from(t.match(/../g) ?? [], (x) => parseInt(x, 16));
}
export function b64(b) { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); }
export function unb64(s, size) {
  if (typeof s !== 'string' || s.length > 20_000 || !/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw new Error('seal');
  const b = Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  if (size !== undefined && b.length !== size) throw new Error('seal');
  return b;
}
export function join(...parts) { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; }
export const sha256 = async (...parts) => new Uint8Array(await crypto.subtle.digest('SHA-256', join(...parts)));

/* ---------- the three things that are hashed: the same lines as in the contract ---------- */

export const makerOf = async (key, backup) => sha256(utf8('Kabto Seal v1 maker\n'), await sha256(key), backup);
export const sealMessage = (maker, file, note) => sha256(utf8('Kabto Seal v1 seal\n'), maker, file, note);
export const endMessage = (maker, next, since, chain = CHAIN.id, contract = CONTRACT) => sha256(utf8('Kabto Seal v1 retire\n'), number(chain), unhex(contract, 20), maker, next, number(since).subarray(24));
export function number(n) { const b = new Uint8Array(32); new DataView(b.buffer).setBigUint64(24, BigInt(n)); return b; }

/** The first 80 bits of a maker, in letters that are hard to mix up: K7QF-29XM-4C8T-H1RB. */
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export function codeOf(maker) {
  let bits = 0n;
  for (const b of maker.subarray(0, 10)) bits = (bits << 8n) | BigInt(b);
  const all = Array.from({ length: 16 }, (_, i) => LETTERS[Number((bits >> BigInt(75 - i * 5)) & 31n)]).join('');
  return all.match(/.{4}/g).join('-');
}

/* ---------- the note and the seal file ---------- */

/** The first letters of a text, never half of a sign that takes two places, such as an emoji. */
export const cut = (t, most) => String(t).slice(0, most).replace(/[\ud800-\udbff]$/, '');
/** Text from a stranger on one line: nothing invisible, nothing that turns the text around, no piles of accents over other lines. */
export const line = (v, most) => cut(cut(v ?? '', most * 4).replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]+/gu, ' ').replace(/(\p{M}{4})\p{M}+/gu, '$1').trim(), most);

/** What the maker says about a file. The text is signed exactly as it stands here. */
export function makeNote({ name, kind, by, made, says, date, files }) {
  const note = { name: line(name, 200), kind: KINDS.includes(kind) ? kind : 'other' };
  if (line(by, 80)) note.by = line(by, 80);
  if (line(made, 200)) note.made_with = line(made, 200);
  if (line(says, 600)) note.says = line(says, 600);
  if (files) note.files = files; // how many files are in the list: only then may a list go with the seal
  note.date = date ?? new Date().toISOString().slice(0, 10);
  return JSON.stringify(note);
}

export function writeSeal({ file, size, note, key, backup, signature, maker, record, list }) {
  return `${JSON.stringify({ kabto_seal: 1, scheme: 'ML-DSA-65', file: { sha256: hex(file), size }, note, maker: hex(maker), key: b64(key), backup: b64(backup), signature: b64(signature), ...(record ? { record } : {}), ...(list ? { list } : {}) }, null, 1)}\n`;
}

/** A seal from outside: every field is looked at, and whatever does not fit is refused. */
export async function readSeal(raw) {
  if (typeof raw !== 'string' || raw.length > MOST_LIST) throw new Error('seal');
  let o; try { o = JSON.parse(raw); } catch { throw new Error('seal'); }
  if (o?.kabto_seal !== 1 || o.scheme !== 'ML-DSA-65' || typeof o.note !== 'string' || o.note.length > 3000) throw new Error('seal');
  const s = { file: unhex(o.file?.sha256, 32), size: Number.isSafeInteger(o.file?.size) ? o.file.size : null, note: o.note, key: unb64(o.key, SIZE.key), backup: unb64(o.backup, SIZE.backup), signature: unb64(o.signature, SIZE.signature) };
  s.maker = await makerOf(s.key, s.backup); // worked out, never believed
  s.noteHash = await sha256(utf8(s.note));
  s.message = await sealMessage(s.maker, s.file, s.noteHash);
  s.says = {}; s.count = 0; s.list = s.files = null;
  try {
    const n = JSON.parse(s.note);
    for (const [from, to, most] of [['name', 'name', 200], ['kind', 'kind', 20], ['by', 'by', 80], ['made_with', 'made', 200], ['says', 'says', 600], ['date', 'date', 20]]) if (typeof n?.[from] === 'string') s.says[to] = line(n[from], most);
    if (Number.isSafeInteger(n?.files) && n.files > 0) s.count = n.files;
  } catch { /* the note is signed text: it need not be ours */ }
  // A list counts when its text is what was signed and the signed note says that it is one. `lost`: there should be a list.
  if (o.list !== undefined && s.count) { const files = readList(o.list); if (files && files.length === s.count && hex(await sha256(utf8(o.list))) === hex(s.file)) { s.list = o.list; s.files = files; } else s.badList = true; }
  s.lost = s.count > 0 && !s.files && !s.badList;
  if (raw.length > MOST_TEXT && !s.files) throw new Error('seal');
  if (typeof o.record?.tx === 'string' && /^0x[0-9a-f]{64}$/i.test(o.record.tx)) s.tx = o.record.tx;
  return s;
}

/* ---------- X Layer ---------- */

const pad = (b) => { const out = new Uint8Array(Math.ceil(b.length / 32) * 32); out.set(b); return out; };
/** A call as the contract wants it: words of 32 bytes in place, longer bytes behind them. */
export function encode(name, words) {
  const heads = [], tails = [];
  let at = words.length * 32;
  for (const w of words) {
    if (w.length === 32) { heads.push(w); continue; }
    heads.push(number(at));
    const tail = join(number(w.length), pad(w));
    tails.push(tail);
    at += tail.length;
  }
  return `0x${SELECTORS[name]}${hex(join(...heads, ...tails))}`;
}
export const recordCall = (s) => encode('record', [s.file, s.noteHash, s.key, s.backup, s.signature]);
export const endCall = async (key, backup, next, since, signature) => encode('retire', [await sha256(key), backup, next, number(since), signature]);

export class SealChainError extends Error { constructor(kind) { super(kind); this.kind = kind; } }

/** The first bytes of the errors of the contract. */
const REVERTS = { '5cd5d233': 'signature', '423311c0': 'already', '3cf43625': 'ended', d16e05e0: 'next', '6af0b963': 'since', '2b0bb828': 'off',
  ecdd1c29: 'tooLate', '085de625': 'tooEarly', f9820cc1: 'nothing', '03d8158f': 'notMoved', // KabtoPrize.sol
  '34f62474': 'noOffer', '1bc36e2d': 'closed', '4a636d30': 'notYours', cb660619: 'had', f7760f25: 'price', '34e4a710': 'notPaid', '573248b6': 'offered', '32691b57': 'address', '5aed9cff': 'length' }; // KabtoMarket.sol
/** One question to X Layer. The next address is tried when one does not answer. */
export async function ask(method, params, urls = CHAIN.rpcUrls) {
  let last = new SealChainError('offline');
  for (const url of urls) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(15_000), credentials: 'omit', referrerPolicy: 'no-referrer' });
      const o = await r.json();
      if (o.error) { last = new SealChainError('refused'); last.detail = line(o.error.message, 200); last.why = REVERTS[/0x([0-9a-f]{8})/i.exec(`${typeof o.error.data === 'string' ? o.error.data : ''} ${o.error.message}`)?.[1]?.toLowerCase()]; continue; }
      return o.result;
    } catch { last = new SealChainError('offline'); }
  }
  throw last;
}
const words = (r) => { const b = unhex(r); return Array.from({ length: Math.floor(b.length / 32) }, (_, i) => b.subarray(i * 32, i * 32 + 32)); };
const count = (w) => Number(BigInt(`0x${hex(w)}`));

/** One of the two checks that are built into X Layer: true, false, or an error when the chain does not have it. */
export async function builtIn(at, input, urls) {
  const r = await ask('eth_call', [{ to: at, data: `0x${hex(input)}` }, 'latest'], urls);
  if (typeof r !== 'string' || r.length !== 66) throw new SealChainError('missing'); // a chain without the check answers with nothing
  return BigInt(r) === 1n;
}
/** X Layer looks at the signature itself, with the check that is built into the chain. Free, and nothing is written. */
export const chainSays = (s, urls) => builtIn(ML_DSA, join(s.key, s.signature, s.message), urls);

export async function contractIsThere(urls) { const code = await ask('eth_getCode', [CONTRACT, 'latest'], urls); return typeof code === 'string' && code.length > 2; }

/** What the contract knows about one seal and its maker. time 0: not recorded. since: the maker does not trust records from then on. */
export async function look(maker, file, note, urls) {
  const w = words(await ask('eth_call', [{ to: CONTRACT, data: encode('look', [maker, file, note]) }, 'latest'], urls));
  if (w.length !== 7) throw new SealChainError('missing');
  return { time: count(w[0]), number: count(w[1]), first: count(w[2]), ended: count(w[3]), since: count(w[4]), seals: count(w[5]), next: w[6].some(Boolean) ? w[6] : null };
}

/** The seal inside a transaction that recorded it: {file, noteHash, key, backup, signature}, or null when it is not such a call.
 *  Nothing here is believed: the caller checks the signature. */
export async function recordedIn(tx, urls) {
  const t = await ask('eth_getTransactionByHash', [tx], urls), input = t?.input ?? t?.data;
  if (typeof input !== 'string' || input.length !== 2 + 2 * (4 + 160 + 32 + 1952 + 32 + 3328) || String(t.to).toLowerCase() !== CONTRACT.toLowerCase()) return null;
  const b = unhex(input).subarray(4), s = { file: b.slice(0, 32), noteHash: b.slice(32, 64), backup: b.slice(96, 128), key: b.slice(192, 192 + SIZE.key), signature: b.slice(2176, 2176 + SIZE.signature) };
  return recordCall(s) === input.toLowerCase() ? s : null;
}

/** One record of the contract, checked once more without believing the contract: the keys and the signature are read from its transaction.
 *  verify({key, message, signature}) says yes or no. 'good', 'bad', 'other' (the transaction does not show the seal) or 'silent'. */
export async function checkRecord(r, verify, urls) {
  let s; try { s = await recordedIn(r.tx, urls); } catch { return 'silent'; }
  if (!s) return 'other';
  const maker = await makerOf(s.key, s.backup);
  if (hex(maker) !== hex(r.maker) || hex(s.file) !== hex(r.file) || hex(s.noteHash) !== hex(r.note)) return 'bad';
  return await verify({ key: s.key, message: await sealMessage(maker, s.file, s.noteHash), signature: s.signature }) ? 'good' : 'bad';
}

/* ---------- what a transaction costs ---------- */

/** About what the wallet will take, in the smallest unit: gas, plus what the chain takes for the data, plus a fifth to be safe. */
export async function feeFor({ from, to, data, value }, urls) {
  const [gas, price, more] = await Promise.all([ask('eth_estimateGas', [value ? { from, to, data, value } : { from, to, data }], urls), ask('eth_gasPrice', [], urls),
    ask('eth_call', [{ to: ORACLE, data: `0xf1c7a58b${hex(number(data.length / 2 + 120))}` }, 'latest'], urls).then((r) => (/^0x[0-9a-f]{64}$/i.test(r) ? BigInt(r) : 0n)).catch(() => 0n)]);
  return (BigInt(gas) * BigInt(price) + more) * 6n / 5n;
}
export const balanceOf = async (who, urls) => BigInt(await ask('eth_getBalance', [who, 'latest'], urls));
/** An amount of OKB to read: two digits that count, rounded up, never as 1e-7. */
export function okb(wei) {
  if (wei >= 10n ** 18n) { const c = wei / 10n ** 14n; return `${c / 10_000n}.${String(c % 10_000n).padStart(4, '0')}`.replace(/\.?0+$/, ''); }
  if (wei <= 0n) return '0';
  const cut = 10n ** BigInt(Math.max(0, String(wei).length - 2)), up = (wei + cut - 1n) / cut * cut;
  return up >= 10n ** 18n ? '1' : `0.${String(up).padStart(18, '0').replace(/0+$/, '')}`;
}
