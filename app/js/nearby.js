// nearby.js: asks Ollama, LM Studio and Jan, on this computer, which models they have. Only after a click: browsers ask the
// person before a web page may reach a program on the computer (Chrome since version 142), and Kabto says why first.
// Only the list of models is asked for. No message, no key, no other address.
import { provider } from './providers.js';
import { W } from './words.js';
import { button, el } from './ui.js';

const F = W.first;
const APPS = ['ollama', 'lmstudio', 'jan'];
const WAIT = 60_000; // long: the question of the browser may be open meanwhile
const nameOf = (p) => W.connect[p].name;

// {app, models: [id]} or {app, locked: true}. null: no answer, or it does not accept this page. A page cannot tell which.
async function ask(app) {
  try {
    const res = await fetch(`${provider(app).base}/models`, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(WAIT) });
    if (res.status === 401 || res.status === 403) return { app, locked: true };
    const list = (await res.json())?.data;
    if (!res.ok || !Array.isArray(list)) return null;
    return { app, models: list.map((m) => m?.id).filter((id) => typeof id === 'string' && id.length < 300) };
  } catch { return null; }
}

const blocked = async () => {
  try { return (await navigator.permissions.query({ name: 'loopback-network' })).state === 'denied'; } catch { return false; } // an older name, or none
};

/** Looks, and shows in `box` what it found. use(app, model) and open(app, all) are what the buttons do. */
export async function nearby(box, { use, open }) {
  const said = el('p', { className: 'get-status', textContent: F.looking });
  said.setAttribute('role', 'status');
  box.replaceChildren(said);
  const found = (await Promise.all(APPS.map(ask))).filter(Boolean);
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
