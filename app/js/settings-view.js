// settings-view.js: the Settings view. What is chosen here stays in this browser. main.js gives the actions.
import { reminds, setReminds } from './copy.js';
import * as store from './store.js';
import { BROWSER_MODELS, downloaded } from './browser.js';
import { wordsFor } from './models.js';
import { build, lookNow, version } from './start.js';
import { tuningFields } from './tuning-view.js';
import { voicePart } from './voice-view.js';
import { LANG, LANGS, LANG_KEY, PUBLIC_DOWNLOAD, W, english } from './words.js';
import { $, answerLanguage, button, catchFocus, confirmIt, copy, download, el, field, inTauri, local, onPhone, toast, toggle } from './ui.js';
import * as memory from './memory.js';

const S = W.settings;
// The name the model reads, and the name its speakers read.
const LANGUAGES = [['English', 'English'], ['Arabic', 'العربية'], ['Bengali', 'বাংলা'], ['Chinese (Simplified)', '简体中文'], ['Chinese (Traditional)', '繁體中文'], ['Czech', 'Čeština'], ['Danish', 'Dansk'], ['Dutch', 'Nederlands'], ['Finnish', 'Suomi'], ['French', 'Français'], ['German', 'Deutsch'], ['Greek', 'Ελληνικά'], ['Hebrew', 'עברית'], ['Hindi', 'हिन्दी'], ['Hungarian', 'Magyar'], ['Indonesian', 'Bahasa Indonesia'], ['Italian', 'Italiano'], ['Japanese', '日本語'], ['Korean', '한국어'], ['Norwegian', 'Norsk'], ['Persian', 'فارسی'], ['Polish', 'Polski'], ['Portuguese', 'Português'], ['Romanian', 'Română'], ['Russian', 'Русский'], ['Spanish', 'Español'], ['Swedish', 'Svenska'], ['Thai', 'ไทย'], ['Turkish', 'Türkçe'], ['Ukrainian', 'Українська'], ['Urdu', 'اردو'], ['Vietnamese', 'Tiếng Việt']];
const size = (bytes) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : bytes >= 1e6 ? `${Math.round(bytes / 1e6)} MB` : bytes > 0 ? S.space.little : '0 MB');

const section = (title, ...kids) => {
  const h = el('h2', { textContent: title }), s = el('section', { className: 'part' }, h, ...kids);
  h.id = `set-${(english.get(title) ?? title).toLowerCase().replace(/[^a-z]+/g, '-')}`;
  s.setAttribute('aria-labelledby', h.id);
  return s;
};
const pick = (id, options, value, onchange) => {
  const s = el('select', { id }, ...options.map(([v, text]) => el('option', { value: v, textContent: text })));
  s.value = value;
  if (s.selectedIndex < 0) s.selectedIndex = 0;
  s.onchange = () => onchange(s.value);
  return s;
};
const table = (rows) => el('dl', { className: 'pairs-list' }, ...rows.map(([name, value]) => el('div', {}, el('dt', { textContent: name }), el('dd', {}, value))));

/* ---------- look, answers ---------- */

function lookPart() {
  const keep = (key) => (value) => { local.set(key, value); globalThis.kabto?.look(); };
  return section(S.look.title, el('div', { className: 'pick-pair' },
    field(S.look.theme, pick('set-theme', Object.entries(S.look.themes), local.get('kabto.theme') || '', keep('kabto.theme'))),
    field(S.look.size, pick('set-size', Object.entries(S.look.sizes), local.get('kabto.size') || '', keep('kabto.size')))));
}

