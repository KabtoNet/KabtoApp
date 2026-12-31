// token-now.js: the numbers and the two lists on the $KABTO page, read from X Layer by the browser of the visitor, again and again while it looks. It only reads.
// The page already holds the numbers of the last check, with their date. They stay when the chain does not answer.
import { TOKEN } from './settings.js';
import { DEAD as BURN, hex, keep, kept, readSent, upTo } from './token-log.js';

const RPC = ['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com'], DEAD = '000000000000000000000000000000000000dead', ONE = 10n ** 18n;
const right = (a) => /^0x[0-9a-fA-F]{40}$/.test(a ?? '');
const put = (name, text) => { for (const n of document.querySelectorAll(`[data-now="${name}"]`)) n.textContent = text; };
const whole = (n) => ((n + ONE / 2n) / ONE).toLocaleString('en-US');

async function post(url, method, params) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(9000), credentials: 'omit', referrerPolicy: 'no-referrer' });
  const a = await r.json(); if (a.error || a.result === undefined) throw new Error('no answer');
  return a.result;
}
/** Several questions in one message. An answer that failed is undefined. A server that takes no lists is asked one by one. */
async function many(url, list) {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(list.map(([method, params], id) => ({ jsonrpc: '2.0', id, method, params }))), signal: AbortSignal.timeout(15_000), credentials: 'omit', referrerPolicy: 'no-referrer' }), a = await r.json();
    if (Array.isArray(a)) return list.map((_, id) => { const x = a.find((o) => o?.id === id); return x && !x.error ? x.result : undefined; });
  } catch { return list.map(() => undefined); }
  return Promise.all(list.map(([m, p]) => post(url, m, p).catch(() => undefined)));
}
const okb = (n) => `${(Number(n / 10n ** 12n) / 1e6).toLocaleString('en-US', { maximumFractionDigits: 2 })} OKB`;

let server = '';
async function read() {
  const call = (to, data) => ['eth_call', [{ to, data }, 'latest']], held = (a) => call(TOKEN.address, `0x70a08231${a.toLowerCase().padStart(64, '0')}`); // balanceOf
  const calls = [['eth_chainId', []], ['eth_blockNumber', []], call(TOKEN.address, '0x18160ddd'), held(DEAD), held(TOKEN.wallet.slice(2)), call(TOKEN.fees, '0x209d2b04'), ['eth_getBalance', [TOKEN.wallet, 'latest']], ['eth_getTransactionCount', [TOKEN.wallet, 'latest']]]; // totalSupply, totalQuoteSentToMarketing
  for (const url of RPC) try {
    const answers = await Promise.all(calls.map(([m, p]) => post(url, m, p)));
    if (!answers.every((a) => /^0x[0-9a-f]{1,64}$/i.test(a ?? ''))) throw new Error('no number');
    server = url; return answers.map(BigInt);
  } catch { /* the second server, then the numbers of the page */ }
  return null;
}

function show([chain, block, supply, burned, ours, fees, coins]) {
  if (chain !== 196n || !supply || burned > supply) return false;
  const share = Number((burned * 10_000n) / supply) / 100;
  put('when', `Live from X Layer, read by your browser at block ${block.toLocaleString('en-US')}. It looks again every 15 seconds.`);
  put('burned', whole(burned)); put('share', `${share.toFixed(2)}% of all $KABTO`); put('left', whole(supply - burned));
  put('fees', okb(fees)); put('fees-note', `The project wallet holds ${okb(coins)} now`);
  put('ours', whole(ours)); if (ours) put('ours-note', 'More than on 31 December 2026, when it held none');
  squares = Number((burned * 1000n) / supply); put('squares', squares.toLocaleString('en-US')); draw(0); document.querySelector('.token-now').dataset.live = 'yes';
  return true;
}

