// teach-view.js: the Teach view. Small models learn from a text, on this device, with Kabto's own engine, and are kept with their names.
import { Brain, fit, forgetOne as forgetModel, keep, kept, listKept, SIZES } from './engine.js';
import { ACCEPT, readFile } from './files.js';
import { corrections, forgetOne } from './learned.js';
import { STORIES } from './stories.js';
import { look, sentences } from './teach-text.js';
import { W } from './words.js';
import { DATES } from './words.js'; // alone: the line above is what the test of a new version changes
import { $, app, button, catchFocus, confirmIt, download, el, field, isAbort, say, toast } from './ui.js';

const T = W.teach;
const MOST_TEXT = 3_000_000, LEAST_TEXT = 2000;
const MINUTE = 60_000;
let ui = null;
let brain = null;  // the engine with the model that is open
let now = null;    // {about, whole}: what is kept of it, see engine.js. whole.run holds how it learned
let busy = '';     // '' | 'learn' | 'teach' | 'open'

export async function drawTeach() {
  if (ui) { drawCorrections(); if (!busy) await drawList(); return; } // a loaded file can have brought some
  const section = (...kids) => el('section', { className: 'part', hidden: true }, ...kids);
  ui = { list: section(), live: section(), use: el('div', { hidden: true }), make: section(), known: section() };
  ui.live.classList.add('teach-live');
  ui.make.hidden = ui.known.hidden = false;
  $('view-teach').replaceChildren(el('div', { className: 'page' },
    el('h1', { tabIndex: -1, textContent: T.title }), el('p', { className: 'page-line', textContent: T.line }), el('p', { className: 'teach-honest', textContent: T.honest }),
    ui.list, ui.live, ui.use, ui.make, ui.known));
  drawMake();
  drawCorrections();
  const list = await listKept();
  if (list.length && !busy) await openKept(list[0], false); // the next visit starts with the last one
  await drawList();
}

function setBusy(what) {
  busy = what;
  ui.make.hidden = what === 'learn';
  for (const part of [ui.list, ui.use, ui.make]) for (const b of part.querySelectorAll('button, input, textarea, select')) { if (what) { b.dataset.was ??= b.disabled ? '1' : ''; b.disabled = true; } else if (b.dataset.was !== undefined) { b.disabled = !!b.dataset.was; delete b.dataset.was; } }
  ui.checkText?.();
}
const problem = (e) => { console.error(e); return T.errors[e.message] ?? T.errors.memory; };
const tidy = (t) => t.replace(/\n{3,}/g, '\n\n').replace(/\uFFFD+$/, ''); // the last piece can be half a letter
const some = (t, n) => (t.length > n ? `${t.slice(0, n)}...` : t);

/* ---------- the models that are kept ---------- */

async function drawList() {
  const list = await listKept();
  ui.list.hidden = !list.length;
  ui.makeTitle.textContent = list.length ? T.makeAnother : T.makeTitle;
  ui.list.replaceChildren(el('h2', {}, T.models, el('span', { className: 'count', textContent: list.length })), el('p', { className: 'part-line', textContent: T.modelsLine }),
    ...list.map((m) => {
      const name = m.name || T.noName, on = now?.about.id === m.id;
      const go = on ? el('span', { className: 'row-state', textContent: T.isOpen }) : button(T.open, () => openKept(m), 'btn');
      if (!on) { go.setAttribute('aria-label', T.openFor(name)); go.disabled = !!busy; }
      return el('div', { className: 'row learned' }, el('div', {}, el('p', { className: 'row-name', textContent: name }),
        el('p', { className: 'row-line', textContent: T.row(T.from(m.chars), T.states[m.why] ?? '', new Date(m.when).toLocaleDateString(DATES, { month: 'short', day: 'numeric' })) })), go);
    }));
}

