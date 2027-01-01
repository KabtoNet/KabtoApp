// models.js: which model answers, whether it can be reached, and the Models view.
import * as store from './store.js';
import { LlmError, listModels, supportsImages, supportsTools, tellLocal } from './llm.js';
import { BROWSER_MODELS, support, line, load, cached, downloaded, remove, unload } from './browser.js';
import { TABLE, hostOf, isBridge, isFixed, isLocal, known, more, nameOf, provider as entry } from './providers.js';
import { CLOSED, MAKERS, familyOf } from './open-models.js';
import { isTuned } from './tuning.js';
import { mark } from './marks.js';
import { W } from './words.js';
import { $, app, button, catchFocus, copy, el, field, inTauri, isAbort, local, onPhone, openMenu, openSheet, say, toast } from './ui.js';

const openRouter = () => import('./openrouter.js'); // only for those who use it

const B = W.connect.browser;
const F = W.first;
const AUTO = 'kabto.automatic'; // the app on this computer that was taken by itself, once. After that the person decides
const UNFINISHED = 'kabto.getting'; // {id, chat}: a download that has not ended, and the chat whose question waits for it
const isHere = (id) => !!entry(id)?.here;
const top = (here) => TABLE.filter((p) => p.top && p.id !== 'browser' && !!p.here === here).map((p) => p.id);
const GROUPS = { computer: top(true), online: top(false) };
const MORE = { computer: more(true).map((p) => p.id), online: more(false).map((p) => p.id) };
const ALL = [GROUPS, MORE].flatMap((g) => Object.values(g).flat());

/** {name, line, steps, privacy} of a provider: its own words, or those that fit every service in the table. */
export function wordsFor({ provider, baseUrl = '' }) {
  const p = entry(provider), own = W.connect[provider];
  if (provider === 'custom') return { ...own, name: baseUrl ? nameOf({ provider, baseUrl }) : own.name, privacy: isLocal(baseUrl) ? own.privacyHere(hostOf(baseUrl)) : baseUrl ? W.connect.service.privacy(nameOf({ provider, baseUrl }), hostOf(baseUrl)) : own.privacy };
  return own ?? { ...W.connect.service, name: p.name, privacy: W.connect.service.privacy(p.name, hostOf(p.base)) };
}

/* ---------- the model in use ---------- */

const find = (id) => BROWSER_MODELS.find((m) => m.id === id);
export const modelName = (id) => find(id)?.name || id;
export const needsDownload = () => store.getSettings().provider === 'browser' && !store.getSettings().model;
export const keyMissing = () => {
  const s = store.getSettings();
  return s.provider !== 'browser' && noKey(s);
};
// It needs a key, or it had one, and this tab does not have it.
const noKey = (c) => !store.getKey(c) && (!!entry(c.provider)?.needs || store.connections().some((o) => o.keyed && o.provider === c.provider && o.baseUrl === c.baseUrl));
const isUsed = (c) => { const s = store.getSettings(); return !!s.model && s.provider === c.provider && s.baseUrl === c.baseUrl; };
// How much of a chat fits the model. Undefined: the default of llm.js.
export const budget = () => {
  const { provider, model } = store.getSettings();
  return provider === 'browser' ? find(model)?.budgetChars : undefined;
};
/** What the model in this browser can read, in tokens. */
export const mostPrompt = () => { const { provider, model } = store.getSettings(); return provider === 'browser' ? find(model)?.maxPrompt : undefined; };
const tellAll = () => tellLocal(BROWSER_MODELS.map(({ id, tools, sees }) => ({ id, tools: !!tools, sees: !!sees })));
tellAll();
export const canSee = () => supportsImages(store.getSettings()); // true, false, or null: nobody knows yet
export const canUseTools = () => supportsTools(store.getSettings());

let connection = 'none';
let probes = 0;
export function setConnection(state) {
  connection = state;
  probes++;
  drawConnection();
}

function drawConnection() {
  const { provider, model } = store.getSettings();
  const [dot, text] = getting && needsDownload() ? ['checking', getting.short] : {
    none: ['off', W.connection.none], checking: ['checking', W.connection.checking],
    ok: ['ok', provider === 'browser' ? W.connection.inBrowser(modelName(model)) : W.connection.ok(model)],
    untested: ['off', model], offline: ['error', W.connection.offline], key: ['error', W.settings.keyPlaceholder],
  }[connection];
  const node = $('connection');
  node.dataset.state = dot;
  const sign = dot === 'error' ? 'error' : getting && needsDownload() ? getting.id : model || 'auto';
  if (node.title === text && node.dataset.sign === sign) return;
  node.dataset.sign = sign;
  node.replaceChildren(mark(sign), el('span', { textContent: text }));
  node.title = text;
  node.setAttribute('aria-label', `${W.connection.choose}. ${text}`);
}

// One quiet check of the saved model.
export async function probe() {
  const { provider, baseUrl, model } = store.getSettings();
  if (!model) { setConnection('none'); return; }
  if (keyMissing()) { setConnection('key'); return; }
  setConnection('checking');
  const mine = probes;
  let state;
  try { state = (await listModels({ provider, baseUrl, key: store.getKey({ provider, baseUrl }) })).includes(model) ? 'ok' : 'untested'; }
  catch (e) { state = e.kind === 'auth' ? 'key' : 'offline'; }
  if (mine !== probes) return;
  if (provider === 'browser' && state === 'untested') { // the files are gone
    store.saveSettings({ model: '' });
    setConnection('none');
    toast(B.gone, true);
    app.modelChanged();
    return;
  }
  setConnection(state);
}

// Can a question be sent? If not, what is missing opens and the question stays where it is.
// then: goes on after the download, which is proposed right here. Without it, and for everything else, Models opens.
export function ready(then) {
  if (then && needsDownload()) { modelSheet(then); return false; }
  if (!store.getSettings().model) { openModels(); return false; }
  if (keyMissing()) { setConnection('key'); openModels(); return false; }
  return true;
}

/** Free at OpenRouter, by its name there. Such a model has limits for a minute and for a day. */
export const isFreeOnline = (model) => /:free$/.test(model ?? '') || model === 'openrouter/free';
/** Back to this device: the model that is here already, or the proposal to download one. */
export async function useDevice() {
  const have = await Promise.all(BROWSER_MODELS.map((m) => cached(m.id))), model = BROWSER_MODELS[have.indexOf(true)]?.id ?? '';
  store.saveSettings({ provider: 'browser', model });
  setConnection(model ? 'ok' : 'none');
  drawInUse();
}

// A model of the list of all models, with the account that is connected in this tab.
const OPENROUTER = { provider: 'openrouter', baseUrl: entry('openrouter').base };
export const isOnlineReady = () => !!store.getKey(OPENROUTER);
export function useOnline(model) {
  store.saveSettings({ ...OPENROUTER, model, keyed: true });
  setConnection('ok');
  drawInUse();
  app.modelChanged();
}

/* ---------- a model in this browser: choose, download, start ---------- */

const STILL_MS = 10_000; // this long without a byte, and the line under the bar says so
let getting = null; // {id, ctl, then, phase, loaded, total, text, short, marks} while a model is on its way
let cut = null;     // {id, then}: the line was gone, so it goes on with the next 'online'
let wanted = '';    // chosen in the message box or on the site, not downloaded yet
let started = '';   // the model that has answered since the page opened
const panels = {};  // the two places that can show it: under a question, and in Models
export const isStarted = (id) => started === id;
export const setStarted = (id) => { started = id; };

