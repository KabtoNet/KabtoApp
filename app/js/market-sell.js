// market-sell.js: offering a skill in Kabto Market. The maker writes on the sheet that buyers read, so there is no form and no preview.
// Then a price, a key when there is none yet, and one signature. Loaded when somebody wants to sell.
import { LEAST, makeMe, me, sign } from './maker.js';
import { COINS, KABTO_PERCENT, MARKET, MOST_TEXT, offerCall, offerMessage, readPrice, showPrice } from './market-call.js';
import { exampleOf, jobOf, title, withExample } from './market-find.js';
import { T, back, connect, copy, linkTo, live, one, p, pay, pick, row, scrollUp, txLink, typed, urls, why, word, worker } from './market.js';
import * as S from './seal.js';
import { look } from './skill-check.js';
import { listSkills, toSkillMd } from './skills.js';
import { button, download, el, field } from './ui.js';
import { W } from './words.js';
import { howMany } from './market-call.js';

const L = T.sell, DRAFT = 'kabto.market-draft', STOPS = { OKB: ['0', '0.01', '0.02', '0.03', '0.05', '0.1', '0.2', '0.3', '0.5', '1', '2'], USDT: ['0', '1', '2', '3', '5', '8', '10', '15', '20', '30', '50', '100'] };

export async function sheet({ open, refresh }) {
  let draft = {}; try { draft = JSON.parse(sessionStorage.getItem(DRAFT)) ?? {}; } catch { /* a new sheet */ }
  const keep = () => { try { sessionStorage.setItem(DRAFT, JSON.stringify(read())); } catch { /* not kept */ } };
  const area = (id, label, place, rows, max) => { const t = el('textarea', { id: `sell-${id}`, rows, placeholder: place, value: draft[id] ?? '' }); if (max) t.maxLength = max; t.setAttribute('aria-label', label); t.oninput = () => { grow(t); keep(); said.textContent = ''; }; return t; };
  const grow = (t) => { t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px`; };
  const name = area('name', L.nameLabel, L.name, 1, 60), job = area('job', T.need, L.job, 1, 300), rules = area('rules', L.rulesLabel, L.rules, 8), ask = area('ask', L.ask, '', 2), without = area('without', T.without, '', 3), withIt = area('with', T.with, '', 3), fields = [name, job, rules, ask, without, withIt];
  const read = () => ({ name: name.value, job: job.value, rules: rules.value, ask: ask.value, without: without.value, with: withIt.value, example: !extra.hidden });
  if (!draft.job && typed()) job.value = typed();
  const part = (label, t) => el('label', { className: 'm-part' }, el('span', { textContent: label }), t);
  const extra = el('div', { className: 'm-extra', hidden: !draft.example }, p(L.example), part(L.ask, ask), part(T.without, without), part(T.with, withIt)), toggle = word('', () => { extra.hidden = !extra.hidden; label(); keep(); fields.forEach(grow); if (!extra.hidden) ask.focus(); });
  const label = () => { toggle.textContent = extra.hidden ? L.addExample : L.noExample; }; label();
  const signed = el('b'), cost = el('b'), paper = el('article', { className: 'm-paper m-write' }, name, el('p', { className: 'm-need' }, el('span', { textContent: T.need })), job, rules, extra, toggle, el('footer', {}, el('p', {}, el('span', { textContent: `${L.signedBy} ` }), signed), cost));
  const h = el('h1', { className: 'm-big', tabIndex: -1 }), line = p('', 'm-soft'), steps = el('ol', { className: 'm-steps' }, ...L.steps.map((t) => el('li', { textContent: t }))), act = el('div', { className: 'm-act' }), said = live();
  const box = el('div', { className: 'm-sell' }, el('div', { className: 'm-head' }, steps, h, line), paper, el('div', {}, act, said));
  let amount = draft.amount ?? '0.05', coin = COINS.find((c) => c.name === 'OKB'), text = null, tx = '';

  function at(step, ...kids) {
    [h.textContent, line.textContent] = L.heads[step]; const n = { write: 0, price: 1, key: 2, sign: 2, done: 3 }[step]; [...steps.children].forEach((li, i) => { if (i === n) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current'); });
    fields.forEach((f) => { f.readOnly = step !== 'write'; f.rows = f.readOnly ? 1 : f === rules ? 8 : f === name || f === job ? 1 : 2; grow(f); }); toggle.hidden = step !== 'write'; paper.dataset.step = step; said.textContent = ''; act.replaceChildren(...kids); scrollUp(); if (step !== 'write') h.focus({ preventScroll: true });
  }
  const missing = (f, t) => { said.textContent = t; f.focus(); return null; };

  /* ---------- write ---------- */
  function build() {
    if (!name.value.trim()) return missing(name, L.noName); if (!job.value.trim()) return missing(job, L.noJob); if (!rules.value.trim()) return missing(rules, L.noRules);
    const e = { ask: ask.value, without: without.value, with: withIt.value }, full = Object.values(e).filter((v) => v.trim()).length; if (!extra.hidden && full > 0 && full < 3) return missing([ask, without, withIt].find((f) => !f.value.trim()), L.halfExample);
    const d = job.value.trim(), t = S.utf8(toSkillMd({ name: name.value, description: d[0].toLocaleUpperCase() + d.slice(1), body: withExample(rules.value, !extra.hidden && full === 3 ? e : null) })); if (t.length > MOST_TEXT) return missing(rules, T.long(MOST_TEXT)); return t;
  }
  async function write() {
    const own = (await listSkills().catch(() => [])).filter((s) => s.source === 'yours').slice(0, 6), next = button(L.next, () => { text = build(); if (text) price(); }, 'btn btn-main');
    at('write', row(next, word(T.home, back)), ...(own.length ? [el('div', { className: 'm-others' }, el('h3', { textContent: L.yours }), el('ul', { className: 'm-jobs' }, ...own.map((s) => el('li', {}, button(s.name, () => {
      const e = exampleOf(s.body); name.value = title(s.name); job.value = s.description || jobOf(s); rules.value = e ? s.body.slice(0, s.body.search(/^## Example[ \t]*$/m)).trim() : s.body; [ask.value, without.value, withIt.value] = e ? [e.ask, e.without, e.with] : ['', '', '']; extra.hidden = !e; label(); keep(); fields.forEach(grow); next.focus(); })))))] : []));
    fields.forEach(grow); warns();
  }
  const warns = () => { const s = { name: name.value, description: job.value, body: rules.value }, w = rules.value ? look(s).warns : []; if (w.length) said.textContent = `${T.flag} ${W.skills.look.warns[w[0].kind]}`; }; rules.onblur = warns;

  /* ---------- price ---------- */
  function price() {
    const big = el('output', { className: 'm-get' }), buyer = p('', 'm-soft'), range = el('input', { type: 'range', min: 0, step: 1, id: 'sell-slide' }), exact = el('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', id: 'sell-price', value: amount });
    const draw = (slide = true) => {
      const n = readPrice(amount, coin.places); range.max = STOPS[coin.name].length - 1; if (slide) { const i = STOPS[coin.name].findIndex((v) => Number(v) >= Number(amount.replace(',', '.'))); range.value = i < 0 ? range.max : i; }
      const show = (v) => `${showPrice(v, coin.places)} ${coin.name}`; range.setAttribute('aria-valuetext', n === null ? '' : show(n)); said.textContent = n === null ? T.badPrice(coin.places) : '';
      big.textContent = !n ? (n === null ? '' : L.free) : show(n - n * BigInt(KABTO_PERCENT) / 100n); buyer.textContent = n === null ? '' : n ? L.pays(show(n)) : L.paysNone; cost.textContent = n === null ? '' : n ? show(n) : T.free; get.hidden = !n;
    };
    const get = p(L.get, 'm-small'); range.oninput = () => { amount = STOPS[coin.name][range.value]; exact.value = amount; draw(false); }; exact.oninput = () => { amount = exact.value.trim(); draw(); };
    const go = () => { if (readPrice(amount, coin.places) === null) { said.textContent = T.badPrice(coin.places); exact.focus(); return; } key(); };
    at('price', el('div', {}, get, big, buyer), el('label', { className: 'sr-only', htmlFor: 'sell-slide', textContent: L.slide }), range, pick(L.coin, false, [['OKB', 'OKB'], ['USDT', 'USDT']], coin.name, (v) => { coin = COINS.find((c) => c.name === v); amount = STOPS[v][4]; exact.value = amount; draw(); }), field(L.type, exact), p(L.fixed, 'm-small'), row(button(L.go, go, 'btn btn-main'), word(L.back, write))); draw();
  }

  /* ---------- a key, once ---------- */
  async function key() {
    const m = await me(); if (m) { ready(m); return; }
    const secret = (id) => el('input', { type: 'password', id, autocomplete: 'new-password' }), a = secret('sell-pass'), b = secret('sell-pass-2'), T2 = W.seal, form = el('form', { className: 'm-key', noValidate: true }, field(L.pass, a, L.passHint), field(L.passAgain, b), row(el('button', { type: 'submit', className: 'btn btn-main', textContent: L.make }), word(L.back, price)), el('a', { className: 'm-word', href: './#v=seal', textContent: L.hasKey })); let busy = false;
    form.onsubmit = async (e) => {
      e.preventDefault(); if (busy) return; if (a.value.length < LEAST) { said.textContent = T2.passShort; a.focus(); return; } if (a.value !== b.value) { said.textContent = T2.passOther; b.focus(); return; }
      busy = true; said.textContent = L.making;
      try {
        const code = await makeMe(a.value, (file, name_) => new Promise((yes) => { const save = () => download(`kabto-maker-${name_}.json`, file, 'application/json'); save(); said.textContent = ''; const have = button(L.have, () => yes(true), 'btn btn-main'); act.replaceChildren(p(L.file), row(have, button(L.saveAgain, save, 'btn')), word(L.back, () => { yes(false); price(); })); have.focus(); }));
        if (code) ready(await me());
      } catch { said.textContent = W.errors.unknown; } finally { busy = false; }
    };
    at('key', form); a.focus();
  }

  /* ---------- sign ---------- */
  function ready(m) {
    signed.textContent = m.code; const right = el('input', { type: 'checkbox', id: 'sell-right' });
    const go = worker(L.sign, async (b) => {
      if (!open) { said.textContent = T.absent; return; } if (!right.checked) { said.textContent = T.sayRight; right.focus(); return; }
      try {
        said.textContent = W.seal.asking; const c = await connect(b); if (!c) { said.textContent = W.seal.noWallet; return; } said.textContent = W.xlayer.signing;
        const o = { maker: m.id, text, payTo: c.at, token: coin.token, price: readPrice(amount, coin.places), number: Date.now() }, signature = await sign(await offerMessage(o));
        said.textContent = W.seal.asking; tx = await pay(c.w, MARKET, offerCall({ ...o, key: m.key, backup: m.backup, signature }), said); await done(m);
      } catch (e) { said.textContent = why(e); if (e?.tx) said.append(' ', txLink(e.tx)); }
    }, 'btn btn-main');
    at('sign', el('label', { className: 'm-right' }, right, el('span', { textContent: L.right })), row(go, word(L.back, price)), p(L.paid, 'm-small')); if (!open) said.textContent = T.absent;
  }
  /** It is on the chain. Its number is the newest offer of this maker with this text: somebody else can have offered in the same second. */
  async function done(m) {
    try { sessionStorage.removeItem(DRAFT); } catch { /* nothing was kept */ }
    let id = 0; try { await refresh(); const n = await howMany(urls), mine = new TextDecoder().decode(text); for (let i = n; i > Math.max(0, n - 12) && !id; i--) { const x = await one(i); if (x && x.o.text === mine && S.hex(x.o.maker) === S.hex(m.id)) id = i; } } catch { /* the market can be read again later */ }
    const note = live(); at('done', ...(id ? [el('code', { className: 'm-link', textContent: linkTo(id) }), row(button(T.copyLink, async () => { await copy(linkTo(id)); note.textContent = T.copied; }, 'btn btn-main'), el('a', { className: 'btn', href: `#${id}`, textContent: L.show }))] : []), note, txLink(tx), word(L.another, () => { fields.forEach((f) => { f.value = ''; }); extra.hidden = true; label(); signed.textContent = cost.textContent = ''; write(); }));
  }
  await write(); requestAnimationFrame(() => fields.forEach(grow)); return box;
}
