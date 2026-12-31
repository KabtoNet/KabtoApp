// ui.js: small building blocks every view uses. Text from outside only enters as text nodes.
import { clean } from './markdown.js';
import { PUBLIC_APP, W } from './words.js';

export const $ = (id) => document.getElementById(id);
export const wide = matchMedia('(min-width: 860px)');
export const inTauri = '__TAURI_INTERNALS__' in window || location.protocol === 'tauri:' || location.hostname === 'tauri.localhost';
// The address that links for other people start with. The one of the desktop window means nothing on another computer.
export const linkBase = inTauri ? PUBLIC_APP : `${location.origin}${location.pathname}`;
export const onPhone = navigator.userAgentData?.mobile ?? /Android|iPhone|iPad|iPod/.test(navigator.userAgent);
export const byFinger = matchMedia('(hover: none) and (pointer: coarse)'); // no mouse: the keyboard covers half of the screen when a field gets the focus
export const isAbort = (e) => e?.name === 'AbortError';

// Filled by main.js, so that the views do not have to import it.
export const app = {
  go() {},            // go(view): opens a part of the app
  modelChanged() {},  // the model in use changed
  agentTurn() {},     // agentTurn(title, halt): the Agent takes its turn with the model, see main.js
  room: () => 10_000, // how many characters the model in use can read at once
  useSkill() {},      // useSkill(id, example): puts a skill, and a first line, in the message box
  oldChats: async () => false, // oldChats(file): an export of ChatGPT or Claude goes to the chats, after a yes
  useLibrary() {},    // useLibrary({id, name}): a new chat that asks this collection
  openProject() {},   // openProject(id): the page of a project, '' for the list
  book() { return null; },  // the web pages of the task that is open in the Agent, set by agent-view.js
  followPages() {},   // another chat or task is open: the panel with web pages follows
  webPanel() {},      // loads web-panel.js
  openPage() {},      // openPage(message, i): the web page an answer comes from, at that passage
  askPage() {},       // askPage(page): a new chat with the text of this page
  keepChat() {},      // keepChat(chat): writes it to disk, after a page was added
  sealAnswer() {},    // opens Seal with an answer that others can check
  sealWords() {},     // opens Seal with these words ready
  seal() {},          // seal(file, kind, madeWith): opens Seal with this file ready
  skillsChanged() {}, // a skill was added, changed, removed or switched
};

export function el(tag, props, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids.filter((k) => k !== null && k !== undefined && k !== false));
  return node;
}
export const button = (text, onclick, className = '') => el('button', { type: 'button', textContent: text, onclick, className });

let fields = 0;
export function field(label, input, hint = '') {
  input.id ||= `field-${++fields}`;
  const help = hint && el('p', { className: 'help', id: `${input.id}-help`, textContent: hint });
  if (help) input.setAttribute('aria-describedby', help.id);
  return el('div', { className: 'field' }, el('label', { htmlFor: input.id, textContent: label }), input, help);
}

// A square on/off switch: a real checkbox.
export function toggle(label, checked, onchange) {
  const box = el('input', { type: 'checkbox', className: 'switch', checked });
  box.setAttribute('role', 'switch');
  box.setAttribute('aria-label', label);
  box.onchange = () => onchange(box.checked, box);
  return box;
}

// The helmet beside an answer. Class `is-working` while the model works.
export const mark = () => el('img', { className: 'mark', src: 'logo.webp', alt: '', width: 24, height: 20 });

/* ---------- what is said aloud, once ---------- */

/** For a screen reader. In an open dialog nothing outside of it is read, so the dialog has a place of its own for it. */
let saying = 0;
export function say(text) {
  clearTimeout(saying);
  for (const p of document.querySelectorAll('#said, .said')) p.textContent = '';
  saying = setTimeout(() => {
    const box = [...document.querySelectorAll('dialog[open] > .said')].at(-1) ?? $('said');
    if (!box) return;
    box.textContent = text;
    saying = setTimeout(() => { box.textContent = ''; }, 5000); // nobody finds it a second time while reading the page
  }, 80);
}

/* ---------- the keyboard of a phone ---------- */

// Where the page does not get smaller by itself (iOS), --room is the height that is left, so the message box stays above the keyboard.
const vv = window.visualViewport;
function fitRoom() {
  const root = document.documentElement, covered = innerHeight - vv.height;
  const open = vv.scale < 1.05 && covered > 100 && !!document.activeElement?.matches('input, textarea, select');
  root.toggleAttribute('data-keyboard', open);
  if (!open) { root.style.removeProperty('--room'); return; }
  root.style.setProperty('--room', `${Math.round(vv.height)}px`);
  if (vv.offsetTop) scrollTo(0, 0);
  document.activeElement.scrollIntoView({ block: 'nearest' });
}
if (vv && !document.body.classList.contains('alone')) for (const what of ['resize', 'scroll']) vv.addEventListener(what, fitRoom);

