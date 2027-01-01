// node tests/burns_test.mjs    tools/burns.mjs against a stand-in for an X Layer server. Every number here is made up.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOKEN } from '../site/settings.js';
import { DEAD, START, unpack } from '../site/token-log.js';

let bad = 0; const ok = (yes, what) => { bad += !yes; console.log(yes ? 'ok   ' : 'FAIL ', what); };
const EVENT = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', ONE = 10n ** 18n, FEES = TOKEN.fees.toLowerCase(), WALLET = TOKEN.wallet.toLowerCase(), POOL = `0x${'9'.repeat(40)}`;
const pad = (a) => `0x${a.slice(2).padStart(64, '0')}`, hex = (n) => `0x${n.toString(16)}`, BEFORE = 24_146_562n * ONE + 123n;
const w = { head: START + 5060, moves: [[START + 10, FEES, DEAD, 5n * ONE + 7n], [START + 1200, POOL, WALLET, 40n * ONE], [START + 1300, WALLET, DEAD, 40n * ONE], [START + 4999, FEES, DEAD, 9n]], hide: null, old: true, chain: 196, asked: [], busy: 0 };
const held = (who, block) => (who === DEAD ? BEFORE : 0n) + w.moves.reduce((n, [b, from, to, x]) => (b > block ? n : n + (to === who ? x : 0n) - (from === who ? x : 0n)), 0n);
function answer({ id, method, params: [a, b] }) {
  w.asked.push(method); let r;
  if (method === 'eth_chainId') r = hex(w.chain);
  if (method === 'eth_blockNumber') r = hex(w.head);
  if (method === 'eth_getBlockByNumber') r = { timestamp: hex(1_798_694_541 + Number(a) - START) };
  if (method === 'eth_call' && (w.old || Number(b) > w.head - 128)) r = pad(hex(held(`0x${a.data.slice(-40)}`, Number(b))));
  if (method === 'eth_getLogs' && Number(a.toBlock) - Number(a.fromBlock) < 100 && !(w.busy-- > 0)) r = w.moves.filter(([n, , to]) => n >= Number(a.fromBlock) && n <= Number(a.toBlock) && a.topics[2].includes(pad(to)) && n !== w.hide).map(([n, from, to, x]) => ({ address: TOKEN.address, topics: [EVENT, pad(from), pad(to)], data: pad(hex(x)), blockNumber: hex(n), transactionHash: pad(hex(n)), logIndex: '0x1' }));
  return { jsonrpc: '2.0', id, ...(r === undefined ? { error: { code: -32000, message: 'no' } } : { result: r }) };
}
const server = createServer((q, a) => { let t = ''; q.on('data', (d) => { t += d; }); q.on('end', () => { const o = JSON.parse(t); a.end(JSON.stringify(Array.isArray(o) ? o.map(answer) : answer(o))); }); });
await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
const dir = mkdtempSync(join(tmpdir(), 'kabto-burns-')), out = join(dir, 'burns.json'), tool = fileURLToPath(new URL('../tools/burns.mjs', import.meta.url));
const run = (...more) => new Promise((yes) => { w.asked = []; const p = spawn(process.execPath, [tool, '--rpc', `http://127.0.0.1:${server.address().port}`, '--out', out, ...more]); let said = ''; p.stdout.on('data', (d) => { said += d; }); p.stderr.on('data', (d) => { said += d; }); p.on('close', (code) => yes({ code, said })); });
const file = () => readFileSync(out, 'utf8'), list = () => unpack(JSON.parse(file()), TOKEN.address), logs = () => w.asked.filter((m) => m === 'eth_getLogs').length;

writeFileSync(out, '{}'); w.busy = 3;
let r = await run(), l = list();
ok(r.code === 0 && /to the last digit/.test(r.said), 'an empty file is filled, also when the server is busy at first');
ok(l?.low === START + 1 && l.to === START + 5000 && l.rows.length === 4 && l.rows.every((m) => m.time > 0) && l.rows[3].amount === 5n * ONE + 7n, 'the page can read it: all rows, their times, and nothing from the newest 60 blocks');
r = await run('--check'); ok(r.code === 0 && logs() === 0, '--check says that it is right, without reading all blocks again');
w.head += 300; w.moves.push([w.head - 100, FEES, DEAD, 3n * ONE]); r = await run(); ok(r.code === 0 && logs() <= 5 && list().rows.length === 5, 'the next time it reads only what is new');

let was = file(); w.head += 300; w.moves.push([w.head - 200, FEES, DEAD, 77n]); w.hide = w.head - 200; r = await run();
ok(r.code === 1 && /do not add up/.test(r.said) && file() === was, 'a server that leaves out one burn, however small: nothing is written'); w.hide = null;
w.moves.push([w.head - 90, POOL, WALLET, 5n * ONE]); w.hide = w.head - 90; r = await run(); ok(r.code === 1 && /more than the list explains/.test(r.said) && file() === was, 'or a purchase of the wallet'); w.hide = null;
w.chain = 1; r = await run(); ok(r.code === 2 && file() === was, 'another chain: nothing is written'); w.chain = 196;
w.busy = 1e9; r = await run(); ok(r.code === 2 && file() === was, 'a server that stops answering: nothing is written'); w.busy = 0;

r = await run(); was = file(); const lie = JSON.parse(was); const row = lie.rows.find((x) => x[4] === DEAD); row[5] = String(BigInt(row[5]) + 1n); writeFileSync(out, JSON.stringify(lie));
r = await run('--check'); ok(r.code === 1, 'one digit of a burn changed in the file: --check finds it');
r = await run(); ok(r.code === 0 && /not right/.test(r.said) && file() === was, 'and the next run reads everything again');
w.old = false; r = await run('--all'); ok(r.code === 0 && /without decimals/.test(r.said), 'a server that forgot old blocks: compared with the rows of the page, and it says so');
server.close(); rmSync(dir, { recursive: true });
console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
