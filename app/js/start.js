// start.js: the first file. It starts the app, says it when that fails, remembers unexpected errors on this device,
// and tells a page that stayed open when there is a newer version. It imports nothing, so it works when the rest does not.
const box = (text, action, act, id) => {
  document.getElementById(id)?.remove();
  const node = document.createElement('div'), p = document.createElement('p'), b = document.createElement('button');
  node.id = id;
  node.className = 'update-note';
  node.setAttribute('role', 'status');
  p.textContent = text;
  b.type = 'button';
  b.className = 'btn btn-main';
  b.textContent = action;
  b.onclick = act;
  node.append(p, b);
  document.body.append(node);
  return node;
};

/* ---------- errors: kept in this tab, shown in Settings, never sent ---------- */

/** The last unexpected errors: {at, text}. health.js shows them. */
export const errors = [];
function remember(e) {
  if (!e || e.name === 'AbortError') return;
  const text = String(e.stack || e.message || e).split('\n').slice(0, 5).join('\n').slice(0, 700);
  if (errors.at(-1)?.text === text) return;
  errors.push({ at: new Date().toISOString(), text });
  if (errors.length > 12) errors.shift();
  dispatchEvent(new CustomEvent('kabto-error'));
}
addEventListener('error', (e) => { if (e.error) remember(e.error); });
addEventListener('unhandledrejection', (e) => remember(e.reason));

/* ---------- a newer version ---------- */

const EVERY = 20 * 60_000;
let mine = '', looked = 0, released = '';
/** now: a part of the app did not load, so ask at once. True when there is a newer version, and the page says so. */
export async function look(now) {
  if (!now && Math.abs(Date.now() - looked) < 60_000) return false; // the clock of the computer can be set back
  looked = Date.now();
  try {
    const { id, version } = await (await fetch('build.json', { cache: 'no-store' })).json();
    if (!mine) { mine = id; released = version ?? (/^[0-9.]+$/.test(id) ? id : ''); } // the desktop app has its version as the id
    else if (id && id !== mine) {
      const node = box('A new version of Kabto is ready.', 'Reload', () => location.reload(), 'update');
      const later = document.createElement('button');
      later.type = 'button';
      later.className = 'btn';
      later.textContent = 'Later';
      later.onclick = () => { node.remove(); mine = id; };
      node.append(later);
      return true;
    }
  } catch { /* no network, or no build.json beside the desktop app */ }
  return false;
}
export const build = () => mine;
/** The released version that this copy belongs to, such as 0.3.0. */
export const version = () => released;
/** Asked by a person: 'new' and the note to reload is there, 'same', or 'none' without an answer. */
export async function lookNow() {
  if (await look(true)) return 'new';
  try { return (await fetch('build.json', { cache: 'no-store' })).ok ? 'same' : 'none'; } catch { return 'none'; }
}

/* ---------- start ---------- */

import('./main.js').then(() => {
  look();
  if (/(^|\.)kabto\.(cloud|fun)$|^localhost$/.test(location.hostname)) import('../../live.js').catch(() => {}); // the note about $KABTO, only on our own site
  // The desktop window: only for a person who turned it on in Settings.
  let ask = ''; try { ask = localStorage.getItem('kabto.lookAtStart'); } catch { /* blocked */ }
  if (window.kabtoUpdates === true && ask === '1') setTimeout(async () => {
    try {
      const { latest, newer } = await import('./updates.js'), v = await latest();
      if (newer(v, released)) box(`Kabto ${v} is out.`, 'See it in Settings', () => { document.getElementById('update')?.remove(); document.querySelector('[data-go=settings]').click(); setTimeout(() => document.getElementById('look-update')?.click(), 400); }, 'update');
    } catch { /* no network */ }
  }, 5000);
  setInterval(look, EVERY);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); });
}, (e) => {
  // One file did not arrive. Without this the page would stay empty and say nothing.
  remember(e);
  console.error(e);
  box(navigator.onLine === false ? 'There is no connection, and this device has no complete copy of the app yet.' : 'A part of the app did not load. Your chats are safe.', 'Reload', () => location.reload(), 'broken');
});