/* ---------- toast, dialogs, copy ---------- */

const toastBox = $('toast');
let toastTimer = 0;
if (toastBox.showPopover) toastBox.popover = 'manual';
/** way: {name, act}, a button for the next step. Such a message stays until it is used or closed. */
export function toast(text, bad = false, way = null) {
  clearTimeout(toastTimer);
  toastBox.dataset.state = bad ? 'error' : '';
  toastBox.textContent = text;
  toastBox.classList.toggle('has-way', !!way);
  if (way) {
    const cross = button('', () => toast(''), 'icon-btn cross');
    cross.setAttribute('aria-label', W.toast.dismiss);
    toastBox.append(button(way.name, () => { toast(''); way.act(); }, 'btn'), cross);
  }
  say(text);
  if (toastBox.showPopover) { // the top layer, or an open dialog would cover it
    if (toastBox.matches(':popover-open')) toastBox.hidePopover();
    toastBox.showPopover();
  }
  if (!way) toastTimer = setTimeout(() => {
    toastBox.textContent = '';
    if (toastBox.hidePopover && toastBox.matches(':popover-open')) toastBox.hidePopover();
  }, text ? Math.max(3000, text.length * 70) : 0);
}

/** What was just put on the page is on the screen: now something slow may start. */
export const painted = () => new Promise((r) => { requestAnimationFrame(() => setTimeout(r)); setTimeout(r, 300); }); // no frames come while the tab is hidden

/** After something was drawn again or switched off, the focus can be gone. It goes to `near`, or to the title of the page. */
export function catchFocus(near = null, wait = 0) {
  setTimeout(() => {
    const at = document.activeElement;
    if ((at && at !== document.body && at.isConnected && !at.disabled) || document.querySelector('dialog[open], .menu-box')) return;
    const to = near?.isConnected && !near.disabled && near.checkVisibility() ? near : [...document.querySelectorAll('.view h1')].find((h) => h.checkVisibility()) ?? (byFinger.matches ? null : $('input'));
    to?.focus({ preventScroll: true });
  }, wait);
}

const saidBox = () => { const p = el('p', { className: 'sr-only said' }); p.setAttribute('role', 'status'); return p; };

let sheets = 0;
// A dialog built on the spot and removed when it closes. Resolves with its return value.
export function openSheet({ title, line = '', className = 'sheet', body, focus }) {
  const h = el('h2', { id: `sheet-${++sheets}`, textContent: title, tabIndex: -1 }); // read first when no field has the focus
  const box = el('dialog', { className });
  box.setAttribute('aria-labelledby', h.id);
  const cross = button('', () => box.close(), 'icon-btn cross');
  cross.setAttribute('aria-label', W.settings.close);
  box.append(el('header', { className: 'sheet-head' }, el('div', {}, h, line && el('p', { textContent: line })), cross), el('div', { className: 'sheet-body' }, body(box)), saidBox());
  // A press that starts on the page behind closes it; selecting text and letting go outside does not.
  let outside = false;
  box.addEventListener('pointerdown', (e) => { outside = e.target === box; });
  box.addEventListener('click', (e) => { if (e.target === box && outside) box.close(); });
  return new Promise((resolve) => {
    let over = false; const done = () => { if (over) return; over = true; box.remove(); resolve(box.returnValue); catchFocus(null, 200); };
    const shut = box.close.bind(box); box.close = (v) => { shut(v); queueMicrotask(done); }; // the event can come late on a busy computer: the next dialog must not find this one
    box.addEventListener('close', done);
    document.body.append(box);
    box.showModal();
    (focus?.() || h).focus?.();
  });
}

export function confirmIt({ title, text, yes }) {
  return new Promise((resolve) => {
    const h = el('h2', { id: 'confirm-title', textContent: title });
    const p = el('p', { id: 'confirm-text', textContent: text });
    const box = el('dialog', { className: 'confirm' }, h, p);
    box.setAttribute('aria-labelledby', h.id);
    box.setAttribute('aria-describedby', p.id);
    const cancel = button(W.confirm.cancel, () => box.close(), 'btn');
    box.append(el('div', { className: 'confirm-actions' }, cancel, button(yes, () => box.close('yes'), 'btn btn-danger')));
    box.addEventListener('close', () => { box.remove(); resolve(box.returnValue === 'yes'); catchFocus(null, 200); });
    document.body.append(box);
    box.showModal();
    cancel.focus();
  });
}

