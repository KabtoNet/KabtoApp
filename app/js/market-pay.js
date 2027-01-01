// market-pay.js: getting one licence in Kabto Market. Each state says what is so and where the money is, and has one button that says
// what it does next. What the page cannot know, it says it does not know. Loaded when somebody wants a licence.
import { KABTO_PERCENT, MARKET, approveCall, buyCall, coinOf, coinsOf, licenceOf, readLicence, released, showPrice } from './market-call.js';
import { T, back, connect, copy, cost, linkTo, live, one, p, row, saver, short, txLink, urls, why, word } from './market.js';
import * as S from './seal.js';
import { button, el } from './ui.js';
import { landed, send } from './wallet.js';
import { DATES } from './words.js';

const P = T.pay, day = (t) => new Date(t * 1000).toLocaleDateString(DATES, { day: 'numeric', month: 'long', year: 'numeric' });

/** The licence as a sheet of paper: the only light thing on the page when it is there. */
function paper(x, { number, owner, time }) {
  const L = T.sheet, line = (k, v) => [el('dt', { textContent: k }), el('dd', { textContent: v })];
  return el('article', { className: 'm-paper' }, el('div', {}, p(L.title(number)), el('img', { src: 'helmet.webp', alt: '', width: 88, height: 74 })), p(L.line(x.name), 'm-paper-line'),
    el('dl', {}, ...line(L.wallet, short(owner)), ...(time ? line(L.since, day(time)) : []), ...line(L.maker, S.codeOf(x.o.maker)), ...line(L.offer, String(x.id))), p(L.foot));
}
/** What somebody sees who opens the link to a licence. No wallet is needed. */
export async function licenceView(number) {
  const l = await readLicence(number, urls), x = l && await one(l.offer), h = (text) => el('h1', { className: 'm-big', tabIndex: -1, textContent: text });
  return el('div', { className: 'm-screen' }, ...(x ? [h(x.name), p(T.sheet.theirs, 'm-soft'), paper(x, l), p(T.sheet.theirsNote, 'm-small'), row(el('a', { className: 'btn', href: `#${x.id}`, textContent: T.read }))] : [h(T.sheet.none), row(word(T.home, back))]));
}

