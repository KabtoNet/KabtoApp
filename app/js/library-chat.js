// library-chat.js: the library in a chat. The chosen collection, the passages for a question, and the numbers in the answer
// that open them. main.js keeps the chat, this file keeps to its own nodes: #open-library and #library-chip.
import { LlmError } from './llm.js';
import { LibraryError, hasLibrary, listLibrary, readPassage, searchLibrary, inWords } from './library.js';
import { cite, find, keyWords, alike, withLibrary } from './passages.js';
import { defuse } from './extensions.js';
import { W } from './words.js';
import { $, app, button, el, openSheet, say, toast } from './ui.js';

const L = W.library;
export const libraryProblem = (e) => { if (!(e instanceof LibraryError)) console.error(e); return L.errors[e?.kind] ?? W.files.errors[e?.kind] ?? L.errors.unknown; };

/* ---------- the collection of the next question ---------- */

let chosen = null; // {id, name}: stays for this chat
export const library = () => (chosen ? { id: chosen.id, name: chosen.name } : null);

/** Chooses a collection, or none. One that is gone is dropped again. */
export async function setLibrary(ref) {
  const mine = chosen = ref?.id ? { id: ref.id, name: ref.name ?? '' } : null;
  drawLibraryChip();
  if (!mine) return;
  const there = await listLibrary().then(({ collections }) => collections.find((c) => c.id === mine.id), () => null);
  if (chosen !== mine) return;
  chosen = there ? { id: there.id, name: there.name } : null;
  drawLibraryChip();
}

export function drawLibraryChip() {
  const open = $('open-library'), chip = $('library-chip');
  open.textContent = L.button;
  open.title = L.buttonHint;
  open.hidden = !!chosen || !hasLibrary(); // without a collection there is nothing to choose
  open.onclick = chooseLibrary;
  chip.hidden = !chosen;
  chip.title = L.chipHint;
  if (!chosen) { chip.replaceChildren(); return; }
  const cross = button('', () => { setLibrary(null); $('input').focus(); }, 'cross');
  cross.setAttribute('aria-label', L.stopUsing(chosen.name));
  chip.replaceChildren(button(L.using(chosen.name), chooseLibrary, 'chip-name'), cross);
}

export async function chooseLibrary() {
  let list;
  try { list = (await listLibrary()).collections; } catch (e) { toast(libraryProblem(e), true); return; }
  if (!list.length) { app.go('library'); return; }
  let answer;
  await openSheet({ title: L.choose, line: `${L.chooseLine} ${L.helped}`, body: (box) => {
    const row = (ref, name, line) => {
      const b = el('button', { type: 'button', className: 'pick', onclick: () => { answer = { ref }; box.close(); } }, el('span', { className: 'row-name', textContent: name }), el('span', { className: 'row-line', textContent: line }));
      if (ref?.id === chosen?.id) b.setAttribute('aria-current', 'true');
      return b;
    };
    const rows = el('div', { className: 'pick-list' }, ...list.map((c) => row(c, c.name, c.docs ? `${L.count(c.docs)}, ${inWords(c.bytes)}` : L.none)), chosen && row(null, L.without, L.withoutLine));
    rows.onkeydown = (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const all = [...rows.children], at = all.indexOf(document.activeElement);
      all[Math.max(0, Math.min(all.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)))].focus();
    };
    setTimeout(() => rows.firstElementChild.focus());
    return el('div', {}, rows, el('div', { className: 'get-row' }, button(L.manage, () => { box.close(); app.go('library'); }, 'btn-text')));
  } });
  if (!answer) return; // closed: the focus is back where it was
  await setLibrary(answer.ref);
  $('input').focus();
}

/* ---------- a question ---------- */

// "Shorter, please" and "translate it" are about the answer before, not about the documents.
const ABOUT_IT = /\b(it|that|this|them|those|these|shorter|longer|simpler|again|translate|summari[sz]e|rewrite|rephrase|bullet|table|ça|cela|celui|celle|traduis|traduire|résume|reformule|plus court|das|kürzer|übersetze|eso|esto|traduce|más corto|questo|quello|traduci|isso|isto|traduza)\b/iu;

/**
 * The passages for the last question of a chat, when it has a collection. null: it has none. Throws an LlmError when nothing
 * fits: then no model is asked. along(question, room, before): the files of the project, when some of them fit. In a chat of a
 * project the collection came with the project, not with the question: nothing found is then no reason to stop, and it gives
 * {without: its name}. suggest(question, langs): search words from the model, asked for only when the search finds little; what it
 * gives is kept with the answer, so that the person sees it. Gives what main.js puts in the message and `put`, which writes the
 * passages into the question.
 */
