// market.js: the page market.html. Skills that people offer, read from X Layer. Everybody reads the whole text before paying, and can
// use it for themselves for nothing. What is sold is the licence to use it at work. This page never holds money or a key of a wallet:
// the person's own wallet pays the contract, which gives 95% to the maker and 5% to Kabto in the same transaction.
import { CHAIN } from './chain.js';
import { me, sign } from './maker.js';
import { COINS, KABTO_PERCENT, MARKET, MOST_TEXT, approveCall, buyCall, closeCall, coinOf, coinsOf, howMany, licenceOf, offerCall, offerMessage, readOffer, readPrice, released, showPrice } from './market-call.js';
import * as S from './seal.js';
import { look } from './skill-check.js';
import { listSkills, parseSkillMd, saveSkill, toSkillMd } from './skills.js';
import { $, button, el, field } from './ui.js';
import { landed, send, wallet, walletAddress } from './wallet.js';
import { DATES, W, sayPage } from './words.js';
import { shell } from './shell.js';
shell('skills'); // the sidebar of the app around this page

const T = W.market, urls = CHAIN.rpcUrls, page = $('market'), PAGE = 12;
const out = (href, text) => el('a', { href, target: '_blank', rel: 'noopener noreferrer', textContent: text }), txLink = (tx) => out(`${CHAIN.explorer}/tx/${tx}`, W.seal.seeIt);
const p = (text, className = 'part-line') => el('p', { className, textContent: text }), row = (...kids) => el('div', { className: 'get-row' }, ...kids), part = (title, ...kids) => el('section', { className: 'part' }, el('h2', { textContent: title }), ...kids);
const live = (className) => { const n = el('p', { className }); n.setAttribute('role', 'status'); return n; };
const short = (a) => `${a.slice(0, 6)}…${a.slice(-4)}`, cost = (o, c = coinOf(o.token)) => (o.price ? `${showPrice(o.price, c.places)} ${c.name}` : T.free);
const why = (e) => (e?.code === 4001 ? T.no : T.why[e?.why] ?? (e?.message === 'chain' ? W.xlayer.wrongChain : e?.message === 'funds' ? T.funds(S.okb(e.fee), S.okb(e.balance)) : e?.kind === 'offline' ? W.xlayer.offline : e?.kind === 'missing' ? T.absent : `${W.xlayer.other} ${e?.detail ?? e?.message ?? ''}`));
/** A button that keeps the focus while it works. */
const worker = (text, act, className) => { const b = button(text, async () => { if (b.ariaDisabled === 'true') return; b.ariaDisabled = 'true'; try { await act(b); } finally { b.ariaDisabled = 'false'; } }, className); return b; };

/** One transaction, with every step said. It resolves with its hash when it is done there, and throws when it is not. */
async function pay(provider, to, data, said, value = 0n) {
  const tx = await send(provider, to, data, { value, tell: (what, d) => { if (what === 'other') said.textContent = W.seal.switching; if (what === 'fee') said.textContent = W.seal.feeAsk(d.fee === null ? '' : S.okb(d.fee)); } });
  said.textContent = W.seal.waiting; said.append(' ', txLink(tx)); const ok = await landed(tx, urls);
  if (!ok) throw Object.assign(new Error('tx'), { detail: ok === null ? T.late : T.failed, tx }); return tx;
}
let mine = ''; // the address of the wallet, after the person gave it
async function connect(from, said) {
  const w = await wallet(from, W.xlayer.which); if (!w) { said.textContent = W.seal.noWallet; return null; }
  said.textContent = W.seal.asking; mine = (await walletAddress(w) ?? '').toLowerCase(); if (!mine) throw new Error('tx'); return w;
}

/* ---------- the offers ---------- */

const list = el('div', { className: 'market-list' }), state = live('where'), more = worker(T.more, () => next(), 'btn'), moreRow = row(more); moreRow.hidden = true;
let from = 0, shown = 0;

