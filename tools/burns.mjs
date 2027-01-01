#!/usr/bin/env node
// Refreshes site/burns.json: every burn of $KABTO, and what the project wallet got, so that a first visitor of the $KABTO page
// does not wait while the browser reads all blocks. It only reads, from the public X Layer servers. No key, no wallet, no package.
//   node tools/burns.mjs             goes on from the file that is there
//   node tools/burns.mjs --all       reads everything again from the first block
//   node tools/burns.mjs --check     writes nothing: is the file that is there right?
//   --rpc URL   another server       --out FILE   another file
// The file is written only when everything was read and the burns add up to what lies at the burn address, at the same block.
// Exit code: 0 good, 1 the numbers do not fit, 2 X Layer could not be read. After 1 and 2 the file is as it was.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TOKEN } from '../site/settings.js';
import { DEAD, START, hex, pack, unpack, walk } from '../site/token-log.js';

const RPC = ['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com'], ONE = 10n ** 18n;
const BEHIND = 60; // blocks: the newest ones could still change
const PAGE = 24_146_562n * ONE, ROUNDED = 10n * ONE; // what the rows in token.html add up to, each written without its decimals
class Stop extends Error { constructor(code, text) { super(text); this.code = code; } }
const args = process.argv.slice(2), o = { all: false, check: false, rpc: '', out: fileURLToPath(new URL('../site/burns.json', import.meta.url)) };
for (let i = 0; i < args.length; i++) {
  const k = args[i].replace(/^--/, '');
  if (k === 'all' || k === 'check') o[k] = true; else if ((k === 'rpc' || k === 'out') && args[i + 1]) o[k] = args[++i]; else { console.error('node tools/burns.mjs [--all | --check] [--rpc URL] [--out FILE]'); process.exit(2); }
}

const post = async (url, body) => (await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) })).json();
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
/** One question, asked again when the server is busy. */
async function one(url, method, params) {
  for (let turn = 0; ; turn++) {
    try { const a = await post(url, { jsonrpc: '2.0', id: 1, method, params }); if (a.error || a.result === undefined || a.result === null) throw new Error(a.error?.message ?? 'no answer'); return a.result; } catch (e) { if (turn === 3) throw e; await wait(500 * 2 ** turn); }
  }
}
/** Up to ten questions in one message, as the page does it. undefined for an answer that failed. */
const many = (url) => async (list) => {
  try { const a = await post(url, list.map(([method, params], id) => ({ jsonrpc: '2.0', id, method, params }))); if (!Array.isArray(a)) return list.map(() => undefined); return list.map((_, id) => { const x = a.find((r) => r?.id === id); return x && !x.error ? x.result : undefined; }); } catch { return list.map(() => undefined); }
};
const held = async (url, who, block) => {
  const r = await one(url, 'eth_call', [{ to: TOKEN.address, data: `0x70a08231${who.slice(2).toLowerCase().padStart(64, '0')}` }, hex(block)]);
  if (!/^0x[0-9a-f]{64}$/i.test(r)) throw new Error('no number'); return BigInt(r);
};
const show = (n) => `${(n / ONE).toLocaleString('en-US')}.${String(n % ONE).padStart(18, '0').slice(0, 2)}`;

