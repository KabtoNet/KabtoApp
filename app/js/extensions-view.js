// extensions-view.js: the Extensions view, and the card of one tool call inside a chat.
import { listExtensions, addExtension, acceptChange, removeExtension, setEnabled, connect, toolsSize, useTool, ExtensionError } from './extensions.js';
import { EXTENSION_LIST, readBridge } from './extension-list.js';
import { getSettings } from './store.js';
import { reader, setReader } from './web-tools.js';
import { W } from './words.js';
import { canUseTools, modelName } from './models.js';
import { $, app, button, catchFocus, confirmIt, copy, el, field, isAbort, mark, openSheet, toast, toggle } from './ui.js';

const DOCS = 'https://www.kabto.cloud/docs/extensions';
const E = W.extensions;
const T = W.tools;
const BUILT_IN = { 'xlayer-token': E.token, coin: E.coin, 'ai-index': E.index, calculator: E.calculator, dates: E.dates, units: E.units, text: E.text, qr: E.qr, tables: E.tables, web: E.web }; // name, line, goes
export const problem = (e) => {
  if (!(e instanceof ExtensionError)) { console.error(e); return E.errors.unknown; }
  return E.errors[e.kind] ? (typeof E.errors[e.kind] === 'string' ? E.errors[e.kind] : e.message) : e.message || E.errors.unknown;
};
const statusLine = () => { const p = el('p', { className: 'get-status' }); p.setAttribute('role', 'status'); return p; };
const hostOf = (url) => { try { return new URL(url).host; } catch { return url; } };

// Characters nobody sees are shown as codes, so that what is read is what is sent.
const INVISIBLE = /[^\P{C}\n\t]|[\p{Zl}\p{Zp}\u00a0\u034f\u115f\u1160\u2800\u3164\uffa0]/gu;
const reveal = (text) => text.replace(INVISIBLE, (c) => `\\u{${c.codePointAt(0).toString(16)}}`);

/* ---------- the view ---------- */

export function drawExtensions() {
  const page = $('view-extensions');
  const opened = new Set([...page.querySelectorAll('details[open]')].map((d) => d.dataset.id));
  const list = listExtensions();
  const group = (title, items, empty) => el('section', { className: 'part' }, el('h2', { textContent: title }),
    ...items.map((x) => extensionRow(x, opened.has(x.id))), !items.length && empty ? el('p', { className: 'part-line', textContent: empty }) : null);
  page.replaceChildren(el('div', { className: 'page' },
    el('h1', { tabIndex: -1, textContent: E.title }), el('p', { className: 'page-line', textContent: E.line }),
    modelNote(), sizeNote(),
    el('div', { className: 'get-row' }, button(E.add.title, () => addOne(), 'btn btn-main')),
    group(E.builtIn, list.filter((x) => x.builtIn)),
    group(E.added, list.filter((x) => !x.builtIn), E.noneAdded),
    el('p', { className: 'help', textContent: `${E.add.asks} ${E.result} ${E.add.programs}` }),
    el('section', { className: 'part' }, el('h2', { textContent: E.list.title }), el('p', { className: 'part-line', textContent: E.list.line }), ...EXTENSION_LIST.map((x) => listRow(x, list.some((o) => o.url === x.url), opened.has(`list-${x.id}`))))));
}

// Many tools take the room that a small model needs for the question itself.
function sizeNote() {
  const words = Math.round(toolsSize() / 6 / 100) * 100;
  return words < 2000 ? null : el('div', { className: 'notice' }, el('p', { textContent: E.heavy(words) }));
}

// One program of the list. Nothing is contacted from here.
function listRow(x, added, open) {
  const L = E.list, item = L.items[x.id];
  const node = el('details', { className: 'row', open });
  node.dataset.id = `list-${x.id}`;
  const fact = (k, v) => el('div', {}, el('dt', { textContent: k }), el('dd', {}, v));
  const page = el('a', { href: `https://www.npmjs.com/package/${x.pack}`, target: '_blank', rel: 'noopener noreferrer', textContent: L.page });
  node.append(el('summary', {}, el('span', { className: 'row-name', textContent: x.name }), el('span', { className: 'row-state', textContent: added ? L.added : '' }), el('span', { className: 'row-line', textContent: item.line })),
    el('div', { className: 'row-body' }, el('dl', { className: 'facts' }, fact(L.data, item.data), fact(L.by, x.by), fact(L.license, x.license), fact(L.needs, x.key ? `${L.node}, ${x.key}` : L.node), fact(L.tools, x.tried ? L.tried : L.started)),
      el('div', { className: 'get-row' }, added ? null : button(L.add, () => addOne(x), 'btn btn-main'), page)));
  return node;
}

