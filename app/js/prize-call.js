// prize-call.js: what the page of the prize and its contract have to agree on. No page is needed to use it.
import { CHAIN } from './chain.js';
import * as S from './seal.js';

export const PRIZE = '0x84bb703fe58690c8286daa55c0f7aeb3a9efd0bc', END = 1_799_280_000, WORDS = 'Kabto: try to break it. Nobody knows the key to these words.';
export const TOKEN = '0xa965a7468286dd7914bb5068f7092a973ca17777';
export const CALL = { claim: 'bb1757cf', burn: '44df8e70', balance: '70a08231' };
/** The public key: 61 hashes of public words, one after the other. Nobody has a secret for it. */
export const prizeKey = async () => S.join(...await Promise.all(Array.from({ length: 61 }, (_, i) => S.sha256(S.utf8(WORDS), Uint8Array.of(i)))));
/** What has to be signed for this winner, the same as in the contract. */
export const prizeMessage = (winner, at = PRIZE) => S.sha256(S.utf8('Kabto prize v1\n'), S.number(CHAIN.id), S.unhex(at, 20), S.unhex(winner, 20));
/** A signature as people bring it: hex, with or without 0x and spaces. null: not one. */
export const readSignature = (t) => { const h = String(t).replace(/\s+/g, '').replace(/^0x/i, '').toLowerCase(); return h.length === S.SIZE.signature * 2 && /^[0-9a-f]+$/.test(h) ? S.unhex(h, S.SIZE.signature) : null; };
export const claimCall = (winner, sig) => { const word = (n) => S.hex(S.number(n)); return `0x${CALL.claim}${winner.slice(2).toLowerCase().padStart(64, '0')}${word(64)}${word(sig.length)}${S.hex(sig).padEnd(Math.ceil(sig.length / 32) * 64, '0')}`; };

/* ---------- an address that a prize can go to ---------- */

const M64 = (1n << 64n) - 1n, turn = (x, n) => (n ? ((x << n) | (x >> (64n - n))) & M64 : x);
/** Keccak-256 of a short text (less than 136 bytes), as Ethereum uses it: only for the capital letters of an address and the names of events. */
export function keccak(text) {
  const b = new Uint8Array(200), t = S.utf8(text), at = (x, y) => x + 5 * y; if (t.length > 135) throw new Error('long'); b.set(t); b[t.length] ^= 1; b[135] ^= 128;
  const v = new DataView(b.buffer); let a = Array.from({ length: 25 }, (_, i) => v.getBigUint64(i * 8, true)), r = 1;
  for (let round = 0; round < 24; round++) {
    const c = Array.from({ length: 5 }, (_, x) => a[x] ^ a[x + 5] ^ a[x + 10] ^ a[x + 15] ^ a[x + 20]); a = a.map((w, i) => w ^ c[(i + 4) % 5] ^ turn(c[(i + 1) % 5], 1n));
    const p = [...a]; for (let n = 0, x = 1, y = 0; n < 24; n++) { p[at(y, (2 * x + 3 * y) % 5)] = turn(a[at(x, y)], BigInt((n + 1) * (n + 2) / 2 % 64)); [x, y] = [y, (2 * x + 3 * y) % 5]; }
    a = p.map((w, i) => { const y = i - i % 5; return w ^ (~p[y + (i + 1) % 5] & M64 & p[y + (i + 2) % 5]); });
    for (let j = 0; j < 7; j++) { if (r & 1) a[0] ^= 1n << BigInt(2 ** j - 1); r = (r << 1) ^ (r >> 7 ? 0x171 : 0); }
  }
  a.slice(0, 4).forEach((w, i) => v.setBigUint64(i * 8, w, true)); return S.hex(b.subarray(0, 32));
}
/** The address with the capital letters that show a typing mistake (EIP-55). */
export const written = (a) => { const l = a.slice(2).toLowerCase(), h = keccak(l); return `0x${Array.from(l, (c, i) => (parseInt(h[i], 16) > 7 ? c.toUpperCase() : c)).join('')}`; };
/** '' when the prize can go there. 'shape': no address. 'typo': its capital letters do not fit. 'nobody': an address without an owner who could use it. */
export function addressFault(a) {
  if (!/^0x[0-9a-f]{40}$/i.test(a)) return 'shape';
  const l = a.toLowerCase(), t = a.slice(2); if (/^0x0{30}/.test(l) || [PRIZE, TOKEN, S.CONTRACT, S.PROXY, S.ML_DSA, S.SLH_DSA].some((x) => x.toLowerCase() === l)) return 'nobody';
  return t === t.toLowerCase() || t === t.toUpperCase() || written(a) === a ? '' : 'typo';
}

/* ---------- what happened to the prize ---------- */

export const WON = `0x${keccak('Won(address,uint256)')}`, BURNED = `0x${keccak('Burned(uint256)')}`, FROM = Date.UTC(2026, 11, 31) / 1000; // the contract was written on that day
/** An event of the contract as {kind, who, amount, tx, block}, or null. */
export function readEvent(l) {
  const kind = l?.topics?.[0] === WON ? 'won' : l?.topics?.[0] === BURNED ? 'burned' : null;
  if (!kind || l.removed || String(l.address).toLowerCase() !== PRIZE.toLowerCase() || !/^0x[0-9a-f]{64}$/i.test(l.data) || (kind === 'won' && !/^0x0{24}[0-9a-f]{40}$/i.test(l.topics[1] ?? ''))) return null;
  return { kind, who: kind === 'won' ? `0x${l.topics[1].slice(26)}` : null, amount: BigInt(l.data), tx: l.transactionHash, block: l.blockNumber };
}
/** The larger one of all that was won or burned, or null when nothing was found. A server says itself how many blocks one question may cover.
 *  Coins that somebody sends there afterwards do not hide it. */
export async function outcome({ height, time }, urls, most = 40) {
  const floor = Math.max(0, height - Math.ceil(Math.max(0, time - FROM) * 1.1) - 1000), found = []; let to = height, size = to - floor + 1;
  for (let i = 0; i < most && to >= floor; i++) {
    const from = Math.max(floor, to - size + 1); let logs;
    try { logs = await S.ask('eth_getLogs', [{ address: PRIZE, topics: [[WON, BURNED]], fromBlock: S16(from), toBlock: S16(to) }], urls); } catch (e) { if (e?.kind !== 'refused' || size === 1) throw e; size = Math.ceil(size / 2); continue; }
    if (!Array.isArray(logs)) throw new S.SealChainError('missing');
    found.push(...logs.map(readEvent).filter(Boolean)); to = from - 1;
  }
  return found.sort((a, b) => (a.amount < b.amount ? 1 : -1))[0] ?? null;
}
const S16 = (n) => `0x${n.toString(16)}`;

/** One word for what the page has to show. code: what is at the address, held: how much lies there, event: from outcome(). */
export function stateOf({ code, deployed, held, time, event }) {
  if (code !== deployed) return code === '0x' ? 'absent' : 'different';
  if (event && event.amount > held) return event.kind;
  return held ? (time >= END ? 'over' : 'filled') : time >= END ? 'gone' : 'empty';
}
