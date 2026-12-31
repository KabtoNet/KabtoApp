// coin.js: what the market says about a coin on Solana, such as one made on Pump.fun. It only reads, and needs no key.
// Source: the public API of DEX Screener, https://docs.dexscreener.com/api/reference, read on 31 December 2026. It gets the
// address and sees the IP address. The report has the shape of the one in chain.js, so the page shows both the same way.
// It says what is there. It never says buy or sell, and it does not guess what it cannot see.
import { findMint } from './address.js';
import { ChainError } from './chain.js';

const API = 'https://api.dexscreener.com/token-pairs/v1/solana/';
const MOST = 3_000_000, WAIT_MS = 12_000;
const PLACES = { pumpfun: 'Pump.fun', pumpswap: 'PumpSwap', raydium: 'Raydium', orca: 'Orca', meteora: 'Meteora', pancakeswap: 'PancakeSwap' };

const num = (v) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : null);
const line = (v, max) => String(v ?? '').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, max);
const plural = (n, noun) => `${n.toLocaleString('en-US')} ${noun}${n === 1 ? '' : 's'}`;
export const money = (n) => (n === null ? 'unknown' : n >= 1000 ? `$${Math.round(n).toLocaleString('en-US')}` : n >= 1 ? `$${n.toFixed(2)}` : n > 0 ? `$${n.toFixed(12).replace(/^(0\.0*\d{1,4})\d*$/, '$1').replace(/0+$/, '')}` : '$0');
const age = (ms) => { const m = Math.max(1, Math.floor(ms / 60_000)); return m < 120 ? plural(m, 'minute') : m < 2880 ? plural(Math.floor(m / 60), 'hour') : plural(Math.floor(m / 1440), 'day'); };

/** The pair to go by. One wrong pool can show a wild price and a huge pool, so prices far from the middle are left out first. */
export function mainPair(pairs) {
  const priced = pairs.filter((p) => num(p.priceUsd) > 0).sort((a, b) => a.priceUsd - b.priceUsd); if (!priced.length) return { main: pairs[0] ?? null, left: 0, near: pairs };
  const middle = +priced[Math.floor((priced.length - 1) / 2)].priceUsd, near = priced.filter((p) => p.priceUsd < middle * 2 && p.priceUsd > middle / 2);
  const best = [...near].sort((a, b) => (num(b.volume?.h24) ?? 0) - (num(a.volume?.h24) ?? 0) || (num(b.liquidity?.usd) ?? 0) - (num(a.liquidity?.usd) ?? 0));
  return { main: best[0], left: priced.length - near.length, near };
}

