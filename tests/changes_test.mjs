// What is different between two reports of one token: node tests/changes_test.mjs. A small chain stands in for the RPC.
import { strict as a } from 'node:assert';
import { readToken } from '../app/js/chain.js';
import { lastBefore, tellChanges } from '../app/js/token-changes.js';
let n = 0; const ok = async (name, f) => { await f(); n++; console.log('ok   ', name); };
const A = (c) => `0x${c.repeat(40)}`, [ANN, BOB, CODE, CODE2, POOL] = ['1', '2', '5', '6', 'b'].map(A), TOKEN = A('7'), WOKB = 'e538905cf8410324e03a5a23c1c177a474d59b2b', E18 = 10n ** 18n;
const pad = (v) => `0x${BigInt(v).toString(16).padStart(64, '0')}`, say = (s) => `${pad(32)}${pad(s.length).slice(2)}${Buffer.from(s).toString('hex').padEnd(64, '0')}`;
const IMPL = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
async function read({ block = 1000, supply = 1000n * E18, owner = ANN, dead = 0n, okb = 50n * E18, impl = 0, code = '0x6001', name = 'Gold', broken = '' } = {}) {
  const one = ({ id, method, params: [p, q] }) => {
    const r = (result) => ({ jsonrpc: '2.0', id, result }), d = p?.data ?? '', no = { jsonrpc: '2.0', id, error: { code: -32000, message: 'busy' } };
    if (broken && d.startsWith(broken)) return no;
    switch (method) {
      case 'eth_chainId': return r('0xc4'); case 'eth_blockNumber': return r(`0x${block.toString(16)}`); case 'eth_getLogs': return r([]);
      case 'eth_getBlockByNumber': return r({ timestamp: `0x${Math.floor(Date.now() / 1000).toString(16)}` });
      case 'eth_getCode': return r(p === TOKEN ? '0x6001' : p === CODE || p === CODE2 ? code : '0x'); case 'eth_getStorageAt': return r(q === IMPL ? pad(impl) : pad(0));
    }
    switch (d.slice(0, 10)) {
      case '0x06fdde03': return r(say(name)); case '0x95d89b41': return r(say('GLD')); case '0x313ce567': return r(pad(18)); case '0x18160ddd': return r(pad(supply)); case '0x8da5cb5b': return r(pad(owner)); case '0x893d20e8': return r('0x');
      case '0x70a08231': return r(pad(d.endsWith('dead') ? dead : 0)); case '0xe6a43905': return r(pad(d.toLowerCase().includes(WOKB) ? POOL : 0)); case '0x0902f1ac': return r(`${pad(77n * E18)}${pad(okb).slice(2)}${pad(1).slice(2)}`);
      default: return r(pad(0));
    }
  };
  globalThis.fetch = async (_, { body }) => { const q = JSON.parse(body); return new Response(JSON.stringify(Array.isArray(q) ? q.map(one) : one(q))); };
  return JSON.parse(JSON.stringify(await readToken(TOKEN)));
}
const told = (then, now, holders) => { const t = tellChanges(lastBefore([{ report: then, ...(then.h ? { holders: then.h } : {}) }], now), now, holders); return { ...t, all: [t.line, ...t.rows.flat(), ...t.facts].join('\n') }; };

await ok('the same token twice: nothing is different, with both blocks', async () => { const t = told(await read(), await read({ block: 2000 })); a.equal(t.rows.length, 0); a.match(t.line, /at block 1,000\. This one is from block 2,000\. Nothing that could be compared is different/); a.match(t.facts[0], /Supply, Owner, Burn addresses, Liquidity, Marks/); });
await ok('supply, owner, burn, liquidity and the code behind it', async () => {
  const t = told(await read({ impl: CODE }), await read({ block: 2000, supply: 1500n * E18, owner: 0, dead: 25n * E18, okb: 10n * E18, impl: CODE2 }));
  a.match(t.all, /It was 1,000 tokens and is 1,500 tokens \(up 50\.00%\)/); a.match(t.all, new RegExp(`It was ${ANN}\\. Now it is the zero address, so given up`)); a.match(t.all, /They held 0 tokens and hold 25 tokens\./); a.match(t.all, /50 WOKB before, 10 WOKB now \(down 80\.00%\)\. Trades move this too/); a.match(t.all, new RegExp(`${CODE2} instead of ${CODE}`)); a.match(t.all, /Marked before and not now: Owner/);
});
await ok('a new mark is said, and what had no answer is no change', async () => {
  const t = told(await read({ impl: CODE }), await read({ block: 2000, impl: CODE, code: '0x6340c10f19' })); a.match(t.all, /Marked now and not before: Minting/);
  const u = told(await read(), await read({ block: 2000, broken: '0x8da5cb5b' })); a.ok(!u.rows.some(([x]) => x === 'Owner'), u.all); a.match(u.all, /Not compared.*Owner/); const v = told(await read(), await read({ block: 2000, broken: '0xe6a43905' })); a.ok(!v.rows.some(([x]) => x === 'Liquidity')); a.match(v.all, /Not compared.*Liquidity/);
});
await ok('the holders, when they were counted both times', async () => {
  const h = (holders, share, block, more) => ({ complete: true, holders, block, wrong: 0, wallets: { n: 10, share }, ...more }), then = { ...await read(), h: h(100, 5000, 1001) }, now = await read({ block: 2000 });
  a.match(told(then, now).all, /Press Who holds it to compare/); a.match(told(then, now, h(140, 4000, 2000)).all, /100 addresses held it at block 1,001, 140 do now\. The largest wallets held 50\.00% of the supply and hold 40\.00%/); a.doesNotMatch(told(then, now, h(140, 4000, 2000, { wrong: 1 })).all, /140 do now/);
});
await ok('only an older report of the same token on the same chain counts, and the newest of them', async () => {
  const now = await read({ block: 3000 }), one = await read(), two = await read({ block: 2000 }), of = (...l) => lastBefore(l.map((report) => ({ report })), now);
  a.equal(of(two, one).block, 2000); a.equal(of(now), null); a.equal(of(await read({ block: 4000 })), null); a.equal(of({ ...one, address: ANN }), null); a.equal(of({ ...one, chainId: 1 }), null); a.equal(of({ ...one, kind: 'wallet' }), null); a.equal(lastBefore([{ report: undefined }, {}, null].filter(Boolean), now), null); a.equal(JSON.stringify(of(one)).includes('This does not'), false);
});
await ok('a report from an older version, which kept only sentences', async () => {
  const old = await read(); for (const k of ['rawSupply', 'rawBurned', 'owner', 'runs', 'pooled']) delete old[k]; const t = told(old, await read({ block: 2000, owner: BOB, supply: 900n * E18 })); a.match(t.all, /It was 1,000 and is 900\./); a.match(t.all, new RegExp(`It was ${ANN}\\. Now it is ${BOB}`)); a.match(t.all, /Not compared.*Burn addresses, Liquidity/);
});
console.log(`${n} tests passed`);