/** Written once, sent with every question. */
function aboutPart() {
  const A = S.about, now = store.getAbout();
  const text = el('textarea', { id: 'set-about', rows: 4, maxLength: store.MAX_ABOUT, value: now.text, placeholder: A.placeholder });
  const use = toggle(A.use, now.on, (on) => { if (!store.saveAbout({ text: store.getAbout().text, on })) toast(A.notSaved, true); });
  use.id = 'set-about-on';
  use.disabled = !now.text;
  const keep = button(A.save, () => {
    const had = store.getAbout();
    const ok = store.saveAbout({ text: text.value, on: had.text ? use.checked : true });
    const have = store.getAbout();
    text.value = have.text;
    use.checked = have.on;
    use.disabled = !have.text;
    toast(ok ? (have.text ? A.saved : W.toast.saved) : A.notSaved, !ok);
  }, 'btn');
  return section(A.title, el('p', { className: 'part-line', textContent: A.line }), field(A.label, text, A.where),
    el('div', { className: 'about-row' }, keep, el('label', { htmlFor: use.id, textContent: A.use }), use));
}

/** The notes that Kabto keeps about the person: see memory.js. Each one can be changed or forgotten. */
function memoryPart() {
  const M = S.memory;
  const use = toggle(M.use, memory.isOn(), (on) => { if (!memory.setOn(on)) toast(S.about.notSaved, true); else toast(W.toast.saved); });
  use.id = 'set-memory-on';
  const box = el('div', { className: 'memory-list', id: 'set-memory-list' });
  const count = el('p', { className: 'help memory-count' });
  const input = el('input', { id: 'set-memory-new', type: 'text', maxLength: memory.MAX_NOTE, placeholder: M.placeholder, autocomplete: 'off' });
  const said = (r) => toast(!r.ok ? W.memory.refused[r.why] : r.kept ? W.toast.saved : W.memory.tabOnly, !r.ok || !r.kept);
  const add = button(M.add, () => { const r = memory.remember(store.withoutKey(input.value)); said(r); if (r.ok) { input.value = ''; draw(); } input.focus(); }, 'btn');
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add.click(); } });
  const file = button(M.file, () => download('kabto-memory.md', memory.asFile(), 'text/markdown'), 'btn');
  const all = button(M.all, async () => { if (!await confirmIt(M.sure)) return; memory.forgetAll(); toast(M.gone); draw(); catchFocus(input); }, 'btn');
  function row(n) {
    const words = el('p', { className: 'row-line', textContent: n.text });
    const change = button(M.edit, () => {
      const field2 = el('input', { type: 'text', maxLength: memory.MAX_NOTE, value: n.text });
      field2.setAttribute('aria-label', M.editLabel(n.text));
      const keep = button(M.save, () => { if (memory.change(n.id, store.withoutKey(field2.value))) { toast(W.toast.saved); draw(); catchFocus(box.querySelector(`[data-id="${n.id}"] button`)); } else toast(W.memory.refused[field2.value.trim() ? (field2.value.trim().length > memory.MAX_NOTE ? 'long' : 'secret') : 'empty'], true); }, 'btn');
      const back = button(M.cancel, () => { draw(); catchFocus(box.querySelector(`[data-id="${n.id}"] button`)); }, 'btn');
      field2.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); keep.click(); } else if (e.key === 'Escape') { e.preventDefault(); back.click(); } });
      line.replaceChildren(field2, keep, back);
      field2.focus();
    }, 'btn');
    change.setAttribute('aria-label', M.editLabel(n.text));
    const drop = button(M.forget, () => { memory.forget(n.id); draw(); catchFocus(box.querySelector('.memory-row button') ?? input); }, 'btn');
    drop.setAttribute('aria-label', M.forgetLabel(n.text));
    const line = el('div', { className: 'row memory-row' }, words, change, drop);
    line.dataset.id = n.id;
    return line;
  }
  function draw() {
    const list = memory.notes();
    count.textContent = list.length ? M.count(list.length) : '';
    box.replaceChildren(...(list.length ? list.map(row) : [el('p', { className: 'help', textContent: M.none })]));
    file.disabled = all.disabled = !list.length;
  }
  draw();
  const s = section(M.title, el('p', { className: 'part-line', textContent: M.line }),
    el('div', { className: 'about-row' }, el('label', { htmlFor: use.id, textContent: M.use }), use),
    el('div', { className: 'memory-add' }, field(M.label, input), add), count, box, el('div', { className: 'get-row' }, file, all));
  return s;
}