// What went wrong, in words the user can act on.
const downloadError = (e) => (e instanceof LlmError ? B[e.reason] || e.message : W.errors.unknown);
const inUse = (id) => { const s = store.getSettings(); return s.provider === 'browser' && s.model === id; };
const choice = () => { const s = store.getSettings(); return `${s.provider} ${s.baseUrl} ${s.model}`; };
const remember = (g) => local.set(UNFINISHED, JSON.stringify({ id: g.id, chat: g.then?.chat ?? '' }));

// Seconds left at the speed of the last 15 seconds. 0: too early to say.
function left(g) {
  const now = performance.now();
  if (!g.marks.length || now - g.marks.at(-1).at > 900) g.marks.push({ at: now, loaded: g.loaded });
  while (g.marks.length > 2 && now - g.marks[0].at > 15_000) g.marks.shift();
  const time = (now - g.marks[0].at) / 1000, got = g.loaded - g.marks[0].loaded;
  return time > 2.5 && got > 0 ? (g.total - g.loaded) / (got / time) : 0;
}

// On a phone the screen would go dark, and the download with it.
let awake = null;
async function stayAwake(on) {
  try {
    if (!on) { await awake?.release(); awake = null; } else if (onPhone && !document.hidden) awake = await navigator.wakeLock?.request('screen');
  } catch { /* not allowed: the download still goes on after a pause */ }
}
document.addEventListener('visibilitychange', () => { if (getting && !document.hidden) stayAwake(true); if (!document.hidden && away) { away = ''; drawOnItsWay(); } });
addEventListener('online', () => { if (cut && !getting) getModel(cut.id, cut.then); });

// The progress in the top bar and in the title of the tab, for someone who is elsewhere meanwhile. A download that ended
// while the tab was not in sight says so in the title, until the tab is seen again: the way back is to look at it.
let away = '';   // '', 'ready' or 'stopped'
let tabMark = ''; // what stands before the title of the tab now
/** What main.js puts before the title of the tab. */
export const titleMark = () => tabMark;
function drawOnItsWay() {
  const b = $('getting');
  b.hidden = !getting;
  b.dataset.said = needsDownload() ? 'yes' : ''; // then the message box shows it too
  if (getting && b.textContent !== getting.short) { b.textContent = getting.short; b.title = F.openWaiting; }
  const mark_ = getting?.phase === 'download' && getting.total ? `${percent(getting)}% ` : getting ? '' : away ? `${F.tab[away]} · ` : '';
  const title = document.title.startsWith(tabMark) ? document.title.slice(tabMark.length) : document.title;
  tabMark = mark_;
  if (document.title !== mark_ + title) document.title = mark_ + title;
}
const percent = (g) => Math.floor((g.loaded / g.total) * 100);

// then(): what to do when it is ready, for the click that asked for the answer too. It says if it did something.
async function getModel(id, then) {
  if (getting) return;
  cut = null;
  const before = choice();
  const mine = getting = { id, ctl: new AbortController(), then, phase: 'download', loaded: 0, total: 0, text: '', short: F.onItsWay(0), marks: [], told: 0, moved: performance.now(), still: false };
  away = '';
  let note = '', told = '', next = ''; // next: a lighter model, when this one is too much for the device
  remember(mine);
  stayAwake(true);
  const draw = () => {
    const now = `${mine.phase} ${mine.phase === 'download' && mine.total ? Math.floor((4 * mine.loaded) / mine.total) : 0}`; // said aloud at each quarter, not at each megabyte
    if (now !== told) { told = now; say(mine.text || (mine.phase === 'download' ? B.begun : mine.short)); }
    drawConnection(); drawOnItsWay(); for (const p of Object.values(panels)) p.progress();
  };
  draw();
  // Nothing arrives, and the numbers stand still: said, so that nobody thinks it is stuck for ever. The worker asks again by itself.
  const watch = setInterval(() => {
    if (getting !== mine) return;
    if (mine.seen) mine.seen(); // the last numbers, held back to be readable
    if (mine.phase !== 'download' || !mine.total || mine.still || performance.now() - mine.moved < STILL_MS) return;
    mine.still = true;
    mine.text = B.still(mine.loaded, mine.total);
    say(mine.text);
    draw();
  }, 1000);
  function progress({ phase, loaded = 0, total = 0 }) {
    const now = performance.now();
    if (phase === mine.phase && now - mine.told < 500 && loaded !== total) { mine.seen = () => progress({ phase, loaded, total }); return; } // a number that jumps cannot be read
    mine.seen = null;
    mine.told = now;
    if (loaded !== mine.loaded || phase !== mine.phase) Object.assign(mine, { moved: now, still: false });
    else if (mine.still) return; // the same numbers again: the line above stays
    Object.assign(mine, { phase, loaded, total });
    mine.text = phase === 'download' && total ? B.downloading(loaded, total, left(mine)) : '';
    mine.short = phase === 'download' ? F.onItsWay(total ? percent(mine) : 0) : phase === 'check' ? F.checking : F.starting;
    draw();
  }
  try {
    await load(id, { signal: mine.ctl.signal, onProgress: progress });
    started = id;
    getting = null;
    if (document.hidden) away = 'ready';
    local.set(UNFINISHED, '');
    if (choice() !== before) { // another choice was made meanwhile: it stays
      unload();
      started = '';
      toast(B.ready(find(id).name));
    } else {
      store.saveSettings({ provider: 'browser', model: id });
      setConnection('ok');
      if (!mine.then?.()) { toast(B.ready(find(id).name)); app.modelChanged(); } else if (mine.then.chat && document.body.dataset.view !== 'thread') toast(F.answering);
    }
    drawInUse();
  } catch (e) {
    getting = null;
    if (document.hidden && !isAbort(e)) away = 'stopped';
    if (['memory', 'crash', 'unsupported'].includes(e.reason)) next = await support().then((can) => (can.ok ? can.next(id) : ''), () => '') || '';
    if (isAbort(e)) note = B.stopped;
    else if (e.kind === 'offline' && navigator.onLine === false) { cut = { id, then: mine.then }; note = F.offline; } else note = next ? F.smaller(find(id).name, find(next).name) : downloadError(e);
    if (!isAbort(e) && !(e instanceof LlmError)) console.error(e);
    drawConnection();
    if (!isAbort(e) && !document.querySelector('.get-status')?.checkVisibility?.()) toast(note, true); // nobody is looking at the panel
  }
  clearInterval(watch);
  stayAwake(false);
  drawOnItsWay();
  if (next) wanted = next;
  for (const p of Object.values(panels)) p.refresh(note, next);
}
// A new question arrived while the download runs: that chat gets the answer.
export const whenReady = (then) => { if (getting) { getting.then = then; remember(getting); } if (cut) cut.then = then; };
/** The chat whose question waits for the download that runs. */
export const waitingChat = () => getting?.then?.chat || '';

/** A download that did not end before the page was closed: {id, name, chat, left}, or null. left is 0 when only the start is missing. */
export async function unfinished() {
  if (getting || !needsDownload()) return null;
  let kept = {};
  try { kept = JSON.parse(local.get(UNFINISHED)) ?? {}; } catch { /* damaged */ }
  const m = find(kept.id);
  if (!m) return null;
  const has = await downloaded(m.id);
  if (!has) return null;
  const chat = typeof kept.chat === 'string' ? kept.chat : '';
  return { id: m.id, name: m.name, chat, left: await cached(m.id) ? 0 : Math.max(1e6, m.sizeMB * 1e6 - has) };
}
export const goOn = (id, then) => getModel(id, then);

/* ---------- the desktop app: a model that is on this computer already ---------- */

