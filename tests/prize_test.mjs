// The page of the prize and its contract say the same: address, key, message, the call that takes the prize.
import a from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { END, PRIZE, WORDS, claimCall, prizeKey, prizeMessage, readSignature } from '../app/js/prize-call.js';
const J = JSON.parse(readFileSync(new URL('../app/prize-contract.json', import.meta.url), 'utf8')), sol = readFileSync(new URL('../contracts/KabtoPrize.sol', import.meta.url), 'utf8');
let n = 0; const ok = async (what, f) => { await f(); n++; console.log('ok   ', what); };
await ok('the address, the words and the end are those of the contract', () => { a.equal(PRIZE, J.address); a.ok(sol.includes(`WORDS = "${WORDS}"`)); a.ok(sol.includes(`END = ${END};`)); a.equal(new Date(END * 1000).toISOString(), '2027-01-07T00:00:00.000Z'); });
await ok('the key is 61 hashes of the words', async () => { const k = await prizeKey(); a.equal(k.length, 1952); a.deepEqual(Buffer.from(k.slice(64, 96)), createHash('sha256').update(WORDS).update(Buffer.from([2])).digest()); });
await ok('another winner has another message', async () => a.notDeepEqual(await prizeMessage(`0x${'1'.repeat(40)}`), await prizeMessage(`0x${'2'.repeat(40)}`)));
await ok('a signature: hex with 0x and spaces, and nothing else', () => { const h = 'ab'.repeat(3309); a.equal(readSignature(`0x${h}`).length, 3309); a.equal(readSignature(` ${h.slice(0, 100)}\n${h.slice(100)} `).length, 3309); for (const x of ['', h.slice(2), `${h}00`, h.replace('a', 'g')]) a.equal(readSignature(x), null); });
await ok('the call is laid out as the contract reads it', () => { const c = claimCall(`0x${'1'.repeat(40)}`, new Uint8Array(3309).fill(1)); a.ok(c.startsWith(`0x${J.selectors['claim(address,bytes)']}`)); a.equal((c.length - 10) % 64, 0); a.equal(Number(`0x${c.slice(10 + 128, 10 + 192)}`), 3309); });
console.log(`${n} passed`);