// A line for a terminal, with a button that copies it.
export const codeLine = (text, label = '') => {
  const c = button(W.thread.copy, () => copy(text, c), 'btn');
  c.setAttribute('aria-label', `${W.thread.copy}: ${text}`);
  return el('li', { className: 'pull' }, el('code', { textContent: text }), label ? el('span', { textContent: label }) : null, c);
};

// Can the model in use call tools at all? Said before anyone adds a server for nothing.
function modelNote() {
  const { provider, model } = getSettings();
  const can = canUseTools();
  if (can === true) return null;
  const text = !model || provider === 'browser' ? E.needsTools : can === false ? E.noTools(modelName(model)) : E.unknownTools(modelName(model));
  return el('div', { className: 'notice' }, el('p', { textContent: text }), can === false || !model ? button(W.models.title, () => app.go('models'), 'btn') : null);
}

function extensionRow(x, open) {
  const known = x.builtIn && BUILT_IN[x.id];
  const node = el('details', { className: 'row', open });
  node.dataset.id = x.id;
  const state = el('span', { className: 'row-state', textContent: x.builtIn ? '' : E.state[x.enabled ? x.state : 'off'] || '' });
  const status = statusLine();
  if (x.enabled && x.error) { status.dataset.state = 'error'; status.textContent = problem(Object.assign(new ExtensionError(x.error.kind, x.error.message))); }
  const token = el('input', { type: 'password', autocomplete: 'off', spellcheck: false });
  const host = x.host;
  const link = async () => {
    status.dataset.state = '';
    status.textContent = E.state.connecting;
    state.textContent = E.state.connecting;
    try {
      const tools = await connect(x.id, { token: token.value.trim() || undefined });
      toast(tools.length ? E.add.connected(tools.length) : E.add.noTools);
      drawExtensions();
    } catch (e) {
      if (isAbort(e)) return;
      status.dataset.state = 'error';
      status.textContent = problem(e);
      state.textContent = ['auth', 'token'].includes(e.kind) ? E.state.token : E.state.error;
      if (['auth', 'token', 'badToken'].includes(e.kind)) token.focus();
    }
  };
  token.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); link(); } };
  if (!x.builtIn && x.enabled && x.state === 'idle') node.addEventListener('toggle', () => { if (node.open) link(); }, { once: true }); // after a reload the list of tools is not here yet
  const tools = x.tools?.length
    ? el('div', { className: 'tools' }, el('p', { className: 'label', textContent: E.tools(x.tools.length) }),
      ...x.tools.map((t) => el('div', { className: 'tool' }, x.builtIn || t.changed ? null : toggle(E.useTool(reveal(t.title || t.name)), t.used, (on) => useTool(x.id, t.name, on)), el('p', { className: 'tool-name', textContent: reveal(t.title || t.name) }), el('p', { className: 'tool-line', textContent: reveal(t.description || '') }), t.changes ? el('p', { className: 'tool-line', textContent: T.canChange }) : null,
        ...(t.changed ? [el('p', { className: 'get-status', textContent: E.errors.changed }), ...changeOf(t),
          button(E.on, () => { acceptChange(x.id, t.name); drawExtensions(); catchFocus(); }, 'btn')] : []))))
    : null;
  node.append(
    el('summary', {}, el('span', { className: 'row-name', textContent: x.name }), state, el('span', { className: 'row-line', textContent: known ? known.line : host })),
    el('div', { className: 'row-body' },
      el('p', { className: 'where', textContent: known ? known.goes : x.onThisComputer ? T.thisComputer(host) : T.to(host) }),
      x.id === 'web' ? readerRow() : null,
      tools, tools && !x.builtIn ? el('p', { className: 'help', textContent: T.claims }) : null,
      ...(x.builtIn ? [] : [
        x.skipped.length ? el('p', { className: 'help', textContent: `${E.errors.skipped(x.skipped.length)} ${x.skipped.map((k) => `${k.name}: ${k.reason}`).join(' ')}` }) : null,
        field(E.add.token, token, E.add.tokenHint),
        el('div', { className: 'get-row' }, button(x.state === 'ready' ? E.reconnect : E.add.connect, link, 'btn btn-main'), button(E.remove, () => drop(x), 'btn btn-danger'), status),
      ])));
  return el('div', { className: 'row-pair' }, node, toggle(E.toggle(x.name), x.enabled, async (on, box) => {
    try {
      await setEnabled(x.id, on);
      if (on && !x.builtIn && x.state !== 'ready') { node.open = true; link(); return; }
      drawExtensions();
      $('view-extensions').querySelector(`[data-id="${CSS.escape(x.id)}"]`)?.parentElement.querySelector('.switch')?.focus();
    } catch (e) { box.checked = !on; toast(problem(e), true); }
  }));
}

