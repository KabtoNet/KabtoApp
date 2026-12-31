// scene-view.js: the 3D view. The scene is made here from the words; a chat model is asked only when the person says so.
import * as store from './store.js';
import { converse } from './llm.js';
import { Drawing } from './draw3d.js';
import { MODEL_PROMPT, fromModel, layOut, placeOf, read, toNumbers } from './scene3d.js';
import { mesh } from './engine.js';
import { modelName, needsDownload, ready } from './models.js';
import { W, english } from './words.js';
import { $, button, catchFocus, copy, download, el, isAbort, linkBase, openMenu, painted, say as aloud, toast } from './ui.js';

const S = W.scene;
const ROUNDS = 260;
let ui = null;       // the nodes of the view, made once
let drawing = null;
let scene = null;
let said = [];       // the sentences that made the scene: they are the link
let shown = false;
let asking = null;   // the request to a model, while it runs
let numbers = null;
let cannot = [];

const FIRST = 'a cat with sunglasses on a red sofa';

/** The drawing stops when another part of the app is open. */
export function showScene(on) {
  shown = on;
  if (!drawing) return;
  if (on && !document.hidden) drawing.start(); else drawing.stop();
}
document.addEventListener('visibilitychange', () => showScene(shown));

export async function drawScene() {
  if (ui) { ui.fit(); return; }
  const canvas = el('canvas', { id: 'scene', tabIndex: 0 });
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', S.canvas);
  const state = el('p', { className: 'scene-state', textContent: S.preparing });
  const name = el('p', { className: 'scene-said' });
  const input = el('input', { id: 'scene-input', type: 'text', placeholder: S.placeholder, autocomplete: 'off', maxLength: 300, enterKeyHint: 'go' });
  input.setAttribute('aria-label', S.label);
  const note = el('div', { className: 'scene-note' });
  note.setAttribute('role', 'status');
  const ideas = el('div', { className: 'scene-ideas' });
  const save = button(S.save, () => saveMenu(save), 'btn');
  save.setAttribute('aria-expanded', 'false');
  const again = button(S.again, () => { scene = null; said = []; cannot = []; input.value = ''; draw(); input.focus(); }, 'btn');
  const form = el('form', { className: 'scene-form' }, input, el('button', { type: 'submit', className: 'btn btn-main', textContent: S.create }));
  form.onsubmit = (e) => { e.preventDefault(); say(input.value); };
  const stage = el('div', { className: 'scene-stage' }, canvas, state);
  $('view-scene').replaceChildren(el('h1', { className: 'sr-only', tabIndex: -1, textContent: S.title }), stage,
    el('div', { className: 'scene-under' }, el('div', { className: 'scene-bar' }, name, again, save), form, note, ideas, el('p', { className: 'help', textContent: S.local })));
  ui = { canvas, state, name, input, note, ideas, save, again, stage, fit() {
    if (!drawing) return;
    const r = stage.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(1_400_000 / Math.max(1, r.width * r.height)));
    if (!r.width) return;
    const before = drawing.size.join();
    drawing.resize(r.width * k, r.height * k);
    if (numbers && before !== drawing.size.join()) drawing.fit(numbers.box, numbers.look);
  } };
  // A link carries the sentences, not a picture.
  const from = new URLSearchParams(location.hash.slice(1)).getAll('say').slice(0, 20).map((t) => t.slice(0, 300));
  for (const t of from) { const r = read(t, scene); if (r.did !== 'nothing') { scene = r.scene; said.push(t); } }
  // The words and the box first: a graphics card can take seconds to start, and what is asked meanwhile is drawn then.
  save.disabled = true;
  canvas.style.visibility = 'hidden'; // black until the card is ready
  draw();
  await painted();
  let card = null;
  try {
    card = new Drawing(canvas, { onState(what, n) {
      if (what === 'lost') { state.textContent = S.lost; return; }
      state.textContent = scene?.spin ? '' : n ? S.clean(n, ROUNDS) : S.drawing;
      state.hidden = n >= ROUNDS || !!scene?.spin;
    } });
    card.rounds = ROUNDS;
    await card.ready();
    drawing = card;
    handle(canvas);
    canvas.style.visibility = '';
    save.disabled = false;
  } catch (e) {
    console.error(e);
    drawing = null;
    stage.replaceChildren(el('p', { className: 'game-none', textContent: S.noCard }));
    form.hidden = save.hidden = true;
    ideas.replaceChildren();
    return;
  }
  new ResizeObserver(() => ui.fit()).observe(stage);
  draw();
  showScene(shown);
}

