// Who holds a token: node tests/holders_test.mjs. A small chain stands in for the RPC.
import { strict as a } from 'node:assert';
import { ledger, look, readHolders, tell } from '../app/js/holders.js';
let n = 0; const ok = async (name, f) => { await f(); n++; console.log('ok   ', name); };
const A = (c) => `0x${c.repeat(40)}`, ZERO = A('0'), DEAD = '0x000000000000000000000000000000000000dead', TOKEN = A('7');
const [CURVE, ANN, BOB, CID] = ['c', '1', '2', '3'].map(A), EVENT = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const moves = [[1000, ZERO, CURVE, 1000n], [1005, CURVE, ANN, 100n], [1010, CURVE, BOB, 50n], [1400, BOB, CID, 50n], [1700, ANN, DEAD, 40n]];
const pad = (v) => `0x${BigInt(v).toString(16).padStart(64, '0')}`;

function chain({ head = 3000, most = 100, lie = false, fail = 0, list = moves, pool = '', dumb = '', supply = 1000n } = {}) {
  let left = fail, asked = 0;
  const one = ({ id, method, params: [p, q] }) => {
    const say = (result) => ({ jsonrpc: '2.0', id, result }), no = { jsonrpc: '2.0', id, error: { code: -32000, message: 'range too large' } };
    if (method === 'eth_chainId') return say('0xc4');
    if (method === 'eth_blockNumber') return say(`0x${head.toString(16)}`);
    if (method === 'eth_getCode') return p === dumb ? no : say(p === CURVE || p === pool || p === TOKEN ? '0x6001' : '0x');
    if (method === 'eth_call') {
      if (p.data === '0x18160ddd') return say(pad(supply));
      if (p.data === '0x0dfe1681' || p.data === '0xd21220a7') return p.to === pool ? say(pad(p.data === '0x0dfe1681' ? TOKEN : A('e'))) : { jsonrpc: '2.0', id, error: { code: 3, message: 'execution reverted' } };
      const who = `0x${p.data.slice(-40)}`; return say(pad(list.reduce((s, [, f, t, v]) => s + (t === who ? v : 0n) - (f === who ? v : 0n), 0n) + (lie && who === ANN ? 5n : 0n)));
    }
    const [from, to] = [Number(p.fromBlock), Number(p.toBlock)]; asked++;
    if (to - from + 1 > most) return no;
    if (left > 0 && to < head - most) { left--; return no; }
    return say(list.flatMap(([b, f, t, v], i) => (b >= from && b <= to ? [{ address: TOKEN, topics: [EVENT, pad(f), pad(t)], data: pad(v), blockNumber: `0x${b.toString(16)}`, transactionHash: `0x${i}`, logIndex: '0x0' }] : [])));
  };
  globalThis.fetch = async (_, { body }) => { const q = JSON.parse(body); return new Response(JSON.stringify(Array.isArray(q) ? q.map(one) : one(q))); };
  return () => asked;
}

await ok('adds up every transfer, and stops at the first token', async () => {
  const asked = chain(), h = await readHolders(TOKEN);
  a.equal(h.complete, true); a.equal(h.transfers, 5); a.equal(h.holders, 3); a.equal(h.gone, 1); a.equal(h.wrong, 0); a.ok(asked() < 40);
  a.deepEqual(h.top.map((r) => [r.address, r.kind, r.share]), [[CURVE, 'contract', 8500], [ANN, 'wallet', 600], [CID, 'wallet', 500], [DEAD, 'burn', 400]]);
  a.deepEqual(h.wallets, { n: 2, share: 1100 }); a.deepEqual(h.early, { all: 2, kept: 1, share: 600 }); JSON.stringify(h);
  const t = tell(h); a.match(t.line, /3 addresses hold it/); a.match(t.facts[0], /2 largest wallets hold 11\.00%/); a.match(t.facts[1], /1 address had/); a.equal(t.rows[0][1], 'Contract');
});
await ok('a contract whose balances differ from its transfers is named', async () => { chain({ lie: true }); const h = await readHolders(TOKEN); a.equal(h.wrong, 1); a.match(tell(h).facts[0], /Do not trust/); });
await ok('an old token gets no half list', async () => { chain({ head: 90_000 }); const h = await readHolders(TOKEN, { most: 5000 }); a.equal(h.complete, false); a.equal(h.top, undefined); a.match(tell(h).line, /half a list would be wrong/); });
await ok('a question that fails is asked again; a gap is never passed over', async () => { chain({ fail: 3 }); a.equal((await readHolders(TOKEN)).holders, 3); chain({ fail: 999 }); await a.rejects(readHolders(TOKEN), /stopped answering/); });
await ok('it can be stopped', async () => { chain({ head: 90_000 }); const c = new AbortController(); await a.rejects(readHolders(TOKEN, { signal: c.signal, told: () => c.abort() })); });
await ok('the same transfer counts once, and missing ones are noticed', () => { const b = ledger(), t = { from: ZERO, to: ANN, amount: 10n, block: 1, id: 'x' }; b.add(t); b.add(t); a.equal(b.count, 1); a.ok(b.matches(10n)); b.add({ from: BOB, to: ANN, amount: 1n, block: 2, id: 'y' }); a.equal(b.matches(10n), false); a.equal(look(b, 10n).holders, 1); });
await ok('a pool and the token itself are named, and a large contract that is neither is said beside the wallets', async () => {
  const POOL = A('b'); chain({ pool: POOL, list: [[1000, ZERO, CURVE, 1000n], [1005, CURVE, POOL, 300n], [1006, CURVE, TOKEN, 50n], [1007, CURVE, ANN, 50n]] }); const h = await readHolders(TOKEN), t = tell(h);
  a.deepEqual(h.top.map((r) => r.kind), ['contract', 'pool', 'wallet', 'own']); a.equal(h.contract, 6000); a.match(t.facts.join(' '), /holds 60\.00%\. It can be .* smart wallet/);
  chain({ pool: CURVE }); a.doesNotMatch(tell(await readHolders(TOKEN)).facts.join(' '), /largest contract/);
});
await ok('a large holder that could not be checked is said, not left out', async () => { chain({ dumb: ANN }); const h = await readHolders(TOKEN); a.equal(h.unsure, 1); a.match(tell(h).facts.join(' '), /1 large address could not be checked/); });
await ok('new tokens that happen to be as many as the supply do not hide the older holders', async () => {
  // Bob had 500 all along. Later 700 were made for Ann, and she burned 500: the supply is 700 again, and Bob is still there.
  const list = [[100, ZERO, BOB, 500n], [2900, ZERO, ANN, 700n], [2950, ANN, ZERO, 500n]];
  chain({ list, supply: 700n }); const old = globalThis.fetch; globalThis.fetch = async (u, o) => { const q = [].concat(JSON.parse(o.body)), r = await (await old(u, o)).json(); const fix = (x) => { const c = q.find((y) => y.id === x.id); if (c?.params?.[0]?.data === `0x70a08231${'0'.repeat(64)}`) x.result = pad(0n); return x; }; return new Response(JSON.stringify(Array.isArray(r) ? r.map(fix) : fix(r))); };
  const h = await readHolders(TOKEN); a.equal(h.complete, true); a.equal(h.holders, 2); a.equal(h.top[0].address, BOB);
});
console.log(`${n} tests passed`);
