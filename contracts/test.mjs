// node contracts/test.mjs    the compiled contract in a real EVM, with real keys and signatures.
// The two precompiles of X Layer are stood in for by the library that X Layer's own kit uses. Needs the packages in README.md.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const M = process.env.KABTO_MODULES, get = async (n) => import(M ? pathToFileURL(createRequire(`${M}/x.js`).resolve(n)).href : n);
const { createEVM, EVMError } = await get('@ethereumjs/evm'), { createCustomCommon, Mainnet, Hardfork } = await get('@ethereumjs/common'), { createAddressFromString, hexToBytes, bytesToHex } = await get('@ethereumjs/util');
const ml = await get('xlayer-pqc/ml-dsa'), slh = await get('xlayer-pqc/slh-dsa');
const { keccak_256 } = await get('@noble/hashes/sha3.js');
const J = JSON.parse(readFileSync(new URL('KabtoSeal.json', import.meta.url), 'utf8'));
const sha = (...p) => new Uint8Array(createHash('sha256').update(Buffer.concat(p.map((x) => Buffer.from(x)))).digest());
const word = (n) => { const b = new Uint8Array(32); new DataView(b.buffer).setBigUint64(24, BigInt(n)); return b; };
let active = true, bad = 0;
const check = (ok, what) => { bad += !ok; console.log(ok ? 'ok   ' : 'FAIL ', what); };
const yes = (ok) => ({ executionGasUsed: 9006n, returnValue: active ? word(ok ? 1 : 0) : new Uint8Array() });
const seen = { ml: 0, slh: 0 };
const customPrecompiles = [
  { address: createAddressFromString('0x786c617965720000000000000000000000000100'), function: ({ data }) => { seen.ml = data.length; return yes(ml.verifyInput(data)); } },
  { address: createAddressFromString('0x786c617965720000000000000000000000000101'), function: ({ data }) => { seen.slh = data.length; return yes(slh.verifyInput(data)); } }];
const evm = await createEVM({ common: createCustomCommon({ chainId: 196 }, Mainnet, { hardfork: Hardfork.Shanghai }), customPrecompiles });
let now = 1_798_600_000;
const block = () => ({ header: { number: 1n, timestamp: BigInt(now), coinbase: createAddressFromString(`0x${'0'.repeat(40)}`), difficulty: 0n, prevRandao: new Uint8Array(32), gasLimit: 200_000_000n, baseFeePerGas: 0n, getBlobGasPrice: () => 1n } });
const caller = createAddressFromString(`0x${'11'.repeat(20)}`);
const made = await evm.runCall({ caller, data: hexToBytes(J.bytecode), gasLimit: 30_000_000n, block: block() });
const to = made.createdAddress; check(!made.execResult.exceptionError && to, `deployed for ${made.execResult.executionGasUsed} gas`);
const pad = (b) => { const n = new Uint8Array(Math.ceil(b.length / 32) * 32); n.set(b); return n; };
/** Fixed words and one or two byte strings, as the ABI lays them out. */
function call(name, args) {
  const heads = [], tails = []; let at = args.length * 32;
  for (const a of args) if (a.length === 32 && !a.long) heads.push(a); else { heads.push(word(at)); const t = Buffer.concat([word(a.length), pad(a)]); tails.push(t); at += t.length; }
  const key = Object.keys(J.selectors).find((s) => s.startsWith(`${name}(`));
  return Buffer.concat([Buffer.from(J.selectors[key], 'hex'), ...heads, ...tails]);
}
const run = async (name, ...args) => { const r = await evm.runCall({ caller, to, data: new Uint8Array(call(name, args)), gasLimit: 30_000_000n, block: block() }); return { ok: !r.execResult.exceptionError, out: r.execResult.returnValue, gas: r.execResult.executionGasUsed, logs: r.execResult.logs }; };
const words = (b) => Array.from({ length: b.length / 32 }, (_, i) => b.slice(i * 32, i * 32 + 32));
const num = (b) => Number(BigInt(bytesToHex(b))), same = (a, b) => Buffer.from(a).equals(Buffer.from(b)), T = (s) => new TextEncoder().encode(s);

const person = (n) => { const k = ml.keygenFromSeed(new Uint8Array(32).fill(n)), b = slh.keygenFromSeed(new Uint8Array(48).fill(n)); return { k, b, id: sha(T('Kabto Seal v1 maker\n'), sha(k.publicKey), b.publicKey) }; };
const ana = person(1), eve = person(2), file = sha(T('a game')), note = sha(T('{"name":"Panda Kart"}'));
const message = (who, f, n) => sha(T('Kabto Seal v1 seal\n'), who.id, f, n), sign = (who, f, n) => ml.sign(who.k.secretKey, message(who, f, n));
const sig = sign(ana, file, note), args = [file, note, ana.k.publicKey, ana.b.publicKey, sig];