function draw() {
  ui.input.placeholder = scene ? S.placeholderNext : S.placeholder;
  ui.name.textContent = ui.name.title = scene ? said[0] : '';
  ui.again.hidden = !scene;
  const now = scene ?? read(FIRST).scene;
  if (drawing) {
    numbers = toNumbers(layOut(now));
    ui.fit();
    drawing.scene(numbers.numbers, placeOf(now));
    drawing.fit(numbers.box, numbers.look);
    drawing.spin = now.spin ? 0.7 : 0;
    ui.state.hidden = false;
  }
  const ideas = scene ? [...S.next.filter((t) => !(scene.spin && t === S.next[5])), ...(scene.spin ? [S.stop] : [])] : S.first;
  ui.ideas.replaceChildren(...ideas.map((t) => button(t, () => say(t === S.stop ? 'stop spinning' : english.get(t) ?? t), 'btn')));
  drawNote();
}

function drawNote(text = '') {
  const kids = [];
  if (asking) kids.push(el('span', { textContent: S.building }), button(W.composer.stop, () => asking?.abort(), 'btn-text'));
  else {
    if (text) kids.push(el('span', { textContent: text }));
    else if (cannot.length) kids.push(el('span', { textContent: S.unknown(cannot) }));
    if (cannot.length || text) {
      const { model } = store.getSettings();
      if (model && !needsDownload()) { const b = button(S.ask(modelName(model)), () => askModel(), 'btn'); b.title = S.askHint(modelName(model)); kids.push(b); }
      else kids.push(button(S.needModel, () => askModel(), 'btn-text'));
    }
  }
  ui.note.replaceChildren(...kids);
}

let wanted = '';
function say(text) {
  text = text.trim();
  if (!text) { ui.input.focus(); return; }
  if (asking) return;
  wanted = text;
  const r = read(text, scene);
  cannot = r.unknown.slice(0, 5);
  if (r.did === 'nothing') { drawNote(cannot.length ? '' : S.nothing); return; }
  said = r.did === 'new' ? [text] : [...said, text];
  if (r.did === 'new' && r.scene.parts) delete r.scene.parts;
  scene = r.scene;
  ui.input.value = '';
  draw();
}

/* ---------- a model builds it ---------- */

async function askModel() {
  if (asking || !ready(askModel)) return;
  const { provider, baseUrl, model } = store.getSettings();
  asking = new AbortController();
  drawNote();
  let text = '';
  let bad = '';
  try {
    for await (const e of converse({ provider, baseUrl, key: store.getKey({ provider, baseUrl }), model, messages: [{ role: 'system', content: MODEL_PROMPT }, { role: 'user', content: wanted }], signal: asking.signal })) if (e.type === 'text') text += e.text;
    const parts = fromModel(text);
    if (parts) {
      const around = read(wanted).scene;
      scene = { ...around, things: [], parts };
      said = [wanted];
      cannot = [];
      ui.input.value = '';
    } else bad = S.failed;
  } catch (e) { if (!isAbort(e)) bad = e.message || S.failed; }
  asking = null;
  if (bad) drawNote(bad); else draw();
}

/* ---------- saving ---------- */

const fileName = () => (said[0] ?? FIRST).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'scene';
async function busy(text, act) {
  ui.save.disabled = true;
  ui.state.hidden = false;
  ui.state.textContent = text;
  aloud(text);
  try { await act(); toast(S.saved); } catch (e) { console.error(e); toast(e.message === 'film' ? S.noFilm : S.saveFailed, true); }
  ui.save.disabled = false;
  catchFocus(ui.save);
  drawing?.again();
}