let maker = ''; // of this browser, when somebody seals here
function skillOf(o) { try { return parseSkillMd(o.text); } catch { return null; } }
const title = (name) => { const t = name.replace(/-+/g, ' ').trim(); return t ? t[0].toLocaleUpperCase() + t.slice(1) : name; }; // the format wants small letters and hyphens
function offerRow(o, s) {
  const code = S.codeOf(o.maker), said = live('where market-said'), acts = row(), sold = el('span'), body = el('div', { className: 'market-body' }), found = look(s);
  const head = el('summary', {}, el('b', { textContent: title(s.name) }), el('span', { textContent: s.description }), sold, el('span', { className: 'market-price', textContent: cost(o) }));
  const count = () => { sold.textContent = `${T.by(code, o.sold)}${found.warns.length ? `. ${T.flag}` : ''}`; }; count();
  const have = (n) => { buy.hidden = true; said.textContent = T.yours(n); said.classList.add('market-mine'); };
  const buy = worker(o.price ? T.buy(cost(o)) : T.buyFree, async (b) => {
    said.textContent = W.xlayer.asking;
    try {
      const w = await connect(b, said); if (!w) return;
      const had = await licenceOf(mine, o.id, urls); if (had) { have(had); return; }
      const coin = coinOf(o.token), native = coin.name === 'OKB';
      if (!native && o.price) {
        if (await coinsOf(o.token, mine, urls) < o.price) { said.textContent = T.coins(cost(o)); return; }
        if (await released(o.token, mine, urls) < o.price) { said.textContent = T.release(cost(o)); await pay(w, o.token, approveCall(o.price), said); }
      }
      said.textContent = W.seal.asking; const tx = await pay(w, MARKET, buyCall(o.id, o.token, o.price), said, native ? o.price : 0n);
      o.sold++; count(); have(await licenceOf(mine, o.id, urls)); said.append(' ', txLink(tx));
    } catch (e) { said.textContent = why(e); if (e?.tx) said.append(' ', txLink(e.tx)); }
  }, found.warns.length ? 'btn' : 'btn btn-main');
  const add = worker(T.add, async () => {
    try { await saveSkill({ name: title(s.name), description: s.description, body: s.body, author: s.author, license: T.licence(o.id), source: 'imported', from: `https://www.kabto.cloud/app/market#${o.id}`, maker: code, seal: 'good' }); said.textContent = T.added; said.append(' ', el('a', { href: './#v=skills', textContent: T.skills })); } catch (e) { said.textContent = e?.code === 'taken' || /already/.test(e?.message) ? T.taken : e?.message ?? W.errors.unknown; }
  }, 'btn');
  const stop = worker(T.stop, async (b) => { try { const w = await connect(b, said); if (!w) return; if (mine !== o.payTo) { said.textContent = T.notYours(short(o.payTo)); return; } await pay(w, MARKET, closeCall(o.id), said); said.textContent = T.stopped; buy.hidden = stop.hidden = true; } catch (e) { said.textContent = why(e); } }, 'btn btn-text');
  acts.append(buy, add, ...(S.hex(o.maker) === maker ? [stop] : []));
  body.append(found.warns.length ? el('div', { className: 'report' }, el('div', {}, ...found.warns.map((w) => el('div', { className: 'check' }, el('p', { className: 'check-title', textContent: W.skills.look.warns[w.kind] }), w.quote && el('p', { className: 'check-text', textContent: w.quote }))))) : p(W.skills.look.warnsNone, 'help'),
    el('pre', { className: 'text', tabIndex: 0, textContent: s.body }), p(T.split(o.price ? cost(o) : '', KABTO_PERCENT), 'help'), acts, said);
  const d = el('details', { className: 'market-offer', id: `offer-${o.id}` }, head, body); d.ontoggle = () => { if (d.open) history.replaceState(null, '', `#${o.id}`); }; return d;
}
/** The next older ones. What is closed, in an unknown coin, or not a skill, is left out. */
async function next() {
  more.textContent = W.xlayer.asking; let added = 0;
  try {
    while (from > 0 && added < PAGE) {
      const ids = Array.from({ length: Math.min(6, from) }, (_, i) => from - i); from -= ids.length;
      for (const o of await Promise.all(ids.map((id) => readOffer(id, urls)))) { const s = o?.open && coinOf(o.token) ? skillOf(o) : null; if (s && !$(`offer-${o.id}`)) { list.append(offerRow(o, s)); added++; shown++; } }
    }
    state.textContent = ''; if (!shown) list.replaceChildren(el('p', { className: 'market-none', textContent: T.none }));
  } catch (e) { state.textContent = why(e); }
  more.textContent = T.more; moreRow.hidden = from <= 0;
}
/** One offer from a link, on top and open. */
async function one(id) {
  try { const o = await readOffer(id, urls), s = o && coinOf(o.token) && skillOf(o); if (!s || !o.open) { state.textContent = T.gone; return; } const d = offerRow(o, s); d.open = true; list.prepend(d); shown++; } catch { state.textContent = T.gone; }
}

/* ---------- is the contract there? ---------- */

