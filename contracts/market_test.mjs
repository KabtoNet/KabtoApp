// node contracts/market_test.mjs    KabtoMarket together with the real KabtoSeal in a real EVM, with real keys and signatures.
// The two checks of X Layer and the coins are stood in for. Needs the packages in README.md.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const M = process.env.KABTO_MODULES, req = createRequire(M ? `${M}/x.js` : import.meta.url), get = async (n) => import(M ? pathToFileURL(req.resolve(n)).href : n);
const { createEVM } = await get('@ethereumjs/evm'), { createCustomCommon, Mainnet, Hardfork } = await get('@ethereumjs/common'), { createAddressFromString, hexToBytes, bytesToHex, createAccount } = await get('@ethereumjs/util');
const ml = await get('xlayer-pqc/ml-dsa'), slh = await get('xlayer-pqc/slh-dsa'), { keccak_256 } = await get('@noble/hashes/sha3.js'), solc = req('solc');
const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8')), J = read('../app/market-contract.json'), SJ = read('KabtoSeal.json');
const A = (s) => createAddressFromString(s.toLowerCase()), T = (s) => new TextEncoder().encode(s), same = (a, b) => Buffer.from(a).equals(Buffer.from(b));
const sha = (...p) => new Uint8Array(createHash('sha256').update(Buffer.concat(p.map((x) => Buffer.from(x)))).digest());
const word = (n) => Uint8Array.from(Buffer.from(BigInt(n).toString(16).padStart(64, '0'), 'hex')), flat = (a) => word(BigInt(a)), pad = (b) => { const n = new Uint8Array(Math.ceil(b.length / 32) * 32); n.set(b); return n; };
let bad = 0, active = true, now = 1_798_900_000; const check = (ok, what) => { bad += !ok; console.log(ok ? 'ok   ' : 'FAIL ', what); };
const yes = (ok) => ({ executionGasUsed: 9006n, returnValue: active ? word(ok ? 1 : 0) : new Uint8Array() });
const evm = await createEVM({ common: createCustomCommon({ chainId: 196 }, Mainnet, { hardfork: Hardfork.Shanghai }), customPrecompiles: [
  { address: A('0x786c617965720000000000000000000000000100'), function: ({ data }) => { try { return yes(ml.verifyInput(data)); } catch { return yes(false); } } },
  { address: A('0x786c617965720000000000000000000000000101'), function: ({ data }) => { try { return yes(slh.verifyInput(data)); } catch { return yes(false); } } }] });
const block = () => ({ header: { number: 1n, timestamp: BigInt(now), coinbase: A(`0x${'0'.repeat(40)}`), difficulty: 0n, prevRandao: new Uint8Array(32), gasLimit: 200_000_000n, baseFeePerGas: 0n, getBlobGasPrice: () => 1n } });
const raw = async (from, to, data, value = 0n) => { await evm.stateManager.checkpoint(); const r = await evm.runCall({ caller: A(from), to: to && A(to), data: new Uint8Array(data), value, gasLimit: 60_000_000n, block: block() }); if (r.execResult.exceptionError) await evm.stateManager.revert(); else await evm.stateManager.commit(); return { ok: !r.execResult.exceptionError, out: r.execResult.returnValue, gas: r.execResult.executionGasUsed, logs: r.execResult.logs ?? [], at: r.createdAddress?.toString() }; };
const rich = async (a, n = 10n ** 20n) => evm.stateManager.putAccount(A(a), createAccount({ nonce: 1n, balance: n }));
const coins = async (a) => (await evm.stateManager.getAccount(A(a)))?.balance ?? 0n;
const PROXY = '0x4e59b44847b379578588920ca78fbf26c0b4956c';
await evm.stateManager.putAccount(A(PROXY), createAccount({ nonce: 1n })); await evm.stateManager.putCode(A(PROXY), hexToBytes('0x7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffe03601600081602082378035828234f58015156039578182fd5b8082525050506014600cf3'));
const SEAL = '0x2f9d654c82d59c041d2d51049933100b12747b1c', KABTO = '0x02e87cb5af4082696f67d7b41cb24d97cd6a8595', MARKET = J.address;
const ana = '0x00000000000000000000000000000000000a11a1', bob = '0x0000000000000000000000000000000000000b0b', eve = '0x00000000000000000000000000000000000e7e7e'; for (const a of [ana, bob, eve]) await rich(a);
const put = (J_) => raw(bob, PROXY, Buffer.concat([Buffer.alloc(32), Buffer.from(hexToBytes(J_.bytecode))]));
await put(SJ); const d = await put(J); const code = async (a) => bytesToHex(await evm.stateManager.getCode(A(a)));
check(await code(SEAL) === SJ.deployedBytecode && await code(MARKET) === J.deployed, `both contracts are where the app looks for them, the market for ${d.gas} gas`);