let seeking = null; // {then, done} while Kabto asks the apps on this computer
/** Resolves with true when Ollama, LM Studio or Jan has a model and answers from now on. null: there is no reason to look. */
export function lookHere(then) {
  if (!inTauri || !needsDownload() || getting || wanted || local.get(AUTO)) return null;
  if (seeking) { if (then) seeking.then = then; return seeking.done; }
  const mine = seeking = { then };
  mine.done = (async () => {
    try {
      if ((await Promise.all(BROWSER_MODELS.map((m) => downloaded(m.id)))).some(Boolean)) return false; // a download was begun here, or is complete
      const hit = await (await import('./nearby.js')).findHere();
      if (!hit || !needsDownload() || getting) return false;
      local.set(AUTO, hit.app);
      useLocal(hit.app, hit.model, mine.then, F.automatic(hit.name, hit.model));
      return true;
    } catch (e) { console.error(e); return false; } finally { seeking = null; }
  })();
  return mine.done;
}

// Another model answers from now on: one of an app that was found on this computer.
export function useLocal(provider, model, then, said = '') {
  getting?.ctl.abort();
  store.saveSettings({ provider, baseUrl: entry(provider).base, model });
  setConnection('ok');
  drawInUse();
  if (!then?.()) { toast(said || B.ready(model)); app.modelChanged(); } else if (said) toast(said);
}

/* ---------- the same proposal where there is no chat to put it in: Agent, Games, 3D, Launch ---------- */

function modelSheet(then) {
  let box = null;
  const go = () => { // the question of a chat that waits for the same download is answered too
    if (!box?.open) return false;
    box.close();
    app.modelChanged();
    setTimeout(then);
    return true;
  };
  const both = (first) => Object.assign(() => { const a = first?.(); return go() || a; }, { chat: first?.chat });
  if (getting) whenReady(both(getting.then));
  openSheet({ title: F.sheet, className: 'sheet get-sheet', body(b) { box = b; return modelPanel({ then: go, sheet: true, focus: true }); } }).then(() => { box = null; delete panels.sheet; });
}

// The same panel under a question (then: what to do when ready) and in Models. Under a question there is one clear proposal
// first, and the list is behind a line that opens.
export function modelPanel({ then, focus, sheet = false } = {}) {
  const answer = !!then;
  const place = sheet ? 'sheet' : answer ? 'thread' : 'models';
  let look = answer ? lookHere(then) : null;
  const status = el('p', { className: 'get-status' });
  status.setAttribute('role', 'status');
  const count = el('p', { className: 'get-count' }); // the numbers: not read aloud at every step
  const bar = el('progress', { hidden: true });
  bar.setAttribute('aria-label', B.name);
  const go = el('button', { type: 'button', className: 'btn btn-main', hidden: true, id: sheet ? 'sheet-model' : answer ? 'download-model' : 'get-model' });
  const stop = button(B.stop, () => getting?.ctl.abort(), 'btn');
  const drop = button(B.remove, dropModel, 'btn');
  const chat = button(B.chat, () => app.go('chat'), 'btn btn-main');
  chat.hidden = true;
  const list = el('div', { className: 'get-list' });
  list.setAttribute('role', 'radiogroup');
  list.setAttribute('aria-label', B.choose);
  const reason = el('p', { className: 'help' });
  const row = el('div', { className: 'get-row' }, go, chat, stop, drop, status);
  const lead = answer && el('p', { className: 'get-lead', textContent: sheet ? F.leadSheet : F.lead });
  const card = answer && el('div', { className: 'get-card', hidden: true });
  const ways = answer && otherWays(then, sheet);
  const others = answer && el('details', { className: 'get-more', hidden: true }, el('summary', { textContent: F.others }), list, ways.other);
  if (others) others.firstChild.onclick = () => setTimeout(() => { if (others.open) others.scrollIntoView({ block: 'start' }); }); // it opens below the message box, where nobody sees it
  const source = el('p', { className: 'help', textContent: `${B.source} ${B.honest}` });
  const node = answer
    ? el('div', { className: 'get' }, lead, card, reason, bar, count, row, others, source, ways.free)
    : el('div', { className: 'get' }, list, reason, source, bar, count, row);
  const rows = new Map();
  let can = null;
  let have = {};   // bytes on disk
  let whole = {};  // complete and checked
  const picked = () => [...rows].find(([, r]) => r.checked)?.[0] || '';

  // Size, time and what to expect, for the one that is chosen.
  function drawCard(m) {
    const net = line(), rest = Math.max(0, m.sizeMB * 1e6 - (whole[m.id] ? m.sizeMB * 1e6 : have[m.id]));
    const fact = (name, value) => el('div', {}, el('dt', { textContent: name }), el('dd', { textContent: value }));
    card.replaceChildren(el('p', { className: 'get-pick' }, el('b', {}, mark(m.id), m.name), m.id === can.recommended ? el('span', { textContent: B.proposed }) : null),
      el('dl', {}, ...(whole[m.id] ? [] : [fact(F.size, can.freeMB !== null && can.freeMB >= rest / 1e6 ? F.sizeRoom(m.sizeMB, can.freeMB) : F.sizeOnce(m.sizeMB)), fact(F.time, net.mbit ? F.timeAt(rest * 8 / (net.mbit * 1e6), net.mbit, net.most) : F.timeUnknown)]),
        fact(F.expect, m.good), fact(F.where, F.whereHere)));
  }

  const panel = {
    progress() {
      const on = !!getting;
      status.setAttribute('aria-live', on ? 'off' : 'polite');
      for (const [id, r] of rows) r.disabled = on || !can?.models?.includes(id);
      go.hidden = on || !can?.ok;
      stop.hidden = !on;
      bar.hidden = !on;
      if (answer) { others.hidden = on || !can; card.hidden = on || !can?.ok; reason.hidden = on; }
      if (count.textContent !== (getting?.text ?? '')) count.textContent = getting?.text ?? '';
      if (!on) return;
      drop.hidden = chat.hidden = true;
      if (getting.phase === 'start' || !getting.total) bar.removeAttribute('value');
      else { bar.max = getting.total; bar.value = getting.loaded; }
      const text = getting.phase === 'download' ? B.begun : getting.phase === 'check' ? B.checking : B.starting;
      if (status.textContent !== text) status.textContent = text;
      const label = getting.phase === 'download' ? B.stop : B.stopStart;
      if (stop.textContent !== label) stop.textContent = label;
      status.dataset.state = '';
    },
    label(note = '') {
      const id = picked();
      const m = find(id);
      if (!m) { panel.progress(); return; }
      const current = inUse(id) && whole[id];
      const need = whole[id] ? 0 : m.sizeMB - have[id] / 1e6;
      const full = can.freeMB !== null && need > can.freeMB;
      go.textContent = whole[id] ? (answer && !sheet ? W.first.answerNow : W.models.use)
        : have[id] ? B.resume(Math.max(0, m.sizeMB * 1e6 - have[id])) : (answer && !sheet ? B.downloadAndAnswer : B.download)(m.sizeMB);
      go.disabled = full;
      status.textContent = note || (full ? F.noRoom(can.freeMB, Math.ceil(need)) : current ? B.ready(m.name) : '');
      status.dataset.state = full || (note && isBad(note)) ? 'error' : '';
      reason.textContent = [can.reason, line().metered && !whole[id] ? F.metered(Math.ceil(need)) : ''].filter(Boolean).join(' ');
      if (answer) { drawCard(m); (line().metered ? bar : others).before(reason); } // what a download costs stands before the button, the rest after it
      panel.progress();
      go.hidden ||= !answer && current;
      drop.hidden = answer || !have[id] || !!getting;
      chat.hidden = answer || !current || !!getting;
    },
    async refresh(note = '', instead = '') {
      if (look) { const mine = look; look = null; status.textContent = F.seeking; if (await mine) return; }
      const [able, bytes, done] = await Promise.all([support(), Promise.all(BROWSER_MODELS.map((m) => downloaded(m.id))), Promise.all(BROWSER_MODELS.map((m) => cached(m.id)))]);
      if (panels[place] !== panel) return;
      const before = picked();
      can = able;
      have = Object.fromEntries(BROWSER_MODELS.map((m, i) => [m.id, bytes[i]]));
      whole = Object.fromEntries(BROWSER_MODELS.map((m, i) => [m.id, done[i]]));
      if (!can.ok) {
        list.replaceChildren();
        rows.clear();
        panel.progress();
        drop.hidden = true;
        list.hidden = source.hidden = true;
        if (answer) { lead.textContent = F.leadNone; others.firstChild.textContent = F.ways; others.open = true; }
        status.textContent = inTauri ? B.desktop : can.reason || B.unsupported;
        status.dataset.state = 'error';
        return;
      }
      const s = store.getSettings();
      const first = (test) => BROWSER_MODELS.find((m) => test(m.id))?.id;
      const id = getting?.id || instead || before || (can.models.includes(wanted) && wanted) || (s.provider === 'browser' && s.model) || first((x) => whole[x]) || first((x) => have[x] && can.models.includes(x)) || can.recommended;
      if (!rows.size) { // the suggested one first, what does not run here last
        const turn = (m) => (m.id === can.recommended ? 0 : can.models.includes(m.id) ? 1 : 2);
        for (const m of [...BROWSER_MODELS].sort((a, b) => turn(a) - turn(b))) {
          const r = el('input', { type: 'radio', name: `model-${place}`, value: m.id });
          r.onchange = () => panel.label();
          rows.set(m.id, r);
          list.append(el('label', { className: 'get-model' }, r,
            el('span', { className: 'get-name' }, mark(m.id), m.name), el('span', { className: 'get-size' }), el('span', { className: 'get-good' })));
        }
      }
      for (const m of BROWSER_MODELS) {
        const row = rows.get(m.id).parentElement;
        const size = row.querySelector('.get-size');
        size.textContent = whole[m.id] ? W.models.downloaded : B.size(m.sizeMB);
        size.classList.toggle('is-kept', !!whole[m.id]);
        row.querySelector('.get-good').textContent = `${whole[m.id] ? `${W.models.downloads.offline}. ` : m.id === can.recommended ? `${B.proposed}. ` : ''}${can.models.includes(m.id) ? m.good : m.needs}`;
        row.hidden = answer && !can.models.includes(m.id); // under a question, only what works here
      }
      if (rows.has(id)) rows.get(id).checked = true;
      panel.label(note);
      if (place === 'models') await drawDownloads();
    },
  };
  async function dropModel() {
    const id = picked();
    if (await removeModel(id)) {
      if (!find(id)) { rows.get(id).parentElement.remove(); rows.delete(id); } // it was added, and has left the list
      toast(B.removed);
    }
    await panel.refresh();
    go.focus();
  }
  go.onclick = () => {
    const id = picked();
    if (!id) return;
    if (!answer && whole[id]) { // already here: it starts with the next question
      if (started && started !== id) { unload(); started = ''; }
      store.saveSettings({ provider: 'browser', model: id });
      setConnection('ok');
      drawInUse();
      app.modelChanged();
      panel.label();
      return;
    }
    getModel(id, then);
    stop.focus();
  };
  panel.take = (id) => { if (!rows.has(id) || !node.checkVisibility?.()) return false; rows.get(id).checked = true; panel.label(); go.focus(); return true; };
  panels[place] = panel;
  panel.progress();
  if (!getting) status.textContent = W.app.loading;
  node.drawn = panel.refresh().then(() => { if (focus) go.focus({ preventScroll: true }); if (place === 'thread') go.scrollIntoView({ block: 'nearest' }); }); // on a small screen the one button is in sight
  return node;
}
const isBad = (note) => note !== B.stopped;

