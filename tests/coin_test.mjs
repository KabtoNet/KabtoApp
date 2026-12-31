// The market of a coin: node tests/coin_test.mjs. The answer has the shape that DEX Screener gave on 31 December 2026.
import { strict as a } from 'node:assert';
import { findAddress, findMint, findToken } from '../app/js/address.js';
import { coinReport, mainPair, money, readCoin } from '../app/js/coin.js';
let n = 0; const ok = async (name, f) => { await f(); n++; console.log('ok   ', name); };
const MINT = 'pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn', NOW = 1798687500000, X = '0xa965a7468286dd7914bb5068f7092a973ca17777';
const pair = (more = {}) => ({ chainId: 'solana', dexId: 'pumpswap', baseToken: { address: MINT, name: 'Pump', symbol: 'PUMP' }, priceUsd: '0.0036', txns: { h1: { buys: 351, sells: 273 }, h24: { buys: 4445, sells: 4293 } }, volume: { h1: 236404, h24: 3367195 }, priceChange: { h1: -0.47, h24: 7.64 }, liquidity: { usd: 21939295 }, marketCap: 1265102264, pairCreatedAt: NOW - 40 * 864e5, info: { websites: [{ url: 'https://pump.fun' }], socials: [{ url: 'javascript:alert(1)' }] }, ...more });
const state = (r, id) => r.checks.find((c) => c.id === id)?.state, text = (r, id) => r.checks.find((c) => c.id === id)?.text;

await ok('addresses and links', () => {
  for (const t of [MINT, ` ${MINT} `, `https://pump.fun/coin/${MINT}`, `pump.fun/${MINT}`, `https://www.pump.fun/coin/${MINT}?tab=x`, `https://pump.fun/advanced/coin/${MINT}`]) a.equal(findMint(t), MINT, t);
  for (const t of ['', 'hello', 'What is this?', `buy ${MINT}`, `https://evil.example/coin/${MINT}`, `https://pump.fun.evil.example/coin/${MINT}`, 'a'.repeat(40), `${MINT}${MINT}`, 'Donaudampfschifffahrtsgesellschaftskap', X]) a.equal(findMint(t), null, t);
  a.equal(findToken(`https://flap.sh/xlayer/${X}`), X); a.equal(findToken(X), X); a.equal(findToken(MINT), MINT); a.equal(findToken(`https://flap.sh/bnb/${X}`), null); a.equal(findAddress(MINT), null);
});
await ok('a coin with a market', () => {
  const r = coinReport(MINT, [pair()], NOW); a.equal(r.name, 'Pump'); a.deepEqual(r.facts[0].slice(0, 2), ['Price', '$0.0036']); a.match(text(r, 'stage'), /PumpSwap/); a.equal(state(r, 'age'), 'note'); a.match(text(r, 'age'), /40 days/); a.equal(state(r, 'pool'), 'flag'); a.match(text(r, 'pool'), /1\.7%/);
  a.match(text(r, 'h1'), /351 buys and 273 sales/); a.ok(!text(r, 'links').includes('javascript')); a.equal(state(r, 'people'), 'unknown'); a.match(r.summary, /1 of \d+ checks/); JSON.stringify(r);
});
await ok('a wrong pool does not set the price', () => {
  const wild = pair({ dexId: 'meteora', priceUsd: '17.94', liquidity: { usd: 98406949 }, volume: { h24: 9e9 } }), all = [wild, pair(), pair({ dexId: 'orca', priceUsd: '0.0037' })], m = mainPair(all); a.equal(m.main.dexId, 'pumpswap'); a.equal(m.left, 1);
  const r = coinReport(MINT, all, NOW); a.equal(r.facts[0][1], '$0.0036'); a.match(text(r, 'odd'), /1 pool showed/);
});
await ok('a new coin on the curve that people leave', () => {
  const r = coinReport(MINT, [pair({ dexId: 'pumpfun', liquidity: undefined, marketCap: 7000, pairCreatedAt: NOW - 5 * 60_000, priceChange: { h1: -62 }, txns: { h1: { buys: 10, sells: 40 } } })], NOW);
  a.match(text(r, 'stage'), /still on the price curve/); a.equal(state(r, 'age'), 'flag'); a.match(text(r, 'age'), /5 minutes/); a.equal(state(r, 'pool'), 'unknown'); a.equal(state(r, 'h1'), 'flag'); a.match(text(r, 'h1'), /down 62\.0%/); a.match(text(r, 'h24'), /No trades/);
});
await ok('nothing known, and answers that make no sense', () => { for (const x of [[], null, {}, [null], [pair({ baseToken: { address: 'other' } })]]) { const r = coinReport(MINT, x, NOW); a.equal(r.checks.length, 1); a.equal(r.name, null); } coinReport(MINT, [pair({ priceUsd: null, txns: null, volume: null, liquidity: null, marketCap: null, pairCreatedAt: null, info: null, priceChange: null })], NOW); });
await ok('no advice in any sentence', () => { const all = JSON.stringify(coinReport(MINT, [pair()], NOW)); a.doesNotMatch(all, /you should|good time|bullish|recommend/i); });
await ok('money', () => a.deepEqual([null, 0, 0.00000725712, 0.0036, 12.345, 6560.4].map(money), ['unknown', '$0', '$0.000007257', '$0.0036', '$12.35', '$6,560']));
await ok('what the service can do wrong', async () => {
  const say = (body, status = 200) => { globalThis.fetch = async () => new Response(body, { status }); };
  say(JSON.stringify([pair()])); a.equal((await readCoin(MINT)).symbol, 'PUMP'); say('', 429); await a.rejects(readCoin(MINT), { kind: 'limit' }); say('', 500); await a.rejects(readCoin(MINT), { kind: 'server' }); say('<html>'); await a.rejects(readCoin(MINT), { kind: 'bad' });
  globalThis.fetch = async () => { throw new TypeError('x'); }; await a.rejects(readCoin(MINT), { kind: 'offline' }); await a.rejects(readCoin('hello'), { kind: 'address' });
});
console.log(`${n} tests passed`);
