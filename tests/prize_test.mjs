// The page of the prize and its contract say the same: address, key, message, the call that takes the prize.
import a from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { BURNED, END, PRIZE, TOKEN, WON, WORDS, addressFault, claimCall, keccak, outcome, prizeKey, prizeMessage, readEvent, readSignature, stateOf, written } from '../app/js/prize-call.js';
const J = JSON.parse(readFileSync(new URL('../app/prize-contract.json', import.meta.url), 'utf8')), sol = readFileSync(new URL('../contracts/KabtoPrize.sol', import.meta.url), 'utf8');
let n = 0; const ok = async (what, f) => { await f(); n++; console.log('ok   ', what); };
await ok('the address, the words and the end are those of the contract', () => { a.equal(PRIZE, J.address); a.ok(sol.includes(`WORDS = "${WORDS}"`)); a.ok(sol.includes(`END = ${END};`)); a.equal(new Date(END * 1000).toISOString(), '2027-01-07T00:00:00.000Z'); });
await ok('the key is 61 hashes of the words', async () => { const k = await prizeKey(); a.equal(k.length, 1952); a.deepEqual(Buffer.from(k.slice(64, 96)), createHash('sha256').update(WORDS).update(Buffer.from([2])).digest()); });
await ok('another winner has another message', async () => a.notDeepEqual(await prizeMessage(`0x${'1'.repeat(40)}`), await prizeMessage(`0x${'2'.repeat(40)}`)));
await ok('a signature: hex with 0x and spaces, and nothing else', () => { const h = 'ab'.repeat(3309); a.equal(readSignature(`0x${h}`).length, 3309); a.equal(readSignature(` ${h.slice(0, 100)}\n${h.slice(100)} `).length, 3309); for (const x of ['', h.slice(2), `${h}00`, h.replace('a', 'g')]) a.equal(readSignature(x), null); });
await ok('the call is laid out as the contract reads it', () => { const c = claimCall(`0x${'1'.repeat(40)}`, new Uint8Array(3309).fill(1)); a.ok(c.startsWith(`0x${J.selectors['claim(address,bytes)']}`)); a.equal((c.length - 10) % 64, 0); a.equal(Number(`0x${c.slice(10 + 128, 10 + 192)}`), 3309); });
await ok('keccak: the known answer, and the names of the two events', () => { a.equal(keccak(''), 'c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470'); a.equal(keccak('transfer(address,uint256)').slice(0, 8), 'a9059cbb'); a.equal(WON, '0x8b01f9dd0400d6a1e84369a5fb8f6033934856ffa8ebadd707dca302ab551695'); a.equal(BURNED, '0xd83c63197e8e676d80ab0122beba9a9d20f3828839e9a1d6fe81d242e9cd7e6e'); for (const [name, sel] of Object.entries(J.selectors)) a.equal(keccak(name).slice(0, 8), sel, name); });
await ok('an address with a mistake, or that nobody holds, is found', () => {
  for (const x of ['0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed', '0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359']) { a.equal(written(x.toLowerCase()), x); for (const y of [x, x.toLowerCase(), `0x${x.slice(2).toUpperCase()}`]) a.equal(addressFault(y), '', y); }
  a.equal(addressFault('0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAeD'), 'typo'); a.equal(addressFault('0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAee'), 'typo'); for (const x of ['', '0x12', `0x${'g'.repeat(40)}`]) a.equal(addressFault(x), 'shape'); for (const x of [PRIZE, TOKEN, `0x${'0'.repeat(40)}`, `0x${'0'.repeat(36)}dEaD`]) a.equal(addressFault(x), 'nobody', x);
});
await ok('one word for what the page shows', () => {
  const s = (o) => stateOf({ code: 'c', deployed: 'c', held: 5n, time: END - 1, event: null, ...o });
  a.deepEqual([s({ code: '0x' }), s({ code: 'x' }), s({ held: 0n }), s({}), s({ time: END }), s({ time: END, held: 0n }), s({ held: 0n, event: { kind: 'won', amount: 9n } }), s({ event: { kind: 'burned', amount: 9n } }), s({ event: { kind: 'won', amount: 4n } })], ['absent', 'different', 'empty', 'filled', 'over', 'gone', 'won', 'burned', 'filled']);
});
await ok('the end of the prize is found when a server answers only for few blocks at a time, and strange events are left out', async () => {
  const log = (t, amount, block, more = {}) => ({ address: PRIZE, topics: t === WON ? [WON, `0x${'0'.repeat(24)}${'ab'.repeat(20)}`] : [t], data: `0x${amount.toString(16).padStart(64, '0')}`, blockNumber: `0x${block.toString(16)}`, transactionHash: `0x${'7'.repeat(64)}`, ...more }), height = 9_000_000, time = Date.UTC(2027, 0, 8) / 1000;
  const all = [log(WON, 100n, height - 90_000), log(BURNED, 1n, height - 5), log(WON, 999n, height - 6, { address: TOKEN }), log(WON, 998n, height - 7, { removed: true })], was = globalThis.fetch; let asked = 0;
  globalThis.fetch = async (_, o) => { asked++; const [q] = JSON.parse(o.body).params, x = Number(q.fromBlock), y = Number(q.toBlock); return { json: async () => (y - x >= 50_000 ? { error: { message: 'range' } } : { result: all.filter((l) => Number(l.blockNumber) >= x && Number(l.blockNumber) <= y) }) }; };
  try { const e = await outcome({ height, time }, ['http://x']); a.equal(e.kind, 'won'); a.equal(e.amount, 100n); a.equal(e.who, `0x${'ab'.repeat(20)}`); a.ok(asked < 40, String(asked)); } finally { globalThis.fetch = was; }
  a.equal(readEvent({ topics: [WON] }), null);
});
console.log(`${n} passed`);
