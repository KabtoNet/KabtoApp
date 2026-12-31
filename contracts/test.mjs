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
/* ---------- review of 31 December 2026: each property, and each limit, that somebody could trip over ---------- */
// "limit:" is not a fault that this test found by accident. It is what the contract does, and the documents have to say so.
const S = await import('../app/js/seal.js'), lib = { ml: ml.verifyInput, slh: slh.verifyInput };
const errorOf = async (r, name) => !r.ok && says(r) === await error(name);
/** Another chain, or another answer of the two checks. answer(good, data, gasLimit) gives what the check returns. */
async function world(chainId, answer = (good) => ({ executionGasUsed: 9006n, returnValue: word(good ? 1 : 0) }), there = true) {
  const at = (n, f) => ({ address: createAddressFromString(`0x786c61796572000000000000000000000000010${n}`), function: ({ data, gasLimit }) => answer(lib[f](data), data, gasLimit) });
  const e = await createEVM({ common: createCustomCommon({ chainId }, Mainnet, { hardfork: Hardfork.Shanghai }), ...(there ? { customPrecompiles: [at(0, 'ml'), at(1, 'slh')] } : {}) });
  const put = async () => (await e.runCall({ caller, data: hexToBytes(J.bytecode), gasLimit: 30_000_000n, block: block() })).createdAddress;
  const w = { evm: e, put, to: await put(), send: async (data, { from = caller, gasLimit = 30_000_000n, value = 0n } = {}) => { const x = await e.runCall({ caller: from, to: w.to, data: new Uint8Array(data), gasLimit, value, skipBalance: true, block: block() }); return { ok: !x.execResult.exceptionError, out: x.execResult.returnValue, gas: x.execResult.executionGasUsed, logs: x.execResult.logs ?? [] }; } };
  w.run = (name, ...a) => w.send(call(name, a)); w.look = async (...a) => words((await w.run('look', ...a)).out).map((x, i) => (i === 6 ? x : num(x)));
  return w;
}
const long = (b) => Object.assign(b, { long: true }), bo = person(3), zero = new Uint8Array(32), B = sha(bo.k.publicKey), dan = person(4), D = sha(dan.k.publicKey);
const sBo = sign(bo, file, note), rec = [file, note, bo.k.publicKey, bo.b.publicKey, sBo], stranger = createAddressFromString(`0x${'99'.repeat(20)}`);
const place = createAddressFromString(S.CONTRACT.toLowerCase());