let J = null; const put = el('div');
async function start() {
  state.textContent = W.xlayer.asking;
  try {
    J ??= await (await fetch('market-contract.json')).json(); const code = await S.ask('eth_getCode', [MARKET, 'latest'], urls), there = code === J.deployed;
    sell.hidden = !there; list.hidden = !there; if (!there) { state.textContent = code === '0x' ? T.absent : T.different; if (code === '0x' && !put.firstChild) put.append(row(putIt), putSaid); return; }
    put.replaceChildren(); maker = await me().then((m) => (m ? S.hex(m.id) : '')); from = await howMany(urls); list.replaceChildren(); shown = 0; const id = Number(location.hash.slice(1)); if (Number.isSafeInteger(id) && id > 0 && id <= from) await one(id); await next();
  } catch (e) { state.textContent = why(e); state.append(' ', button(W.xlayer.again, start, 'btn-text')); }
}
const putSaid = live('where'), putIt = worker(W.xlayer.putTitle, async (b) => { try { const w = await connect(b, putSaid); if (!w) return; await pay(w, S.PROXY, `0x${'0'.repeat(64)}${J.bytecode.slice(2)}`, putSaid); await start(); } catch (e) { putSaid.textContent = why(e); } }, 'btn');

/* ---------- offer a skill ---------- */

const which = el('select', { id: 'market-which' }), price = el('input', { id: 'market-amount', type: 'text', inputMode: 'decimal', autocomplete: 'off', placeholder: '5' }), coin = el('select', { id: 'market-coin' }, ...COINS.map((c) => el('option', { value: c.name, textContent: c.name })));
const right = el('input', { type: 'checkbox', id: 'market-right' }), sellSaid = live('where'), form = el('form', { className: 'market-sell' }), sell = part(T.sellTitle, p(T.sellLine(100 - KABTO_PERCENT, KABTO_PERCENT)), form); sell.hidden = true;
const go = el('button', { type: 'submit', className: 'btn btn-main', textContent: T.sell }); let own = [], busy = false;
async function drawSell() {
  own = (await listSkills()).filter((s) => s.source === 'yours'); const m = await me();
  if (!m) { form.replaceChildren(p(T.needKey), row(el('a', { className: 'btn', href: './#v=seal', textContent: T.makeKey }))); return; }
  if (!own.length) { form.replaceChildren(p(T.needSkill), row(el('a', { className: 'btn', href: './#v=skills', textContent: T.writeOne }))); return; }
  which.replaceChildren(...own.map((s) => el('option', { value: s.id, textContent: s.name })));
  form.replaceChildren(field(T.which, which), el('div', { className: 'pairs' }, field(T.price, price, T.priceHint), field(T.coin, coin)), el('label', { className: 'market-right' }, right, el('span', { textContent: T.right })), p(T.signedBy(m.code), 'help'), row(go), sellSaid);
}
form.onsubmit = async (e) => {
  e.preventDefault(); if (busy) return; const s = own.find((x) => x.id === which.value), c = COINS.find((x) => x.name === coin.value), amount = readPrice(price.value, c.places), text = S.utf8(toSkillMd(s));
  if (amount === null) { sellSaid.textContent = T.badPrice(c.places); price.focus(); return; } if (text.length > MOST_TEXT) { sellSaid.textContent = T.long(MOST_TEXT); return; } if (!right.checked) { sellSaid.textContent = T.sayRight; right.focus(); return; }
  busy = true; go.ariaDisabled = 'true'; sellSaid.textContent = W.xlayer.asking;
  try {
    const m = await me(), w = await connect(go, sellSaid); if (!w) return; sellSaid.textContent = W.xlayer.signing;
    const o = { maker: m.id, text, payTo: mine, token: c.token, price: amount, number: Date.now() }, signature = await sign(await offerMessage(o));
    sellSaid.textContent = W.seal.asking; const tx = await pay(w, MARKET, offerCall({ ...o, key: m.key, backup: m.backup, signature }), sellSaid);
    await start(); sellSaid.textContent = T.offered; sellSaid.append(' ', txLink(tx)); right.checked = false;
  } catch (err) { sellSaid.textContent = why(err); if (err?.tx) sellSaid.append(' ', txLink(err.tx)); } finally { busy = false; go.ariaDisabled = 'false'; }
};

/* ---------- the page ---------- */

sayPage(page); document.title = T.title;
page.append(state, put, list, moreRow, sell, part(T.termsTitle, el('ul', { className: 'market-terms' }, ...T.terms.map((t) => el('li', { textContent: t })))),
  part(T.howTitle, el('ul', { className: 'market-terms' }, ...T.how(100 - KABTO_PERCENT, KABTO_PERCENT).map((t) => el('li', { textContent: t }))), row(out(`${CHAIN.explorer}/address/${MARKET}`, T.contract), out('https://github.com/KabtoNet/KabtoApp/blob/main/contracts/KabtoMarket.sol', T.source))));
start(); drawSell(); document.addEventListener('visibilitychange', () => { if (!document.hidden && !busy && !form.contains(document.activeElement)) drawSell(); });
