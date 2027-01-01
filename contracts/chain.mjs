// node contracts/chain.mjs PORT [empty]    a small X Layer for tests: the real contract at its real address, in a real EVM, over JSON-RPC.
// For the prize: test_token puts a stand-in for $KABTO at the real address of the token (needs solc), test_give gives somebody some of it,
// test_clock sets the time, and test_trust makes the check of ML-DSA say yes to one made up signature, because nobody can make a real one.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const M = process.env.KABTO_MODULES, get = async (n) => import(M ? pathToFileURL(createRequire(`${M}/x.js`).resolve(n)).href : n);
const { createEVM } = await get('@ethereumjs/evm'), { createCustomCommon, Mainnet, Hardfork } = await get('@ethereumjs/common'), { createAddressFromString, hexToBytes, bytesToHex, createAccount } = await get('@ethereumjs/util');
const ml = await get('xlayer-pqc/ml-dsa'), slh = await get('xlayer-pqc/slh-dsa');
const J = JSON.parse(readFileSync(new URL('KabtoSeal.json', import.meta.url), 'utf8'));
const CONTRACT = readFileSync(new URL('../app/js/seal.js', import.meta.url), 'utf8').match(/CONTRACT = '(0x[0-9a-fA-F]{40})'/)[1];
const A = (s) => createAddressFromString(s.toLowerCase()), word = (n) => { const b = new Uint8Array(32); b[31] = n; return b; }, yes = (ok) => ({ executionGasUsed: 9006n, returnValue: on ? word(ok ? 1 : 0) : new Uint8Array() });
let trust = null, moved = 0; const clock = () => Math.floor(Date.now() / 1000) + moved; // trust: one input of the check, or 'next' for the next one
let on = true; // X Layer can switch its two checks off: test_checks does it here
const PROXY = '0x4e59b44847b379578588920ca78fbf26c0b4956c', PROXY_CODE = '0x7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffe03601600081602082378035828234f58015156039578182fd5b8082525050506014600cf3';
const evm = await createEVM({ common: createCustomCommon({ chainId: 196 }, Mainnet, { hardfork: Hardfork.Shanghai }), customPrecompiles: [
  { address: A('0x786c617965720000000000000000000000000100'), function: ({ data }) => { if (trust === 'next' && data.length === 5293) trust = bytesToHex(data); if (trust && trust === bytesToHex(data)) return yes(true); try { return yes(ml.verifyInput(data)); } catch { return yes(false); } } },
  { address: A('0x786c617965720000000000000000000000000101'), function: ({ data }) => { try { return yes(slh.verifyInput(data)); } catch { return yes(false); } } }] });
