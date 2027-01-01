// main.js: the chat, the five parts of the app and the start. Text from people, models, tools and chains only enters as text nodes.
import * as store from './store.js';
import { LlmError, converse, fitMessages, wayOf } from './llm.js';
import { another, cutAt, languageFor, longest, loopAt, summaryRules, tidy } from './answers.js';
import { BROWSER_MODELS, STARTERS, remove as removeModel, support } from './browser.js';
import { letters, wish } from './tuning.js';
import { CHAIN, findAddress, findToken, findTx } from './address.js';
import { clean, patch, render, write } from './markdown.js';
import { clearSkills, getSkill, listSkills, pick } from './skills.js';
import * as ext from './extensions.js';
import { DATES, LANG, LANGS, LANG_KEY, W, sayPage } from './words.js';
import { $, answerLanguage, app, button, byFinger, confirmIt, copy, download, el, field, inTauri, isAbort, local, mark, openMenu, openSheet, say, toast, wide } from './ui.js';
import { budget, canSee, canUseTools, drawModels, goOn, isStarted, modelName, chooseModel, explain, isFreeOnline, lookHere, modelPanel, mostPrompt, needsDownload, openModels, placeOf, probe, ready, setConnection, setStarted, showConnected, titleMark, unfinished, useDevice, useOnline, waitingChat, wantModel, whenReady, wordsFor } from './models.js';
import { isFixed, isLocal } from './providers.js';
import { asText, forgetAll, learn, recall } from './learned.js';
import * as memory from './memory.js';
import { ACCEPT, FileError, isPicture, readFile, readPicture } from './files.js';
import { keyWords, sources } from './passages.js';
import { drawLibraryChip, library, libraryBody, libraryError, libraryLine, libraryWays, readLibrary, sameLibrary, setLibrary, withSources } from './library-chat.js';
import { tableCard } from './tables-view.js';
import { askDelete, askWhere, drawProject, dropProject, filesOf, fitting, loadProjects, nextProject, projectOf, readAlong, setProject } from './projects.js';
import { addWeb, linksIn, webQuestion, withoutNumbers } from './web-tools.js';
import { askCall, callCard, callFacts, drawExtensions, problem } from './extensions-view.js';
import { startWork, workLine, workText } from './worked.js';

const body = document.body;
const input = $('input');
const thread = $('thread');
const menu = $('menu');
const B = W.connect.browser;
const MAX_ROUNDS = 6; // answers per question, when the model keeps asking for tools
const MAX_CALLS = 8;  // tool calls per question

let chat = null;       // the open chat, null until its first message
let part = 'chat';     // what the page shows: chat, or a part of DRAW
let openedProject = ''; // the project whose page is open under Projects, '' for the list
let run = null;        // {ctl, chat, msg, first, clock, done} while something works, in the open chat or in another one
const live = new Map(); // id -> the chat an answer is being written in, until it is on disk
let later = [];        // {c, item} or {c}: what to answer next, one after another. item: a message that is not in its chat yet
let opening = 0;       // goes up when another chat opens, so slow reads cannot land in the wrong one
const nodes = new WeakMap(); // message -> its article

/* ---------- sidebar and the five parts ---------- */

const sidebarOpen = () => (body.dataset.sidebar ? body.dataset.sidebar === 'open' : wide.matches);

function setSidebar(open) {
  if (open === undefined) delete body.dataset.sidebar;
  else body.dataset.sidebar = open ? 'open' : 'closed';
  const now = sidebarOpen();
  menu.setAttribute('aria-expanded', String(now));
  menu.setAttribute('aria-label', now ? W.sidebar.close : W.sidebar.open);
  const covered = now && !wide.matches;
  for (const node of [...$('main').children].slice(1).concat($('topbar-title'), $('getting'), $('temporary'), $('back'), $('in-project'))) node.inert = covered;
}

// 3D, Teach and Web load when they are opened for the first time: a chat does not wait for them.
let scene = null, games = null;
// Some browsers remember that a file did not load, and do not ask for it again before the page is new. Another address is another file to them.
let again = 0;
const part_ = (file) => import(file).catch((e) => { console.warn(e); return import(`${file}?again=${++again}`); });
const DRAW = {
  agent: async () => (await part_('./agent-view.js')).drawAgent(),
  create: async () => (await part_('./create-view.js')).drawCreate(),
  models: drawModels, extensions: drawExtensions, settings: drawSettings,
  skills: async () => (await part_('./skills-view.js')).drawSkills(),
  library: async () => (await part_('./library-view.js')).drawLibrary(),
  projects: async () => (await part_('./projects-view.js')).drawProjects(openedProject, { chats: () => store.listChats(), row: chatRow, newChat: (id) => newChatIn(id), task: async (id) => { (await part_('./agent-view.js')).taskIn(id); go('agent'); }, search: (id) => searchChats(id), remove: removeProject }),
  scene: async () => { scene ??= await part_('./scene-view.js'); scene.showScene(part === 'scene'); if (part === 'scene') await scene.drawScene(); },
  game: async () => { games ??= await part_('./games-view.js'); games.showGames(part === 'game'); if (part === 'game') await games.drawGames(); },
  teach: async () => (await part_('./teach-view.js')).drawTeach(),
  launch: async () => (await part_('./launch-view.js')).drawLaunch(),
  seal: async () => (await part_('./seal-view.js')).drawSeal(),
  web: async () => (await part_('./web-view.js')).drawWeb(),
};
const PARTS = new Map(Object.entries(DRAW)); // the parts that can be opened, by name

let panel = null; // web-panel.js: the pages read in the open chat, or for the open task of the Agent
const book = () => (part === 'agent' ? app.book() : chat);
const webPanel = async () => { panel ??= await import('./web-panel.js'); panel.follow(book()); return panel; };

/** A launch goes on in the open chat: what is typed answers its questions. */
const launching = () => !!chat && chat.messages.at(-1)?.role === 'launch';

function drawPart() {
  panel?.follow(book());
  scene?.showScene(part === 'scene');
  games?.showGames(part === 'game');
  body.dataset.view = part !== 'chat' ? part : chat ? 'thread' : 'home';
  input.placeholder = launching() ? W.launch.type : W.home.placeholder;
  if (body.dataset.view === 'home') drawFirst();
  const title = part !== 'chat' ? W.sidebar[part] : chat ? (chat.temporary ? W.temporary.title : chat.title || W.sidebar.untitled) : ''; // the browser keeps page titles
  $('rename').textContent = title;
  $('rename').hidden = part !== 'chat' || !title;
  document.title = titleMark() + (title ? `${title} | ${W.app.name}` : W.app.name); // the mark: models.js, while a model comes
  const head = $('topbar-title'); // the other parts have a title of their own
  if (part === 'chat' && title) { head.setAttribute('role', 'heading'); head.setAttribute('aria-level', '1'); } else { head.removeAttribute('role'); head.removeAttribute('aria-level'); }
  document.querySelector('.skip').textContent = part === 'chat' ? W.app.skip : W.app.skipPart;
  drawTemporary();
  drawProject(chat, part === 'chat');
  $('back').hidden = part === 'chat';
  for (const b of $('sidebar').querySelectorAll('[data-go]')) {
    if (b.dataset.go === part) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  drawMore();
}

// The parts under "More". Closed, it still shows the one that was used last, and so the one that is open.
let more = local.get('kabto.more') === 'open';
function drawMore() {
  const parts = [...$('more-list').children];
  if (parts.some((b) => b.dataset.go === part)) local.set('kabto.part', part);
  const used = local.get('kabto.part');
  for (const b of parts) b.hidden = !more && b.dataset.go !== used;
  $('more').setAttribute('aria-expanded', String(more));
  $('sidebar').toggleAttribute('data-more', more);
}
sayPage(document.body);
$('speaks').replaceChildren(...LANGS.map(([value, textContent]) => el('option', { value, textContent, lang: value })));
$('speaks').value = LANG;
$('speaks').setAttribute('aria-label', W.settings.speaks.label);
$('speaks').onchange = async (e) => {
  const v = e.target.value;
  if (chat?.temporary && chat.messages.length && !await confirmIt({ title: W.settings.speaks.title, text: W.settings.speaks.ask, yes: W.settings.speaks.go })) { e.target.value = LANG; return; }
  local.set(LANG_KEY, v === 'en' ? '' : v); location.reload();
};
$('more').onclick = () => { more = !more; local.set('kabto.more', more ? 'open' : ''); drawMore(); };

function go(to, { keepUrl = false } = {}) {
  if (to !== 'chat' && !PARTS.has(to)) return; // the name can come from an address
  const same = part === to;
  part = to;
  if (!keepUrl) address();
  if (!wide.matches) setSidebar(false);
  drawPart();
  if (to === 'chat') { drawExtensionCount(); drawGhost(); toBottom(); (byFinger.matches && chat ? thread : input).focus({ preventScroll: true }); return; } // a chat is opened to read it: no keyboard over it
  if (same) return;
  $(`view-${to}`).scrollTop = 0;
  if (!$(`view-${to}`).firstChild) $(`view-${to}`).append(el('p', { className: 'page help part-wait', textContent: W.app.partLoading })); // its files may take a moment
  // A line that was away for a moment is no reason to give up: once more, a little later.
  const draw = PARTS.get(to); // a known part, never a name that only came from the address
  Promise.resolve(draw()).catch(async (e) => { console.warn(e); await new Promise((r) => setTimeout(r, 700)); return part === to ? draw() : null; }).catch(async (e) => { // the files of a newer version do not fit the ones already here
    console.error(e);
    $(`view-${to}`).querySelector(':scope > .part-wait')?.remove();
    if (!await (await import('./start.js')).look(true)) toast(W.app.partFailed, true);
  }).then(() => { if (part === to && document.activeElement === body) $(`view-${to}`).querySelector('h1')?.focus({ preventScroll: true }); });
  $(`view-${to}`).querySelector('h1')?.focus({ preventScroll: true });
}

// What is open is in the address, so a reload or the back button finds it.
function address() {
  const hash = part !== 'chat' ? `#v=${part}${part === 'projects' && openedProject ? `&p=${openedProject}` : ''}` : chat && !chat.temporary ? `#c=${chat.id}` : '';
  if (location.hash === hash) return;
  history.pushState(null, '', hash || location.pathname + location.search);
}

// The door for somebody who comes from ChatGPT or Claude. It goes away with the first chat.
async function bringChats() { try { (await import('./import-view.js')).askForFile(importAll); } catch (e) { console.error(e); toast(W.app.partFailed, true); } }

async function drawChats() {
  const list = await store.listChats();
  const rest = shown < list.length ? list.length - shown : 0;
  const rows = [];
  let day = '';
  for (const c of list.slice(0, shown)) {
    const now = dayOf(c);
    if (now !== day) rows.push(el('li', { className: 'chat-day', textContent: day = now }));
    rows.push(chatRow(c));
  }
  if (rest) rows.push(el('li', {}, button(W.sidebar.older(rest), () => { shown += MOST_ROWS; drawChats(); }, 'chat-open')));
  // Drawn again while the focus is in it: the same chat keeps it.
  const at = $('chat-list').contains(document.activeElement) ? document.activeElement : null, id = at?.closest('.chat-item')?.dataset.id, kind = at?.classList[0];
  if (!list.length) { const bring = button(W.sidebar.bring, bringChats, 'btn-text'); bring.id = 'bring'; rows.push(el('li', { className: 'no-chats' }, el('p', { textContent: W.sidebar.empty }), bring)); }
  $('chat-list').replaceChildren(...rows);
  if (at) ($('chat-list').querySelector(id ? `[data-id="${CSS.escape(id)}"] .${kind}` : '.chat-open') ?? $('new-chat')).focus({ preventScroll: true });
  if (list.length >= 30 || $('copy-note')) import('./copy.js').then((m) => m.remind(list, exportAll)).catch(() => {}); // many chats, and perhaps no copy of them
}

const MOST_ROWS = 200; // a list of thousands would be slow to draw
let shown = MOST_ROWS;
const fresh = new Set(); // chats with an answer that came while another one was open

function dayOf(c) {
  const S = W.sidebar;
  if (c.pinned) return S.pinned;
  const start = new Date().setHours(0, 0, 0, 0), days = (n) => new Date(start).setDate(new Date(start).getDate() - n);
  if (c.updatedAt >= start) return S.today;
  if (c.updatedAt >= days(1)) return S.yesterday;
  if (c.updatedAt >= days(7)) return S.week;
  if (c.updatedAt >= days(30)) return S.month;
  return new Date(c.updatedAt).toLocaleDateString(DATES, { month: 'long', year: 'numeric' });
}

function chatRow(c) {
  const title = c.title || W.sidebar.untitled;
  const open = button('', () => openChat(c.id), 'chat-open');
  const busy = run?.chat.id === c.id, state = busy ? (run.asks ? W.sidebar.asks : W.sidebar.working) : fresh.has(c.id) ? W.sidebar.fresh : '';
  open.append(el('span', { textContent: title }), state && el('span', { className: 'sr-only', textContent: `, ${state}` }));
  const home = projectOf(c.project);
  open.title = state || (home ? `${title} (${home.name})` : title);
  if (c.id === chat?.id) open.setAttribute('aria-current', 'page');
  const more = button('', (e) => chatMenu(e.currentTarget, c), 'chat-more');
  more.setAttribute('aria-label', W.sidebar.moreFor(title));
  more.setAttribute('aria-expanded', 'false');
  const row = el('li', { className: 'chat-item' }, open, more);
  if (state) row.dataset.state = busy ? 'busy' : 'fresh';
  row.dataset.id = c.id;
  return row;
}

function chatMenu(anchor, c) {
  const S = W.sidebar;
  openMenu(anchor, S.moreFor(c.title || S.untitled), [{ title: c.title || S.untitled, items: [
    { name: c.pinned ? S.unpin : S.pin, act: () => pin(c, !c.pinned) },
    { name: S.renameShort, act: () => rename(c) },
    { name: projectOf(c.project) ? W.projects.moveOther : W.projects.move, act: () => moveChat(c) },
    { name: S.saveText, act: async () => { const whole = inWork(c.id) ?? await store.getChat(c.id); if (whole) saveText(whole); } },
    { name: S.remove, act: () => removeChat(c.id) },
  ] }]);
}

// The open copy of a chat follows what is changed from the list.
const inWork = (id) => live.get(id) ?? later.find((o) => o.c.id === id)?.c;
const copiesOf = (id) => [chat, inWork(id)].filter((o) => o?.id === id);

async function pin(c, on) {
  if (!await store.changeChat(c.id, { pinned: on })) toast(W.errors.storage, true);
  for (const o of copiesOf(c.id)) o.pinned = on;
  await drawChats();
  $('chat-list').querySelector(`[data-id="${c.id}"] .chat-more`)?.focus();
}

// The chat goes to a project, or out of one. The answer that is being written there is not touched.
async function moveChat(c) {
  const to = await askWhere(c);
  if (to === undefined || to === (projectOf(c.project) ? c.project : '')) return;
  const ok = await store.changeChat(c.id, { project: to });
  for (const o of [c, ...copiesOf(c.id)]) if (to) o.project = to; else delete o.project;
  toast(ok ? (to ? W.projects.moved(projectOf(to).name) : W.projects.movedOut) : W.errors.storage, !ok);
  await redraw();
}
const redraw = async () => { await drawChats(); if (part === 'projects') await DRAW.projects(); else drawProject(chat, part === 'chat'); };

async function removeProject(id) {
  const project = projectOf(id), n = (await store.listChats()).filter((c) => c.project === id).length;
  const said = project && await askDelete(project, n), both = said === 'both';
  if (!said) return;
  try {
    if (both) {
      later = later.filter((o) => o.c.project !== id);
      if (run?.chat.project === id && !run.chat.temporary) { run.discard = true; await stopRun(); }
    }
    const gone = await dropProject(id, both);
    for (const o of [chat, ...live.values(), ...later.map((x) => x.c)]) if (o?.project === id) delete o.project;
    if (both && chat && gone.includes(chat.id)) { chat = null; thread.replaceChildren(); drawQueue(); }
    toast(W.projects.deleted);
  } catch { toast(W.toast.deleteFailed, true); }
  openProject('');
  await drawChats();
}

function openProject(id) {
  openedProject = id;
  if (part === 'projects') { address(); DRAW.projects().catch((e) => { console.error(e); toast(W.app.partFailed, true); }); $('view-projects').scrollTop = 0; } else go('projects');
}
async function newChatIn(id) { if (await leave()) newChat({ project: id }); }

async function removeChat(id) {
  if (!await confirmIt(W.confirm.deleteChat)) return;
  try {
    later = later.filter((o) => o.c.id !== id);
    if (run?.chat.id === id) { run.discard = true; await stopRun(); }
    await store.deleteChat(id);
    if (chat?.id === id) newChat();
    toast(W.toast.deleted);
  } catch { toast(W.toast.deleteFailed, true); }
  await redraw();
}

/** The chat as Markdown, to keep or to send to someone. */
async function saveText(c) {
  if (c.messages.some((m) => m.report)) await reportWordsHere();
  const took = new Map(); // the answer that has the words -> the line about its work, which is kept with its first message
  for (const m of c.messages) if (m.work) { const all = answerOf(m, c), last = all.findLast((o) => o.content && o.role !== 'tool'); if (last) took.set(last, workText(m.work, all.filter((o) => o.role === 'tool'))); }
  const said = c.messages.filter((m) => !m.ghost && m.role !== 'tool' && (m.content || m.report || m.files || m.images || m.lost)).map((m) => {
    const who = m.role === 'user' ? W.thread.you : m.role === 'token' ? (m.report?.kind ? W.token.chainTitle : W.token.title) : m.model ? modelName(m.model) : 'Kabto';
    const files = [...(m.files ?? []), ...(m.images ?? []), ...(m.lost ?? [])].map((f) => `\n[${f.name || W.files.picture('')}]`).join('');
    return `## ${who}\n${files}${took.has(m) ? `\n_${took.get(m).replace(/[_\\]/g, '\\$&')}_\n` : ''}\n${withSources(m) || (m.report && inMine(m.report).summary) || ''}\n${(m.library || m.web ? [] : m.sources ?? []).map((s) => `\n${W.files.from(s.file, s.at)}`).join('')}`;
  });
  download(`${c.title.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 60) || 'chat'}.md`, `# ${c.title}\n\n${said.join('\n')}`, 'text/markdown');
}

async function rename(mine = chat) {
  const name = el('input', { type: 'text', maxLength: 80, value: mine.title });
  const said = await openSheet({ title: W.sidebar.rename, focus: () => name, body: (box) => {
    name.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); box.close('yes'); } };
    return el('div', {}, field(W.sidebar.name, name), el('div', { className: 'get-row' }, button(W.sidebar.renameSave, () => box.close('yes'), 'btn btn-main'), mine.messages && button(W.sidebar.saveText, () => saveText(mine), 'btn')));
  } });
  const title = name.value.replace(/\s+/g, ' ').trim();
  if (said !== 'yes' || !title || title === mine.title) return;
  for (const o of [mine, ...copiesOf(mine.id)]) o.title = title;
  if (!mine.temporary && !await store.changeChat(mine.id, { title })) toast(W.errors.storage, true);
  await redraw();
  drawPart();
}

