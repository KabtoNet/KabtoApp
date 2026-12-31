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
// 4: balanceOf answers 64 bytes. 5: nothing may go to the burn address. 6: balanceOf calls the contract back with `back`.
const src = `pragma solidity 0.8.30; contract T { mapping(address=>uint) public bal; uint public mode; bytes public back; function give(address a,uint n) external { bal[a]+=n; } function set(uint m) external { mode=m; } function setBack(bytes calldata d) external { back=d; }
 function balanceOf(address a) external returns(uint){ if(mode==4){ assembly { mstore(0,1) mstore(32,2) return(0,64) } } if(mode==6){ msg.sender.call(back); } return bal[a]; }
 function transfer(address to,uint n) external returns(bool){ if(mode==1) return false; if(mode==5 && to==address(0x000000000000000000000000000000000000dEaD)) revert("no"); require(bal[msg.sender]>=n); if(mode==3){ (bool ok,) = msg.sender.call(abi.encodeWithSignature("burn()")); require(!ok || bal[msg.sender]==0, "twice"); } bal[msg.sender]-=n; bal[to]+= mode==2 ? n-n/100 : n; return true; } }`;
const t = JSON.parse(solc.compile(JSON.stringify({ language: 'Solidity', sources: { t: { content: src } }, settings: { evmVersion: 'paris', outputSelection: { '*': { '*': ['evm.deployedBytecode.object', 'evm.methodIdentifiers'] } } } }))).contracts.t.T.evm;
let trust = null, on = true, asked = null, answer = null; // answer: what the check gives back instead of a word, to try odd answers
const word = (n) => hexToBytes(`0x${BigInt(n).toString(16).padStart(64, '0')}`), addr = (a) => hexToBytes(`0x${a.slice(2).padStart(64, '0')}`);
const verifier = ({ data }) => {
  asked = Buffer.from(data); if (!on) return { executionGasUsed: 9006n, returnValue: new Uint8Array() };
  if (answer) return { executionGasUsed: 9006n, returnValue: answer };
  let good = false; try { good = ml.verifyInput(data); } catch { /* not a signature */ } if (trust && asked.equals(trust)) good = true;
  return { executionGasUsed: 9006n, returnValue: word(good ? 1 : 0) };
};
const chainOf = (id) => createEVM({ common: createCustomCommon({ chainId: id }, Mainnet, { hardfork: Hardfork.Shanghai }), customPrecompiles: [{ address: A('0x786c617965720000000000000000000000000100'), function: verifier }] });
const evm = await chainOf(196);
let now = END - 1000; const me = A(`0x${'11'.repeat(20)}`), W = `0x${'ab'.repeat(20)}`;
const block = () => ({ header: { number: 1n, timestamp: BigInt(now), coinbase: A(`0x${'0'.repeat(40)}`), difficulty: 0n, prevRandao: new Uint8Array(32), gasLimit: 200_000_000n, baseFeePerGas: 0n, getBlobGasPrice: () => 0n } });
const made = await evm.runCall({ caller: me, data: hexToBytes(J.bytecode), gasLimit: 30_000_000n, block: block() }), prize = made.createdAddress; check(!made.execResult.exceptionError, `made for ${made.execResult.executionGasUsed} gas`);
check(bytesToHex(await evm.stateManager.getCode(prize)) === J.deployed, 'the code on the chain is the one of the build');
await evm.stateManager.putCode(A(TOKEN), hexToBytes(`0x${t.deployedBytecode.object}`));
let from = me, cap = 30_000_000n; // who sends and how much gas: a few checks change them and put them back
const shot = (r) => ({ ok: !r.execResult.exceptionError, out: r.execResult.returnValue, gas: r.execResult.executionGasUsed, why: bytesToHex(r.execResult.returnValue).slice(0, 10) });
const raw = async (to, data) => shot(await evm.runCall({ caller: from, to, data: new Uint8Array(data), gasLimit: cap, block: block() }));
const run = async (to, sel, value, ...args) => shot(await evm.runCall({ caller: from, to, value, data: new Uint8Array(Buffer.concat([Buffer.from(sel, 'hex'), ...args])), gasLimit: cap, block: block() }));
const P = (name, ...a) => run(prize, J.selectors[name], 0n, ...a), K = (name, ...a) => run(A(TOKEN), t.methodIdentifiers[name], 0n, ...a), has = async (a) => BigInt(bytesToHex((await K('bal(address)', addr(a))).out));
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

