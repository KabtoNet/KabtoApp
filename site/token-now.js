// token-now.js: the numbers on the $KABTO page, read from X Layer by the browser of the visitor. It only reads.
// The page already holds the numbers of the last check, with their date. They stay when the chain does not answer.
import { TOKEN } from './settings.js';

const RPC = ['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com'], DEAD = '000000000000000000000000000000000000dead', ONE = 10n ** 18n;
const right = (a) => /^0x[0-9a-fA-F]{40}$/.test(a ?? '');
const put = (name, text) => { for (const n of document.querySelectorAll(`[data-now="${name}"]`)) n.textContent = text; };
const whole = (n) => ((n + ONE / 2n) / ONE).toLocaleString('en-US');

async function ask(url, calls) {
  const answers = await Promise.all(calls.map(async ([method, params], id) => {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id, method, params }), signal: AbortSignal.timeout(9000), credentials: 'omit', referrerPolicy: 'no-referrer' });
    return (await r.json()).result;
  }));
  if (!answers.every((a) => /^0x[0-9a-f]{1,64}$/i.test(a ?? ''))) throw new Error('no number');
  return answers.map(BigInt);
}

async function read() {
  const call = (to, data) => ['eth_call', [{ to, data }, 'latest']], held = (a) => call(TOKEN.address, `0x70a08231${a.toLowerCase().padStart(64, '0')}`); // balanceOf
  const calls = [['eth_chainId', []], ['eth_blockNumber', []], call(TOKEN.address, '0x18160ddd'), held(DEAD), held(TOKEN.wallet.slice(2)), call(TOKEN.fees, '0x209d2b04')]; // totalSupply, totalQuoteSentToMarketing
  for (const url of RPC) try { return await ask(url, calls); } catch { /* the second server, then the numbers of the page */ }
  return null;
}

function show([chain, block, supply, burned, ours, fees]) {
  if (chain !== 196n || !supply || burned > supply) return;
  const share = Number((burned * 10_000n) / supply) / 100;
  put('when', `Read from X Layer by your browser just now, at block ${block.toLocaleString('en-US')}.`);
  put('burned', whole(burned)); put('share', `${share.toFixed(2)}% of all $KABTO`); put('left', whole(supply - burned));
  put('fees', `${(Number(fees / 10n ** 12n) / 1e6).toLocaleString('en-US', { maximumFractionDigits: 2 })} OKB`);
  put('ours', whole(ours)); if (ours) put('ours-note', 'More than on 31 December 2026, when it held none');
  squares = Number((burned * 1000n) / supply); put('squares', squares.toLocaleString('en-US')); draw(0);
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
  read().then((n) => { if (n) show(n); });
}