// A temporary chat ends when it is left, so that is asked first. False: stay.
async function leave() {
  if (chat?.temporary && chat.messages.length && !await confirmIt(W.temporary.leave)) return false;
  if (run?.chat === chat && chat?.temporary) { run.discard = true; stopRun(); }
  if (chat?.temporary) { later = later.filter((o) => o.c !== chat); chat = null; }
  return true;
}

function newChat({ keepUrl = false, project = '', secret = false } = {}) {
  quiet();
  opening++;
  chat = null;
  temporary = secret;
  attached = [];
  editing = null;
  drawFiles();
  setSkill('');
  setProject(project);
  setLibrary(projectOf(project)?.library ?? null);
  thread.replaceChildren();
  drawBusy();
  drawQueue();
  go('chat', { keepUrl });
  drawChats();
}

async function openChat(id, { keepUrl = false } = {}) {
  quiet();
  if (chat?.id === id && !keepUrl) { go('chat'); return; }
  if (!await leave()) { address(); return; }
  const mine = ++opening;
  const found = inWork(id) ?? await store.getChat(id);
  if (mine !== opening) return;
  if (!found) { newChat(); return; }
  if (found !== inWork(id)) store.hold(found);
  setProject('');
  chat = found;
  temporary = false;
  fresh.delete(id);
  attached = [];
  editing = null;
  drawFiles();
  offerAgain();
  drawThread();
  drawBusy();
  giveBack(chat);
  const kept = chat.skill && await getSkill(chat.skill);
  if (mine !== opening) return;
  setSkill(kept?.enabled ? kept.id : '');
  drawQueue();
  setLibrary(chat.library);
  go('chat', { keepUrl });
  toBottom(true);
  drawChats();
  // Its question waited for a model while another chat was open.
  const asked = chat.messages.at(-1);
  if (!run && waiting.delete(id) && asked?.ghost && asked.role === 'assistant' && store.getSettings().model) retry(asked);
}

// The end of a chat is drawn at once, a long one above it piece by piece, so that the page never stands still.
const AT_ONCE = 40;
let drawing = 0;
function drawThread() {
  const mine = ++drawing, c = chat, busy = (on) => { thread.setAttribute('aria-busy', String(on)); thread.style.overflowAnchor = on ? 'none' : ''; };
  busy(false);
  let top = c.messages.at(-AT_ONCE) ?? c.messages[0];
  thread.replaceChildren(...c.messages.slice(-AT_ONCE).map(paint));
  const more = () => {
    if (mine !== drawing) return;
    const at = c.messages.indexOf(top), part = c.messages.slice(Math.max(0, at - AT_ONCE), Math.max(0, at));
    if (chat !== c || !part.length || !nodes.get(top)?.isConnected) { busy(false); return; }
    const was = thread.scrollTop, high = thread.scrollHeight;
    nodes.get(top).before(...part.map(paint));
    top = part[0];
    thread.scrollTop = lastTop = was + thread.scrollHeight - high; // what is read stays where it is
    setTimeout(more);
  };
  if (c.messages.length <= AT_ONCE) return;
  busy(true); // a screen reader does not read old messages out as new ones
  setTimeout(more);
}

// The page was closed before the answer came: the question is still there, so offer it again.
function offerAgain() {
  const last = chat.messages.at(-1);
  if (last?.role === 'user') chat.messages.push(ghost(findToken(last.content) ? 'token' : 'assistant', { skill: last.skill }));
}

/* ---------- the skill of the next question ---------- */

let skill = null;      // chosen by the person, stays for this chat
let suggested = null;  // found in the text being written
let refused = '';      // the suggestion that was removed: not offered again for this text
let skills = [];
let guess = 0;

const loadSkills = async () => { skills = (await listSkills()).filter((s) => s.enabled); };

function setSkill(id) {
  skill = (id && skills.find((s) => s.id === id)) || null;
  suggested = null;
  refused = '';
  drawChip();
}

function drawChip() {
  const s = skill || suggested;
  const chip = $('skill-chip');
  chip.hidden = !s;
  if (!s) { chip.replaceChildren(); return; }
  const cross = button('', () => {
    if (skill) { skill = null; refused = s.id; } else { refused = s.id; suggested = null; }
    drawChip();
    input.focus();
  }, 'cross');
  cross.setAttribute('aria-label', W.composer.removeSkill(s.name));
  chip.title = skill ? s.description : W.composer.picked(s.name);
  chip.replaceChildren(el('span', { textContent: W.composer.using(s.name) }), cross);
}

const suggest = (text) => {
  const hit = !skill && text.trim() && !findToken(text) ? pick(text, skills) : null;
  suggested = hit && hit.id !== refused ? hit : null;
};

async function chooseSkill(search = '') {
  const id = await (await import('./skills-view.js')).pickSkill({ current: skill?.id || '', search });
  if (id === undefined) return; // closed: the focus is back where it was
  setSkill(id);
  input.focus();
}

// "/meeting-notes the text" chooses the skill by its name.
const slug = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
function slashSkill(text) {
  const m = /^\/(\S+)(?:\s+|$)/.exec(text);
  const hit = m && skills.find((s) => slug(s.name) === slug(m[1]) || s.id === m[1]);
  return hit ? { hit, rest: text.slice(m[0].length) } : null;
}

/* ---------- drawing messages ---------- */

const message = (role, more) => ({ id: store.newId(), role, content: '', ts: Date.now(), ...more });
// Stands in for the answer a question has not got yet. Never saved: it is drawn again from the question.
const ghost = (role, more) => message(role, { ghost: true, ...more });
const isLast = (m) => chat?.messages.at(-1) === m;
const LABELS = { copyLabel: W.thread.copyCode, copiedLabel: W.thread.copied, tableLabel: W.thread.copyTable };
// The chat is level 1 and each message level 2: the headings of an answer start below that, and leave none out.
// `box`: the answer that this is a part of.
function levels(out, box = out) {
  const find = (o) => [...o.querySelectorAll('h1, h2, h3, h4, h5, h6')], all = box === out ? find(out) : [...find(box), ...find(out)];
  const used = [...new Set(all.map((h) => h.tagName))].sort();
  for (const h of all) { const n = String(Math.min(6, 3 + used.indexOf(h.tagName))); if (h.getAttribute('aria-level') !== n) h.setAttribute('aria-level', n); }
  return out;
}
const markdown = (text) => levels(render(text, LABELS));
const writeIn = (box, text) => { write(box, text, { ...LABELS, ready: (part) => levels(part, box) }); levels(box); };

/** An answer is read aloud once, when it is there. While it is written nothing is said. */
function sayEnd(m) {
  const body = nodes.get(m)?.querySelector('.msg-body'), words = [];
  if (m.role === 'assistant' && body) {
    const walk = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) if (!walk.currentNode.parentElement.closest('button:not(.cite), .md-code-head, annotation')) words.push(walk.currentNode.data);
  }
  let text = (m.report && inMine(m.report).summary) || words.join(' ').replace(/\s+/g, ' ').replace(/ (?=[.,;:!?)])/g, '').trim();
  if (text.length > 1500) text = `${text.slice(0, 1500).replace(/\S*$/, '')}\u2026 ${W.thread.restThere}`;
  const end = m.error ? errorText(m) : m.stopped === 'length' ? W.errors.length : m.stopped === 'repeat' ? W.thread.repeat : m.stopped ? W.thread.stopped : '';
  if (text || end) say(`${text} ${end}`.trim());
}

// A message that goes on after a tool call belongs to the same answer: no second name.
const goesOn = (m) => { const at = chat?.messages.indexOf(m) ?? -1; return m.role === 'assistant' && chat?.messages[at - 1]?.role === 'tool'; };

/** All messages of the answer that begins with this one: what the model said on the way, the tool calls, and the end. */
function answerOf(first, c = chat) {
  const from = c.messages.indexOf(first);
  let to = from + 1;
  while (c.messages[to]?.role === 'tool' || (c.messages[to]?.role === 'assistant' && c.messages[to - 1].role === 'tool')) to++;
  return from < 0 ? [first] : c.messages.slice(from, to);
}

function errorText(m) {
  const { kind, message: said = '', reason, empty, cut } = m.error;
  if (m.role === 'token') return kind === 'address' ? W.token.failed : m.error.where === 'device' ? W.token.noNetwork : W.token.rpcFailed;
  if (kind === 'rounds') return W.tools.tooMany;
  if (kind === 'library') return libraryError(said);
  if (empty) return W.thread.empty;
  if (cut) return W.errors.cut;
  if (reason === 'long') return W.errors.long;
  if (reason) return B[reason] || said;
  if (kind === 'limit' && !reason && isFreeOnline(m.model)) return freeDay(m) ? W.errors.freeDay : m.error.until ? explain(m.error) : W.errors.freeNow;
  const detail = /It said: (.+)$/.exec(said)?.[1]; // the server's own words, already cleaned by llm.js
  return explain(m.error) + (detail ? ` “${detail}”` : '');
}

// A free model at OpenRouter that refuses: for a day, which counts for all free ones there, or for a while.
const freeDay = (m) => isFreeOnline(m.model) && /per[- ]day|daily/i.test(m.error?.message ?? '');
/** What is free too stands beside "Try again", by its name. Nothing changes before the click. */
function freeWay(m) {
  if (m.error?.kind !== 'limit' || m.error.reason || !isFreeOnline(m.model) || !isLast(m)) return null;
  if (freeDay(m)) return button(W.errors.onDevice, async () => { await useDevice(); retry(m); });
  const b = button('', null); b.hidden = true;
  import('./catalogue-view.js').then((x) => x.freeAfter(m.model)).then((next) => {
    if (!next) return;
    b.textContent = W.errors.nextFree(next.short); b.hidden = false;
    b.onclick = () => { useOnline(next.id); retry(m); };
  }).catch((e) => console.warn(e)); // no list, no offer
  return b;
}

const pictures = (m) => (m.images?.length ? [el('div', { className: 'msg-pictures' }, ...m.images.map((p) => el('img', { src: p.url, alt: p.name, width: p.w || undefined, height: p.h || undefined })))] : []);
// What an export of ChatGPT or Claude names and does not hold.
const lostOf = (m) => (m.lost ?? []).map((f) => el('p', { className: 'msg-file is-lost', textContent: W.imported.lost(f.name, f.picture) }));

/** What can be done about an answer that failed: the step that helps most stands first, and is the one that looks like a button. */
function waysOut(m) {
  const again = button(W.thread.retry, () => retry(m)), { kind, reason, at } = m.error ?? {};
  if (!m.error || kind === 'rounds' || kind === 'library') return [again];
  const models = (name) => button(name, openModels), other = button(W.thread.otherModel, () => chooseModel(other, () => retry(m)));
  other.setAttribute('aria-expanded', 'false');
  const list = m.role === 'token' ? [again, button(W.errors.openSettings, () => go('settings'))]
    : kind === 'auth' ? [models(at?.bridge ? W.sidebar.models : W.settings.keyPlaceholder), again, other]
      : reason === 'long' ? [button(W.sidebar.newChat, askNewChat), other, again]
        : ['model', 'denied', 'credit', 'images', 'tools'].includes(kind) || ['memory', 'crash', 'unsupported'].includes(reason) ? [other, again]
          : kind === 'offline' ? [again, models(W.sidebar.models), other] : [again, freeWay(m), other];
  list[0].className = 'btn';
  return list.filter(Boolean);
}