export function payView(x) {
  const coin = coinOf(x.o.token), native = coin.name === 'OKB', price = cost(x.o), paid = x.o.price > 0n, two = paid && !native;
  let w = null, at = '', now = '', did = '', tx = '', allowed = false;
  const next = button('', () => press(), 'btn btn-main m-next'), say = live('m-say'), extra = el('div', { className: 'm-row' }), sheet = el('div'), places = el('ol', { className: 'm-places' }, ...T.places.map((t) => el('li', { textContent: t })));
  const way = el('div', { className: 'm-way', hidden: !paid }, el('div', { className: 'm-rail' }, el('div', { className: 'm-mover' }, el('span', { className: 'm-coin', textContent: price }))), places);
  const box = el('div', { className: 'm-screen' }, el('h1', { className: 'm-big', tabIndex: -1, textContent: x.name }), p(x.s.description, 'm-soft'), way, say, next, extra, sheet);

  /** name: the state. text: [what is so, one more line]. act: what the button does; none while something is under way. */
  function go(name, text, label, act, { where = 0, sure = true, links = [] } = {}) {
    now = name; did = act; say.replaceChildren(el('b', { textContent: text[0] }), el('span', { textContent: text[1] })); next.textContent = label; next.ariaDisabled = String(!act); next.hidden = !label;
    way.dataset.at = ['start', 'middle', 'end'][where]; way.dataset.sure = String(sure); [...places.children].forEach((li, i) => { if (i === where && sure) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current'); });
    extra.replaceChildren(...(tx && name !== 'start' ? [txLink(tx)] : []), ...links, ...(act && name !== 'done' ? [word(T.back, () => { location.hash = String(x.id); })] : []));
  }
  const first = () => go('start', paid ? P.start : P.startFree, P.startDo, join);
  async function press() { if (!did) return; const act = did; try { await act(); } catch (e) { failed(e); } }
  /** What went wrong, and the state that is true after it. asked: the wallet was asked to send, so it may have been sent. */
  function failed(e, asked = false) {
    if (e?.code === 4001) { if (w) ready(allowed && two ? [P.noAfterAllow(price), P.payTwo[1]] : [P.no, (paid ? P.pay : P.payFree)[1]]); else { first(); say.firstChild.textContent = P.no; } return; }
    if (e?.message === 'funds') { go('fee', [P.fee[0], T.funds(S.okb(e.fee), S.okb(e.balance))], P.again, check); return; }
    if (['closed', 'ended', 'noOffer'].includes(e?.why)) { go('over', P.over, T.back, () => { location.hash = String(x.id); }); return; }
    if (e?.why === 'had') { check().catch(failed); return; }
    if (e?.why === 'price') { go('price', P.price, P.reload, () => location.reload()); return; }
    if (e?.kind === 'offline') { go('offline', P.offline, P.offlineDo, check); return; }
    if (asked) { go('unclear', P.unclear, P.find, check, { where: 1, sure: false }); return; }
    go('other', [why(e), ''], P.lookAgain, w ? check : join);
  }
  async function join() {
    go('address', P.address, P.look); const c = await connect(next);
    if (!c) { const said = live(); go('noWallet', P.noWallet, T.copyLink, async () => { await copy(linkTo(`${x.id}-pay`)); said.textContent = T.copied; }, { links: [said] }); return; }
    ({ w, at } = c); await check();
  }
  /** Everything that can be known before a question costs something. */
  async function check() {
    if (!w) { await join(); return; }
    go('reading', P.reading, P.checking); const had = await licenceOf(at, x.id, urls); if (had) { await done(had, true); return; }
    const fresh = await one(x.id, true); if (!fresh?.o.open) throw Object.assign(new Error('over'), { why: 'closed' });
    const has = paid ? await (native ? S.balanceOf(at, urls) : coinsOf(x.o.token, at, urls)) : 0n; if (has < x.o.price) { go('coins', P.coins(`${showPrice(has, coin.places)} ${coin.name}`, price), P.again, check); return; }
    if (!native || !paid) { if (await S.balanceOf(at, urls) === 0n) { go('fee', P.fee, P.again, check); return; } }
    allowed = two && await released(x.o.token, at, urls) >= x.o.price; ready();
  }
  function ready(text) {
    if (two && !allowed) go('allow', text ?? P.allow(price), P.allowDo(price), () => sendIt(x.o.token, approveCall(x.o.price), 0n, P.waitAllow, 0, P.silentAllow, async () => { tx = ''; await check(); }));
    else go('pay', text ?? (!paid ? P.payFree : two ? P.payTwo : P.pay), !paid ? P.freeDo : two ? P.payDoTwo(price) : P.payDo(price), () => sendIt(MARKET, buyCall(x.id, x.o.token, x.o.price), native ? x.o.price : 0n, P.wait, 1, P.silent, () => done(0)));
  }
  /** One transaction: the wallet asks, X Layer answers, and then `then`. A silent chain is no failure: the button looks again. */
  async function sendIt(to, data, value, waits, where, silent, then) {
    let asked = false; tx = '';
    go('reading', P.reading, P.checking);
    try { tx = await send(w, to, data, { value, tell: (what, d) => { if (what === 'other') go('network', P.network, P.look); if (what === 'fee') { asked = true; go('ask', P.ask(d.fee === null ? '' : S.okb(d.fee)), P.look); } } }); } catch (e) { failed(e, asked); return; }
    const wait = async () => {
      go('wait', waits, P.waitDo, null, { where }); const ok = await landed(tx, urls);
      if (ok === null) go('silent', silent, P.lookAgain, wait, { where, sure: where === 0 }); else if (ok) await then(); else go('refused', P.refused, P.why, check);
    }; await wait();
  }
  /** It is paid. What is read after this can fail, and then it is still paid. */
  async function done(number, had = false) {
    const ours = x.o.price * BigInt(KABTO_PERCENT) / 100n, much = (n) => `${showPrice(n, coin.places)} ${coin.name}`;
    const n = number || await licenceOf(at, x.id, urls).catch(() => 0), l = n ? await readLicence(n, urls).catch(() => null) : null; if (!had) x.o.sold++;
    const said = live(), share = n ? button(T.sheet.share, async () => { await copy(linkTo(`licence-${n}`)); said.textContent = T.copied; }, 'btn') : null;
    go('done', had ? P.had : paid ? P.done(much(x.o.price - ours), much(ours)) : P.doneFree, '', null, { where: 2, links: [said] }); way.hidden = had || !paid;
    sheet.replaceChildren(paper(x, { number: n, owner: at, time: l?.time ?? 0 }), el('div', { className: 'm-after' }, saver(x, T.licenceWork(x.id, n), T.keep), share), n ? p(T.sheet.shareNote, 'm-small') : '');
  }
  first(); return box;
}