/** The language of the sentences on the screen. The page opens again, because every part reads its sentences once. */
const languagePart = () => section(S.speaks.title, field(S.speaks.label, pick('set-interface', LANGS, LANG, (v) => { local.set(LANG_KEY, v === 'en' ? '' : v); location.reload(); }), S.speaks.line));
const answersPart = () => section(S.answers.title,
  field(S.answers.language, pick('set-language', [['', S.answers.same], ...LANGUAGES], answerLanguage(), (v) => { local.set('kabto.language', v); toast(W.toast.saved); }), S.answers.hint), followRow());
const tuningPart = () => section(S.tuning.title, el('p', { className: 'part-line', textContent: S.tuning.line }), tuningFields());
/** Questions that could follow an answer. Off until someone wants them. */
function followRow() {
  const on = toggle(S.answers.next, local.get('kabto.next') === 'on', (yes) => { local.set('kabto.next', yes ? 'on' : ''); toast(W.toast.saved); });
  on.id = 'set-next';
  const help = el('p', { className: 'help', id: 'set-next-help', textContent: S.answers.nextHint });
  on.setAttribute('aria-describedby', help.id);
  return el('div', {}, el('div', { className: 'about-row' }, el('label', { htmlFor: on.id, textContent: S.answers.next }), on), help);
}

/* ---------- the app on this device ---------- */

const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
/** One button in both: the web app compares itself with the site, the desktop app asks GitHub for the newest release. */
function updateButton() {
  const U = W.window, said = el('p', { className: 'help', id: 'update-said' });
  said.setAttribute('role', 'status');
  const now = button(U.now, async () => { // only in a desktop window that can put a new version in place itself
    const { update } = await import('./updates.js'); let shown = -1;
    go.disabled = now.disabled = true; said.textContent = U.getting(0);
    try {
      const how = await update((share) => { if (share === 'install') said.textContent = U.installing; else if (share >= shown + 5) { shown = share; said.textContent = U.getting(share); } });
      if (how === 'same') { said.textContent = U.same; now.hidden = true; }
    } catch (e) { console.warn(e); said.textContent = U.failed; }
    go.disabled = now.disabled = false; catchFocus(go);
  }, 'btn btn-main');
  now.id = 'update-now'; now.hidden = true;
  const go = button(U.look, async () => {
    go.disabled = true; said.textContent = U.looking;
    try {
      if (inTauri) {
        const { canUpdate, latest, newer } = await import('./updates.js'), v = await latest(), is = newer(v, version()), can = canUpdate();
        now.hidden = !(is && can);
        said.textContent = !is ? U.same : can ? U.ready(v) : U.out(v);
      } else { const found = await lookNow(); said.textContent = found === 'new' ? '' : U[found]; } // new: the note with Reload is there
    } catch (e) { console.warn(e); said.textContent = U.none; }
    go.disabled = false; catchFocus(go);
  }, 'btn');
  go.id = 'look-update';
  return [go, said, now];
}

function speechPart() { const p = voicePart(); return p && section(W.voice.settings, p); }

function installPart() {
  const [look, said, now] = updateButton(), U = W.window, can = globalThis.kabtoUpdates === true;
  if (inTauri) return section(U.title, el('p', { className: 'where', textContent: (can ? U.lineNow : U.line)(version()) }),
    can && el('div', { className: 'about-row' }, el('span', { textContent: U.open }), toggle(U.open, local.get('kabto.lookAtStart') === '1', (on) => local.set('kabto.lookAtStart', on ? '1' : null))),
    el('div', { className: 'get-row' }, now, look, el('a', { className: 'btn', id: 'set-download', href: PUBLIC_DOWNLOAD, target: '_blank', rel: 'noopener noreferrer', textContent: W.window.page })), said,
    el('p', { className: 'help', textContent: W.window.remove }));
  const I = W.install;
  const box = el('div');
  const draw = () => {
    if (!box.isConnected && box.dataset.drawn) { removeEventListener('kabto-install', draw); return; }
    box.dataset.drawn = 'yes';
    const offer = globalThis.kabto?.install;
    const go = offer && button(I.yes, () => globalThis.kabto.ask(), 'btn');
    if (go) go.id = 'set-install';
    box.replaceChildren(el('p', { className: 'where', textContent: standalone() ? I.done : `${I.line}${offer ? '' : ` ${apple() ? I.apple : onPhone ? I.phone : I.computer}`}` }), ...(offer ? [el('div', { className: 'get-row' }, go)] : []));
  };
  addEventListener('kabto-install', draw);
  draw();
  return section(I.title, box, el('div', { className: 'get-row' }, look), said);
}