// Builds or refreshes the article of one message.
function paint(m) {
  let node = nodes.get(m);
  if (!node) {
    node = el('article', { className: `msg ${m.role}` });
    nodes.set(m, node);
    if (m.role === 'user') node.append(el('h2', { className: 'sr-only', textContent: W.thread.you }), ...pictures(m), ...(m.files ?? []).map((f) => el('p', { className: 'msg-file', textContent: W.files.chip(f.name, f.parts.length, f.parts[0]?.at ?? '') })), ...lostOf(m), ...(m.library ? [el('p', { className: 'msg-file', textContent: W.library.using(m.library.name) })] : []), el('div', { className: 'msg-body', textContent: m.content }), el('div', { className: 'msg-actions' }));
  }
  if (m.role === 'user') { // the style sheet shows Edit under the last question only
    node.lastChild.replaceChildren(...versionPicker(m), button(W.thread.edit, () => edit(m), 'msg-edit'));
    return node;
  }
  if (m.role === 'summary') return paintSummary(m, node);
  if (m.role === 'launch') return paintLaunch(m, node);
  const busy = run?.msg === m;
  node.setAttribute('aria-busy', String(busy)); // a screen reader waits for the whole answer
  if (m.role === 'tool') {
    if (node.dataset.asking && busy) return node; // the question to the person stays until it is answered
    const first = versionsOf(m);
    if (first.work || run?.first === first) { // the call is in the line above the answer. Only a picture stands here
      node.replaceChildren(...(m.images?.length ? [el('div', { className: 'call-pictures' }, ...m.images.map((p) => el('img', { src: p.url, alt: W.tools.picture })))] : []));
      node.hidden = !m.images?.length;
      return node;
    }
    const open = node.querySelector('details')?.open;
    node.replaceChildren(callCard(m, busy));
    if (open && node.querySelector('details')) node.querySelector('details').open = true;
    return node;
  }

  node.dataset.state = busy ? 'busy' : m.ghost ? 'waiting' : m.error ? 'error' : m.stopped ? 'stopped' : '';
  const kids = [];
  if (!goesOn(m)) {
    const small = mark();
    if (busy || run?.first === m) small.classList.add('is-working');
    kids.push(el('div', { className: 'msg-head' }, small,
      el('h2', { className: 'msg-name', textContent: m.role === 'token' ? (m.report?.kind ? W.token.chainTitle : W.token.title) : m.model ? modelName(m.model) : 'Kabto' }),
      m.skill && !m.reviewOf ? el('span', { className: 'msg-skill', textContent: W.composer.using(m.skill.name) }) : null,
      m.how ? el('span', { className: 'msg-skill', textContent: W.thread.how[m.how] }) : null,
      m.learned ? el('span', { className: 'msg-skill', textContent: W.correct.used(m.learned) }) : null,
      m.remembered ? el('span', { className: 'msg-skill', textContent: W.memory.used(m.remembered) }) : null));
  }
  if (m.reviewOf) kids.push(el('p', { className: 'msg-about', textContent: W.check.note() }));

  const work = run?.first === m && run.clock ? run.clock.node : m.work ? workLine(m.work, answerOf(m).filter((o) => o.role === 'tool')) : null;
  if (work) {
    if (node.querySelector(':scope > details.work')?.open && work.localName === 'details') work.open = true;
    kids.push(work);
  }

  if (m.table) kids.push(tableCard(m.table));

  const actions = [];
  let body = null;
  if (m.ghost && !busy) {
    // No model in this browser yet: the choice and the download are right here, under the question.
    if (m.waits && run) {
      kids.push(el('p', { className: 'msg-note', textContent: W.thread.waits(run.chat.title || W.temporary.title) }));
      actions.push(button(W.thread.stopOther, () => run?.ctl.abort()));
    } else if (m.role === 'assistant' && needsDownload()) kids.push(modelPanel({ then: answerIn(chat?.id) }));
    else {
      kids.push(el('p', { className: 'msg-note', textContent: B.kept }));
      actions.push(button(m.role === 'token' ? W.thread.retry : W.first.answerNow, () => retry(m)));
    }
  } else {
    if (m.role === 'token') { if (m.report) kids.push(reportCard(m.report), ...(m.before ? [changesCard(m)] : []), ...(m.holders ? [holdersCard(m.holders)] : []), ...(m.flows ? [flowsCard(m.flows)] : [])); }
    else { // the text that is there already stays: a selection, a scrolled table
      body = node.querySelector(':scope > .msg-body') ?? el('div', { className: 'msg-body' });
      if ((m.library || m.web) && !busy) patch(body, libraryBody(m, markdown)); else writeIn(body, m.content);
      kids.push(body, ...pictures(m), ...lostOf(m));
    }
    if (busy) {
      const what = m.starting ? B.starting : m.role === 'token' ? W.token.reading : m.reviewOf ? W.check.working() : W.thread.thinking();
      if (!m.content && !run.clock) kids.push(el('p', { className: 'msg-note', textContent: what }));
    } else {
      if (m.sources?.length || m.read) kids.push(m.library || m.web ? libraryLine(m) : sourceLine(m));
      if (m.error || m.stopped) kids.push(el('p', { className: 'msg-note', textContent: m.error ? errorText(m) : m.stopped === 'length' ? W.errors.length : m.stopped === 'repeat' ? W.thread.repeat : W.thread.stopped }));
      if (m.words?.length) kids.push(el('p', { className: 'help', textContent: W.library.words(m.words, !m.error) }));
      if (m.without) kids.push(el('p', { className: 'help', textContent: W.library.nothingFits(m.without) }));
      const failed = m.error || (m.stopped && !['length', 'repeat'].includes(m.stopped));
      if (m.missed && isLast(m) && !m.error) kids.push(el('p', { className: 'msg-long' }, el('span', { textContent: W.long.note(m.missed) }), sumButton()));
      if (!m.calls) actions.push(...versionPicker(m));
      if (failed && isLast(m)) actions.push(...libraryWays(m, chat.messages.findLast((o) => o.role === 'user'), () => { chat.library = library(); retry(m); }), ...waysOut(m));
      if (m.role === 'token' && m.report) {
        if (!m.holders && m.report.supply) actions.push(button(W.token.who, (e) => whoHolds(m, e.target)));
        if (!m.report.kind && m.report.supply) actions.push(button(W.token.flows, (e) => whoTrades(m, e.target)));
        actions.push(button(m.report.kind === 'tx' ? W.thread.copy : W.token.copyAddress, (e) => copy(m.report.address, e.target)), m.report.kind && el('a', { href: `${CHAIN.explorer}/${m.report.kind === 'tx' ? 'tx' : 'address'}/${m.report.address}`, target: '_blank', rel: 'noopener noreferrer', textContent: W.token.explorer }), m.report.chainId === CHAIN.id && button(W.token.seal, () => sealReport(m)), button(W.token.ask(), () => input.focus()));
      }
      if (m.role === 'assistant' && m.content && !m.calls) {
        actions.push(button(W.thread.copy, (e) => copy(withSources(m), e.target)));
        if (canRead) actions.push(listenButton(m, () => body));
        if (!failed) {
          const check = button(W.check.action, () => askForCheck(m));
          check.title = W.check.hint();
          actions.push(check);
          if (!m.reviewOf && !chat?.temporary) actions.push(button(W.correct.action, () => correct(m)));
          if (isLast(m)) { const more = button(W.thread.another, () => retry(m)); more.title = W.thread.anotherHint; actions.push(el('span', { className: 'msg-again' }, more, m.reviewOf ? null : waysButton(m))); } // together, also where the row breaks
        }
        if (!chat?.temporary) { const copyChat = button(W.thread.branch, () => branch(m)); copyChat.title = W.thread.branchHint; actions.push(copyChat); }
        if (m.ms) actions.push(el('span', { className: 'msg-took', textContent: W.thread.took(m.ms / 1000, m.tokens, m.about), title: W.thread.tookHint(m.about) })); // an answer from before the line above it
      }
    }
  }
  if (actions.length) kids.push(el('div', { className: 'msg-actions' }, ...actions));
  if (m.next && !busy && isLast(m) && !m.error) kids.push(nextQuestions(m));
  if (body?.parentNode === node) {
    for (const k of [...node.childNodes]) if (k !== body) k.remove();
    body.before(...kids.slice(0, kids.indexOf(body)));
    body.after(...kids.slice(kids.indexOf(body) + 1));
  } else node.replaceChildren(...kids);
  return node;
}

// The Launch page inside this chat, see launch-view.js. It is drawn once the message is on the page.
function paintLaunch(m, node) {
  if (!node.firstChild) node.append(el('div', { className: 'msg-head' }, mark(), el('h2', { className: 'msg-name', textContent: W.launch.title })), el('div', { className: 'launch-here' }));
  import('./launch-view.js').then((L) => { if (node.isConnected && part === 'chat' && isLast(m)) L.showIn(node.lastChild, m.launch); }).catch((e) => { console.error(e); toast(W.app.partFailed, true); });
  return node;
}

// Shorter, longer, simpler, or by another model: a new version of the same answer.
const canRead = 'speechSynthesis' in globalThis && 'SpeechSynthesisUtterance' in globalThis;
let aloudNow = null, aloud = null; // the answer that is read aloud, and aloud.js, loaded at the first press
function quiet() { aloud?.quiet(); }
function listenButton(m, body) {
  const T = W.thread, b = button(aloudNow === m ? T.listenStop : T.listen, async () => {
    if (aloudNow === m) { quiet(); return; }
    const show = (on) => { const now = b.isConnected ? b : document.querySelector(`[data-listen="${CSS.escape(m.id)}"]`); if (now) now.textContent = on ? T.listenStop : T.listen; };
    quiet(); aloudNow = m; show(true);
    const done = (problem) => { if (aloudNow === m) aloudNow = null; show(false); if (problem) toast(problem === 'voice' ? T.listenNone : T.listenFailed, true); };
    try { aloud ??= await import('./aloud.js'); if (aloudNow === m && !await aloud.readAloud(body(), done, document.documentElement.lang)) done(); } catch (e) { console.error(e); done('failed'); }
  });
  b.title = T.listenHint; b.dataset.listen = m.id;
  return b;
}

function waysButton(m) {
  const T = W.thread, b = button('', () => openMenu(b, T.ways, [{ title: T.waysTitle, items: [
    ...Object.keys(T.how).map((how) => ({ name: T.how[how], line: T.howLine[how], act: () => retry(m, { how }) })),
    { name: T.otherModel, line: T.otherLine, act: () => chooseModel(b, () => retry(m)) },
    { name: W.repeat.way, line: W.repeat.wayLine, act: async () => (await part_('./repeat-view.js')).askSheet(chat.messages.slice(0, chat.messages.indexOf(m)).findLast((o) => o.role === 'user')?.content ?? '', app.sealAnswer) },
  ] }]), 'msg-ways');
  b.setAttribute('aria-label', T.ways);
  b.setAttribute('aria-expanded', 'false');
  b.title = T.ways;
  return b;
}
// The model wrote these. A click only fills the box: the person reads the question before it is sent.
const nextQuestions = (m) => el('div', { className: 'msg-next' }, el('p', { className: 'label', textContent: W.thread.next }), ...m.next.map((t) => { const b = button(t, () => { input.value = t; keepDraft(); suggest(t); drawChip(); input.focus(); }, 'btn'); b.title = W.thread.nextHint; return b; }));

// Where the answer comes from: a click shows the passage itself, with the words of the question and the answer marked.
function sourceLine(m) {
  const box = el('div', { className: 'msg-sources' }, ...(m.sources ?? []).map((s) => button(W.files.from(s.file, s.at), () => {
    const words = new Set(keyWords(m.content).concat(keyWords(chat.messages.slice(0, chat.messages.indexOf(m)).findLast((o) => o.role === 'user')?.content ?? '')));
    openSheet({ title: W.files.from(s.file, s.at), line: W.files.sheetLine, body: () => el('p', { className: 'passage' }, ...s.text.split(/([\p{L}\p{N}]+)/u).map((t) => (t && keyWords(t).some((w) => words.has(w)) ? el('mark', { textContent: t }) : t))) });
  }, 'btn')));
  if (m.read && m.read.n < m.read.all) box.append(el('p', { className: 'help', textContent: m.read.found ? W.files.part(m.read.n, m.read.all) : W.files.notFound }));
  return box;
}

// A report keeps codes beside its English text. In another language its words are loaded with the first report, see report-words.js.
let sayReport, reportIn; // undefined: English, or not loaded yet
async function reportWordsHere() {
  if (LANG !== 'en' && !sayReport) try { const x = await import('./report-words.js'); sayReport = await x.reportLanguage(LANG); reportIn = x.reportIn; } catch (e) { console.error(e); } // then it stays English
  return sayReport;
}
const inMine = (r) => (reportIn ? reportIn(sayReport, r) : r);
function reportCard(r) {
  const box = el('div', { className: 'report' }), fill = () => { box.replaceChildren(...reportParts(inMine(r))); };
  fill(); if (LANG !== 'en' && !reportIn) reportWordsHere().then((x) => { if (x) fill(); });
  return box;
}
function reportParts(r) {
  const F = W.token.fields;
  const fact = (name, value) => el('div', {}, el('dt', { textContent: name }), el('dd', { textContent: value ?? W.token.states.unknown }));
  const chain = r.chainId === CHAIN.id ? `${CHAIN.name} (${CHAIN.id})` : r.chainId;
  return [
    el('div', { className: 'report-head' }, el('h3', { textContent: r.name || W.token.unnamed }), r.symbol ? el('span', { className: 'report-symbol', textContent: r.symbol }) : null),
    el('dl', { className: 'report-facts' },
      fact(r.kind === 'tx' ? F.hash : F.address, r.address), fact(F.chain, chain), ...(r.facts ?? [[F.supply, r.supply], [F.decimals, r.decimals], [F.block, r.block?.toLocaleString('en-US')]]).map(([name, value]) => fact(name, value)),
      fact(F.readAt, r.readAt ? new Date(r.readAt).toLocaleString(DATES, { dateStyle: 'medium', timeStyle: 'medium' }) : null)),
    r.summary ? el('p', { className: 'report-summary', textContent: r.summary }) : null,
    el('ul', { className: 'checks' }, ...r.checks.map((c) => {
      const li = el('li', { className: 'check' }, el('span', { className: 'check-title', textContent: c.title }),
        r.kind && c.state === 'note' ? null : el('span', { className: 'check-state', textContent: W.token.states[c.state], title: W.token.stateHints[c.state] }), el('p', { className: 'check-text', textContent: c.text }));
      li.dataset.state = c.state;
      return li;
    })),
    el('p', { className: 'report-foot', textContent: r.kind ? W.token.onlyRead : W.token.advice })].filter(Boolean);
}