async function openKept(about, show = true) {
  if (busy) return;
  setBusy('open');
  try {
    const whole = await kept(about.id), next = await Brain.open(whole.file, whole.text || '');
    brain?.end();
    brain = next;
    now = { about, whole };
  } catch (e) { console.error(e); toast(T.errors.gone, true); setBusy(''); return; }
  setBusy('');
  if (now.about.why === 'learn') now.about.why = 'cut'; // the tab was closed while it learned
  drawAll();
  if (!show) return;
  await drawList();
  (ui.live.hidden ? ui.use : ui.live).querySelector('h2')?.focus();
  scrollTo(ui.live.hidden ? ui.use : ui.live);
}
const scrollTo = (node) => node.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });

async function save(whole = true) {
  try { await keep(now.about, whole ? now.whole : null); return true; } catch (e) { console.error(e); return false; }
}
async function removeIt() {
  if (busy || !await confirmIt(T.removeAsk)) return;
  await forgetModel(now.about.id).catch(() => {});
  brain?.end();
  brain = now = null;
  toast(T.removed);
  drawAll();
  await drawList();
  ui.makeTitle.focus();
}

/* ---------- making one ---------- */

function drawMake() {
  const text = el('textarea', { id: 'teach-text', rows: 8, placeholder: T.paste, spellcheck: false });
  const count = el('p', { className: 'help', id: 'teach-count' }), odd = el('p', { className: 'teach-odd' }), clean = button(T.clean, () => cleanIt(), 'btn'), oddBox = el('div', { hidden: true }, odd, clean);
  text.setAttribute('aria-describedby', count.id);
  odd.setAttribute('role', 'status');
  const name = el('input', { type: 'text', maxLength: 60, placeholder: T.noName, autocomplete: 'off' });
  const file = el('input', { type: 'file', hidden: true, accept: ACCEPT.replace('image/*,', '') }), openFile = el('input', { type: 'file', hidden: true, accept: '.kbt' });
  const start = button(T.start, () => learnNew(), 'btn btn-main');
  const size = choice(Object.entries(T.sizes), 'fit'), time = choice(Object.entries(T.times), '5');
  let note = '', wait = 0;
  const check = () => {
    const n = text.value.trim().length;
    count.textContent = [T.amount(n), note].filter(Boolean).join(' ');
    start.disabled = !!busy || n < LEAST_TEXT;
  };
  const checkKind = () => { const kind = look(text.value); oddBox.hidden = !kind; odd.textContent = kind ? T.odd[kind] : ''; clean.hidden = kind !== 'page' && kind !== 'data'; };
  const put = (t, from, cut = false) => {
    const long = t.length > MOST_TEXT;
    text.value = long ? t.slice(0, t.lastIndexOf('\n', MOST_TEXT) + 1 || MOST_TEXT) : t;
    note = long || cut ? T.cut(text.value.length) : '';
    if (from) name.value = from;
    check(); checkKind();
  };
  const cleanIt = () => { const t = sentences(text.value); if (t.length < LEAST_TEXT) { odd.textContent = T.cleanedLittle; clean.hidden = true; return; } put(t); toast(T.cleaned(t.length)); text.focus(); };
  text.oninput = () => { note = ''; check(); clearTimeout(wait); wait = setTimeout(checkKind, 300); };
  file.onchange = async () => {
    const f = file.files[0];
    file.value = '';
    if (!f || busy) return;
    count.textContent = T.reading;
    oddBox.hidden = true;
    try {
      const { parts, cut } = await readFile(f, { text: MOST_TEXT }); // the same reader as in the chat: PDF, Word and the others too
      put(parts.map((p) => p.text).join('\n\n'), f.name.replace(/\.[^.]*$/, '').slice(0, 60), cut);
    } catch (e) { check(); oddBox.hidden = false; clean.hidden = true; odd.textContent = W.files.errors[e.kind] ?? T.errors.file; } // it stays there: a message that goes away is missed
  };
  openFile.onchange = () => openIt(openFile);
  ui.makeTitle = el('h2', { tabIndex: -1, textContent: T.makeTitle });
  Object.assign(ui, { text, name, size, time, start, checkText: check });
  ui.make.replaceChildren(ui.makeTitle,
    el('div', { className: 'field' }, el('label', { htmlFor: text.id, textContent: T.text }), text, count), oddBox,
    el('div', { className: 'get-row' }, button(T.example, () => put(STORIES(), T.storiesName), 'btn'), button(T.file, () => file.click(), 'btn'), file),
    el('div', { className: 'teach-choices' }, field(T.name, name), field(T.time, time), field(T.size, size)),
    el('div', { className: 'get-row' }, start, button(T.openFile, () => openFile.click(), 'btn'), openFile));
  check();
}
function choice(list, value) { const s = el('select', {}, ...list.map(([k, v]) => el('option', { value: k, textContent: v }))); s.value = value; return s; }

