// market.js: the page market.html. One sentence, "I need my AI to ...", and the skill that fits. Everybody reads the whole text before
// paying, and can use it for themselves for nothing. What is sold is the licence to use it at work: market-pay.js. Selling: market-sell.js.
// Addresses: #12 is an offer, #12-pay its sale, #licence-12 a licence, #sell the sheet of a seller, #put the contract, for the owner.
import { CHAIN } from './chain.js';
import { me } from './maker.js';
import { KABTO_PERCENT, MARKET, closeCall, coinOf, howMany, readOffer, showPrice } from './market-call.js';
import { exampleOf, find, index, jobOf, title } from './market-find.js';
import * as S from './seal.js';
import { look } from './skill-check.js';
import { parseSkillMd, saveSkill, setEnabled } from './skills.js';
import { $, button, copy, el } from './ui.js';
import { landed, send, wallet, walletAddress } from './wallet.js';
import { W } from './words.js';
import { shell } from './shell.js';
shell('skills'); // the sidebar of the app around this page

export const T = W.market, urls = CHAIN.rpcUrls;
const page = $('market'), AT_ONCE = 6, FIRST = 24, LINES = 8;
export const out = (href, text) => el('a', { href, target: '_blank', rel: 'noopener noreferrer', textContent: text }), txLink = (tx) => out(`${CHAIN.explorer}/tx/${tx}`, T.tx);
export const p = (text, className = '') => el('p', { className, textContent: text }), row = (...kids) => el('div', { className: 'm-row' }, ...kids);
export const live = (className = 'm-said') => { const n = el('p', { className }); n.setAttribute('role', 'status'); return n; };
export const word = (text, act) => button(text, act, 'm-word');
export const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`, cost = (o) => { const c = coinOf(o.token); return o.price ? `${showPrice(o.price, c.places)} ${c.name}` : T.free; };
export const linkTo = (hash) => `https://www.kabto.cloud/app/market#${hash}`;
export const why = (e) => (e?.code === 4001 ? T.no : T.why[e?.why] ?? (e?.message === 'chain' ? W.xlayer.wrongChain : e?.message === 'funds' ? T.funds(S.okb(e.fee), S.okb(e.balance)) : e?.kind === 'offline' ? W.xlayer.offline : e?.kind === 'missing' ? T.absent : `${W.xlayer.other} ${e?.detail ?? e?.message ?? ''}`));
/** A button that keeps the focus while it works. */
export const worker = (text, act, className) => { const b = button(text, async () => { if (b.ariaDisabled === 'true') return; b.ariaDisabled = 'true'; try { await act(b); } finally { b.ariaDisabled = 'false'; } }, className); return b; };
/** One transaction, with every step said in one line: for selling and stopping. It throws when it is not done. */
export async function pay(provider, to, data, said) {
  const tx = await send(provider, to, data, { tell: (what, d) => { if (what === 'other') said.textContent = W.seal.switching; if (what === 'fee') said.textContent = W.seal.feeAsk(d.fee === null ? '' : S.okb(d.fee)); } });
  said.textContent = W.seal.waiting; said.append(' ', txLink(tx)); const ok = await landed(tx, urls);
  if (!ok) throw Object.assign(new Error('tx'), { detail: ok === null ? T.late : T.failed, tx }); return tx;
}
/** The wallet and its address, after a yes. null: there is none. */
export async function connect(from) { const w = await wallet(from, W.xlayer.which); if (!w) return null; const at = (await walletAddress(w) ?? '').toLowerCase(); if (!at) throw new Error('tx'); return { w, at }; }

/* ---------- the skills ---------- */

const seen = new Map(); // id -> x: what the page knows of a skill. Those of the time before the market opens have negative numbers.
let open = false, from = 0, maker = '', problem = '';
function entry(o) { try { const s = parseSkillMd(o.text); return { o, s, id: o.id, name: title(s.name), job: jobOf(s), index: index(s), example: exampleOf(s.body), found: look(s) }; } catch { return null; } }
const all = () => [...seen.values()].filter((x) => x.o.open).sort((a, b) => Math.abs(b.id) - Math.abs(a.id)); // the newest first
async function more(n) {
  while (from > 0 && n > 0) {
    const ids = Array.from({ length: Math.min(AT_ONCE, from) }, (_, i) => from - i), got = await Promise.all(ids.map((id) => seen.get(id)?.o ?? readOffer(id, urls))); from -= ids.length;
    for (const o of got) { const x = o?.open && coinOf(o.token) && !seen.has(o.id) ? entry(o) : null; if (x) { seen.set(o.id, x); n--; } }
  }
}
/** One offer by its number, read again. undefined: there is none. */
export async function one(id, again = false) { if (!again && seen.has(id)) return seen.get(id); const o = await readOffer(id, urls).catch((e) => { if (e?.why === 'noOffer') return null; throw e; }), x = o && coinOf(o.token) ? entry(o) : undefined; if (x) seen.set(id, x); return x; }