const wallet = TOKEN.wallet.toLowerCase(), sum = (rows) => rows.reduce((n, m) => n + m.amount, 0n);
/** Throws when the rows cannot be all. Says how exact the comparison was. */
async function prove(url, { to, low, rows }) {
  if (low !== START + 1) throw new Stop(1, `The list begins at block ${low}, not at ${START + 1}.`);
  if (rows.some((m) => m.block < low || m.block > to || (m.to !== DEAD && m.to !== wallet)) || new Set(rows.map((m) => m.id)).size !== rows.length) throw new Stop(1, 'There is a row in the list that does not belong there.');
  const burned = sum(rows.filter((m) => m.to === DEAD)), end = await held(url, DEAD, to);
  let before = PAGE, exact = true;
  try { before = await held(url, DEAD, START); } catch { exact = false; } // a server that forgot old blocks: then the rows of the page, which are rounded
  const gap = end - before - burned, off = gap < 0n ? -gap : gap;
  if (off > (exact ? 0n : ROUNDED)) throw new Stop(1, `The burns do not add up: ${show(before)} before, ${show(burned)} in the list, but ${show(end)} at the burn address. They differ by ${show(off)}.`);
  if (exact && (before > PAGE ? before - PAGE : PAGE - before) > ROUNDED) throw new Stop(1, `The rows in token.html add up to ${show(PAGE)}, but the chain says ${show(before)} at block ${START}.`);
  // What the wallet sent is not in the list, so this one can only find that something is missing.
  try { const more = await held(url, wallet, to) - await held(url, wallet, START), got = sum(rows.filter((m) => m.to === wallet)) - sum(rows.filter((m) => m.from === wallet)); if (more > got) throw new Stop(1, `The wallet holds ${show(more - got)} more than the list explains.`); } catch (e) { if (e instanceof Stop) throw e; exact = false; }
  return { end, exact };
}

async function run(url) {
  if (Number(await one(url, 'eth_chainId', [])) !== 196) throw new Error('this is not X Layer');
  const head = Number(await one(url, 'eth_blockNumber', [])) - BEHIND; if (!(head > START)) throw new Error('no block number');
  let state = null; try { state = unpack(JSON.parse(readFileSync(o.out, 'utf8')), TOKEN.address); } catch { /* none yet */ }
  if (o.check) { if (!state) throw new Stop(1, 'There is no list in the file.'); return { state, ...await prove(url, state) }; }
  if (o.all || !state || state.low !== START + 1 || state.to > head) state = null;
  if (state) try { await prove(url, state); } catch (e) { if (!(e instanceof Stop)) throw e; console.log(`The list that is there is not right, so all is read again. ${e.message}`); state = null; }
  console.log(`${new URL(url).host}: blocks ${(state?.to ?? START) + 1} to ${head}`);
  let said = 0; const from = state?.to ?? START;
  state = await walk(many(url), head, { token: TOKEN.address, wallet, state, seen: (s) => { const n = Math.floor(100 * (s.to === head && from === START ? head - s.low + 1 : s.to - from) / (head - from)); if (n >= said + 10) { said = n; console.log(`${n}% read`); } } });
  for (const m of state.rows) if (!m.time) { m.time = Number((await one(url, 'eth_getBlockByNumber', [hex(m.block), false])).timestamp) * 1000; if (!(m.time > 0)) throw new Error('a block without a time'); }
  const proof = await prove(url, state);
  const { rows, ...top } = pack(TOKEN.address, state), text = `${JSON.stringify(top).slice(0, -1)},"rows":[${rows.map((r) => `\n${JSON.stringify(r)}`).join(',')}\n]}\n`;
  if (!unpack(JSON.parse(text), TOKEN.address)) throw new Stop(1, 'The page could not read this list.');
  writeFileSync(`${o.out}.new`, text); renameSync(`${o.out}.new`, o.out); // whole or not at all
  return { state, ...proof };
}

let failed = null;
for (const url of o.rpc ? [o.rpc] : RPC) {
  try {
    const { state, end, exact } = await run(url), burns = state.rows.filter((m) => m.to === DEAD);
    console.log(`Good. ${burns.length} burns in the list, up to block ${state.to}. With those in token.html they are the ${show(end)} $KABTO at the burn address${exact ? ', to the last digit' : ', compared without decimals, because this server does not know old blocks'}.`);
    failed = null; break;
  } catch (e) { console.error(`${new URL(url).host}: ${e.message}`); if (failed?.code !== 1) failed = e; } // the other server may know better
}
if (failed) { console.error(o.check ? 'Not shown to be right.' : 'Nothing was written.'); process.exitCode = failed instanceof Stop ? failed.code : 2; }
