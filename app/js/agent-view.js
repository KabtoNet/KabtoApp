// agent-view.js: the Agent page. Write a task, check the plan, watch the steps, stop or say something at any time.
// The work itself is in agent.js, the tasks on disk in agent-store.js. Text from models, tools and files enters as text nodes.
import { LIMITS, MAX_TASK, MOST, PLAN, halted, isOpen, makeSteps, planJob, runJob, troubles } from './agent.js';
import { deleteJob, getJob, listJobs, saveJob } from './agent-store.js';
import { LlmError, converse, wayOf } from './llm.js';
import * as ext from './extensions.js';
import * as chain from './agent-chain.js';
import { askCall, callCard, callFacts, problem } from './extensions-view.js';
import { hasLibrary, listLibrary, searchLibrary } from './library.js';
import { find } from './passages.js';
import { filesOf, projectOf, projects } from './projects.js';
import { ACCEPT, FileError, isPicture, readFile } from './files.js';
import { startWork } from './worked.js';
import { webQuestion } from './web-tools.js';
import { render } from './markdown.js';
import { canUseTools, chooseModel, explain, isStarted, modelName, openModels, placeOf, ready, setConnection, setStarted, wordsFor } from './models.js';
import { getAbout, getKey, getSettings, newId } from './store.js';
import { $, answerLanguage, app, button, catchFocus, confirmIt, copy, download, el, field, isAbort, openMenu, openSheet, say, toast } from './ui.js';
import { W } from './words.js';
import * as memory from './memory.js';

const A = W.agent;
const DRAFT = 'kabto.agent.draft';
const page = () => $('view-agent');
const visible = () => document.body.dataset.view === 'agent';

let open = null;     // the task on the page, or null: the first page
let active = null;   // {job, ctl, clock, asking, pausing, behind, live} while something works
let draft = { text: '', files: [], project: '', library: null, limits: { ...LIMITS } };
let editing = false; // the steps of a paused task are being changed
let first = true;
let turnNo = 0;      // goes up when another task opens, so a slow read cannot land in the wrong one