/* ---------- one thing for one person: how will you use it? ---------- */

let picks = 0;
export function pick(legend, hidden, options, chosen, change) {
  const name = `pick-${++picks}`;
  return el('fieldset', { className: 'm-pick' }, el('legend', { textContent: legend, className: hidden ? 'sr-only' : '' }), ...options.map(([value, text, off]) => el('label', {}, el('input', { type: 'radio', name, value, checked: value === chosen, disabled: !!off, onchange: () => change(value) }), el('span', { textContent: text }))));
}
/** The example of the maker. Both answers lie on the same place, so nothing jumps. */
export function compare(x) {
  const e = x.example; if (!e) return p(T.noExample, 'm-soft');
  const without = el('div', { className: 'm-answer m-plain', textContent: e.without }), withIt = el('div', { className: 'm-answer off', textContent: e.with });
  return el('div', { className: 'm-compare' }, p(e.ask, 'm-ask'), pick(T.compare, true, [['no', T.without], ['yes', T.with]], 'no', (v) => { without.classList.toggle('off', v === 'yes'); withIt.classList.toggle('off', v === 'no'); $('said').textContent = v === 'yes' ? e.with : e.without; }),
    el('div', { className: 'm-answers' }, without, withIt), p(T.example, 'm-small'));
}
/** Saves the skill on this device, turned off. Then one button turns it on, when nothing odd was found in it. */
export function saver(x, license, label = T.add) {
  const box = el('div', { className: 'm-take' }), said = live();
  box.append(worker(label, async (b) => {
    try {
      const code = x.o.maker ? S.codeOf(x.o.maker) : '', saved = await saveSkill({ name: x.name, description: x.s.description, body: x.s.body, author: x.s.author, license, source: 'imported', from: x.id > 0 ? linkTo(x.id) : 'https://www.kabto.cloud/app/market', maker: code, seal: code ? 'good' : 'none' });
      said.textContent = T.added; const next = x.found.warns.length ? el('a', { className: 'btn', href: './#v=skills', textContent: T.skills }) : button(T.on, () => { setEnabled(saved.id, true); said.textContent = T.isOn; const a = el('a', { className: 'btn btn-main', href: './', textContent: T.chat }); next.replaceWith(a); a.focus(); }, 'btn btn-main');
      b.replaceWith(next); next.focus();
    } catch (e) { said.textContent = e?.code === 'taken' ? T.taken : e?.message ?? W.errors.unknown; }
  }, 'btn btn-main'), said); return box;
}
function skillView(x) {
  const { o, s } = x, real = x.id > 0, act = el('div', { className: 'm-take' }), warns = x.found.warns, h = el('h2', { textContent: x.name, tabIndex: -1 });
  const keep = saver(x, real ? T.licence(o.id) : ''), set = (v) => act.replaceChildren(v === 'me' ? keep : el('a', { className: 'btn btn-main', href: `#${o.id}-pay`, textContent: o.price ? T.buy(cost(o)) : T.buyFree })); set('me');
  const whole = el('div', { className: 'm-whole', hidden: true }, warns.length ? null : p(T.clean, 'm-small'), x.s.license ? p(T.fileLicence(x.s.license), 'm-small') : null, el('pre', { className: 'text', tabIndex: 0, textContent: o.text.trim() }), real ? p(T.by(S.codeOf(o.maker), o.sold), 'm-small') : null, real ? p(T.signNote, 'm-small') : null);
  const read = word(T.read, () => { whole.hidden = !whole.hidden; read.ariaExpanded = String(!whole.hidden); read.textContent = whole.hidden ? T.read : T.shut; }); read.ariaExpanded = 'false';
  const side = el('div', { className: 'm-side' }, o.open && !x.over ? pick(T.use, false, [['me', T.self], ['work', !real ? T.workLater : o.price ? T.work(cost(o)) : T.workFree, !real]], 'me', set) : p(T.stoppedLine, 'm-soft'), act, read);
  if (real && o.open && S.hex(o.maker) === maker) { const said = live(); side.append(worker(T.stop, async (b) => { try { said.textContent = W.seal.asking; const c = await connect(b); if (!c) { said.textContent = W.seal.noWallet; return; } if (c.at !== o.payTo) { said.textContent = T.notYours(short(o.payTo)); return; } await pay(c.w, MARKET, closeCall(o.id), said); said.textContent = T.stopped; o.open = false; b.hidden = true; } catch (e) { said.textContent = why(e); } }, 'm-word'), said); }
  return el('div', { className: 'm-open', id: `offer-${o.id}` }, el('div', {}, el('div', { className: 'm-skill' }, el('div', {}, h, p(s.description, 'm-soft'),
    warns.length ? el('div', { className: 'm-warns' }, el('p', { className: 'm-flag', textContent: T.flag }), ...warns.map((w) => el('div', {}, p(W.skills.look.warns[w.kind]), w.quote && p(w.quote, 'm-quote'))), p(T.flagLine, 'm-small')) : null, compare(x)), side), whole));
}