async function openIt(input) {
  const f = input.files[0];
  input.value = '';
  if (!f || busy) return;
  try {
    const file = new Uint8Array(await f.arrayBuffer()), next = await Brain.open(file, '');
    brain?.end();
    brain = next;
    now = { about: { id: newId(), name: f.name.replace(/\.[^.]*$/, '').slice(0, 60), when: Date.now(), chars: 0, why: 'file' }, whole: { file, text: '' } };
  } catch (e) { toast(problem(e), true); return; }
  if (!await save()) toast(T.errors.storage, true);
  drawAll();
  await drawList();
  ui.use.querySelector('h2')?.focus();
}
const newId = () => Math.random().toString(36).slice(2, 12);

/* ---------- learning ---------- */

async function learnNew() {
  const text = ui.text.value.slice(0, MOST_TEXT);
  if (busy || text.trim().length < LEAST_TEXT) return;
  const size = SIZES[ui.size.value] ?? fit(text.length);
  brain?.end();
  brain = new Brain();
  now = { about: { id: newId(), name: ui.name.value.trim() || some(text.trim().split('\n')[0].trim(), 40) || T.noName, when: Date.now(), chars: text.length, why: 'learn' },
    whole: { file: null, text, run: { begin: beginnings(text)[0] ?? '\n', from: 0, used: 0, until: Number(ui.time.value) * MINUTE, step: 0, exams: [], own: [], samples: [] } } };
  await learn(size);
}

/** The rest of a run that was stopped, or more time for one that has finished. minutes 0: the rest. */
async function learnMore(minutes) {
  if (busy) return;
  const { whole, about } = now, text = whole.text || ui.text.value.slice(0, MOST_TEXT);
  if (text.trim().length < LEAST_TEXT) { toast(T.moreNoText, true); return; }
  if (!whole.text) { whole.text = text; about.chars = text.length; delete whole.run; }
  const run = whole.run ??= { begin: beginnings(text)[0] ?? '\n', from: 0, used: 0, until: 0, step: 0, exams: [], own: [], samples: [] };
  if (minutes) { run.from = run.used; run.until = run.used + minutes * MINUTE; run.stale = 0; }
  about.why = 'learn';
  setBusy('open');
  try {
    const next = await Brain.open(whole.last ?? whole.file, text);
    brain?.end();
    brain = next;
  } catch (e) { toast(problem(e), true); setBusy(''); return; }
  await learn(null);
}

