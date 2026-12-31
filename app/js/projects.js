// projects.js: projects in a chat. Which project a new chat begins in, what of it goes to the model, moving and deleting.
// store.js keeps them, projects-view.js shows them, main.js has the chat. Own nodes: #project-chip and #in-project.
import * as store from './store.js';
import { find, keyWords, withPassages } from './passages.js';
import { harmless } from './library-chat.js';
import { W } from './words.js';
import { $, app, button, el, field, openSheet, toast } from './ui.js';

const P = W.projects;
let all = new Map(); // id -> project, without the text of its files
export const projectOf = (id) => all.get(id) ?? null;
export const projects = () => [...all.values()];
export async function loadProjects() { all = new Map((await store.listProjects()).map((p) => [p.id, p])); }

/* ---------- the project of the next new chat ---------- */

let chosen = '';
export const nextProject = () => (all.has(chosen) ? chosen : '');
export function setProject(id) { chosen = all.has(id) ? id : ''; }

/** chat: the open one, or null. A chat that has begun shows its project at the top, one that has not in the message box. */
export function drawProject(chat, inChat) {
  const chip = $('project-chip'), top = $('in-project'), now = chat ? projectOf(chat.project) : projectOf(chosen);
  top.hidden = !inChat || !chat || !now;
  top.textContent = now?.name ?? '';
  top.title = now ? P.open(now.name) : '';
  top.onclick = () => app.openProject(now.id);
  chip.hidden = !!chat || !now;
  chip.title = P.chipHint;
  if (chip.hidden) { chip.replaceChildren(); return; }
  const cross = button('', () => { chosen = ''; drawProject(null, inChat); $('input').focus(); }, 'cross');
  cross.setAttribute('aria-label', P.leave(now.name));
  chip.replaceChildren(button(P.using(now.name), () => app.openProject(now.id), 'chip-name'), cross);
}

/* ---------- its files ---------- */

let last = null; // {id, at, files}: the same objects again, so that their index is made once
export async function filesOf(id) {
  const p = all.get(id);
  if (!p?.files.length) return [];
  if (last?.id !== id || last.at !== p.updatedAt) last = { id, at: p.updatedAt, files: await store.projectFiles(id) };
  return last.files;
}

const ASKS_FILES = /(?<!\p{L})(files?|documents?|docs?|pdf|pages?|attached|fichiers?|documentos?|dateien?|dokumente?|archivos?|arquivos?|ficheros?|pièces? jointes?)(?!\p{L})/iu;
/** The passages of these files that fit the question, or null: a question about something else gets none of them. */
export function fitting(files, question, room, before = '') {
  if (!files.length) return null;
  const got = find(files, question, room, before);
  const about = ASKS_FILES.test(question) || files.some((f) => question.toLowerCase().includes(f.name.toLowerCase().replace(/\.\w+$/, '')));
  if (about) return got;
  if (!got.whole) return got.found ? got : null;
  const there = new Set(got.passages.flatMap((p) => keyWords(p.text)));
  return keyWords(question).some((w) => there.has(w)) ? got : null;
}

/**
 * Files attached to a chat, and those of its project, for one question. Gives what find() gives and `put`, which writes the
 * passages into the question: put(history, short), short for a small model. null: nothing to read.
 */
export function readAlong(question, own, kept, room, before) {
  const mine = own.length ? find(own, question.content, kept.length ? Math.floor(room / 2) : room, before) : null;
  const more = fitting(kept, question.content, mine ? Math.floor(room / 2) : room, before);
  if (!mine && !more) return null;
  const got = { passages: [...(mine?.passages ?? []), ...(more?.passages ?? [])], all: (mine?.all ?? 0) + (more?.all ?? 0), whole: (mine?.whole ?? true) && (more?.whole ?? true), found: mine ? mine.found : more.found, optional: !mine };
  return { ...got, question, put: (history, short = false) => history.map((o) => (o === question ? { ...o, question: o.content, content: withPassages(o.content, { ...got, passages: harmless(got.passages) }, short) } : o)) };
}

/* ---------- making, moving, deleting ---------- */

const refused = (e) => { if (e?.code !== 'storage') console.error(e); toast(P.failed, true); };

/** Saves and tells the list. files: their text, when it changed. false: not saved. */
export async function keep(project, files) {
  try { const p = await store.saveProject(project, files); all = new Map([[p.id, p], ...[...all].filter(([id]) => id !== p.id)]); return p; } catch (e) { refused(e); return false; }
}

/** Asks for a name. Gives the project, or false. */
export async function nameProject(project = null) {
  const name = el('input', { type: 'text', maxLength: store.PROJECT.name, autocomplete: 'off', value: project?.name ?? '' });
  const said = await openSheet({ title: project ? P.rename : P.create, focus: () => name, body: (box) => {
    const go = () => { if (name.value.trim()) box.close('yes'); else name.focus(); };
    name.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go(); } };
    return el('div', {}, field(P.name, name, P.nameHint), el('div', { className: 'get-row' }, button(P.save, go, 'btn btn-main')));
  } });
  return said === 'yes' ? keep({ ...project, name: name.value }) : false;
}

/** Where this chat should go: a project, '' for none, or undefined when the person closed it. */
export async function askWhere(chat) {
  let answer, make = false;
  await openSheet({ title: P.moveTitle, line: P.moveLine, body: (box) => {
    const row = (id, name, line) => {
      const b = el('button', { type: 'button', className: 'pick', onclick: () => { answer = id; box.close(); } }, el('span', { className: 'row-name', textContent: name }), line && el('span', { className: 'row-line', textContent: line }));
      if (id === chat.project) b.setAttribute('aria-current', 'true');
      return b;
    };
    const rows = el('div', { className: 'pick-list' }, ...projects().map((p) => row(p.id, p.name)), projectOf(chat.project) && row('', P.out, P.outLine));
    rows.onkeydown = byArrows;
    setTimeout(() => rows.firstElementChild?.focus());
    return el('div', {}, rows, el('div', { className: 'get-row' }, button(P.create, () => { make = true; box.close(); }, 'btn')));
  } });
  if (make) return (await nameProject())?.id;
  return answer;
}
/** The arrow keys go through a list of buttons. */
export function byArrows(e) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const rows = [...e.currentTarget.children], at = rows.indexOf(document.activeElement);
  rows[Math.max(0, Math.min(rows.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
}

/** Asks whether the chats go too. 'keep', 'both' or ''. n: how many chats it has. */
export async function askDelete(project, n) {
  return openSheet({ title: P.deleteTitle(project.name), line: P.deleteText(n), body: (box) => {
    const go = (text, value, kind) => button(text, () => box.close(value), `btn ${kind}`);
    return el('div', { className: 'get-row' }, ...(n ? [go(P.deleteKeep, 'keep', ''), go(P.deleteBoth(n), 'both', 'btn-danger')] : [go(P.deleteOnly, 'keep', 'btn-danger')]), go(W.confirm.cancel, '', ''));
  } });
}
export async function dropProject(id, chats) {
  const gone = await store.deleteProject(id, { chats });
  all.delete(id);
  return gone;
}
