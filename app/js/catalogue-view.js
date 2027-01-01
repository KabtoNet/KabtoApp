// catalogue-view.js: the list of all models in Models, three of them side by side, and "Pick for me".
// Loaded at the first click. openrouter.ai is asked only after a click whose text says so, and at most once a day.
// Names in the list come from outside: they are shown as text and never as HTML.
import { BROWSER_MODELS, support } from './browser.js';
import { FILTERS, KEEP_MS, MEMORY, ORDERS, PURPOSES, choose, costOf, fits, nextFree, ofFamily, pack, pickHere, pickOnline, prepare, unpack, wordsIn } from './catalogue.js';
import { listModels } from './llm.js';
import { mark } from './marks.js';
import { explain, isOnlineReady, openModels, pasteKeyFor, placeOf, useLocal, useOnline, wantModel } from './models.js';
import { OpenRouterError, listModels as readList, startLogin } from './openrouter.js';
import { provider } from './providers.js';
import { W } from './words.js';
import { app, button, copy, el, field, inTauri, local, onPhone, openSheet, say, toast } from './ui.js';

const C = W.catalogue;
const KEPT = 'kabto.catalogue', ROOM = 'kabto.computerMemory'; // not kabto.memory: the notes of Memory lie there

const STEP = 30, MOST = 3;

/* ---------- the list: in this tab, then the copy on this device, then the site ---------- */

let data = null; // {at, list}
let asking = null;
const fresh = () => data && Date.now() - data.at < KEEP_MS;

async function ask() {
  const list = await readList();
  if (!list.length) throw new OpenRouterError('server', '');
  data = { at: Date.now(), list: prepare(list) };
  local.set(KEPT, pack(list, data.at));
  return data;
}
async function getList(again = false) {
  if (!again && fresh()) return data;
  if (!again) {
    const kept = unpack(local.get(KEPT));
    if (kept) return (data = { at: kept.at, list: prepare(kept.list) });
    local.set(KEPT, '');
  }
  return asking ??= ask().finally(() => { asking = null; });
}
const wrong = (e) => {
  if (!(e instanceof OpenRouterError)) console.error(e);
  return e.code === 'offline' ? C.offline : e.code === 'limit' ? e.message : C.strange;
};

/* ---------- the memory of this computer: what the browser says, or what the person chose ---------- */

const memory = () => {
  const own = Number(local.get(ROOM));
  return MEMORY.includes(own) ? own : MEMORY.findLast((n) => n <= (navigator.deviceMemory ?? 0)) ?? 0;
};
function memoryField(changed) {
  const now = memory();
  const pick = el('select', {}, el('option', { value: '', textContent: C.memoryNone }), ...MEMORY.map((n) => el('option', { value: n, textContent: C.gb(n) })));
  pick.value = now || '';
  pick.onchange = () => { local.set(ROOM, pick.value); changed(); };
  const node = field(C.memory, pick, C.memoryHint);
  node.classList.add('cat-memory');
  return node;
}
const canRun = (m) => !onPhone && !!m.home && fits(m.home.gb, memory());

/* ---------- words for one model ---------- */

const day = (seconds) => new Date(seconds * 1000).toLocaleDateString(document.documentElement.lang || undefined, { year: 'numeric', month: 'long' });
const priceOf = (m) => { const c = costOf(m); return m.free ? C.costsNothing : c ? C.price(c.read, c.write) : C.noPrice; };
const lineOf = (m) => [C.made[m.kind], m.size ? C.size(m.size) : m.created && C.since(day(m.created)), m.context && C.room(wordsIn(m.context))].filter(Boolean).join(' ');
const badges = (m) => el('ul', { className: 'cat-badges' }, ...[['free', m.free], ['open', m.open], ['sees', m.sees], ['tools', m.tools], ['fits', canRun(m)]].filter(([, on]) => on).map(([k]) => {
  const li = el('li', { textContent: C.filter[k] });
  if (k === 'free') li.dataset.strong = '';
  return li;
}));
const named = (b, label) => { b.setAttribute('aria-label', label); return b; };
const nameNode = (m) => el('p', { className: 'cat-name' }, mark(m.id), m.short, el('span', { textContent: m.maker }));