/* ---------- the two lists ---------- */
const FEW = 7, BEFORE = 24_146_562n, SEAL = '0x2f9d654c82d59c041d2d51049933100b12747b1c'; // BEFORE: what the burns in the HTML add up to
const time = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' });
const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
function row({ tx, time: at, what, amount, isNew }) {
  const tr = document.createElement('tr'), cell = (kid) => { const td = document.createElement('td'); td.append(kid); tr.append(td); }, when = document.createElement('time'), see = document.createElement('a'), said = at ? time.format(at) : 'Not read';
  if (at) when.dateTime = new Date(at).toISOString(); when.textContent = said;
  Object.assign(see, { href: `https://www.okx.com/web3/explorer/xlayer/tx/${tx}`, target: '_blank', rel: 'noopener noreferrer', textContent: 'See it' }); see.setAttribute('aria-label', `See it on the explorer: ${what}, ${said}`);
  cell(when); cell(what); cell(amount); cell(see); if (isNew) tr.className = 'is-new';
  return tr;
}
const lists = ['burns', 'wallet'].map((name) => { const box = document.querySelector(`[data-list="${name}"]`), body = box?.querySelector('tbody'); return body && { box, body, old: [...body.rows], open: false, said: '', drawn: null }; });
/** The rows of the page stay under the live ones. What was not there a moment ago lights up. */
function fill(list, live, again) {
  const fresh = live.filter((r) => !list.old.some((o) => o.querySelector('a').href.endsWith(r.tx))), said = fresh.map((r) => `${r.id} ${r.time}`).join(); if (said === list.said) return; list.said = said;
  const rows = [...fresh.map((r) => row({ ...r, isNew: list.drawn && !list.drawn.has(r.id) })), ...list.old]; list.drawn = new Set(fresh.map((r) => r.id));
  rows.forEach((r, i) => { r.hidden = !list.open && i >= FEW; }); list.body.replaceChildren(...rows);
  if (rows.length <= FEW || list.open) return;
  list.more ??= Object.assign(document.createElement('button'), { type: 'button', className: 'btn btn-s btn-line token-more', onclick() { list.open = true; const at = list.body.rows[FEW]; for (const r of list.body.rows) r.hidden = false; list.more.remove(); at.querySelector('a').focus(); again(); } });
  list.more.textContent = `Show all ${rows.length}`; if (!list.more.isConnected) list.box.append(list.more);
}
const signed = (n) => `${n < 0n ? '−' : '+'}${whole(n < 0n ? -n : n)}`;
let log = kept(TOKEN.address), sent = null, counted = -1n, busy = false;
async function readLists(numbers) {
  if (busy || !lists.every(Boolean)) return; busy = true;
  const [, block, , burned, , , , count] = numbers, rpc = (m, p) => post(server, m, p), wallet = TOKEN.wallet.toLowerCase(), fees = TOKEN.fees.toLowerCase(), head = Number(block), again = () => { readLists(numbers); };
  try {
    const told = (part) => { if (!lists[0].drawn) put('burns-line', `Reading the newer burns from X Layer: ${Math.round(part * 100)}%`); };
    log = await upTo((list) => many(server, list), head, { token: TOKEN.address, wallet, old: log, sells: count !== counted, told });
    if (count !== counted) { sent = await readSent(rpc, { wallet, head }); counted = count; }
    const burns = log.rows.filter((m) => m.to === BURN), ours = log.rows.filter((m) => m.from === wallet || m.to === wallet);
    // The time of a row is the time of its block: asked for once, and only for rows that are seen.
    const need = [...burns.slice(0, lists[0].open ? 800 : FEW), ...ours.slice(0, lists[1].open ? 800 : FEW)].filter((m) => !m.time);
    const work = async () => { for (let m; (m = need.shift());) try { m.time = Number((await rpc('eth_getBlockByNumber', [hex(m.block), false])).timestamp) * 1000 || 0; } catch { /* next time */ } };
    await Promise.all(Array.from({ length: 6 }, work));
    keep(TOKEN.address, head, log.rows);
    fill(lists[0], burns.map((m) => ({ ...m, what: m.from === fees ? 'From the fees' : m.from === wallet ? 'By the project wallet' : `By ${short(m.from)}`, amount: whole(m.amount) })), again);
    const moved = new Set(ours.map((m) => m.tx));
    const others = (sent?.list ?? []).filter((t) => !moved.has(t.tx)).map((t) => ({ ...t, id: t.tx, what: !t.to ? 'Put a contract on X Layer' : t.to === SEAL ? 'Recorded a seal' : t.to === wallet ? 'Changed a setting of the wallet' : t.value && t.plain ? `Sent ${okb(t.value)} to ${short(t.to)}` : `Used the contract ${short(t.to)}${t.value ? `, with ${okb(t.value)}` : ''}`, amount: '0' }));
    fill(lists[1], [...ours.map((m) => ({ ...m, what: m.to === BURN ? 'Burned' : m.from === wallet ? `Sold, or sent to ${short(m.to)}` : `Bought, or got from ${short(m.from)}`, amount: signed(m.from === wallet ? -m.amount : m.amount) })), ...others].sort((a, b) => b.block - a.block), again);
    const all = (burns.length + lists[0].old.length).toLocaleString('en-US'), gap = burned - BEFORE * ONE - burns.reduce((n, m) => n + m.amount, 0n), off = gap < 0n ? -gap : gap;
    put('burns-line', off < 10n * ONE ? `All ${all} burns, newest first. Together they are the number above.` : `${all} burns, newest first. The number above differs by ${whole(off)} from this list.`);
    put('wallet-line', `Live, newest first. The wallet has sent ${count.toLocaleString('en-US')} transactions in all.${sent ? '' : ' Newer ones that moved no $KABTO could not be read here: see the explorer.'}`);
  } catch (e) { console.warn(`token-now: ${e.message}`); if (!lists[0].drawn) put('burns-line', 'X Layer did not say which burns are newer. This list goes up to 31 December 2026, 05:22 UTC. All of them are in the number above.'); }
  busy = false;
}

