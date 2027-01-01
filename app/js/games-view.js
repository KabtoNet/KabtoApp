// games-view.js: the Games view. The game is made here from the words; a chat model is asked only when the person says so.
import * as store from './store.js';
import { converse } from './llm.js';
import { smallMeshes } from './engine.js';
import { MODEL_PROMPT, balance, change, finish, fromModel, partsOf, read } from './games.js';
import { linear, placeOf, toNumbers } from './scene3d.js';
import { Play } from './game-run.js';
import { modelName, needsDownload, openModels, ready } from './models.js';
import { W, english } from './words.js';
import { $, app, button, copy, download, el, isAbort, linkBase, local, onPhone, openMenu, painted, say as aloud, toast } from './ui.js';

const S = W.game, KEEP = 24;
let ui = null, play = null, shown = false, asking = null;
let now = null;     // {raw, said, id}: the game on the page
let before = [];    // what Undo goes back to
let made = null;    // what balance() said about it
const ready3d = new Map(); // models that are made already

const KEY = 'kabto.games', QUIET = 'kabto.games.mute';
const mine = () => { let l = []; try { l = JSON.parse(local.get(KEY) || '[]'); } catch { /* not a list */ } return Array.isArray(l) ? l.filter((g) => g?.raw && g.id) : []; };
const keep = (list) => local.set(KEY, list.length ? JSON.stringify(list.slice(0, KEEP)) : '');

/** The game rests when another part of the app is open. */
export function showGames(on) { shown = on; if (on) setTimeout(name, 0); if (!play) return; if (on) play.start(); else play.stop(); }

/** The name of the game is the name of the page: a link shows it in the browser and in the history. */
function name() { if (shown && now) document.title = `${titleOf(now.raw)} | ${W.app.name}`; }
const titleOf = (raw) => finish(raw).title;