/** Deletes the files of a model on this device, and forgets it where it was chosen. False, with a message, when it could not. */
export async function removeModel(id) {
  try { await remove(id); } catch (e) { toast(downloadError(e), true); return false; }
  local.set(UNFINISHED, '');
  if (started === id) started = '';
  if (inUse(id)) { store.saveSettings({ model: '' }); setConnection('none'); drawInUse(); app.modelChanged(); }
  return true;
}
/** The list of this browser in Models, drawn again with Downloads under it: after Downloads removed a model. */
export function redrawPanel() {
  if (!forms.size) return Promise.resolve();
  const node = modelPanel();
  $('models-panel').replaceChildren(node);
  return node.drawn;
}
// Downloads, under the list: what is kept on this device. Loaded when Models opens.
function drawDownloads() {
  const box = $('models-downloads');
  return box ? import('./downloads-view.js').then((x) => x.draw(box)).catch((e) => console.error(e)) : null;
}

// Under a question: an app that already runs on this computer, a service, and the parts that need no model.
// The first two stand behind one line, so that the proposal above has one button.
function otherWays(then, sheet) {
  const box = el('div', { className: 'get-near' });
  const look = button(F.look, async () => {
    look.disabled = true;
    try { await (await import('./nearby.js')).nearby(box, { use: (p, model) => useLocal(p, model, then), open(p, all) { openModels(p); if (all) forms.get(p).test(); } }); } catch (e) { console.error(e); toast(W.app.partFailed, true); }
    look.disabled = false;
    catchFocus(look);
  }, 'btn');
  look.id = 'look-near';
  const online = button(F.online, () => openModels('openrouter'), 'btn');
  online.title = F.onlineLine;
  const free = el('p', { className: 'get-free' }, el('span', { textContent: F.meanwhile }), ...['game', 'scene', 'teach'].map((p) => button(W.sidebar[p], () => app.go(p), 'btn-text')),
    inTauri ? null : el('a', { className: 'btn-text', href: '../#index', target: '_blank', rel: 'noopener', textContent: F.index }));
  return { free: sheet ? null : el('div', { className: 'get-ways' }, free),
    other: el('div', { className: 'get-other' }, el('div', { className: 'get-row' }, onPhone ? null : look, online), onPhone ? null : el('p', { className: 'help', textContent: F.lookLine }), box) };
}

/* ---------- servers on this computer, and services online ---------- */

const trim = (url) => url.trim().replace(/\/+$/, '');

/** What an error in a chat needs to know about where it came from. The address of a bridge holds its token, so it is left out. */
export const placeOf = (c) => ({ name: nameOf(c), bridge: isBridge(c.baseUrl), address: isLocal(c.baseUrl) && !isBridge(c.baseUrl) ? c.baseUrl : '', own: isHere(c.provider) });

/** An LlmError, or what is left of it in a saved chat, in words a person can act on. */
export function explain({ kind, where, until, at }) {
  const E = W.errors;
  if (at?.bridge && ['offline', 'auth'].includes(kind)) return E.oldBridge;
  if (kind === 'limit' && until) return until > Date.now() ? E.wait(W.time.long(until - Date.now())) : E.waited;
  if (kind !== 'offline' || !where || !at) return E[kind] || E.unknown;
  if (where === 'device') return E.noNetwork;
  if (where === 'service') return E.noService(at.name);
  // Jan, Ollama and LM Studio have a setting for this page: their steps say which.
  return at.own || !at.address ? E.noProgram(at.name) : `${E.noProgram(at.name)} ${E.tryBridge(at.address)}`;
}