// The whole supply as 1,000 squares. The burned ones glow a little, or stand still for someone who asked for less motion.
const canvas = document.querySelector('[data-supply]'), pen = canvas?.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)');
let squares = 24, W = 0, across = 100, cell = 0, seen = false, going = 0;
function measure() {
  W = canvas.clientWidth; if (!W) return;
  across = W < 640 ? 40 : 100; cell = W / across; const H = cell * (1000 / across), k = Math.min(2, devicePixelRatio || 1);
  canvas.style.aspectRatio = `${across} / ${1000 / across}`; canvas.width = W * k; canvas.height = H * k; pen.setTransform(k, 0, 0, k, 0, 0); draw(0);
}
function draw(now) {
  if (!cell) return; const gap = cell > 10 ? 3 : 2; pen.clearRect(0, 0, W, cell * 1000 / across);
  for (let i = 0; i < 1000; i++) {
    const x = (i % across) * cell, y = Math.floor(i / across) * cell, hot = i < squares; pen.fillStyle = hot ? '#f3f0ec' : '#292524';
    pen.globalAlpha = hot && !still.matches ? .72 + .28 * Math.sin(now / 420 + i * 2.4) * Math.sin(now / 170 + i) : 1; pen.fillRect(x, y, cell - gap, cell - gap);
  }
  pen.globalAlpha = 1;
}
function frame(now) { going = 0; if (!seen || document.hidden || still.matches) return; draw(now); going = requestAnimationFrame(frame); }
const run = () => { if (!going) going = requestAnimationFrame(frame); };

if (canvas && right(TOKEN.address) && right(TOKEN.wallet) && right(TOKEN.fees)) {
  for (const a of document.querySelectorAll('[data-now="wallet"]')) a.href = `https://www.okx.com/web3/explorer/xlayer/address/${TOKEN.wallet}`;
  new ResizeObserver(() => { if (Math.abs(canvas.clientWidth - W) > 1) measure(); }).observe(canvas);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); }).observe(canvas);
  document.addEventListener('visibilitychange', run); still.addEventListener('change', () => { draw(0); run(); });
  // Again after each answer, while somebody looks.
  const look = async () => { if (!document.hidden) { const n = await read(); if (n && show(n)) await readLists(n); } setTimeout(look, 15_000); };
  look();
}
