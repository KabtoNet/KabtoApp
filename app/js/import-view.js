// import-view.js: puts the chats of a ChatGPT or Claude export into the store, one after another with their pictures and files,
// and says what came and what is missing. import-chats.js reads the .zip and has no page.
import { bring, nothingYet } from './import-chats.js';
import { readFile, readPicture } from './files.js';
import { MAX_ABOUT, getAbout, importChats, saveAbout } from './store.js';
import { W } from './words.js';
import { $, button, el, openSheet, toast } from './ui.js';

const I = W.imported;
// Characters of pictures and text that one export may add. "Export everything" writes piece by piece and has no such limit.
const MOST = 1_000_000_000;

/** An export that was put into a chat or the library, where it is no document. True when the person wants its chats here. */
export const wanted = async () => await openSheet({ title: I.found, line: I.foundLine, body: (box) => el('div', { className: 'get-row' }, button(I.bring, () => box.close('yes'), 'btn btn-main'), button(I.notNow, () => box.close(), 'btn')) }) === 'yes';

/** From the empty list of chats: how to get the file, and the button that takes it. */
export function askForFile(take) {
  const file = el('input', { type: 'file', accept: '.zip,.json,application/zip,application/json', hidden: true });
  return openSheet({ title: I.bringTitle, line: I.bringLine, body: (box) => {
    file.onchange = () => { const f = file.files[0]; if (f) { box.close(); take(f); } };
    return el('div', { className: 'import-report' }, el('ol', {}, ...I.steps.map((t) => el('li', { textContent: t }))), el('p', { className: 'help', textContent: I.comes }), el('div', { className: 'get-row' }, button(I.choose, () => file.click(), 'btn btn-main'), file));
  } });
}

// What the person had told ChatGPT about themselves. It would go with every question, so it needs a yes.
function aboutPart(text) {
  const now = getAbout().text;
  if (!text || now === text) return null;
  if (now) return el('p', { className: 'help', textContent: I.aboutNot });
  const box = el('div', {}, el('h3', { textContent: I.about }), el('p', { className: 'import-about', textContent: text }), el('p', { className: 'help', textContent: I.aboutLine }),
    el('div', { className: 'get-row' }, button(I.aboutUse, () => {
      const ok = saveAbout({ text });
      if ($('set-about')) { $('set-about').value = text; $('set-about-on').checked = true; } // Settings is open behind
      const said = el('p', { className: 'help', tabIndex: -1, textContent: ok ? I.aboutKept : W.settings.about.notSaved });
      box.lastChild.replaceWith(said); said.focus();
    }, 'btn')));
  return box;
}

/** chats: from readChats(). media: from openExport(). about: from aboutOf(). True when a chat that was here already got its pictures. */
export async function bringIn(chats, media, redraw = () => {}, about = '') {
  const told = nothingYet(), kept = { memory: 0 };
  const { quota = Infinity, usage = 0 } = await navigator.storage?.estimate?.().catch(() => ({})) ?? {};
  const room = { left: Math.min(MOST, Math.max(0, quota - usage) / 2) };
  Promise.resolve(navigator.storage?.persist?.()).catch(() => {});
  // The newest first: when the room is full, it is the old ones that go without their pictures.
  const order = [...chats].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  let n = 0, said = performance.now();
  for (const [i, chat] of order.entries()) {
    const step = () => { if (performance.now() - said > 2500) { said = performance.now(); toast(I.going(i + 1, order.length)); } };
    const was = { ...told }, text = chat.messages.some((m) => m.media) ? { ...chat, messages: chat.messages.map(({ media, ...m }) => ({ ...m, ...(media ? { lost: [...media.pictures.map((x) => ({ name: x.name, picture: true })), ...media.files.map((x) => ({ name: x.name, picture: false }))] } : {}) })) } : null;
    await bring(chat, media, { readPicture, readFile, told, room, step });
    const before = kept.memory;
    n += await importChats([chat], kept);
    // The disk is full. The words matter more than the pictures.
    if (text && kept.memory > before) {
      Object.assign(told, { pictures: was.pictures, files: was.files, noRoom: told.noRoom + told.pictures + told.files - was.pictures - was.files });
      room.left = 0; kept.memory = before;
      await importChats([text], kept);
    }
    if (i % 50 === 49) { step(); await new Promise((go) => { setTimeout(go); }); } // the page draws and hears a click
  }
  await redraw();
  const { absent, unread, noRoom } = told, came = n || kept.filled, { pictures, files } = came ? told : nothingYet(); // the same file again brings nothing
  const missing = [absent && I.absent(absent), unread && I.unread(unread), noRoom && I.noRoom(noRoom), kept.memory && I.memory(kept.memory)].filter(Boolean), own = aboutPart(about.slice(0, MAX_ABOUT).trim());
  if (!pictures && !files && !missing.length && !own) { toast(n ? W.settings.everything.imported(n, 0) : I.here); return !!kept.filled; }
  toast('');
  const newest = n && order[0]?.id;
  openSheet({ title: I.title, line: I.line, body: (box) => el('div', { className: 'import-report' },
    el('p', { textContent: n ? I.chats(n) : I.here }), pictures || files ? el('p', { textContent: I.media(pictures, files) }) : null,
    ...(missing.length ? [el('h3', { textContent: I.missing }), el('ul', {}, ...missing.map((t) => el('li', { textContent: t }))), el('p', { className: 'help', textContent: I.names })] : []),
    el('p', { className: 'help', textContent: I.never }), own,
    el('div', { className: 'get-row' }, button(I.ok, () => box.close(), 'btn btn-main'), newest ? button(I.open, () => { box.close(); location.hash = `#c=${newest}`; }, 'btn') : null)) });
  return !!kept.filled;
}