// The lists of OpenRouter are public, so they say nothing about the key. This address does.
async function checkKey(key, signal) {
  let answered;
  try {
    answered = await fetch('https://openrouter.ai/api/v1/key', { headers: { Authorization: `Bearer ${key}` }, signal, cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' });
  } catch { signal.throwIfAborted(); return; } // not known: the first question will tell
  if (answered.status === 401 || answered.status === 403) throw new LlmError('auth', W.errors.auth);
}

async function modelsOf(d, signal) {
  if (entry(d.provider).needs && !d.key) throw new LlmError('auth', W.settings.keyPlaceholder);
  if (d.provider !== 'openrouter') return (await listModels({ ...d, signal })).map((id) => ({ id }));
  if (/[^\x21-\x7e]/.test(d.key)) throw new LlmError('auth', W.errors.auth);
  await checkKey(d.key, signal);
  const names = W.connect.openrouter;
  return (await (await openRouter()).listModels({ signal })).map((m) => ({ id: m.id, label: m.name, group: m.free ? names.free : names.paid }));
}

function keepSetup(d) {
  store.saveSettings({ provider: d.provider, baseUrl: d.baseUrl, model: d.model, keyed: !!d.key }); // first: the key is bound to this address
  store.setKey(d.key);
}

// Another connection that is already set up: nothing to type, unless this tab does not have its key.
function useConnection(c) {
  store.saveSettings({ provider: c.provider, baseUrl: c.baseUrl, model: c.model });
  drawInUse();
  app.modelChanged();
  if (!keyMissing()) { probe(); return true; }
  setConnection('key');
  openModels(c.provider, c);
  return false;
}

// The sign of a place where models run. Where the file has none, a plain one says if it is a computer or a service.
const signOf = (p) => ({ ollama: 'ollama', openrouter: 'openrouter', huggingface: 'smollm' }[p] ?? (isHere(p) ? 'computer' : 'online'));
const forms = new Map(); // provider -> {node, open(), draw(), test()}

function providerRow(p) {
  const own = wordsFor({ provider: p });
  const url = el('input', { type: 'url', id: `${p}-url`, spellcheck: false, autocapitalize: 'off', autocomplete: 'off', inputMode: 'url' });
  const key = el('input', { type: 'password', id: `${p}-key`, spellcheck: false, autocomplete: 'off' });
  const typed = el('input', { type: 'text', id: `${p}-model`, spellcheck: false, autocapitalize: 'off', autocomplete: 'off' });
  const list = el('select', { id: `${p}-list`, hidden: true });
  list.setAttribute('aria-label', W.settings.chooseModel);
  const maker = el('select', { id: `${p}-maker` });
  const makerField = field(W.models.maker, maker, W.models.makerNote);
  makerField.hidden = true;
  const status = el('p', { className: 'get-status', id: `${p}-status` });
  status.setAttribute('role', 'status');
  const go = button('', () => test(), 'btn btn-main');
  go.id = `${p}-use`;
  const anyway = button(W.models.use, useAnyway, 'btn');
  anyway.hidden = true;
  const state = el('span', { className: 'row-state' });
  const where = el('p', { className: 'where' });
  const facts = el('div', { id: `${p}-facts`, hidden: true });
  let testing = null;
  let keyTyped = false;
  let listed = false;
  let shown = ''; // the model of the connection that the form was filled with
  let all = [];

  const setStatus = (s, text = '') => { status.dataset.state = s; status.textContent = text; };
  const isCurrent = () => { const s = store.getSettings(); return s.provider === p && !!s.model && (p !== 'custom' || s.baseUrl === trim(url.value)); };
  const draft = () => ({ provider: p, baseUrl: isFixed(p) ? entry(p).base : trim(url.value), model: typed.value.trim(), key: key.value.trim() });
  // The stored key is only offered for the place it belongs to. A key typed here stays until the address changes.
  function syncKey() {
    if (!keyTyped) key.value = store.getKey(draft());
  }
  function drawWhere() {
    const { baseUrl } = draft();
    where.textContent = isHere(p) && baseUrl && !isLocal(baseUrl) ? W.connect.custom.privacy : p === 'custom' ? wordsFor({ provider: p, baseUrl: /^https?:/.test(baseUrl) ? baseUrl : '' }).privacy : own.privacy;
    if (p !== 'custom') return;
    const it = known(baseUrl);
    facts.hidden = !it;
    facts.replaceChildren(...(it ? [el('p', { className: 'help', textContent: W.connect.service.isKnown(it.name) }), links(it)] : []));
  }
  // Pages of the service itself. They open in a new tab and learn nothing from this one.
  function links(it) {
    const S = W.connect.service;
    return el('p', { className: 'help links' }, ...[[S.keys, it.key], [S.policy, it.privacy], [S.docs, it.docs]].filter(([, href]) => href).map(([textContent, href]) => el('a', { href, target: '_blank', rel: 'noopener noreferrer', textContent })));
  }

  // With a list there is something to choose from; without one the name is typed.
  function fill(models, id = '') {
    all = models;
    const count = new Map();
    for (const m of models) { const k = familyOf(m.id) || 'other'; count.set(k, (count.get(k) || 0) + 1); }
    const known = [...MAKERS, ...CLOSED].filter((m) => count.has(m.id));
    makerField.hidden = models.length < 25 || known.length < 2;
    maker.replaceChildren(el('option', { value: '', textContent: W.models.allMakers(models.length) }),
      ...known.map((m) => el('option', { value: m.id, textContent: W.models.makerCount(m.name, count.get(m.id)) })),
      ...(count.has('other') ? [el('option', { value: 'other', textContent: W.models.makerCount(W.models.otherMakers, count.get('other')) })] : []));
    maker.value = '';
    show(id);
  }
  function show(id) {
    const models = maker.value ? all.filter((m) => (familyOf(m.id) || 'other') === maker.value) : all;
    const groups = new Map();
    for (const m of models) groups.set(m.group || '', [...(groups.get(m.group || '') || []), el('option', { value: m.id, textContent: m.label || m.id })]);
    list.replaceChildren(...[...groups].flatMap(([name, options]) => (name ? [el('optgroup', { label: name }, ...options)] : options)));
    listed = all.length > 0;
    list.hidden = !listed;
    typed.hidden = listed;
    if (!listed) return;
    list.value = id;
    if (list.value) typed.value = id;
    else list.prepend(el('option', { value: '', textContent: id || W.settings.chooseModel, selected: true, disabled: true })); // in use, from another maker
  }

  async function test(quiet = '') {
    testing?.abort();
    const mine = testing = new AbortController();
    const d = draft();
    anyway.hidden = true;
    if (/^http:\/\//i.test(d.baseUrl) && !isLocal(d.baseUrl)) { setStatus('error', W.errors.insecure); return; } // the key would travel in the open
    setStatus('checking', W.settings.testing);
    const current = () => isCurrent() && store.getSettings().baseUrl === d.baseUrl;
    try {
      const models = await modelsOf(d, mine.signal);
      if (mine !== testing) return;
      if (!models.length) {
        fill([]);
        setStatus('error', W.settings.testEmpty);
        if (current()) setConnection('untested');
        return;
      }
      const ids = models.map((m) => m.id);
      if (!ids.includes(d.model)) d.model = ids.find((id) => id === 'openrouter/free') || ids.find((id) => !/embed/i.test(id)) || ids[0];
      keepSetup(d);
      keyTyped = false; // from now on this key belongs to this address
      fill(models, d.model);
      setConnection('ok');
      drawInUse();
      setStatus('ok', quiet || W.settings.testOk(ids.length));
      app.modelChanged();
    } catch (e) {
      if (mine !== testing || isAbort(e)) return;
      if (e?.name === 'OpenRouterError') { setStatus('error', e.message); return; }
      if (!(e instanceof LlmError)) { setStatus('error', e.code ? e.message : W.errors.unknown); return; }
      const hint = !isLocal(d.baseUrl) || inTauri ? '' : onPhone ? W.connect.phoneNote : p === 'custom' ? '' : W.connect.browserNote; // custom: the bridge is the way
      const badAddress = e.kind === 'bad' && !/^https?:\/\/[^/]/.test(d.baseUrl);
      setStatus('error', e.kind === 'offline' ? `${explain({ ...e, at: placeOf(d) })} ${hint}`.trim() : badAddress ? W.errors.address : e.kind === 'auth' && !d.key ? W.settings.keyPlaceholder : explain({ ...e, at: placeOf(d) }));
      if (current() && e.kind === 'offline') setConnection('offline');
      if (e.kind === 'auth') { if (current()) setConnection('key'); key.focus(); }
      // Some services answer questions but not the list of models.
      anyway.hidden = !(!GROUPS.computer.includes(p) && p !== 'openrouter' && p !== 'huggingface' && d.model && !badAddress && ['bad', 'offline', 'model'].includes(e.kind));
    }
  }

  function useAnyway() {
    try {
      keepSetup(draft());
      keyTyped = false;
      setConnection('untested');
      drawInUse();
      setStatus('', '');
      anyway.hidden = true;
      app.modelChanged();
    } catch (e) { setStatus('error', e.code === 'bad-url' ? W.errors.address : e.message); }
  }

  url.oninput = () => {
    if (listed || typed.value === shown) { fill([]); typed.value = ''; } // the model belongs to the address before
    keyTyped = keyTyped && !key.value; syncKey(); drawWhere(); form.draw(); setStatus('', ''); anyway.hidden = true;
  };
  key.oninput = () => { keyTyped = true; };
  maker.onchange = () => show(typed.value);
  list.onchange = () => {
    typed.value = list.value;
    if (!isCurrent()) return;
    store.saveSettings({ model: list.value });
    setConnection('ok');
    drawInUse();
    app.modelChanged();
  };
  for (const f of [url, key, typed]) f.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); test(); } };

  const notes = [p === 'custom' && own.note, isHere(p) && !inTauri && W.connect.browserNote, isHere(p) && onPhone && W.connect.phoneNote].filter(Boolean);
  const steps = [...(p === 'openrouter' && inTauri ? own.pasteSteps : own.steps), ...notes];
  let account = null;
  if (p === 'openrouter' && !inTauri) {
    const connect = button(own.connect, async () => {
      setStatus('checking', own.connecting);
      try { await (await openRouter()).startLogin(); } catch (e) { setStatus('error', e?.name === 'OpenRouterError' ? e.message : W.errors.unknown); }
    }, 'btn');
    connect.id = 'openrouter-connect';
    account = el('div', { className: 'field' }, connect, el('p', { className: 'help', textContent: own.keyNote }),
      el('p', { className: 'help' }, el('a', { href: 'https://openrouter.ai/settings/keys', target: '_blank', rel: 'noopener noreferrer', textContent: own.keysPage })));
  }
  const node = el('details', { className: 'row', id: `model-${p}` },
    el('summary', {}, el('span', { className: 'row-name' }, mark(signOf(p)), own.name), state, el('span', { className: 'row-line', textContent: own.line })),
    el('div', { className: 'row-body' }, where, el('ol', { className: 'row-steps' }, ...steps.map((s) => el('li', { textContent: s }))), account, W.connect[p] ? null : links(entry(p)),
      isFixed(p) ? null : field(W.settings.url, url), p === 'custom' && facts,
      field(W.settings.key, key, `${W.settings.keyHint} ${W.composer.never}`),
      makerField,
      (() => { const f = field(W.settings.chooseModel, typed); f.append(list); return f; })(),
      el('div', { className: 'get-row' }, go, anyway, status)));

  const form = {
    node, test,
    draw() {
      const on = isCurrent();
      state.textContent = on ? W.models.inUse : p !== 'custom' && store.connections().some((c) => c.provider === p) ? W.models.alsoReady : '';
      node.dataset.on = on ? 'true' : '';
      go.textContent = on || p === 'openrouter' ? W.connect.test : W.models.connect;
      const login = p === 'openrouter' && !inTauri && !key.value;
      account?.querySelector('.btn').classList.toggle('btn-main', login);
      go.classList.toggle('btn-main', !login);
    },
    reset(c) { // c: a connection of this provider to show, instead of the one in use
      const s = store.getSettings();
      const on = s.provider === p && (!c || c.baseUrl === s.baseUrl);
      const show = c ?? (on ? s : p !== 'custom' && store.connections().find((o) => o.provider === p)) ?? null;
      testing?.abort();
      url.value = show ? show.baseUrl : entry(p).base;
      keyTyped = false;
      syncKey();
      fill([]);
      typed.value = shown = show ? show.model : '';
      setStatus('', '');
      anyway.hidden = true;
      drawWhere();
      form.draw();
      if (on && connection === 'offline') setStatus('error', explain({ kind: 'offline', where: isLocal(s.baseUrl) ? 'here' : 'service', at: placeOf(s) }));
      if (on && connection === 'key') setStatus('error', isBridge(s.baseUrl) ? W.errors.oldBridge : store.getKey() ? W.errors.auth : W.settings.keyPlaceholder);
    },
    focus() { (connection === 'key' ? key : go).focus(); },
    want(id) { fill([]); typed.value = id; }, // the test keeps it when the service still has it
    askKey() { key.focus(); },
  };
  // A working setup shows its models at once, so another one can be chosen.
  node.ontoggle = async () => {
    if (!node.open || listed || !isCurrent() || connection !== 'ok') return;
    const mine = testing = new AbortController();
    try {
      const models = await modelsOf(draft(), mine.signal);
      if (mine === testing) fill(models, store.getSettings().model);
    } catch { /* the name stays typed; Test says what is wrong */ }
  };
  return form;
}

