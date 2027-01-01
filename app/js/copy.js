// copy.js: "Export everything" and back, and the line that reminds of it. The file is one JSON object, written and read part by
// part, so that hundreds of pictures never have to be one text. Nothing in a file can turn something on, or fill in a wallet.
import * as store from './store.js';
import * as ext from './extensions.js';
import { listSkills, saveSkill, setEnabled } from './skills.js';
import { MOST as CORRECTIONS, corrections, learn } from './learned.js';
import * as memory from './memory.js';
import { isOurs, readParts } from './read-parts.js';
import { $, button, download, el, local, toast } from './ui.js';
import { W } from './words.js';

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/* ---------- out ---------- */

const savedGames = () => { try { const l = JSON.parse(local.get('kabto.games') || '[]'); return Array.isArray(l) ? l : []; } catch { return []; } };

export async function exportAll() {
  try {
    const began = Date.now();
    const skills = (await listSkills()).filter((s) => s.source !== 'built-in').map(({ name, description, body, source, from, author, license, enabled }) => ({ name, description, body, source, from, author, license, enabled }));
    const [{ exportJobs }, { exportLaunches }, { libraryJson }] = await Promise.all([import('./agent-store.js'), import('./launch-view.js'), import('./library.js')]);
    const file = await store.exportAll({ tasks: await exportJobs(), skills, extensions: ext.exportExtensions(), about: store.getAbout().text, corrections: corrections().map(({ ask, answer }) => ({ ask, answer })), memory: memory.notes().map((n) => n.text), games: savedGames(), launches: exportLaunches() }, { library: libraryJson(), models: modelsJson() });
    download(`kabto-${new Date(began).toISOString().slice(0, 10)}.json`, file, 'application/json');
    keep({ at: began });
    $('copy-note')?.remove();
    toast(W.toast.exportedAll);
  } catch (e) { console.error(e); toast(W.toast.exportFailed, true); }
}

/** The models from Teach, one at a time: {id, name, when, chars, why, text, run, file, last}. The last two are .kbt files in base64. */
async function* modelsJson() {
  const { kept, listKept } = await import('./engine.js');
  yield '[';
  let sep = '';
  for (const about of await listKept()) {
    const whole = await kept(about.id);
    if (!whole?.file) continue;
    const { file, last, id, ...more } = whole;
    yield `${sep}\n${JSON.stringify(store.withoutKey({ ...about, ...more }))}`.slice(0, -1);
    yield `,"file":"${b64(file)}"${last ? `,"last":"${b64(last)}"` : ''}}`;
    sep = ',';
  }
  yield '\n]';
}
function b64(bytes) {
  const all = [];
  for (let i = 0; i < bytes.length; i += 24_576) all.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 24_576)))); // a number that three divides
  return all.join('');
}
const un64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));

/* ---------- in ---------- */

/** Reads a file into this browser. Every part goes through the same checks as when it is made by hand.
 *  Gives {said, bad} to show at the end, or {other: true when open chats changed} after an export of ChatGPT or Claude. */
export async function importAll(file, redraw) {
  toast(W.settings.everything.reading);
  let parts = () => readParts(file);
  if (await isOurs(file)) { for await (const part of parts()) void part; } // read once to the end before anything is written: a damaged file changes nothing
  else {
    const { aboutOf, openExport, readChats } = await import('./import-chats.js'), { data: files, media } = await openExport(file), data = files[0];
    if (data?.app !== 'kabto') {
      const found = files.map(readChats);
      if (!found.some(Boolean)) throw new Error('format');
      return { other: await (await import('./import-view.js')).bringIn(found.flatMap((l) => l ?? []), media, redraw, aboutOf(files)) };
    }
    parts = () => Object.entries(data).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : [[k, v]]));
  }
  const first = !(await store.listChats()).length, rest = { projects: [], skills: [], extensions: [], corrections: [], memory: [], games: [], tasks: [], launches: [] }, most = { projects: 1000, tasks: 2000 };
  let about = '', chats = 0, read = 0, documents = 0, models = 0, huge = 0, shown = performance.now(), some = [], room = 0;
  const write = async () => { chats += await store.importChats(some); some = []; room = 0; };
  for await (const [name, v] of parts()) {
    if (performance.now() - shown > 2500) { shown = performance.now(); toast(W.settings.everything.reading); }
    if (v === undefined) huge++;
    else if (name === 'about' && typeof v === 'string') about = v;
    else if (name === 'memory' && typeof v === 'string') { if (rest.memory.length < memory.MOST) rest.memory.push(v); }
    else if (!isObject(v)) continue;
    else if (name === 'chats') {
      if (++read > 20_000) continue;
      some.push(v); room += (Array.isArray(v.messages) ? v.messages : []).reduce((n, m) => n + 1 + (m?.images?.length ?? 0) * 20, 0);
      if (room > 1000) await write();
    } else if (name === 'library') documents += await (await import('./library.js')).importLibrary([v]);
    else if (name === 'models') { if (models < 100 && await importModel(v)) models++; }
    else if (Object.hasOwn(rest, name) && rest[name].length < (most[name] ?? 500)) rest[name].push(v);
  }
  await write();
  const places = await store.importProjects(rest.projects);
  let added = 0;
  for (const s of rest.skills) {
    try { const made = await saveSkill({ name: s.name, description: s.description, body: s.body, source: 'imported', from: s.from, author: s.author, license: s.license }); await setEnabled(made.id, false); added++; } catch { /* the same name is here already, or it is not a skill */ }
  }
  for (const x of rest.extensions) { try { ext.setEnabled(ext.addExtension({ name: x.name, url: x.url }).id, false); } catch { /* here already, or not allowed */ } }
  // These go to the model from now on, and a file can come from anybody: what is here stays as it is, and the line at the end says how many came.
  const own = new Set(corrections().map((c) => c.ask.trim().toLowerCase()));
  let taught = 0;
  for (const c of rest.corrections.slice(0, Math.max(0, CORRECTIONS - own.size)).reverse()) if (typeof c.ask === 'string' && typeof c.answer === 'string' && !own.has(c.ask.trim().slice(0, 600).toLowerCase()) && learn(c.ask, c.answer)) taught++;
  const noted = memory.bring(rest.memory);
  if (about && !store.getAbout().text) store.saveAbout({ text: about, on: false });
  if (rest.games.length) await importGames(rest.games);
  if (rest.tasks.length) await (await import('./agent-store.js')).importJobs(rest.tasks);
  const launches = rest.launches.length ? (await import('./launch-view.js')).importLaunches(rest.launches) : { added: 0, left: 0 };
  if (first) keep({ at: Date.now() }); // the file is the copy of all that is here now
  const E = W.settings.everything;
  return store.unsaved() ? { said: W.errors.storage, bad: true } : { said: E.imported(chats, added, documents, places) + E.importedMore(launches.added, models, launches.left) + (huge ? E.importedHuge(huge) : '') + (noted || taught ? E.importedNotes(noted, taught) : '') };
}