/* ---------- use it ---------- */

function useIt(m) {
  if (isOnlineReady()) {
    useOnline(m.id);
    app.go('chat');
    toast(C.ready(m.short));
    return;
  }
  const N = C.connect, own = W.connect.openrouter;
  openSheet({ title: N.title(m.short), line: N.line, body(box) {
    const status = el('p', { className: 'get-status' });
    status.setAttribute('role', 'status');
    const paste = button(N.paste, () => { box.close(); pasteKeyFor(m.id); }, inTauri ? 'btn btn-main' : 'btn');
    const go = inTauri ? null : button(N.go, async () => {
      go.disabled = true;
      status.textContent = own.connecting;
      try { await startLogin(m.id); } catch (e) { status.dataset.state = 'error'; status.textContent = e instanceof OpenRouterError ? e.message : W.errors.unknown; }
      go.disabled = false;
    }, 'btn btn-main');
    if (go) go.id = 'cat-connect';
    return el('div', {}, el('p', { className: 'where', textContent: m.free ? N.free : `${N.paid} ${priceOf(m)}.` }), el('p', { className: 'where', textContent: own.privacy }), el('p', { className: 'help', textContent: own.keyNote }), el('div', { className: 'get-row' }, go, paste, status));
  } });
}

// home: {ollama, gb, license}. The line for the terminal, then a look if the model has arrived.
function runIt(home) {
  const H = C.home, name = home.ollama, base = provider('ollama').base;
  openSheet({ title: H.title(name), line: H.line(home.gb, home.license), body(box) {
    const line = `ollama pull ${name}`;
    const copyIt = named(button(W.thread.copy, () => copy(line, copyIt), 'btn'), `${W.thread.copy}: ${line}`);
    const status = el('p', { className: 'get-status' });
    status.setAttribute('role', 'status');
    const check = button(H.check, async () => {
      check.disabled = true;
      status.dataset.state = '';
      status.textContent = H.checking;
      try {
        const id = (await listModels({ provider: 'ollama', baseUrl: base })).find((x) => x === name || x === `${name}:latest`);
        if (id) { box.close(); useLocal('ollama', id); app.go('chat'); return; }
        status.textContent = H.missing(name);
      } catch (e) { status.textContent = explain({ kind: e.kind, where: e.where, at: placeOf({ provider: 'ollama', baseUrl: base }) }); }
      status.dataset.state = 'error';
      check.disabled = false;
    }, 'btn btn-main');
    check.id = 'cat-check';
    return el('div', {}, el('ol', { className: 'row-steps' }, ...H.steps.map((s) => el('li', { textContent: s }))),
      el('div', { className: 'pull' }, el('code', { textContent: line }), copyIt),
      el('p', { className: 'help', textContent: W.connect.ollama.privacy }),
      el('div', { className: 'get-row' }, check, button(H.how, () => { box.close(); openModels('ollama'); }, 'btn'), status));
  } });
}

/* ---------- one maker, in its own row of Models ---------- */

const FEW = 6;
/** family: {id, name}. Asks openrouter.ai, or takes the copy of today, and shows a few models with one button each. */
export async function showFamily(box, family) {
  const status = el('p', { className: 'get-status', textContent: fresh() ? W.app.loading : C.reading });
  status.setAttribute('role', 'status');
  box.replaceChildren(status);
  let all;
  try { all = ofFamily((await getList()).list, family.id); } catch (e) {
    status.dataset.state = 'error'; status.textContent = wrong(e);
    box.append(el('div', { className: 'get-row' }, button(C.again, () => showFamily(box, family), 'btn')));
    return;
  }
  if (!all.length) { status.textContent = W.models.noneOnline(family.name); return; }
  const list = el('ul', { className: 'cat-list' });
  const row = (m) => { const li = el('li', { className: 'cat-row' }, el('div', {}, nameNode(m), el('p', { className: 'cat-price', textContent: priceOf(m) }), badges(m)), el('div', { className: 'cat-do' }, named(button(C.use, () => useIt(m), 'btn'), C.useNamed(m.short)))); li.dataset.id = m.id; return li; };
  const more = button(W.models.allOf(all.length), () => { list.append(...all.slice(FEW).map(row)); more.remove(); list.children[FEW].querySelector('button').focus(); }, 'btn');
  list.append(...all.slice(0, FEW).map(row));
  box.replaceChildren(list, ...(all.length > FEW ? [more] : []));
  list.querySelector('button').focus({ preventScroll: true });
}