// What a second reader tried on 31 December 2026: the key itself, odd answers, odd calls, the proxy, another chain, gas, a token that misbehaves.
now = END - 1000; const other = randomBytes(3309), { shake256 } = await get('@noble/hashes/sha3.js');
let reads = true; for (const b of [Buffer.alloc(1952), Buffer.alloc(1952, 0xff), ...Array.from({ length: 8 }, () => randomBytes(1952))]) { try { reads &&= ml.verify(new Uint8Array(b), new Uint8Array(msg(W)), new Uint8Array(other)) === false; } catch { reads = false; } }
check(reads, 'every string of 1952 bytes is read as a key, and says no: none is refused as malformed');
/** A signature with every coefficient of z zero. For a key whose t1 is zero the check then does not depend on the challenge at all. */
const forge = (pk, m) => { const mu = shake256.create({ dkLen: 64 }).update(shake256(pk, { dkLen: 64 })).update(Buffer.from([0, 0])).update(m).digest(), z = new Uint8Array(3200);
  for (let i = 0; i < 1280; i++) { const b = i * 20 + 19; z[b >> 3] |= 1 << (b & 7); }
  return Buffer.concat([Buffer.from(shake256.create({ dkLen: 48 }).update(mu).update(new Uint8Array(768)).digest()), z, new Uint8Array(61)]); };
const flat = Buffer.concat([key.subarray(0, 32), Buffer.alloc(1920)]);
check(ml.verify(new Uint8Array(flat), new Uint8Array(msg(W)), new Uint8Array(forge(flat, msg(W)))), 'a key whose second part is all zeros takes a made up signature: that kind of key is broken by anybody');
check(!key.subarray(32).every((b) => b === 0) && !ml.verify(new Uint8Array(key), new Uint8Array(msg(W)), new Uint8Array(forge(key, msg(W)))), 'the key of the hashes is not of that kind, and the same trick fails on it');
check((await claim(W, forge(key, msg(W)))).why === E.BadSignature, 'and the contract refuses that signature too');
for (const [a, what] of [[Buffer.concat([Buffer.alloc(31), Buffer.from([2])]), 'a two'], [Buffer.concat([Buffer.from([0x80]), Buffer.alloc(30), Buffer.from([1])]), 'a one with a high bit'], [Buffer.alloc(32, 0xff), 'all ones']]) { answer = new Uint8Array(a); check((await claim(W, fake)).why === E.BadSignature, `the check answers ${what}: that is a no`); }
for (const n of [31, 33, 64]) { answer = new Uint8Array(n); check((await claim(W, fake)).why === E.NoAnswer, `the check answers ${n} bytes: no answer, nothing moves`); }
answer = null; check(await has(prize.toString()) === ten, 'after all those answers everything is still there');
const kk = (await P('key()')).out;
check(kk.length === 64 + 1952 && BigInt(bytesToHex(kk.slice(0, 32))) === 32n && BigInt(bytesToHex(kk.slice(32, 64))) === 1952n && Buffer.from(kk.slice(-32)).equals(sha(Buffer.from(WORDS), Buffer.from([60]))), 'key() writes 61 hashes and not one byte more: offset, length and the last hash are right');
check(Buffer.from((await P('message(address)', addr(W))).out).equals(msg(W)), 'the message is still right after that assembly has run');
const pad = (b) => new Uint8Array((32 - (b.length % 32)) % 32), callOf = (sig) => Buffer.concat([Buffer.from(J.selectors['claim(address,bytes)'], 'hex'), addr(W), word(64), word(sig.length), sig, pad(sig)]);
const far = (sig) => Buffer.concat([Buffer.from(J.selectors['claim(address,bytes)'], 'hex'), addr(W), word(96), Buffer.alloc(32, 0x7a), word(sig.length), sig, pad(sig)]);
check((await raw(prize, far(other))).why === E.BadSignature, 'a signature further back in the call, with rubbish before it: read all the same');
await save(async () => { const r = await raw(prize, far(fake)); check(r.ok && await has(W) === ten, 'and when it fits, it pays the winner from there too'); });
check((await raw(prize, Buffer.concat([far(other), Buffer.alloc(64, 0x5a)]))).why === E.BadSignature, 'rubbish after the end of the call changes nothing');
check(!(await raw(prize, Buffer.concat([Buffer.from(J.selectors['claim(address,bytes)'], 'hex'), addr(W), word(1n << 200n)]))).ok, 'a place for the signature outside the call: refused');
await save(async () => { from = A(`0x${'99'.repeat(20)}`); const r = await claim(W, fake); from = me; check(r.ok && await has(W) === ten && await has(`0x${'99'.repeat(20)}`) === 0n, 'a stranger who copies the call out of the queue pays the winner, never himself'); });
await save(async () => { const zero = `0x${'0'.repeat(40)}`; trust = Buffer.concat([key, fake, msg(zero)]); check((await claim(zero, fake)).ok && await has(zero) === ten, 'a forger may name the zero address and send it there: nothing stops him'); });
trust = Buffer.concat([key, fake, msg(W)]);
await save(async () => { await K('set(uint256)', word(4)); const r = await claim(W, fake); await K('set(uint256)', word(0)); check(r.why === E.NotMoved && await has(prize.toString()) === ten, 'a token whose balanceOf answers two words: nothing moves, and the prize would stay there for ever'); });
await save(async () => { await K('set(uint256)', word(5)); now = END; const r = await P('burn()'); now = END - 1000; check(!r.ok && await has(DEAD) === 0n && await has(prize.toString()) === ten, 'a token that refuses the burn address: nothing burns, and the prize would stay there for ever'); });
await save(async () => { const c = callOf(fake); await K('setBack(bytes)', word(32), word(c.length), c, pad(c)); await K('set(uint256)', word(6)); await claim(W, fake); await K('set(uint256)', word(0));
  check(await has(W) + await has(prize.toString()) === ten && await has(W) <= ten, 'a token that calls claim again inside balanceOf moves nothing twice'); });
