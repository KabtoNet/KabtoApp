// hub-view.js: "Any model from Hugging Face" in Models. Loaded at the first click, and huggingface.co is asked only after one.
// Names come from outside: they are shown as text and never as HTML.
import { addModel, support } from './browser.js';
import { HubError, look, one, read, search, versions } from './hub.js';
import { offerModel, useHub } from './models.js';
import { mark } from './marks.js';
import { W } from './words.js';
import { button, copy, el, isAbort } from './ui.js';

const H = W.hub;
let now = null; // the search that runs

const wrong = (e) => { if (navigator.onLine === false) return H.errors.noNetwork; if (!(e instanceof HubError)) console.error(e); return H.errors[e.kind] ?? H.errors.server; };
const short = (n) => (n >= 1e12 ? `${+(n / 1e12).toFixed(1)} T` : n >= 1e9 ? `${+(n / 1e9).toFixed(n < 1e10 ? 1 : 0)} B` : n >= 1e6 ? `${Math.round(n / 1e6)} M` : n >= 1e3 ? `${Math.round(n / 1e3)} K` : String(n));

export async function find(box, text, where) {
  now?.abort();
  const mine = now = new AbortController(), status = el('p', { className: 'get-status', textContent: H.asking });
  status.setAttribute('role', 'status');
  box.replaceChildren(status);
  try {
    const { repo, words } = read(text);
    const list = repo ? [await one(repo, mine.signal)] : await search(words, { where, signal: mine.signal });
    if (mine !== now) return;
    status.textContent = list.length ? H.found(list.length, words || repo || '') : H.nothing;
    box.append(...list.map(row));
    if (list.length === 1) box.querySelector('details').open = true;
  } catch (e) { if (mine === now && !isAbort(e)) { status.dataset.state = 'error'; status.textContent = wrong(e); } }
}

function row(m) {
  const body = el('div', { className: 'row-body' });
  const line = [H.by(m.by), m.size ? H.size(short(m.size)) : '', H.downloads(short(m.downloads))].filter(Boolean).join(' ');
  const node = el('details', { className: 'row' },
    el('summary', {}, el('span', { className: 'row-name' }, mark(m.id), m.name), el('span', { className: 'row-state', textContent: m.here ? H.here : m.online ? H.online : m.gguf ? H.computer : '' }), el('span', { className: 'row-line', textContent: line })), body);
  node.ontoggle = () => { if (node.open && !body.firstChild) ways(m, body); };
  return node;
}

/** The ways in which this model can answer. What the list did not say is asked now. */
async function ways(m, body) {
  const status = el('p', { className: 'get-status', textContent: H.looking });
  status.setAttribute('role', 'status');
  body.replaceChildren(status);
  let v = { here: m.here ? m : null, gguf: m.gguf ? m : null };
  try { v = await versions(m); } catch (e) { if (!m.here && !m.gguf && !m.online) { status.dataset.state = 'error'; status.textContent = wrong(e); return; } }
  const say = (text, bad) => { status.dataset.state = bad ? 'error' : ''; status.textContent = text; };
  const parts = [];
  if (v.here) {
    const go = button(H.run, async () => {
      go.disabled = true;
      say(H.looking);
      try {
        const can = await support(), r = can.ok ? await look(v.here.id, { gpu: can.webgpu }) : null;
        if (!r) say(can.reason, true);
        else if (r.no) say(H.no[r.no](r.sizeMB), true);
        else {
          const model = { ...r.model, good: H.good, needs: H.needs, license: v.here.license || m.license };
          const id = await addModel(model);
          if (id) { say(''); offerModel(id); } else say(H.no.device(), true);
        }
      } catch (e) { say(wrong(e), true); }
      go.disabled = false;
    }, 'btn btn-main');
    parts.push(el('div', {}, el('div', { className: 'get-row' }, go), el('p', { className: 'help', textContent: v.here === m ? H.runLine : H.runOther(v.here.id) })));
  }
  if (m.online) parts.push(el('div', {}, el('div', { className: 'get-row' }, button(H.use, () => useHub(m.id), v.here ? 'btn' : 'btn btn-main')), el('p', { className: 'help', textContent: H.useLine })));
  if (v.gguf) {
    const line = `ollama run hf.co/${v.gguf.id}`, b = button(W.thread.copy, () => copy(line, b), 'btn');
    b.setAttribute('aria-label', `${W.thread.copy}: ${line}`);
    parts.push(el('div', {}, el('div', { className: 'pull' }, el('code', { textContent: line }), b), el('p', { className: 'help', textContent: H.ownLine })));
  }
  status.textContent = parts.length ? '' : H.noWay;
  body.replaceChildren(...parts, status, el('p', { className: 'help links' },
    el('a', { href: `https://huggingface.co/${m.id}`, target: '_blank', rel: 'noopener noreferrer', textContent: H.page }), m.license ? ` ${H.license(m.license)}` : '', m.asks ? ` ${H.asks}` : ''));
}