const refused = new Set(); // free models that reached their limit since the page opened
/** The next free model after one that refused: {id, short}, or null. The list is asked for, or the copy of today is used. */
export async function freeAfter(id) { refused.add(id); return nextFree((await getList()).list, refused); }

/* ---------- the list on the page ---------- */

const look = { text: '', on: [], order: 'newest', shown: STEP };
const chosen = new Map(); // id -> model, for side by side
let page = null; // {box, draw()}

export async function toggleList(box, opener) {
  const open = box.hidden;
  box.hidden = !open;
  opener.setAttribute('aria-expanded', String(open));
  opener.textContent = open ? C.hide : C.all;
  if (!open) { box.replaceChildren(); page = null; return; }
  await fillList(box);
}

async function fillList(box, again = false) {
  const status = el('p', { className: 'get-status', textContent: fresh() && !again ? '' : C.reading });
  status.setAttribute('role', 'status');
  if (!again || !data) box.replaceChildren(status);
  try {
    await getList(again);
    if (box.hidden) return; // closed meanwhile
    drawList(box);
    if (again) box.querySelector('.cat-again')?.focus();
  } catch (e) {
    const text = wrong(e);
    if (again && data) { toast(text, true); return; } // the one that was there stays
    status.dataset.state = 'error';
    status.textContent = text;
    box.append(el('div', { className: 'get-row' }, button(C.again, () => fillList(box), 'btn')));
  }
}

