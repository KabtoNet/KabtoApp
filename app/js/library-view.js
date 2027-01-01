// library-view.js: the Library: collections of documents, adding, reading, searching without a model, deleting.
import { addTo, createCollection, dropped, forgetJob, inWords, job, listDocs, listLibrary, onJob, picked, removeCollection, removeDoc, renameCollection, searchLibrary, stopJob, withLibraryIn } from './library.js';
import { drawLibraryChip, libraryProblem, openPassage } from './library-chat.js';
import { ACCEPT } from './files.js';
import { keyWords } from './passages.js';
import { DATES, W } from './words.js';
import { $, app, button, confirmIt, download, el, field, openSheet, say, toast } from './ui.js';

const L = W.library;
const view = $('view-library');
const SHOWN = 100; // documents of a collection that are drawn before someone asks for all
const day = (ts) => new Date(ts).toLocaleDateString(DATES, { day: 'numeric', month: 'short', year: 'numeric' });
const allShown = new Set(), asked = new Map(); // collection -> what was searched for in it
let opened = null; // ids of the collections that are open, null before the first drawing
let turn = 0;

/* ---------- the page ---------- */

export async function drawLibrary() {
  const mine = ++turn;
  if (!view.querySelector(':scope > div.page')) view.replaceChildren( // the first time, the line that says it is loading stands there
    el('div', { className: 'page' }, el('h1', { tabIndex: -1, textContent: L.title })));
  let all;
  try { all = await listLibrary(); } catch (e) {
    if (mine === turn) view.firstChild.replaceChildren(heading(), el('p', { className: 'page-line', textContent: libraryProblem(e) }));
    return;
  }
  opened ??= new Set(all.collections.length === 1 ? [all.collections[0].id] : []);
  const lists = new Map();
  for (const c of all.collections) if (opened.has(c.id)) lists.set(c.id, await listDocs(c.id).catch(() => []));
  if (mine !== turn) return;
  const at = view.contains(document.activeElement) ? document.activeElement.dataset.key : '', top = view.scrollTop;
  view.firstChild.replaceChildren(...[heading(), el('p', { className: 'page-line', textContent: `${L.line} ${L.goes} ${L.helped}` }),
    all.collections.length ? el('div', { className: 'get-row' }, key(button(L.create, () => nameIt(), 'btn btn-main'), 'create')) : dropBox(''),
    el('div', { id: 'library-job' }),
    all.collections.length ? el('section', { className: 'part' }, all.docs ? el('p', { className: 'part-line', textContent: L.total(all.docs, inWords(all.bytes)) }) : null, ...all.collections.map((c) => row(c, lists.get(c.id)))) : null].filter(Boolean));
  drawJob();
  view.scrollTop = top;
  if (at) view.querySelector(`[data-key="${CSS.escape(at)}"]`)?.focus({ preventScroll: true });
  drawLibraryChip();
  if (all.collections.length) keepPdfReader();
}

// The PDF reader is loaded with the first PDF. Whoever has a library gets it before, so that adding works offline.
let readerKept = false;
function keepPdfReader() {
  if (readerKept || !navigator.onLine || !navigator.serviceWorker?.controller) return;
  readerKept = true;
  for (const f of ['pdf.min.mjs', 'pdf.worker.min.mjs']) fetch(new URL(`../vendor/pdfjs/${f}`, import.meta.url)).then((r) => r.arrayBuffer()).catch(() => { readerKept = false; });
}
const heading = () => el('h1', { tabIndex: -1, textContent: L.title });
const key = (node, name) => { node.dataset.key = name; return node; }; // finds the focus again after a new drawing