async function learn(size) {
  const mine = brain, here = now, { whole, about } = now, { run } = whole;
  let quarter = 0, safe = true, stored = !size;
  const store = async () => { if (whole.file && now === here && !await save() && safe) { safe = false; drawLive(); } };
  Object.assign(here, { preparing: true, safe: () => safe });
  ui.use.hidden = true;
  setBusy('learn');
  drawLive();
  say(T.preparing);
  ui.stop.focus({ preventScroll: true });
  scrollTo(ui.live);
  try {
    const end = await mine.train({ text: whole.text, size, begin: run.begin, from: run.from, used: run.used, until: run.until, step: run.step, best: run.best, stale: run.stale,
      onReady: (i) => { Object.assign(run, { weights: i.weights, words: i.words, team: i.team }); here.preparing = false; drawLive(); },
      onNote: (n) => {
        Object.assign(run, { step: n.step, used: n.used, ms: n.ms, stale: n.stale, best: n.best });
        if (Number.isFinite(n.loss)) { run.own.push([n.used, n.loss]); if (run.own.length > 400) run.own = run.own.filter((p, i) => i % 2); }
        if (Number.isFinite(n.exam)) run.exams.push([n.used, n.exam]);
        if (n.sample) run.samples.push([n.used, tidy(n.sample)]);
        if (n.file) whole.file = n.file;
        if (n.last) whole.last = n.last;
        if (n.last || (n.file && !stored)) { stored = true; store(); } // at once, so that the text is not lost, then every half minute
        drawLive();
        const q = Math.floor(4 * (n.used - run.from) / (run.until - run.from));
        if (q > quarter && q < 4) { quarter = q; say(`${T.running(T.left((run.until - n.used) / 1000))} ${verdict(run)}`); }
      } });
    Object.assign(run, { step: end.step, used: end.used, best: end.best, stale: end.stale });
    run.samples.push([end.used, tidy(end.sample)]);
    about.why = end.why;
    about.when = Date.now();
    whole.last = end.last;
    if (end.old) { brain = await Brain.open(whole.file, whole.text); mine.end(); } else whole.file = await mine.pack();
  } catch (e) {
    if (isAbort(e)) return;
    mine.end();
    toast(problem(e), true);
    say(T.errors[e.message] ?? T.errors.memory);
    // What was saved on the way is still good.
    if (whole.file) { about.why = 'cut'; try { brain = await Brain.open(whole.file, whole.text); } catch { brain = now = null; } } else brain = now = null;
  }
  setBusy('');
  if (now && !await save()) toast(T.errors.storage, true);
  drawAll();
  await drawList();
  if (now) { say(T.ended[about.why] ?? ''); (ui.live.querySelector('h2')).focus({ preventScroll: true }); } else ui.start.focus();
}

/** In plain words: does it get better? From the exams on the part it never saw. */
function verdict({ exams }) {
  if (exams.length < 4) return T.early;
  const last = exams.at(-1), best = exams.reduce((a, b) => (b[1] < a[1] ? b : a)), since = exams.length - 1 - exams.indexOf(best);
  if (since >= 2) return last[1] > best[1] * 1.01 ? T.heart : T.flat;
  const before = exams.at(-4)[1];
  return before - best[1] > 0.05 ? T.better : T.slower;
}

/* ---------- what is seen while it learns, and after ---------- */

function drawAll() { drawLive(); drawUse(); }