/** A call, as the ABI lays it out: 32 bytes in place, longer ones (and those marked long) behind. */
const call = (sel, args) => { const h = [], t = []; let at = args.length * 32; for (const a of args) if (a.length === 32 && !a.long) h.push(a); else { h.push(word(at)); const x = Buffer.concat([word(a.length), pad(a)]); t.push(x); at += x.length; } return Buffer.concat([Buffer.from(sel, 'hex'), ...h, ...t]); };
const sel = (name) => { const k = Object.keys(J.selectors).filter((s) => s.startsWith(`${name}(`)); if (!k.length) throw new Error(name); return J.selectors[k[0]]; };
const ask = async (name, ...args) => raw(bob, MARKET, call(sel(name), args)), num = (b, i = 0) => BigInt(bytesToHex(b.slice(i * 32, i * 32 + 32)));
const err = (n) => Buffer.from(keccak_256(T(`${n}()`)).slice(0, 4)).toString('hex'), says = (r) => Buffer.from(r.out.slice(0, 4)).toString('hex'), refused = (r, n, what) => check(!r.ok && says(r) === err(n), `${what}: refused`);
const person = (n) => { const k = ml.keygenFromSeed(new Uint8Array(32).fill(n)), b = slh.keygenFromSeed(new Uint8Array(48).fill(n)); return { k, b, id: sha(T('Kabto Seal v1 maker\n'), sha(k.publicKey), b.publicKey) }; };
const message = (who, o) => sha(T('Kabto Market v1 offer\n'), word(o.chain ?? 196), A(o.at ?? MARKET).bytes, who.id, sha(o.text), A(o.pay).bytes, A(o.token).bytes, word(o.price), word(o.n ?? 1).slice(24));
const sign = (who, o) => ml.sign(who.k.secretKey, message(who, o)), long = (b) => Object.assign(Uint8Array.from(b), { long: true });
const offer = (who, o, sig = sign(who, o), from = eve) => raw(from, MARKET, call(sel('offer'), [long(o.text), flat(o.pay), flat(o.token), word(o.price), word(o.n ?? 1), long(who.k.publicKey), who.b.publicKey, long(sig)]));
const buy = (from, id, token, price, value = token === OKB ? price : 0n) => raw(from, MARKET, call(sel('buy'), [word(id), flat(token), word(price)]), value);
const OKB = `0x${'0'.repeat(40)}`, maker = person(1), other = person(2), text = T('---\nname: kind-mail\ndescription: Answers mail.\n---\nWrite a kind answer. Ünïcode 你好\n'), one = { text, pay: ana, token: OKB, price: 10n ** 16n };