export async function readLibrary(chat, room, along = () => null, suggest = null) {
  const said = chat.messages.filter((o) => o.role === 'user'), question = said.at(-1), ref = question?.library;
  if (!ref) return null;
  const files = said.flatMap((o) => o.files ?? []), before = said.at(-2)?.library?.id === ref.id ? said.at(-2).content : '', space = Math.min(8000, Math.floor(room * 0.6)); // more would only bring passages that do not fit the question
  // Files attached to the chat are read as well, and share the room.
  const own = files.length ? find(files, question.content, Math.floor(space / 2), before) : null;
  const more = along(question.content, Math.floor(space / 2), before);
  let got, words = [];
  try {
    const look = (text, how = {}) => searchLibrary(ref.id, text, { room: own || more ? Math.floor(space / 2) : space, ...how });
    const short = keyWords(question.content).length < 3, about = before && ABOUT_IT.test(question.content), both = `${before} ${question.content}`;
    got = await look(short && about ? both : question.content, { before });
    if (!got.found && before && (short || about)) got = await look(both);
    if (suggest && got.docs && !ref.anyway && !(short && about)) {
      const { needsWords } = await import('./search-words.js'), why = needsWords(got, question.content);
      // In a project most questions are not about its documents: there only another language is a reason.
      if (why && (why === 'language' || !chat.project) && (words = await suggest(question.content, got.langs)).length) { const more = await look(question.content, { words }); if (more.found) got = more; else if (got.found) words = []; }
    }
  } catch (e) { if (e?.name === 'AbortError') throw e; throw new LlmError('library', e instanceof LibraryError ? e.kind : (console.error(e), 'unknown')); }
  if (!got.found && !own && chat.project && !ref.anyway) return more ? null : { without: ref.name };
  if (!got.docs && !own) throw new LlmError('library', 'empty');
  if (!own && !got.passages.length) throw Object.assign(new LlmError('library', 'none'), { words });
  if (!own && !got.found && !ref.anyway) throw Object.assign(new LlmError('library', 'nothing'), { words });
  const passages = [...(own?.passages ?? []), ...(more?.passages ?? []), ...(got.found || ref.anyway ? got.passages : [])];
  return numbered(question, passages, { n: passages.length, all: got.all + (own?.all ?? 0) + (more?.all ?? 0), found: true }, ref, words);
}

/** For the model: a document cannot write the marks that begin a turn of the user, of the system or a tool call. */
export const harmless = (passages) => passages.map((p) => ({ ...p, file: defuse(p.file), at: defuse(p.at ?? ''), text: defuse(p.text), ...(p.rest === undefined ? {} : { rest: defuse(p.rest) }) }));

function numbered(question, passages, read, ref, words = []) {
  return {
    message: { library: { id: ref.id, name: ref.name }, read, ...(words.length ? { words } : {}), sources: passages.map(({ file, at, text, doc, p }) => ({ file, at, text, ...(doc ? { doc, p } : {}) })) },
    // The numbers in earlier answers belong to other passages.
    put: (history, short = false) => history.map((o) => (o === question ? { ...o, question: o.content, content: withLibrary(o.content, harmless(passages), short) } : o.role === 'assistant' && o.library ? { ...o, content: o.content.replace(/(?<!\s)\s*\[\d{1,2}(?:[,;]\s*\d{1,2})*\]/g, '') } : o)),
  };
}

/** For a check of an answer from the library: the same passages again. null when it did not use one. */
export function sameLibrary(chat, at) {
  const m = chat.messages[at], question = chat.messages.slice(0, at).findLast((o) => o.role === 'user');
  return m.library && m.sources?.length && question ? numbered(question, m.sources, m.read, m.library) : null;
}

/* ---------- the answer ---------- */

const done = new WeakMap(); // message -> {content, text, used}
function cited(m) {
  if (done.get(m)?.content !== m.content) done.set(m, { content: m.content, ...cite(m.content, m.sources ?? []) });
  return done.get(m);
}

/** The words of the answer with its numbers as buttons. draw: Markdown to nodes. */
export function libraryBody(m, draw) {
  const { text, used } = cited(m), out = draw(text);
  if (!used.length) return out;
  const walk = document.createTreeWalker(out, NodeFilter.SHOW_TEXT), nodes = [];
  while (walk.nextNode()) if (/\[\d{1,2}\]/.test(walk.currentNode.data) && !walk.currentNode.parentElement?.closest('code, pre, a')) nodes.push(walk.currentNode);
  for (const node of nodes) node.replaceWith(...node.data.split(/\s?(\[\d{1,2}\])/).filter(Boolean).map((t) => {
    const n = /^\[(\d{1,2})\]$/.exec(t)?.[1], s = n && m.sources[n - 1];
    if (!s) return t;
    const b = button(n, () => openSource(m, n - 1), 'cite');
    b.setAttribute('aria-label', L.mark(n, [s.file, s.at].filter(Boolean).join(', ')));
    b.title = [s.file, s.at].filter(Boolean).join(', ');
    return b;
  }));
  return out;
}