/* ---------- the models, by maker: the open ones first ---------- */

function makerRow(m) {
  const M = W.models, open = !!m.run;
  const lines = (m.run ?? []).map(([name, gb, license]) => {
    const line = `ollama pull ${name}`;
    const b = button(W.thread.copy, () => copy(line, b), 'btn');
    b.setAttribute('aria-label', `${W.thread.copy}: ${line}`);
    return el('li', { className: 'pull' }, el('code', { textContent: line }), el('span', { textContent: `${M.memory(gb)}, ${license || M.readLicense}` }), b);
  });
  return familyRow(m, m.by, lines.length ? M.onComputer(lines.length) : M.onlyOnline, [
    open ? el('p', { className: 'help', textContent: lines.length ? M.getWith : M.tooBig }) : el('p', { className: 'help', textContent: M.closedOne(m.by) }),
    lines.length > 0 && el('ul', { className: 'pulls' }, ...lines),
    (m.sees || m.online) && el('p', { className: 'where', textContent: [m.sees && M.sees, m.online && M.atService(m.online)].filter(Boolean).join(' ') })]);
}
// One row with a button that shows its models online, each with its price and one button.
function familyRow(m, by, state = '', more = []) {
  const M = W.models, box = el('div', { className: 'maker-online' });
  const row = el('details', { className: 'row', id: `maker-${m.id}` },
    el('summary', {}, el('span', { className: 'row-name' }, mark(m.id), m.name), el('span', { className: 'row-state', textContent: state }), el('span', { className: 'row-line', textContent: by })),
    el('div', { className: 'row-body' }, box, ...more));
  const find = button(M.show, async () => {
    row.open = true;
    find.disabled = true;
    try { await (await import('./catalogue-view.js')).showFamily(box, m); } catch (e) { console.error(e); toast(W.app.partFailed, true); }
    find.disabled = false;
  }, 'btn');
  find.setAttribute('aria-label', M.findOnline(m.name));
  return el('div', { className: 'row-pair' }, row, find);
}
function makersPart() {
  const M = W.models, G = M.groups.makers, h = el('h2', { id: 'models-makers', textContent: G.title });
  const part = (title, list) => [el('h3', { className: 'label', textContent: title }), ...list.map(makerRow)];
  const s = el('section', { className: 'part' }, h, el('p', { className: 'part-line', textContent: G.line }), ...['cn', 'us', 'eu'].flatMap((k) => part(G[k], MAKERS.filter((m) => m.from === k))), ...part(G.closed, CLOSED), el('p', { className: 'help', textContent: M.freshness }));
  s.setAttribute('aria-labelledby', h.id);
  return s;
}