function drawLive() {
  const run = now?.whole.run;
  ui.live.hidden = !run;
  if (!run) return;
  if (ui.live.dataset.of !== now.about.id || !ui.live.firstChild) {
    ui.live.dataset.of = now.about.id;
    ui.name2 = el('h2', { tabIndex: -1 });
    ui.line = el('p', { className: 'teach-line' });
    ui.bar = el('progress', { max: 1 });
    ui.bar.setAttribute('aria-label', T.progress);
    ui.better = el('p', { className: 'teach-better' });
    ui.close = el('p', { className: 'help' });
    ui.stop = button(T.stop, () => { ui.stop.disabled = true; brain?.stop(); }, 'btn');
    const sample = () => { const title = el('p', { className: 'label' }), text = el('pre', { className: 'text' }); return { title, text, box: el('div', {}, title, text) }; };
    ui.was = sample(); ui.is = sample();
    ui.pair = el('div', { className: 'teach-pair' }, ui.was.box, ui.is.box);
    ui.all = el('div', { className: 'row-body' });
    ui.allBox = el('details', { className: 'row' }, el('summary', {}, el('span', { className: 'row-name', textContent: T.onTheWay })), ui.all);
    ui.facts = el('p', { className: 'help' });
    ui.chart = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    ui.chart.setAttribute('viewBox', '0 0 700 200');
    ui.chart.setAttribute('role', 'img');
    ui.legend = el('div', { className: 'teach-legend' });
    ui.numbers = el('details', { className: 'row' }, el('summary', {}, el('span', { className: 'row-name', textContent: T.numbers })),
      el('div', { className: 'row-body' }, el('figure', { className: 'teach-chart' }, ui.chart, ui.legend), el('p', { className: 'help', textContent: T.chartLine }), ui.facts));
    ui.numbers.ontoggle = () => drawChart();
    ui.live.replaceChildren(ui.name2, ui.line, ui.bar, ui.better, el('div', { className: 'get-row' }, ui.stop), ui.close, ui.pair, el('div', { className: 'teach-more' }, ui.allBox, ui.numbers));
  }
  const learning = busy === 'learn', put = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  const { used, from, until, exams, samples } = run;
  put(ui.name2, now.about.name || T.noName);
  put(ui.line, learning ? (now.preparing ? T.preparing : T.running(T.left((until - used) / 1000))) : T.ended[now.about.why] ?? '');
  ui.bar.hidden = !learning;
  ui.bar.value = Math.min(1, (used - from) / (until - from));
  ui.stop.hidden = !learning;
  if (now.preparing || !learning) ui.stop.disabled = false;
  const steps = run.step > 4 && run.ms ? (until - from) / run.ms : Infinity;
  put(ui.better, [learning && !now.preparing ? verdict(run) : '', exams.length > 1 ? T.choices(near(Math.min(...exams.map((e) => e[1]))), near(exams[0][1])) : '', learning && steps < 120 ? T.slow(Math.round(steps)) : ''].filter(Boolean).join(' '));
  ui.close.hidden = !learning;
  put(ui.close, now.safe?.() === false ? T.notSaved : T.closing);
  // Then and now: with the same beginning and the same chance.
  const last = samples.at(-1), first = samples.length > 1 ? samples[samples.length > 6 ? Math.floor(samples.length / 4) : 0] : null;
  ui.pair.hidden = !last;
  if (last) {
    ui.was.box.hidden = !first;
    if (first) { put(ui.was.title, T.earlier(first[0] / 1000)); written(ui.was.text, run.begin, first[1]); }
    put(ui.is.title, learning ? T.now : T.last);
    written(ui.is.text, run.begin, last[1]);
  }
  ui.allBox.hidden = samples.length < 3;
  if (ui.all.childElementCount !== samples.length * 2) ui.all.replaceChildren(...samples.flatMap(([at, text]) => { const pre = el('pre', { className: 'text' }); written(pre, run.begin, text); return [el('p', { className: 'label', textContent: T.earlier(at / 1000) }), pre]; }));
  put(ui.facts, run.weights ? `${T.facts(run.weights, run.words, run.team)}, ${T.steps(run.step)}` : '');
  if (ui.numbers.open) drawChart();
}
/** The number of pieces it hesitates between: e to the power of the loss. */
const near = (loss) => { const n = Math.exp(loss); return n < 10 ? n.toFixed(1) : n < 20 ? Math.round(n) : Math.round(n / 10) * 10; };
/** What was given is bold, what the model wrote is not. */
function written(node, begin, text) { if (node.dataset.text === text) return; node.dataset.text = text; node.replaceChildren(el('b', { textContent: begin.trimStart() }), text.trimEnd()); }

function drawChart() {
  const { own, exams, until, used } = now.whole.run, all = Math.max(until, used), top = Math.ceil(Math.max(1, ...own.map((p) => p[1]), ...exams.map((p) => p[1])));
  const at = (s, v) => `${(34 + (s / all) * 656).toFixed(1)},${(182 - (v / top) * 170).toFixed(1)}`;
  const node = (tag, more, text) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(more)) n.setAttribute(k, v); if (text) n.textContent = text; return n; };
  const kids = [];
  for (let v = 0; v <= top; v += Math.max(1, Math.ceil(top / 4))) kids.push(node('line', { x1: 34, x2: 690, y1: 182 - (v / top) * 170, y2: 182 - (v / top) * 170, class: 'grid' }), node('text', { x: 26, y: 186 - (v / top) * 170, 'text-anchor': 'end' }, String(v)));
  if (own.length) kids.push(node('polyline', { points: own.map((p) => at(...p)).join(' '), class: 'own' }));
  if (exams.length) { const [cx, cy] = at(...exams.at(-1)).split(','); kids.push(node('polyline', { points: exams.map((p) => at(...p)).join(' '), class: 'held' }), node('circle', { cx, cy, r: 4, class: 'held-dot' })); }
  ui.chart.replaceChildren(...kids);
  const mine = own.length ? own.at(-1)[1].toFixed(2) : '-', other = exams.length ? exams.at(-1)[1].toFixed(2) : '-';
  ui.chart.setAttribute('aria-label', T.chart(mine, other));
  ui.legend.replaceChildren(el('span', { className: 'own' }, `${T.lossOwn} `, el('b', { textContent: mine })), el('span', { className: 'held' }, `${T.lossHeld} `, el('b', { textContent: other })));
}