let tellHolders = null; // holders.js, loaded when it is needed, with the words of the language
const loadHolders = async () => { const [x, say] = await Promise.all([import('./holders.js'), reportWordsHere()]); tellHolders = (h) => x.tell(h, say); return x; };
/** The largest holders, under the report. The box is filled when the words are there. */
function holdersCard(h) {
  const box = el('div', { className: 'report holders' });
  const fill = () => {
    const t = tellHolders(h), row = ([address, kind, share]) => el('li', { className: 'check' }, el('span', { className: 'check-title', textContent: address }), el('span', { className: 'check-state', textContent: share }), el('p', { className: 'check-text', textContent: kind }));
    box.replaceChildren(el('p', { className: 'report-summary', textContent: t.line }), ...(t.facts.length ? [el('ul', { className: 'holders-facts' }, ...t.facts.map((x) => el('li', { textContent: x })))] : []),
      ...(t.rows.length ? [el('ol', { className: 'checks' }, ...t.rows.map(row))] : []), ...(t.foot ? [el('p', { className: 'report-foot', textContent: t.foot })] : []));
  };
  if (tellHolders) fill(); else loadHolders().then(fill).catch(() => box.remove());
  return box;
}
/** What is different since the last report of this token that is kept here. */
function changesCard(m) {
  const box = el('div', { className: 'report holders changes' });
  Promise.all([import('./token-changes.js'), reportWordsHere()]).then(([{ tellChanges }, say]) => {
    const t = tellChanges(m.before, m.report, m.holders, say);
    box.replaceChildren(el('h4', { className: 'flows-title', textContent: W.token.changes }), el('p', { className: 'report-summary', textContent: t.line }), ...(t.rows.length ? [el('ul', { className: 'checks' }, ...t.rows.map(([title, text]) => el('li', { className: 'check' }, el('span', { className: 'check-title', textContent: title }), el('p', { className: 'check-text', textContent: text }))))] : []),
      ...(t.facts.length ? [el('ul', { className: 'holders-facts' }, ...t.facts.map((x) => el('li', { textContent: x })))] : []), el('p', { className: 'report-foot', textContent: t.foot }));
  }).catch((e) => { console.error(e); box.remove(); });
  return box;
}
const LOAD_FLOWS = () => import('./flows.js');
/** Who bought and who sold, under the report. */
function flowsCard(f) {
  const box = el('div', { className: 'report holders flows' });
  Promise.all([LOAD_FLOWS(), reportWordsHere()]).then(([{ tellFlows }, say]) => {
    const t = tellFlows(f, say), row = ([address, share, text]) => el('li', { className: 'check' }, el('span', { className: 'check-title', textContent: address }), el('span', { className: 'check-state', textContent: share }), el('p', { className: 'check-text', textContent: text }));
    box.replaceChildren(el('p', { className: 'report-summary', textContent: t.line }), ...(t.facts.length ? [el('ul', { className: 'holders-facts' }, ...t.facts.map((x) => el('li', { textContent: x })))] : []),
      ...t.groups.flatMap(([name, rows]) => [el('h4', { className: 'flows-title', textContent: name }), el('ol', { className: 'checks' }, ...rows.map(row))]), ...(t.foot ? [el('p', { className: 'report-foot', textContent: t.foot })] : []));
  }).catch(() => box.remove());
  return box;
}
function whoTrades(m, from) {
  if (counting) { counting.abort(); return; }
  openMenu(from, W.token.flows, [{ title: W.token.flowsWhen, items: [1, 6, 24].map((h) => ({ name: W.token.hours(h), line: h === 24 ? W.token.slow : '', act: () => readTrades(m, h, from) })) }]);
}
async function readTrades(m, hours, from) {
  const c = chat, ctl = counting = new AbortController(), say = (t) => { from.textContent = t; };
  say(W.token.reads(0));
  try {
    m.flows = await (await LOAD_FLOWS()).readFlows(m.report.address, hours, { rpcUrl: store.getSettings().rpcUrl, signal: ctl.signal, told: (part) => say(W.token.reads(Math.min(99, Math.round(part * 100)))) });
    await save(c); if (chat === c) paint(m);
  } catch (e) { say(W.token.flows); if (!ctl.signal.aborted) { console.error(e); toast(navigator.onLine === false ? W.token.noNetwork : W.token.rpcFailed, true); } } finally { counting = null; }
}
async function sealReport(m) {
  try {
    const { reportWords } = await LOAD_FLOWS(), { tell } = m.holders ? await import('./holders.js') : {};
    app.sealWords(reportWords(m.report, { holders: m.holders, flows: m.flows, tellHolders: tell }));
  } catch (e) { console.error(e); toast(W.app.partFailed, true); }
}
let counting = null; // one at a time; a second press stops it
async function whoHolds(m, from) {
  if (counting) { counting.abort(); return; }
  const c = chat, ctl = counting = new AbortController(), say = (t) => { from.textContent = t; };
  say(W.token.counting(0));
  try {
    const x = await loadHolders();
    m.holders = await x.readHolders(m.report.address, { rpcUrl: store.getSettings().rpcUrl, signal: ctl.signal, told: (blocks) => say(W.token.counting(blocks)) });
    await save(c); if (chat === c) paint(m);
  } catch (e) { say(W.token.who); if (!ctl.signal.aborted) { console.error(e); toast(navigator.onLine === false ? W.token.noNetwork : W.token.rpcFailed, true); } } finally { counting = null; }
}

/* ---------- scrolling: follow the answer until the reader scrolls up ---------- */

let follow = true;
let lastTop = 0;
const nearEnd = () => thread.scrollHeight - thread.scrollTop - thread.clientHeight < 48;
thread.addEventListener('scroll', () => {
  if (thread.scrollTop < lastTop - 2) follow = nearEnd();
  else if (nearEnd()) follow = true;
  lastTop = thread.scrollTop;
  drawLatest();
}, { passive: true });
// The way back to the end, once the reader is about a screen away from it.
// The keyboard of a phone, or a message box that grows, takes room from the chat: who reads the end still sees the end.
let roomWas = 0;
new ResizeObserver(() => { const now = thread.clientHeight; if (now && now !== roomWas && part === 'chat') { if (follow) toBottom(); else drawLatest(); } roomWas = now; }).observe(thread);
function drawLatest() { $('latest').hidden = follow || thread.scrollHeight - thread.scrollTop - thread.clientHeight < thread.clientHeight * .6; }
$('latest').onclick = () => { toBottom(true); (byFinger.matches ? thread : input).focus({ preventScroll: true }); };
function toBottom(force) {
  if (force) follow = true;
  if (follow) { thread.scrollTop = thread.scrollHeight; lastTop = thread.scrollTop; }
  drawLatest();
}

/* ---------- asking ---------- */

let storageWarned = false;
// A browser may clear a site when the disk is full, or when nobody came for some days. It is asked once in a visit not to. Firefox
// would show a question for it, so there it stays a button in Settings.
let askedToKeep = false;
function askToKeep() {
  if (askedToKeep || inTauri || /firefox/i.test(navigator.userAgent)) return;
  askedToKeep = true;
  Promise.resolve(navigator.storage?.persist?.()).catch(() => {});
}
// half: the answer that is being written, marked as stopped until the whole one is there.
async function save(c, half = null) {
  if (c.temporary) return;
  try {
    const { persisted, news } = await store.saveChat({ ...c, messages: c.messages.filter((m) => !m.ghost).map((m) => (m === half ? { ...m, stopped: true } : m)) }, { quiet: !!half });
    if (!persisted && !storageWarned) { storageWarned = true; toast(W.errors.storage, true, { name: W.settings.everything.export, act: exportAll }); }
    if (persisted) askToKeep();
    if (news.length) { // another tab wrote in this chat too
      const last = c.messages.at(-1)?.ghost ? c.messages.pop() : null;
      store.weave(c.messages, news);
      if (last) c.messages.push(last);
      if (c === chat) { drawThread(); toBottom(); }
    }
  } catch (e) { console.error(e); toast(W.errors.storage, true, { name: W.settings.everything.export, act: exportAll }); }
  if (!half) await drawChats();
}

/* ---------- the app in another tab ---------- */

let old = false; // the open chat was changed in another tab, and is not read again yet
async function readAgain() {
  if (!old || document.hidden || !chat || chat.temporary || editing || inWork(chat.id)) return;
  old = false;
  const c = chat, last = c.messages.at(-1), n = c.messages.length, found = await store.getChat(c.id);
  if (!found || chat !== c || editing || inWork(c.id) || c.messages.length !== n || c.messages.at(-1) !== last) return; // the next save puts both together
  store.hold(found);
  const at = thread.scrollTop;
  Object.assign(c, found);
  if (last?.ghost) offerAgain();
  drawThread();
  if (follow) toBottom(); else thread.scrollTop = at;
  drawPart();
}

store.onOtherTab(({ type, id }) => {
  if (type === 'delete' || type === 'clear') {
    const isGone = (c) => !!c && !c.temporary && (type === 'clear' || c.id === id);
    later = later.filter((o) => !isGone(o.c));
    if (isGone(run?.chat)) { run.discard = true; stopRun(); }
    if (isGone(chat)) { // what is in the message box stays there
      opening++;
      chat = null;
      editing = null;
      thread.replaceChildren();
      if (part === 'chat') history.replaceState(null, '', location.pathname);
      drawBusy();
      drawFiles();
      drawPart();
      toast(W.toast.deletedElsewhere);
    }
    drawQueue();
  } else if (chat?.id === id) { old = true; readAgain(); }
  if (!document.hidden) drawChats();
});

// The model in use is the same in every tab, so every tab has to say which one it is.
const inUseNow = () => { const { provider, baseUrl, model } = store.getSettings(); return `${provider} ${baseUrl} ${model}`; };
let shownModel = inUseNow();
addEventListener('storage', ({ key }) => {
  if ((!key || key === 'kabto.settings') && inUseNow() !== shownModel) { shownModel = inUseNow(); probe(); app.modelChanged(); }
  if (!key || key.startsWith('kabto.skill')) app.skillsChanged();
  if (!key || key === 'kabto.extensions') drawExtensionCount();
});

function add(m, c = chat) {
  if (c !== chat) { c.messages.push(m); return; }
  const before = chat.messages.at(-1);
  chat.messages.push(m);
  if (before) paint(before); // only the last message offers Retry
  thread.append(paint(m));
  toBottom(true);
}

function dropGhost(c = chat) { if (c?.messages.at(-1)?.ghost) nodes.get(c.messages.pop())?.remove(); }
function drawGhost() { const last = chat?.messages.at(-1); if ((last?.ghost && !run) || last?.role === 'launch') { paint(last); toBottom(); } }

const titleOf = (text) => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > 60 ? `${line.slice(0, 60).replace(/\s+\S*$/, '')}…` : line;
};

let saidOff = false; // that a link is not opened: once is enough
let asIs = ''; // a sentence that was sent to Launch once is a question the next time
async function submit() {
  if (!skills.length && input.value.startsWith('/')) await loadSkills();
  let text = input.value.trim();
  if (reading) { held = text; toast(W.files.reading(reading)); return; } // it goes as soon as the file is read
  const images = attached.filter((f) => f.url), files = attached.filter((f) => f.parts);
  if (!text && attached.length) text = files.length ? W.files.noQuestion : W.files.noQuestionPicture;
  if (!text) return;
  if (launching() && !editing) { // before anything is kept: a seed phrase pasted here is refused there
    input.value = ''; keepDraft();
    return (await import('./launch-view.js')).send(text);
  }
  if (/^\/launch\b/i.test(text) && !editing) {
    if (temporary || chat?.temporary) { toast(W.launch.notTemporary, true); return; }
    const said = (await import('./launch.js')).launchCommand(text);
    if (said) { await startLaunch(said); return; }
  }
  // "Remember that …" keeps a note in this browser. The model hears nothing of it.
  const note = editing || attached.length ? null : memory.asked(text);
  if (note !== null) {
    if (temporary || chat?.temporary) { toast(W.memory.notTemporary, true); return; }
    if (!note) { toast(W.memory.how); return; }
    const kept = memory.remember(store.withoutKey(note));
    if (!kept.ok) { toast(W.memory.refused[kept.why], true); return; }
    input.value = ''; keepDraft();
    toast(!kept.kept ? W.memory.tabOnly : memory.isOn() ? W.memory.kept(kept.note.text) : W.memory.keptOff(kept.note.text), !kept.kept);
    return;
  }
  const slash = slashSkill(text);
  if (slash) {
    skill = slash.hit;
    text = slash.rest.trim();
    if (!text) { input.value = ''; keepDraft(); drawChip(); return; }
  }
  // "Launch $NAME" begins a launch in this chat. One press there makes it an ordinary question.
  if (!skill && !attached.length && !editing && !temporary && !chat?.temporary && text !== asIs && /coin|token|\$[a-z]/i.test(text)) {
    const { wantsLaunch } = await import('./launch.js');
    if (input.value.trim() !== text) return; // sent twice, or typed on meanwhile
    if (wantsLaunch(text)) {
      await startLaunch(text); return;
    }
  }
  const token = findToken(text);
  const waits = !token && needsDownload(); // the question goes in the chat, the model comes next
  if (!token && !waits && !ready()) return;
  if (!token && linksIn(text).length && !saidOff && !ext.isOn('web')) { saidOff = true; toast(W.web.off); }
  if (images.length && !waits && canSee() === false) { toast(W.files.blind(modelName(store.getSettings().model)), true); openModels(); return; }

  suggest(text);
  const used = token ? null : skill || suggested;
  const asked = used ? { skill: { id: used.id, name: used.name, auto: !skill } } : {};
  if (!chat) {
    chat = { id: store.newId(), title: titleOf(text), createdAt: Date.now(), messages: [], ...(nextProject() ? { project: nextProject() } : {}), ...(temporary ? { temporary } : {}) };
    setProject('');
    address();
  }
  chat.skill = skill?.id || '';
  chat.library = library();
  const item = { text, asked, token, files, images, instead: editing, library: chat.library };
  input.value = '';
  suggested = null;
  refused = '';
  keepDraft();
  drawChip();
  drawPart();
  editing = null;
  attached = [];
  drawFiles();
  if (run?.chat === chat) { later.push({ c: chat, item }); drawQueue(); return; } // sent when this answer is finished
  await deliver(chat, item);
}

// A launch as a part of this chat. The model hears nothing of it, and it stays the last message.
async function startLaunch(text) {
  if (waitFirst()) return;
  // The first sentence is kept in the chat and in the launch, and the model reads it later: a seed phrase never gets that far.
  if ((await import('./launch.js')).isSecret(text)) { input.value = ''; keepDraft(); toast(W.launch.seed, true); return; }
  const id = (await import('./launch-view.js')).begin(text);
  chat ??= { id: store.newId(), title: titleOf(text), createdAt: Date.now(), messages: [], ...(nextProject() ? { project: nextProject() } : {}) };
  setProject(''); address();
  input.value = ''; suggested = null; keepDraft(); drawChip();
  dropGhost();
  add(message('user', { content: text }));
  add(message('launch', { launch: id }));
  drawPart(); input.focus();
  await save(chat); drawChats();
}

// Puts a question in its chat and has it answered: now, or after the answer that is being written in another chat.
async function deliver(c, { text, asked, token, files, images, instead, library: shelf }) {
  const waits = !token && needsDownload();
  dropGhost(c);
  let alts = {};
  if (instead && c.messages.includes(instead)) {
    if (c.title === titleOf(instead.content) && c.messages.find((o) => o.role === 'user') === instead) c.title = titleOf(text);
    alts = setAside(c, c.messages.indexOf(instead));
  }
  add(message('user', { content: text, ...asked, ...(files.length ? { files } : {}), ...(images.length ? { images } : {}), ...(shelf && !token ? { library: shelf } : {}), ...alts }), c);
  if (c === chat) drawPart();
  const saved = save(c); // the question is on disk before the answer starts
  if (waits) {
    waiting.add(c.id);
    whenReady(answerIn(c.id));
    add(ghost('assistant', asked), c);
    await saved;
  } else if (run) {
    add(ghost(token ? 'token' : 'assistant', { ...asked, waits: true }), c);
    later.push({ c });
    await saved;
  } else await begin(c, saved, asked, token);
}

// It was a question after all: the launch goes away, and the sentence stands in the message box again.
async function notLaunch(id) {
  if (!launching() || chat.messages.at(-1).launch !== id) return;
  const c = chat, L = await import('./launch-view.js');
  L.stopTalk(); L.drop(id);
  nodes.get(c.messages.pop())?.remove();
  const asked = c.messages.pop(); nodes.get(asked)?.remove();
  if (c.messages.length) await save(c); else { await store.deleteChat(c.id).catch(() => {}); newChat(); }
  drawPart(); drawChats();
  asIs = input.value = asked.content; keepDraft(); input.focus();
}

const begin = (c, saved, asked, token) => (token
  ? work(message('token'), saved, (m, signal) => readAddress(m, token, signal, c), c)
  : answer(saved, asked, c));

// After an answer: the next one that waits. `good` is false when it was stopped or failed. Then a message that was meant to
// follow it goes back in the box: it may not make sense any more.
function next(c, good) {
  if (run) return;
  if (!good) {
    const back = later.filter((o) => o.c === c && o.item);
    if (back.length) {
      later = later.filter((o) => !back.includes(o));
      unsent.set(c.id, [...(unsent.get(c.id) ?? []), ...back.map((o) => o.item)]);
      if (c === chat) { giveBack(c); toast(W.composer.returned); }
    }
  }
  const first = later.shift();
  drawQueue();
  if (!first) { const go = agentWaits; agentWaits = null; go?.(); return; }
  if (first.item) { deliver(first.c, first.item); return; }
  const last = first.c.messages.at(-1), question = first.c.messages.findLast((o) => o.role === 'user');
  if (!last?.ghost || !question) { next(first.c, true); return; }
  dropGhost(first.c);
  begin(first.c, null, question.skill ? { skill: question.skill } : {}, findToken(question.content));
}