// The style of a game comes with this part, not with the start of the app. It goes where the others stand, before the last one.
const styled = () => new Promise((resolve, reject) => {
  if (document.querySelector('link[href="game.css"]')) { resolve(); return; }
  const link = el('link', { rel: 'stylesheet', href: 'game.css', onload: resolve, onerror: () => { link.remove(); reject(new Error('game.css did not load')); } });
  document.querySelector('link[href="motion.css"]').before(link);
});
export async function drawGames() {
  if (ui) return;
  await styled();
  if (ui) return; // opened twice meanwhile
  const stage = el('div', { className: 'game-stage' });
  const input = el('input', { id: 'game-input', type: 'text', placeholder: S.placeholder, autocomplete: 'off', maxLength: 400, enterKeyHint: 'go' });
  input.setAttribute('aria-label', S.label);
  const go = el('button', { type: 'submit', className: 'btn btn-main', textContent: S.create });
  const form = el('form', { className: 'scene-form' }, input, go);
  form.onsubmit = (e) => { e.preventDefault(); say(input.value); };
  const note = el('div', { className: 'scene-note' }); note.setAttribute('role', 'status');
  const said = el('p', { className: 'scene-said' }), ideas = el('div', { className: 'scene-ideas' });
  const undo = button(S.undo, back, 'btn'), fresh = button(S.again, () => { now = null; before = []; made = null; input.value = ''; input.focus(); draw(); }, 'btn');
  const list = button(S.mine, () => listMenu(list), 'btn'), save = button(S.save, () => saveMenu(save), 'btn');
  for (const b of [list, save]) b.setAttribute('aria-expanded', 'false');
  const busy = el('p', { className: 'game-busy', textContent: S.building }); busy.hidden = true;
  const wrap = el('div', { className: 'game-wrap' }, stage, busy);
  $('view-game').replaceChildren(el('h1', { className: 'sr-only', tabIndex: -1, textContent: S.title }), wrap,
    el('div', { className: 'scene-under' }, el('div', { className: 'scene-bar' }, said, undo, fresh, list, save), form, note, ideas, el('p', { className: 'help', textContent: S.local })));
  ui = { stage, wrap, input, go, note, name: said, ideas, undo, fresh, list, save, busy };
  // The words and the box first: a graphics card can take seconds to start.
  busy.hidden = false; save.disabled = true; undo.hidden = fresh.hidden = true; said.textContent = S.start; said.classList.add('open');
  drawIdeas(read(plain(S.first[0])).raw);
  await painted();
  try {
    play = new Play(stage, S.ui, {
      muted: !!local.get(QUIET), onMute: (off) => local.set(QUIET, off ? '1' : ''),
      best: () => mine().find((g) => g.id === now?.id)?.best ?? 0,
      marks: () => mine().find((g) => g.id === now?.id)?.marks ?? [],
      onEnd: ({ score, marks }) => { const l = mine(), g = l.find((o) => o.id === now?.id); if (g) { g.best = Math.max(score, g.best ?? 0); g.marks = marks; keep(l); } },
      onSend: (score) => share(score),
    });
  } catch (e) {
    console.error(e); play = null; stage.replaceChildren(el('p', { className: 'game-none', textContent: S.noCard })); form.hidden = busy.hidden = true; ideas.replaceChildren(); said.textContent = '';
    return;
  }
  addEventListener('popstate', async () => { if (shown && await fromLink()) draw(); }); // a link opened while the games are open
  await fromLink();
  if (early) say(early); else await draw();
  showGames(shown);
}
let opened = ''; // the link that was read last
/** What a link asks for. New links hold the choices of the game, old ones its sentences. True when it says anything. */
async function fromLink() {
  const hash = new URLSearchParams(location.hash.slice(1)), from = hash.getAll('say').slice(0, 30).map((t) => t.slice(0, 400)), packed = hash.get('game');
  if (location.hash === opened || hash.get('v') !== 'game' || (!from.length && packed === null)) return false;
  opened = location.hash; const was = now; now = null; unknown = []; linkBad = false; rival = 0;
  if (packed !== null) { const raw = await unpack(packed); if (raw) now = { raw, said: [], id: newId() }; }
  else for (const t of from) { if (!now) { const r = read(t); if (!r.nothing) now = { raw: r.raw, said: [t], id: newId() }; } else { const r = change(t, now.raw); if (r.did.length) now = { ...now, raw: r.raw, said: r.fresh ? [t] : [...now.said, t] }; } }
  if (!now) { now = was; linkBad = true; return true; }
  // The same link opens the same entry of My games, with its best score.
  const key = JSON.stringify(now.raw), old = mine().find((g) => JSON.stringify(g.raw) === key || g.link === opened.replace(/&beat=\d+/, '')); if (old) now.id = old.id;
  now.link = opened.replace(/&beat=\d+/, '');
  if (/^\d{1,7}$/.test(hash.get('beat') ?? '')) rival = +hash.get('beat');
  if (was) before.push(was);
  return true;
}
const newId = () => Math.random().toString(36).slice(2, 10);

/* ---------- from the choices to a game that runs ---------- */

