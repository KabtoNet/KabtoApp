// node contracts/prize_test.mjs    the prize contract in a real EVM. Packages: see README.md.
// Nobody can forge a signature, so the way of a winner is tried with a check that says yes to one made up signature.
import { readFileSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const M = process.env.KABTO_MODULES, req = createRequire(M ? `${M}/x.js` : import.meta.url), get = async (n) => import(M ? pathToFileURL(req.resolve(n)).href : n);
const { createEVM } = await get('@ethereumjs/evm'), { createCustomCommon, Mainnet, Hardfork } = await get('@ethereumjs/common'), { createAddressFromString: A, hexToBytes, bytesToHex } = await get('@ethereumjs/util');
const ml = await get('xlayer-pqc/ml-dsa'), solc = req('solc');
const J = JSON.parse(readFileSync(new URL('../app/prize-contract.json', import.meta.url), 'utf8')), TOKEN = '0xa965a7468286dd7914bb5068f7092a973ca17777', END = 1_799_280_000, DEAD = `0x${'0'.repeat(36)}dead`;
const sha = (...p) => createHash('sha256').update(Buffer.concat(p.map((x) => Buffer.from(x)))).digest();
let bad = 0; const check = (ok, what) => { bad += !ok; console.log(ok ? 'ok   ' : 'FAIL ', what); };
// A stand-in for $KABTO. mode 1: transfer answers false. 2: a tax of 1%. 3: transfer calls claim and burn again.
const src = `pragma solidity 0.8.30; contract T { mapping(address=>uint) public balanceOf; uint public mode; function give(address a,uint n) external { balanceOf[a]+=n; } function set(uint m) external { mode=m; }
 function transfer(address to,uint n) external returns(bool){ if(mode==1) return false; require(balanceOf[msg.sender]>=n); if(mode==3){ (bool ok,) = msg.sender.call(abi.encodeWithSignature("burn()")); require(!ok || balanceOf[msg.sender]==0, "twice"); } balanceOf[msg.sender]-=n; balanceOf[to]+= mode==2 ? n-n/100 : n; return true; } }`;
const t = JSON.parse(solc.compile(JSON.stringify({ language: 'Solidity', sources: { t: { content: src } }, settings: { evmVersion: 'paris', outputSelection: { '*': { '*': ['evm.deployedBytecode.object', 'evm.methodIdentifiers'] } } } }))).contracts.t.T.evm;
let trust = null, on = true, asked = null;
const word = (n) => hexToBytes(`0x${BigInt(n).toString(16).padStart(64, '0')}`), addr = (a) => hexToBytes(`0x${a.slice(2).padStart(64, '0')}`);
const evm = await createEVM({ common: createCustomCommon({ chainId: 196 }, Mainnet, { hardfork: Hardfork.Shanghai }), customPrecompiles: [{ address: A('0x786c617965720000000000000000000000000100'), function: ({ data }) => {
  asked = Buffer.from(data); if (!on) return { executionGasUsed: 9006n, returnValue: new Uint8Array() };
  let good = false; try { good = ml.verifyInput(data); } catch { /* not a signature */ } if (trust && asked.equals(trust)) good = true;
  return { executionGasUsed: 9006n, returnValue: word(good ? 1 : 0) };
} }] });
let now = END - 1000; const me = A(`0x${'11'.repeat(20)}`), W = `0x${'ab'.repeat(20)}`;
const block = () => ({ header: { number: 1n, timestamp: BigInt(now), coinbase: A(`0x${'0'.repeat(40)}`), difficulty: 0n, prevRandao: new Uint8Array(32), gasLimit: 200_000_000n, baseFeePerGas: 0n, getBlobGasPrice: () => 0n } });
const made = await evm.runCall({ caller: me, data: hexToBytes(J.bytecode), gasLimit: 30_000_000n, block: block() }), prize = made.createdAddress; check(!made.execResult.exceptionError, `made for ${made.execResult.executionGasUsed} gas`);
check(bytesToHex(await evm.stateManager.getCode(prize)) === J.deployed, 'the code on the chain is the one of the build');
await evm.stateManager.putCode(A(TOKEN), hexToBytes(`0x${t.deployedBytecode.object}`));
const run = async (to, sel, value, ...args) => { const r = await evm.runCall({ caller: me, to, value, data: new Uint8Array(Buffer.concat([Buffer.from(sel, 'hex'), ...args])), gasLimit: 30_000_000n, block: block() }); return { ok: !r.execResult.exceptionError, out: r.execResult.returnValue, gas: r.execResult.executionGasUsed, why: bytesToHex(r.execResult.returnValue).slice(0, 10) }; };
const P = (name, ...a) => run(prize, J.selectors[name], 0n, ...a), K = (name, ...a) => run(A(TOKEN), t.methodIdentifiers[name], 0n, ...a), has = async (a) => BigInt(bytesToHex((await K('balanceOf(address)', addr(a))).out));
const signed = (sig) => [word(64), word(sig.length), sig, new Uint8Array((32 - (sig.length % 32)) % 32)], claim = (w, sig) => P('claim(address,bytes)', addr(w), ...signed(sig)), ten = 10_000_000n * 10n ** 18n;
const err = async (n) => `0x${Buffer.from((await get('@noble/hashes/sha3.js')).keccak_256(new TextEncoder().encode(`${n}()`))).toString('hex').slice(0, 8)}`, E = {}; for (const n of ['TooLate', 'TooEarly', 'BadLength', 'BadSignature', 'NoAnswer', 'Nothing', 'NotMoved']) E[n] = await err(n);

const WORDS = 'Kabto: try to break it. Nobody knows the key to these words.', key = Buffer.concat(Array.from({ length: 61 }, (_, i) => sha(Buffer.from(WORDS), Buffer.from([i])))), k = (await P('key()')).out;
check(key.length === 1952 && Buffer.from(k.slice(64, 64 + 1952)).equals(key), 'the key is 61 hashes of public words, and anybody can work it out');
const msg = (w) => sha(Buffer.from('Kabto prize v1\n'), word(196), prize.bytes, hexToBytes(w)); check(Buffer.from((await P('message(address)', addr(W))).out).equals(msg(W)), 'the message names the chain, the contract and the winner');
await K('give(address,uint256)', addr(prize.toString()), word(ten)); check(await has(prize.toString()) === ten, '10,000,000 tokens lie there');
const fake = randomBytes(3309);
check((await claim(W, fake)).why === E.BadSignature, 'a made up signature is refused'); check(asked.length === 1952 + 3309 + 32 && asked.subarray(0, 1952).equals(key) && asked.subarray(-32).equals(msg(W)), 'X Layer is asked with key, signature and message, in this order');
const own = ml.keygenFromSeed(new Uint8Array(32).fill(7)), mine = ml.sign ? ml.sign(own.secretKey, msg(W)) : null;
if (mine?.length === 3309) check((await claim(W, mine)).why === E.BadSignature, 'a real signature with another key is refused');
let none = true; for (let i = 0; i < 40; i++) { const s = Buffer.from(mine ?? fake); s[(i * 83) % 3309] ^= 1 << (i % 8); none &&= (await claim(W, s)).why === E.BadSignature; } check(none, '40 changed signatures are refused');
check((await claim(W, new Uint8Array(3309))).why === E.BadSignature, 'only zeros: refused'); for (const n of [0, 1, 3308, 3310]) check((await claim(W, new Uint8Array(n))).why === E.BadLength, `a signature of ${n} bytes: refused`);
check((await P('burn()')).why === E.TooEarly, 'no burn before the end'); check(!(await run(prize, '', 1n)).ok && !(await run(prize, 'deadbeef', 0n)).ok, 'no money goes in, and there is no other door');
on = false; check((await claim(W, fake)).why === E.NoAnswer, 'the chain does not check: no answer, and nothing moves'); on = true; check(await has(prize.toString()) === ten, 'all of it is still there');

trust = Buffer.concat([key, fake, msg(W)]); check((await P('check(address,bytes)', addr(W), ...signed(fake))).out.at(-1) === 1, 'the made up check now says yes to one signature');
check((await claim(`0x${'cd'.repeat(20)}`, fake)).why === E.BadSignature, 'somebody else cannot use it for another address');
const save = async (f) => { await evm.stateManager.checkpoint(); await f(); await evm.stateManager.revert(); };
await save(async () => { const r = await claim(W, fake); check(r.ok && await has(W) === ten && await has(prize.toString()) === 0n, `the winner gets everything, for ${r.gas} gas`); check((await claim(W, fake)).why === E.Nothing, 'a second time: nothing left'); });
await save(async () => { await K('set(uint256)', word(1)); check((await claim(W, fake)).why === E.NotMoved && await has(prize.toString()) === ten, 'a token that answers no: nothing is called won'); });
await save(async () => { await K('set(uint256)', word(2)); check((await claim(W, fake)).ok && await has(W) === ten - ten / 100n, 'a token with a tax: the rest arrives'); });
now = END - 1; await save(async () => check((await claim(W, fake)).ok, 'one second before the end it still counts'));
now = END; check((await claim(W, fake)).why === E.TooLate, 'at the end: too late');
await save(async () => { await K('set(uint256)', word(3)); check((await P('burn()')).ok === false || await has(DEAD) === ten, 'a token that calls back moves nothing twice'); });
await save(async () => { const r = await P('burn()'); check(r.ok && await has(DEAD) === ten && await has(prize.toString()) === 0n, `anybody burns it after the end, for ${r.gas} gas`); check((await P('burn()')).why === E.Nothing, 'a second burn: nothing left'); await K('give(address,uint256)', addr(prize.toString()), word(5)); check((await P('burn()')).ok && await has(DEAD) === ten + 5n, 'what comes later can be burned too'); });
check(Object.keys(J.selectors).filter((n) => !/^(key|message|check|claim|burn|TOKEN|BURN|END|WORDS)\(/.test(n)).length === 0, 'nothing for an owner in the list of functions');
console.log(bad ? `FAILED ${bad}` : 'all passed'); process.exit(bad ? 1 : 0);