// The extension Web: is the kabto command connected, so that it reads more than the few sites that allow it?
function readerRow() {
  const R = W.web.reader, at = reader();
  const open = button(R.button, async () => { await (await import('./web-panel.js')).connectReader(); drawExtensions(); }, 'btn');
  return el('div', {}, el('p', { className: 'help', textContent: at ? R.on(hostOf(at.url)) : R.off }), el('div', { className: 'get-row' }, at ? button(R.stop, () => { setReader('', ''); drawExtensions(); catchFocus(); }, 'btn') : open));
}

const changeOf = ({ changed: { before, after } }) => [[E.before, before], [E.after, after]].map(([label, v], i) => el('pre', {
  className: 'text code', textContent: `${label || (i ? '+' : '-')} ${reveal(v.description)}\n${reveal(v.inputs)}`,
}));

async function drop(x) {
  if (!await confirmIt(W.confirm.removeExtension)) return;
  try { await removeExtension(x.id); toast(E.removed); } catch (e) { toast(problem(e), true); }
  drawExtensions();
  $('view-extensions').querySelector('h1').focus();
}

// `from`: a program of the list. Its address is known, only the token is missing.
function addOne(from) {
  const A = E.add, L = E.list;
  const ctl = new AbortController();
  const name = el('input', { type: 'text', maxLength: 60, autocomplete: 'off' });
  const url = el('input', { type: 'url', spellcheck: false, autocomplete: 'off', autocapitalize: 'off' });
  const token = el('input', { type: 'password', spellcheck: false, autocomplete: 'off' });
  const status = statusLine();
  if (from) { name.value = from.name; url.value = from.url; }
  const pasted = (e) => { // all that the bridge printed
    const got = readBridge(e.clipboardData?.getData('text') ?? '');
    if (!got || (e.currentTarget === url && !got.token)) return;
    e.preventDefault();
    if (got.url) url.value = got.url;
    if (got.token) token.value = got.token;
  };
  url.onpaste = token.onpaste = pasted;
  let added = null; // stays in the list when the connection fails: the address was right, the server was not
  return openSheet({
    title: from ? from.name : A.title, line: from ? L.items[from.id].line : A.line, focus: () => (from ? null : url),
    body: (box) => {
      box.addEventListener('close', () => { ctl.abort(); if (added) drawExtensions(); });
      const go = button(A.connect, async () => {
        if (from && !token.value.trim()) { status.dataset.state = 'error'; status.textContent = L.noToken; token.focus(); return; }
        go.disabled = true;
        status.dataset.state = '';
        status.textContent = A.connecting;
        try {
          const address = url.value.trim();
          if (added && added.url !== address) { await removeExtension(added.id); added = null; }
          added ??= { ...(await addExtension({ name: name.value.trim() || hostOf(address), url: address })), url: address };
          const tools = await connect(added.id, { token: token.value.trim() || undefined, signal: ctl.signal });
          toast(tools.length ? A.connected(tools.length) : A.noTools);
          box.close();
        } catch (e) {
          if (isAbort(e)) return;
          status.dataset.state = 'error';
          status.textContent = problem(e);
          if (['auth', 'token', 'badToken'].includes(e.kind)) token.focus();
        } finally { go.disabled = false; if (box.open && (document.activeElement === document.body || document.activeElement === box)) go.focus(); }
      }, 'btn btn-main');
      for (const f of [name, url, token]) f.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go.click(); } };
      if (from) {
        return el('div', {}, el('p', { className: 'label', textContent: L.one }),
          from.key ? el('p', { className: 'help', textContent: L.key(from.key) }) : null,
          el('ul', { className: 'pulls' }, ...(from.key ? [codeLine(`export ${from.key}="your-key"`, L.unix), codeLine(`$env:${from.key}="your-key"`, L.windows)] : []), codeLine(from.line)),
          from.folder ? el('p', { className: 'help', textContent: L.folder(from.folder) }) : null,
          el('p', { className: 'help' }, `${L.noCommand} `, el('a', { href: DOCS, target: '_blank', rel: 'noopener', textContent: L.getCommand })),
          el('p', { className: 'label', textContent: L.two }), field(L.token, token, L.tokenHint),
          el('p', { className: 'where', textContent: `${L.items[from.id].data} ${L.trust}` }), el('div', { className: 'get-row' }, go, button(W.confirm.cancel, () => box.close(), 'btn'), status));
      }
      return el('div', {}, field(A.url, url, A.urlHint), field(A.name, name), field(A.token, token, A.tokenHint),
        el('p', { className: 'where', textContent: `${A.warning} ${A.asks}` }), el('div', { className: 'get-row' }, go, button(W.confirm.cancel, () => box.close(), 'btn'), status),
        el('p', { className: 'help', textContent: A.programs }));
    },
  });
}