let linkBad = false, rival = 0; // rival: the score that came with a link
let turn = 0;
/** Everything the screen needs: the game, the models of its things, the light. */
async function build(raw, tested) {
  const m = tested ? balance(raw) : { g: finish(raw) }, { g } = m, want = [];
  const { sizesOf } = await import('./games.js'); const sizes = m.sizes ?? sizesOf(g);
  const k = onPhone ? 0.8 : 1, big = new Set([g.hero.key, g.boss?.key]), small = new Set([...g.prizes, ...g.props].map((p) => p.key)), cellsOf = (key) => (/^\["(plane|helicopter|spaceship|boat|butterfly)/.test(key) ? (big.has(key) ? 88 : 56) : big.has(key) ? 52 : key === 'flag' || key === g.goal.key ? 60 : /^\["(lamp|streetlamp|umbrella|flower|bench|bicycle|sword|skeleton|spider|cup|teapot|chair|table|seaweed|rainbow|fence|broom)/.test(key) ? 50 : small.has(key) ? 30 : 36);
  for (const [key, o] of g.cast) { const cells = Math.round(cellsOf(key) * k), id = `${key}|${cells}|${o.own ? g.seed : ''}`; if (!ready3d.has(id)) want.push({ id, key, numbers: toNumbers(partsOf(o, g.shapes)).numbers, cells }); }
  (await smallMeshes(want.map(({ numbers, cells }) => ({ numbers, cells })))).forEach((mesh, i) => { if (mesh) ready3d.set(want[i].id, mesh); });
  if (ready3d.size > 160) for (const id of [...ready3d.keys()].slice(0, 60)) ready3d.delete(id);
  const meshes = {}; for (const [key, o] of g.cast) { const cells = Math.round(cellsOf(key) * k), found = ready3d.get(`${key}|${cells}|${o.own ? g.seed : ''}`); if (found) meshes[key] = found; }
  const air = placeOf({ place: g.place, time: g.time }); if (g.floor) { air.floor = linear(g.floor); air.floorKind = g.grass ? 2 : g.stone ? 6 : 3; }
  // A game at night is darker than a picture at night, and the hero carries a light.
  if (g.set === 'castle' && g.time === 'night') { air.sky = [0.05, 0.045, 0.06]; air.low = [0.16, 0.13, 0.12]; air.sunColor = [0.62, 0.56, 0.5]; air.bright = 1; air.lamp = 1.5; } else if (g.time === 'night') { air.sky = air.sky.map((v) => v * 0.4); air.low = air.low.map((v) => v * 0.5); air.sunColor = air.sunColor.map((v) => v * 0.8); air.lamp = 1.15; }
  if (g.set === 'under') { air.sky = linear('#0f4a66'); air.low = linear('#2f8f9f'); air.sunColor = [0.75, 1.0, 1.05]; }
  if (g.kind === 'jump') { const [a, b] = [linear(g.wall), air.low]; air.floor = a.map((v, i) => v * 0.55 + b[i] * 0.3); if (air.floorKind === 2) air.floorKind = 3; }
  return { ...m, data: { game: g, sizes, air, meshes, robot: m.robot ?? null } };
}

async function draw({ keepPlaying = false, text = '' } = {}) {
  const mark = ++turn, raw = now?.raw ?? read(plain(S.first[0])).raw;
  ui.busy.hidden = false; ui.undo.hidden = !before.length; ui.fresh.hidden = !now; ui.go.textContent = now ? S.update : S.create; ui.input.placeholder = now ? S.placeholderNext : S.placeholder; ui.save.disabled = false;
  ui.name.textContent = now ? titleOf(raw) : S.start; ui.name.title = now ? ui.name.textContent : ''; ui.name.classList.toggle('open', !now);
  drawIdeas(raw);
  await new Promise((r) => { setTimeout(r, 20); });
  try {
    const b = await build(raw, true);
    if (mark !== turn) return;
    made = b; play.load(b.data, { keep: keepPlaying, rival });
    if (now) { now.raw = b.raw ?? now.raw; remember(); }
    name();
    if (shown) play.start();
    ui.busy.hidden = true; drawNote(text);
  } catch (e) { console.error(e); if (mark === turn) { ui.busy.hidden = true; drawNote(S.failed); } }
}
// The game reads English best: an idea in another language is said with its English words.
const plain = (t) => english.get(t) ?? t;
function drawIdeas(raw) {
  const kind = finish(raw).kind, list = now ? [...S.next[kind], ...S.next.any].filter((t) => !now.said.includes(plain(t))) : S.first;
  ui.ideas.replaceChildren(...list.map((t) => button(t, () => say(plain(t)), 'btn')));
}
function remember() {
  const l = mine(), old = l.find((g) => g.id === now.id), g = { id: now.id, title: finish(now.raw).title, raw: now.raw, said: now.said, when: Date.now(), ...(old?.best ? { best: old.best } : {}), ...(old?.marks ? { marks: old.marks } : {}), ...(now.link ? { link: now.link } : {}) };
  keep([g, ...l.filter((o) => o.id !== now.id)]);
}

let unknown = [], wanted = '', early = '';
function drawNote(text = '') {
  const kids = [], words = unknown.filter((u) => u.word).map((u) => u.word), kind = unknown.find((u) => u.kind)?.kind;
  if (asking) kids.push(el('span', { textContent: S.asking }), button(W.composer.stop, () => asking?.abort(), 'btn-text'));
  else {
    const said = [text, words.length ? S.unknown(words) : '', kind ? S.notYet(kind) : ''].filter(Boolean);
    if (linkBad) said.push(S.badLink);
    if (!said.length && now && made?.wins !== undefined) said.push(made.eased && made.wins ? S.eased : made.wins && made.best ? S.tested(play.clock(made.best.time)) : made.wins ? S.testedSoft : S.hardOne);
    if (said.length) kids.push(el('span', { textContent: said.join(' ') }));
    if (words.length || kind) { const { model } = store.getSettings(); if (model && !needsDownload()) { const b = button(S.ask(modelName(model)), askModel, 'btn'); b.title = S.askHint(modelName(model)); kids.push(b); } else kids.push(button(S.needModel, openModels, 'btn-text')); }
  }
  ui.note.replaceChildren(...kids);
}

function say(text) {
  text = text.trim();
  if (!text) { ui.input.focus(); return; }
  if (!play) early = text; // asked before the card was ready: made as soon as it is
  if (asking || !play) return;
  wanted = text; linkBad = false; rival = 0;
  const r = now ? change(text, now.raw) : read(text), fresh = !now || r.fresh;
  unknown = (r.unknown ?? []).slice(0, 5);
  if (now && !r.fresh ? !r.did.length : r.nothing) { drawNote(unknown.length ? '' : now ? S.nothing : S.nothingNew); return; }
  if (now) before.push(now); before = before.slice(-30);
  now = fresh ? { raw: r.raw, said: [text], id: newId() } : { ...now, raw: r.raw, said: [...now.said, text] };
  if (fresh) before = before.filter((g) => g.id !== now.id);
  ui.input.value = '';
  draw();
}
function back() { const g = before.pop(); if (!g) return; now = g; unknown = []; linkBad = false; rival = 0; draw(); }

/* ---------- a model designs it ---------- */

async function askModel() {
  if (asking || !ready(askModel)) return;
  const { provider, baseUrl, model } = store.getSettings();
  asking = new AbortController(); drawNote();
  let text = '', bad = '';
  try {
    for await (const e of converse({ provider, baseUrl, key: store.getKey({ provider, baseUrl }), model, messages: [{ role: 'system', content: MODEL_PROMPT }, { role: 'user', content: wanted }], signal: asking.signal })) if (e.type === 'text') text += e.text;
    const raw = fromModel(text, wanted);
    if (raw) { if (now) before.push(now); now = { raw, said: [], id: newId() }; unknown = []; ui.input.value = ''; } else bad = S.modelFailed;
  } catch (e) { if (!isAbort(e)) bad = e.message || S.modelFailed; else bad = ' '; }
  asking = null;
  if (bad) { unknown = []; drawNote(bad.trim()); } else draw();
}

/* ---------- my games, links, files ---------- */

function listMenu(from) {
  const l = mine();
  if (!l.length) { toast(S.noMine); return; }
  openMenu(from, S.mineTitle, [{ title: S.mineTitle, items: l.map((g) => ({ name: g.title, line: g.said[0] ?? '', act: () => { if (now) before.push(now); now = { raw: g.raw, said: g.said, id: g.id, link: g.link }; unknown = []; linkBad = false; rival = 0; draw(); } })) }, ...(now && l.some((g) => g.id === now.id) ? [{ title: finish(now.raw).title, items: [{ name: S.remove, act: () => { keep(mine().filter((g) => g.id !== now.id)); now = null; before = []; unknown = []; draw(); } }] }] : [])]);
}

const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
const squeeze = async (bytes, S0) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new S0('deflate-raw'))).arrayBuffer());
async function pack(raw) { return b64(await squeeze(new TextEncoder().encode(JSON.stringify(raw)), CompressionStream)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
async function unpack(text) {
  try {
    if (text.length > 12000) return null;
    const bytes = Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)), out = await squeeze(bytes, DecompressionStream);
    if (out.length > 200_000) return null;
    const raw = JSON.parse(new TextDecoder().decode(out)); if (!raw || typeof raw !== 'object') return null;
    // Shapes in a link are read again, like those of a model: nothing but known shapes gets through.
    const { shapes, ...rest } = raw, clean = fromModel(JSON.stringify({ ...rest, kind: finish(rest).kind })); return clean && { ...clean, seed: rest.seed };
  } catch { return null; }
}
/** A link holds the name and the choices, so it gives the same game when Kabto reads sentences in another way one day. */
async function linkTo(score = 0) {
  const { shapes, ...rest } = now?.raw ?? made.g.raw; if (shapes) { toast(S.linkLong, true); return ''; }
  const q = new URLSearchParams([['v', 'game'], ['name', titleOf(rest)], ...(score ? [['beat', String(Math.round(score))]] : []), ['game', await pack(rest)]]);
  return `${linkBase}#${q}`;
}
/** From the end of a game: the share sheet of the phone, or the clipboard. */
async function share(score) {
  try {
    const url = await linkTo(score); if (!url) return;
    const text = S.dare(made.g.title, score);
    if (onPhone && navigator.share) { try { await navigator.share({ title: made.g.title, text, url }); return; } catch (e) { if (isAbort(e)) return; } }
    await copy(url, el('span')); toast(S.dareCopied(score));
  } catch (e) { console.error(e); toast(S.saveFailed, true); }
}
const fileName = () => (made.g.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'game').slice(0, 50);