function drawList(box) {
  const search = el('input', { type: 'search', id: 'cat-search', value: look.text, spellcheck: false, autocomplete: 'off' });
  const order = el('select', { id: 'cat-order' }, ...ORDERS.map((o) => el('option', { value: o, textContent: C.orders[o] })));
  order.value = look.order;
  const count = el('span');
  const list = el('ul', { className: 'cat-list' });
  const none = el('p', { className: 'get-status', textContent: C.none, hidden: true });
  const more = button('', () => { const from = look.shown; look.shown += STEP; draw(from); list.children[from]?.querySelector('button')?.focus(); }, 'btn cat-more');
  const bar = el('div', { className: 'cat-bar', hidden: true });
  const room = memoryField(() => { look.shown = STEP; draw(); });
  const chips = el('fieldset', { className: 'cat-chips' }, el('legend', { textContent: C.filters }), ...FILTERS.filter((f) => f !== 'fits' || !onPhone).map((f) => {
    const b = button(C.filter[f], () => {
      look.on = look.on.includes(f) ? look.on.filter((x) => x !== f) : [...look.on, f];
      look.shown = STEP;
      b.setAttribute('aria-pressed', String(look.on.includes(f)));
      draw();
    }, 'cat-chip');
    b.dataset.filter = f;
    b.setAttribute('aria-pressed', String(look.on.includes(f)));
    return b;
  }));
  const again = button(C.again, async () => { again.disabled = true; await fillList(box, true); again.disabled = false; }, 'btn-text cat-again');
  const at = new Date(data.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  let telling = 0;
  function draw(from = 0) { // from: the rows before it are there already
    const found = choose(data.list, { ...look, memory: memory() });
    const text = C.count(found.length, data.list.length, at);
    if (count.textContent && count.textContent !== text) { clearTimeout(telling); telling = setTimeout(() => say(text), 600); } // said when the typing stops
    count.textContent = text;
    room.hidden = !look.on.includes('fits');
    const rows = found.slice(from, look.shown).map(row);
    if (from) list.append(...rows); else list.replaceChildren(...rows);
    none.hidden = found.length > 0;
    more.hidden = found.length <= look.shown;
    more.textContent = C.more(Math.min(STEP, found.length - look.shown));
    drawBar();
  }
  function row(m) {
    const compare = named(button(C.compare, () => {
      if (!chosen.delete(m.id)) { if (chosen.size >= MOST) { toast(C.most, true); return; } chosen.set(m.id, m); }
      compare.setAttribute('aria-pressed', String(chosen.has(m.id)));
      drawBar();
    }, 'btn'), C.compareNamed(m.short));
    compare.setAttribute('aria-pressed', String(chosen.has(m.id)));
    const li = el('li', { className: 'cat-row' }, el('div', {}, nameNode(m), el('p', { className: 'cat-line', textContent: lineOf(m) }), el('p', { className: 'cat-price', textContent: priceOf(m) }), badges(m)),
      el('div', { className: 'cat-do' }, named(button(C.use, () => useIt(m), 'btn'), C.useNamed(m.short)), canRun(m) ? named(button(C.run, () => runIt(m.home), 'btn'), C.runNamed(m.short)) : null, compare));
    li.dataset.id = m.id;
    return li;
  }
  function drawBar() {
    bar.hidden = !chosen.size;
    if (bar.hidden) return;
    const side = button(C.side, compareThem, 'btn btn-main');
    side.id = 'cat-side';
    side.disabled = chosen.size < 2;
    bar.replaceChildren(el('span', { textContent: C.chosen(chosen.size) }), side, button(C.clear, () => { chosen.clear(); draw(); search.focus({ preventScroll: true }); }, 'btn'));
  }

  search.oninput = () => { look.text = search.value; look.shown = STEP; draw(); };
  order.onchange = () => { look.order = order.value; look.shown = STEP; draw(); };
  page = { box, draw };
  box.replaceChildren(el('div', { className: 'cat-tools' }, field(C.search, search), field(C.order, order), chips, room),
    el('p', { className: 'cat-count' }, count, again), list, none, more, bar, el('p', { className: 'help', textContent: C.notes }));
  draw();
}

/* ---------- side by side ---------- */

function compareThem() {
  const all = [...chosen.values()], T = C.facts, yes = (v) => (v === null ? C.unknown : v ? C.yes : C.no);
  const cost = (m, k) => { const c = costOf(m); return m.free ? C.filter.free : c ? C.money(c[k]) : C.varies; };
  const facts = [
    [T.maker, (m) => m.maker], [T.open, (m) => (m.open ? C.yes : C.notSure)], [T.size, (m) => (m.size ? C.parameters(m.size) : C.unknown)],
    [T.room, (m) => (m.context ? C.wordsOf(wordsIn(m.context)) : C.unknown)], [T.read, (m) => cost(m, 'read')], [T.write, (m) => cost(m, 'write')],
    [T.sees, (m) => yes(m.sees)], [T.tools, (m) => yes(m.tools)], [T.since, (m) => (m.created ? day(m.created) : C.unknown)], [T.home, (m) => (m.home ? C.needs(m.home.gb) : C.notHome)],
  ];
  const th = (textContent, scope) => el('th', { textContent, scope });
  openSheet({ title: C.side, className: 'sheet cat-wide', body: (box) => {
    const table = el('div', { className: 'cat-table', tabIndex: 0 }, el('table', {},
      el('thead', {}, el('tr', {}, th(T.model, 'col'), ...all.map((m) => { const h = th('', 'col'); h.append(mark(m.id), m.short); return h; }))),
      el('tbody', {}, ...facts.map(([name, of]) => el('tr', {}, th(name, 'row'), ...all.map((m) => el('td', { textContent: of(m) })))),
        el('tr', {}, el('td'), ...all.map((m) => el('td', {}, named(button(C.use, () => { box.close(); useIt(m); }, 'btn'), C.useNamed(m.short))))))));
    table.setAttribute('role', 'region');
    table.setAttribute('aria-label', C.side);
    return el('div', {}, table);
  } });
}

/* ---------- pick for me ---------- */

const answers = { purpose: 'everyday', place: 'online', free: 'free' };

/** preset: answers that are given already, such as { place: 'online', free: 'free' }. */
export function pickForMe(preset = null) {
  if (preset && !(preset instanceof Node)) Object.assign(answers, preset);
  const Z = C.wizard;
  openSheet({ title: Z.title, line: Z.line, body(box) {
    const out = el('div', { className: 'cat-picks' });
    out.setAttribute('role', 'status');
    const note = el('p', { className: 'help' });
    const group = (key, legend, options) => el('fieldset', { className: 'cat-chips' }, el('legend', { textContent: legend }), ...options.map(([value, text]) => {
      const r = el('input', { type: 'radio', name: `cat-${key}`, value, checked: answers[key] === value });
      r.onchange = () => { answers[key] = value; draw(); };
      return el('label', { className: 'cat-chip' }, r, el('span', { textContent: text }));
    }));
    const price = group('free', Z.price, Object.entries(Z.prices)), room = memoryField(() => draw());
    const show = button(Z.show, find, 'btn btn-main');
    show.id = 'cat-show';
    let turn = 0;
    function draw() { // another answer: the suggestions before are not for it
      turn++;
      const here = answers.place === 'here';
      price.hidden = here;
      room.hidden = !here || onPhone;
      note.textContent = here ? Z.hereFree : Z.onlineAsks;
      show.disabled = false;
      out.replaceChildren();
    }
    const card = (sign, name, maker, why, line, act, label, does) => el('div', { className: 'cat-pick' }, el('div', {}, el('p', { className: 'cat-name' }, mark(sign), name, el('span', { textContent: maker })), el('p', { className: 'cat-line', textContent: why }), line && el('p', { className: 'cat-price', textContent: line })),
      named(button(label, () => { box.close(); act(); }, 'btn'), does));
    async function find() {
      const mine = ++turn;
      show.disabled = true;
      out.replaceChildren(el('p', { className: 'get-status', textContent: answers.place === 'here' || fresh() ? W.app.loading : C.reading }));
      let kids;
      try { kids = await (answers.place === 'here' ? here() : online()); } catch (e) { kids = [el('p', { className: 'get-status', textContent: wrong(e) })]; kids[0].dataset.state = 'error'; }
      if (mine !== turn) return;
      out.replaceChildren(...kids);
      show.disabled = false;
    }
    async function online() {
      const { list } = await getList();
      const picks = pickOnline(list, { purpose: answers.purpose, free: answers.free === 'free' });
      if (!picks.length) return [el('p', { className: 'where', textContent: Z.none })];
      return picks.map(({ model: m, why }) => card(m.id, m.short, m.maker, why === 'room' ? Z.why.room(wordsIn(m.context)) : Z.why[why], priceOf(m), () => useIt(m), C.use, C.useNamed(m.short)));
    }
    async function here() {
      const has = memory(), { purpose } = answers;
      if (!has && !onPhone) { room.querySelector('select').focus(); return [el('p', { className: 'where', textContent: Z.memoryFirst })]; }
      const cards = (onPhone ? [] : pickHere({ purpose, memory: has })).map((p) => card(p.ollama, p.ollama, p.maker, Z.why.here(p.gb, has), '', () => runIt(p), C.run, C.runNamed(p.ollama)));
      if (cards.length < MOST) { // one that needs no program at all
        const can = await support();
        const m = can.ok && BROWSER_MODELS.filter((x) => can.models.includes(x.id) && (purpose !== 'pictures' || x.sees) && (purpose !== 'tools' || x.tools)).sort((a, b) => (b.id === can.recommended) - (a.id === can.recommended))[0];
        if (m) cards.push(card(m.id, m.name, W.connect.browser.name, `${Z.why.browser(Z.browserSize(m.sizeMB))} ${m.good}`, '', () => wantModel(m.id), C.use, C.useNamed(m.name)));
      }
      if (!cards.length) return [el('p', { className: 'where', textContent: Z.noneHere })];
      return ['pictures', 'everyday'].includes(purpose) ? cards : [...cards, el('p', { className: 'help', textContent: Z.larger })];
    }
    draw();
    return el('div', {}, group('purpose', Z.what, PURPOSES.map((x) => [x, Z.purposes[x]])), group('place', Z.where, [['here', onPhone ? Z.placesPhone : Z.places.here], ['online', Z.places.online]]), price, room, note, el('div', { className: 'get-row' }, show), out);
  } }).then(() => page?.draw()); // the memory may have changed
}