/* ---------- an offer ---------- */
check(same((await ask('offerMessage', maker.id, sha(text), flat(ana), flat(OKB), word(one.price), word(1))).out, message(maker, one)), 'what is signed is the same here and there');
let r = await offer(maker, one); check(r.ok && num(r.out) === 1n && r.logs.length === 1, `offered by a stranger who only brought it, for ${r.gas} gas without the data`);
r = await ask('textOf', word(1)); check(same(r.out.slice(64, 64 + text.length), text) && num(r.out, 1) === BigInt(text.length), 'the text comes back to the last letter');
r = await ask('look', word(1)); check(same(r.out.slice(0, 32), maker.id) && same(r.out.slice(32, 64), sha(text)) && num(r.out, 5) === one.price && num(r.out, 9) === 1n, 'maker, fingerprint, price and open');
const at = `0x${bytesToHex(r.out.slice(64, 96)).slice(26)}`; { const t = await raw(bob, at, []); check(t.ok && t.out.length === 0 && (await code(at)).slice(0, 4) === '0x00', 'the address that keeps the text does nothing when called'); }
refused(await offer(maker, one), 'AlreadyOffered', 'the same offer twice');
const s = sign(maker, { ...one, n: 2 }), two = { ...one, n: 2 };
for (const [what, o] of [['another price', { ...two, price: 1n }], ['another wallet that is paid', { ...two, pay: eve }], ['another coin', { ...two, token: eve }], ['another text', { ...two, text: T('x') }], ['another number', { ...two, n: 3 }]]) refused(await offer(maker, o, s), 'BadSignature', `${what} under the signature of the maker`);
refused(await offer(other, two, s), 'BadSignature', 'the signature under another maker');
refused(await offer({ ...maker, b: other.b }, two, s), 'BadSignature', 'the second key exchanged');
for (const i of [0, 1700, 3308]) { const x = Uint8Array.from(s); x[i] ^= 1; refused(await offer(maker, two, x), 'BadSignature', `one bit of the signature changed at ${i}`); }
refused(await offer(maker, two, ml.sign(maker.k.secretKey, message(maker, { ...two, chain: 1 }))), 'BadSignature', 'signed for another chain');
refused(await offer(maker, two, ml.sign(maker.k.secretKey, message(maker, { ...two, at: eve }))), 'BadSignature', 'signed for another contract');
refused(await offer(maker, two, ml.sign(maker.k.secretKey, sha(T('Kabto Seal v1 seal\n'), maker.id, sha(text), sha(text)))), 'BadSignature', 'a seal of Kabto Seal is no offer');
refused(await offer(maker, { ...two, text: new Uint8Array(0) }), 'BadLength', 'no text'); refused(await offer(maker, { ...two, text: new Uint8Array(24_001) }), 'BadLength', 'a text that is too long'); refused(await offer(maker, two, s.slice(1)), 'BadLength', 'a signature that is too short');
refused(await offer(maker, { ...two, pay: OKB }), 'BadAddress', 'nobody is paid'); refused(await offer(maker, { ...two, pay: MARKET }), 'BadAddress', 'the contract itself is paid');
active = false; refused(await offer(maker, two), 'NoAnswer', 'a chain without the check, which is not a false no'); active = true;
{ const big = { ...one, text: new Uint8Array(24_000).fill(97), n: 9 }; r = await offer(maker, big); const t = await ask('textOf', word(2)); check(r.ok && num(t.out, 1) === 24_000n && t.out[64 + 23_999] === 97, `the longest text, 24,000 bytes, for ${r.gas} gas without the data`); }