/* ---------- all models: the shell. The list itself comes when it is asked for ---------- */

function findPart() {
  const C = W.catalogue;
  const h = el('h2', { id: 'models-find', textContent: C.title });
  const box = el('div', { id: 'catalogue', hidden: true });
  const open = (b, what) => async () => {
    b.disabled = true;
    try { (await import('./catalogue-view.js'))[what](box, all); } catch (e) { console.error(e); toast(W.app.partFailed, true); }
    b.disabled = false;
  };
  const pick = button(C.pick, null, 'btn btn-main'), all = button(C.all, null, 'btn');
  pick.id = 'pick-model';
  all.id = 'all-models';
  pick.onclick = open(pick, 'pickForMe');
  all.onclick = open(all, 'toggleList');
  all.setAttribute('aria-expanded', 'false');
  all.setAttribute('aria-controls', box.id);
  const s = el('section', { className: 'part' }, h, el('p', { className: 'part-line', textContent: C.line }), el('div', { className: 'get-row' }, pick, all), el('p', { className: 'help', textContent: C.asks }), box);
  s.setAttribute('aria-labelledby', h.id);
  return s;
}

/* ---------- any model from Hugging Face: the shell. hub-view.js comes with the first click ---------- */

function hubPart() {
  const H = W.hub, h = el('h2', { id: 'models-hub', textContent: H.title });
  const input = el('input', { id: 'hub-words', type: 'search', placeholder: H.example, spellcheck: false, autocapitalize: 'off', autocomplete: 'off', enterKeyHint: 'search', maxLength: 200 });
  input.setAttribute('aria-label', H.label);
  const box = el('div', { id: 'hub-list', className: 'more-list' });
  const run = async (text, where = '') => { try { await (await import('./hub-view.js')).find(box, text, where); } catch (e) { console.error(e); toast(W.app.partFailed, true); } };
  const form = el('form', { className: 'scene-form' }, input, el('button', { type: 'submit', className: 'btn btn-main', textContent: H.search }));
  form.onsubmit = (e) => { e.preventDefault(); run(input.value); };
  const s = el('section', { className: 'part' }, h, el('p', { className: 'part-line', textContent: H.line }), form,
    el('div', { className: 'get-row' }, button(H.popular, () => { input.value = ''; run(''); }, 'btn'), button(H.browser, () => run(input.value, 'browser'), 'btn')), el('p', { className: 'help', textContent: H.privacy }), box);
  s.setAttribute('aria-labelledby', h.id);
  return s;
}
/** A model that was just added: it stands chosen in the list of this browser, with its size, ready to download. */
export function offerModel(id) {
  tellAll();
  wanted = id;
  $('models-panel').replaceChildren(modelPanel({ focus: true }));
  $('models-browser').scrollIntoView({ block: 'start' });
}
/** A model that a service runs for Hugging Face. Without a token the form opens, with the model filled in. */
export function useHub(model) {
  const c = { provider: 'huggingface', baseUrl: entry('huggingface').base };
  if (!store.getKey(c)) { openModels('huggingface'); const form = forms.get('huggingface'); form.want(model); form.askKey(); return; }
  store.saveSettings({ ...c, model, keyed: true });
  drawInUse();
  app.modelChanged();
  app.go('chat');
  probe();
}

/* ---------- the view ---------- */

function drawInUse() {
  for (const f of forms.values()) f.draw();
  drawReady();
}

// The connections that are set up, once there is one: use, change, forget.
function drawReady() {
  const M = W.models, box = $('models-ready');
  if (!box) return;
  const list = store.connections(), act = document.activeElement?.dataset?.act; // redrawn under the finger: keep the place
  box.hidden = !list.length;
  box.replaceChildren(el('h2', { textContent: M.ready.title }), el('p', { className: 'part-line', textContent: M.ready.line }), el('ul', { className: 'conns' }, ...list.map((c) => {
    const name = nameOf(c), on = isUsed(c), id = `${c.provider} ${c.baseUrl}`;
    const make = (text, what, run) => { const b = button(text, run, 'btn'); b.setAttribute('aria-label', `${text}: ${name}`); b.dataset.act = `${what} ${id}`; return b; };
    return el('li', { className: 'conn' },
      el('span', { className: 'row-name' }, mark(c.model), name), el('span', { className: 'row-state', textContent: noKey(c) ? M.needsKey : on ? M.inUse : '' }),
      el('span', { className: 'row-line', textContent: c.model }),
      el('span', { className: 'conn-do' }, on ? null : make(M.switchTo, 'use', () => useConnection(c)), make(M.changeIt, 'change', () => openModels(c.provider, c)), make(M.forget, 'forget', () => {
        const had = !!store.getKey(c);
        store.forgetConnection(c);
        if (on) setConnection('none');
        forms.get(c.provider)?.reset();
        drawInUse();
        app.modelChanged();
        toast(M.forgot(name, had));
        (box.querySelector('button') ?? $('view-models').querySelector('h1')).focus();
      })));
  })));
  if (act) [...box.querySelectorAll('button')].find((b) => b.dataset.act === act)?.focus();
}

// The less common ones, closed until asked for. With many there is a box to find one by name.
function moreRow(where) {
  const ids = MORE[where], M = W.models;
  if (!ids.length) return null;
  const find = el('input', { type: 'search', id: `more-${where}-find`, spellcheck: false, autocomplete: 'off' });
  const none = el('p', { className: 'help', textContent: M.noneFound, hidden: true });
  none.setAttribute('role', 'status');
  find.oninput = () => {
    const word = find.value.trim().toLowerCase();
    for (const id of ids) forms.get(id).node.hidden = !`${entry(id).name} ${id}`.toLowerCase().includes(word);
    none.hidden = ids.some((id) => !forms.get(id).node.hidden);
  };
  return el('details', { className: 'row more', id: `more-${where}` },
    el('summary', {}, el('span', { className: 'row-name' }, mark('all'), M.more[where].title), el('span', { className: 'row-state' }), el('span', { className: 'row-line', textContent: M.more[where].line })),
    el('div', { className: 'row-body' }, ids.length > 5 && field(M.find, find), el('div', { className: 'more-list' }, ...ids.map((id) => forms.get(id).node)), none));
}