// The Agent uses the same model, so one of them works at a time. free resolves with the function that gives the turn back;
// behind is the chat that it waits for. halt() is what "Stop that answer" does to it.
let agentWaits = null;
function agentTurn(title, halt) {
  const take = () => {
    let over;
    const mine = { chat: { id: '', title }, msg: null, ctl: { abort: halt }, done: new Promise((r) => { over = r; }) };
    run = mine;
    return () => { over(); if (run === mine) { run = null; next(null, true); } };
  };
  return run ? { behind: run.chat.title || W.temporary.title, free: new Promise((go) => { agentWaits = () => go(take()); }), leave: () => { agentWaits = null; } } : { free: Promise.resolve(take()), leave() {} };
}

const unsent = new Map(); // chat id -> messages that were not sent because the answer before them failed
function giveBack(c) {
  const list = unsent.get(c.id) ?? [];
  if (!list.length) return;
  unsent.delete(c.id);
  input.value = [...list.map((o) => o.text), input.value].filter((t) => t.trim()).join('\n\n');
  attached = [...list.flatMap((o) => [...o.images, ...o.files]), ...attached];
  keepDraft();
  drawFiles();
}

/** The messages that wait for the answer being written in this chat, above the message box. */
function drawQueue() {
  const C = W.composer;
  $('queue').replaceChildren(...later.filter((o) => o.item && o.c === chat).map((o) => {
    const drop = () => { later = later.filter((x) => x !== o); drawQueue(); keepDraft(); input.focus(); };
    const cross = button('', drop, 'icon-btn cross');
    cross.setAttribute('aria-label', C.removeQueued);
    return el('li', { title: C.queued }, el('span', { className: 'queue-label', textContent: C.next }), el('span', { className: 'queue-text', textContent: o.item.text }),
      button(C.editQueued, () => { unsent.set(chat.id, [o.item]); drop(); giveBack(chat); }, 'btn-text'), cross);
  }));
  $('queue').hidden = !$('queue').children.length;
  keepDraft();
}

// What a finished download does: answers the question it was asked for, if that chat is still open.
const waiting = new Set(); // chats with a question that waits for the model: answered when they are opened again
const answerIn = (id) => Object.assign(() => {
  const last = chat?.messages.at(-1);
  if (!id || chat?.id !== id || !last?.ghost || last.role !== 'assistant' || run) return false;
  waiting.delete(id);
  retry(last);
  return true;
}, { chat: id });

async function readAddress(m, token, signal, chatOf = chat) {
  const from = { rpcUrl: store.getSettings().rpcUrl, signal };
  if (findTx(token)) m.report = await (await import('./xlayer-read.js')).readTransaction(token, from);
  else if (!findAddress(token)) m.report = await (await import('./coin.js')).readCoin(token, { signal });
  else {
    m.report = await (await import('./chain.js')).readToken(token, from);
    if (m.report.checks.some((x) => x.id === 'code' && x.state === 'flag') && !m.report.name) m.report = await (await import('./xlayer-read.js')).readWallet(token, from).catch((e) => { if (signal?.aborted) throw e; return null; }) ?? m.report; // no contract there: then it is a wallet
    if (m.report.supply) try { const { lastBefore } = await import('./token-changes.js'), was = lastBefore([...await store.reportsOf(m.report.address), ...chatOf.messages.filter((o) => o !== m)], m.report); if (was) m.before = was; } catch (e) { console.error(e); } // the report counts without it
  }
  await reportWordsHere(); // before it is shown
  const c = chatOf;
  if (c.messages.length === 2) c.title = titleOf((m.report.kind ? (x) => `${x} ${token.slice(0, 6)}…${token.slice(-4)}` : W.token.titleFor)(inMine(m.report).name || `${token.slice(0, 6)}…${token.slice(-4)}`));
}

/* ---------- files: read here, and only the passages that fit go to the model ---------- */

let attached = [];
let reading = '', held = null; // held: the question that was sent while a file was still being read
let editing = null; // the question that the next message replaces, with everything after it

/** Puts the last question back in the message box. Nothing in the chat changes before it is sent. */
function edit(m) {
  if (launching()) { notLaunch(chat.messages.at(-1).launch); return; }
  if (run?.chat === chat) { toast(W.composer.busy); return; }
  editing = m;
  input.value = m.content;
  attached = [...(m.images ?? []), ...(m.files ?? [])];
  setSkill(m.skill && !m.skill.auto ? m.skill.id : '');
  setLibrary(m.library);
  drawFiles();
  drawChip();
  input.focus();
}
function stopEditing() { editing = null; input.value = ''; attached = []; keepDraft(); drawFiles(); drawChip(); input.focus(); }

function drawFiles() {
  const pen = [];
  if (editing) {
    const cross = button('', stopEditing, 'cross');
    cross.setAttribute('aria-label', W.thread.stopEditing);
    pen.push(el('span', { className: 'chip', id: 'editing' }, el('span', { textContent: W.thread.editing }), cross));
  }
  $('file-chips').replaceChildren(...pen, ...attached.map((f) => {
    const cross = button('', () => { attached = attached.filter((x) => x !== f); drawFiles(); input.focus(); }, 'cross');
    cross.setAttribute('aria-label', W.files.remove(f.name));
    if (f.url) return el('span', { className: 'chip chip-picture', title: W.files.pictureGoes }, el('img', { src: f.url, alt: W.files.picture(f.name) }), cross);
    return el('span', { className: 'chip', title: W.files.goes(attached.length) }, el('span', { textContent: W.files.chip(f.name, f.parts.length, f.parts[0].at) }), cross);
  }), ...(reading ? [el('span', { className: 'chip', textContent: W.files.reading(reading) })] : []));
}

// The chats of ChatGPT or Claude are no document to ask about. True: the file is dealt with.
async function oldChats(f) {
  if (!/\.zip$|^conversations.*\.json$/i.test(f.name)) return false;
  const zip = /\.zip$/i.test(f.name);
  try {
    if (!await (await import('./import-chats.js')).isExport(f)) return false;
    if (!await (await import('./import-view.js')).wanted()) return zip; // a .json file can still be read as text
  } catch (e) { console.error(e); return false; }
  await importAll(f);
  return true;
}

async function attach(files) {
  if (launching()) { (await import('./launch-view.js')).takePicture(files[0]); return; } // the picture of the token
  let broken = false;
  for (const f of files) {
    if (await oldChats(f)) continue;
    const picture = isPicture(f);
    if (picture ? attached.filter((x) => x.url).length >= 4 : attached.filter((x) => x.parts).length >= 5) { toast(picture ? W.files.manyPictures : W.files.many, true); continue; }
    reading = f.name;
    drawFiles();
    try {
      const got = await (picture ? readPicture(f) : readFile(f, { tables: true }));
      attached.push(got);
      if (got.blank > 1 || got.blank * 4 >= got.pages) toast(W.scan.some(got.name, got.blank, got.pages));
    } catch (e) { broken = true; if (e.kind === 'scan') await scan(f); else { if (!(e instanceof FileError)) console.error(e); toast(`${f.name}: ${W.files.errors[e.kind] ?? W.files.errors.broken}`, true); } }
    reading = '';
    drawFiles();
  }
  input.focus();
  const text = held; held = null;
  if (text !== null && !broken && !reading && part === 'chat' && text === input.value.trim()) submit(); // changed since, or a file that could not be read: the person decides
}

// A PDF without text: its pages can go to the model as pictures, when the person wants that.
async function scan(f) {
  const s = store.getSettings(), room = 4 - attached.filter((x) => x.url).length;
  reading = ''; drawFiles();
  if (!room) { toast(`${f.name}: ${W.files.errors.scan} ${W.files.manyPictures}`, true); return; }
  try {
    const pages = await (await import('./scans.js')).offerPages(f, { sees: canSee(), model: modelName(s.model), place: placeOf(s).own || isLocal(s.baseUrl) ? '' : placeOf(s).name, room, choose: openModels });
    attached.push(...pages);
    if (pages.empty?.length) toast(W.scan.left(pages.empty));
  } catch (e) { console.error(e); toast(`${f.name}: ${W.files.errors[e.kind] ?? W.files.errors.broken}`, true); }
}

// The room for a question with files. Services online read much more at once than a model on this device.
const tight = new Map(); // model -> room, after it said that a chat was too long
const modelKey = () => { const { provider, baseUrl, model } = store.getSettings(); return `${provider} ${baseUrl} ${model}`; };
const roomFor = (files = true) => Math.min(tight.get(modelKey()) ?? Infinity,
  letters(mostPrompt()) ?? budget() ?? ({ openrouter: 48_000, huggingface: 48_000, custom: 32_000 }[store.getSettings().provider] ?? (isFixed(store.getSettings().provider) ? 32_000 : files ? 14_000 : 10_000)));

// The files of the whole chat stay open for the next questions, and so do those of its project (`kept`).
function readFiles(c, kept, upTo = c.messages.length) {
  const said = c.messages.slice(0, upTo).filter((o) => o.role === 'user'), question = said.at(-1);
  return question ? readAlong(question, said.flatMap((o) => o.files ?? []), kept, Math.floor(roomFor() * 0.6), said.at(-2)?.content) : null;
}

/** The language to name to the model: the one of the settings, or that of the question. '' when the model has to see for itself. */
function languageOf(c, use, upTo = c.messages.length) {
  const said = c.messages.slice(0, upTo).filter((o) => o.role === 'user');
  return answerLanguage() || (/translat/i.test(`${use?.id} ${use?.name}`) ? '' : languageFor(said.at(-1)?.content ?? '', said.at(-2)?.content ?? ''));
}

/* ---------- one question: answers, tool calls, answers ---------- */

// closing: a line under the question for this answer only, such as "at most 40 words".
const answer = (saved, more = {}, chatOf = chat, alts = {}, closing = '') => work(message('assistant', { model: store.getSettings().model, ...more, ...alts }), saved, async (m, signal, c, mine) => {
  const use = more.skill && await getSkill(more.skill.id);
  const until = c.messages.slice(0, c.messages.findLastIndex((o) => o.role === 'user') + 1);
  ext.startQuestion(c.id, { files: until.flatMap((o) => (o.role === 'user' && o.files) || []) });
  const { clock } = mine;
  if (canUseTools() !== false) {
    if (ext.listExtensions().some((x) => x.enabled && !x.builtIn)) clock.now('connect');
    const [bad] = await ext.prepare({ signal }); // an extension that is down does not stop the question
    if (bad) toast(`${bad.name}: ${problem(Object.assign(new ext.ExtensionError(bad.kind, bad.message)))}`, true);
  }
  // Corrections of earlier answers to the same question.
  const known = recall(c.messages.findLast((o) => o.role === 'user')?.content ?? '');
  if (known.length) { m.learned = known.length; if (run?.msg === m) paint(m); }
  // The notes kept in this browser, in what is left of the quarter of the room that notes may take. A temporary chat does not read them.
  const fixes = asText(known), question = c.messages.findLast((o) => o.role === 'user')?.content ?? '';
  const notesIn = (room) => {
    const mine = c.temporary ? { text: '', n: 0 } : memory.chosen(question, Math.floor(room / 4) - fixes.length - 2);
    if ((m.remembered ?? 0) !== mine.n) { if (mine.n) m.remembered = mine.n; else delete m.remembered; if (run?.msg === m) paint(m); }
    return [fixes, mine.text].filter(Boolean).join('\n\n');
  };
  const kept = await filesOf(c.project), project = projectOf(c.project), along = (q, room, before) => fitting(kept, q, room, before);
  const read = async () => { // a question to the library brings its own passages
    const ref = c.messages.findLast((o) => o.role === 'user')?.library;
    if (ref) clock.now('library', { name: ref.name });
    shelf = await readLibrary(c, roomFor(true), along, async (question, langs) => { if (!hints) { clock.text(W.library.wording); hints = await searchWords(question, langs, signal); } return hints; });
    if (shelf?.without) { m.without = shelf.without; shelf = null; }
    if (!ref && (kept.length || c.messages.some((o) => o.role === 'user' && o.files?.length))) clock.now('files');
    files = shelf ?? readFiles(c, kept);
    if (files) clock.note({ n: shelf ? shelf.message.sources.length : files.passages.length });
  };
  let shelf = null, files = null, hints = null;
  delete m.words;
  await read();
  if (files || c.messages.some((o) => o.role === 'user' && o.images?.length)) ext.heardFile(); // "Allow for this chat" asks again
  webQuestion(c, { before: shelf?.message.sources, room: roomFor(!!files) });
  // A model that may not know tools gets the answer to a simple question about a table worked out.
  delete m.table;
  const worked = canUseTools() !== true && ext.isOn('tables') && until.some((o) => o.files?.some((f) => f.tables?.length)) ? (await askTables())?.answerFrom(until) ?? null : null;
  if (worked) { m.table = worked; if (run?.msg === m) paint(m); }
  const about = store.getAbout();
  let calls = 0;
  let now = m;
  for (let round = 1; ; round++) {
    const tools = canUseTools() === false ? [] : ext.toolsForModel();
    const history = withoutNumbers(c.messages.filter((o) => o !== now && !o.ghost));
    const way = wayOf(store.getSettings(), { tools: tools.length > 0 }), language = languageOf(c, use);
    const fit = () => fitMessages({ tier: way.tier, project, closing, next: local.get('kabto.next') === 'on', skill: use || undefined, about: about.on ? about.text : '', notes: notesIn(roomFor(!!files)), language, history: withTable(files ? files.put(history, way.tier !== 'large') : history, worked), tools, budgetChars: roomFor(!!files), pictures: canSee() === false ? 0 : 4 });
    if (shelf) Object.assign(now, shelf.message);
    let asked = round === 1 && !tools.length ? ext.callsForLinks(c) : null; // a model without tools: Kabto reads the links by itself
    for (let got = asked ? null : fit(); !asked;) {
      try {
        asked = await speak(now, got.messages, signal, { ...way, wish: wish(), tools, clock, question: c.messages.findLast((o) => o.role === 'user')?.content, roles: !!use });
        now.missed = got.missed;
        break;
      } catch (e) { // too long for this model: send less of what came before, as long as there is something to leave out
        const size = JSON.stringify(got.messages).length;
        if (e?.reason !== 'long' || now.content) throw e;
        const was = tight.get(modelKey());
        tight.set(modelKey(), Math.floor(Math.min(roomFor(!!files), size) * 0.6));
        await read();
        if (shelf) Object.assign(now, shelf.message);
        got = fit();
        if (JSON.stringify(got.messages).length >= size) { if (was) tight.set(modelKey(), was); else tight.delete(modelKey()); throw e; }
      }
    }
    if (shelf && asked) { delete now.sources; delete now.read; } // not an answer yet
    if (files && !shelf && !asked) {
      now.sources = sources(files.passages, files.question.content, now.content);
      now.read = { n: files.passages.length, all: files.all, found: files.found };
    }
    if (!asked) { addWeb(now); return; }
    now.missed = 0;
    now.calls = asked.calls;
    if (asked.keep) now.keep = asked.keep;
    let over = false;
    for (const call of asked.calls) {
      over ||= ++calls > MAX_CALLS || round >= MAX_ROUNDS;
      await oneCall(mine, c, call, signal, over);
    }
    if (over) throw new LlmError('rounds', W.tools.tooMany);
    now = message('assistant', { model: m.model });
    turn(mine, now);
  }
}, chatOf);

