// web-panel.js: the tiny browser. The text of a page, in the panel beside a chat and in the Web part, with the passages the
// model got marked. A page is drawn from its text alone: every word goes in with textContent, and nothing of the site is loaded.
//
//   follow(chat)              the chat that is open now, the book of a task of the Agent, or null. The panel of another one closes
//   watch(chat, web, going)   a call of the extension Web: opens the panel and shows what is read, then the page or why not
//   open(chat, message, i)    the page of a source of an answer, at that passage
//   tinyBrowser(options)      the same thing for a part of the app, see web-view.js
//   connectReader()           the sheet that connects kabto web
import { WebError, askReader, readPage } from './web-read.js';
import { keepPage, reader, setReader, siteOf, taken } from './web-tools.js';
import { codeLine } from './extensions-view.js';
import { readBridge } from './extension-list.js';
import { DATES, W } from './words.js';
import { $, app, button, catchFocus, el, field, inTauri, isAbort, openSheet, say, toast } from './ui.js';

const S = W.web, R = S.reader;
const DOCS = 'https://www.kabto.cloud/docs/extensions';

/** Opens an address outside of Kabto: in a small window, or as the desktop app does it. */
export function openOutside(url) {
  if (inTauri) location.href = `kabto-web:${url}`; // caught by the desktop shell: the page itself does not move
  else window.open(url, '_blank', `popup,noopener,noreferrer,width=520,height=${Math.min(860, screen.availHeight - 80)},left=${Math.max(0, screen.availWidth - 560)},top=40`);
}
const outsideLink = (url, className = 'btn') => (inTauri ? button(S.outside, () => openOutside(url), className)
  : el('a', { className, href: url, target: '_blank', rel: 'noopener noreferrer', textContent: S.outside }));

/* ---------- a page, from its text ---------- */

// Where a passage stands in the text. A passage from a table brings the first row of it along: that line is not at its place.
function placeOf(text, s) {
  for (const t of [s.text, s.text.slice(s.text.indexOf('\n') + 1)]) {
    const from = t.trim() ? text.indexOf(t) : -1;
    if (from >= 0) return { n: s.n, quiet: s.quiet, from, to: from + t.length };
  }
  return null;
}