/* ---------- a licence, paid in OKB ---------- */
refused(await buy(bob, 1, OKB, one.price, one.price - 1n), 'WrongPrice', 'one unit too little'); refused(await buy(bob, 1, OKB, one.price, one.price + 1n), 'WrongPrice', 'one unit too much'); refused(await buy(bob, 1, OKB, 5n, 5n), 'WrongPrice', 'another price'); refused(await buy(bob, 99, OKB, 0n), 'NoOffer', 'an offer that is not there'); refused(await buy(bob, 0, OKB, 0n), 'NoOffer', 'offer 0');
const a0 = await coins(ana), k0 = await coins(KABTO); r = await buy(bob, 1, OKB, one.price);
check(r.ok && num(r.out) === 1n && r.logs.length === 3, `bought for ${r.gas} gas`); check(await coins(ana) - a0 === one.price * 95n / 100n && await coins(KABTO) - k0 === one.price * 5n / 100n && await coins(MARKET) === 0n, '95% to the maker, 5% to Kabto, and nothing stays in the contract');
refused(await buy(bob, 1, OKB, one.price), 'AlreadyLicensed', 'the same licence twice'); check((await buy(eve, 1, OKB, one.price)).ok && num((await ask('look', word(1))).out, 7) === 2n, 'another person buys it too, and the count is 2');
check(num((await ask('licenceOf', flat(bob), word(1))).out) === 1n && num((await ask('balanceOf', flat(bob))).out) === 1n && num((await ask('ownerOf', word(1))).out) === BigInt(bob) && num((await ask('locked', word(1))).out) === 1n, 'the licence belongs to the one who paid, and is locked');
for (const [k, v] of Object.entries(J.selectors).filter(([k]) => /^(approve|setApprovalForAll|transferFrom|safeTransferFrom)\(/.test(k))) refused(await raw(bob, MARKET, Buffer.concat([Buffer.from(v, 'hex'), word(1), word(1), word(1), word(128), word(0)])), 'CannotMove', k);
for (const [id, want] of [['01ffc9a7', 1n], ['80ac58cd', 1n], ['5b5e139f', 1n], ['b45a3c0e', 1n], ['ffffffff', 0n]]) check(num((await ask('supportsInterface', pad(Buffer.from(id, 'hex')))).out) === want, `interface ${id}: ${want ? 'yes' : 'no'}`);
{ const u = (await ask('tokenURI', word(1))).out, t = new TextDecoder().decode(u.slice(64, 64 + Number(num(u, 1)))), o = JSON.parse(t.slice(t.indexOf(',') + 1)); check(t.startsWith('data:application/json,') && o.name === 'Kabto Licence 1' && o.description.includes('skill 1 '), 'the licence describes itself'); } refused(await ask('tokenURI', word(50)), 'NoOffer', 'a licence that is not there');
{ const t = await raw(bob, MARKET, [], 1n); check(!t.ok, 'money sent by mistake: refused'); }

/* ---------- a small price, and none ---------- */
{ const o = { ...one, price: 19n, n: 20 }; await offer(maker, o); const x = await coins(ana), y = await coins(KABTO); check((await buy(bob, 3, OKB, 19n)).ok && await coins(ana) - x === 19n && await coins(KABTO) === y, 'a price too small to divide goes to the maker'); }
{ const o = { ...one, price: 0n, n: 21 }; await offer(maker, o); check((await buy(bob, 4, OKB, 0n)).ok, 'a licence for nothing'); refused(await buy(eve, 4, OKB, 0n, 1n), 'WrongPrice', 'money for a licence that is free'); }

/* ---------- paid in a coin of a contract ---------- */
const source = `pragma solidity 0.8.30;
contract Good { mapping(address=>uint) public balanceOf; mapping(address=>mapping(address=>uint)) public allowance; function give(address a,uint n) external { balanceOf[a]+=n; } function approve(address a,uint n) external returns(bool){ allowance[msg.sender][a]=n; return true; } function transferFrom(address f,address t,uint n) external returns(bool){ allowance[f][msg.sender]-=n; balanceOf[f]-=n; balanceOf[t]+=n; return true; } }
contract Quiet { mapping(address=>uint) public balanceOf; function give(address a,uint n) external { balanceOf[a]+=n; } function transferFrom(address f,address t,uint n) external { balanceOf[f]-=n; balanceOf[t]+=n; } }
contract Liar { function transferFrom(address,address,uint) external pure returns(bool){ return false; } }
interface IM { function buy(uint,address,uint) external payable returns(uint); function licenceOf(address,uint) external view returns(uint); }
contract Again { IM m; uint id; uint public tries; bool public got; constructor(IM m_){ m=m_; } function set(uint i) external payable { id=i; } function go(uint p) external { m.buy{value:p}(id,address(0),p); } receive() external payable { tries++; if (msg.sender==address(m)) { try m.buy{value:msg.value}(id,address(0),msg.value) { got=true; } catch {} } } }
contract Shut { }`;
const C = JSON.parse(solc.compile(JSON.stringify({ language: 'Solidity', sources: { t: { content: source } }, settings: { evmVersion: 'paris', outputSelection: { '*': { '*': ['evm.bytecode.object', 'evm.methodIdentifiers'] } } } }))).contracts.t, make = async (n, ...args) => (await raw(eve, null, Buffer.concat([Buffer.from(C[n].evm.bytecode.object, 'hex'), ...args]))).at, use = (n, f) => C[n].evm.methodIdentifiers[f];
const good = await make('Good'), quiet = await make('Quiet'), liar = await make('Liar'), held = async (c, a) => num((await raw(bob, c, call(use('Good', 'balanceOf(address)'), [flat(a)]))).out);
await raw(bob, good, call(use('Good', 'give(address,uint256)'), [flat(bob), word(10_000_000)])); await raw(bob, quiet, call(use('Good', 'give(address,uint256)'), [flat(bob), word(10_000_000)]));
const five = { ...one, token: good, price: 5_000_000n }; await offer(maker, five);
refused(await buy(bob, 5, good, 5_000_000n), 'NotPaid', 'a coin that the buyer did not release'); check(num((await ask('licenceOf', flat(bob), word(5))).out) === 0n, 'and then there is no licence');
await raw(bob, good, call(use('Good', 'approve(address,uint256)'), [flat(MARKET), word(5_000_000)])); refused(await buy(bob, 5, good, 5_000_000n, 1n), 'WrongPrice', 'OKB on top of the coin'); refused(await buy(bob, 5, OKB, 5_000_000n), 'WrongPrice', 'OKB in place of the coin');
check((await buy(bob, 5, good, 5_000_000n)).ok && await held(good, ana) === 4_750_000n && await held(good, KABTO) === 250_000n && await held(good, MARKET) === 0n, '5.00 of a coin with 6 places: 4.75 and 0.25');
await offer(maker, { ...five, token: quiet }); check((await buy(bob, 6, quiet, 5_000_000n)).ok && await held(quiet, ana) === 4_750_000n, 'a coin that answers with nothing');
await offer(maker, { ...five, token: liar }); refused(await buy(bob, 7, liar, 5_000_000n), 'NotPaid', 'a coin that says no'); await offer(maker, { ...five, token: eve }); refused(await buy(bob, 8, eve, 5_000_000n), 'NotPaid', 'an address that is no coin');

/* ---------- a receiver that calls back, and one that takes nothing ---------- */
{ const c = await make('Again', flat(MARKET)); await offer(maker, { ...one, pay: c, n: 30 }); await raw(eve, c, call(use('Again', 'set(uint256)'), [word(9)]), 10n ** 18n); const m0 = await coins(MARKET); r = await raw(eve, c, call(use('Again', 'go(uint256)'), [word(one.price)]));
  check(r.ok && num((await raw(bob, c, Buffer.from(use('Again', 'got()'), 'hex'))).out) === 0n && num((await ask('balanceOf', flat(c))).out) === 1n && await coins(MARKET) === m0, 'a wallet that buys again while it is paid gets one licence and no money of others'); }
{ const c = await make('Shut'); await offer(maker, { ...one, pay: c, n: 31 }); refused(await buy(bob, 10, OKB, one.price), 'NotPaid', 'a wallet that takes no money'); check(num((await ask('licenceOf', flat(bob), word(10))).out) === 0n, 'and nothing was sold'); }

/* ---------- the end of an offer, and of a maker ---------- */
refused(await raw(eve, MARKET, call(sel('close'), [word(1)])), 'NotYours', 'a stranger closes it'); check((await raw(ana, MARKET, call(sel('close'), [word(1)]))).ok, 'the wallet that is paid closes it');
refused(await raw(ana, MARKET, call(sel('close'), [word(1)])), 'OfferClosed', 'closed twice'); refused(await buy(ana, 1, OKB, one.price), 'OfferClosed', 'buying what is closed'); check(num((await ask('ownerOf', word(1))).out) === BigInt(bob), 'a licence that was sold stays good'); refused(await offer(maker, one), 'AlreadyOffered', 'the old signature after the end'); check((await offer(maker, { ...one, n: 77 })).ok, 'a new signature offers it again');
const end = sha(T('Kabto Seal v1 retire\n'), word(196), A(SEAL).bytes, maker.id, word(0), word(0).slice(24)); r = await raw(eve, SEAL, call(SJ.selectors[Object.keys(SJ.selectors).find((k) => k.startsWith('retire('))], [sha(maker.k.publicKey), maker.b.publicKey, word(0), word(0), slh.sign(maker.b.secretKey, end)]));
check(r.ok, 'the maker ends a stolen key in Kabto Seal, with the second key'); refused(await buy(eve, 11, OKB, one.price), 'MakerRetired', 'buying from a maker that has ended'); refused(await offer(maker, { ...one, n: 78 }), 'MakerRetired', 'a new offer with the stolen key'); check(num((await ask('look', word(11))).out, 9) === 0n && num((await ask('ownerOf', word(1))).out) === BigInt(bob), 'all its offers stop at once, and licences stay');
check((await offer(other, { ...one, n: 1 })).ok, 'another maker goes on');
console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