/* ---------- the sentence ---------- */

const ghost = el('span', { className: 'm-ghost' }), line = el('textarea', { id: 'market-need', rows: 1, maxLength: 120, autocomplete: 'off', autocapitalize: 'off', spellcheck: false, enterKeyHint: 'search' }), note = el('p', { id: 'market-note' }), clear = word(T.clear, () => restart()), under = el('div'); ghost.ariaHidden = 'true'; line.setAttribute('aria-describedby', 'market-note');
const home = el('div', {}, el('h1', { className: 'm-sentence' }, el('label', { htmlFor: 'market-need', textContent: T.need }), ' ', el('span', { className: 'm-blank' }, ghost, line)), el('div', { className: 'm-beneath' }, note, clear), under);
const other = el('div'), state = live('m-state'); let key = '', timer = 0, chosen = 0;
const size = () => { ghost.textContent = `${line.value || line.placeholder}\u200b`; }, hint = (t) => { const tall = ghost.offsetHeight; line.placeholder = t; size(); if (t && ghost.offsetHeight > tall) { line.placeholder = ''; size(); } }; // never a second line: the list would move away under the finger
function jobs(list) { return el('ul', { className: 'm-jobs' }, ...list.map((x) => { const a = button(x.job, () => choose(x)); a.onmouseenter = a.onfocus = () => { if (!line.value) hint(x.job); }; a.onmouseleave = a.onblur = () => hint(''); return el('li', {}, a); })); }
function choose(x) { line.value = x.job; chosen = x.id; history.replaceState(null, '', x.id > 0 ? `#${x.id}` : location.pathname); draw(true); under.querySelector('h2')?.focus({ preventScroll: true }); scrollUp(); }
function restart() { line.value = ''; chosen = 0; key = ''; hint(''); history.replaceState(null, '', location.pathname); draw(); line.focus(); scrollUp(); }
export const scrollUp = () => { (document.querySelector('.alone-scroll') ?? document.documentElement).scrollTop = 0; };
const show = (k, make) => { if (k === key) return; key = k; under.replaceChildren(...make()); };
function older() { return from > 0 ? [worker(T.more, async () => { try { await more(FIRST); } catch (e) { state.textContent = why(e); } key = ''; draw(true); }, 'm-word')] : []; }
function draw(now = false) {
  size(); clearTimeout(timer); clear.hidden = !line.value; note.textContent = line.value ? T.stays : T.tap;
  const top = chosen && seen.get(chosen), r = find(line.value, all()), list = top ? [top, ...r.list.filter((x) => x !== top && r.kind === 'found')] : r.list, ids = list.map((x) => x.id).join();
  if (top || r.kind === 'found') { show(`found ${ids}`, () => [skillView(list[0]), ...(list.length > 1 ? [el('div', { className: 'm-others' }, el('h3', { textContent: T.others }), jobs(list.slice(1, 4)))] : []), ...older()]); if (!now) $('said').textContent = T.fits(list[0].name); }
  else if (r.kind === 'start' && list.length) show(`start ${ids} ${from}`, () => [jobs(list.slice(0, line.value ? LINES : Math.max(LINES, list.length))), ...older()]);
  else if (now || !list.length && !line.value) show('none', () => [el('div', { className: 'm-none' }, el('h2', { textContent: T.none, tabIndex: -1 }), p(T.noneLine, 'm-soft'), row(el('a', { className: 'btn btn-main', href: '#sell', textContent: T.write }), ...(line.value ? [word(T.see, restart)] : []))), ...older()]);
  else timer = setTimeout(() => draw(true), 600);
}
line.oninput = () => { if (/\n/.test(line.value)) line.value = line.value.replace(/\s*\n\s*/g, ' '); if (chosen) { chosen = 0; history.replaceState(null, '', location.pathname); } draw(); };
line.onkeydown = (e) => { if (e.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); draw(true); const h = line.value && under.querySelector('h2, .m-jobs button'); if (h) h.focus(); } if (e.key === 'Escape' && line.value) restart(); };
/** What the seller reads first is the end of the sentence that was typed. */
export const typed = () => line.value.trim();

