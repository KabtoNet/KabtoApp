// coin.js: what the market says about a coin on Solana, such as one made on Pump.fun. It only reads, and needs no key.
// Source: the public API of DEX Screener, https://docs.dexscreener.com/api/reference, read on 31 December 2026. It gets the
// address and sees the IP address. The report has the shape of the one in chain.js, so the page shows both the same way.
// It says what is there. It never says buy or sell, and it does not guess what it cannot see.
import { findMint } from './address.js';
import { ChainError } from './chain.js';
import { written } from './report-words.js';

const API = 'https://api.dexscreener.com/token-pairs/v1/solana/';
const MOST = 3_000_000, WAIT_MS = 12_000;
const PLACES = { pumpfun: 'Pump.fun', pumpswap: 'PumpSwap', raydium: 'Raydium', orca: 'Orca', meteora: 'Meteora', pancakeswap: 'PancakeSwap' };

const num = (v) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : null);
const line = (v, max) => String(v ?? '').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, max);
export const money = (n) => (n === null ? 'unknown' : n >= 1000 ? `$${Math.round(n).toLocaleString('en-US')}` : n >= 1 ? `$${n.toFixed(2)}` : n > 0 ? `$${n.toFixed(12).replace(/^(0\.0*\d{1,4})\d*$/, '$1').replace(/0+$/, '')}` : '$0');
// Codes, see report-words.js: what is said with them is English beside them and the language of the person on the screen.
const usd = (n) => (n === null ? ['coin.unknown'] : ['usd', ['n', money(n).slice(1)]]), part = (n) => ['n', `${n.toFixed(1)}%`];
const age = (ms) => { const m = Math.max(1, Math.floor(ms / 60_000)); return m < 120 ? ['minutes', m] : m < 2880 ? ['hours', Math.floor(m / 60)] : ['days', Math.floor(m / 1440)]; };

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
  const report = { address, chainId: 'Solana', block: null, name: null, symbol: null, decimals: null, supply: null, summary: '', say: [], checks: [], readAt: now, facts: [] };
  const add = (id, state, ...say) => report.checks.push({ id, state, say: [`titles.${id}`, ...say] });
  if (!all.length) { add('market', 'unknown', ['coin.noMarket']); report.say = [['coin.noMarketSum']]; return written(report); }
  const { main, left, near } = mainPair(all), sum = (f) => near.reduce((n, p) => n + (num(f(p)) ?? 0), 0), place = (p) => PLACES[p.dexId] ?? line(p.dexId, 30);
  report.name = line(main.baseToken.name, 64) || null; report.symbol = line(main.baseToken.symbol, 24) || null;
  const cap = num(main.marketCap) ?? num(main.fdv), pool = sum((p) => p.liquidity?.usd), noPool = near.every((p) => num(p.liquidity?.usd) === null), vol = sum((p) => p.volume?.h24);
  const born = Math.min(...all.map((p) => num(p.pairCreatedAt) ?? Infinity));
  report.facts = [['price', usd(num(main.priceUsd))], ['value', usd(cap)], ['pools', noPool ? ['coin.notTold'] : usd(pool)], ['traded', usd(vol)]].map(([name, value]) => [null, null, [[`facts.${name}`], value]]);

  add('name', 'note', ['coin.name', report.name, report.symbol], ['coin.anyName']);
  const curve = all.find((p) => p.dexId === 'pumpfun'), swap = all.find((p) => p.dexId === 'pumpswap');
  add('stage', 'note', curve && !swap ? ['coin.curve'] : swap ? ['coin.swap'] : ['coin.elsewhere', ['list', ...[...new Set(near.map(place))].slice(0, 4)]]);
  if (born === Infinity) add('age', 'unknown', ['coin.noAge']);
  else { const young = now - born < 864e5; add('age', young ? 'flag' : 'note', ['coin.age', age(now - born)], [young ? 'coin.young' : 'coin.older']); }
  if (noPool) add('pool', 'unknown', ['coin.noPool']);
  else {
    const share = cap ? pool / cap : null, thin = pool < 20_000 || (share !== null && share < 0.03);
    add('pool', thin ? 'flag' : 'note', ['coin.pool', usd(pool), near.length, share === null ? null : part(share * 100)], [thin ? 'coin.thin' : 'coin.deep'], ['coin.taken']);
  }
  for (const [key, quiet] of [['h1', 'coin.quietH1'], ['h24', 'coin.quietH24']]) {
    const buys = sum((p) => p.txns?.[key]?.buys), sells = sum((p) => p.txns?.[key]?.sells), change = num(main.priceChange?.[key]);
    if (!buys && !sells) { add(key, 'note', [quiet]); continue; }
    const fell = change !== null && change <= -30;
    add(key, fell || (sells > buys * 1.5 && sells > 20) ? 'flag' : 'note', ['coin.trades', buys, sells, usd(sum((p) => p.volume?.[key]))], ...(change === null ? [] : [[change < 0 ? 'coin.down' : 'coin.up', part(Math.abs(change))]]), ['coin.bots']);
  }
  const info = all.find((p) => p.info)?.info, sites = [...(info?.websites ?? []), ...(info?.socials ?? [])].map((x) => line(x?.url, 120)).filter((u) => /^https?:\/\//.test(u));
  add('links', 'note', sites.length ? ['coin.links', ['ands', ...sites.slice(0, 4)]] : ['coin.noLinks']);
  if (left) add('odd', 'note', ['coin.odd', left]);
  add('people', 'unknown', ['coin.people']);
  const flags = report.checks.filter((c) => c.state === 'flag').map((c) => [c.say[0]]);
  report.say = [flags.length ? ['coin.flags', flags.length, report.checks.length, ['list', ...flags]] : ['coin.clean', report.checks.length], ['coin.source']];
  return written(report);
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
