// nearby.js: asks Ollama, LM Studio and Jan, on this computer, which models they have. Only after a click: browsers ask the
// person before a web page may reach a program on the computer (Chrome since version 142), and Kabto says why first.
// The desktop app is no web page and needs no such permission: there Kabto looks by itself before it proposes a download, see
// lookHere() in models.js. Only the list of models is asked for. No message, no key, no other address.
import { provider } from './providers.js';
import { billions } from './answers.js';
import { W } from './words.js';
import { button, el } from './ui.js';

const F = W.first;
const APPS = ['ollama', 'lmstudio', 'jan'];
const WAIT = 60_000; // long: the question of the browser may be open meanwhile
const nameOf = (p) => W.connect[p].name;

// What Kabto may take without asking: a model for chats that runs on this computer. Ollama and Jan also list models that run at
// a service: the names in Ollama end in "cloud", and Jan says "remote" (read in src-tauri/src/core/server/proxy.rs of Jan on
// 31 December 2026). Those are never taken by themselves. For Jan only the two words for "here" count.
const AWAY = /[:-]cloud$/i, NO_CHAT = /embed|rerank|whisper|\b(tts|ocr|bge|clip|guard)\b/i, CODE = /cod(e|ing)/i;
/** The largest one that an ordinary computer runs (to 14 billion), then those that do not say their size, then the smallest of the rest. */
export function bestHere(app, list) {
  const here = list.filter((m) => !AWAY.test(m.id) && !NO_CHAT.test(m.id) && (app !== 'jan' || ['llama.cpp', 'mlx'].includes(m.owned_by)));
  const rank = ({ id }) => { const n = billions(id); return (CODE.test(id) ? 1000 : 0) + (!n ? 100 : n <= 14 ? 14 - n : 100 + n); };
  return here.sort((a, b) => rank(a) - rank(b))[0]?.id ?? '';
}

// {app, models: [id], best} or {app, locked: true}. null: no answer, or it does not accept this page. A page cannot tell which.
async function ask(app, wait = WAIT) {
  try {
    const res = await fetch(`${provider(app).base}/models`, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(wait) });
    if (res.status === 401 || res.status === 403) return { app, locked: true };
    const list = (await res.json())?.data;
    if (!res.ok || !Array.isArray(list)) return null;
    const good = list.filter((m) => typeof m?.id === 'string' && m.id.length < 300);
    return { app, models: good.map((m) => m.id), best: bestHere(app, good) };
  } catch { return null; }
}

/** {app, name, model} of a program that is open on this computer and has a model, or null. */
export async function findHere(wait = 2500) {
  const hit = (await Promise.all(APPS.map((app) => ask(app, wait)))).find((x) => x?.best);
  return hit ? { app: hit.app, name: nameOf(hit.app), model: hit.best } : null;
}

const blocked = async () => {
  try { return (await navigator.permissions.query({ name: 'loopback-network' })).state === 'denied'; } catch { return false; } // an older name, or none
};

/** Looks, and shows in `box` what it found. use(app, model) and open(app, all) are what the buttons do. */
export async function nearby(box, { use, open }) {
  const said = el('p', { className: 'get-status', textContent: F.looking });
  said.setAttribute('role', 'status');
  box.replaceChildren(said);
  const found = (await Promise.all(APPS.map((app) => ask(app)))).filter(Boolean);
  const kids = [];
  for (const { app, models, locked } of found) {
    const chat = locked ? [] : models.filter((id) => !/embed/i.test(id));
    if (locked) kids.push(el('p', { className: 'where', textContent: F.foundLocked(nameOf(app)) }), button(F.enterKey, () => open(app), 'btn'));
    else if (!chat.length) kids.push(el('p', { className: 'where', textContent: F.foundNone(nameOf(app)) }));
    else kids.push(el('div', { className: 'get-row' }, button(F.found(nameOf(app), chat[0]), () => use(app, chat[0]), 'btn btn-main'), chat.length > 1 ? button(F.foundMore(nameOf(app)), () => open(app, true), 'btn') : null),
      el('p', { className: 'help', textContent: W.connect[app].privacy }));
  }
  if (!found.length) {
    said.textContent = await blocked() ? F.denied : F.notFound;
    kids.push(el('div', { className: 'get-row' }, ...APPS.map((app) => button(F.howTo(nameOf(app)), () => open(app), 'btn'))));
  } else said.textContent = '';
  box.append(...kids);
  box.querySelector('button')?.focus();
}