let halves = true; for (const g of [30_000n, 50_000n, 70_000n, 90_000n, 110_000n, 125_000n]) await save(async () => { cap = g; const r = await claim(W, fake); cap = 30_000_000n;
  halves &&= r.ok ? await has(W) === ten : await has(prize.toString()) === ten; });
check(halves, 'with too little gas the claim fails and nothing moves: it never half pays');
const { createAccount } = await get('@ethereumjs/util'), PROXY = '0x4e59b44847b379578588920ca78fbf26c0b4956c';
const PROXY_CODE = '0x7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffe03601600081602082378035828234f58015156039578182fd5b8082525050506014600cf3';
const PRIZE = readFileSync(new URL('../app/js/prize-call.js', import.meta.url), 'utf8').match(/PRIZE = '(0x[0-9a-f]{40})'/)[1];
await save(async () => { await evm.stateManager.putAccount(A(PROXY), createAccount({ nonce: 1n })); await evm.stateManager.putCode(A(PROXY), hexToBytes(PROXY_CODE));
  const r = await raw(A(PROXY), Buffer.concat([Buffer.alloc(32), Buffer.from(hexToBytes(J.bytecode))]));
  check(r.ok && bytesToHex(r.out) === PRIZE && bytesToHex(await evm.stateManager.getCode(A(PRIZE))) === J.deployed, `the usual proxy with salt 0 puts it at ${PRIZE}, the address in prize-call.js`); });
const evm2 = await chainOf(1952), run2 = async (to, data) => shot(await evm2.runCall({ caller: me, to, data: new Uint8Array(data), gasLimit: 30_000_000n, block: block() }));
const made2 = await evm2.runCall({ caller: me, data: hexToBytes(J.bytecode), gasLimit: 30_000_000n, block: block() });
check(made2.createdAddress.toString() === prize.toString() && !Buffer.from((await run2(made2.createdAddress, Buffer.concat([Buffer.from(J.selectors['message(address)'], 'hex'), addr(W)]))).out).equals(msg(W)), 'another chain, same address, another message to sign');
check((await run2(made2.createdAddress, callOf(fake))).why === E.BadSignature, 'and a signature made for X Layer is worth nothing on it');
console.log(bad ? `FAILED ${bad}` : 'all passed'); process.exit(bad ? 1 : 0);