function row(c, docs) {
  const node = el('details', { className: 'row', open: opened.has(c.id) });
  node.dataset.id = c.id;
  const summary = key(el('summary', {}, el('span', { className: 'row-name', textContent: c.name }), el('span', { className: 'row-line', textContent: c.docs ? `${L.count(c.docs)}, ${inWords(c.bytes)}` : L.none })), `open-${c.id}`);
  node.append(summary);
  node.ontoggle = () => { if (node.open === opened.has(c.id)) return; if (node.open) opened.add(c.id); else opened.delete(c.id); drawLibrary(); };
  if (!docs) return node;
  const some = allShown.has(c.id) ? docs : docs.slice(0, SHOWN);
  node.append(el('div', { className: 'row-body' },
    c.docs ? el('div', { className: 'get-row' }, key(button(L.ask, () => app.useLibrary({ id: c.id, name: c.name }), 'btn btn-main'), `ask-${c.id}`)) : null,
    dropBox(c.id),
    c.docs ? finder(c) : null,
    docs.length ? el('ul', { className: 'docs' }, ...some.map((d) => docLine(d))) : null,
    some.length < docs.length ? button(L.all(docs.length), () => { allShown.add(c.id); drawLibrary(); }, 'btn-text') : null,
    el('div', { className: 'get-row' }, key(button(L.rename, () => nameIt(c), 'btn'), `name-${c.id}`), c.docs ? key(button(L.export, () => saveCopy(c), 'btn'), `save-${c.id}`) : null, button(L.remove, () => drop(c), 'btn btn-danger'))));
  return node;
}

function docLine(d) {
  const open = key(button(d.name, () => openPassage({ doc: d.id, p: 0, file: d.name }), 'doc-open'), `doc-${d.id}`);
  open.setAttribute('aria-label', L.openDoc(d.name));
  if (d.path) open.title = d.path;
  const cross = button('', async () => {
    const at = [...view.querySelectorAll('.docs .cross')].indexOf(cross);
    cross.disabled = true;
    try { await removeDoc(d.id); } catch (e) { toast(libraryProblem(e), true); }
    await drawLibrary();
    const left = view.querySelectorAll('.docs .cross');
    (left[Math.min(at, left.length - 1)] ?? view.querySelector('h1')).focus({ preventScroll: true });
  }, 'icon-btn cross');
  cross.setAttribute('aria-label', L.removeDoc(d.name));
  const pages = /\.pdf$/i.test(d.name) ? L.pages(d.parts, 'page') : '';
  return el('li', {}, open, el('span', { className: 'doc-facts', textContent: [pages, d.cut && L.cut, inWords(d.bytes), day(d.added)].filter(Boolean).join(', ') }), cross);
}

/* ---------- adding ---------- */

// coll '' is the first collection, which is made when the first file comes.
async function add(coll, items, name = L.mine) {
  if (items.length === 1 && items[0].file && await app.oldChats(items[0].file)) return;
  if (!items.length) { toast(L.nothingThere, true); return; }
  try {
    const id = coll || (await createCollection(name)).id;
    (opened ??= new Set()).add(id);
    if (job && !job.over) toast(L.wait);
    const going = addTo(id, items);
    await drawLibrary();
    await going;
  } catch (e) { toast(libraryProblem(e), true); }
}
const folderOf = (items) => (items.length && items.every((x) => x.path.includes('/') && x.path.split('/')[0] === items[0].path.split('/')[0]) ? items[0].path.split('/')[0] : undefined);

function dropBox(coll) {
  const file = el('input', { type: 'file', multiple: true, accept: ACCEPT.replace('image/*,', ''), hidden: true });
  const folder = el('input', { type: 'file', multiple: true, hidden: true });
  folder.webkitdirectory = true;
  for (const x of [file, folder]) x.onchange = () => { const items = picked(x.files); x.value = ''; add(coll, items, folderOf(items)); };
  const canFolder = 'webkitdirectory' in HTMLInputElement.prototype && matchMedia('(any-pointer: fine)').matches;
  const box = el('div', { className: 'drop' },
    el('p', { className: 'drop-title', textContent: canFolder ? L.first : L.firstPhone }), el('p', { className: 'help', textContent: L.firstLine }),
    el('div', { className: 'get-row' }, key(button(L.addFiles, () => file.click(), `btn${coll ? '' : ' btn-main'}`), `files-${coll}`), canFolder ? button(L.addFolder, () => folder.click(), 'btn') : null, key(button(L.paste, () => paste(coll), 'btn'), `paste-${coll}`), file, folder));
  box.dataset.coll = coll;
  return box;
}

