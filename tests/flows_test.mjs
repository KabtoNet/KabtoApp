// Who bought and who sold a token on X Layer: node tests/flows_test.mjs. A small chain stands in for the RPC.
import { strict as a } from 'node:assert';
import { readFlows, reportWords, sums, tellFlows } from '../app/js/flows.js';
let n = 0; const ok = async (name, f) => { await f(); n++; console.log('ok   ', name); };
const A = (c) => `0x${c.repeat(40)}`, [ANN, BOB, CID, POOL, ROUTER, TAX] = ['1', '2', '3', 'b', 'c', 'd'].map(A), TOKEN = A('7'), WOKB = '0xe538905cf8410324e03A5A23C1c177a474D59b2b'.toLowerCase();
const hex = (v) => (v < 0n ? (1n << 256n) + v : v).toString(16).padStart(64, '0'), pad = (v) => `0x${hex(BigInt(v))}`, E18 = 10n ** 18n;
const T = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', S2 = '0xd78ad95fa46c994b6551d0da85fc275fe613ce37657fb8d5e3d130840159d822', S3 = '0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67';
let id = 0;
const move = (tx, from, to, v, block = 1000) => ({ address: TOKEN, topics: [T, pad(from), pad(to)], data: pad(BigInt(v) * E18), transactionHash: tx, logIndex: `0x${(id++).toString(16)}`, blockNumber: `0x${block.toString(16)}` });
const swap = (tx, tokenIn, okbIn, tokenOut, okbOut, block = 1000) => ({ address: POOL, topics: [S2, pad(ROUTER), pad(ROUTER)], data: `0x${[tokenIn, okbIn, tokenOut, okbOut].map((v) => hex(BigInt(v) * E18)).join('')}`, transactionHash: tx, logIndex: `0x${(id++).toString(16)}`, blockNumber: `0x${block.toString(16)}` });
const buy = (tx, who, v, okb, b) => [move(tx, POOL, ROUTER, v, b), move(tx, ROUTER, TAX, v / 50, b), move(tx, ROUTER, who, v - v / 50, b), swap(tx, 0, okb, v, 0, b)];
const sell = (tx, who, v, okb, b) => [move(tx, who, TAX, v / 50, b), move(tx, who, POOL, v - v / 50, b), swap(tx, v - v / 50, 0, 0, okb, b)];
const pools = new Map([[POOL, { quote: 'WOKB', first: true }]]);

await ok('a router comes out at zero, the person and the tax do not', () => {
  const r = sums(buy('0xa', ANN, 1000, 5), TOKEN, pools); a.equal(r.buys, 1); a.equal(r.sells, 0); a.equal(r.people.has(ROUTER), false); a.equal(r.people.get(ANN).bought, 980n * E18); a.equal(r.people.get(TAX).bought, 20n * E18);
});
await ok('sales, with the money the pool wrote down', () => { const r = sums(sell('0xb', BOB, 500, 2), TOKEN, pools), o = r.people.get(BOB); a.equal(o.sold, 500n * E18); a.equal(o.got.WOKB, 2n * E18); a.equal(r.money.WOKB.sold, 2n * E18); a.equal(r.sells, 1); });
await ok('a gift and the same log twice count for nothing', () => { const g = move('0xc', ANN, CID, 100), s = sell('0xd', BOB, 500, 2); const r = sums([g, ...s, ...s], TOKEN, pools); a.equal(r.people.has(CID), false); a.equal(r.people.get(BOB).sold, 500n * E18); });
await ok('a launchpad that fills the pool in the same transaction is no big seller', () => { const r = sums([move('0xf', ANN, POOL, 230_000), swap('0xf', 1000, 0, 0, 9)], TOKEN, pools); a.equal(r.people.get(ANN).sold, 1000n * E18); a.equal(r.people.get(ANN).got.WOKB, 9n * E18); });
await ok('a contract is never called the largest seller', () => { const row = (kind, share, own) => ({ address: A('9'), kind, share, own, amount: '5', got: '1 WOKB', paid: '', left: '0' }), t = tellFlows({ hours: 6, buys: 1, sells: 2, buyers: 1, sellers: 2, pools: 1, in: '', out: '', top: { buyers: [], sellers: [row('contract', 6000), row('contract', 900, true), row('wallet', 490)] } }); a.match(t.facts[1], /No single wallet .* made 4\.9%/); a.match(t.groups[0][1][1][2], /^The token itself, often its tax\. Sold 5/); });
await ok('a pool of version 3, where the token is the second one', () => {
  const data = `0x${[-3n * E18, 700n * E18, 1n, 1n, 1n].map(hex).join('')}`, r = sums([move('0xe', ANN, POOL, 700), { address: POOL, topics: [S3, pad(1), pad(2)], data, transactionHash: '0xe', logIndex: '0xffff' }], TOKEN, new Map([[POOL, { quote: 'WOKB', first: false }]]));
  a.equal(r.sells, 1); a.equal(r.people.get(ANN).got.WOKB, 3n * E18);
});