/** Games from an export: what is here stays, the others come behind, as many as games-view.js keeps. */
async function importGames(list) {
  const { cleanGame } = await import('./games.js'), here = savedGames(), ids = new Set(here.map((g) => g?.id));
  const more = list.map(cleanGame).filter((g) => g && !ids.has(g.id));
  if (more.length) local.set('kabto.games', JSON.stringify([...here, ...more].slice(0, 24)));
}

const number = (v) => (Number.isFinite(v) && v >= 0 ? v : 0);
const pairs = (v, ok) => (Array.isArray(v) ? v : []).slice(0, 5000).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && ok(p[1])).map(([a, b]) => [a, typeof b === 'string' ? b.slice(0, 5000) : b]);
/** One model from Teach. The engine opens its files here, so a damaged one is left out. One that is here already stays. */
async function importModel(v) {
  if (typeof v.id !== 'string' || !/^[\w-]{1,40}$/.test(v.id) || typeof v.file !== 'string' || v.file.length > 60_000_000) return false;
  const { Brain, keep: put, listKept } = await import('./engine.js');
  if ((await listKept()).some((m) => m.id === v.id)) return false;
  const opened = async (t) => { const bytes = un64(t); (await Brain.open(bytes, '')).end(); return bytes; };
  try {
    const text = typeof v.text === 'string' ? v.text.slice(0, 3_000_000) : '', whole = { file: await opened(v.file), text }, r = v.run;
    if (typeof v.last === 'string' && v.last.length <= 60_000_000) whole.last = await opened(v.last);
    if (isObject(r)) {
      whole.run = { begin: typeof r.begin === 'string' ? r.begin.slice(0, 200) : '\n', exams: pairs(r.exams, Number.isFinite), own: pairs(r.own, Number.isFinite), samples: pairs(r.samples, (t) => typeof t === 'string') };
      for (const k of ['from', 'used', 'until', 'step', 'ms', 'stale', 'weights', 'words', 'team']) if (k in r) whole.run[k] = number(r[k]);
      if (Number.isFinite(r.best)) whole.run.best = r.best;
    }
    await put({ id: v.id, name: typeof v.name === 'string' ? v.name.slice(0, 60) : '', when: number(v.when) || Date.now(), chars: text.length, why: ['cut', 'stop', 'time', 'heart'].includes(v.why) ? v.why : v.why === 'learn' ? 'cut' : 'file' }, whole);
    return true;
  } catch (e) { console.warn('KABTO: a model in the file was left out.', e?.message); return false; }
}

/* ---------- the reminder ---------- */

export const MANY = 30; // chats that changed since the last copy
const KEY = 'kabto.copy', WAIT = 30 * 86_400_000;
/** {at: when the last copy was made, later: when it was put off, off: never again} */
function state() { try { const v = JSON.parse(local.get(KEY) ?? ''); return isObject(v) ? v : {}; } catch { return {}; } }
const keep = (more) => local.set(KEY, JSON.stringify({ ...state(), ...more }));
export const reminds = () => state().off !== true;
export function setReminds(on) { keep({ off: !on, later: 0 }); if (!on) $('copy-note')?.remove(); }

/** A line below the list of chats, when many of them have no copy. It makes no sound and covers nothing. */
export function remind(chats, act) {
  const { at, later, off } = state(), n = chats.filter((c) => c.updatedAt > number(at)).length, T = W.copy;
  if (off === true || n < MANY || Date.now() - number(later) < WAIT) { $('copy-note')?.remove(); return; }
  const line = T.line(n), old = $('copy-note');
  if (old) { const p = old.querySelector('p'); if (p.textContent !== line) p.textContent = line; return; }
  const away = (then) => () => { then(); $('copy-note')?.remove(); $('new-chat').focus({ preventScroll: true }); };
  $('chat-list').after(el('div', { id: 'copy-note' }, el('p', { textContent: line }),
    el('div', {}, button(T.save, act, 'btn'), button(T.later, away(() => keep({ later: Date.now() })), 'btn'), button(T.never, away(() => { setReminds(false); toast(T.off); }), 'btn'))));
}