// Other search words for a question that finds little in the library. The model gets the question, and nothing of the documents.
// Without an answer the plain search counts alone.
async function searchWords(question, langs, signal) {
  const { prompt, readWords } = await import('./search-words.js'), { provider, baseUrl, model } = store.getSettings(), late = new AbortController(), stop = () => late.abort(), timer = setTimeout(stop, 45_000);
  signal.addEventListener('abort', stop, { once: true });
  let said = '';
  try {
    for await (const e of converse({ provider, baseUrl, key: store.getKey({ provider, baseUrl }), model, messages: prompt(question, langs), sampling: wayOf(store.getSettings()).sampling, wish: wish(), signal: late.signal })) {
      if (e.type === 'thought') said = ''; else if (e.type === 'text') said += e.text;
      if (said.length > 4000) { stop(); break; }
    }
  } catch (e) { signal.throwIfAborted(); if (!isAbort(e)) console.warn(e); } finally { clearTimeout(timer); signal.removeEventListener('abort', stop); }
  signal.throwIfAborted();
  return readWords(said, question);
}

let tablesAsk = null; // tables-ask.js, loaded with the first table
const askTables = async () => { try { tablesAsk ??= await part_('./tables-ask.js'); } catch (e) { console.error(e); } return tablesAsk; };
// Puts what Kabto worked out on a table under the last question.
function withTable(history, R) {
  const at = R && tablesAsk ? history.findLastIndex((o) => o.role === 'user') : -1;
  return at < 0 ? history : history.with(at, { ...history[at], question: history[at].question ?? history[at].content, content: `${history[at].content}\n\n${ext.outside(tablesAsk.forModel(R))}` });
}

// The run goes on with another message: the one before is finished.
function turn(mine, m) {
  const before = mine.msg;
  mine.msg = m;
  if (chat !== mine.chat) { mine.chat.messages.push(m); return; }
  if (before.role === 'assistant' && !before.content && before.calls && nodes.get(before) && goesOn(before)) nodes.get(before).hidden = true;
  add(m);
  paint(before);
}

async function oneCall(mine, c, call, signal, over) {
  const m = message('tool', { callId: call.id, name: call.name, call: null, isError: true, state: 'waiting' });
  let d = null;
  if (!call.error) d = ext.describeCall(call);
  m.call = d ? callFacts(d) : { extension: '', host: '', tool: call.name, builtIn: false, data: '' };
  turn(mine, m);
  const using = () => mine.clock.now('tool', { text: W.tools.running(m.call.builtIn ? m.call.extension : m.call.tool || m.name) });
  if (!d?.needsApproval || d.problem || over) using();
  if (!d || d.problem || over) {
    m.state = 'broken';
    m.content = over ? W.tools.tooMany : call.error || d?.problem || W.tools.broken;
    return;
  }
  if (d.needsApproval) {
    const node = nodes.get(m) ?? paint(m);
    node.dataset.asking = 'yes';
    node.hidden = false;
    mine.clock.now('ask');
    let said;
    mine.asks = true;
    if (c !== chat) { toast(W.tools.asksIn(c.title || W.temporary.title)); drawChats(); }
    const asking = askCall(node, m.call, signal);
    try { said = await asking; } finally { delete node.dataset.asking; mine.asks = false; using(); }
    if (document.activeElement === body) input.focus({ preventScroll: true });
    if (said === 'deny') {
      m.state = 'denied';
      m.content = W.tools.deniedForModel;
      return;
    }
    ext.approve(d, { forChat: said === 'chat' });
    paint(m);
    toBottom();
  }
  try {
    let last = 0;
    const going = ext.runCall(call, { signal, onProgress(p) { // a busy server must not keep the page busy
      if (Date.now() - last < 200) return;
      last = Date.now();
      mine.clock.text([W.tools.running(m.call.builtIn ? m.call.extension : m.call.tool || m.name), W.tools.progress(p.part, p.text)].filter(Boolean).join(': '));
    } });
    if (d.id === 'web') webPanel().then((w) => w.watch(c, d.web, going)).catch(console.error);
    const got = await going;
    if (got.web?.sources) m.page = got.web.url;
    m.content = String(got.text ?? '');
    if (got.images) m.images = got.images;
    m.isError = !!got.isError;
  } catch (e) {
    if (isAbort(e)) throw e;
    if (!(e instanceof ext.ExtensionError)) console.error(e);
    m.content = e instanceof ext.ExtensionError ? e.message : W.extensions.errors.unknown;
  }
  m.state = 'done';
}

// Streams one answer into its message. Resolves with the tool calls it asks for, if any. What the model should have kept for
// itself is taken out while it comes, and an answer that goes round in a circle is stopped: see answers.js.
async function speak(m, messages, signal, { tools = [], clock = null, tier = 'large', sampling = null, wish = null, question = '', roles = false } = {}) {
  const { provider, baseUrl, model } = store.getSettings();
  m.starting = provider === 'browser' && !isStarted(model);
  if (m.starting && run?.msg === m) paint(m);
  clock?.now(m.starting ? 'start' : 'think', m.reviewOf && !m.starting ? { text: W.check.working() } : {});
  const quit = new AbortController(), stop = () => quit.abort(), system = messages[0]?.role === 'system' ? messages[0].content : '';
  if (signal.aborted) stop(); else signal.addEventListener('abort', stop, { once: true });
  let raw = '', timer = 0, cost = 0, asked = null, end = ''; // end: why it was stopped here: 'turn', 'repeat' or 'length'
  const look = (final) => {
    const t = tidy(raw, { final, system, question, tier, roles }), at = end === 'turn' ? -1 : loopAt(t.text, question);
    m.content = at < 0 ? t.text : cutAt(t.text, at);
    if (t.next.length) m.next = t.next;
    if (!end) end = at >= 0 ? 'repeat' : t.over ? 'turn' : t.text.length > Math.max(longest(tier), (wish?.max_tokens ?? 0) * 8) ? 'length' : '';
    if (end && !final) stop();
  };
  let kept = performance.now(), every = 1000; // when the half answer was last put on disk
  const flush = () => {
    timer = 0;
    const t = performance.now();
    look(false);
    if (run?.msg === m && run.chat === chat && m.content) { // another chat is open: this one is drawn when it opens again
      const node = nodes.get(m);
      node.querySelector('.msg-note')?.remove();
      writeIn(node.querySelector('.msg-body'), m.content);
      toBottom();
    }
    cost = performance.now() - t;
  };
  let counted = 0;
  try {
    try {
      for await (const e of converse({ provider, baseUrl, key: store.getKey({ provider, baseUrl }), model, messages, tools, sampling, wish, signal: quit.signal })) {
        if (e.type === 'tool_calls') { asked = e; continue; }
        if (e.type === 'usage') { counted = e.tokens; continue; }
        if (e.type === 'thought') { raw = ''; clock?.now('think'); continue; } // what came before was reasoning
        if (!raw) setTimeout(() => { if (!m.content) flush(); });
        if (e.text) clock?.now('write');
        raw += e.text;
        timer ||= setTimeout(flush, Math.max(60, cost * 5)); // long answers redraw less often
        if (m.content && performance.now() - kept > every && run?.msg === m && m.role === 'assistant') { // a page can end at any moment
          kept = Infinity;
          const t = performance.now();
          save(run.chat, m).then(() => { kept = performance.now(); every = Math.max(2000, (kept - t) * 30); });
        }
      }
    } catch (e) { if (!end || signal.aborted || !isAbort(e)) throw e; }
    look(true);
    if (provider === 'browser') setStarted(model);
    setConnection('ok');
    if (!asked && !m.content) throw Object.assign(new LlmError('bad', 'The model reasoned but wrote no answer. Try again.'), { empty: true });
    if (!asked && ['repeat', 'length'].includes(end)) m.stopped = end;
    if (!asked && m.content) setTimeout(offerInstall, 1200);
    return asked;
  } catch (e) {
    if (raw) look(true);
    delete m.next;
    if (e instanceof LlmError) {
      e.at = placeOf({ provider, baseUrl });
      if (provider === 'browser') setStarted(e.reason === 'length' || e.reason === 'long' ? model : '');
      if (e.kind === 'offline' && !m.content) setConnection('offline');
      if (e.kind === 'auth') setConnection('key');
      m.cut = ['offline', 'bad'].includes(e.kind) && !!m.content;
    }
    throw e;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
    delete m.starting;
    clock?.count(counted || Math.ceil(raw.length / 4), !counted); // about 4 characters to a token, when nobody counted
  }
}

// Runs one job for one message: busy state, Stop, errors and saving are the same for every kind.
function work(first, saved, job, c = chat, place = add) {
  const mine = { ctl: new AbortController(), chat: c, msg: first, first, clock: first.role === 'assistant' ? startWork() : null, discard: false };
  mine.clock?.now('think', first.reviewOf ? { text: W.check.working() } : {});
  let good = false;
  run = mine;
  live.set(c.id, c);
  drawBusy();
  drawChats();
  place(first, c);
  if (c === chat && part === 'chat') say(first.reviewOf ? W.check.working() : W.thread.thinking());
  mine.done = (async () => {
    try {
      await saved;
      mine.ctl.signal.throwIfAborted();
      await job(first, mine.ctl.signal, mine.chat, mine);
      good = !mine.failed;
    } catch (e) {
      const m = mine.msg;
      if (e.kind === 'rounds') { // said under the last call
        const end = message('assistant', { model: first.model, error: { kind: 'rounds' } });
        turn(mine, end);
      } else if (isAbort(e)) {
        m.stopped = true;
        if (m.role === 'tool') { m.state = 'stopped'; m.isError = true; m.content = W.tools.stopped; }
      } else if (e.reason === 'length' && m.content) { m.stopped = 'length'; good = true; } // a good answer, only cut
      else if (e.reason === 'missing') { store.saveSettings({ model: '' }); setConnection('none'); toast(B.gone, true); if (!m.alts) m.ghost = true; else m.error = { kind: 'model' }; } // the browser deleted the files
      else if (e instanceof LlmError || e?.name === 'ChainError') Object.assign(m, { error: { kind: e.kind, message: e.message, reason: e.reason, empty: !!e.empty, cut: !!m.cut, until: e.until, where: e.where ?? (e.name === 'ChainError' && navigator.onLine === false ? 'device' : undefined), at: e.at } }, e.words?.length ? { words: e.words } : {});
      else { m.error = { kind: 'unknown' }; console.error(e); }
      // Stopped at a tool call: one line under it says so and offers Retry.
      if (m.role === 'tool' && !m.ghost && e.kind !== 'rounds') turn(mine, message('assistant', { model: first.model, ...(m.stopped ? { stopped: true } : { error: m.error }) }));
    }
    delete mine.msg.cut;
    const took = mine.clock?.end({ stopped: mine.msg.stopped === true });
    if (took && !first.ghost && (!mine.msg.error || took.steps.some((s) => !['think', 'write', 'start'].includes(s.k)))) first.work = took;
    const kept = mine.discard ? null : save(mine.chat); mine.over = true;
    if (kept) await Promise.race([kept, new Promise((r) => setTimeout(r, 500))]); // on disk before it counts as finished: the page can be closed right then
    if (run === mine) idle();
    if (chat === mine.chat) {
      if (first !== mine.msg) mine.chat.messages.slice(mine.chat.messages.indexOf(first)).forEach(paint);
      const before = mine.chat.messages.at(-2);
      if (before && before.role !== 'user') paint(before);
      paint(mine.msg);
      if (first.role === 'summary') paint(chat.messages.at(-1)); // its offer of a summary is over
      toBottom();
      drawPart();
      if (part === 'chat' && !mine.discard) sayEnd(mine.msg);
    }
    if (!mine.discard) {
      if (mine.chat !== chat && !mine.chat.temporary) { fresh.add(mine.chat.id); say(`${mine.chat.title}, ${W.sidebar.fresh}`); }
      await kept;
    }
    if (run?.chat !== mine.chat) live.delete(mine.chat.id);
    drawChats(); // the list was drawn while this was being saved: the mark of a running answer goes away now
    readAgain();
    if (!mine.discard) next(mine.chat, good);
    else next(mine.chat, true);
  })();
  return mine.done;
}

// Send becomes Stop only in the chat where the answer is written.
function drawBusy() {
  if (run?.chat === chat && run) body.dataset.busy = '';
  else delete body.dataset.busy;
}

function idle() {
  const at = document.activeElement;
  run = null;
  drawBusy();
  if (part === 'chat' && !byFinger.matches && (!at || at === body || at === $('stop')) && !document.querySelector('dialog[open]')) input.focus({ preventScroll: true });
}

function stopRun() {
  const r = run;
  if (!r) return undefined;
  idle();
  r.ctl.abort();
  return r.done;
}

const waitFirst = () => { // only one answer is written at a time
  if (run) toast(run.chat === chat ? W.composer.busy : W.thread.otherBusy(run.chat.title || W.temporary.title));
  return !!run;
};

function retry(m, { how = '' } = {}) {
  if (!isLast(m) || waitFirst()) return;
  const waits = m.role !== 'token' && needsDownload();
  if (m.role !== 'token' && !waits && !ready()) return;
  if (waits && !m.ghost && worth([m])) { ready(() => retry(m, { how })); return; } // there is an answer to keep, and no model to write another one
  let from = chat.messages.length - 1;
  if (!m.reviewOf) while (from > 0 && chat.messages[from - 1].role !== 'user') from--; // the tool calls of that try go with it
  const c = chat, before = c.messages.slice(from).filter((o) => o.role === 'assistant').map((o) => o.content).join(' '), alts = setAside(c, from);
  const question = chat.messages.findLast((o) => o.role === 'user');
  const asked = { ...(question?.skill ? { skill: question.skill } : {}), ...(how ? { how } : {}) };
  if (waits) add(ghost('assistant', m.reviewOf ? { reviewOf: m.reviewOf } : asked));
  else if (m.role === 'token') work(message('token', alts), null, (n, signal) => readAddress(n, findToken(question?.content), signal, c));
  else if (m.reviewOf) review(m.reviewOf, alts);
  else answer(null, asked, c, alts, another(how, before));
}

/* ---------- versions: a new answer, or an edited question, keeps the one before ---------- */

// Is there something to come back to? A question always is. A try that failed or was stopped before its first word is not.
const worth = (tail) => tail[0]?.role === 'user' || tail.some((o) => (o.role === 'assistant' && o.content) || o.report);

/** Takes the chat from this place on out of it. Gives {alts} for the message that comes instead, or {} with nothing to keep. */
function setAside(c, from) {
  const tail = c.messages.splice(from);
  for (const o of tail) nodes.get(o)?.remove();
  const kept = tail.filter((o) => !o.ghost);
  const { at = 0, all = [null] } = tail[0]?.alts ?? {};
  if (tail[0]) delete tail[0].alts;
  if (!worth(kept)) return all.length > 1 ? { alts: { at, all } } : {}; // its place is free
  return { alts: { at: all.length, all: [...all.map((o, i) => (i === at ? kept : o)), null] } };
}

// The message that holds the versions of this one: an answer that used tools begins with its first call.
function versionsOf(m) {
  if (m.role === 'user' || m.reviewOf || !chat) return m;
  let i = chat.messages.indexOf(m);
  while (i > 0 && (chat.messages[i - 1].role === 'tool' || chat.messages[i - 1].calls)) i--;
  return chat.messages[i] ?? m;
}

function versionPicker(m) {
  const first = versionsOf(m);
  if (!first.alts) return [];
  const { at, all } = first.alts;
  const step = (by, label, name) => {
    const b = button('', () => showVersion(first, at + by, name), `msg-step ${name}`);
    b.setAttribute('aria-label', label);
    b.disabled = !(at + by in all);
    return b;
  };
  return [el('span', { className: 'msg-versions' }, step(-1, W.thread.before, 'step-back'), el('span', { textContent: W.thread.version(at + 1, all.length) }), step(1, W.thread.after, 'step-on'))];
}

