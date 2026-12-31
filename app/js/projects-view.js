// projects-view.js: the list of projects, and the page of one: instructions, collection, files, chats. main.js gives the chats.
import * as store from './store.js';
import { hasLibrary, listLibrary } from './library.js';
import { ACCEPT, FileError, isPicture, readFile } from './files.js';
import { filesOf, keep, nameProject, projectOf, projects } from './projects.js';
import { W } from './words.js';
import { $, app, button, el, field, say, toast } from './ui.js';

const P = W.projects;
const view = $('view-projects');
let turn = 0;

/** id: the project to show, '' for the list. actions: {chats(), row(chat), newChat(id), task(id), search(id), remove(id)} of main.js. */
export async function drawProjects(id, actions) {
  const mine = ++turn, chats = await actions.chats();
  if (mine !== turn) return;
  const project = projectOf(id);
  if (id && !project) { toast(P.gone, true); app.openProject(''); return; }
  view.replaceChildren(project ? page(project, chats.filter((c) => c.project === id), actions) : list(chats, actions));
  view.querySelector('h1').focus({ preventScroll: true });
}

function list(chats) {
  const count = new Map();
  for (const c of chats) count.set(c.project, (count.get(c.project) ?? 0) + 1);
  const make = button(P.create, async () => { const p = await nameProject(); if (p) app.openProject(p.id); }, 'btn btn-main');
  return el('div', { className: 'page' }, el('h1', { tabIndex: -1, textContent: P.title }), el('p', { className: 'page-line', textContent: P.line }), el('div', { className: 'get-row' }, make),
    projects().length ? el('div', { className: 'part project-list' }, ...projects().map((p) => el('button', { type: 'button', className: 'project-row', onclick: () => app.openProject(p.id) }, el('span', { className: 'row-name', textContent: p.name }), el('span', { className: 'row-line', textContent: P.facts(count.get(p.id) ?? 0, p.files.length) }))))
      : el('p', { className: 'part help', textContent: P.empty }));
}

function page(project, chats, actions) {
  const { id } = project, row = el('ul', { className: 'project-chats' }, ...chats.map(actions.row));
  return el('div', { className: 'page' }, button(P.all, () => app.openProject(''), 'btn-text'), el('h1', { tabIndex: -1, textContent: project.name }),
    el('div', { className: 'get-row' }, button(P.newChat, () => actions.newChat(id), 'btn btn-main'), button(P.task, () => actions.task(id), 'btn'), chats.length ? button(P.search, () => actions.search(id), 'btn') : null,
      button(P.rename, async () => { if (await nameProject(projectOf(id))) app.openProject(id); }, 'btn'), button(P.remove, () => actions.remove(id), 'btn')),
    instructions(id), collection(id), files(id),
    part(P.chats, chats.length ? row : el('p', { className: 'help', textContent: P.noChats })));
}
const part = (title, ...kids) => { const h = el('h2', { textContent: title, id: `project-part-${title.toLowerCase()}` }), s = el('section', { className: 'part' }, h, ...kids); s.setAttribute('aria-labelledby', h.id); return s; };

// Kept while it is written: nobody loses a text because a button was not pressed.
function instructions(id) {
  const text = el('textarea', { id: 'project-instructions-text', rows: 5, maxLength: store.PROJECT.instructions, value: projectOf(id).instructions, placeholder: P.instructionsPlaceholder }), state = el('p', { className: 'help' });
  let timer = 0;
  const save = async () => {
    clearTimeout(timer);
    timer = 0;
    const now = projectOf(id);
    if (!now || now.instructions === text.value) return;
    if (await keep({ ...now, instructions: text.value })) state.textContent = P.saved;
  };
  text.oninput = () => { state.textContent = ''; clearTimeout(timer); timer = setTimeout(save, 600); };
  text.onchange = save;
  return part(P.instructions, field(P.instructionsLabel, text, P.instructionsHint), state);
}

