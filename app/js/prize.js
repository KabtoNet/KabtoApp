// prize.js: the page prize.html. Forge one signature and the contract pays, without asking anybody. This page reads the prize from
// X Layer, shows how the key was made, lets everybody try, and brings a signature that fits to the contract through the person's own wallet.
// A signature that fits is kept in this browser before anything else happens, and only the person can remove it.
import { CHAIN } from './chain.js';
import * as S from './seal.js';
import { CALL, END, PRIZE, TOKEN, WORDS, addressFault, claimCall, outcome, prizeKey, prizeMessage, readEvent, readSignature, stateOf, written } from './prize-call.js';
import { landed, send, wallet, walletAddress } from './wallet.js';
import { DATES, W, sayPage } from './words.js';
import { $, button, copy, download, el, field } from './ui.js';

const T = W.prize, urls = CHAIN.rpcUrls, page = $('prize'), KEY = 'kabto.prize', COIN = 10n ** 18n, DUST = 1000n * COIN;
const tokens = (n) => (n && n < COIN ? T.less : (n / COIN).toLocaleString(DATES)), short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const day = (t) => new Date(t * 1000).toLocaleString(DATES, { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC';
const why = (e) => (e?.kind === 'offline' ? W.xlayer.offline : e?.kind === 'missing' ? W.xlayer.missing : `${W.xlayer.other} ${e?.detail ?? e?.message ?? ''}`);
const out = (href, text) => el('a', { href, target: '_blank', rel: 'noopener noreferrer', textContent: text }), txLink = (tx) => out(`${CHAIN.explorer}/tx/${tx}`, W.seal.seeIt);
const line = (className = 'part-line') => { const p = el('p', { className }); p.setAttribute('role', 'status'); return p; };
const row = (...kids) => el('div', { className: 'get-row' }, ...kids), p = (t) => el('p', { className: 'part-line', textContent: t }), part = (title, ...kids) => el('section', { className: 'part' }, el('h2', { textContent: title }), ...kids);
/** A button that keeps the focus while it works: a disabled one would drop it, and the keyboard would start from the top again. */
const worker = (text, act, className) => { const b = button(text, async () => { if (b.ariaDisabled === 'true') return; b.ariaDisabled = 'true'; try { await act(b); } finally { b.ariaDisabled = 'false'; } }, className); return b; };

/* ---------- what is kept: {address, signature, wins: [{address, signature, tx, paid}]} ---------- */

let kept = {}, stored = true;
const load = () => { try { const o = JSON.parse(localStorage.getItem(KEY)) ?? {}; return { address: String(o.address ?? ''), signature: String(o.signature ?? ''), wins: (Array.isArray(o.wins) ? o.wins : []).filter((w) => !addressFault(w?.address ?? '') && readSignature(w.signature)) }; } catch { return { address: '', signature: '', wins: [] }; } };
kept = load();
function keep(more = {}) {
  const same = (a, b) => a.address === b.address && a.signature === b.signature, before = load().wins;
  kept = { ...kept, ...more }; kept.wins = [...before.filter((w) => !kept.wins.some((x) => same(x, w))), ...kept.wins]; // another tab may have found one too
  try { localStorage.setItem(KEY, JSON.stringify(kept)); stored = true; } catch { stored = false; } return stored;
}
addEventListener('beforeunload', (e) => { if (kept.wins.some((w) => !w.paid) && (busy || !stored)) e.preventDefault(); });
let busy = false;

/* ---------- what X Layer says ---------- */

let J = null, skew = 0, last = null, searched = ''; // skew: how far the clock of this device is from the one of X Layer, which decides
const now = () => Date.now() / 1000 + skew;
async function read() {
  J ??= await (await fetch('prize-contract.json')).json();
  const [code, held, block] = await Promise.all([S.ask('eth_getCode', [PRIZE, 'latest'], urls), S.ask('eth_call', [{ to: TOKEN, data: `0x${CALL.balance}${PRIZE.slice(2).padStart(64, '0')}` }, 'latest'], urls), S.ask('eth_getBlockByNumber', ['latest', false], urls)]);
  const time = Number(block?.timestamp), has = /^0x[0-9a-f]{64}$/i.test(held); if (!(time > 0) || (code === J.deployed && !has)) throw new S.SealChainError('missing');
  skew = time - Date.now() / 1000; return { code, deployed: J.deployed, held: has ? BigInt(held) : 0n, time, height: Number(block.number), event: null };
}

/* ---------- the top: the prize, the time, one button ---------- */

const label = el('dt', { textContent: T.prize }), amount = el('dd', { className: 'prize-amount', textContent: W.xlayer.asking }), left = el('dd', { className: 'prize-time' }), time = el('div', {}, el('dt', { textContent: T.timeLeft }), left), under = line('prize-under'), act = el('div', { className: 'get-row prize-act' });
const facts = el('dl', { className: 'seal-facts' }), fact = (name) => { const dd = el('dd', { textContent: W.xlayer.asking }), i = el('i', { className: 'state wait', ariaHidden: 'true' }); facts.append(el('div', { className: 'fact' }, el('dt', { textContent: name }), dd, i)); return (said, state) => { dd.replaceChildren(said); i.className = `state ${state}`; }; };
const until = fact(T.until), code = fact(W.xlayer.contract), at = fact(W.xlayer.address), put = el('div'), putSaid = line('where');
at(out(`${CHAIN.explorer}/address/${PRIZE}`, PRIZE), 'none');

let state = '';
function clock() {
  const s = Math.max(0, END - now()), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), text = s ? T.span(d, h, m) : T.timeUp;
  if (left.textContent !== text) { left.textContent = text; until(s ? T.left(d, h) : T.over, s ? 'ok' : 'none'); }
  return s > 0;
}
/** One of the states: absent, different, empty, filled, won, over, gone, burned, silent. */
function show(name, a = null, when = '') {
  const e = a?.event, sum = name === 'won' || name === 'burned' ? e.amount : a?.held ?? 0n, key = `${name} ${sum}`; time.hidden = name === 'won' || name === 'burned'; clock(); if (key === state) return; state = key; page.dataset.state = name;
  label.textContent = name === 'won' ? T.wonLabel : name === 'burned' ? T.burnedLabel : T.prize;
  amount.replaceChildren(...(sum ? [el('b', { textContent: tokens(sum) }), ' ', el('span', { textContent: '$KABTO' })] : [el('b', { className: 'is-words', textContent: T.big[name] })]));
  under.textContent = name === 'won' ? T.wonBy(short(written(e.who)), when) : name === 'burned' ? T.burnedOn(when) : name === 'gone' ? T.gone : T.under[name];
  if (e?.tx && sum === e.amount) under.append(' ', out(`${CHAIN.explorer}/tx/${e.tx}`, T.seeEvent)); else if (name === 'gone') under.append(' ', out(`${CHAIN.explorer}/address/${PRIZE}`, T.seeEvent));
  // Whoever is on the button that goes away stays on this page, at the next one.
  const held = act.contains(document.activeElement), over = name === 'over', burnable = over || (a?.held && a.time >= END);
  roll.className = over || name === 'silent' ? 'btn' : 'btn btn-main'; burnIt.className = over ? 'btn btn-main' : 'btn'; act.replaceChildren(...[name === 'silent' && again, over && burnIt, roll, !over && burnable && burnIt].filter(Boolean)); if (held) act.firstChild.focus();
}
async function look(quiet = false) {
  let a; try { a = await read(); } catch (e) { if (quiet && last) return last; for (const r of [code]) r(why(e), 'none'); show('silent'); return null; }
  // Only when next to nothing lies there it is worth reading what happened.
  if (a.code === a.deployed && (a.held < DUST || a.time >= END)) { const what = `${a.held} ${a.time >= END}`; a.event = last?.event ?? null; try { if (!a.event && what !== searched) { a.event = await outcome(a, urls); searched = what; } } catch { /* then the page says less, and shows the address */ } }
  const name = stateOf(a), there = a.code === a.deployed; last = a;
  code(there ? W.xlayer.same : a.code === '0x' ? W.xlayer.notThere : W.xlayer.different, there ? 'ok' : a.code === '0x' ? 'none' : 'bad');
  const w = a.event && await S.ask('eth_getBlockByNumber', [a.event.block, false], urls).then((b) => day(Number(b.timestamp))).catch(() => ''); show(name, a, w || day(a.time));
  if (name !== 'absent' || a.time >= END) put.replaceChildren(); else if (!put.firstChild) put.append(row(putIt));
  return a;
}

/** One transaction through the person's own wallet, with every step said. true: it is done. */
async function pay(from, to, data, said, words = {}, sent = () => {}) {
  const say = (t, tx) => { said.textContent = t; if (tx) said.append(' ', txLink(tx)); };
  try {
    const provider = await wallet(from, W.xlayer.which); if (!provider) { say(W.seal.noWallet); return false; }
    say(W.seal.asking);
    const tx = await send(provider, to, data, { tell: (what, d) => { if (what === 'other') say(W.seal.switching); if (what === 'fee') say(W.seal.feeAsk(d.fee === null ? '' : S.okb(d.fee))); } });
    sent(tx); say(W.seal.waiting, tx); const ok = await landed(tx, urls); if (!ok) say(ok === null ? T.said.late : words.failed ?? W.seal.failed, tx); return ok === true && tx;
  } catch (e) { say(e?.code === 4001 ? T.said.refused : e?.message === 'chain' ? W.xlayer.wrongChain : e?.message === 'funds' ? W.seal.funds(S.okb(e.fee), S.okb(e.balance)) : e?.message === 'tx' ? T.said.noTx : e?.why === 'tooLate' ? T.winLate : T.said[e?.why] ?? why(e)); return false; }
}
const again = worker(T.askAgain, () => look(), 'btn btn-main');
const putIt = worker(W.xlayer.putTitle, async (b) => { if (await pay(b, S.PROXY, `0x${'0'.repeat(64)}${J.bytecode.slice(2)}`, putSaid)) { await look(); putSaid.textContent = last?.code === J.deployed ? W.xlayer.same : W.xlayer.notThere; } }, 'btn');
const told = line('prize-told'), burnIt = worker(T.burn, async (b) => { if (await pay(b, PRIZE, `0x${CALL.burn}`, told, { failed: T.said.failed })) { told.textContent = T.burned; await look(); } }, 'btn btn-main');

/* ---------- try your luck ---------- */

const CELLS = 64, strip = el('div', { className: 'prize-strip', ariaHidden: 'true' }, ...Array.from({ length: CELLS }, () => el('i'))), answer = el('b', { className: 'prize-answer' }), whom = el('p', { className: 'help prize-whom', id: 'prize-whom' });
const draw = (sig) => [...strip.children].forEach((c, i) => { c.style.setProperty('--h', `${12 + sig[i * 51] / 255 * 88}%`); c.style.setProperty('--i', i); });
let tries = 0; const key = prizeKey(), mineIs = () => { const a = mine.value.trim(); return addressFault(a) ? null : a.toLowerCase(); };
const roll = worker(T.roll, async () => {
  const me = mineIs(), sig = crypto.getRandomValues(new Uint8Array(S.SIZE.signature)), who = me ?? `0x${S.hex(crypto.getRandomValues(new Uint8Array(20)))}`;
  strip.dataset.state = 'asking'; answer.textContent = ''; told.textContent = W.xlayer.asking; draw(sig);
  try {
    const yes = await S.builtIn(S.ML_DSA, S.join(await key, sig, await prizeMessage(who)), urls);
    if (yes && me) win(me, sig);
    tries++; strip.dataset.state = yes ? 'yes' : 'no'; answer.textContent = yes ? T.answerYes : T.answerNo; told.textContent = !yes ? T.no(tries) : me ? T.wow : T.wowNobody; if (yes && !me) mine.focus();
  } catch (e) { strip.dataset.state = ''; told.textContent = why(e); }
}, 'btn btn-main');
roll.setAttribute('aria-describedby', 'prize-whom');

/* ---------- a signature that fits: kept first, then paid ---------- */

const card = el('section', { className: 'seal-card prize-win', id: 'prize-win', hidden: true });
function win(address, sig) {
  const signature = S.hex(sig), old = kept.wins.find((w) => w.address === address && w.signature === signature), w = old ?? { address, signature };
  kept.wins = [...kept.wins.filter((x) => x !== w), w]; keep(); drawWin(w, true);
}
function drawWin(w, focus) {
  const h = el('h2', { textContent: w.paid ? T.won : T.winTitle, tabIndex: -1 }), said = line('prize-said'), where = el('p', { className: 'part-line', textContent: stored ? T.kept : T.notKept }), buttons = row(), data = claimCall(w.address, readSignature(w.signature));
  const paid = (e, tx) => { w.paid = tx; keep(); h.textContent = T.won; warn.hidden = true; said.textContent = e ? T.wonAmount(tokens(e.amount)) : ''; said.append(' ', txLink(tx)); again(); };
  /** The transaction is there: only the event of the contract, with this address, says that the prize was paid. */
  const settle = async (tx) => {
    const r = await S.ask('eth_getTransactionReceipt', [tx], urls).catch(() => null); if (!r) { said.textContent = T.said.late; said.append(' ', txLink(tx)); return; }
    const e = (r.logs ?? []).map(readEvent).find((x) => x?.kind === 'won' && x.who.toLowerCase() === w.address.toLowerCase());
    if (e) { paid(e, tx); await look(); return; } delete w.tx; keep(); said.textContent = `${r.status === '0x1' ? T.said.odd : T.said.failed} ${T.still}`; said.append(' ', txLink(tx)); again();
  };
  const take = worker(T.claim, async (b) => {
    busy = true; said.textContent = W.xlayer.asking;
    try {
      const a = await look(), stop = !a ? W.xlayer.offline : a.code !== a.deployed ? T.winAbsent : a.time >= END ? T.winLate : !a.held ? T.winEmpty : ''; if (stop) { said.textContent = `${stop} ${T.still}`; return; }
      let tx = null; await pay(b, PRIZE, data, said, { failed: T.said.failed }, (t) => { tx = w.tx = t; keep(); });
      if (tx) await settle(tx); else said.append(' ', T.still);
    } finally { busy = false; if (!w.paid) b.textContent = T.claimAgain; again(); }
  }, 'btn btn-main'), check = worker(T.look, () => settle(w.tx), 'btn'), save = button(T.saveWin, async () => download(`kabto-signature-${w.address.slice(2, 10)}.txt`, T.winText(PRIZE, w.address, S.hex(await prizeMessage(w.address)), w.signature, data), 'text/plain'), 'btn');
  const again = () => { buttons.replaceChildren(...[!w.paid && take, !w.paid && w.tx && check, save].filter(Boolean)); }, warn = p(T.winLine);
  card.replaceChildren(h, warn, el('p', { className: 'prize-to' }, `${T.winTo} `, el('code', { textContent: written(w.address) })), p(T.winToLine), where, buttons, said); again(); card.hidden = false;
  history.scrollRestoration = w.paid ? 'auto' : 'manual';
  if (w.paid) { warn.hidden = true; said.append(txLink(w.paid)); } else if (w.tx) settle(w.tx);
  if (focus) { h.focus({ preventScroll: true }); card.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
}

/* ---------- bring a signature ---------- */

const mine = el('input', { type: 'text', id: 'prize-address', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, placeholder: '0x…' }), sig = el('textarea', { id: 'prize-signature', rows: 4, autocapitalize: 'off', spellcheck: false }), sign = el('code'), whole = el('code'), found = line(), wrong = { shape: T.badAddress, typo: T.typo, nobody: T.nobodys };
const message = el('div', { className: 'prize-message', hidden: true }, el('p', { className: 'label', textContent: T.sign }), sign, el('p', { className: 'label prize-whole', textContent: T.winTo }), whole, p(T.ownAddress), row(button(T.copyMessage, (e) => copy(sign.textContent, e.currentTarget), 'btn'))), addressSaid = line('help prize-fault');
const changed = async () => {
  const a = mine.value.trim(), me = mineIs(), fault = a && addressFault(a); whom.textContent = me ? T.forYou(short(written(me))) : T.forNobody;
  addressSaid.textContent = fault && (fault !== 'shape' || a.length >= 42) ? wrong[fault] : ''; message.hidden = !me; sign.textContent = ''; whole.textContent = me ? written(me) : '';
  if (me) { const m = S.hex(await prizeMessage(me)); if (mineIs() === me) sign.textContent = m; }
};
mine.oninput = () => { keep({ address: mine.value.trim() }); changed(); }; sig.oninput = () => keep({ signature: sig.value.slice(0, 20_000) });
const fromWallet = worker(T.fromWallet, async (b) => {
  try { const w = await wallet(b, W.xlayer.which); if (!w) { addressSaid.textContent = W.seal.noWallet; return; } const a = await walletAddress(w); if (!a) { addressSaid.textContent = T.fromWalletNo; return; } mine.value = written(a); mine.oninput(); } catch (e) { addressSaid.textContent = e?.code === 4001 ? T.said.refused : T.fromWalletNo; }
}, 'btn btn-text');
const form = el('form', {}, field(T.address, mine, T.addressHint), addressSaid, fromWallet, message, field(T.signature, sig, T.signatureHint), row(el('button', { type: 'submit', className: 'btn', textContent: T.check })), found);
let checking = false; form.onsubmit = async (e) => {
  e.preventDefault(); if (checking) return; const a = mine.value.trim(), s = readSignature(sig.value), fault = addressFault(a);
  if (fault) { found.textContent = wrong[fault]; mine.focus(); return; } if (!s) { found.textContent = T.badSignature; sig.focus(); return; }
  checking = true; found.textContent = W.xlayer.asking;
  try { const yes = await S.builtIn(S.ML_DSA, S.join(await key, s, await prizeMessage(a)), urls); found.textContent = yes ? T.wow : T.noOwn; if (yes) win(a.toLowerCase(), s); } catch (err) { found.textContent = why(err); } checking = false;
};
for (const [input, name] of [[mine, 'address'], [sig, 'signature']]) input.value = kept[name];

/* ---------- the page ---------- */

const text = T.text(PRIZE, WORDS, S.ML_DSA, new Date(END * 1000).toISOString().replace('.000Z', ' UTC').replace('T', ', '));
sayPage(page); document.title = `${T.title}, Kabto Seal`; draw(crypto.getRandomValues(new Uint8Array(S.SIZE.signature)));
page.append(card, el('dl', { className: 'prize-top' }, el('div', {}, label, amount), time), under, act, el('div', { className: 'prize-try' }, strip, answer, told), p(T.tryLine), whom,
  part(T.howTitle, el('ol', { className: 'prize-steps' }, ...T.how.map((t) => el('li', { textContent: t }))), p(T.honest)), part(T.ownTitle, p(T.ownLine), form),
  part(T.textTitle, p(T.textLine), el('pre', { className: 'text code', tabIndex: 0, textContent: text }), row(button(T.save, () => download('kabto-try-to-break-it.txt', text, 'text/plain'), 'btn'), button(T.copy, (e) => copy(text, e.currentTarget), 'btn'))),
  part(T.onChain, facts, put, putSaid), part(T.limitsTitle, el('ul', { className: 'prize-limits' }, ...T.limits.map((t) => el('li', { textContent: t })))));
act.append(roll); changed(); clock(); look(); if (kept.wins.length) { const w = kept.wins.at(-1), up = () => setTimeout(() => scrollTo(0, 0)); drawWin(w, false); if (!w.paid) { if (document.readyState === 'complete') up(); else addEventListener('load', up); } } // who has not been paid yet sees that first
let open = clock(); setInterval(() => { if (document.hidden) return; const is = clock(); if (is !== open) { open = is; look(true); } }, 5000); setInterval(() => { if (!document.hidden && !busy) look(true); }, 60_000);
