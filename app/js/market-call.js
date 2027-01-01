// market-call.js: what the page of Kabto Market and its contract (contracts/KabtoMarket.sol) have to agree on. No page is needed to use it.
import { CHAIN } from './chain.js';
import * as S from './seal.js';

export const MARKET = '0x24435d2219f4c50db23972987facc56e4e000e97', KABTO_PERCENT = 5, MOST_TEXT = 24_000;
export const CALL = { offer: '2412e2f9', buy: '2afaca20', close: '0aebeb4e', look: '0b407b19', offers: '68d83aa7', textOf: '55c8866e', licenceOf: '1ca000d8', licence: '21059fe0', allowance: 'dd62ed3e', approve: '095ea7b3', balance: '70a08231' };
/** The coins that the page shows. An offer in any other coin is not shown: everybody can make a coin that is called like a good one. */
export const COINS = [{ name: 'USDT', token: '0x779ded0c9e1022225f8e0630b35a9b54be713736', places: 6 }, { name: 'OKB', token: `0x${'0'.repeat(40)}`, places: 18 }];
export const coinOf = (token) => COINS.find((c) => c.token === token.toLowerCase()) ?? null;

/** "4.50" as the smallest units of a coin. null: no price, or more places than the coin has. */
export function readPrice(text, places) {
  const m = /^(\d{1,9})(?:[.,](\d{1,18}))?$/.exec(String(text).trim()); if (!m || (m[2] ?? '').length > places) return null;
  return BigInt(m[1]) * 10n ** BigInt(places) + BigInt((m[2] ?? '').padEnd(places, '0') || 0);
}
export const showPrice = (n, places) => { const one = 10n ** BigInt(places), rest = String(n % one).padStart(places, '0').replace(/0+$/, ''); return `${n / one}${rest ? `.${rest.length === 1 && places === 6 ? `${rest}0` : rest}` : ''}`; };

const word = (n) => BigInt(n).toString(16).padStart(64, '0'), address = (a) => a.slice(2).toLowerCase().padStart(64, '0');
const bytes = (b) => ({ long: word(b.length) + S.hex(b).padEnd(Math.ceil(b.length / 32) * 64, '0') });
/** A call as the ABI lays it out: words in place, longer bytes behind them. */
function call(name, ...args) {
  let at = args.length * 32, tail = ''; const head = args.map((a) => { if (!a.long) return a; const here = word(at); at += a.long.length / 2; tail += a.long; return here; }).join('');
  return `0x${CALL[name]}${head}${tail}`;
}

/** What a maker signs: text, price, coin and the wallet that is paid, for this chain and this contract. The same line as in the contract. */
export const offerMessage = async ({ maker, text, payTo, token, price, number }, chain = CHAIN.id, at = MARKET) =>
  S.sha256(S.utf8('Kabto Market v1 offer\n'), S.number(chain), S.unhex(at, 20), maker, await S.sha256(text), S.unhex(payTo, 20), S.unhex(token, 20), S.unhex(word(price), 32), S.number(number).subarray(24));
export const offerCall = ({ text, payTo, token, price, number, key, backup, signature }) => call('offer', bytes(text), address(payTo), address(token), word(price), word(number), bytes(key), S.hex(backup), bytes(signature));
export const buyCall = (id, token, price) => call('buy', word(id), address(token), word(price));
export const closeCall = (id) => call('close', word(id));
export const approveCall = (price) => call('approve', address(MARKET), word(price));

/* ---------- reading ---------- */

const ask = async (data, urls, to = MARKET) => { const r = await S.ask('eth_call', [{ to, data }, 'latest'], urls); if (!/^0x(?:[0-9a-f]{64})+$/i.test(r)) throw new S.SealChainError('missing'); return S.unhex(r); };
const num = (b, i = 0) => BigInt(`0x${S.hex(b.subarray(i * 32, i * 32 + 32))}`), who = (b, i) => `0x${S.hex(b.subarray(i * 32 + 12, i * 32 + 32))}`;
export const howMany = async (urls) => Number(num(await ask(call('offers'), urls)));
export const licenceOf = async (owner, id, urls) => Number(num(await ask(call('licenceOf', address(owner), word(id)), urls)));
/** Who has the licence with this number, for which offer, since when. null: X Layer does not know it. */
export async function readLicence(n, urls) {
  try { const b = await ask(call('licence', word(n)), urls); return b.length === 96 ? { number: n, offer: Number(num(b)), owner: who(b, 1), time: Number(num(b, 2)) } : null; } catch (e) { if (e?.kind === 'offline') throw e; return null; }
}
export const released = async (token, owner, urls) => num(await ask(call('allowance', address(owner), address(MARKET)), urls, token));
export const coinsOf = async (token, owner, urls) => num(await ask(call('balance', address(owner)), urls, token));
/** One offer with its text. The text is checked against its fingerprint on this device. null: it does not fit, so it is not shown. */
export async function readOffer(id, urls) {
  const [b, t] = await Promise.all([ask(call('look', word(id)), urls), ask(call('textOf', word(id)), urls)]);
  if (b.length !== 320) throw new S.SealChainError('missing');
  const size = Number(num(t, 1)), text = t.slice(64, 64 + size), file = b.slice(32, 64); if (size > MOST_TEXT || text.length !== size || S.hex(await S.sha256(text)) !== S.hex(file)) return null;
  return { id, maker: b.slice(0, 32), file, payTo: who(b, 3), token: who(b, 4), price: num(b, 5), time: Number(num(b, 6)), sold: Number(num(b, 7)), closed: num(b, 8) !== 0n, open: num(b, 9) === 1n, text: new TextDecoder().decode(text) };
}
