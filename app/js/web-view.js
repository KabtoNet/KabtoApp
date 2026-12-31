// web-view.js: the Web part. An address or a few words: the text is shown here when the site allows it (web-read.js), and
// otherwise the page opens in a small window beside Kabto, which knows nothing about Kabto. In the desktop app that window
// is made in desktop/src/main.rs. The pages read here belong to no chat: they are gone with the tab.
import { openOutside, tinyBrowser, visit } from './web-panel.js';
import { searchPage } from './web-read.js';
import { aim, searchAddress } from './web-tools.js';
import { W } from './words.js';
import { $, button, el, local, toast } from './ui.js';

const S = W.web;
const KEY = 'kabto.web';
const MOST = 8;
const book = { pages: [] };
let ui = null, last = null;

const wholeWeb = (words) => `https://duckduckgo.com/?q=${encodeURIComponent(words)}`;
/** "kabto.fun" is an address, "green tea" is a search. Gives an https address, {words}, or null for anything else. */
export function addressOf(text) {
  const t = text.trim();
  if (!t) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(t) && !/^https?:\/\//i.test(t) && !/^[\w.-]+:\d+/.test(t)) return null; // javascript:, file:, data:
  const isAddress = /^https?:\/\//i.test(t) || (/^[^\s/]+\.[a-z]{2,}(:\d+)?([/?#]|$)/i.test(t) && !/\s/.test(t));
  if (!isAddress) return { words: t };
  try {
    const url = new URL(t.replace(/^(https?:\/\/)?/i, 'https://'));
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

const recent = () => { try { const l = JSON.parse(local.get(KEY) || '[]'); return Array.isArray(l) ? l.filter((o) => o && typeof o.text === 'string').slice(0, MOST) : []; } catch { return []; } };

// Read here if it can be. The window of a page that cannot opens by itself, as long as the browser lets it.
function read(url, work) {
  last?.abort();
  last = new AbortController();
  const { signal } = last;
  ui.tiny.node.hidden = false;
  return visit(ui.tiny, book, url, { signal, work: work && (() => work(signal)), more: (e) => {
    if (work || ['private', 'address', 'offline', 'missing'].includes(e.kind)) return '';
    openOutside(url);
    return S.beside;
  } });
}

async function open(text) {
  const to = addressOf(text);
  if (!to || (typeof to === 'string' && aim(to).problem)) { toast(S.bad, true); ui.input.focus(); return; }
  local.set(KEY, JSON.stringify([{ text: text.trim().slice(0, 300) }, ...recent().filter((o) => o.text !== text.trim())].slice(0, MOST)));
  ui.input.value = '';
  drawRecent();
  ui.whole.hidden = !to.words;
  if (!to.words) { await read(to); return; }
  ui.whole.firstChild.onclick = () => openOutside(wholeWeb(to.words));
  const language = (navigator.language || 'en').slice(0, 2).toLowerCase(), args = { query: to.words, language };
  await read(searchAddress(args), (signal) => searchPage(args, signal));
}

export function drawWeb() {
  if (ui) { drawRecent(); return; }
  const input = el('input', { id: 'web-input', type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, maxLength: 1000, placeholder: S.placeholder });
  input.setAttribute('aria-label', S.label);
  const form = el('form', { className: 'scene-form' }, input, el('button', { type: 'submit', className: 'btn btn-main', textContent: S.open }));
  form.onsubmit = (e) => { e.preventDefault(); if (input.value.trim()) open(input.value); };
  const tiny = tinyBrowser({ book: () => book, read: (url) => { ui.whole.hidden = true; read(url); } });
  tiny.node.hidden = true;
  const all = button(S.whole, null, 'btn');
  all.title = S.wholeHint;
  ui = { input, tiny, list: el('section', { className: 'part' }), whole: el('div', { className: 'get-row', hidden: true }, all, el('p', { className: 'help', textContent: S.wholeHint })) };
  $('view-web').replaceChildren(el('div', { className: 'page' }, el('h1', { tabIndex: -1, textContent: S.title }), el('p', { className: 'page-line', textContent: S.line }),
    form, el('div', { className: 'scene-ideas' }, ...S.places.map(([name, address]) => button(name, () => open(address), 'btn'))),
    ui.whole, tiny.node, ui.list, el('p', { className: 'help', textContent: S.note })));
  drawRecent();
}

function drawRecent() {
  const list = recent();
  ui.list.hidden = !list.length;
  ui.list.replaceChildren(el('h2', { textContent: S.recent }), el('div', { className: 'web-recent' }, ...list.map((o) => button(o.text, () => open(o.text), 'btn'))),
    el('div', { className: 'get-row' }, button(S.clear, () => { local.set(KEY, ''); drawRecent(); ui.input.focus(); }, 'btn-text')));
}
