// chat-search.js: search in the titles and the words of all chats, or of one project. The text of the chats is read once and
// kept in memory, so typing does not wait for the disk. Capitals and accents do not matter.
import * as store from './store.js';
import { byArrows } from './projects.js';
import { DATES, W } from './words.js';
import { el, openSheet } from './ui.js';

const S = W.search;
const SHOWN = 50, AROUND = 60; // chats in the list, characters beside a word that was found
const texts = new Map(); // chat id -> {at, texts: [{id, text, low}]}

// The same length as before, so that a place in one is the place in the other.
const plain = (t) => (/^[\x00-\x7f]*$/.test(t) ? t.toLowerCase() : t.replace(/[^\x00-\x7f]|[A-Z]+/g, (c) => {
  if (c.length > 1) return c.toLowerCase();
  const d = (/[\u00c0-\u024f\u0370-\u04ff\u1e00-\u1eff]/.test(c) ? c.normalize('NFD')[0] : c).toLowerCase();
  return d.length === 1 ? d : c;
}));

async function readTexts(chats) {
  const old = chats.filter((c) => texts.get(c.id)?.at !== c.updatedAt);
  for (const { id, texts: list } of await store.chatTexts(old.map((c) => c.id))) texts.set(id, { at: old.find((c) => c.id === id).updatedAt, texts: list.map((t) => ({ ...t, low: plain(t.text) })) });
}

/** Chats that hold every word, those with the words in the title first: [{chat, message, text, at}], text being the message where most of them are. */
export function lookFor(chats, query) {
  const want = plain(query).split(/\s+/).filter(Boolean);
  if (!want.length) return chats.map((chat) => ({ chat, want }));
  const titles = [], others = [];
  for (const chat of chats) {
    const title = plain(chat.title || W.sidebar.untitled), list = texts.get(chat.id)?.texts ?? [], open = want.filter((w) => !title.includes(w));
    if (!open.every((w) => list.some((t) => t.low.includes(w)))) continue;
    let best = null, most = 0;
    for (const t of list) { const n = want.reduce((sum, w) => sum + t.low.includes(w), 0); if (n > most) { most = n; best = t; } }
    (open.length ? others : titles).push({ chat, want, message: best?.id ?? '', text: best?.text ?? '', at: best ? Math.min(...want.map((w) => best.low.indexOf(w)).filter((n) => n >= 0)) : 0 });
  }
  return [...titles, ...others];
}

function marked(text, want) {
  const low = plain(text), out = [];
  for (let at = 0; at < text.length;) {
    let next = -1, size = 0;
    for (const w of want) { const n = low.indexOf(w, at); if (n >= 0 && (next < 0 || n < next || (n === next && w.length > size))) { next = n; size = w.length; } }
    if (next < 0) { out.push(text.slice(at)); break; }
    if (next > at) out.push(text.slice(at, next));
    out.push(el('mark', { textContent: text.slice(next, next + size) }));
    at = next + size;
  }
  return out;
}
const piece = ({ text, at, want }) => {
  let from = Math.max(0, at - AROUND);
  if (from) from = text.indexOf(' ', from) + 1 || from;
  if (from > at) from = at;
  const part = text.slice(from, at + 160).replace(/\s+/g, ' ');
  return [from ? '…' : '', ...marked(part, want), at + 160 < text.length ? '…' : ''];
};

/** Opens the search. project: only its chats. nameOf(id): the name of a project. Gives {id, message} to open, or null. */
export async function searchChats({ project = null, nameOf = () => '' } = {}) {
  let answer = null;
  await openSheet({
    title: project ? S.titleIn(project.name) : S.title, className: 'sheet search', focus: () => document.getElementById('search-words'),
    body: (box) => {
      const input = el('input', { id: 'search-words', type: 'text', autocomplete: 'off', spellcheck: false, placeholder: S.placeholder, enterKeyHint: 'search' }), state = el('p', { className: 'help' }), rows = el('div', { className: 'pick-list', id: 'search-found' });
      input.setAttribute('role', 'searchbox'); // a field of type search would keep Escape for itself
      input.setAttribute('aria-label', S.label);
      input.setAttribute('aria-controls', rows.id);
      state.setAttribute('role', 'status');
      const open = (r) => { answer = { id: r.chat.id, message: r.message ?? '' }; box.close(); };
      let chats = [], ready = false, first = null;
      const draw = () => {
        const found = lookFor(chats, input.value), some = found.slice(0, input.value.trim() ? SHOWN : 8), asked = !!input.value.trim();
        first = asked ? some[0] : null;
        rows.replaceChildren(...some.map((r) => {
          const name = nameOf(r.chat.project), day = new Date(r.chat.updatedAt).toLocaleDateString(DATES, { day: 'numeric', month: 'short', year: 'numeric' });
          const line = r.text && r.want.length ? piece(r) : null;
          return el('button', { type: 'button', className: 'pick', onclick: () => open(r) }, el('span', { className: 'row-name' }, ...marked(r.chat.title || W.sidebar.untitled, r.want)), line && el('span', { className: 'row-line search-piece' }, ...line), el('span', { className: 'search-where', textContent: [day, !project && name].filter(Boolean).join(', ') }));
        }));
        state.textContent = !ready ? S.reading : !chats.length ? S.empty : !asked ? S.latest : !found.length ? S.none : found.length > some.length ? S.first(some.length, found.length) : S.found(found.length);
      };
      input.oninput = () => { if (ready) draw(); };
      input.onkeydown = (e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); rows.firstElementChild?.focus(); }
        if (e.key === 'Enter' && !e.isComposing && first) { e.preventDefault(); open(first); }
      };
      rows.onkeydown = (e) => { if (e.key === 'ArrowUp' && document.activeElement === rows.firstElementChild) { e.preventDefault(); input.focus(); } else byArrows(e); };
      draw();
      store.listChats().then(async (list) => { chats = project ? list.filter((c) => c.project === project.id) : list; await readTexts(chats); ready = true; draw(); });
      return el('div', {}, input, state, rows);
    },
  });
  return answer;
}