const list = [...buy('0x1', ANN, 1000, 5, 9900), ...buy('0x2', BOB, 4000, 20, 9000), ...sell('0x3', BOB, 3000, 12, 9950), ...sell('0x4', CID, 6000, 30, 9990), ...sell('0x5', CID, 100, 1, 100)];
function chain({ none = false, broken = 0 } = {}) {
  let left = broken; const seen = [];
  const one = ({ id: i, method, params: [p, q] }) => {
    const say = (result) => ({ jsonrpc: '2.0', id: i, result });
    if (method === 'eth_chainId') return say('0xc4'); if (method === 'eth_blockNumber') return say('0x2710');
    if (method === 'eth_getBlockByNumber') return say({ timestamp: `0x${(1_800_000_000 + Number(p)).toString(16)}` });
    if (method === 'eth_getCode') return say(p === TAX ? '0x6001' : '0x');
    if (method === 'eth_call') { const f = p.data.slice(0, 10); if (f === '0xe6a43905') return say(pad(!none && p.data.toLowerCase().includes(WOKB.slice(2)) ? POOL : 0)); if (f === '0x1698ee82') return say(pad(0)); if (f === '0x313ce567') return say(pad(18)); if (f === '0x70a08231') return say(pad(p.data.endsWith('3'.repeat(40)) ? 0 : 7n * E18)); return say('0x'); }
    const from = Number(p.fromBlock), to = Number(p.toBlock); seen.push([from, to]);
    if (to - from + 1 > 100) return { jsonrpc: '2.0', id: i, error: { code: -32000, message: 'range' } };
    if (left > 0 && to < 9900) { left--; return { jsonrpc: '2.0', id: i, error: { code: -32000, message: 'busy' } }; }
    return say(list.filter((l) => Number(l.blockNumber) >= from && Number(l.blockNumber) <= to));
  };
  globalThis.fetch = async (_, { body }) => { const q = JSON.parse(body); return new Response(JSON.stringify(Array.isArray(q) ? q.map(one) : one(q))); };
  return seen;
}
await ok('the last hour: who sold most, for how much, and what is left', async () => {
  const seen = chain(), f = await readFlows(TOKEN, 1), t = tellFlows(f); a.equal(f.buys, 2); a.equal(f.sells, 2); a.equal(f.in, '25 WOKB'); a.equal(f.out, '42 WOKB');
  a.equal(f.top.sellers[0].address, CID); a.equal(f.top.sellers[0].amount, '6,000'); a.equal(f.top.sellers[0].got, '30 WOKB'); a.match(t.groups[0][1][0][2], /Sold 6,000 for about 30 WOKB\. Holds none now\./);
  a.ok(f.top.sellers[0].share > 9000 || f.top.sellers[0].share > 5000); a.match(t.facts[1], /more than half/); a.ok(Math.min(...seen.map(([x]) => x)) >= 6400, 'not further back than an hour'); a.equal(f.top.buyers.find((r) => r.address === TAX).kind, 'contract'); JSON.stringify(f);
});
await ok('what one address bought and sold is set against each other', async () => { chain(); const f = await readFlows(TOKEN, 1), bob = [...f.top.buyers, ...f.top.sellers].find((r) => r.address === BOB); a.equal(bob.amount, '920'); });
await ok('further back finds the old sale too', async () => { chain(); a.equal((await readFlows(TOKEN, 24)).sells, 3); });
await ok('no pool is said, not guessed', async () => { chain({ none: true }); const f = await readFlows(TOKEN, 1); a.equal(f.none, true); a.match(tellFlows(f).line, /no pool/); });
await ok('a question that fails is asked again; a gap is never passed over', async () => { chain({ broken: 3 }); a.equal((await readFlows(TOKEN, 1)).sells, 2); chain({ broken: 9999 }); await a.rejects(readFlows(TOKEN, 1), /stopped answering/); });
await ok('it can be stopped', async () => { chain(); const c = new AbortController(); await a.rejects(readFlows(TOKEN, 24, { signal: c.signal, told: () => c.abort() })); });
await ok('a report as words to seal: short, with the block and the time', async () => {
  chain(); const flows = await readFlows(TOKEN, 1), r = { name: 'Gold', symbol: 'GLD', address: TOKEN, block: 10000, supply: '1,000', readAt: Date.UTC(2026, 11, 31, 15, 49), summary: 'None of the 15 checks was flagged.', checks: [{ id: 'burned', text: '54,041,284.29 tokens at 0x…dead, 5.40% of the supply. This does not count others.' }, { id: 'liquidity', text: 'x'.repeat(2000) }] };
  const w = reportWords(r, { flows }); a.ok(w.length <= 1000, w.length); a.match(w, /^Token report by Kabto: Gold \(GLD\)\n0x7+\nBlock 10,000, read 31 December 2026 at 15:49 UTC\n/); a.match(w, /54,041,284\.29 tokens at 0x…dead, 5\.40% of the supply\.\n/); a.match(w, /Not advice\.$/);
  a.ok(reportWords({ ...r, summary: 'y'.repeat(3000) }).length <= 1000);
});
console.log(`${n} tests passed`);