/* ---------- data ---------- */

function dataPart({ exportAll, importAll, clearAll, clearChats }) {
  const E = S.everything, P = S.space;
  const out = button(E.export, exportAll, 'btn');
  out.id = 'set-export';
  const file = el('input', { type: 'file', accept: '.json,.zip,application/json,application/zip', hidden: true });
  file.onchange = () => { const f = file.files[0]; file.value = ''; if (f) importAll(f); };
  const load = button(E.import, () => file.click(), 'btn');
  const chats = button(S.clear, async () => { await clearChats(); drawSpace(); }, 'btn');
  chats.id = 'set-clear-chats';
  const clear = button(E.clear, clearAll, 'btn btn-danger');
  clear.id = 'set-clear';
  const space = el('div', { className: 'space' });

  const shelf = el('p', { className: 'where', id: 'library-size' });
  async function drawSpace() {
    import('./library.js').then(async ({ listLibrary, inWords }) => { const { docs, bytes } = await listLibrary(); shelf.textContent = W.library.settings(docs, inWords(bytes)); }).catch(() => {}); // no storage: nothing to say
    const [room, kept, models] = await Promise.all([
      navigator.storage?.estimate?.().catch(() => null), navigator.storage?.persisted?.().catch(() => null),
      Promise.all(BROWSER_MODELS.map(async (m) => [m.name, await downloaded(m.id)])),
    ]);
    const here = models.filter(([, n]) => n > 0), sum = here.reduce((n, [, b]) => n + b, 0);
    const keep = kept === false ? button(P.ask, async () => {
      let yes = false;
      try { yes = await navigator.storage.persist(); } catch { /* the browser says no */ }
      toast(yes ? P.yes : P.no, !yes);
      drawSpace();
    }, 'btn') : null;
    if (keep) keep.id = 'set-keep';
    space.replaceChildren(table([
      ...here.map(([name, n]) => [P.model(name), size(n)]),
      ...(room ? [[P.rest, size(Math.max(0, (room.usage ?? 0) - sum))], [P.free, P.about(size(Math.max(0, (room.quota ?? 0) - (room.usage ?? 0))))]] : [[P.rest, P.unknown]]),
      ...(typeof kept === 'boolean' ? [[P.keep, kept ? P.kept : P.maybe]] : []),
    ]), ...(keep ? [el('div', { className: 'get-row' }, keep)] : []));
  }
  drawSpace();
  const remind = toggle(W.copy.setting, reminds(), (on) => { setReminds(on); toast(W.toast.saved); });
  remind.id = 'set-remind';
  const hint = el('p', { className: 'help', id: 'set-remind-help', textContent: W.copy.hint }), reminder = el('div', {}, el('div', { className: 'about-row' }, el('label', { htmlFor: remind.id, textContent: W.copy.setting }), remind), hint);
  remind.setAttribute('aria-describedby', hint.id);
  return section(S.data, space, shelf, reminder, el('div', { className: 'pairs' },
    el('div', {}, out, el('p', { className: 'help', textContent: E.exportHint }), el('p', { className: 'help', textContent: E.exportNot })),
    el('div', {}, load, file, el('p', { className: 'help', textContent: E.importHint }), el('p', { className: 'help', textContent: E.importOther })),
    el('div', {}, chats, el('p', { className: 'help', textContent: S.clearHint })),
    el('div', {}, clear, el('p', { className: 'help', textContent: E.clearHint }))));
}

/* ---------- privacy, on one screen ---------- */