/* ---------- one tool call in a chat ---------- */

// What a card shows, kept with the message: plain strings only.
export const callFacts = (d) => ({
  extension: String(d.extension ?? ''), host: String(d.host ?? ''), tool: String(d.tool ?? ''), builtIn: !!d.builtIn,
  data: String(d.web?.url ?? d.json ?? ''), ...(d.web ? { by: String(d.web.by ?? ''), loaded: !!d.web.loaded } : {}), local: !!d.onThisComputer, hidden: !!d.hidden, changes: !!d.changes,
});

let asked = 0;
// The question before a call. Resolves with 'once', 'chat' or 'deny'. Leaving is not an answer: Stop ends it.
export function askCall(node, c, signal, { task = false } = {}) {
  return new Promise((resolve, reject) => {
    const shown = reveal(c.data);
    const answer = (a) => { signal.removeEventListener('abort', stop); resolve(a); };
    const stop = () => reject(new DOMException('Stopped.', 'AbortError'));
    signal.addEventListener('abort', stop, { once: true });
    const deny = button(T.deny, () => answer('deny'), 'btn');
    const once = button(T.allowOnce, () => answer('once'), 'btn btn-main');
    const always = button(task ? T.allowTask : T.allowChat, () => answer('chat'), 'btn');
    always.title = (task ? T.allowTaskHint : T.allowChatHint)(c.tool, c.host || c.extension);
    once.disabled = always.disabled = true;
    setTimeout(() => { once.disabled = always.disabled = false; }, 500); // an Enter meant for the message box must not approve
    const fact = (k, v) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v }));
    const n = ++asked, h = el('h3', { className: 'call-title', id: `call-${n}`, textContent: T.title }), what = el('p', { id: `call-${n}-what`, textContent: T.ask(reveal(c.tool), reveal(c.extension)) });
    if (c.by) askPage(node, c, h, what, [once, always, deny], task);
    else node.replaceChildren(el('div', { className: 'call' }, h, what,
      el('dl', { className: 'facts' }, fact(T.server, c.host || c.extension), fact(T.tool, reveal(c.tool))),
      el('p', { className: 'label', textContent: T.leaves }), el('pre', { className: 'text code', tabIndex: 0, textContent: /^\s*\{\s*\}\s*$/.test(shown) ? T.nothing : shown }),
      c.changes ? el('p', { className: 'get-status', textContent: T.canChange }) : null,
      c.hidden || shown !== c.data ? el('p', { className: 'get-status', textContent: T.hiddenShown }) : null,
      el('p', { className: 'help', textContent: `${c.local ? T.thisComputer(c.host) : T.to(c.host || c.extension)} ${T.after} ${T.warning}` }),
      el('div', { className: 'get-row' }, once, always, deny)));
    node.firstChild.setAttribute('role', 'group'); // the question is read with the button that gets the focus
    node.firstChild.setAttribute('aria-labelledby', h.id);
    node.firstChild.setAttribute('aria-describedby', what.id);
    node.firstChild.onkeydown = (e) => { if (e.key === 'Escape') { e.preventDefault(); answer('deny'); } };
    if (!(node.checkVisibility?.() ?? true)) return;
    // The whole question is on the screen. Where it does not fit, its beginning is, and the buttons stay in sight under it.
    const card = node.firstChild, room = node.parentElement?.clientHeight ?? 0;
    card.scrollIntoView({ block: card.offsetHeight + 24 < room ? 'nearest' : 'start' });
    deny.focus({ preventScroll: true });
  });
}