/** From the answer of the service to a report. `now` is given so that a test can repeat it. */
export function coinReport(address, answer, now = Date.now()) {
  const all = (Array.isArray(answer) ? answer : []).filter((p) => p?.baseToken?.address === address);
  const report = { address, chainId: 'Solana', block: null, name: null, symbol: null, decimals: null, supply: null, summary: '', checks: [], readAt: now, facts: [] };
  const add = (id, title, state, text) => report.checks.push({ id, title, state, text });
  if (!all.length) {
    add('market', 'Market', 'unknown', 'DEX Screener knows no market for this address on Solana. It may be a wallet, a coin nobody traded yet, or an address on another chain.');
    report.summary = 'No market found for this address.'; return report;
  }
  const { main, left, near } = mainPair(all), sum = (f) => near.reduce((n, p) => n + (num(f(p)) ?? 0), 0), place = (p) => PLACES[p.dexId] ?? line(p.dexId, 30);
  report.name = line(main.baseToken.name, 64) || null; report.symbol = line(main.baseToken.symbol, 24) || null;
  const cap = num(main.marketCap) ?? num(main.fdv), pool = sum((p) => p.liquidity?.usd), noPool = near.every((p) => num(p.liquidity?.usd) === null), vol = sum((p) => p.volume?.h24);
  const born = Math.min(...all.map((p) => num(p.pairCreatedAt) ?? Infinity));
  report.facts = [['Price', money(num(main.priceUsd))], ['Market value', money(cap)], ['In the pools', noPool ? 'Not told' : money(pool)], ['Traded in 24 hours', money(vol)]];

  add('name', 'Name', 'note', `It calls itself ${report.name ?? 'nothing'}${report.symbol ? ` (${report.symbol})` : ''}. Anyone can take any name. Compare the address with the one that the project itself shows.`);
  const curve = all.find((p) => p.dexId === 'pumpfun'), swap = all.find((p) => p.dexId === 'pumpswap');
  if (curve && !swap) add('stage', 'Pump.fun', 'note', 'It is still on the price curve of Pump.fun. Many coins never leave it.');
  else if (swap) add('stage', 'Pump.fun', 'note', 'It trades on PumpSwap, the exchange of Pump.fun. A coin made on Pump.fun goes there when its price curve is full.');
  else add('stage', 'Pump.fun', 'note', `No market on Pump.fun or PumpSwap was found. It trades on ${[...new Set(near.map(place))].slice(0, 4).join(', ')}.`);
  if (born === Infinity) add('age', 'Age', 'unknown', 'The start of its first market is not known.');
  else add('age', 'Age', now - born < 864e5 ? 'flag' : 'note', `Its first market is ${age(now - born)} old. ${now - born < 864e5 ? 'Most new coins lose nearly all of their value in the first days.' : 'Being older does not make it safe.'}`);
  if (noPool) add('pool', 'Money in the pools', 'unknown', 'The service does not tell how much is in the pools. On a price curve that is normal.');
  else {
    const part = cap ? pool / cap : null, thin = pool < 20_000 || (part !== null && part < 0.03);
    add('pool', 'Money in the pools', thin ? 'flag' : 'note', `${money(pool)} in ${plural(near.length, 'pool')}, both sides together${part === null ? '' : `, ${(part * 100).toFixed(1)}% of the market value`}. ${thin ? 'That is little: a few sales can push the price down hard, and large holders cannot all sell at this price.' : 'The market value is a price times a number, not money that is there.'} Whether it can be taken out was not checked.`);
  }
  for (const [key, title, words] of [['h1', 'Last hour', 'the last hour'], ['h24', 'Last 24 hours', 'the last 24 hours']]) {
    const buys = sum((p) => p.txns?.[key]?.buys), sells = sum((p) => p.txns?.[key]?.sells), change = num(main.priceChange?.[key]);
    if (!buys && !sells) { add(key, title, 'note', `No trades in ${words}.`); continue; }
    const fell = change !== null && change <= -30;
    add(key, title, fell || (sells > buys * 1.5 && sells > 20) ? 'flag' : 'note', `${plural(buys, 'buy')} and ${plural(sells, 'sale')}, ${money(sum((p) => p.volume?.[key]))} traded.${change === null ? '' : ` The price went ${change < 0 ? 'down' : 'up'} ${Math.abs(change).toFixed(1)}%.`} One person or a bot can make many trades, so this is not a number of people.`);
  }
  const info = all.find((p) => p.info)?.info, sites = [...(info?.websites ?? []), ...(info?.socials ?? [])].map((x) => line(x?.url, 120)).filter((u) => /^https?:\/\//.test(u));
  add('links', 'Links', 'note', sites.length ? `Its page on DEX Screener names ${sites.slice(0, 4).join(' and ')}. The makers of a coin write this themselves.` : 'No website and no social account is given.');
  if (left) add('odd', 'Odd prices', 'note', `${plural(left, 'pool')} showed a price far from the others and ${left === 1 ? 'was' : 'were'} left out.`);
  add('people', 'Holders, makers and callouts', 'unknown', 'Not checked: who made it, who holds most of it, the best traders and the callouts. No free source gives this to a web page, so Kabto does not guess.');
  const flags = report.checks.filter((c) => c.state === 'flag').map((c) => c.title);
  report.summary = `${flags.length ? `${flags.length} of ${report.checks.length} checks need a closer look: ${flags.join(', ')}.` : `${report.checks.length} checks were read and none stands out. That does not make it safe.`} Read from DEX Screener.`;
  return report;
}

export async function readCoin(text, { signal } = {}) {
  const address = findMint(text);
  if (!address) throw new ChainError('address', 'This is not an address on Solana.');
  const limit = AbortSignal.timeout(WAIT_MS), ask = signal ? AbortSignal.any([signal, limit]) : limit;
  let res;
  try { res = await fetch(API + address, { signal: ask, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' }); } catch (e) {
    if (signal?.aborted) throw e;
    throw new ChainError('offline', 'DEX Screener did not answer. Check your connection, then try again.');
  }
  if (res.status === 429) throw new ChainError('limit', 'DEX Screener asks us to wait. Try again in a minute.');
  if (!res.ok) throw new ChainError('server', `DEX Screener answered with an error (HTTP ${res.status}).`);
  const raw = await res.text(); if (raw.length > MOST) throw new ChainError('bad', 'DEX Screener sent far more than expected.');
  let answer; try { answer = JSON.parse(raw); } catch { throw new ChainError('bad', 'DEX Screener sent something that is not a list of markets.'); }
  return coinReport(address, answer);
}