function showVersion(first, to, name) {
  if (run?.chat === chat) { toast(W.composer.busy); return; }
  const from = chat.messages.indexOf(first), { at, all } = first.alts;
  if (from < 0 || !all[to]) return;
  dropGhost();
  delete first.alts;
  const tail = chat.messages.splice(from);
  for (const o of tail) nodes.get(o)?.remove();
  const shownNow = all[to];
  shownNow[0].alts = { at: to, all: all.map((o, i) => (i === at ? tail : i === to ? null : o)) };
  chat.messages.push(...shownNow);
  offerAgain();
  if (editing) stopEditing();
  thread.append(...chat.messages.slice(from).map(paint));
  const near = [...thread.querySelectorAll(`.${name}`)].find((b) => chat.messages.slice(from).some((o) => nodes.get(o)?.contains(b)));
  (near?.disabled ? near.parentElement.querySelector('button:not(:disabled)') : near)?.focus({ preventScroll: true });
  save(chat);
}

/** The chat up to this message, as a new chat. */
async function branch(m) {
  const from = chat, at = from.messages.indexOf(m);
  if (at < 0) return;
  const messages = structuredClone(from.messages.slice(0, at + 1).filter((o) => !o.ghost).map(({ alts, ...o }) => o));
  const n = /^(.*) \((\d+)\)$/s.exec(from.title);
  const copyOf = { id: store.newId(), title: n ? `${n[1]} (${+n[2] + 1})` : `${from.title} (2)`, skill: from.skill, ...(from.project ? { project: from.project } : {}), createdAt: Date.now(), messages, ...(from.pages ? { pages: structuredClone(from.pages) } : {}) };
  try {
    await save(copyOf);
    await openChat(copyOf.id);
    toast(W.thread.branched);
  } catch (e) { console.error(e); toast(W.errors.unknown, true); }
}

/* ---------- a chat that is too long for the model: go on with a summary ---------- */

function sumButton() {
  const b = button(W.long.action, summarize, 'btn');
  b.title = W.long.hint;
  return b;
}

// The model reads what came before the last question, part by part, and writes one summary. It stands in the chat above that
// question, and buildMessages() starts there from now on.
function summarize() {
  if (waitFirst()) return;
  if (!ready(summarize)) return;
  const c = chat, before = c.messages.findLastIndex((o) => o.role === 'user');
  const old = c.messages.slice(0, before).findLastIndex((o) => o.role === 'summary');
  const part = c.messages.slice(Math.max(0, old), before).filter((o) => o.role !== 'tool');
  if (!part.length) return;
  const n = c.messages.slice(0, before).filter((o) => o.role === 'user' || (o.role !== 'summary' && o.role !== 'tool' && !o.calls)).length;
  const most = Math.max(1500, Math.floor(roomFor(false) * 0.5)), chunks = [''];
  for (const o of part) {
    const text = o.role === 'summary' ? `${W.long.so}\n${o.content}` : `${o.role === 'user' ? 'User' : o.role === 'token' ? (o.report?.kind ? W.token.chainTitle : W.token.title) : 'Assistant'}: ${o.content || o.report?.summary || ''}`;
    for (let at = 0; at < text.length; at += most) {
      const piece = text.slice(at, at + most);
      if (chunks.at(-1).length + piece.length > most && chunks.at(-1)) chunks.push('');
      chunks[chunks.length - 1] += `${piece}\n\n`;
    }
  }
  const S = W.long, question = c.messages[before], way = wayOf(store.getSettings()), short = summaryRules(way.tier, languageOf(c, null)) ?? S;
  const place = (m) => { c.messages.splice(before, 0, m); nodes.get(question).before(paint(m)); nodes.get(m).scrollIntoView({ block: 'center' }); };
  work(message('summary', { n }), null, async (m, signal, _, mine) => {
    try {
      let sum = '';
      for (const [i, text] of chunks.entries()) {
        m.content = '';
        m.step = [i + 1, chunks.length];
        paint(m);
        await speak(m, [{ role: 'system', content: short.system }, { role: 'user', content: `${sum ? `${S.so}\n${sum}\n\n` : ''}${S.part}\n<conversation>\n${text.trim()}\n</conversation>\n\n${short.prompt}` }], signal, { ...way, roles: true });
        delete m.stopped;
        sum = m.content.trim().slice(0, Math.floor(most / 2));
      }
      if (!sum) throw new Error('empty');
      m.content = sum;
      for (const o of c.messages) delete o.missed;
      toast(S.done);
    } catch (e) { // nothing half-written stays
      mine.failed = true;
      c.messages.splice(c.messages.indexOf(m), 1);
      nodes.get(m)?.remove();
      if (!isAbort(e)) { console.error(e); toast(S.failed, true); }
    } finally { delete m.step; }
  }, c, place);
}

function paintSummary(m, node) {
  const S = W.long, busy = run?.msg === m;
  node.setAttribute('aria-busy', String(busy));
  if (busy) {
    const small = mark();
    small.classList.add('is-working');
    node.replaceChildren(el('div', { className: 'msg-head' }, small, el('span', { className: 'msg-name', textContent: S.working(...(m.step ?? [1, 1])) })), el('div', { className: 'msg-body' }));
    return node;
  }
  const again = async () => { await save(chat); node.querySelector('details').open = true; };
  const fix = async () => {
    const text = el('textarea', { rows: 12, value: m.content, maxLength: 8000 });
    const said = await openSheet({ title: S.edit, line: S.line, focus: () => text, body: (box) => el('div', {}, field(S.title(m.n), text), el('div', { className: 'get-row' }, button(S.save, () => { if (text.value.trim()) box.close('yes'); else text.focus(); }, 'btn btn-main'))) });
    if (said === 'yes') { m.content = text.value.trim(); delete m.later; paint(m); again(); }
  };
  const gone = () => { if (waitFirst()) return; chat.messages.splice(chat.messages.indexOf(m), 1); node.remove(); save(chat); };
  node.replaceChildren(el('details', { className: 'sum-box' }, el('summary', { textContent: S.title(m.n) }), el('p', { className: 'help', textContent: S.line }),
    el('div', { className: 'msg-body' }, markdown(m.content)), el('div', { className: 'msg-actions' }, button(S.edit, fix), button(S.remove, gone))));
  return node;
}

/* ---------- a temporary chat ---------- */

let temporary = false; // the next chat is not saved

function drawTemporary() {
  const T = W.temporary, on = chat ? !!chat.temporary : temporary, box = $('temporary');
  body.toggleAttribute('data-temporary', on && part === 'chat');
  $('home-note').textContent = on ? T.line : '';
  $('private-on').checked = on;
  box.hidden = part !== 'chat' || !chat || !on;
  box.textContent = T.keep;
  box.title = T.keepHint;
}

// The switch beside "New chat" says what the new chat will be. In an empty chat it changes that one, and what was written stays.
$('private-on').onchange = async (e) => {
  const on = e.target.checked;
  if (chat) { if (await leave()) newChat({ secret: on }); else { e.target.checked = !on; go('chat'); } return; }
  temporary = on;
  keepDraft();
  go('chat');
};

$('temporary').onclick = async () => {
  delete chat.temporary;
  temporary = false;
  address();
  drawPart();
  chat.messages.forEach(paint);
  await save(chat);
  toast(W.temporary.kept);
};

/* ---------- check this answer: the same model reads it again ---------- */

function askForCheck(m) {
  if (waitFirst()) return;
  if (needsDownload()) { dropGhost(); add(ghost('assistant', { reviewOf: m.id })); return; }
  if (!ready()) return;
  dropGhost();
  review(m.id);
}

async function review(targetId, alts = {}) {
  const at = chat.messages.findIndex((o) => o.id === targetId), c = chat;
  if (at < 0) return;
  const kept = await filesOf(c.project); // a moment: nothing else may have begun meanwhile
  if (c === chat && versionsOf(chat.messages[at])?.table) await askTables();
  if (c !== chat || run) return;
  const files = sameLibrary(chat, at) ?? readFiles(chat, kept, at), way = wayOf(store.getSettings()), language = languageOf(chat, null, at);
  const history = [...withTable(files ? files.put(chat.messages.slice(0, at + 1), way.tier !== 'large') : chat.messages.slice(0, at + 1), versionsOf(chat.messages[at]).table), message('user', { content: W.check.prompt() })];
  // The answer has to fit whole, or half of it would be judged.
  const budgetChars = files ? roomFor() : budget() ?? Math.min(24_000, tight.get(modelKey()) ?? 24_000, Math.max(10_000, chat.messages[at].content.length + 5000));
  work(message('assistant', { model: store.getSettings().model, reviewOf: targetId, ...alts }), null, async (m, signal, _, mine) => {
    await speak(m, fitMessages({ tier: way.tier, language, project: projectOf(c.project), history, budgetChars, pictures: canSee() === false ? 0 : 4 }).messages, signal, { ...way, clock: mine.clock, question: W.check.prompt(), roles: true });
  });
}

/* ---------- correct an answer: the next time, the model reads the correction first ---------- */

async function correct(m) {
  const at = chat.messages.indexOf(m);
  const ask = chat.messages.slice(0, at).findLast((o) => o.role === 'user')?.content ?? '';
  const right = el('textarea', { rows: 5, maxLength: 2000 });
  const said = await openSheet({
    title: W.correct.title, line: W.correct.line, focus: () => right,
    body: (box) => el('div', {}, el('p', { className: 'label', textContent: W.correct.question }), el('p', { className: 'asked', textContent: ask.slice(0, 300) }), field(W.correct.answer, right),
      el('div', { className: 'get-row' }, button(W.correct.save, () => { if (right.value.trim()) box.close('yes'); else right.focus(); }, 'btn btn-main'))),
  });
  if (said !== 'yes') return;
  if (learn(ask, right.value)) toast(W.correct.saved); else toast(W.correct.failed, true);
}

/* ---------- settings ---------- */

async function drawSettings() { (await import('./settings-view.js')).drawSettings({ exportAll, importAll, clearAll, clearChats, showKeys }); }

async function exportAll() {
  try { await (await import('./copy.js')).exportAll(); } catch { toast(W.toast.exportFailed, true); }
}

async function importAll(file) {
  const was = part;
  try {
    const got = await (await import('./copy.js')).importAll(file, drawChats);
    if ('other' in got) { // from ChatGPT or Claude
      if (got.other && chat && !run && !temporary && !chat.temporary) { // pictures came into chats that were here: the open one is read again
        const again = await store.getChat(chat.id);
        if (again && chat.id === again.id && !run) { store.hold(again); chat = again; drawThread(); if (was !== 'chat') go(was); }
      }
      await drawChats();
      return;
    }
    await loadProjects();
    await loadSkills();
    await drawChats();
    drawLibraryChip();
    if (part === 'settings') await drawSettings(); // the text about you, the library and the space changed
    toast(got.said, got.bad);
  } catch (e) { console.error(e); toast(e?.name === 'LibraryError' ? libraryError(e.kind) : W.settings.everything.importFailed, true); }
}

async function clearChats() {
  if (!await confirmIt(W.confirm.clearAll)) return;
  try {
    later = [];
    if (run) { run.discard = true; await stopRun(); }
    await store.clearAll();
    chat = null;
    waiting.clear();
    thread.replaceChildren();
    drawQueue();
    await drawChats();
    toast(W.toast.cleared);
  } catch { toast(W.toast.deleteFailed, true); }
}

async function clearAll() {
  if (!await confirmIt({ ...W.confirm.everything, text: `${W.confirm.everything.text} ${W.settings.everything.exportNot}` })) return;
  try {
    later = [];
    if (run) { run.discard = true; await stopRun(); }
    ext.clearExtensions();
    forgetAll();
    await (await import('./library.js')).clearLibrary();
    await (await import('./engine.js')).forget();
    await (await import('./agent-store.js')).clearJobs();
    await (await import('./maker.js')).forgetMe(); // the key for Seal, and the list of what was sealed
    await (await import('./sealed.js')).clear();
    if (await clearSkills() === false) throw new Error('storage');
    for (const m of BROWSER_MODELS) await removeModel(m.id);
    await store.clearAll({ settings: true });
    for (const box of [localStorage, sessionStorage]) {
      try { for (const k of Object.keys(box)) if (/^(kabto)\./.test(k)) box.removeItem(k); } catch { /* blocked: nothing was stored */ }
    }
    try { sessionStorage.setItem('kabto.cleared', '1'); } catch { /* the message is lost, the data too */ }
    location.replace(location.pathname); // also ends every token and permission held in memory
  } catch { toast(W.toast.deleteFailed, true); }
}

/* ---------- composer ---------- */

const DRAFT = 'kabto.draft';
function keepDraft() {
  const text = [...later.filter((o) => o.item && o.c === chat).map((o) => o.item.text), input.value].filter(Boolean).join('\n\n');
  try { if (text && !temporary && !chat?.temporary) sessionStorage.setItem(DRAFT, text); else sessionStorage.removeItem(DRAFT); } catch { /* blocked */ }
  if (!CSS.supports('field-sizing', 'content')) {
    input.style.height = 'auto';
    input.style.height = `${input.scrollHeight}px`;
  }
}
input.oninput = () => {
  if (input.value === '/') { input.value = ''; keepDraft(); chooseSkill(); return; }
  keepDraft();
  clearTimeout(guess);
  if (!input.value.trim()) refused = '';
  guess = setTimeout(() => { suggest(input.value); drawChip(); }, 250);
};
input.onkeydown = (e) => {
  if (e.key === 'Escape' && editing) { e.preventDefault(); stopEditing(); return; }
  const last = e.key === 'ArrowUp' && !input.value && !e.isComposing && run?.chat !== chat && chat?.messages.findLast((o) => o.role === 'user');
  if (last) { e.preventDefault(); edit(last); return; }
  if (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229) return;
  e.preventDefault();
  submit();
};
$('composer').onsubmit = (e) => { e.preventDefault(); submit(); };
$('composer').onclick = (e) => { if (!e.target.closest('button, .chip')) input.focus(); };
$('stop').onclick = () => { if (run?.chat === chat) run.ctl.abort(); };
$('open-skills').onclick = () => chooseSkill();
$('attach').onclick = () => $('attach-file').click();
import('./voice-view.js').then((v) => v.drawVoice()).catch((e) => console.warn(e));
$('attach-file').accept = ACCEPT;
$('attach-file').onchange = (e) => { const files = [...e.target.files]; e.target.value = ''; attach(files); };
const hasFiles = (e) => part === 'chat' && [...(e.dataTransfer?.types ?? [])].includes('Files');
addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); $('composer').dataset.drop = W.files.drop; } });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) delete $('composer').dataset.drop; });
addEventListener('drop', (e) => { delete $('composer').dataset.drop; if (hasFiles(e)) { e.preventDefault(); attach([...e.dataTransfer.files]); } });
input.addEventListener('paste', (e) => { const files = [...(e.clipboardData?.files ?? [])]; if (files.length && !e.clipboardData.getData('text')) { e.preventDefault(); attach(files); } });

/* ---------- the rest of the page ---------- */