// A drop anywhere on the page counts: it goes to the collection under it, or to the one that is open.
const isFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
const target = (e) => { const r = e.target.closest?.('.row'); return r ? r.querySelector('.drop') : view.querySelector('.drop'); };
const unmark = () => { for (const b of view.querySelectorAll('.drop[data-over]')) delete b.dataset.over; };
view.addEventListener('dragover', (e) => { if (!isFiles(e)) return; e.preventDefault(); unmark(); const box = target(e); if (box) box.dataset.over = ''; });
view.addEventListener('dragleave', (e) => { if (!view.contains(e.relatedTarget)) unmark(); });
view.addEventListener('drop', async (e) => {
  if (!isFiles(e)) return;
  e.preventDefault();
  unmark();
  const coll = e.target.closest?.('.row')?.dataset.id ?? target(e)?.dataset.coll ?? view.querySelector('.row')?.dataset.id ?? '', items = await dropped(e.dataTransfer);
  if (coll) (opened ??= new Set()).add(coll);
  add(coll, items, folderOf(items));
});

async function paste(coll) {
  const name = el('input', { type: 'text', maxLength: 100, autocomplete: 'off', placeholder: L.pasted(day(Date.now())) }), text = el('textarea', { rows: 10, className: 'tall' });
  const said = await openSheet({ title: L.pasteTitle, focus: () => text, body: (box) => el('div', {}, field(L.pasteText, text), field(L.pasteName, name),
    el('div', { className: 'get-row' }, button(L.save, () => { if (text.value.trim()) box.close('yes'); else text.focus(); }, 'btn btn-main'), button(W.confirm.cancel, () => box.close(), 'btn'))) });
  if (said === 'yes') await add(coll, [{ name: name.value.trim() || name.placeholder, text: text.value, path: '' }]);
}

/* ---------- how far it is ---------- */

let bar = null; // the nodes of the job, kept while it runs
let told = null; // the job whose end was said aloud
function drawJob() {
  const box = $('library-job');
  if (!box) return;
  if (!job) { box.replaceChildren(); bar = null; return; }
  if (job.over) {
    bar = null;
    const { added, same, failed, stopped } = job, line = el('p', { textContent: `${stopped ? `${L.stopped} ` : ''}${L.done({ added, same, failed: failed.length })}` });
    if (told !== job) { told = job; say(line.textContent); }
    box.replaceChildren(el('div', { className: 'job' }, line,
      failed.length ? el('ul', { className: 'job-failed' }, ...failed.slice(0, 200).map((f) => el('li', {}, el('strong', { textContent: f.name }), ` ${reason(f.kind)}`))) : null,
      job.partly.length ? el('ul', { className: 'job-failed' }, ...job.partly.slice(0, 200).map((f) => el('li', {}, el('strong', { textContent: f.name }), ` ${L.partly(f.blank, f.pages)}`))) : null,
      el('div', { className: 'get-row' }, key(button(L.dismiss, () => { forgetJob(); drawJob(); }, 'btn'), 'job-close'))));
    return;
  }
  if (!bar || !box.contains(bar.node)) {
    const line = el('p', {}), left = el('p', { className: 'help' }), progress = el('progress', { max: 1 });
    say(L.reading(job.name)); // the first name and the end, not hundreds of names
    progress.setAttribute('aria-label', L.title);
    bar = { line, left, progress, node: el('div', { className: 'job get' }, line, progress, left, el('div', { className: 'get-row' }, key(button(L.stop, stopJob, 'btn'), 'job-stop'))) };
    box.replaceChildren(bar.node);
  }
  const said = L.reading(job.name);
  if (bar.said !== said) { bar.said = said; bar.line.textContent = said; }
  bar.left.textContent = [job.pages > 1 && `${L.readingPage(job.name, job.page, job.pages).slice(said.length + 2)}.`.replace(/^p/, 'P'), L.left(job.todo)].filter(Boolean).join(' ');
  if (job.pages) bar.progress.value = job.page / job.pages; else bar.progress.removeAttribute('value');
}
const reason = (kind) => L.errors[kind] ?? W.files.errors[kind] ?? L.errors.unknown;
let drawnFor = 0;
onJob(() => {
  drawJob();
  const n = (job?.added ?? 0) + (job?.over ? 1e6 : 0);
  if (n !== drawnFor && (job?.over || performance.now() - drawnAt > 1500)) { drawnFor = n; drawnAt = performance.now(); drawLibrary(); } // the list grows while files come in
});
let drawnAt = 0;

