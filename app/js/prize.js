// prize.js: the page prize.html. Forge one signature and the contract pays, without asking anybody. This page reads the prize from
// X Layer, shows how the key was made, lets everybody try, and brings a signature that fits to the contract through the person's own wallet.
import { CHAIN } from './chain.js';
import * as S from './seal.js';
import { CALL, END, PRIZE, TOKEN, WORDS, claimCall, prizeKey, prizeMessage, readSignature } from './prize-call.js';
import { landed, send, wallet } from './wallet.js';
import { DATES, W, sayPage } from './words.js';
import { $, button, copy, download, el, field } from './ui.js';

const T = W.prize, urls = CHAIN.rpcUrls;
const isAddress = (a) => /^0x[0-9a-f]{40}$/i.test(a);
const tokens = (n) => (n / 10n ** 18n).toLocaleString(DATES);
const why = (e) => (e?.kind === 'offline' ? W.xlayer.offline : e?.kind === 'missing' ? W.xlayer.missing : `${W.xlayer.other} ${e?.detail ?? e?.message ?? ''}`);

async function draw(page) {
  const list = el('dl', { className: 'seal-facts' }), row = (label) => { const dd = el('dd', { textContent: W.xlayer.asking }), i = el('i', { className: 'state wait', ariaHidden: 'true' }); list.append(el('div', { className: 'fact' }, el('dt', { textContent: label }), dd, i)); return (said, state) => { dd.replaceChildren(said); i.className = `state ${state}`; }; };
  const prize = row(T.prize), until = row(T.until), code = row(W.xlayer.contract), at = row(W.xlayer.address), act = el('div', { className: 'get-row' }), said = el('p', { className: 'where' }); said.setAttribute('role', 'status');
  at(el('a', { href: `${CHAIN.explorer}/address/${PRIZE}`, target: '_blank', rel: 'noopener noreferrer', textContent: PRIZE }), 'none');
  const now = Date.now() / 1000, over = now >= END; until(over ? T.over : T.left(Math.floor((END - now) / 86400), Math.floor((END - now) % 86400 / 3600)), over ? 'none' : 'ok');

  /** One transaction through the person's own wallet, with every step said. */
  const pay = async (from, to, data, done) => {
    from.disabled = true;
    try {
      const provider = await wallet(from, W.xlayer.which); if (!provider) { said.textContent = W.seal.noWallet; return; }
      said.textContent = W.seal.asking;
      const tx = await send(provider, to, data, { tell: (what, d) => { if (what === 'other') said.textContent = W.seal.switching; if (what === 'fee') said.textContent = W.seal.feeAsk(d.fee === null ? '' : S.okb(d.fee)); } });
      said.textContent = W.seal.waiting; const ok = await landed(tx, urls); said.textContent = ok ? done : ok === null ? W.seal.late : W.seal.failed;
      said.append(' ', el('a', { href: `${CHAIN.explorer}/tx/${tx}`, target: '_blank', rel: 'noopener noreferrer', textContent: W.seal.seeIt })); if (ok) look();
    } catch (e) { said.textContent = e?.code === 4001 ? W.seal.refused : e?.message === 'chain' ? W.xlayer.wrongChain : e?.message === 'funds' ? W.seal.funds(S.okb(e.fee), S.okb(e.balance)) : why(e); } finally { from.disabled = false; }
  };
  async function look() {
    act.replaceChildren();
    try {
      const J = await (await fetch('prize-contract.json')).json(), [is, held] = await Promise.all([S.ask('eth_getCode', [PRIZE, 'latest']), S.ask('eth_call', [{ to: TOKEN, data: `0x${CALL.balance}${PRIZE.slice(2).padStart(64, '0')}` }, 'latest'])]), n = BigInt(held);
      const there = is === J.deployed; code(there ? W.xlayer.same : is === '0x' ? W.xlayer.notThere : W.xlayer.different, there ? 'ok' : is === '0x' ? 'none' : 'bad');
      prize(!there ? T.notYet : n ? T.amount(tokens(n)) : over ? T.gone : T.empty, there && n ? 'ok' : 'none');
      if (is === '0x' && !over) { const b = button(W.xlayer.putTitle, () => pay(b, S.PROXY, `0x${'0'.repeat(64)}${J.bytecode.slice(2)}`, W.xlayer.same), 'btn'); act.append(b); }
      if (there && over && n) { const b = button(T.burn, () => pay(b, PRIZE, `0x${CALL.burn}`, T.burned), 'btn btn-main'); act.append(b); }
    } catch (e) { for (const r of [prize, code]) r(why(e), 'none'); }
  }

  let tries = 0; const told = el('p', { className: 'part-line' }), key = prizeKey(); told.setAttribute('role', 'status');
  const roll = button(T.roll, async () => {
    roll.disabled = true; told.textContent = W.xlayer.asking;
    try {
      const sig = crypto.getRandomValues(new Uint8Array(S.SIZE.signature)), who = `0x${S.hex(crypto.getRandomValues(new Uint8Array(20)))}`, yes = await S.builtIn(S.ML_DSA, S.join(await key, sig, await prizeMessage(who)));
      tries++; told.textContent = yes ? T.wow : T.no(tries);
    } catch (e) { told.textContent = why(e); } roll.disabled = false;
  }, 'btn btn-main');

  const mine = el('input', { type: 'text', id: 'prize-address', autocomplete: 'off', spellcheck: false, placeholder: '0x…' }), sig = el('textarea', { id: 'prize-signature', rows: 4, spellcheck: false }), sign = el('code', { className: 'prize-message' }), out = el('p', { className: 'part-line' }); out.setAttribute('role', 'status');
  mine.oninput = async () => { const a = mine.value.trim(); sign.textContent = isAddress(a) ? S.hex(await prizeMessage(a)) : ''; };
  const go = el('button', { type: 'submit', className: 'btn', textContent: T.check }), form = el('form', {}, field(T.address, mine, T.addressHint), el('p', { className: 'step-hash' }, `${T.sign} `, sign), field(T.signature, sig, T.signatureHint), el('div', { className: 'get-row' }, go), out);
  form.onsubmit = async (e) => {
    e.preventDefault(); const a = mine.value.trim(), s = readSignature(sig.value);
    if (!isAddress(a)) { out.textContent = T.badAddress; mine.focus(); return; } if (!s) { out.textContent = T.badSignature; sig.focus(); return; }
    go.disabled = true; out.textContent = W.xlayer.asking;
    try {
      const yes = await S.builtIn(S.ML_DSA, S.join(await key, s, await prizeMessage(a))); out.textContent = yes ? T.wow : T.noOwn;
      if (yes) { const b = button(T.claim, () => pay(b, PRIZE, claimCall(a, s), T.won), 'btn btn-main'); out.append(el('div', { className: 'get-row' }, b)); }
    } catch (err) { out.textContent = why(err); } go.disabled = false;
  };
  const text = T.text(PRIZE, WORDS, S.ML_DSA, new Date(END * 1000).toISOString().replace('.000Z', ' UTC').replace('T', ', ')), part = (title, ...kids) => el('section', { className: 'part' }, el('h2', { textContent: title }), ...kids), p = (t) => el('p', { className: 'part-line', textContent: t });
  page.append(part(T.now, list, act, said), part(T.tryTitle, p(T.tryLine), el('div', { className: 'get-row' }, roll), told), part(T.howTitle, el('ol', { className: 'prize-steps' }, ...T.how.map((t) => el('li', { textContent: t }))), p(T.honest)),
    part(T.ownTitle, p(T.ownLine), form), part(T.textTitle, p(T.textLine), el('pre', { className: 'text code', tabIndex: 0, textContent: text }), el('div', { className: 'get-row' }, button(T.save, () => download('kabto-try-to-break-it.txt', text, 'text/plain'), 'btn'), button(T.copy, (e) => copy(text, e?.currentTarget), 'btn'))), part(T.limitsTitle, el('ul', {}, ...T.limits.map((t) => el('li', { textContent: t })))));
  look();
}
sayPage(document.body); document.title = `${T.title}, Kabto Seal`;
draw($('prize'));