/** Three beginnings taken from the text: the first words of lines that look like sentences. */
function beginnings(text) {
  const lines = text.split('\n').map((l) => l.trim()).filter((l) => /^\p{L}/u.test(l) && l.length > 25);
  const out = [];
  for (const k of [0.1, 0.45, 0.8]) { const l = lines[Math.floor(lines.length * k)], b = l && (l.includes(' ') ? l.split(/\s+/).slice(0, 3).join(' ') : l.slice(0, 6)); if (b && !out.includes(b)) out.push(some(b, 40)); }
  return out;
}

/* ---------- using it ---------- */

function drawUse() {
  ui.use.hidden = !now;
  if (!now) { ui.use.replaceChildren(); return; }
  const { about, whole } = now, { run } = whole;
  const thread = el('div', { className: 'teach-thread' });
  thread.setAttribute('role', 'log');
  thread.setAttribute('aria-label', T.tryTitle);
  const start = el('input', { type: 'text', autocomplete: 'off', maxLength: 400 }), right = el('input', { type: 'text', autocomplete: 'off', maxLength: 400 });
  const free = choice(Object.entries(T.frees).sort((a, b) => a[0] - b[0]), '0.7'), told = el('p', { className: 'help' });
  told.setAttribute('role', 'status');
  let seed = 1, asked = '', writing = false;
  const model = brain;
  const write = async (from, turn, heat = Number(free.value)) => {
    if (busy || writing || !from.trim()) { if (!from.trim()) start.focus(); return; }
    writing = true;
    try {
      const more = tidy(await model.write(from, { count: 70, heat, seed: seed++ })).trimEnd();
      if (!turn) {
        turn = el('pre', { className: 'text' }, el('b', { textContent: from }));
        const onward = button(T.onward, () => write(turn.textContent, turn), 'btn-text');
        thread.append(el('div', { className: 'teach-turn' }, turn, onward));
        while (thread.childElementCount > 30) thread.firstChild.remove();
        asked = from;
        correct.label.textContent = T.correctFor(some(asked, 60));
      }
      turn.append(more);
      thread.scrollTop = thread.scrollHeight;
    } catch (e) { if (!isAbort(e)) toast(problem(e), true); }
    writing = false;
  };
  const send = () => { const from = start.value.trimEnd(); if (from.trim()) start.value = ''; write(from); };
  start.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); send(); } };
  const teach = async () => {
    const ask = start.value.trimEnd() || asked, answer = right.value.trim();
    if (busy || !ask || !answer) { (ask ? right : start).focus(); return; }
    setBusy('teach');
    told.setAttribute('aria-live', 'off'); // the steps are only shown, the end is said
    told.textContent = T.teaching(0);
    let n = 0, good = false;
    try {
      const r = await model.teach(ask, ` ${answer}\n`, (o) => { n = o.step; told.textContent = T.teaching(n); });
      good = r.ok && r.knows;
      told.setAttribute('aria-live', 'polite');
      told.textContent = good ? T.taught(n) : T.taughtNot;
      whole.file = await model.pack();
      delete whole.last; // from now on it learns on from what it was taught
      if (run) delete run.best;
      if (!await save()) toast(T.errors.storage, true);
    } catch (e) { if (isAbort(e)) return; told.setAttribute('aria-live', 'polite'); told.textContent = problem(e); }
    setBusy('');
    if (good) { start.value = ''; right.value = ''; write(ask, null, 0); }
    catchFocus(right);
  };
  right.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); teach(); } };
  const correct = field(T.correctAny, right, T.correctHint);
  correct.label = correct.querySelector('label');
  const ideas = beginnings(whole.text).map((b) => button(b, () => write(b), 'btn'));

  const name = el('input', { type: 'text', maxLength: 60, value: about.name, placeholder: T.noName, autocomplete: 'off' });
  name.onchange = async () => { about.name = name.value.trim(); if (!await save(false)) toast(T.errors.storage, true); drawLive(); await drawList(); };
  const fileName = () => (about.name || T.noName).normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'my-model';
  const give = async (ending, make) => { try { download(`${fileName()}.${ending}`, await make(), 'application/octet-stream'); } catch (e) { toast(problem(e), true); } };
  const gguf = () => model.gguf(about.name || T.noName);
  const part = (title, line, ...kids) => el('section', { className: 'part' }, el('h2', { textContent: title, tabIndex: -1 }), el('p', { className: 'part-line', textContent: line }), ...kids);
  const pair = (line, ...buttons) => el('div', { className: 'row learned' }, el('p', { className: 'row-line', textContent: line }), ...buttons);

  const rest = run && about.why !== 'time' && about.why !== 'heart' && run.until - run.used > 5000 ? run.until - run.used : 0;
  const longer = choice([...(rest ? [['0', T.rest(T.left(rest / 1000))]] : []), ...Object.entries(T.times)], rest ? '0' : '5');
  const goOn = el('section', { className: 'part teach-longer', hidden: about.why === 'heart' }, el('div', { className: 'teach-choices' }, field(T.moreFor, longer)), el('div', { className: 'get-row' }, button(T.more, () => learnMore(Number(longer.value)), rest ? 'btn btn-main' : 'btn')), whole.text ? null : el('p', { className: 'help', textContent: T.moreNoText }));
  ui.use.replaceChildren(rest ? goOn : '',
    part(T.tryTitle, T.tryLine, thread, field(T.begin, start, T.beginHint), el('div', { className: 'get-row' }, button(T.write, send, 'btn btn-main'), free),
      ideas.length ? el('p', { className: 'label teach-ideas', textContent: T.ideas }) : null, ideas.length ? el('div', { className: 'get-row' }, ...ideas) : null,
      el('div', { className: 'teach-correct' }, correct, el('div', { className: 'get-row' }, button(T.teach, teach, 'btn')), told)),
    rest ? '' : goOn,
    part(T.keepTitle, T.keepLine, pair(T.kbtLine, button(T.kbt, () => give('kbt', () => model.pack()), 'btn')),
      pair(T.ggufLine, button(T.gguf, () => give('gguf', gguf), 'btn')),
      pair(W.seal.fromAppLine, button(W.seal.fromApp, async () => { try { app.seal(new File([await gguf()], `${fileName()}.gguf`), 'model', 'Kabto Teach'); } catch (e) { toast(problem(e), true); } }, 'btn')),
      el('p', { className: 'help', textContent: T.share }), field(T.rename, name), el('div', { className: 'get-row' }, button(T.remove, removeIt, 'btn btn-danger'))));
  free.setAttribute('aria-label', T.free);
}