const short = (task, n = 70) => { const s = task.replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n).replace(/\s+\S*$/, '')}\u2026` : s; };
const time = (ms) => W.work.time(ms, ms >= 10_000);
const working = (job) => active?.job === job;

// The pages of the web that a task read, in the form that web-tools.js and web-panel.js know from a chat.
const books = new WeakMap();
function bookOf(job) {
  if (!job) return null;
  if (!books.has(job)) books.set(job, { id: `agent ${job.id}`, quiet: true, get messages() { return [job.task, ...job.remarks.map((r) => r.text)].map((content) => ({ role: 'user', content })); }, get pages() { return job.pages; }, set pages(v) { job.pages = v; }, keep: () => keep(job) });
  return books.get(job);
}
app.book = () => bookOf(open);

/* ---------- the first page ---------- */

export async function drawAgent() {
  if (first) { // after a reload: the task that was at work is what the person wants to see
    first = false;
    try { draft.text = sessionStorage.getItem(DRAFT) || ''; } catch { /* blocked */ }
    const last = (await listJobs())[0];
    if (!open && last && ['working', 'planning'].includes(last.state)) open = await load(last.id);
  }
  if (active && !open) open = active.job;
  mark('');
  if (open) drawJob(); else await drawStart();
}

function keepDraft() { try { if (draft.text) sessionStorage.setItem(DRAFT, draft.text.slice(0, 100_000)); else sessionStorage.removeItem(DRAFT); } catch { /* blocked */ } }

async function drawStart() {
  app.followPages();
  const mine = ++turnNo, tasks = await listJobs();
  if (mine !== turnNo || open) return;
  const box = el('textarea', { id: 'agent-task', rows: 4, placeholder: A.placeholder, value: draft.text });
  box.setAttribute('aria-label', A.label);
  box.oninput = () => { draft.text = box.value; keepDraft(); };
  const go = () => begin(box);
  box.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); go(); } };
  const picker = el('input', { type: 'file', multiple: true, hidden: true, accept: ACCEPT.replace('image/*,', '') });
  picker.onchange = () => { const files = [...picker.files]; picker.value = ''; attach(files); };
  const file = button(A.file, () => picker.click(), 'btn');
  file.title = A.fileHint;
  const { model } = getSettings();
  const engine = button(model ? A.model(modelName(model)) : A.noModel, (e) => chooseModel(e.currentTarget), 'btn');
  engine.setAttribute('aria-expanded', 'false');
  const shelf = hasLibrary() ? button(draft.library ? A.using(draft.library.name) : A.library, (e) => chooseShelf(e.currentTarget), 'btn') : null;
  shelf?.setAttribute('aria-expanded', 'false');
  const home = projectOf(draft.project), place = projects().length ? button(home ? W.projects.using(home.name) : W.projects.choose, (e) => chooseProject(e.currentTarget), 'btn') : null;
  place?.setAttribute('aria-expanded', 'false');
  if (place) place.title = home ? W.projects.chipHint : '';
  const chips = draft.files.map((f) => {
    const cross = button('', () => { draft.files = draft.files.filter((x) => x !== f); redraw(); }, 'icon-btn cross');
    cross.setAttribute('aria-label', W.files.remove(f.name));
    return el('span', { className: 'agent-file' }, el('span', { textContent: W.files.chip(f.name, f.parts.length, f.parts[0]?.at ?? '') }), cross);
  });
  const redraw = async () => { await drawStart(); $('agent-task')?.focus(); };
  page().replaceChildren(el('div', { className: 'page agent' },
    el('h1', { tabIndex: -1, textContent: A.title }), el('p', { className: 'page-line', textContent: A.line }),
    el('div', { className: 'agent-box' }, box, chips.length ? el('div', { className: 'agent-files' }, ...chips) : null,
      el('div', { className: 'agent-row' }, engine, place, shelf, file, picker, button(A.limits, () => limits(draft.limits, () => {}), 'btn'), button(A.start, go, 'btn btn-main'))),
    ...where(),
    el('section', { className: 'part' }, el('h2', { textContent: A.try }), el('div', { className: 'web-recent' }, ...[...A.examples, ...(chainOn() ? [A.chainExample] : [])].map((x) => {
      const b = button(x.name, () => { draft.text = box.value = x.text; keepDraft(); box.focus(); box.scrollIntoView({ block: 'nearest' }); }, 'btn');
      b.title = x.text;
      return b;
    }))),
    el('section', { className: 'part' }, el('h2', { textContent: A.tasks }), tasks.length ? el('ul', { className: 'agent-list' }, ...tasks.map(taskRow)) : el('p', { className: 'part-line', textContent: A.none }))));
}

// Said before anything leaves: where the task goes.
function where() {
  const { provider, baseUrl, model } = getSettings();
  return [el('p', { className: 'where agent-where', textContent: `${model ? `${wordsFor({ provider, baseUrl }).privacy} ` : ''}${A.goes} ${ext.listExtensions().some((x) => x.enabled && !x.builtIn) ? A.asks : ''}`.trim() }),
    model && canUseTools() === false ? el('div', { className: 'notice' }, el('p', { textContent: A.noNative(modelName(model)) })) : null].filter(Boolean);
}

function taskRow(t) {
  const row = button('', () => show(t.id), 'agent-open'), job = active?.job.id === t.id ? active.job : t;
  const state = ['working', 'planning'].includes(job.state) && !working(job) ? 'paused' : job.state;
  row.append(el('span', { className: 'agent-name', textContent: short(t.task, 120) }), el('span', { className: 'row-state', textContent: A.state[state] ?? '' }));
  const cross = button('', () => drop(t), 'icon-btn cross');
  cross.setAttribute('aria-label', A.removeFor(short(t.task)));
  return el('li', {}, row, cross);
}

async function load(id) {
  if (active?.job.id === id) return active.job;
  const locks = await navigator.locks?.query?.().catch(() => null);
  return getJob(id, { elsewhere: !!locks?.held?.some((l) => l.name === lockOf(id)) });
}
async function show(id) {
  const mine = ++turnNo, job = await load(id);
  if (mine !== turnNo) return;
  open = job;
  editing = false;
  await drawAgent();
  page().scrollTop = 0;
  page().querySelector('h1')?.focus({ preventScroll: true });
}
async function leave() {
  open = null;
  editing = false;
  await drawStart();
  page().scrollTop = 0;
  page().querySelector('h1')?.focus({ preventScroll: true });
}

async function drop(t) {
  if (!await confirmIt(A.confirm)) return;
  if (active?.job.id === t.id) { active.gone = true; active.ctl.abort(halted('stop')); await active.done; }
  try { await deleteJob(t.id); } catch (e) { console.error(e); toast(W.toast.deleteFailed, true); return; }
  if (open?.id === t.id) await leave(); else await drawStart();
  catchFocus();
}

async function attach(files) {
  for (const f of files) {
    if (isPicture(f)) { toast(A.noPicture, true); continue; }
    if (draft.files.length >= 5) { toast(W.files.many, true); break; }
    toast(W.files.reading(f.name));
    try { draft.files.push(await readFile(f, { tables: true })); } catch (e) { if (!(e instanceof FileError)) console.error(e); toast(`${f.name}: ${W.files.errors[e.kind] ?? W.files.errors.broken}`, true); }
  }
  if (!open) { await drawStart(); $('agent-task')?.focus(); }
}

async function chooseShelf(anchor) {
  let list = [];
  try { list = (await listLibrary()).collections; } catch (e) { console.error(e); toast(A.libraryFailed, true); return; }
  const pick = (ref) => async () => { draft.library = ref; await drawStart(); $('agent-task')?.focus(); };
  openMenu(anchor, A.library, [{ title: A.library, note: A.libraryLine, items: [...list.map((c) => ({ name: c.name, on: draft.library?.id === c.id, act: pick({ id: c.id, name: c.name }) })), { name: A.noLibrary, on: !draft.library, act: pick(null) }] }]);
}

// The task gets the instructions and files of the project, and begins with its collection, like a new chat in it.
function useProject(id) {
  const had = projectOf(draft.project)?.library, next = projectOf(id)?.library;
  if (next) draft.library = { ...next }; else if (had && draft.library?.id === had.id) draft.library = null;
  draft.project = id;
}
function chooseProject(anchor) {
  const pick = (id) => async () => { useProject(id); await drawStart(); $('agent-task')?.focus(); };
  openMenu(anchor, W.projects.choose, [{ title: W.projects.title, note: W.projects.taskLine, items: [...projects().map((p) => ({ name: p.name, on: draft.project === p.id, act: pick(p.id) })), { name: W.projects.out, on: !projectOf(draft.project), act: pick('') }] }]);
}
/** From the page of a project: a new task in it. What was written stays. */
export function taskIn(id) { first = false; open = null; editing = false; useProject(id); }

/** How far a task may go: at the start, or when a limit is reached. */
async function limits(of, then) {
  const boxes = Object.keys(LIMITS).map((k) => [k, el('input', { type: 'number', min: 1, max: MOST[k], step: 1, value: of[k], inputMode: 'numeric' })]);
  const said = await openSheet({ title: A.limitsTitle, line: A.limitsLine, focus: () => boxes[0][1], body: (box) => {
    const save = button(A.save, () => { const wrong = boxes.find(([, b]) => !b.checkValidity() || !b.value); if (wrong) { wrong[1].reportValidity(); wrong[1].focus(); } else box.close('yes'); }, 'btn btn-main');
    for (const [, b] of boxes) b.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); save.click(); } };
    return el('div', {}, ...boxes.map(([k, b]) => field(A.limitNames[k], b, A.limitUp(MOST[k]))), el('div', { className: 'get-row' }, save));
  } });
  if (said !== 'yes') return;
  for (const [k, b] of boxes) of[k] = Math.round(+b.value);
  then();
}

async function begin(box) {
  const task = box.value.trim();
  if (!task) { toast(A.empty, true); box.focus(); return; }
  if (task.length > MAX_TASK) { toast(A.long(MAX_TASK), true); box.focus(); return; }
  if (active) { toast(A.busy, true); return; }
  if (!ready(() => begin(box))) return; // the task stays where it is, and goes on when a model is here
  const job = { id: newId(), task, state: 'new', plan: [], remarks: [], limits: { ...draft.limits }, used: { steps: 0, calls: 0, ms: 0, tokens: 0 }, ...(projectOf(draft.project) ? { project: draft.project } : {}), library: draft.library, files: draft.files, denied: [], changes: 0, shortened: 0, private: false, model: '', createdAt: Date.now(), updatedAt: Date.now() };
  open = job;
  turnNo++;
  draft = { text: '', files: [], project: '', library: null, limits: { ...LIMITS } };
  keepDraft();
  await work(job, 'plan');
}

/* ---------- at work ---------- */

const lockOf = (id) => `kabto.agent.${id}`;
/** One tab works on a task. Gives the function that ends the claim, or null when another tab has it. */
function claim(id) {
  if (!navigator.locks) return Promise.resolve(() => {});
  return new Promise((go) => {
    navigator.locks.request(lockOf(id), { ifAvailable: true }, (lock) => (lock ? new Promise((end) => { go(end); }) : go(null))).catch(() => go(() => {}));
  });
}

let warned = false;
async function keep(job) {
  if (active?.gone) return;
  job.updatedAt = Date.now();
  if (!await saveJob(job) && !warned) { warned = true; toast(W.errors.storage, true); }
}

// how: 'plan' a first plan, 'more' further steps for a finished task, 'work' the steps.
async function work(job, how) {
  if (active) { toast(active.job === job ? W.composer.busy : A.busy, true); return; }
  if (!ready(() => work(job, how))) { if (open === job && !job.plan.length) { draft.text ||= job.task; keepDraft(); } return; }
  const me = active = { job, ctl: new AbortController(), clock: startWork(), asking: null, pausing: false, live: '', kind: '' };
  let over; me.done = new Promise((r) => { over = r; });
  editing = false;
  job.model = getSettings().model;
  job.shared = projectOf(job.project)?.files.map((f) => f.name) ?? []; // as the project is now
  job.state = how === 'work' ? 'working' : 'planning';
  delete job.why;
  draw();
  const free = await claim(job.id);
  if (!free) { active = null; over(); job.state = 'paused'; job.why = { kind: 'elsewhere' }; toast(A.busyTab, true); draw(); return; }
  const { signal } = me.ctl, turn = app.agentTurn(A.title, () => me.ctl.abort(halted('pause')));
  let back = null;
  const io = makeIo(job, me);
  try {
    if (turn.behind) { me.behind = turn.behind; draw(); }
    back = await Promise.race([turn.free, new Promise((_, no) => { if (signal.aborted) no(signal.reason); signal.addEventListener('abort', () => no(signal.reason), { once: true }); })]);
    delete me.behind;
    mark('busy');
    ext.startQuestion(`agent ${job.id}`, { mostCalls: Infinity, files: job.files });
    webQuestion(bookOf(job), { room: app.room(), numbers: false, most: Infinity }); // the limits of the task count
    if (job.private) ext.heardFile(); // "Allow for this task" is over: other texts are in here already
    if (canUseTools() !== false || ext.listExtensions().some((x) => x.enabled && !x.builtIn)) {
      const [bad] = await ext.prepare({ signal });
      if (bad) toast(`${bad.name}: ${problem(Object.assign(new ext.ExtensionError(bad.kind, bad.message)))}`, true);
    }
    signal.throwIfAborted();
    if (how === 'work') await runJob(job, io, signal); else await planJob(job, io, signal, { more: how === 'more' });
  } catch (e) { // before the work began
    if (!isAbort(e)) console.error(e);
    const kind = isAbort(e) ? (signal.reason?.how === 'stop' ? 'stop' : 'pause') : 'unknown';
    Object.assign(job, { state: kind === 'stop' ? 'stopped' : 'paused', why: { kind } });
  }
  me.clock.end();
  if (back) back(); else turn.leave();
  await keep(job);
  free();
  if (active === me) active = null;
  over();
  if (me.gone) { mark(''); return; }
  const said = job.why?.kind === 'ask' ? A.why.ask : job.state === 'done' ? A.finished : job.state === 'review' ? A.ready : A.stands;
  if (visible() && open === job) { say(said); mark(''); } else if (!['pause', 'stop'].includes(job.why?.kind)) { toast(said); mark('fresh'); } else mark('');
  draw();
}

const chainOn = () => ext.listExtensions().some((x) => x.id === chain.EXTENSION && x.enabled);

/** What the loop needs from the page. */
function makeIo(job, me) {
  const about = getAbout(), project = projectOf(job.project), using = (text) => { me.clock.text(text); };
  let timer = 0, step = null;
  return {
    tier: wayOf(getSettings()).tier, language: answerLanguage(), about: about.on ? about.text : '', denied: W.tools.deniedForModel, project,
    // The notes kept in memory, those that share words with the task first, read again at each turn. A task is always saved:
    // it is never temporary. Off in Settings: none.
    notes: (room) => memory.asText(job.task, room),
    room: app.room, canCall: canUseTools, facts: callFacts, approve: ext.approve,
    // The tools of X Layer that only the Agent has come with the extension "X Layer reader": off there, off here too.
    tools: () => [...ext.toolsForModel(), ...(chainOn() ? chain.toolsForModel() : [])],
    describe: (call) => (chain.isChainTool(call?.name) && chainOn() ? chain.describe(call, W.extensions.token.name) : ext.describeCall(call)),
    run(call, more) {
      if (chain.isChainTool(call?.name) && chainOn()) { ext.heardFile(); return chain.run(call, { rpcUrl: getSettings().rpcUrl, signal: more?.signal, clean: ext.outside }); } // names of tokens come from their makers
      const d = ext.describeCall(call), going = ext.runCall(call, more);
      if (d.id === 'web') app.webPanel().then((w) => w.watch(bookOf(job), d.web, going)).catch(console.error);
      return going;
    },
    ms: () => me.clock.ms(), pausing: () => me.pausing,
    now(kind, { text, ...more } = {}) {
      me.kind = kind;
      me.clock.now(kind, { ...more, text: text ?? (kind === 'tool' && more.name ? W.tools.running(more.name) : W.work.now[kind]) });
    },
    progress(call, p) { using([W.tools.running(call.builtIn ? call.extension : call.tool), W.tools.progress(p.part, p.text)].filter(Boolean).join(': ')); },
    live(t) {
      me.live = t;
      timer ||= setTimeout(() => { timer = 0; const p = page().querySelector('.agent-live'); if (p && open === job) { p.textContent = me.live; p.scrollTop = p.scrollHeight; } }, 100);
    },
    changed(j) {
      keep(j);
      if (open === j) {
        draw();
        const now = j.plan.find((s) => s.state === 'now');
        if (now && now !== step && visible()) { step = now; say(A.stepNow(j.plan.indexOf(now) + 1, j.plan.length, now.text)); page().querySelector('[data-state="now"]')?.scrollIntoView({ block: 'nearest' }); }
      }
    },
    async ask(facts, signal) {
      const node = me.asking = el('div', { className: 'agent-ask' });
      const away = !visible() || open !== job;
      mark('asks');
      if (away) toast(A.needsYes); else say(A.needsYes);
      draw();
      try { return await askCall(node, facts, signal, { task: true }); } finally { me.asking = null; mark('busy'); draw(); catchFocus(page().querySelector('.agent-bar button')); }
    },
    async look(where, query, room) {
      let got;
      ext.heardFile(); // from here on "Allow for this task" asks again
      try { got = where === 'library' ? await searchLibrary(job.library.id, query, { room }) : find([...job.files, ...await filesOf(job.project)], query, room); } catch (e) { console.error(e); return { text: A.libraryFailed, n: 0, isError: true }; }
      const list = got.found || got.whole ? got.passages : [];
      if (!list.length) return { text: A.nothingFound, n: 0, isError: true };
      return { text: ext.defuse(list.map((p) => `[${[p.file, p.at].filter(Boolean).join(', ')}]\n${p.text}`).join('\n\n')), n: list.length, isError: false };
    },
    async* converse(messages, tools, signal) {
      const { provider, baseUrl, model } = getSettings(), here = provider === 'browser';
      if (here && !isStarted(model)) me.clock.now('start');
      try {
        yield* converse({ provider, baseUrl, key: getKey({ provider, baseUrl }), model, messages, tools, signal, sampling: wayOf(getSettings()).sampling });
        if (here) setStarted(model);
        setConnection('ok');
      } catch (e) {
        if (e instanceof LlmError) {
          e.at = placeOf({ provider, baseUrl });
          if (here) setStarted(['length', 'long'].includes(e.reason) ? model : '');
          if (e.kind === 'offline') setConnection('offline');
          if (e.kind === 'auth') setConnection('key');
        }
        throw e;
      }
    },
  };
}

/** A dot at the button of the Agent, for when another part of the app is open. */
function mark(state) {
  const b = document.querySelector('#nav [data-go="agent"]');
  if (!b) return;
  if (state) { b.dataset.state = state; b.setAttribute('aria-label', A.nav[state]); b.title = A.nav[state]; } else if (!active) { delete b.dataset.state; b.removeAttribute('aria-label'); b.title = ''; }
}

function pause() {
  if (!active) return;
  if (!active.pausing && active.kind === 'tool') { active.pausing = true; draw(); return; } // half a call helps nobody. A second press ends it
  active.ctl.abort(halted('pause'));
}
const stop = () => active?.ctl.abort(halted('stop'));

// What "Go on" does depends on how far it came.
function goOn(job) {
  if (!job.plan.length) return work(job, 'plan');
  if (!job.plan.some(isOpen) && job.result && job.remarks.some((r) => !r.seen)) return work(job, 'more');
  return work(job, 'work');
}

/* ---------- the page of one task ---------- */

let remarkBox = null; // stays while the page around it is drawn again
function draw() { if (visible() && open) drawJob(); }

function drawJob() {
  app.followPages();
  const job = open, busy = working(job), at = document.activeElement;
  const root = page(), same = root.dataset.job === job.id;
  // The page is drawn again at every change: what was open stays open, the focus comes back.
  const opened = new Map(same ? [...root.querySelectorAll('details[data-key]')].map((d) => [d.dataset.key, d.open]) : []);
  const act = same && root.contains(at) ? at.dataset.act ?? at.closest('[data-key]')?.dataset.key : null, inside = !!act && at.matches('summary');
  if (!same) remarkBox = null;
  root.dataset.job = job.id;
  const review = job.state === 'review', change = !busy && (review || editing);
  const title = el('h1', { tabIndex: -1, textContent: short(job.task) });
  title.style.overflowWrap = 'anywhere'; // an address or a link in the task is one long word: on a phone it would run off the page
  const back = act_(button(A.back, leave, 'btn-text'), 'back');
  const status = statusOf(job, busy);
  const kids = [back, title,
    job.task.length > 70 ? el('details', { className: 'agent-whole' }, el('summary', { textContent: A.whole }), el('p', { textContent: job.task })) : null,
    job.files.length || job.library || projectOf(job.project) ? el('p', { className: 'help', textContent: A.with([...(projectOf(job.project) ? [W.projects.using(projectOf(job.project).name)] : []), ...(job.library ? [A.using(job.library.name)] : []), ...job.files.map((f) => f.name)]) }) : null,
    status];
  if (kids[2]) kids[2].dataset.key = 'whole';
  if (job.result) kids.push(resultOf(job));
  if (job.plan.length || change) {
    kids.push(el('section', { className: 'part' }, el('h2', { textContent: A.plan }),
      review ? el('p', { className: 'part-line', textContent: `${job.result ? A.reviewMore : A.review}${job.shortened ? ` ${A.shortened(job.shortened)}` : ''}` }) : null,
      el('ol', { className: 'agent-plan' }, ...job.plan.map((s, i) => (change && isOpen(s) ? editRow(job, s, i) : stepRow(job, s, i, busy)))),
      change ? el('div', { className: 'get-row' }, act_(button(A.addStep, () => { if (job.plan.length >= PLAN.hand + 40) return; job.plan.push(...makeSteps([''])); draw(); root.querySelector('.agent-edit:last-child textarea')?.focus(); }, 'btn'), 'addStep')) : null));
  } else if (busy) kids.push(el('div', { className: 'agent-think' }, el('p', { className: 'agent-live' }, active.live)));
  // The words of the result come in here, before it is one.
  if (busy && job.state === 'working' && !job.plan.some(isOpen)) kids.push(el('section', { className: 'part' }, el('h2', { textContent: A.result }), el('p', { className: 'agent-live is-end', textContent: active.live })));
  if (job.remarks.length) kids.push(el('section', { className: 'part' }, el('h2', { textContent: A.said }), el('ul', { className: 'agent-said' }, ...job.remarks.map((r) => el('li', {}, r.q ? el('span', { className: 'help', textContent: r.q }) : null, el('span', { textContent: r.text }), !r.seen && el('span', { className: 'help', textContent: A.unread }))))));
  if (!busy && job.why?.kind === 'ask' && !change) kids.splice(kids.indexOf(status) + 1, 0, answerForm(job));
  else if (job.plan.length && !change && !(busy && active.asking)) kids.push(remarkForm(job, busy));
  kids.push(barOf(job, busy, change));
  const top = root.scrollTop;
  root.replaceChildren(el('div', { className: 'page agent' }, ...kids.filter(Boolean)));
  for (const d of root.querySelectorAll('details[data-key]')) if (opened.has(d.dataset.key)) d.open = opened.get(d.dataset.key);
  if (same) root.scrollTop = top;
  if (act && !document.querySelector('dialog[open], .menu-box')) {
    const to = root.querySelector(`[data-act="${CSS.escape(act)}"]`) ?? root.querySelector(`[data-key="${CSS.escape(act)}"]${inside ? ' > summary' : ''}`);
    (to ?? root.querySelector('.agent-bar button'))?.focus({ preventScroll: true });
  }
}
const act_ = (node, name) => { node.dataset.act = name; return node; };

function statusOf(job, busy) {
  const words = el('p', { className: 'agent-state' }), box = el('div', { className: 'agent-status' });
  if (busy) {
    if (active.behind) words.textContent = A.waitsFor(active.behind);
    else words.append(active.pausing ? A.pausing : active.clock.node);
  } else {
    words.append(el('b', { textContent: `${A.state[job.state] ?? ''}${job.why ? '.' : ''}` }), job.why ? ` ${whyText(job.why)}` : '');
    if (job.why && !['pause', 'stop'].includes(job.why.kind)) box.dataset.state = 'stands';
  }
  box.append(words, el('p', { className: 'help', textContent: `${A.used(job.used, job.limits)}${job.model ? `. ${A.model(modelName(job.model))}` : ''}` }));
  const weak = { noPlan: A.weakPlan, empty: A.weak, repeat: A.weak, same: A.weak, plan: A.weak }[job.why?.kind];
  if (!busy && weak) box.append(el('p', { className: 'help', textContent: weak }));
  return box;
}

function whyText(why) {
  if (why.kind === 'repeat') return A.why.repeat(why.tool ?? '', (why.data ?? '').slice(0, 200));
  if (why.kind !== 'model') return A.why[why.kind] ?? A.why.unknown;
  const e = why.error ?? {}, detail = /It said: (.+)$/.exec(e.message ?? '')?.[1];
  const known = e.reason && (W.connect.browser[e.reason] ?? (e.reason === 'long' ? W.errors.long : ''));
  return `${A.why.model} ${typeof known === 'string' && known ? known : explain(e)}${detail ? ` \u201c${detail}\u201d` : ''}`;
}

function editRow(job, s, i) {
  const box = el('textarea', { rows: 1, maxLength: 300, value: s.text, className: 'agent-step-text' });
  box.setAttribute('aria-label', A.step(i + 1));
  act_(box, `edit-${s.id}`);
  box.oninput = () => { s.text = box.value.replace(/\s*\n\s*/g, ' '); };
  box.onchange = () => keep(job);
  box.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const all = [...page().querySelectorAll('.agent-step-text')], next = all[all.indexOf(box) + 1]; (next ?? page().querySelector('.agent-bar .btn-main'))?.focus(); } };
  const cross = button('', () => { job.plan.splice(job.plan.indexOf(s), 1); keep(job); draw(); (page().querySelectorAll('.agent-step-text')[Math.max(0, i - job.plan.filter((o) => !isOpen(o)).length)] ?? page().querySelector('[data-act="addStep"]'))?.focus(); }, 'icon-btn cross');
  cross.setAttribute('aria-label', A.removeStep(i + 1));
  return el('li', { className: 'agent-step agent-edit' }, el('span', { className: 'agent-no', textContent: `${i + 1}` }), box, cross);
}

function stepRow(job, s, i, busy) {
  const now = busy && s.state === 'now', did = s.turns.flatMap((t) => t.results);
  const li = el('li', { className: 'agent-step' });
  li.dataset.state = s.state === 'now' && !busy ? 'half' : s.state;
  const tick = el('span', { className: 'agent-tick' });
  tick.setAttribute('aria-hidden', 'true');
  const name = [el('span', { className: 'agent-name', textContent: s.text || A.step(i + 1) }), el('span', { className: 'sr-only', textContent: `, ${A.stepState[s.state]}` })];
  const body = [];
  if (s.changed?.length) body.push(el('div', { className: 'agent-changed' }, el('p', { textContent: A.changed }), el('ul', {}, ...s.changed.map((t) => el('li', { textContent: t })))));
  const look = (l) => ({ state: 'done', isError: l.isError, content: l.content, call: { extension: l.where === 'library' ? A.libraryTool(job.library?.name) : A.filesTool, builtIn: true, data: l.query } });
  const cards = [...(s.look ? [[look(s.look), 'look']] : []), ...did.map((r, n) => [['library', 'files'].includes(r.call?.extension) ? { ...r, call: { ...r.call, extension: r.call.extension === 'library' ? A.libraryTool(job.library?.name) : A.filesTool } } : r, `call-${n}`])].filter(([r]) => r.state !== 'running' || !now);
  for (const [r, key] of cards) {
    const card = callCard(r.state === 'stopped' ? { ...r, stopped: true } : r, false), d = card.matches('details') ? card : card.querySelector('details');
    d.dataset.key = `${s.id}-${key}`;
    if (key !== 'look') d.querySelector('summary').append(el('span', { className: 'work-time', textContent: r.ms ? time(r.ms) : '' }));
    body.push(card);
  }
  for (const c of s.checks ?? []) body.push(el('p', { className: 'help agent-check', textContent: A.checks[c.kind](c.list) }));
  if (!isOpen(s)) body.push(s.out ? el('div', { className: 'msg-body' }, render(s.out, { copyLabel: W.thread.copyCode, copiedLabel: W.thread.copied, tableLabel: W.thread.copyTable })) : el('p', { className: 'help', textContent: A.noWords }), s.cut ? el('p', { className: 'help', textContent: A.cut }) : '');
  if (now) {
    li.setAttribute('aria-current', 'step');
    body.push(el('p', { className: 'agent-live', textContent: active.live }), active.asking ?? '');
    li.append(el('div', { className: 'agent-line' }, tick, ...name), el('div', { className: 'agent-body' }, ...body));
    return li;
  }
  if (!body.length) { li.append(el('div', { className: 'agent-line' }, tick, ...name)); return li; }
  const d = el('details', {}, el('summary', { className: 'agent-line' }, tick, ...name, s.ms ? el('span', { className: 'work-time', textContent: time(s.ms) }) : '', s.state === 'failed' ? el('span', { className: 'agent-first', textContent: `${A.failed}${s.out ? `: ${short(s.out, 160)}` : ''}` }) : s.changed && isOpen(s) ? el('span', { className: 'agent-first', textContent: A.changed.replace(/\.? Before.*$/, '.') }) : ''), el('div', { className: 'agent-body' }, ...body));
  d.dataset.key = s.id;
  li.append(d);
  return li;
}

function resultOf(job) {
  const t = troubles(job), r = job.result, all = () => [r.text, r.missing && `${A.missing}:\n${r.missing}`].filter(Boolean).join('\n\n');
  const own = [t.failed.length && A.troubleSteps(t.failed.map((s) => s.text)), t.denied.length && A.troubleDenied(t.denied), t.broken.length && A.troubleBroken(t.broken)].filter(Boolean);
  const words = { copyLabel: W.thread.copyCode, copiedLabel: W.thread.copied, tableLabel: W.thread.copyTable };
  return el('section', { className: 'part agent-result' }, el('h2', { textContent: A.result }), el('div', { className: 'msg-body' }, render(r.text, words)), r.cut ? el('p', { className: 'help', textContent: A.cut }) : null,
    r.missing || own.length ? el('div', { className: 'agent-missing' }, el('h3', { textContent: A.missing }), r.missing ? el('div', { className: 'msg-body' }, render(r.missing, words)) : null, ...own.map((o) => el('p', { className: 'where', textContent: o }))) : null,
    el('div', { className: 'get-row' }, act_(button(W.thread.copy, (e) => copy(all(), e.target), 'btn'), 'copy'), act_(button(A.saveText, () => saveText(job), 'btn'), 'save'), act_(button(A.sealIt, () => app.seal(textOf(job), 'text', ['Kabto Agent', job.model && modelName(job.model)].filter(Boolean).join(', ')), 'btn'), 'seal')), el('p', { className: 'help', textContent: A.sealLine }), r.check ? el('p', { className: r.check.unseen.length ? 'where agent-unseen' : 'help agent-seen', textContent: r.check.unseen.length ? A.unseen(r.check.n, r.check.unseen) : A.seen(r.check.n) }) : null, el('p', { className: 'help', textContent: A.check }));
}

/** The whole work as one text: the task, the result, what was checked, every step with its tools, the model and the day. */
function textOf(job) {
  const r = job.result, used = (s) => s.turns.flatMap((t) => t.results.filter((x) => !x.again)).map((x) => W.work.call(x.call?.builtIn ? x.call.extension : [x.call?.tool || x.name, x.call?.host].filter(Boolean).join(', '), x.state === 'denied' ? 'denied' : x.isError ? 'failed' : ''));
  const steps = job.plan.map((s, i) => `${i + 1}. [${s.state === 'done' ? 'x' : ' '}] ${s.text} (${[A.stepState[s.state], s.ms && time(s.ms), ...used(s)].filter(Boolean).join('; ')})\n\n   ${s.out.replace(/\n/g, '\n   ')}`.trimEnd());
  return new File([[`# ${short(job.task)}`, job.task, r && `## ${A.result}\n\n${r.text}`, r?.missing && `## ${A.missing}\n\n${r.missing}`, r?.check?.unseen.length && A.unseen(r.check.n, r.check.unseen), job.remarks.length && `## ${A.said}\n\n${job.remarks.map((x) => `- ${x.q ? `${x.q} ` : ''}${x.text}`).join('\n')}`, `## ${A.plan}\n\n${W.work.done(W.work.total(job.used.ms))}\n\n${steps.join('\n\n')}`, [job.model && A.model(modelName(job.model)), new Date(job.updatedAt ?? Date.now()).toISOString().slice(0, 10)].filter(Boolean).join('. ')].filter(Boolean).join('\n\n')], `${short(job.task, 50).replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'task'}.md`, { type: 'text/markdown' });
}
const saveText = (job) => { const f = textOf(job); download(f.name, f, 'text/markdown'); };

