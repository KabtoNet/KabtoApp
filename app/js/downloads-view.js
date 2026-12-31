// downloads-view.js: Downloads, in Models. The models kept on this device, their size on disk, and Remove.
// Loaded when Models opens. Nothing here uses the network. Names can come from Hugging Face: they enter as text only.
import { BROWSER_MODELS, cached, downloaded } from './browser.js';
import { redrawPanel, removeModel } from './models.js';
import { W } from './words.js';
import { $, button, confirmIt, el, toast } from './ui.js';

const D = W.models.downloads;
let drawing = 0; // the last call wins: the list and Remove can both ask at once

/** Fills the section with what is on this device, or hides it when nothing is. */
export async function draw(box) {
  const mine = ++drawing;
  const list = await Promise.all(BROWSER_MODELS.map(async (m) => ({ m, bytes: await downloaded(m.id), whole: await cached(m.id) })));
  const room = await navigator.storage?.estimate?.().catch(() => null);
  if (mine !== drawing) return;
  const here = list.filter((x) => x.bytes > 0);
  box.hidden = !here.length;
  if (!here.length) { box.replaceChildren(); return; }
  const used = here.reduce((n, x) => n + x.bytes, 0), free = room?.quota ? Math.max(0, room.quota - (room.usage ?? 0)) : null;
  const h = el('h2', { id: 'models-downloads-title', textContent: D.title, tabIndex: -1 });
  box.setAttribute('aria-labelledby', h.id);
  box.replaceChildren(h, el('p', { className: 'part-line', textContent: D.line }),
    el('ul', { className: 'conns downloads' }, ...here.map((x) => row(box, x))),
    el('p', { className: 'help', id: 'downloads-total', textContent: [D.used(used), free === null ? '' : D.room(free)].filter(Boolean).join(' ') }));
}

function row(box, { m, bytes, whole }) {
  const off = button(D.remove, async () => {
    if (!await confirmIt({ title: D.ask(m.name), text: D.askText(bytes), yes: D.remove })) return;
    off.disabled = true;
    if (await removeModel(m.id)) toast(D.removed(m.name));
    await redrawPanel(); // this section too
    (box.querySelector('.conn-do button') ?? (box.hidden ? $('get-model') : box.querySelector('h2')))?.focus();
  }, 'btn');
  off.setAttribute('aria-label', `${D.remove}: ${m.name}`);
  const state = el('span', { className: `row-state${whole ? ' is-kept' : ''}`, textContent: whole ? W.models.downloaded : D.partly });
  const line = el('span', { className: 'row-line', textContent: whole ? `${D.offline}. ${D.onDisk(bytes)}` : D.some(bytes, m.sizeMB) });
  return el('li', { className: 'conn' }, el('span', { className: 'row-name', textContent: m.name }), state, line, el('span', { className: 'conn-do' }, off));
}