Object.assign(app, {
  oldChats,
  webPanel,
  followPages() { panel?.follow(book()); },
  openPage: async (m, i) => (await webPanel()).open(book(), m, i),
  async askPage({ title, text }) { if (!await leave()) return; newChat(); attached = [{ name: title, parts: [{ at: '', text }] }]; drawFiles(); input.focus(); },
  keepChat: (c) => save(c),
  sealAnswer: async (record) => { const v = await import('./seal-view.js'); v.giveAnswer(record); if (part === 'seal') await v.drawSeal(); else go('seal'); },
  sealWords: async (text) => { (await import('./seal-view.js')).giveWords(text); go('seal'); },
  seal: async (file, kind, made) => { (await import('./seal-view.js')).giveSeal(file, kind, made); go('seal'); },
  go,
  agentTurn,
  room: () => roomFor(),
  launchSaid: () => { if (launching() && part === 'chat') toBottom(); },
  notLaunch,
  modelChanged() { drawGhost(); if (part === 'extensions') drawExtensions(); if (part === 'agent') DRAW.agent(); },
  async skillsChanged() {
    await loadSkills();
    if (skill) { skill = skills.find((s) => s.id === skill.id) || null; drawChip(); }
  },
  openProject,
  useLibrary(ref) { newChat(); setLibrary(ref); input.focus(); },
  async useSkill(id, example = '') {
    await loadSkills();
    if (!await leave()) return;
    newChat();
    setSkill(id);
    if (example) { input.value = example; keepDraft(); }
    input.focus();
  },
});

menu.onclick = () => {
  setSidebar(!sidebarOpen());
  // While the drawer starts to slide in, the browser can still take it for hidden and refuse the focus. So it is asked again for a few pictures.
  const reach = (n) => { if (!sidebarOpen() || wide.matches) return; $('new-chat').focus(); if (n && document.activeElement !== $('new-chat')) requestAnimationFrame(() => reach(n - 1)); };
  reach(30);
};
wide.onchange = () => setSidebar(undefined);
addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open], .menu-box') || e.isComposing) return;
  if (e.key === 'Escape' && !wide.matches && sidebarOpen()) { setSidebar(false); menu.focus(); return; }
  if (e.key === 'Escape' && !e.defaultPrevented && part === 'chat' && run?.chat === chat) { run?.ctl.abort(); return; }
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const key = e.key.toLowerCase();
  if (key === 'k' && !e.shiftKey) { e.preventDefault(); searchChats(); }
  else if (key === 'o' && e.shiftKey) { e.preventDefault(); askNewChat(); }
  else if (key === '/') { e.preventDefault(); showKeys(); }
});

// From another part, a chat that has not begun is still there: with its text, its files and its skill.
const askNewChat = async () => { if (!chat && part !== 'chat') { go('chat'); return; } if (await leave()) newChat(); };

let searching = false, finder = null; // chat-search.js, loaded a moment after the start
async function searchChats(id = '') {
  if (searching) return; // the shortcut twice
  searching = true;
  try {
    finder ??= await import('./chat-search.js'); // when it is here, the box opens before the next key is pressed
    const got = await finder.searchChats({ project: projectOf(id), nameOf: (p) => projectOf(p)?.name ?? '' });
    if (!got) return;
    await openChat(got.id);
    const m = chat?.id === got.id && got.message && chat.messages.find((o) => o.id === got.message), node = m && nodes.get(m);
    if (node && m !== chat.messages.at(-1)) { follow = false; node.scrollIntoView({ block: 'center', behavior: 'instant' }); lastTop = thread.scrollTop; }
  } catch (e) { console.error(e); toast(W.app.partFailed, true); } finally { searching = false; }
}

function showKeys() {
  const mac = /Mac|iP(hone|ad|od)/.test(navigator.platform);
  openSheet({ title: W.keys.title, body: () => el('dl', { className: 'facts keys' }, ...W.keys.list.map(([keys, what]) => el('div', {},
    el('dt', {}, ...keys.split(' + ').map((k) => el('kbd', { textContent: k === 'Mod' ? (mac ? '\u2318' : 'Ctrl') : k }))), el('dd', { textContent: what })))) });
}

$('new-chat').onclick = askNewChat;
$('rename').onclick = () => { if (chat && !chat.temporary) rename(); };
$('search-chats').onclick = () => searchChats();
for (const box of [$('sidebar'), $('back')]) box.addEventListener('click', (e) => { const to = e.target.closest('[data-go]')?.dataset.go; if (to === 'projects') openProject(''); else if (to) go(to); });
$('connection').onclick = (e) => chooseModel(e.currentTarget);
$('getting').onclick = () => { const id = waitingChat(); if (id && id !== chat?.id) openChat(id); else go(id ? 'chat' : 'models'); };

function drawExtensionCount() {
  const n = ext.listExtensions().filter((x) => x.enabled).length;
  $('open-extensions').replaceChildren(document.querySelector('#more-list [data-go=extensions] .icon').cloneNode(true), el('span', { className: 'wide-only', textContent: W.sidebar.extensions }), ' ', el('b', { textContent: String(n) }));
  $('open-extensions').setAttribute('aria-label', W.composer.extensions(n));
}
$('open-extensions').onclick = (e) => openMenu(e.currentTarget, W.extensions.title, [{
  title: W.extensions.title,
  items: [
    ...ext.listExtensions().map((x) => ({ name: x.name, box: true, on: x.enabled, act: (on) => { ext.setEnabled(x.id, on); drawExtensionCount(); if (on && x.id === 'web') toast(W.extensions.web.goes); } })),
    { name: W.composer.allExtensions, act: () => go('extensions') },
  ],
  note: canUseTools() === true ? '' : W.extensions.needsTools,
}]);
document.querySelector('.skip').onclick = (e) => { e.preventDefault(); if (part === 'chat') input.focus(); else $(`view-${part}`).querySelector('h1')?.focus(); };

// #c=<chat> and #v=<part> open what was open. #q=<question> and #s=<skill> come from the site and from links: they
// fill the box, never send. After the # they stay in the browser; ?q= still works. False: nothing to open.
const SECRET = /[\u00ad\u061c\u180e\u200b\u200e\u200f\u2060-\u2064\ufeff\u{e0000}-\u{e007f}]/gu; // characters nobody sees
async function openLink() {
  const hash = new URLSearchParams(location.hash.slice(1));
  const query = new URLSearchParams(location.search);
  const q = clean(hash.get('q') ?? query.get('q') ?? '').replace(SECRET, '').trim().slice(0, 20_000);
  const s = hash.get('s') ?? '';
  const m = hash.get('m') ?? '';
  if (q || s || m || query.has('q') || query.has('h')) {
    history.replaceState(null, '', location.pathname);
    newChat({ keepUrl: true });
    setSkill(s);
    if (q) { input.value = q; keepDraft(); suggest(q); drawChip(); }
    if (m) wantModel(m);
    return true;
  }
  if (PARTS.has(hash.get('v') ?? '')) {
    const to = hash.get('v');
    openedProject = to === 'projects' ? hash.get('p') ?? '' : openedProject;
    if (to === part && to === 'projects') DRAW.projects(); // from one project to another
    go(to, { keepUrl: true });
    drawChats();
    return true;
  }
  if (!hash.get('c')) return false;
  await openChat(hash.get('c'), { keepUrl: true });
  return true;
}
addEventListener('popstate', async () => {
  if (chat?.temporary && /^$|^#v=/.test(location.hash)) { // it has no address of its own
    const to = new URLSearchParams(location.hash.slice(1)).get('v') ?? '';
    openedProject = to === 'projects' ? new URLSearchParams(location.hash.slice(1)).get('p') ?? '' : openedProject;
    go(PARTS.has(to) ? to : 'chat', { keepUrl: true });
    return;
  }
  if (!await leave()) { go('chat'); return; }
  if (!await openLink()) newChat({ keepUrl: true });
});
addEventListener('kabto-saved', ({ detail: d }) => toast(d.ok ? W.window.saved(d.name, d.folder) : W.window.notSaved(d.name, d.folder), !d.ok)); // from desktop/src/main.rs
// Offline: one quiet line instead of errors one by one. What needs the internet says so where it is asked.
function drawNet() { const line = $('net-line'); line.hidden = navigator.onLine !== false; line.textContent = line.hidden ? '' : W.app.offline; }
addEventListener('offline', drawNet);
addEventListener('online', drawNet);
drawNet();
let toldAt = 0;
addEventListener('kabto-error', () => { const now = performance.now(); if (!toldAt || now - toldAt > 60_000) { toldAt = now; toast(W.app.unexpected, true); } });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { loadProjects().then(drawChats); readAgain(); return; }
  // A phone can end a page in the background: what is written so far goes on disk, marked as stopped, until the whole answer is there.
  if (run && !run.over && run.msg.role === 'assistant' && run.msg.content) save(run.chat, run.msg);
});

// The words come from words.js; index.html holds the same ones for the moment before this runs.
function drawWords() {
  for (const b of $('sidebar').querySelectorAll('[data-go]')) b.querySelector('span').textContent = W.sidebar[b.dataset.go];
  $('search-chats').querySelector('span').textContent = W.sidebar.search;
  $('more').querySelector('span').textContent = W.sidebar.more;
  $('get-app').querySelector('span').textContent = W.sidebar.getApp;
  $('get-app').hidden = inTauri || matchMedia('(display-mode: standalone)').matches; // it is this app already
  $('back').textContent = W.sidebar.back;
  $('private').querySelector('span').textContent = W.sidebar.temporary;
  $('private').title = W.temporary.startHint;
  $('private-on').setAttribute('aria-label', W.temporary.label);
  $('new-chat').querySelector('span').textContent = W.sidebar.newChat;
  $('chats-label').textContent = W.sidebar.chats;
  $('chat-list').dataset.empty = W.sidebar.empty;
  $('rename').title = W.sidebar.rename;
  $('home-title').textContent = W.home.title;
  input.placeholder = W.home.placeholder;
  $('open-skills').textContent = W.composer.skill;
  drawExtensionCount();
  $('open-skills').title = W.composer.skillHint;
  drawLibraryChip();
  $('attach').textContent = W.files.add;
  $('attach').title = W.files.addHint;
  document.querySelector('.composer-note').textContent = W.composer.note;
  $('now-line').textContent = W.first.now;
  $('latest').setAttribute('aria-label', W.thread.latest);
  $('latest').title = W.thread.latest;
}

/* ---------- the first visit, and the one after a download that did not end ---------- */

// The ideas of an empty chat. Without a model, the ones that need none stand first, under their own line.
const DO = {
  file: () => $('attach').click(),
  token: () => { input.placeholder = W.first.tokenHint; if (input.value) toast(W.first.tokenHint); input.focus(); }, // an address in the message box is checked without a model
};
function drawIdeas(waits) {
  const idea = ({ text: t, do: what }) => button(t, DO[what] ?? (what ? () => go(what) : () => { input.value = `${t}: `; keepDraft(); suggest(t); drawChip(); input.focus(); }), 'btn');
  const free = waits ? W.suggestions.filter((s) => s.do === 'game') : [];
  $('now-line').hidden = $('now').hidden = !waits;
  $('now').replaceChildren(...(waits ? [...free, ...W.first.nowIdeas] : []).map(idea));
  $('ideas').replaceChildren(...W.suggestions.filter((s) => !free.includes(s)).map(idea));
}

// Says before the first question that a download comes, or offers to go on with the one that is half here.
async function drawFirst() {
  const box = $('first'), sizes = BROWSER_MODELS.filter((m) => STARTERS.includes(m.id)).map((m) => m.sizeMB);
  box.hidden = !needsDownload();
  drawIdeas(!box.hidden);
  if (box.hidden) return;
  const plain = () => box.replaceChildren(el('p', { textContent: W.first.home(Math.floor(Math.min(...sizes) / 50) * 50, Math.ceil(Math.max(...sizes) / 50) * 50) }));
  const look = lookHere(); // the desktop app: a model may be on this computer already
  if (look) {
    box.replaceChildren(el('p', { textContent: W.first.seeking }));
    if (await look) { drawFirst(); return; }
    if (box.hidden) return;
    plain();
  }
  if (!box.firstChild) plain(); // at once, so that nothing jumps
  if (inTauri && !(await support()).ok) { box.replaceChildren(el('p', { textContent: W.window.first })); return; }
  const u = await unfinished();
  if (!u) { if (box.querySelector('button')) plain(); return; }
  box.replaceChildren(el('p', { textContent: u.left ? W.first.unfinished(u.name, u.left) : W.first.unfinishedReady(u.name) }), button(u.chat ? W.first.goOnAnswer : W.first.goOn, async () => {
    if (u.chat) await openChat(u.chat);
    const here = u.chat && chat?.id === u.chat;
    if (here) waiting.add(u.chat); else openModels('browser');
    goOn(u.id, here ? answerIn(u.chat) : undefined);
  }, 'btn btn-main'));
}

// "Install Kabto" is offered once in the life of this browser, after an answer that worked. Settings has it always.
function offerInstall() {
  const ask = globalThis.kabto?.install;
  if (!ask || inTauri || local.get('kabto.install') || part !== 'chat' || $('hint')) return;
  local.set('kabto.install', 'offered');
  const box = el('div', { id: 'hint' }, el('p', { textContent: W.install.hint }), button(W.install.yes, async () => { box.remove(); await globalThis.kabto.ask(); input.focus(); }, 'btn btn-main'), button(W.install.no, () => { box.remove(); input.focus(); }, 'btn'));
  box.setAttribute('role', 'status');
  $('composer').before(box);
}

// A file opened with the installed app. It is read here, like one that was dropped into the page.
globalThis.launchQueue?.setConsumer(async ({ files, targetURL }) => {
  const { hash } = new URL(targetURL || location.href); // a shortcut of the installed app, while it is open
  if (hash && hash !== location.hash) location.hash = hash;
  if (!files?.length) return;
  go('chat');
  try { await attach(await Promise.all(files.slice(0, 5).map((f) => f.getFile()))); } catch (e) { console.error(e); toast(W.files.errors.broken, true); }
});

async function startWorker() {
  if (inTauri || !('serviceWorker' in navigator) || !isSecureContext) return;
  try {
    if ((await fetch('./sw.js', { method: 'HEAD', cache: 'no-store' })).ok) await navigator.serviceWorker.register('./sw.js');
  } catch { /* the app works without it */ }
}

try {
  if (inTauri) document.querySelector('.brand').removeAttribute('href'); // there is no site around the desktop app
  drawWords();
  // Back from openrouter.ai: this comes before anything reads the address or the settings.
  const login = /[?&](code|error)=/.test(location.search) ? await import('./openrouter.js').then((o) => o.finishLogin()).catch((e) => (e?.name === 'OpenRouterError' ? e : { message: W.errors.unknown })) : null;
  // A first message does not wait for the skills and projects, a link to one does. Without a link the list of skills is read once
  // the box can be typed in: it is not needed for that, and on a slow line it made the start later.
  const linked = !!(location.hash || location.search), places = loadProjects(), known = linked ? Promise.all([loadSkills(), places]) : places;
  if (linked) await known;
  if (/^#v=/.test(location.hash) && $('more-list').querySelector(`[data-go="${CSS.escape(new URLSearchParams(location.hash.slice(1)).get('v') ?? '')}"]`)) more = true; // a link to a part shows where it is
  try { input.value ||= sessionStorage.getItem(DRAFT) || ''; } catch { /* blocked */ }
  keepDraft();
  setSidebar(undefined);
  probe();
  if (!await openLink()) { drawPart(); await drawChats(); input.focus(); }
  (linked ? known : loadSkills()).then(() => { if (!skill) { suggest(input.value); drawChip(); } });
  if (login?.connected) await showConnected(login.model);
  else if (login) toast(login.message, true);
  try { if (sessionStorage.getItem('kabto.cleared')) { sessionStorage.removeItem('kabto.cleared'); toast(W.toast.clearedAll); } } catch { /* blocked */ }
  startWorker();
  setTimeout(() => import('./chat-search.js').then((m) => { finder = m; }, () => {}), 1500); // so that Ctrl + K is there at once
} catch (e) {
  console.error(e);
  toast(W.app.failed, true);
}