/** The question of the model, and the place for the answer. With it the work goes on where it was. */
function answerForm(job) {
  if (!remarkBox) { remarkBox = el('textarea', { id: 'agent-remark', rows: 2, maxLength: 2000 }); act_(remarkBox, 'remark'); }
  const go = (text) => {
    if (active) { toast(A.busy, true); return; }
    job.remarks.push({ text, seen: false, q: job.why.question });
    remarkBox.value = '';
    keep(job);
    goOn(job);
  };
  const send = () => { const text = remarkBox.value.trim(); if (text) go(text); else remarkBox.focus(); };
  remarkBox.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); send(); } };
  return el('div', { className: 'part agent-remark agent-question' }, el('p', { className: 'help', textContent: A.asksYou }), el('p', { className: 'agent-asked', textContent: job.why.question }), field(A.answer, remarkBox, A.answerHint),
    el('div', { className: 'get-row' }, act_(button(A.answerSend, send, 'btn btn-main'), 'answer'), act_(button(A.decide, () => go(A.decided), 'btn'), 'decide')));
}

function remarkForm(job, busy) {
  const done = job.state === 'done';
  if (!remarkBox) {
    remarkBox = el('textarea', { id: 'agent-remark', rows: 2, maxLength: 2000 });
    act_(remarkBox, 'remark');
  }
  const send = () => {
    const text = remarkBox.value.trim();
    if (!text) { remarkBox.focus(); return; }
    if (job.state === 'done' && active) { toast(A.busy, true); return; }
    remarkBox.value = '';
    job.remarks.push({ text, seen: false });
    keep(job);
    if (job.state === 'done') work(job, 'more'); else draw();
  };
  remarkBox.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); send(); } };
  return el('div', { className: 'part agent-remark' }, field(done ? A.remarkDone : A.remark, remarkBox, done ? A.remarkDoneHint : busy || job.state === 'paused' ? A.remarkHint : ''), el('div', { className: 'get-row' }, act_(button(A.add, send, 'btn'), 'add')));
}

