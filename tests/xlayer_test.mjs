// A transaction or a wallet on X Layer: node tests/xlayer_test.mjs. A small chain stands in for the RPC.
import { strict as a } from 'node:assert';
import { readTransaction, readWallet } from '../app/js/xlayer-read.js';
import { findToken, findTx } from '../app/js/address.js';
let n = 0; const ok = async (name, f) => { await f(); n++; console.log('ok   ', name); };
const A = (c) => `0x${c.repeat(40)}`, H = `0x${'ab'.repeat(32)}`, [ANN, BOB, TOKEN, APP] = ['1', '2', '7', '9'].map(A), pad = (v) => BigInt(v).toString(16).padStart(64, '0'), say = (s) => `0x${pad(32)}${pad(s.length)}${Buffer.from(s).toString('hex').padEnd(64, '0')}`;
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', APPROVAL = '0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925', OKB = 10n ** 18n;
const log = (topic, from, to, v) => ({ address: TOKEN, topics: [topic, `0x${pad(from)}`, `0x${pad(to)}`], data: `0x${pad(v)}` });
function chain({ tx = {}, receipt = {}, code = '0x', none = false, broken = false, name = 'GOLD' } = {}) {
  const one = ({ id, method, params: [p] }) => {
    const r = (result) => ({ jsonrpc: '2.0', id, result });
    switch (method) {
      case 'eth_chainId': return r('0xc4');
      case 'eth_blockNumber': return r('0x64');
      case 'eth_getTransactionByHash': return broken ? { jsonrpc: '2.0', id, error: { code: -32000, message: 'busy' } } : r(none ? null : { from: ANN, to: BOB, value: '0x0', input: '0x', ...tx });
      case 'eth_getTransactionReceipt': return r(receipt && !none ? { status: '0x1', blockNumber: '0x60', gasUsed: '0x5208', effectiveGasPrice: '0x3b9aca00', logs: [], ...receipt } : null);
      case 'eth_getBlockByNumber': return r({ timestamp: '0x69000000' });
      case 'eth_getCode': return r(p === APP || p === TOKEN ? '0x6001' : code);
      case 'eth_getBalance': return r(`0x${(3n * OKB / 2n).toString(16)}`);
      case 'eth_getTransactionCount': return r('0x2a');
      default: return r(p.data === '0x95d89b41' ? say(name) : p.data === '0x313ce567' ? `0x${pad(6)}` : `0x${pad(p.to.startsWith('0x779') ? 5_000_000 : 0)}`);
    }
  };
  globalThis.fetch = async (_, { body }) => { const q = JSON.parse(body); return new Response(JSON.stringify(Array.isArray(q) ? q.map(one) : one(q))); };
}
const text = (r) => [r.summary, ...r.facts.flat(), ...r.checks.map((c) => `${c.title}: ${c.text}`)].join('\n');

await ok('finds a transaction, alone or in a link, and nothing else', () => {
  a.equal(findTx(H), H); a.equal(findTx(`https://www.okx.com/web3/explorer/xlayer/tx/${H}`), H); a.equal(findTx(`https://web3.okx.com/fr/explorer/x-layer/tx/${H}?a=1`), H); a.equal(findToken(`${H}`), H);
  for (const no of [ANN, `${H}0`, `look at ${H}`, `https://evil.com/xlayer/tx/${H}`, `https://etherscan.io/tx/${H}`, `https://www.okx.com/web3/explorer/eth/tx/${H}`]) a.equal(findTx(no), null, no);
});
await ok('OKB from one wallet to another', async () => { chain({ tx: { value: `0x${(2n * OKB).toString(16)}` } }); const r = await readTransaction(H), t = text(r); a.match(r.summary, /went through\. It sent 2 OKB/); a.match(t, /0\.000021 OKB/); a.match(t, new RegExp(ANN)); a.equal(r.block, 96); });
await ok('tokens moved, made and burned', async () => { chain({ tx: { to: APP, input: '0x1234' }, receipt: { logs: [log(TRANSFER, ANN, BOB, 2_500_000n), log(TRANSFER, 0, BOB, 1n), log(TRANSFER, ANN, '0xdead', 1_000_000n)] } }); const t = text(await readTransaction(H)); a.match(t, /Moved: 2\.5 of “GOLD”, from 0x1+ to 0x2+\./); a.match(t, /Made: /); a.match(t, /Burned: 1 of/); a.match(t, /moved tokens 3 times/); });
await ok('a permission without a limit is marked', async () => { chain({ tx: { to: TOKEN, input: '0x095ea7b3' }, receipt: { logs: [log(APPROVAL, ANN, APP, (1n << 256n) - 1n)] } }); const r = await readTransaction(H), c = r.checks.find((x) => x.title === 'Permission'); a.equal(c.state, 'flag'); a.match(c.text, /every “GOLD”, now and later, from 0x1+\. Take it back/); });
await ok('a small permission, and one taken back', async () => { chain({ receipt: { logs: [log(APPROVAL, ANN, APP, 3_000_000n), log(APPROVAL, ANN, APP, 0n)] } }); const [x, y] = (await readTransaction(H)).checks.filter((c) => c.title === 'Permission'); a.match(x.text, /may now take 3 of “GOLD”/); a.equal(x.state, 'note'); a.match(y.text, /no longer/); });
await ok('one that failed says so, and moved nothing', async () => { chain({ tx: { value: `0x${OKB.toString(16)}` }, receipt: { status: '0x0' } }); const r = await readTransaction(H); a.match(r.summary, /^It failed\.$/); a.equal(r.checks[0].state, 'flag'); });
await ok('unknown, waiting and broken are three different things', async () => {
  chain({ none: true }); a.match((await readTransaction(H)).summary, /does not know/);
  chain({ receipt: null }); a.match((await readTransaction(H)).summary, /waiting/);
  chain({ broken: true }); await a.rejects(readTransaction(H), /could not return/);
});
await ok('a name with hidden or turning letters is cleaned', async () => { chain({ name: 'A\u202eB\u200bC'.replace(/[^\x00-\x7f]/g, '\x07') , receipt: { logs: [log(TRANSFER, ANN, BOB, 1n)] } }); a.ok(!/[\x00-\x08]/.test(text(await readTransaction(H)))); });
await ok('a wallet: OKB, money tokens, and what is not known', async () => { chain(); const r = await readWallet(ANN); a.match(r.summary, /1\.5 OKB and 5 USDT0/); a.match(text(r), /Transactions sent\n42/); a.match(text(r), /may hold others/); });
await ok('a contract is no wallet; a wallet with a helper is', async () => { chain(); a.equal(await readWallet(APP), null); chain({ code: `0xef0100${'5'.repeat(40)}` }); a.match(text(await readWallet(ANN)), /EIP-7702/); });
await ok('it can be stopped', async () => { chain(); const c = new AbortController(); c.abort(); await a.rejects(readTransaction(H, { signal: c.signal })); });
console.log(`${n} tests passed`);