const BASE = 79_300_000n, T0 = Math.floor(Date.now() / 1000), times = new Map(), logs = []; let height = BASE, most = Infinity; // most: how many blocks one question for events may cover
const receipts = new Map(), sent = new Map(), coins = new Map();
const block = () => ({ header: { number: height, timestamp: BigInt(clock()), coinbase: A(`0x${'0'.repeat(40)}`), difficulty: 0n, prevRandao: new Uint8Array(32), gasLimit: 200_000_000n, baseFeePerGas: 0n, getBlobGasPrice: () => 1n } });
await evm.stateManager.putAccount(A(PROXY), createAccount({ nonce: 1n })); await evm.stateManager.putCode(A(PROXY), hexToBytes(PROXY_CODE));
const run = async (t, keep) => {
  const caller = A(t.from ?? `0x${'22'.repeat(20)}`); if (!keep) await evm.stateManager.checkpoint();
  const r = await evm.runCall({ caller, to: t.to ? A(t.to) : undefined, data: hexToBytes(t.data ?? '0x'), value: BigInt(t.value ?? 0), skipBalance: true, gasLimit: 50_000_000n, block: block() }); if (!keep) await evm.stateManager.revert();
  return r;
};
// The stand-in for $KABTO, with the two calls that the contract of the prize makes, and one that makes tokens from nothing.
const TOKEN = readFileSync(new URL('../app/js/prize-call.js', import.meta.url), 'utf8').match(/TOKEN = '(0x[0-9a-f]{40})'/)[1]; let GIVE = '';
const standIn = async () => {
  const solc = createRequire(M ? `${M}/x.js` : import.meta.url)('solc'), content = 'pragma solidity 0.8.30; contract T { event Transfer(address indexed a,address indexed b,uint n); mapping(address=>uint) public balanceOf; function give(address a,uint n) external { balanceOf[a]+=n; } function transfer(address to,uint n) external returns(bool){ balanceOf[msg.sender]-=n; balanceOf[to]+=n; emit Transfer(msg.sender,to,n); return true; } }';
  const c = JSON.parse(solc.compile(JSON.stringify({ language: 'Solidity', sources: { t: { content } }, settings: { evmVersion: 'paris', outputSelection: { '*': { '*': ['evm.deployedBytecode.object', 'evm.methodIdentifiers'] } } } }))).contracts.t.T.evm;
  GIVE = c.methodIdentifiers['give(address,uint256)']; return `0x${c.deployedBytecode.object}`;
};
const USDT = '0x779ded0c9e1022225f8e0630b35a9b54be713736', usdt = async () => {
  const solc = createRequire(M ? `${M}/x.js` : import.meta.url)('solc'), content = 'pragma solidity 0.8.30; contract T { mapping(address=>uint) public balanceOf; mapping(address=>mapping(address=>uint)) public allowance; function give(address a,uint n) external { balanceOf[a]+=n; } function approve(address a,uint n) external returns(bool){ allowance[msg.sender][a]=n; return true; } function transferFrom(address f,address t,uint n) external returns(bool){ allowance[f][msg.sender]-=n; balanceOf[f]-=n; balanceOf[t]+=n; return true; } }';
  const c = JSON.parse(solc.compile(JSON.stringify({ language: 'Solidity', sources: { t: { content } }, settings: { evmVersion: 'paris', outputSelection: { '*': { '*': ['evm.deployedBytecode.object', 'evm.methodIdentifiers'] } } } }))).contracts.t.T.evm;
  return { give: c.methodIdentifiers['give(address,uint256)'], code: `0x${c.deployedBytecode.object}` };
};
const does = {
  eth_chainId: () => '0xc4', eth_blockNumber: () => `0x${height.toString(16)}`,
  eth_getCode: async ([a]) => bytesToHex(await evm.stateManager.getCode(A(a))),
  eth_call: async ([t]) => { const r = await run(t, false); if (r.execResult.exceptionError) throw new Error(`execution reverted: ${bytesToHex(r.execResult.returnValue)}`); return bytesToHex(r.execResult.returnValue); },
  // Only here: a test wallet has nothing to sign with, so the chain takes its word.
  eth_sendTransaction: async ([t]) => { height++; const r = await run(t, true), hash = `0x${height.toString(16).padStart(64, '0')}`; times.set(height, clock()); const before = logs.length; for (const [i, [at, topics, d]] of (r.execResult.exceptionError ? [] : r.execResult.logs ?? []).entries()) logs.push({ address: bytesToHex(at), topics: topics.map((x) => bytesToHex(x)), data: bytesToHex(d), blockNumber: `0x${height.toString(16)}`, transactionHash: hash, logIndex: `0x${i.toString(16)}`, removed: false }); sent.set(hash, { hash, from: t.from, to: t.to, input: t.data, value: '0x0' }); receipts.set(hash, { status: r.execResult.exceptionError ? '0x0' : '0x1', transactionHash: hash, contractAddress: r.createdAddress?.toString() ?? null, logs: logs.slice(before), gasUsed: `0x${r.execResult.executionGasUsed.toString(16)}` }); return hash; },
  eth_getTransactionByHash: ([h]) => sent.get(h) ?? null,
  // One block a second before the start of this chain.
  eth_getBlockByNumber: ([n]) => { const h = n === 'latest' ? height : BigInt(n); return h > height ? null : { number: `0x${h.toString(16)}`, timestamp: `0x${(n === 'latest' && moved ? clock() : times.get(h) ?? T0 - Number(BASE > h ? BASE - h : 0n)).toString(16)}` }; },
  eth_getLogs: ([q]) => { const a = BigInt(q.fromBlock), b = BigInt(q.toBlock); if (Number(b - a) >= most) throw new Error('block range is too large'); return logs.filter((l) => BigInt(l.blockNumber) >= a && BigInt(l.blockNumber) <= b && l.address === q.address.toLowerCase() && (!q.topics?.[0] || [q.topics[0]].flat().includes(l.topics[0]))); },
  test_clock: ([t]) => { moved = t - Math.floor(Date.now() / 1000); height++; times.set(height, t); return true; },
  test_trust: ([input]) => { trust = input?.toLowerCase() ?? null; return true; },
  test_token: async () => { await evm.stateManager.putCode(A(TOKEN), hexToBytes(await standIn())); return true; },
  test_give: async ([to, amount]) => { const r = await run({ to: TOKEN, data: `0x${GIVE}${to.slice(2).toLowerCase().padStart(64, '0')}${amount.slice(2).padStart(64, '0')}` }, true); return !r.execResult.exceptionError; },
  // A stand-in for USDT at its real address, and the market at its own.
  test_usdt: async ([to, amount]) => { const c = await usdt(); await evm.stateManager.putCode(A(USDT), hexToBytes(c.code)); const r = await run({ to: USDT, data: `0x${c.give}${to.slice(2).toLowerCase().padStart(64, '0')}${amount.slice(2).padStart(64, '0')}` }, true); return !r.execResult.exceptionError; },
  test_market: async () => { const m = JSON.parse(readFileSync(new URL('../app/market-contract.json', import.meta.url), 'utf8')); await does.eth_sendTransaction([{ to: PROXY, data: `0x${'0'.repeat(64)}${m.bytecode.slice(2)}` }]); return (await does.eth_getCode([m.address])) === m.deployed; },
  test_coins: async ([a]) => `0x${((await evm.stateManager.getAccount(A(a)))?.balance ?? 0n).toString(16)}`,
  test_logs: ([n]) => { most = n ?? Infinity; return true; },
  eth_gasPrice: () => '0x1312d00', // 0.02 gwei, made up for the tests
  // The work, and the data at the price of EIP-7623, whichever is more.
  eth_estimateGas: async ([t]) => { const r = await run(t, false); if (r.execResult.exceptionError) throw new Error('execution reverted'); const d = hexToBytes(t.data ?? '0x'), n = d.reduce((a, b) => a + (b ? 4 : 1), 0); return `0x${(21000n + BigInt(Math.max(n * 10, n * 4 + Number(r.execResult.executionGasUsed)))).toString(16)}`; },
  eth_getBalance: ([a]) => coins.get(a.toLowerCase()) ?? '0xde0b6b3a7640000',
  test_balance: ([a, wei]) => { coins.set(a.toLowerCase(), wei); return true; },
  test_checks: ([v]) => { on = v; return on; },
  eth_getTransactionReceipt: ([h]) => receipts.get(h) ?? null,
};
createServer((q, a) => {
  let body = ''; const heads = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
  q.on('data', (d) => { body += d; }); q.on('end', async () => {
    if (q.method !== 'POST') { a.writeHead(204, heads); a.end(); return; }
    const o = JSON.parse(body); let r; try { if (!does[o.method]) throw new Error('unknown method'); r = { result: await does[o.method](o.params ?? []) }; } catch (e) { r = { error: { code: 3, message: e.message } }; }
    a.writeHead(200, heads); a.end(JSON.stringify({ jsonrpc: '2.0', id: o.id, ...r }));
  });
}).listen(Number(process.argv[2] ?? 8545), '127.0.0.1', () => {
  if (process.argv[3] === 'empty') { console.log('ready', CONTRACT, 'not there yet'); return; }
  does.eth_sendTransaction([{ to: PROXY, data: `0x${'0'.repeat(64)}${J.bytecode.slice(2)}` }]).then(async () => console.log('ready', CONTRACT, (await does.eth_getCode([CONTRACT])) === J.deployedBytecode ? 'the contract is where the app looks for it' : 'WRONG ADDRESS'));
});