/** The buttons, always in sight. */
function barOf(job, busy, change) {
  const main = (text, f, name) => act_(button(text, f, 'btn btn-main'), name), more = (text, f, name) => act_(button(text, f, 'btn'), name);
  const kind = job.why?.kind, list = [];
  const raise = () => limits(job.limits, () => { keep(job); draw(); });
  const checked = (then) => () => { job.plan = job.plan.filter((s) => !isOpen(s) || s.text.trim()); if (!job.plan.some(isOpen)) { toast(A.noSteps, true); draw(); return; } editing = false; then(); };
  if (busy) list.push(more(active.pausing ? A.pausing : A.pause, pause, 'pause'), more(A.stop, stop, 'stop'));
  else if (job.state === 'review') list.push(main(A.begin, checked(() => work(job, 'work')), 'go'), job.result ? null : more(A.another, () => work(job, 'plan'), 'another'), more(A.limits, raise, 'limits'), more(A.remove, () => drop(job), 'remove'));
  else if (change) list.push(main(A.editDone, checked(() => { keep(job); draw(); }), 'edited'));
  else if (job.state !== 'done') {
    const by = { steps: 5, calls: 10, minutes: 10 }[kind];
    if (by) list.push(main(A.more[kind], () => { job.limits[kind] = Math.min(MOST[kind], job.limits[kind] + by); work(job, 'work'); }, 'go'));
    else if (kind === 'noPlan') list.push(main(A.models, () => openModels(), 'models'), more(A.another, () => work(job, 'plan'), 'another'), more(A.own, () => { job.plan = makeSteps(['', '', '']); job.state = 'review'; delete job.why; keep(job); draw(); page().querySelector('.agent-step-text')?.focus(); }, 'own'));
    else if (kind !== 'ask') list.push(main(A.goOn, () => goOn(job), 'go'));
    if (kind === 'model' || kind === 'empty' || kind === 'repeat' || kind === 'same' || kind === 'plan') list.push(more(A.models, () => openModels(), 'models'));
    const next = job.plan.find(isOpen);
    if (next) list.push(more(A.skip, () => { next.state = 'failed'; next.out = A.skipped; keep(job); draw(); }, 'skip'), more(A.editSteps, () => { editing = true; draw(); page().querySelector('.agent-step-text')?.focus(); }, 'edit'));
    if (!by) list.push(more(A.limits, raise, 'limits'));
    list.push(more(A.remove, () => drop(job), 'remove'));
  } else list.push(more(A.remove, () => drop(job), 'remove'));
  return el('div', { className: 'agent-bar' }, ...list.filter(Boolean));
}