// The same question for a page of the web: the address is all there is to look at, so it comes whole, and readable.
function askPage(node, c, h, what, [once, always, deny], task) {
  const A = W.web.ask, site = reveal(c.host), whole = (text) => el('pre', { className: 'text code', tabIndex: 0, textContent: reveal(text) });
  let plain = '';
  try { plain = decodeURIComponent(c.data.replace(/\+/g, ' ')); } catch { /* not text: shown as it is */ }
  h.textContent = A.title;
  what.textContent = A[['wikipedia', 'weather'].includes(c.by) ? c.by : 'page'](site);
  always.textContent = task ? A.siteTask : A.site;
  always.title = (task ? A.siteTaskHint : A.siteHint)(site);
  node.replaceChildren(el('div', { className: 'call' }, h, what, el('p', { className: 'label', textContent: A.address }), whole(c.data),
    ...(plain && plain !== c.data ? [el('p', { className: 'label', textContent: A.plain }), whole(plain)] : []),
    c.loaded ? el('p', { className: 'get-status', textContent: A.loaded }) : null,
    el('p', { className: 'help', textContent: [A.goes(site), c.by === 'weather' && A.weatherNext, c.by === 'reader' && A.reader, A.after].filter(Boolean).join(' ') }),
    el('div', { className: 'get-row' }, once, c.loaded ? null : always, deny)));
}


// After, or while it runs: one quiet line that opens on what was sent and what came back.
export function callCard(m, busy) {
  const c = m.call || {};
  const tool = c.by ? reveal(c.host) : c.builtIn ? c.extension : reveal(c.tool || m.name);
  const title = busy ? T.running(tool) : m.state === 'denied' ? T.denied(tool) : m.stopped ? T.stopped : m.isError ? T.failed(tool) : c.builtIn ? T.doneBuiltIn(tool) : T.done(tool, c.host || c.extension);
  const line = el('span', { className: 'call-line', textContent: title });
  const small = mark();
  if (busy) small.classList.add('is-working');
  if (busy) {
    const far = m.progress && T.progress(m.progress.part, m.progress.text);
    if (far) line.textContent = `${title}: ${far}`;
    return el('div', { className: 'call-row' }, small, line);
  }
  const part = (label, text, code = false) => (text ? [el('p', { className: 'label', textContent: label }), el('pre', { className: `text${code ? ' code' : ''}`, tabIndex: 0, textContent: reveal(text) })] : []);
  const card = el('details', { className: 'call-row' }, el('summary', {}, small, line),
    el('div', { className: 'row-body' }, ...part(m.state === 'denied' ? T.leaves : T.sent, c.data, true),
      m.page ? el('div', { className: 'get-row' }, button(W.web.show, () => app.openPage({ sources: [{ url: m.page }] }, 0), 'btn')) : null,
      ...(m.state === 'denied' ? [] : part(T.received, m.content)), m.state === 'denied' ? null : el('p', { className: 'help', textContent: T.outside })));
  return m.images?.length ? el('div', {}, card, el('div', { className: 'call-pictures' }, ...m.images.map((p) => el('img', { src: p.url, alt: T.picture })))) : card;
}
