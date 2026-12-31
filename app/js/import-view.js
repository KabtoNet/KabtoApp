// import-view.js: puts the chats of a ChatGPT or Claude export into the store, one after another with their pictures and files,
// and says what came and what is missing. import-chats.js reads the .zip and has no page.
import { bring, nothingYet } from './import-chats.js';
import { readFile, readPicture } from './files.js';
import { importChats } from './store.js';
import { W } from './words.js';
import { button, el, openSheet, toast } from './ui.js';

const I = W.imported;
// Characters of pictures and text that one export may add. "Export everything" writes one text, and a browser has a limit for that.
const MOST = 200_000_000;

/** chats: from readChats(). media: from openExport(). True when a chat that was here already got its pictures. */
export async function bringIn(chats, media, redraw = () => {}) {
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
  const { pictures, files, absent, unread, noRoom } = told, missing = [absent && I.absent(absent), unread && I.unread(unread), noRoom && I.noRoom(noRoom), kept.memory && I.memory(kept.memory)].filter(Boolean);
  if (!pictures && !files && !missing.length) { toast(W.settings.everything.imported(n, 0)); return !!kept.filled; }
  openSheet({ title: I.title, line: I.line, body: (box) => el('div', { className: 'import-report' },
    el('p', { textContent: I.chats(n) }), pictures || files ? el('p', { textContent: I.media(pictures, files) }) : null,
    ...(missing.length ? [el('h3', { textContent: I.missing }), el('ul', {}, ...missing.map((t) => el('li', { textContent: t }))), el('p', { className: 'help', textContent: I.names })] : []),
    el('p', { className: 'help', textContent: I.never }),
    el('div', { className: 'get-row' }, button(I.ok, () => box.close(), 'btn btn-main'))) });
  return !!kept.filled;
}