function privacyPart() {
  const P = S.where, now = store.getSettings(), { model } = now;
  return section(P.title, el('p', { className: 'where', textContent: P.line }), table([
    [P.messages, model ? wordsFor(now).privacy : P.noModel],
    [P.chats, P.chatsText], [P.keys, P.keysText], [P.models, P.modelsText], [P.list, P.listText], [P.extensions, S.privacyExtensions],
    [P.chain, P.chainText], [P.web, P.webText], ...(inTauri ? [] : [[P.host, P.hostText(location.host)]]), [P.us, P.usText],
  ]));
}

function chainPart() {
  const rpc = el('input', { id: 'set-rpc', type: 'url', spellcheck: false, autocapitalize: 'off', autocomplete: 'off', value: store.getSettings().rpcUrl });
  rpc.onchange = () => {
    try { store.saveSettings({ rpcUrl: rpc.value }); toast(W.toast.saved); } catch (e) { toast(e.code ? e.message : W.errors.unknown, true); }
    rpc.value = store.getSettings().rpcUrl;
  };
  return section(S.chain, field(S.rpc, rpc, S.rpcHint));
}

/** What this device can do, and the last errors: for the person, and for a bug report they send themselves. */
function healthPart() {
  const H = S.health;
  const list = el('dl', { className: 'facts' }), row = el('div', { className: 'get-row' });
  const look = button(H.look, async () => {
    look.disabled = true;
    try {
      const { facts, report, errors } = await import('./health.js');
      const all = await facts();
      list.replaceChildren(...[...all, { what: H.errors, ok: errors.length ? false : true, value: errors.length ? H.count(errors.length) : H.none }].map((f) => {
        const line = el('div', {}, el('dt', { textContent: f.what }), el('dd', { textContent: f.value }));
        if (f.ok !== null) line.dataset.ok = f.ok ? 'yes' : 'no';
        return line;
      }));
      row.replaceChildren(look, button(H.copy, (e) => copy(report(all), e.target), 'btn'), el('a', { className: 'btn', href: H.issues, target: '_blank', rel: 'noopener noreferrer', textContent: H.tell }));
    } catch (e) { console.error(e); toast(W.app.partFailed, true); }
    look.disabled = false;
    catchFocus(look);
  }, 'btn');
  look.id = 'look-health';
  row.append(look);
  return section(H.title, el('p', { className: 'where', textContent: H.line }), list, row);
}

function kabtoPart() {
  const A = S.kabto;
  return section(A.title, table([[A.version, el('span', { id: 'set-version', textContent: [...new Set([version(), build()])].filter(Boolean).join(', ') || A.unknown })], [A.license, A.licenseText]]),
    el('h3', { className: 'about-new', textContent: A.newTitle }), el('ul', { className: 'news' }, ...A.news.map((t) => el('li', { textContent: t }))),
    inTauri ? null : el('p', { className: 'help' }, el('a', { href: '../privacy.html', target: '_blank', rel: 'noopener', textContent: A.privacy })));
}

export function drawSettings(actions) {
  $('view-settings').replaceChildren(el('div', { className: 'page' }, el('h1', { tabIndex: -1, textContent: S.title }), el('p', { className: 'page-line', textContent: S.line }),
    ...[languagePart(), aboutPart(), memoryPart(), answersPart(), tuningPart(), lookPart(), section(S.keyboard, el('div', { className: 'get-row' }, button(W.keys.open, actions.showKeys, 'btn'))), speechPart(), installPart(), dataPart(actions), privacyPart(), chainPart(), healthPart(), kabtoPart()].filter(Boolean)));
  // The page is long: its parts are named at the top.
  const page = $('view-settings').firstChild, nav = el('nav', { className: 'page-nav tabs' });
  nav.setAttribute('aria-label', S.title);
  nav.append(...[...page.querySelectorAll('.part > h2')].map((h) => { h.tabIndex = -1; return button(h.textContent, () => { h.scrollIntoView({ block: 'start' }); h.focus({ preventScroll: true }); }); }));
  page.querySelector('.page-line').after(nav);
}