/* ---------- the corrections of the chats ---------- */

function drawCorrections() {
  const list = corrections();
  ui.known.replaceChildren(...[el('h2', { tabIndex: -1 }, T.correctionsTitle, el('span', { className: 'count', textContent: list.length || '' })), el('p', { className: 'part-line', textContent: T.correctionsLine }),
    ...(list.length ? list.map((c) => {
      const b = button(T.forget, () => { forgetOne(c.id); drawCorrections(); catchFocus(ui.known.querySelector('.learned button') ?? ui.known.querySelector('h2')); }, 'btn');
      b.setAttribute('aria-label', T.forgetFor(c.ask.slice(0, 80)));
      return el('div', { className: 'row learned' }, el('div', {}, el('p', { className: 'row-name', textContent: c.ask }), el('p', { className: 'row-line', textContent: c.answer })), b);
    }) : [el('p', { className: 'part-line', textContent: T.noCorrections })]),
    list.length ? el('div', { className: 'get-row' }, button(T.exportCorrections, () => download('kabto-corrections.jsonl', corrections().map((c) => JSON.stringify({ messages: [{ role: 'user', content: c.ask }, { role: 'assistant', content: c.answer }] })).join('\n'), 'application/jsonl'), 'btn')) : null,
    list.length ? el('p', { className: 'help', textContent: T.exportHint }) : null].filter(Boolean));
}