/** Under the answer: the passages it names, how much the model got, and all of it on request. */
export function libraryLine(m) {
  const { used } = cited(m), list = m.sources ?? [];
  const from = (i) => button(L.from(i + 1, list[i].file, list[i].at), () => openSource(m, i), 'btn');
  const rest = el('div', { className: 'msg-sources', hidden: true });
  const more = button(L.showRead, () => { rest.hidden = !rest.hidden; more.setAttribute('aria-expanded', String(!rest.hidden)); }, 'btn-text');
  more.setAttribute('aria-expanded', 'false');
  const others = list.map((_, i) => i).filter((i) => !used.includes(i + 1));
  rest.append(...others.map(from));
  return el('div', {}, el('div', { className: 'msg-sources' }, ...used.map((n) => from(n - 1)),
    m.content && el('p', { className: 'help', textContent: m.web ? (used.length ? W.web.marks : W.web.noMark) : `${L.read(m.read?.n ?? list.length, m.read?.all ?? list.length)} ${used.length ? L.marks : L.noMark}` })), others.length ? more : null, rest);
}

/** The answer as text, with the names of its passages: for Copy and for a saved chat. */
export function withSources(m) {
  if (!(m.library || m.web) || !m.content) return m.content;
  const { text, used } = cited(m);
  return used.length ? `${text}\n\n${used.map((n) => `[${n}] ${[m.sources[n - 1].file, m.sources[n - 1].at, m.sources[n - 1].url].filter(Boolean).join(', ')}`).join('\n')}` : text;
}

/** What can be done when nothing fits. again: asks the same question once more. */
export function libraryWays(m, question, again) {
  if (m.error?.kind !== 'library' || !question?.library) return [];
  const leave = button(L.leave, () => { delete question.library; setLibrary(null); again(); });
  if (m.error.message === 'none') return [leave];
  if (m.error.message !== 'nothing') return [leave, button(L.manage, () => app.go('library'))];
  return [button(L.anyway, () => { question.library = { ...question.library, anyway: true }; again(); }), leave];
}
export const libraryError = (kind) => L.errors[kind] ?? L.errors.unknown;

/* ---------- reading a passage ---------- */

const openSource = (m, i) => (m.sources[i].url ? app.openPage(m, i) : openPassage({ ...m.sources[i], words: keyWords(m.content) }));

/** Opens a passage and lets the reader go on in the document. The text that came with it stands in when the document is gone. */
export function openPassage({ doc, p = 0, file, at = '', text = '', words = [] }) {
  const place = el('p', { className: 'where' }), body = el('p', { className: 'passage', tabIndex: -1 }), note = el('p', { className: 'help', textContent: L.readLine });
  const marked = (t) => { const own = keyWords(t); return own.length && words.some((w) => own.some((o) => alike(w, o) >= 0.9)); };
  const known = new Map(), mark = (t) => { if (!known.has(t)) known.set(t, words.length > 0 && marked(t)); return known.get(t); };
  const write = (t) => body.replaceChildren(...t.replace(/^#{1,6} /gm, '').split(/([\p{L}\p{M}\p{N}]+(?:[.,]\p{N}+)*)/u).filter(Boolean).map((x) => (mark(x) ? el('mark', { textContent: x }) : x)));
  let now = p, turn = 0;
  const move = (by) => async () => {
    const mine = ++turn, got = await readPassage(doc, now + by).catch(() => null);
    if (mine !== turn) return;
    if (!got) { note.textContent = doc ? L.gone : ''; back.disabled = on.disabled = true; return; }
    now = got.p;
    write(got.text);
    place.textContent = L.place(got.at, got.p + 1, got.all);
    const first = got.p === 0, last = got.p >= got.all - 1;
    back.disabled = first; on.disabled = last;
    if (by) { body.closest('.sheet-body').scrollTop = 0; say(place.textContent); if (first || last) (first ? on : back).focus({ preventScroll: true }); }
  };
  const back = button(L.before, move(-1), 'btn'), on = button(L.after, move(1), 'btn');
  back.disabled = on.disabled = true;
  place.textContent = at;
  write(text);
  if (doc) move(0)(); else note.textContent = W.files.sheetLine;
  return openSheet({ title: file, body: () => el('div', {}, place, body, el('div', { className: 'get-row' }, back, on), note) });
}