{ // the address and the code
  const create2 = keccak_256(Buffer.concat([Buffer.from('ff', 'hex'), hexToBytes(S.PROXY.toLowerCase()), zero, keccak_256(hexToBytes(J.bytecode))])).slice(12);
  check(same(create2, place.bytes), 'the address in the app follows from this very code');
  const code = hexToBytes(J.deployedBytecode), end = code.length - 2 - (code.at(-2) << 8 | code.at(-1)), used = new Set();
  for (let i = 0; i < end; i++) { used.add(code[i]); if (code[i] >= 0x60 && code[i] <= 0x7f) i += code[i] - 0x5f; }
  check(![0xf0, 0xf1, 0xf2, 0xf4, 0xf5, 0xff].some((o) => used.has(o)), 'no instruction that sends money, runs foreign code, makes a contract or destroys this one');
  check(Object.entries(S.SELECTORS).every(([n, s]) => J.selectors[Object.keys(J.selectors).find((k) => k.startsWith(`${n}(`))] === s), 'the app calls the functions this contract has');
}
{ // what the app builds is what the contract reads
  const w = await world(196), raw = S.writeSeal({ file, size: 6, note: '{"name":"Panda Kart"}', key: bo.k.publicKey, backup: bo.b.publicKey, signature: sBo, maker: bo.id }), s = await S.readSeal(raw);
  check(Buffer.from(S.recordCall(s).slice(2), 'hex').equals(call('record', rec)), 'the app and this test build the same record');
  check(same(await S.endMessage(bo.id, eve.id, 77), (await (async () => { w.to = place; await w.evm.stateManager.putCode(place, hexToBytes(J.deployedBytecode)); return w.run('retireMessage', bo.id, eve.id, word(77)); })()).out), 'the app signs the very end that the contract at its address asks for');
  // Front-running: somebody else brings the seal first.
  now += 10; const first = await w.send(hexToBytes(S.recordCall(s)), { from: stranger }), t = now; now += 10; const mineToo = await w.send(hexToBytes(S.recordCall(s)));
  const l = await w.look(bo.id, file, note);
  check(first.ok && await errorOf(mineToo, 'AlreadySealed()') && l[0] === t && l[5] === 1, 'a stranger who copies the record first only pays for it: the seal is on record under its maker, once');
  const e = first.logs[0]; check(first.logs.length === 1 && same(e[1][0], keccak_256(T('Sealed(bytes32,bytes32,bytes32,address)'))) && same(e[1][1], bo.id) && same(e[1][2], file) && same(e[1][3], note) && same(e[2].slice(12), stranger.bytes), 'limit: the event names the stranger as `by`, not the maker');
  check(mineToo.logs.length === 0 && (await w.run('check', ...rec)).logs.length === 0, 'no event without a record');
  // The end, copied by a stranger, on the same terms.
  now += 10; const signed = long(slh.sign(bo.b.secretKey, await S.endMessage(bo.id, zero, now))), data = hexToBytes(await S.endCall(bo.k.publicKey, bo.b.publicKey, zero, now, signed));
  const f3 = sha(T('same second')); check((await w.run('record', f3, note, bo.k.publicKey, bo.b.publicKey, sign(bo, f3, note))).ok && (await w.send(data, { from: stranger })).ok, 'the end that the app builds is accepted, whoever brings it');
  const same2 = await w.look(bo.id, f3, note); check(same2[0] >= same2[4] && same2[4] === now && l[0] < same2[4], 'a record of the same second as the theft counts as late, an older one does not');
  const f4 = sha(T('made before the end, brought after')); check(await errorOf(await w.run('record', f4, note, bo.k.publicKey, bo.b.publicKey, sign(bo, f4, note)), 'MakerRetired()'), 'limit: an honest seal that was not on record before the end can never be');
  check(await errorOf(await w.run('retire', B, bo.b.publicKey, zero, word(1), long(slh.sign(bo.b.secretKey, await S.endMessage(bo.id, zero, 1)))), 'MakerRetired()'), 'limit: the time of a theft cannot be corrected later');
  const other = sha(T('Kabto Seal v1 maker\n'), B, eve.b.publicKey), so = ml.sign(bo.k.secretKey, await S.sealMessage(other, f4, note));
  check((await w.run('record', f4, note, bo.k.publicKey, eve.b.publicKey, so)).ok && !same(other, bo.id), 'limit: an end stops the maker, not the first key: with another second key it goes on, as another maker');
}
{ // other chains, other contracts
  const a = await world(196), b = await world(1952), first = a.to, second = await a.put();
  const end = long(slh.sign(dan.b.secretKey, sha(T('Kabto Seal v1 retire\n'), word(196), first.bytes, dan.id, zero, word(0).slice(24)))), cut = [D, dan.b.publicKey, zero, word(0), end];
  a.to = second; const r2 = await a.run('retire', ...cut); a.to = first;
  check(await errorOf(r2, 'BadSignature()'), 'an end for another contract on the same chain: refused');
  check(same(first.bytes, b.to.bytes) && await errorOf(await b.run('retire', ...cut), 'BadSignature()'), 'an end from X Layer on its testnet, at the same address: refused');
  const sd = [file, note, dan.k.publicKey, dan.b.publicKey, sign(dan, file, note)];
  check((await a.run('retire', ...cut)).ok && !(await a.run('record', ...sd)).ok && (await b.run('record', ...sd)).ok, 'limit: after the end on one chain, the same key still records on another');
  // The two kinds of message
  const m = sha(T('Kabto Seal v1 seal\n'), bo.id, file, note); check(await errorOf(await a.run('retire', B, bo.b.publicKey, zero, word(0), long(slh.sign(bo.b.secretKey, m))), 'BadSignature()'), 'a seal message signed with the second key ends nothing');
  // No circle, also with three
  const ends = async (who, next) => a.run('retire', sha(who.k.publicKey), who.b.publicKey, next, word(0), long(slh.sign(who.b.secretKey, sha(T('Kabto Seal v1 retire\n'), word(196), first.bytes, who.id, next, word(0).slice(24)))));
  check((await ends(ana, bo.id)).ok && (await ends(bo, eve.id)).ok && await errorOf(await ends(eve, ana.id), 'BadNext()'), 'three makers cannot name each other in a circle');
}
{ // the edges of the time of a theft
  const w = await world(196), msg = (t) => sha(T('Kabto Seal v1 retire\n'), word(196), w.to.bytes, bo.id, zero, word(t).slice(24)), end = async (t, w8 = word(t)) => w.run('retire', B, bo.b.publicKey, zero, w8, long(slh.sign(bo.b.secretKey, msg(t))));
  check(await errorOf(await end(now + 1), 'BadSince()') && await errorOf(await end(2n ** 64n - 1n), 'BadSince()'), 'a theft one second from now, or at the largest number: refused');
  const wide = word(5); wide[23] = 1; check(!(await end(5, wide)).ok, 'a number that does not fit in 64 bits: refused, not cut');
  await w.run('record', ...rec); now += 5;
  check((await end(1)).ok && (await w.look(bo.id, file, note))[4] === 1, 'limit: with its second key a maker can put every record it ever made in doubt');
}
{ // lengths and strange calls
  const w = await world(196), k = bo.k.publicKey, cut = (b, n) => { const c = new Uint8Array(n); c.set(b.subarray(0, Math.min(n, b.length))); return long(c); };
  let refused = true; for (const [a, b] of [[0, 0], [0, 3309], [1952, 0], [1951, 3310], [1953, 3308], [1952, 3310], [1953, 3309], [1952, 6618]]) refused &&= await errorOf(await w.run('record', file, note, cut(k, a), bo.b.publicKey, cut(sBo, b)), 'BadLength()') && num((await w.run('check', file, note, cut(k, a), bo.b.publicKey, cut(sBo, b))).out) === 0;
  check(refused, 'eight pairs of wrong lengths, also those with the right sum: refused');
  let ends = true; for (const n of [0, 64, 7855, 7857]) ends &&= await errorOf(await w.run('retire', B, bo.b.publicKey, zero, word(0), cut(new Uint8Array(0), n)), 'BadLength()'); check(ends, 'the same for the end of a maker');
  const good = Uint8Array.from(call('record', rec)), wild = (i, b) => { const c = good.slice(); c.set(b, 4 + i * 32); return c; }, ff = new Uint8Array(32).fill(255);
  let none = true; for (const c of [good.slice(0, 4), good.slice(0, 100), good.slice(0, -40), wild(2, ff), wild(4, ff), wild(2, word(1e9)), wild(5, ff), new Uint8Array(0), Uint8Array.of(1, 2, 3, 4)]) none &&= !(await w.send(c)).ok;
  check(none && (await w.look(bo.id, file, note))[5] === 0, 'cut calls, places outside the call and unknown functions: refused, nothing written');
  const fat = Buffer.concat([good, new Uint8Array(4096).fill(7)]), more = await w.send(fat), real = globalThis.fetch, held = async (input) => { globalThis.fetch = async () => ({ json: async () => ({ result: { to: S.CONTRACT, input: bytesToHex(new Uint8Array(input)) } }) }); try { return await S.recordedIn(`0x${'1'.repeat(64)}`, ['http://a-server']); } finally { globalThis.fetch = real; } };
  check(more.ok && more.gas < 300_000n && await held(good) && await held(fat) === null, 'limit: a call with more bytes at its end is recorded, and the app reads no seal from it for a short link');
  const nokey = sha(T('nobody has this key')), id = sha(T('Kabto Seal v1 maker\n'), B, nokey);
  check((await w.run('record', file, note, k, nokey, ml.sign(bo.k.secretKey, sha(T('Kabto Seal v1 seal\n'), id, file, note)))).ok, 'limit: the contract does not know whether a second key exists: such a maker can never be ended');
}
{ // what the check of the chain may answer
  const full = (n) => new Uint8Array(32).fill(n), cases = [[word(0), 'BadSignature()'], [word(2), 'BadSignature()'], [full(255), 'BadSignature()'], [Uint8Array.of(1), 'NoAnswer()'], [new Uint8Array(0), 'NoAnswer()'], [new Uint8Array(64).fill(1), 'NoAnswer()'], [full(1).slice(1), 'NoAnswer()']];
  let right = true; for (const [returnValue, name] of cases) right &&= await errorOf(await (await world(196, () => ({ executionGasUsed: 9006n, returnValue }))).run('record', ...rec), name); check(right, 'only the number one in a full word is a yes');
  const bare = await world(1, undefined, false); check(await errorOf(await bare.run('record', ...rec), 'NoAnswer()') && await errorOf(await bare.run('retire', B, bo.b.publicKey, zero, word(0), long(new Uint8Array(7856))), 'NoAnswer()') && (await bare.look(bo.id, file, note))[3] === 0, 'a chain that has no such check at all: no record and no end');
}
{ // too little gas, with a check that counts it
  const w = await world(196, (good, data, gasLimit) => (gasLimit < 9006n ? { executionGasUsed: gasLimit, returnValue: new Uint8Array(0), exceptionError: new EVMError(EVMError.errorMessages?.OUT_OF_GAS ?? 'out of gas') } : { executionGasUsed: 9006n, returnValue: word(good ? 1 : 0) }));
  let wrong = 0, wrote = 0, tried = 0, noAnswer = 0; const no = await error('BadSignature()'), none = await error('NoAnswer()');
  for (let g = 1_000n; g < 110_000n; g += 500n) { await w.evm.stateManager.checkpoint(); const x = await w.send(call('record', rec), { gasLimit: g }); const l = await w.look(bo.id, file, note); await w.evm.stateManager.revert(); tried++; if (!x.ok) { wrong += says(x) === no; noAnswer += says(x) === none; wrote += l[0] !== 0 || l[5] !== 0; } }
  check(!wrong && !wrote && noAnswer > 0, `${tried} amounts of gas: never a false "bad signature" and never half a record (${noAnswer} times no answer)`);
}
{ // money, the short code, and who is asked
  const w = await world(196); await w.evm.stateManager.putAccount(caller, await (async () => { const a = await w.evm.stateManager.getAccount(caller); a.balance = 100n; return a; })());
  // An address has no guard before its contract is there, and the address is already public.
  const next = createAddressFromString(S.CONTRACT.toLowerCase()); await w.evm.runCall({ caller, to: next, value: 5n, data: new Uint8Array(0), gasLimit: 100_000n, block: block() }); await w.evm.stateManager.putCode(next, hexToBytes(J.deployedBytecode)); w.to = next;
  check(!(await w.send(new Uint8Array(0), { value: 1n })).ok && (await w.evm.stateManager.getAccount(next)).balance === 5n, 'limit: money sent to the address before the contract is there stays there for good');
  const want = S.codeOf(bo.id).slice(0, 4), h = Buffer.from(sha(eve.k.publicKey)), pre = Buffer.from('Kabto Seal v1 maker\n'), fake = Buffer.alloc(32); let id, n = 0;
  do { fake.writeUInt32BE(n++); id = new Uint8Array(createHash('sha256').update(pre).update(h).update(fake).digest()); } while (n < 40_000_000 && S.codeOf(id).slice(0, 4) !== want);
  check(S.codeOf(id).slice(0, 4) === want && (await w.run('record', file, note, eve.k.publicKey, new Uint8Array(fake), ml.sign(eve.k.secretKey, sha(T('Kabto Seal v1 seal\n'), id, file, note)))).ok, `limit: after ${n} hashes another maker has the first 4 of the 16 letters of a code, and records`);
  const real = globalThis.fetch, lie = `0x${[1, 1, 1, 0, 0, 1, 0].map((x) => x.toString(16).padStart(64, '0')).join('')}`; globalThis.fetch = async () => ({ json: async () => ({ result: lie }) });
  try { const l = await S.look(bo.id, file, note, ['http://a-server']); check(l.time === 1 && l.ended === 0, 'limit: the app believes the one server it asks about the contract'); } finally { globalThis.fetch = real; }
}
process.exit(bad ? 1 : 0);