check(same((await run('makerOf', sha(ana.k.publicKey), ana.b.publicKey)).out, ana.id), 'the name of a maker is the same here and there');
check(same((await run('sealMessage', ana.id, file, note)).out, message(ana, file, note)), 'and so is what is signed');
check(num((await run('check', ...args)).out) === 1 && seen.ml === 5293, 'a good seal, asked for free, with the input X Layer wants: 5293 bytes');
check(num((await run('look', ana.id, file, note)).out.slice(0, 32)) === 0, 'asking writes nothing');
let r = await run('record', ...args); check(r.ok && same(r.out, ana.id) && r.logs.length === 1, `recorded for ${r.gas} gas, without the cost of the data`);
let l = words((await run('look', ana.id, file, note)).out); check(num(l[0]) === now && num(l[1]) === 1 && num(l[2]) === now && num(l[3]) === 0 && num(l[5]) === 1, 'the time, the block and the count are there');
const better = sha(T('{"name":"Panda Kart 2"}')), sb = sign(ana, file, better); check((await run('record', file, better, ana.k.publicKey, ana.b.publicKey, sb)).ok && num((await run('look', ana.id, file, note)).out.slice(0, 32)) === now, 'the same file with a better note: both stay');
check(!(await run('record', ...args)).ok, 'the same seal twice: refused');
const f2 = sha(T('another')), s2 = sign(ana, f2, note), flip = (b, i) => { const c = Uint8Array.from(b); c[i] ^= 1; return c; };
check(!(await run('record', f2, note, ana.k.publicKey, ana.b.publicKey, sig)).ok, 'a seal moved to another file: refused');
check(!(await run('record', f2, sha(T('x')), ana.k.publicKey, ana.b.publicKey, s2)).ok, 'another note: refused');
check(!(await run('record', f2, note, ana.k.publicKey, eve.b.publicKey, s2)).ok, 'the second key exchanged: refused');
check(!(await run('record', f2, note, eve.k.publicKey, ana.b.publicKey, s2)).ok, 'the first key exchanged: refused');
for (const i of [0, 100, 3308]) check(!(await run('record', f2, note, ana.k.publicKey, ana.b.publicKey, flip(s2, i))).ok, `one bit of the signature changed at ${i}: refused`);
check(!(await run('record', f2, note, ana.k.publicKey, ana.b.publicKey, s2.slice(1))).ok && !(await run('record', f2, note, ana.k.publicKey.slice(1), ana.b.publicKey, s2)).ok, 'a wrong length: refused');
check(num((await run('check', f2, note, ana.k.publicKey, ana.b.publicKey, s2.slice(1))).out) === 0, 'and answered with no when only asked');
const error = async (n) => Buffer.from(keccak_256(T(n)).slice(0, 4)).toString('hex'), says = (r) => Buffer.from(r.out.slice(0, 4)).toString('hex');
active = false; { const a = await run('record', f2, note, ana.k.publicKey, ana.b.publicKey, s2), b = await run('check', f2, note, ana.k.publicKey, ana.b.publicKey, s2), none = await error('NoAnswer()'); check(!a.ok && !b.ok && says(a) === none && says(b) === none, 'a chain without the check: no answer, and not a false no'); } active = true;

const retire = (who, next, since = 0, chain = 196, place = to.bytes) => sha(T('Kabto Seal v1 retire\n'), word(chain), place, who.id, next, word(since).slice(24));
check(same((await run('retireMessage', ana.id, eve.id, word(0))).out, retire(ana, eve.id)), 'the message that ends a maker is the same here and there');
const end = slh.sign(ana.b.secretKey, retire(ana, eve.id)); end.long = true; const H = sha(ana.k.publicKey);
check(!(await run('retire', H, ana.b.publicKey, word(0), word(0), end)).ok, 'another next maker: refused');
check(!(await run('retire', H, ana.b.publicKey, eve.id, word(0), slh.sign(eve.b.secretKey, retire(ana, eve.id)))).ok, 'ended by someone else: refused');
check(!(await run('retire', H, ana.b.publicKey, eve.id, word(0), slh.sign(ana.b.secretKey, retire(ana, eve.id, 0, 1)))).ok, 'made for another chain: refused');
for (const [n, t, what] of [[ana.id, 0, 'BadNext()'], [eve.id, now + 9999, 'BadSince()']]) { const e = await run('retire', H, ana.b.publicKey, n, word(t), slh.sign(ana.b.secretKey, retire(ana, n, t))); check(!e.ok && says(e) === await error(what), `${what}: refused`); }
check(!(await run('retire', H, ana.b.publicKey, eve.id, word(now - 50), end)).ok, 'another time of theft than the one that was signed: refused');
now += 100; r = await run('retire', H, ana.b.publicKey, eve.id, word(0), end); check(r.ok && seen.slh === 7920, `ended for ${r.gas} gas, with the input X Layer wants: 7920 bytes`);
check(!(await run('record', f2, note, ana.k.publicKey, ana.b.publicKey, s2)).ok, 'a new seal after the end: refused');
l = words((await run('look', ana.id, file, note)).out); check(num(l[0]) === now - 100 && num(l[3]) === now && num(l[4]) === 0 && same(l[6], eve.id), 'the old seal is still there, with the end and the next maker');
check(!(await run('retire', H, ana.b.publicKey, eve.id, word(0), end)).ok, 'ended twice: refused');
check((await run('record', f2, note, eve.k.publicKey, eve.b.publicKey, sign(eve, f2, note))).ok, 'the next maker goes on');
{ const t = now - 10, E = sha(eve.k.publicKey); check(!(await run('retire', E, eve.b.publicKey, ana.id, word(t), slh.sign(eve.b.secretKey, retire(eve, ana.id, t)))).ok, 'back to a maker that has ended: refused, so there is no circle');
  check((await run('retire', E, eve.b.publicKey, word(0), word(t), slh.sign(eve.b.secretKey, retire(eve, word(0), t)))).ok && num(words((await run('look', eve.id, f2, note)).out)[4]) === t, 'a stolen key: the time of the theft is there for everyone'); }
const paid = await evm.runCall({ caller, to, value: 1n, data: new Uint8Array(call('record', [f2, note, ana.k.publicKey, ana.b.publicKey, s2])), gasLimit: 30_000_000n, block: block(), skipBalance: true });
check(!!paid.execResult.exceptionError, 'money sent by mistake: refused');
process.exit(bad ? 1 : 0);
