// seal-name.js: "Sealed by", the name a maker chose for their seals. It is shown only when the wallet that put the seal on
// X Layer burned NAME_BURN $KABTO, and always with the words that nobody checked it: burning shows nothing about who somebody is.
// The name itself is the "by" of the note, so the key of the maker signed it. Nothing here is believed: every part is read from X Layer.
import * as S from './seal.js';
import { TOKEN } from './prize-call.js';

export const NAME_BURN = 100_000n * 10n ** 18n, NAME_BURN_WORDS = '100,000';
export const DEAD = '0x000000000000000000000000000000000000dead';
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', KEPT = 'kabto.name-burns';
const word = (a) => `0x${a.slice(2).toLowerCase().padStart(64, '0')}`;
const right = (a) => /^0x[0-9a-f]{40}$/i.test(a ?? '');

/* ---------- the name ---------- */
// Scripts that one name may use. Japanese mixes three of them and Korean two: each family counts as one.
const SCRIPTS = [['Latin'], ['Cyrillic'], ['Greek'], ['Arabic'], ['Hebrew'], ['Thai'], ['Devanagari'], ['Han', 'Hiragana', 'Katakana'], ['Hangul', 'Han']]
  .map((family) => family.map((n) => new RegExp(`\\p{Script=${n}}`, 'u')));
/** The name as it is shown, or '' when it may not be shown: hidden letters, letters of two alphabets, too long or empty. */
export function nameOf(by) {
  const n = String(by ?? '').normalize('NFC').trim();
  if (!n || n.length > 40) return '';
  if (/[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}\p{Zl}\p{Zp}\u115f\u1160\u3164\uffa0\u2800]/u.test(n)) return ''; // letters that show nothing
  if (/\s{2,}/u.test(n) || /\p{M}{3}/u.test(n)) return '';
  const letters = [...n].filter((c) => /\p{L}/u.test(c));
  if (!letters.length) return '';
  const fits = SCRIPTS.some((family) => letters.every((c) => family.some((r) => r.test(c))));
  return fits ? n : '';
}

/* ---------- X Layer ---------- */
/** The transaction that burns NAME_BURN $KABTO from the wallet that sends it. */
export const burnCall = () => `0xa9059cbb${word(DEAD).slice(2)}${NAME_BURN.toString(16).padStart(64, '0')}`;
export const burnTo = TOKEN;
/** The wallet that sent this transaction, or null. */
export async function senderOf(tx, urls) {
  const t = await S.ask('eth_getTransactionByHash', [tx], urls);
  return right(t?.from) ? t.from.toLowerCase() : null;
}
/** What became of a burn: 'good' it burned at least NAME_BURN $KABTO from `from`, 'refused' X Layer said no and nothing moved,
 *  'other' it went through and did something else, 'waiting' X Layer has it and it is not done, 'unknown' X Layer does not know it. */
export async function burnState(tx, from, urls) {
  if (!/^0x[0-9a-f]{64}$/i.test(tx ?? '') || !right(from)) return 'other';
  const r = await S.ask('eth_getTransactionReceipt', [tx], urls);
  if (!r) return await S.ask('eth_getTransactionByHash', [tx], urls) ? 'waiting' : 'unknown';
  if (r.status !== '0x1') return 'refused';
  return Array.isArray(r.logs) && r.logs.some((l) => String(l.address).toLowerCase() === TOKEN && l.topics?.[0] === TRANSFER && l.topics[1]?.toLowerCase() === word(from)
    && l.topics[2]?.toLowerCase() === word(DEAD) && /^0x[0-9a-f]{1,64}$/i.test(l.data ?? '') && BigInt(l.data) >= NAME_BURN) ? 'good' : 'other';
}
/** True when this transaction went through and burned at least NAME_BURN $KABTO from `from`. */
export const burned = async (tx, from, urls) => await burnState(tx, from, urls) === 'good';

/* ---------- what this browser remembers: which wallet burned in which transaction ---------- */
const store = { get: (k) => { try { return globalThis.localStorage?.getItem(k) ?? null; } catch { return null; } }, set: (k, v) => { try { globalThis.localStorage?.setItem(k, v); } catch { /* blocked: the name waits for the next burn */ } } };
const all = () => { try { const o = JSON.parse(store.get(KEPT) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch { return {}; } };
// A burn is kept the moment the wallet sent it, before X Layer answers: nobody may be led to burn twice.
export const burnOf = (wallet) => (right(wallet) ? all()[wallet.toLowerCase()]?.tx ?? null : null);
export const burnAge = (wallet, now = Date.now()) => now - (all()[wallet.toLowerCase()]?.at ?? 0);
export const keepBurn = (wallet, tx) => { if (!right(wallet) || !/^0x[0-9a-f]{64}$/i.test(tx)) return; const o = all(); o[wallet.toLowerCase()] = { tx: tx.toLowerCase(), at: Date.now() }; store.set(KEPT, JSON.stringify(o)); };
export const dropBurn = (wallet) => { const o = all(); delete o[wallet.toLowerCase()]; store.set(KEPT, JSON.stringify(o)); };