/* ---------- where we are ---------- */

const away = (kid) => { home.hidden = true; other.replaceChildren(kid); scrollUp(); other.querySelector('h1')?.focus({ preventScroll: true }); };
export const back = () => { history.replaceState(null, '', location.pathname); route(); };
let turn = 0;
async function route() {
  const mine = ++turn, h = location.hash.slice(1), m = /^(licence-)?([1-9]\d{0,8})(-pay)?$/.exec(h), still = () => mine === turn;
  if (h === 'sell') { const x = await import('./market-sell.js'); if (still()) away(await x.sheet({ open, refresh })); return; }
  if (h === 'put' && J && !open && !problem) { away(putView()); return; }
  other.replaceChildren();
  if (m && open) try {
    if (m[1]) { const x = await import('./market-pay.js'), v = await x.licenceView(Number(m[2])); if (still()) away(v); return; }
    const id = Number(m[2]), x = await one(id); if (!still()) return;
    if (x && m[3]) { const v = (await import('./market-pay.js')).payView(x); if (still()) away(v); return; }
    home.hidden = false; state.textContent = x ? '' : T.gone; if (x) { chosen = id; line.value = x.job; } key = ''; draw(true); if (x) under.querySelector('h2')?.focus({ preventScroll: true }); scrollUp(); return;
  } catch (e) { if (still()) { home.hidden = false; state.textContent = why(e); draw(true); } return; }
  home.hidden = false; key = ''; draw(true);
}
addEventListener('hashchange', route);

let J = null;
/** Reads the market again and shows its newest skills: after an offer, too. */
export async function refresh() { maker = await me().then((m) => (m ? S.hex(m.id) : '')); from = await howMany(urls); seen.clear(); await more(FIRST); }
async function start() {
  state.textContent = W.xlayer.asking; problem = '';
  try {
    J ??= await (await fetch('market-contract.json')).json(); const code = await S.ask('eth_getCode', [MARKET, 'latest'], urls); open = code === J.deployed;
    if (open) await refresh();
    else if (code !== '0x') { problem = T.different; state.textContent = problem; return; }
    else { (await (await fetch('market-first.json')).json()).forEach((text, i) => { const x = entry({ id: i - 99, text, open: true, sold: 0, price: 0n }); if (x) seen.set(x.id, x); }); }
    state.textContent = open ? '' : `${T.absent} ${T.firstLine}`; page.dataset.open = String(open); await route(); if (!location.hash && matchMedia('(hover: hover)').matches) line.focus({ preventScroll: true });
  } catch (e) { state.textContent = why(e); state.append(' ', button(W.xlayer.again, start, 'm-word')); }
}
function putView() {
  const said = live(); return el('div', { className: 'm-screen' }, el('h1', { className: 'm-big', tabIndex: -1, textContent: T.put }), p(T.putLine, 'm-soft'), row(worker(T.put, async (b) => {
    try { said.textContent = W.seal.asking; const c = await connect(b); if (!c) { said.textContent = W.seal.noWallet; return; } await pay(c.w, S.PROXY, `0x${'0'.repeat(64)}${J.bytecode.slice(2)}`, said); history.replaceState(null, '', location.pathname); seen.clear(); await start(); } catch (e) { said.textContent = why(e); } }, 'btn btn-main'), word(T.home, back)), said);
}

/* ---------- the page ---------- */

const points = (list) => el('ul', { className: 'm-points' }, ...list.map((t) => el('li', { textContent: t })));
document.title = T.title; page.replaceChildren(state, home, other, el('footer', { className: 'm-foot' }, el('details', {}, el('summary', { textContent: T.print }), el('h3', { textContent: T.termsTitle }), points(T.terms), el('h3', { textContent: T.howTitle }), points(T.how(100 - KABTO_PERCENT, KABTO_PERCENT)),
  row(out(`${CHAIN.explorer}/address/${MARKET}`, T.contract), out('https://github.com/KabtoNet/KabtoApp/blob/main/contracts/KabtoMarket.sol', T.source))), el('a', { className: 'm-word', href: '#sell', textContent: T.sellLink })));
size(); note.textContent = T.tap; clear.hidden = true; start();
export { copy, title };