export function drawModels() {
  const M = W.models;
  const page = $('view-models');
  if (!forms.size) {
    for (const p of ALL) forms.set(p, providerRow(p));
    const section = (id, ...kids) => {
      const h = el('h2', { id: `models-${id}`, textContent: M.groups[id].title });
      const s = el('section', { className: 'part' }, h, el('p', { className: 'part-line', textContent: M.groups[id].line }), ...kids);
      s.setAttribute('aria-labelledby', h.id);
      return s;
    };
    page.replaceChildren(el('div', { className: 'page' }, el('h1', { tabIndex: -1, textContent: M.title }), el('p', { className: 'page-line', textContent: M.line }),
      el('section', { className: 'part', id: 'models-ready', hidden: true }),
      section('browser', el('div', { id: 'models-panel' })),
      el('section', { className: 'part', id: 'models-downloads', hidden: true }),
      section('computer', ...GROUPS.computer.map((p) => forms.get(p).node), moreRow('computer')),
      section('free', familyRow({ id: 'free', name: M.groups.free.row }, M.groups.free.by)),
      makersPart(),
      section('online', ...GROUPS.online.map((p) => forms.get(p).node), moreRow('online')),
      findPart(),
      hubPart()));
    // The desktop window on some systems cannot keep a model: then what works comes first.
    if (inTauri) support().then((can) => {
      if (can.ok) return;
      const [here, computer] = ['browser', 'computer'].map((id) => $(`models-${id}`).parentNode);
      page.querySelector('.page-line').textContent = W.window.models;
      here.querySelector('.part-line').textContent = W.window.modelsHere;
      computer.querySelector('.part-line').textContent = W.window.modelsComputer;
      $('models-find').parentNode.before(here);
    });
  }
  $('models-panel').replaceChildren(modelPanel());
  for (const f of forms.values()) f.reset();
  drawReady();
}

// The choice of model, right in the message box.
// then: called when a model that can answer at once was chosen, also when it is the one in use.
export async function chooseModel(anchor, then = null) {
  const [can, have] = await Promise.all([support(), Promise.all(BROWSER_MODELS.map((m) => cached(m.id)))]);
  const s = store.getSettings();
  const G = W.models.groups;
  const set = store.connections();
  const ready = set.map((c) => ({ sign: [mark(c.model)], name: nameOf(c), line: c.model, on: isUsed(c), state: noKey(c) ? W.models.needsKey : isUsed(c) ? W.models.inUse : '', act() { if (then && isUsed(c) && !noKey(c)) then(); else if (isUsed(c)) openModels(c.provider, c); else if (useConnection(c)) { if (then) then(); else $('input').focus(); } } }));
  const E = W.models.easy, mine = BROWSER_MODELS.filter((m) => can.ok && can.models.includes(m.id));
  const here = (m) => have[BROWSER_MODELS.indexOf(m)];
  const best = s.model ? null : mine.find((m) => m.id === can.recommended); // nothing chosen yet: say which one to take
  const entry = (m) => ({
    sign: [mark(m.id)],
    name: E.uses[m.use] ?? m.name, whole: true, line: `${m.use ? m.name : m.good}${here(m) ? `. ${W.models.downloads.offline}` : ''}`, // what to expect stands beside the download
    on: inUse(m.id), kept: here(m), state: inUse(m.id) ? W.models.inUse : here(m) ? W.models.downloaded : B.size(m.sizeMB),
    act() {
      if (here(m) && !getting) {
        if (started && started !== m.id) { unload(); started = ''; }
        store.saveSettings({ provider: 'browser', model: m.id });
        setConnection('ok');
        drawInUse();
        app.modelChanged();
        if (then) then(); else $('input').focus();
      } else if (needsDownload() && !getting && ['home', 'thread'].includes(document.body.dataset.view)) { // no page in between: it stands chosen under the question, or comes with the first one
        wanted = m.id;
        if (!panels.thread?.take(m.id)) { toast(F.taken(m.name, m.sizeMB)); $('input').focus(); }
      } else wantModel(m.id);
    },
  });
  // Free first, then what costs money. One line each: free or paid, an account or not, and who sees the messages.
  const pick = (free) => { app.go('models'); import('./catalogue-view.js').then((x) => x.pickForMe({ place: 'online', free })).catch((e) => { console.error(e); toast(W.app.partFailed, true); }); };
  const tiers = [
    { title: E.free, items: [
      ...(onPhone ? [] : [{ sign: [mark('computer')], name: E.computer, line: E.computerLine, whole: true, state: E.isFree, act: () => { lookNow(then); } }]),
      { sign: [mark('openrouter')], name: E.big, line: E.bigLine, whole: true, state: E.isLimited, act: () => pick('free') }] },
    { title: E.paid, items: [{ sign: ['gpt', 'claude', 'gemini', 'grok'].map(mark), name: E.others, line: E.othersLine, whole: true, state: E.costs, act: () => { app.go('models'); $('models-makers').scrollIntoView({ block: 'start' }); } }] },
  ];
  openMenu(anchor, W.connection.choose, [
    ...(then ? [{ title: W.thread.otherModel, items: [], note: W.thread.otherNote }] : []),
    ...(ready.length ? [{ title: W.models.ready.title, items: ready }] : []),
    ...(best ? [{ title: E.best, items: [entry(best)], note: E.freeHere }] : []),
    ...tiers,
    { title: best ? E.more : G.browser.title, note: can.ok ? E.note : inTauri ? B.desktop : can.reason || B.unsupported, items: mine.filter((m) => m !== best).map(entry) },
    // The other ways to connect have their place in Models: this list stays short.
    { title: '', items: [{ sign: [mark('tune')], name: W.settings.tuning.title, line: W.settings.tuning.menu, state: isTuned() ? W.settings.tuning.changed : '', act: () => import('./tuning-view.js').then((x) => openSheet({ title: W.settings.tuning.title, line: W.settings.tuning.line, body: () => x.tuningFields() })).catch((e) => { console.error(e); toast(W.app.partFailed, true); }) }, { sign: [mark('all')], name: W.composer.allModels, act: () => app.go('models') }] },
  ]);
}

// Asked for with a click: a model of Ollama, LM Studio or Jan that is here answers from now on. None: Models says how to get one.
async function lookNow(then) {
  toast(F.looking);
  const hit = await (await import('./nearby.js')).findHere(20_000);
  if (hit) useLocal(hit.app, hit.model, then, F.automatic(hit.name, hit.model)); else { openModels('jan'); toast(F.notFound, true); }
}

// "qwen3-0.6b" or "ollama": opens Models at that place, unless it is already in use.
export function wantModel(id) {
  if (find(id)) {
    if (inUse(id)) return;
    wanted = id;
    openModels('browser');
    const radio = document.querySelector(`#models-panel input[value="${CSS.escape(id)}"]`);
    if (radio && !radio.disabled) { radio.checked = true; radio.onchange(); }
    $('get-model')?.focus();
  } else if (ALL.includes(id) && store.getSettings().provider !== id) openModels(id);
}

export function openModels(place = '', c = null) {
  if (typeof place !== 'string') place = ''; // a click
  document.querySelector('dialog.get-sheet[open]')?.close();
  app.go('models');
  const provider = place || store.getSettings().provider;
  const form = forms.get(provider);
  if (!form) return;
  if (c) form.reset(c);
  const outer = form.node.parentElement.closest('details');
  if (outer) outer.open = true;
  form.node.hidden = false;
  form.node.open = true;
  form.node.scrollIntoView({ block: 'nearest' });
  form.focus();
}

// Back from openrouter.ai with a key, and with the model that was chosen before.
export async function showConnected(model = '') {
  openModels();
  const form = forms.get('openrouter');
  if (model) form.want(model);
  await form.test(W.connect.openrouter.connected);
  if (model && connection === 'ok') {
    if (store.getSettings().model === model) { app.go('chat'); toast(W.catalogue.ready(model)); return; }
    toast(W.catalogue.gone(model), true);
  }
  $('openrouter-list').focus();
}

// Where one click cannot connect: the form for a key, with the model filled in.
export function pasteKeyFor(model) {
  openModels('openrouter');
  const form = forms.get('openrouter');
  form.want(model);
  form.askKey();
}