/** The whole game in one page: the two files that run it, the style, the font, and the models of its things. */
async function gameFile() {
  const get = async (f) => (await fetch(new URL(f, document.baseURI))).text();
  const [rules, run, css] = await Promise.all([get('js/game-rules.js'), get('js/game-run.js'), get('game.css')]);
  const { game, sizes, air, meshes, robot } = made.data, open = (s) => s.replace(/^import .*$/gm, '').replace(/^export (?=(const|class|function|async|let) )/gm, '').replace(/^export \{.*\};?$/gm, '');
  const data = { game, sizes, air, robot, words: S.ui, meshes: Object.fromEntries(Object.entries(meshes).map(([k, m]) => [k, { d: b64(m.data), i: b64(new Uint8Array(m.idx.buffer, m.idx.byteOffset, m.idx.byteLength)), w: m.idx.BYTES_PER_ELEMENT, s: m.size, h: m.h }])) };
  const json = JSON.stringify(data).replace(/</g, '\\u003c'), title = game.title.replace(/[<>&"]/g, '');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no">
<title>${title}</title>
<meta name="description" content="${S.made}">
<style>
html, body { margin: 0; height: 100%; background: #110f0e; overscroll-behavior: none; }
#game { height: 100vh; height: 100dvh; }
#made { position: fixed; inset: auto auto 10px 12px; font: 500 12px system-ui, sans-serif; color: #f3f0ec; text-shadow: 0 1px 3px #110f0e; text-decoration: none; }
.play[data-mode="play"] ~ #made { display: none; }
${css}
</style>
</head>
<body>
<div id="game"></div>
<a id="made" href="https://kabto.cloud" rel="noopener">${S.made}</a>
<script type="application/json" id="data">${json}</script>
<script type="module">
const { STEP, dice, goals, later, makeWorld, noInput, reached, tryOut } = (() => {
${open(rules)}
return { STEP, dice, goals, later, makeWorld, noInput, reached, tryOut };
})();
${open(run)}
const data = JSON.parse(document.getElementById('data').textContent), bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
for (const [k, m] of Object.entries(data.meshes)) { const i = bytes(m.i).buffer; data.meshes[k] = { data: bytes(m.d), idx: m.w === 2 ? new Uint16Array(i) : new Uint32Array(i), size: m.s, h: m.h }; }
const key = 'best ' + data.game.title, get = (k) => { try { return localStorage.getItem(k); } catch { return null; } }, put = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private window */ } };
const best = () => +get(key) || 0, marks = () => (get('stars ' + data.game.title) || '').split('').map((c) => c === '1');
try {
  const play = new Play(document.getElementById('game'), data.words, { best, marks, onEnd: ({ score, marks: m }) => { if (score > best()) put(key, score); put('stars ' + data.game.title, m.map(Number).join('')); } });
  play.load(data); play.start();
} catch (e) { console.error(e); const p = document.createElement('p'); p.style.cssText = 'color:#f3f0ec;font:16px system-ui;padding:24px;max-width:36em'; p.textContent = data.words.noCard; document.getElementById('game').replaceChildren(p); }
</script>
</body>
</html>
`;
}

function saveMenu(from) {
  if (!made?.data) return;
  const act = (f) => async () => { try { await f(); } catch (e) { console.error(e); toast(e.message === 'film' ? S.noFilm : S.saveFailed, true); } };
  openMenu(from, S.saveTitle, [{ title: S.saveTitle, items: [
    { name: S.link, line: S.linkLine, act: act(async () => {
      const url = await linkTo(); if (!url) return;
      await copy(url, el('span')); toast(S.linkCopied);
    }) },
    { name: S.file, line: S.fileLine, act: act(async () => { download(`${fileName()}.html`, await gameFile(), 'text/html'); toast(S.saved); }) },
    { name: W.seal.fromApp, line: W.seal.fromAppLine, act: act(async () => app.seal(new File([await gameFile()], `${fileName()}.html`, { type: 'text/html' }), 'game', 'Kabto Games')) },
    { name: S.film, line: S.filmLine, act: act(film) },
    { name: S.picture, line: S.pictureLine, act: act(async () => { play.draw(); const blob = await new Promise((r) => { play.canvas.toBlob(r, 'image/png'); }); download(`${fileName()}.png`, blob, 'image/png'); toast(S.saved); }) },
  ] }]);
}

async function film() {
  const type = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find((t) => globalThis.MediaRecorder?.isTypeSupported(t));
  if (!type || !play.canvas.captureStream) throw new Error('film');
  if (play.mode !== 'play') play.begin();
  const stream = play.canvas.captureStream(60), { ctx, out } = play.sound;
  if (ctx) { const to = ctx.createMediaStreamDestination(); out.connect(to); for (const t of to.stream.getAudioTracks()) stream.addTrack(t); }
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 14_000_000 }), pieces = [];
  rec.ondataavailable = (e) => pieces.push(e.data); rec.start(1000); ui.note.setAttribute('aria-live', 'off'); aloud(S.filming(20)); // not a number each second
  for (let left = 20; left > 0; left--) { ui.note.replaceChildren(el('span', { textContent: S.filming(left) })); await new Promise((r) => { setTimeout(r, 1000); }); }
  await new Promise((r) => { rec.onstop = r; rec.stop(); });
  download(`${fileName()}.${type.includes('mp4') ? 'mp4' : 'webm'}`, new Blob(pieces, { type }), type); ui.note.setAttribute('aria-live', 'polite'); toast(S.saved); drawNote();
}