/* ---------- searching without a model ---------- */

function finder(c) {
  const input = key(el('input', { type: 'search', autocomplete: 'off', spellcheck: false, value: asked.get(c.id) ?? '' }), `find-${c.id}`), hits = el('div', { className: 'hits' });
  let mine = 0;
  const find = button(L.findGo, () => go(), 'btn');
  const go = async () => {
    const q = input.value.trim(), now = ++mine;
    asked.set(c.id, q);
    if (!q) { hits.replaceChildren(); return; }
    try {
      const { passages } = await searchLibrary(c.id, q, { room: 12_000, most: 10, ranked: true });
      if (now !== mine) return;
      if (hits.contains(document.activeElement) || document.activeElement === input || document.activeElement === find) say(passages.length ? L.found(passages.length) : L.findNone);
      hits.replaceChildren(...(passages.length ? passages.map((p) => {
        const b = el('button', { type: 'button', className: 'pick', onclick: () => openPassage({ ...p, words: keyWords(q) }) }, el('span', { className: 'row-name', textContent: [p.file, p.at].filter(Boolean).join(', ') }), el('span', { className: 'row-line hit-text', textContent: glimpse(p.text, q) }));
        return b;
      }) : [el('p', { className: 'part-line', textContent: L.findNone })]));
    } catch (e) { if (now === mine) hits.replaceChildren(el('p', { className: 'part-line', textContent: libraryProblem(e) })); }
  };
  input.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go(); } };
  input.oninput = () => { if (!input.value) go(); };
  if (input.value) go();
  const box = field(L.find, input, L.findHint);
  input.after(find);
  box.classList.add('find-box');
  return el('div', {}, box, hits);
}
// The piece of a passage around the first word that was asked for.
function glimpse(text, q) {
  const flat = text.replace(/^#{1,6} /gm, '').replace(/\s+/g, ' '), low = flat.toLowerCase();
  const at = Math.min(...q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2).map((w) => low.indexOf(w)).filter((i) => i >= 0), Infinity);
  const from = Number.isFinite(at) && at > 90 ? flat.indexOf(' ', at - 60) + 1 : 0;
  const to = flat.length > from + 220 ? Math.max(flat.lastIndexOf(' ', from + 220), from + 160) : flat.length;
  return `${from ? '… ' : ''}${flat.slice(from, to)}${to < flat.length ? ' …' : ''}`;
}

/* ---------- a collection ---------- */

async function nameIt(c = null) {
  const name = el('input', { type: 'text', maxLength: 80, autocomplete: 'off', value: c?.name ?? '' });
  const said = await openSheet({ title: c ? L.rename : L.create, focus: () => name, body: (box) => {
    const go = () => { if (name.value.trim()) box.close('yes'); else name.focus(); };
    name.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go(); } };
    return el('div', {}, field(L.name, name, L.nameHint), el('div', { className: 'get-row' }, button(L.save, go, 'btn btn-main'), button(W.confirm.cancel, () => box.close(), 'btn')));
  } });
  if (said !== 'yes') return;
  try {
    if (c) await renameCollection(c.id, name.value);
    else opened = new Set([(await createCollection(name.value)).id]);
  } catch (e) { toast(libraryProblem(e), true); }
  await drawLibrary();
}

async function drop(c) {
  if (!await confirmIt(W.confirm.removeCollection)) return;
  try { if (job && !job.over && job.coll === c.id) stopJob(); await removeCollection(c.id); opened.delete(c.id); asked.delete(c.id); } catch (e) { toast(libraryProblem(e), true); }
  await drawLibrary();
  view.querySelector('h1').focus({ preventScroll: true });
}

async function saveCopy(c) {
  try {
    const name = c.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 60) || 'library';
    download(`${name}.kabto.json`, await withLibraryIn(JSON.stringify({ app: 'kabto', version: 1, exportedAt: new Date().toISOString() }), c.id), 'application/json');
  } catch (e) { toast(libraryProblem(e), true); }
}