/** marks: [{n, from, to}]. Gives the nodes and for each number the first node of its passage. */
function drawText(text, marks) {
  const out = [], first = new Map(), order = [...marks].sort((a, b) => a.from - b.from);
  const badge = (m, node) => {
    if (first.has(m.n)) return null;
    first.set(m.n, node);
    if (m.quiet) return null; // in the Agent no answer has these numbers
    const b = el('span', { className: 'web-n', textContent: String(m.n) });
    b.setAttribute('role', 'note');
    b.setAttribute('aria-label', S.passage(m.n));
    return b;
  };
  const near = (from, to) => order.filter((m) => m.from < to && m.to > from);
  // The part of the text from..to, with what the model got marked.
  const pieces = (from, to) => {
    const kids = [];
    let at = from;
    for (const m of near(from, to)) {
      const a = Math.max(at, m.from), b = Math.min(to, m.to);
      if (a >= b) continue;
      if (a > at) kids.push(text.slice(at, a));
      const node = el('mark');
      node.append(...[badge(m, node)].filter(Boolean), text.slice(a, b));
      kids.push(node);
      at = b;
    }
    if (at < to) kids.push(text.slice(at, to));
    return kids;
  };
  let list = null, table = null, code = null;
  for (let from = 0; from <= text.length;) {
    let to = text.indexOf('\n', from);
    if (to < 0) to = text.length;
    const line = text.slice(from, to), start = from;
    from = to + 1;
    if (/^```/.test(line)) { if (code) code = null; else out.push(code = el('pre', { className: 'code', tabIndex: 0 })); list = table = null; continue; }
    if (code) { code.append(...pieces(start, to), '\n'); continue; }
    if (!line.trim()) { list = table = null; continue; }
    const head = /^(#{1,6}) +/.exec(line), item = /^- /.test(line), row = /^\| .* \|$/.test(line);
    if (!item) list = null;
    if (!row) table = null;
    if (head) {
      const h = el('p', { className: 'web-h' }, ...pieces(start + head[0].length, to)), level = Math.min(6, head[1].length + 2);
      h.setAttribute('role', 'heading');
      h.setAttribute('aria-level', String(level));
      h.dataset.level = String(head[1].length);
      out.push(h);
    } else if (item) {
      if (!list) out.push(list = el('ul'));
      list.append(el('li', {}, ...pieces(start + 2, to)));
    } else if (row) {
      const is = near(start, to), node = el('tr', {}, ...line.slice(2, -2).split(' | ').map((c) => el(table ? 'td' : 'th', { textContent: c })));
      if (!table) { table = el('tbody'); out.push(el('div', { className: 'web-table' }, el('table', {}, table))); }
      if (is.length) { node.className = 'took'; const b = badge(is[0], node); if (b) node.firstChild.prepend(b); }
      table.append(node);
    } else out.push(el('p', {}, ...pieces(start, to)));
  }
  return { out, first };
}

/* ---------- the browser ---------- */

/**
 * book(): {pages}, the list it goes through. marksOf(page): the passages to mark. onClose, onSize: with these buttons.
 * read(url): what a click on a link does. Gives {node, show, busy, fail, head}.
 */
export function tinyBrowser({ book, marksOf = () => [], onClose, onSize, read }) {
  const step = (name, by, className) => { const b = button('', () => go(by), `msg-step ${className}`); b.setAttribute('aria-label', name); b.title = name; return b; };
  const back = step(S.back, -1, 'step-back'), on = step(S.forward, 1, '');
  const title = el('h2', { className: 'web-title', tabIndex: -1 }), place = el('p', { className: 'web-place' }), state = el('p', { className: 'help web-state' });
  state.setAttribute('role', 'status');
  const body = el('div', { className: 'web-page', tabIndex: 0 });
  const tools = el('div', { className: 'web-tools' });
  const cross = onClose && button('', onClose, 'icon-btn cross');
  cross?.setAttribute('aria-label', S.close);
  const node = el('div', { className: 'web-box' }, el('div', { className: 'web-head' }, el('div', { className: 'web-steps' }, back, on), el('div', { className: 'web-what' }, title, place), onSize && button(S.larger, onSize, 'btn-text web-size'), cross), state, body, tools);
  let now = ''; // the address on the screen
  const list = () => book().pages ?? [];
  const at = () => list().findIndex((p) => p.url === now);
  const go = (by) => { const p = list()[at() + by]; if (p) { show(p.url); (by < 0 ? (back.disabled ? on : back) : (on.disabled ? back : on)).focus(); } };
  const steps = () => { const i = at(); back.disabled = i < 0 ? !list().length : i === 0; on.disabled = i < 0 || i >= list().length - 1; };
  const top = (name, url) => { title.textContent = name; place.textContent = url; place.title = url; };

  /** n: the number to go to. lost: that passage, when it is not in the page any more. */
  function show(url, n = 0, lost = null) {
    const p = list().find((o) => o.url === url);
    now = url;
    node.dataset.state = '';
    if (!p) { top(url ? siteOf(url) : S.title, url); state.textContent = S.empty; body.replaceChildren(); tools.replaceChildren(); steps(); return; }
    const marks = marksOf(p).map((s) => placeOf(p.text, s)).filter(Boolean), { out, first } = drawText(p.text, marks);
    top(p.title, p.url);
    state.textContent = [p.at && S.readAt(new Date(p.at).toLocaleString(DATES, { dateStyle: 'medium', timeStyle: 'short' })), first.size && S.marked(first.size), p.cut && S.cut].filter(Boolean).join(' ');
    const missing = lost && !first.has(n) ? [el('p', { className: 'help', textContent: S.moved }), el('blockquote', { textContent: lost.text })] : [];
    const links = p.links.length ? el('details', { className: 'web-links' }, el('summary', { textContent: S.links(p.links.length) }), el('p', { className: 'help', textContent: S.linksLine }),
      el('ul', {}, ...p.links.map((l) => { const b = button('', () => read(l.url), 'web-link'); b.append(el('span', { textContent: l.text }), ' ', el('small', { textContent: siteOf(l.url) })); b.title = l.url; return el('li', {}, b); }))) : null;
    body.replaceChildren(...missing, ...(p.text ? out : [el('p', { textContent: S.gone }), el('div', { className: 'get-row' }, button(S.again, () => read(p.url), 'btn'))]), ...(links ? [links] : []));
    tools.replaceChildren(outsideLink(p.url), ...(p.text ? [button(S.askPage, () => app.askPage(p), 'btn')] : []));
    steps();
    body.scrollTop = 0;
    const to = first.get(n) ?? (n ? null : first.values().next().value);
    if (to) requestAnimationFrame(() => { body.scrollTop += to.getBoundingClientRect().top - body.getBoundingClientRect().top - 24; });
  }
  function busy(url) {
    now = url;
    node.dataset.state = 'busy';
    top(siteOf(url), url);
    state.textContent = S.reading(siteOf(url));
    body.replaceChildren();
    tools.replaceChildren();
    steps();
  }
  /** more: a line under the reason. way: the kabto command could help. */
  function fail(url, why, { more = '', way = false } = {}) {
    now = url;
    node.dataset.state = 'failed';
    top(siteOf(url) || url, url);
    state.textContent = '';
    const p = el('p', { textContent: why });
    body.replaceChildren(p, ...(more || way ? [el('p', { className: 'help', textContent: more || S.errors.way })] : []));
    body.scrollTop = 0;
    tools.replaceChildren(...(/^https?:/.test(url) ? [outsideLink(url)] : []), ...(way ? [button(R.button, async () => { if (await connectReader()) read(url); }, 'btn')] : []));
    steps();
    say(why);
  }
  return { node, show, busy, fail, head: title, place: () => now };
}
/** Could the kabto command read what failed for this reason? */
export const helps = (kind) => ['refused', 'token', 'reader'].includes(kind) || (kind === 'status' && !reader());

/** Reads a page for the person, who asked for it, and shows it in this browser. */
export async function visit(tiny, book, url, { signal, work = () => readPage(url, { signal }), done = () => {}, more } = {}) {
  tiny.busy(url);
  try {
    const p = await work();
    keepPage(book, p);
    done(p);
    if (tiny.place() === url) tiny.show(p.url);
    return p;
  } catch (e) {
    if (isAbort(e)) return null;
    if (!(e instanceof WebError)) console.error(e);
    const known = e instanceof WebError;
    if (tiny.place() === url) tiny.fail(url, known ? e.message : S.errors.unknown, { way: helps(e.kind), more: more?.(e) });
    return null;
  }
}

/* ---------- beside a chat ---------- */

let chat = null, box = null, tiny = null, closed = '', from = null, answerOf = null;

function make() {
  tiny = tinyBrowser({
    book: () => chat ?? { pages: [] }, onClose: () => { closed = chat?.id ?? ''; hide(); },
    onSize: (e) => { const large = box.dataset.size !== 'large'; box.dataset.size = large ? 'large' : ''; e.currentTarget.textContent = large ? S.smaller : S.larger; },
    marksOf: (p) => {
      const running = taken(chat, p.url);
      const m = answerOf ?? chat?.messages.findLast((o) => o.web && o.sources?.some((s) => s.url === p.url));
      return !answerOf && running.length ? running.map((s) => ({ ...s, quiet: chat.quiet })) : (m?.sources ?? []).map((s, i) => ({ ...s, n: i + 1 })).filter((s) => s.url === p.url);
    },
    read: (url) => { const mine = chat; answerOf = null; if (mine) visit(tiny, mine, url, { done: () => (mine.keep ? mine.keep() : app.keepChat(mine)) }); },
  });
  box = el('aside', { id: 'web-panel', hidden: true }, tiny.node);
  box.setAttribute('aria-label', S.panel);
  box.onkeydown = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); closed = chat?.id ?? ''; hide(); } };
  $('main').append(box);
}
function hide() {
  if (!box || box.hidden) return;
  const inside = box.contains(document.activeElement);
  box.hidden = true;
  if (inside) { if (from?.isConnected) from.focus(); else catchFocus(); }
}
const tight = matchMedia('(max-width: 1099.98px) and (max-height: 620px)'); // there it would cover the chat, so it waits for a click
const reveal = () => { if (!box) make(); box.hidden = false; };

export function follow(open) {
  if (open === chat) return;
  // The same chat, read again from the disk: the panel stays.
  const same = open && chat?.id === open.id, was = tiny?.place();
  chat = open;
  answerOf = null;
  if (!same) hide(); else if (box && !box.hidden) tiny.show(was);
}

export async function watch(c, web, going) {
  const mine = () => c === chat && closed !== c.id && !(tight.matches && (!box || box.hidden));
  if (web && mine()) { answerOf = null; reveal(); tiny.busy(web.url); }
  let got;
  try { got = await going; } catch { got = null; }
  if (!mine()) return;
  if (!got?.web) { if (web && tiny.place() === web.url) hide(); return; } // stopped, or not allowed
  answerOf = null;
  reveal();
  if (got.web.failed) tiny.fail(got.web.url, got.web.failed, { way: helps(got.web.kind) });
  else tiny.show(got.web.url);
}

export function open(c, m, i) {
  if (!c) return;
  if (c !== chat) follow(c);
  from = document.activeElement;
  closed = '';
  answerOf = m.web ? m : null;
  reveal();
  const s = m.sources[i];
  tiny.show(s.url, m.web ? i + 1 : 0, m.web ? s : null);
  tiny.head.focus({ preventScroll: true });
}

/* ---------- kabto web ---------- */

/** Resolves with true when it is connected. */
export async function connectReader() {
  const said = el('textarea', { rows: 3, autocomplete: 'off', spellcheck: false, placeholder: 'Address  http://localhost:8430/mcp\nToken    ...' });
  const status = el('p', { className: 'get-status' }), ctl = new AbortController();
  status.setAttribute('role', 'status');
  let good = false;
  const bad = (text) => { status.dataset.state = 'error'; status.textContent = text; said.focus(); };
  await openSheet({ title: R.title, line: R.line, focus: () => null, body: (sheet) => {
    sheet.addEventListener('close', () => ctl.abort());
    const go = button(R.connect, async () => {
      const at = readBridge(said.value);
      if (!at?.url || !at.token) { bad(R.wrong); return; }
      go.disabled = true;
      status.dataset.state = '';
      status.textContent = R.connecting;
      try {
        const { tools } = await askReader('', {}, ctl.signal, at);
        if (!Array.isArray(tools) || !tools.some((t) => t?.name === 'open_page')) { bad(R.other); return; }
        setReader(at.url, at.token);
        good = true;
        sheet.close();
        toast(R.done);
      } catch (e) { if (!isAbort(e)) bad(e instanceof WebError ? e.message : S.errors.unknown); } finally { go.disabled = false; }
    }, 'btn btn-main');
    return el('div', {}, el('p', { className: 'label', textContent: R.one }), el('ul', { className: 'pulls' }, codeLine('kabto web')),
      el('p', { className: 'help' }, `${W.extensions.list.noCommand} `, el('a', { href: DOCS, target: '_blank', rel: 'noopener', textContent: W.extensions.list.getCommand })),
      el('p', { className: 'label', textContent: R.two }), field(R.field, said, R.hint), el('p', { className: 'where', textContent: R.goes }),
      el('div', { className: 'get-row' }, go, button(W.confirm.cancel, () => sheet.close(), 'btn'), status));
  } });
  return good;
}