export async function copy(text, from) {
  try {
    await navigator.clipboard.writeText(clean(text)); // no control characters: a paste in a terminal must not run by itself
    const before = from.dataset.label ??= from.textContent;
    from.textContent = W.thread.copied;
    say(W.thread.copied);
    setTimeout(() => { from.textContent = before; }, 1500);
  } catch { toast(W.toast.copyFailed, true); }
}

export function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = el('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export const local = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* blocked */ } },
};

/** The language the person wants answers in, by its English name, or ''. Chosen in Settings. */
export const answerLanguage = () => (/^[A-Z][A-Za-z ()]{2,40}$/.test(local.get('kabto.language') ?? '') ? local.get('kabto.language') : '');

/* ---------- a small menu above a button ---------- */

// groups: [{title, items: [{name, line, on, state, act}], note}]. whole: its line is shown to the end. `on` is true or false for a choice, a `box` item is a switch.
// closed() comes after the menu is gone, and after act() when something was chosen.
let openMenuBox = null;
export function openMenu(anchor, label, groups, closed = null) {
  if (openMenuBox) { const same = openMenuBox.anchor === anchor; openMenuBox.close(); if (same) return; }
  const box = el('div', { className: 'menu-box' });
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', label);
  for (const g of groups) {
    if (g.title) box.append(el('p', { className: 'menu-title', textContent: g.title }));
    for (const it of g.items) {
      const kids = [it.sign && el('span', { className: 'menu-sign' }, ...it.sign), el('span', { className: 'menu-name', textContent: it.name }), it.state && el('span', { className: `menu-state${it.kept ? ' is-kept' : ''}`, textContent: it.state }), it.line && el('span', { className: `menu-line${it.whole ? ' is-whole' : ''}`, textContent: it.line })];
      if (it.box) {
        box.append(el('label', { className: 'menu-item' }, ...kids, toggle(it.name, it.on, it.act)));
        continue;
      }
      const b = el('button', { type: 'button', className: `menu-item${it.sign ? ' has-sign' : ''}`, onclick: () => { close(); anchor.focus({ preventScroll: true }); it.act(); } }, ...kids);
      if (it.on) b.setAttribute('aria-current', 'true');
      box.append(b);
    }
    if (g.note) box.append(el('p', { className: 'menu-note', textContent: g.note }));
  }
  const place = () => {
    if (!anchor.isConnected) { close(); return; }
    const a = anchor.getBoundingClientRect(), phone = innerWidth < 480, w = phone ? innerWidth - 24 : 360; // on a phone it is as wide as the message box
    box.style.top = box.style.bottom = '';
    box.style.width = `${w}px`;
    box.style.left = `${phone ? 12 : Math.max(8, Math.min(a.left, innerWidth - w - 8))}px`;
    const above = a.top - 16, below = innerHeight - a.bottom - 16;
    if (above >= below) { box.style.bottom = `${innerHeight - a.top + 8}px`; box.style.maxHeight = `${above}px`; }
    else { box.style.top = `${a.bottom + 8}px`; box.style.maxHeight = `${below}px`; }
  };
  const room = new ResizeObserver(place);
  const outside = (e) => { if (!box.contains(e.target) && !anchor.contains(e.target)) close(); };
  const keys = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); anchor.focus(); return; }
    const all = [...box.querySelectorAll('button, input')], at = all.indexOf(document.activeElement);
    if (e.key === 'Tab' && at === (e.shiftKey ? 0 : all.length - 1)) { close(); anchor.focus(); if (e.shiftKey) e.preventDefault(); return; } // goes on from the button
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
  };
  function close() {
    box.remove();
    anchor.setAttribute('aria-expanded', 'false');
    removeEventListener('pointerdown', outside, true);
    room.disconnect();
    removeEventListener('resize', place);
    openMenuBox = null;
    if (closed) setTimeout(closed);
  }
  document.body.append(box);
  place();
  box.addEventListener('keydown', keys);
  box.addEventListener('focusout', (e) => { if (e.relatedTarget && !box.contains(e.relatedTarget)) close(); });
  addEventListener('pointerdown', outside, true);
  addEventListener('resize', place); // the keyboard of a phone goes away when the menu opens: that must not close it
  room.observe(document.body);
  anchor.setAttribute('aria-expanded', 'true');
  openMenuBox = { anchor, close };
  const first = box.querySelector('[aria-current]') || box.querySelector('button, input');
  first?.focus({ preventScroll: true });
  if (first?.hasAttribute('aria-current')) first.scrollIntoView({ block: 'nearest', behavior: 'instant' }); // the one in use is in sight, also at the end of a long list
}