function collection(id) {
  const box = el('div'), draw = (collections) => {
    if (!collections.length) { box.replaceChildren(el('p', { className: 'help', textContent: P.noneYet }), el('div', { className: 'get-row' }, button(P.openLibrary, () => app.go('library'), 'btn'))); return; }
    const pick = el('select', { id: 'project-collection' }, el('option', { value: '', textContent: P.noCollection }), ...collections.map((c) => el('option', { value: c.id, textContent: c.name })));
    pick.value = projectOf(id)?.library?.id ?? '';
    if (pick.selectedIndex < 0) pick.value = '';
    pick.onchange = async () => { const c = collections.find((x) => x.id === pick.value), { library, ...rest } = projectOf(id); if (await keep(c ? { ...rest, library: { id: c.id, name: c.name } } : rest)) toast(P.saved); };
    box.replaceChildren(field(P.libraryLabel, pick, P.libraryHint));
  };
  if (hasLibrary()) listLibrary().then((l) => draw(l.collections), () => draw([])); else draw([]);
  return part(P.library, box);
}

function files(id) {
  const box = el('ul', { id: 'project-files' }), state = el('p', { className: 'help' }), input = el('input', { type: 'file', multiple: true, accept: ACCEPT.replace('image/*,', ''), hidden: true });
  const draw = () => {
    const now = projectOf(id)?.files ?? [];
    box.hidden = !now.length;
    box.replaceChildren(...now.map((f, i) => {
      const cross = button('', async () => {
        cross.disabled = true;
        const left = (await filesOf(id)).filter((_, at) => at !== i);
        if (await keep(projectOf(id), left)) draw(); else cross.disabled = false;
        (box.querySelectorAll('.cross')[Math.min(i, left.length - 1)] ?? add).focus({ preventScroll: true });
      }, 'icon-btn cross');
      cross.setAttribute('aria-label', P.removeFile(f.name));
      return el('li', {}, el('span', { textContent: f.name }), el('span', { className: 'help', textContent: P.size(f.chars) }), cross);
    }));
  };
  let busy = false;
  const take = async (chosen) => {
    if (busy) return;
    busy = add.disabled = true;
    const have = [...await filesOf(id)], bad = [];
    let n = 0;
    for (const f of chosen) {
      state.textContent = W.files.reading(f.name);
      if (isPicture(f)) { bad.push(`${f.name}: ${P.pictures}`); continue; }
      if (have.length >= store.PROJECT.files) { bad.push(P.manyFiles); break; }
      if (have.some((x) => x.name === f.name)) { bad.push(P.fileThere(f.name)); continue; }
      try {
        const { name, parts } = await readFile(f), size = (list) => list.reduce((m, x) => m + x.parts.reduce((k, p) => k + p.text.length, 0), 0);
        if (size(have) + size([{ parts }]) > store.PROJECT.chars) { bad.push(`${f.name}: ${P.fullFiles}`); continue; }
        have.push({ name, parts });
        n++;
      } catch (e) { if (!(e instanceof FileError)) console.error(e); bad.push(`${f.name}: ${W.files.errors[e.kind] ?? W.files.errors.broken}`); }
    }
    if (n && !(projectOf(id) && await keep(projectOf(id), have))) n = 0;
    busy = add.disabled = false;
    state.textContent = [n && P.fileAdded(n), ...bad].filter(Boolean).join(' ');
    say(state.textContent);
    draw();
    if (document.activeElement === document.body) add.focus({ preventScroll: true });
  };
  const add = button(P.addFiles, () => input.click(), 'btn');
  input.onchange = () => { const f = [...input.files]; input.value = ''; take(f); };
  const s = part(P.files, el('p', { className: 'part-line', textContent: P.filesLine }), box, el('div', { className: 'get-row' }, add, input), state);
  // A file dropped anywhere on the page counts: the browser would leave the app to open it.
  view.ondragover = (e) => { if ([...(e.dataTransfer?.types ?? [])].includes('Files')) e.preventDefault(); };
  view.ondrop = (e) => { if (!e.dataTransfer?.files.length) return; e.preventDefault(); if (s.isConnected) take([...e.dataTransfer.files]); };
  draw();
  return s;
}
