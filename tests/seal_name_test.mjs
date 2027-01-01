// node tests/seal_name_test.mjs    "Sealed by": which names may be shown, the burn that X Layer has to show, and the link that carries it.
import { DEAD, NAME_BURN, burnCall, burned, nameOf } from '../app/js/seal-name.js';
import { TOKEN } from '../app/js/prize-call.js';
import { openLink } from '../app/js/seal-link.js';

let bad = 0;
const ok = (yes, what) => { bad += !yes; console.log(yes ? 'ok   ' : 'FAIL ', what); };

/* ---------- names ---------- */
for (const n of ['Alice', '@alice_dev', 'Jérôme', 'Иван', '山田太郎', 'やまだ', '김철수', 'Kabto 2027']) ok(nameOf(n) === n, `shown: ${n}`);
for (const [n, why] of [['Аlice', 'a Cyrillic A among Latin letters'], ['Ali\u200bce', 'a letter that shows nothing'], ['Ali\u202ece', 'a letter that turns the text around'], ['  ', 'nothing'], ['12345', 'no letter'], ['Alice  B', 'two spaces'], ['a'.repeat(41), 'more than 40 letters'], ['\u3164', 'a Hangul filler']])
  ok(nameOf(n) === '', `refused: ${why}`);

/* ---------- the burn ---------- */
const from = '0x' + '12'.repeat(20), word = (a) => '0x' + a.slice(2).padStart(64, '0'), T = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', tx = '0x' + 'ab'.repeat(32);
ok(burnCall() === `0xa9059cbb${DEAD.slice(2).padStart(64, '0')}${NAME_BURN.toString(16).padStart(64, '0')}`, 'the burn is a transfer of 100,000 $KABTO to the dead address');
const chain = (receipt) => { globalThis.fetch = async (_, o) => { const q = JSON.parse(o.body); const one = (x) => ({ jsonrpc: '2.0', id: x.id, result: receipt }); return new Response(JSON.stringify(Array.isArray(q) ? q.map(one) : one(q))); }; };
const log = (over = {}) => ({ address: TOKEN, topics: [T, word(from), word(DEAD)], data: '0x' + NAME_BURN.toString(16), ...over });
const urls = ['http://chain.test'];
chain({ status: '0x1', logs: [log()] }); ok(await burned(tx, from, urls), 'a burn of 100,000 from this wallet counts');
chain({ status: '0x1', logs: [log({ data: '0x' + (NAME_BURN - 1n).toString(16) })] }); ok(!await burned(tx, from, urls), 'one unit less does not');
chain({ status: '0x1', logs: [log({ topics: [T, word('0x' + '34'.repeat(20)), word(DEAD)] })] }); ok(!await burned(tx, from, urls), 'a burn from another wallet does not');
chain({ status: '0x1', logs: [log({ topics: [T, word(from), word('0x' + '56'.repeat(20))] })] }); ok(!await burned(tx, from, urls), 'a transfer to somebody does not');
chain({ status: '0x1', logs: [log({ address: '0x' + '78'.repeat(20) })] }); ok(!await burned(tx, from, urls), 'another token does not');
chain({ status: '0x0', logs: [log()] }); ok(!await burned(tx, from, urls), 'a failed transaction does not');
ok(!await burned('0x12', from, urls), 'a hash that is no hash is not asked');

/* ---------- the link ---------- */
const t = 'cd'.repeat(32), b = 'ef'.repeat(32), r = await openLink(`#t=${t}&n=&b=${b}`);
ok(r.tx === `0x${t}` && r.burn === `0x${b}`, 'a short link carries the burn');
ok((await openLink(`#t=${t}&n=&b=xyz`)).burn === null, 'a damaged burn is dropped, the seal stays');
console.log(bad ? `FAILED ${bad}` : 'all passed'); process.exit(bad ? 1 : 0);