function saveMenu(from) {
  const item = (name, line, act) => ({ name, line, act });
  openMenu(from, S.saveTitle, [{ title: S.saveTitle, items: [
    item(S.picture, S.pictureLine, () => busy(S.working(0), async () => {
      const keep = { ...drawing.camera };
      const blob = await drawing.picture(1920, 1080, 200, (n) => { ui.state.textContent = S.working(Math.round(n / 2)); });
      Object.assign(drawing.camera, keep);
      download(`${fileName()}.png`, blob, 'image/png');
    })),
    item(S.film, S.filmLine, () => busy(S.filming, film)),
    item(S.glb, S.glbLine, () => busy(S.meshing, () => solid('glb', 'model/gltf-binary'))),
    item(S.stl, S.stlLine, () => busy(S.meshing, () => solid('stl', 'model/stl'))),
    item(S.link, S.linkLine, async () => {
      const list = said.length ? said : [FIRST];
      await copy(`${linkBase}#${new URLSearchParams([['v', 'scene'], ...list.map((t) => ['say', t])])}`, el('span'));
      toast(S.linkCopied);
    }),
  ].filter((o) => o.name !== S.link || !scene?.parts) }]);
}

async function solid(kind, type) {
  const { file } = await mesh(numbers.numbers, kind, 220);
  if (!file) throw new Error('empty');
  download(`${fileName()}.${kind}`, file, type);
}

// One turn, taken from the canvas as it is drawn.
async function film() {
  const type = ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => globalThis.MediaRecorder?.isTypeSupported(t));
  if (!type || !ui.canvas.captureStream) throw new Error('film');
  const was = { spin: drawing.spin, turn: drawing.camera.turn };
  const rec = new MediaRecorder(ui.canvas.captureStream(30), { mimeType: type, videoBitsPerSecond: 12_000_000 });
  const pieces = [];
  rec.ondataavailable = (e) => pieces.push(e.data);
  drawing.last = performance.now();
  drawing.spin = (2 * Math.PI) / 6;
  rec.start();
  await new Promise((r) => { setTimeout(r, 6050); });
  await new Promise((r) => { rec.onstop = r; rec.stop(); });
  drawing.spin = was.spin;
  drawing.camera.turn = was.turn;
  download(`${fileName()}.${type.includes('mp4') ? 'mp4' : 'webm'}`, new Blob(pieces, { type }), type);
}

/* ---------- turning around it ---------- */

function handle(canvas) {
  const cam = () => drawing.camera;
  const on = new Map();
  let apart = 0;
  const turn = (dx, dy) => { cam().turn -= dx * 0.008; cam().tilt = Math.min(1.45, Math.max(-0.05, cam().tilt + dy * 0.006)); drawing.again(); };
  const near = (k) => { cam().far = Math.min(40, Math.max(0.6, cam().far * k)); drawing.again(); };
  canvas.onpointerdown = (e) => { on.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId); };
  canvas.onpointermove = (e) => {
    const was = on.get(e.pointerId);
    if (!was) return;
    on.set(e.pointerId, [e.clientX, e.clientY]);
    if (on.size === 1) { turn(e.clientX - was[0], e.clientY - was[1]); return; }
    const [a, b] = [...on.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (apart) near(apart / d);
    apart = d;
  };
  canvas.onpointerup = canvas.onpointercancel = (e) => { on.delete(e.pointerId); apart = 0; };
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); near(Math.exp(Math.sign(e.deltaY) * Math.min(0.2, Math.abs(e.deltaY) * 0.0012))); }, { passive: false });
  canvas.onkeydown = (e) => {
    const step = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, 14], ArrowDown: [0, -14] }[e.key];
    if (step) { e.preventDefault(); turn(...step); } else if (e.key === '+' || e.key === '-') near(e.key === '+' ? 0.9 : 1.1);
  };
}
