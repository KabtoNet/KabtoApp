// Exports of ChatGPT and Claude with pictures and files, made here in the shape that import-chats.js describes: node tests/import_test.mjs
// They are not real exports. The drawing of a picture needs a browser: t_import in app_test.py.
import { deflateRawSync } from 'node:zlib';
import { aboutOf, bring, isExport, nothingYet, openExport, readChats } from '../app/js/import-chats.js';
import { pixelsOf, readFile } from '../app/js/files.js';

let bad = 0;
const check = (ok, what, more = '') => { if (!ok) bad++; console.log(ok ? 'ok   ' : 'FAIL ', what, ok ? '' : more); };
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; }, u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; }, u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };

/** files: [name, content, {stored, full, flag, method}]. big: written the way of very large files. */
function zip(files, { big = false } = {}) {
  const body = [], lines = [];
  let at = 0;
  for (const [name, content, { stored = false, full, flag = 0, method } = {}] of files) {
    const raw = Buffer.from(content), data = stored ? raw : deflateRawSync(raw), n = Buffer.from(name), how = method ?? (stored ? 0 : 8), size = full ?? raw.length;
    const local = Buffer.concat([u32(0x04034b50), u16(20), u16(flag), u16(how), u32(0), u32(0), u32(data.length), u32(size), u16(n.length), u16(0), n, data]);
    const extra = big ? Buffer.concat([u16(1), u16(24), u64(size), u64(data.length), u64(at)]) : Buffer.alloc(0), out = (v) => u32(big ? 0xffffffff : v);
    lines.push(Buffer.concat([u32(0x02014b50), u16(20), u16(20), u16(flag), u16(how), u32(0), u32(0), out(data.length), out(size), u16(n.length), u16(extra.length), u16(0), u16(0), u16(0), u32(0), out(at), n, extra]));
    body.push(local); at += local.length;
  }
  const list = Buffer.concat(lines), end = big
    ? Buffer.concat([u32(0x06064b50), u64(44), u16(45), u16(45), u32(0), u32(0), u64(lines.length), u64(lines.length), u64(list.length), u64(at), u32(0x07064b50), u32(0), u64(at + list.length), u32(1), u32(0x06054b50), u32(0), u16(0xffff), u16(0xffff), u32(0xffffffff), u32(0xffffffff), u16(0)])
    : Buffer.concat([u32(0x06054b50), u32(0), u16(lines.length), u16(lines.length), u32(list.length), u32(at), u16(0)]);
  return new File([...body, list, end], 'export.zip');
}

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13]), Buffer.from('IHDR'), Buffer.from([0, 0, 0, 8, 0, 0, 0, 9]), Buffer.alloc(20)]);
const node = (id, parent, role, content, more = {}) => [id, { id, parent, children: [], message: { id, author: { role }, create_time: 1.7e9, content, recipient: 'all', metadata: {}, ...more } }];
const words = (...parts) => ({ content_type: 'text', parts }), pic = (asset_pointer) => ({ content_type: 'image_asset_pointer', asset_pointer, width: 8, height: 9 });
const A = 'file-AbCdEfGh12345678IjKlMnOp', B = 'file_00000000aaaa61f7bbbbccccdddd0001', C = 'file_00000000aaaa61f7bbbbccccdddd0002', D = 'file-Doc4567890123456789abcde', LOST = 'file_00000000aaaa61f7bbbbccccdddd0009', WAV = 'file_00000000aaaa61f7bbbbccccdddd0008';
const gpt = [{ id: 'g1', title: 'Trip', create_time: 1.7e9, update_time: 1.7e9, current_node: 'f', mapping: Object.fromEntries([
  node('a', null, 'user', { content_type: 'multimodal_text', parts: [pic(`file-service://${A}`), pic(`sediment://${LOST}`), pic(`sediment://0123abcd#${D}#p_0.jpg`), 'What is this?'] }, { metadata: { attachments: [{ id: A, name: '../../door\u202e.png', mime_type: 'image/png' }, { id: D, name: 'plan.md', mime_type: 'text/markdown' }, { id: LOST, name: 'gone.jpg', mime_type: 'image/jpeg' }] } }),
  node('b', 'a', 'assistant', words('A red door【4:0†plan.md】.')),
  node('c', 'b', 'user', { content_type: 'multimodal_text', parts: [{ content_type: 'audio_transcription', text: 'Draw it for me.', direction: 'in' }, { content_type: 'audio_asset_pointer', asset_pointer: `sediment://${WAV}` }] }),
  node('d', 'c', 'tool', { content_type: 'multimodal_text', parts: [pic(`sediment://${B}`), 'words for the model'] }),
  node('e', 'd', 'user', { content_type: 'multimodal_text', parts: [pic(`sediment://${C}`), pic(`sediment://${WAV}`)] }),
  node('f', 'e', 'assistant', words('Thanks.')),
]) }];
const files = [['conversations-000.json', JSON.stringify(gpt)], [`${A}-door.png`, PNG, { stored: true }], [`dalle/${B}.dat`, PNG], [`0123-uuid/image/${C}-0f0f.png`, PNG], [`${D}-plan.md`, 'Leave at nine.'], [`${WAV}.dat`, 'RIFF0000WAVEfmt ']];

const readPicture = async (f) => ({ name: f.name, url: `data:image/jpeg;base64,${'A'.repeat(1000)}`, w: 8, h: 9, type: f.type });
const take = async (file, { left = 1e6, picture = readPicture } = {}) => {
  const { data, media } = await openExport(file), chats = data.flatMap(readChats), told = nothingYet();
  for (const c of chats) await bring(c, media, { readPicture: picture, readFile, told, room: { left } });
  return { chats, told };
};

for (const big of [false, true]) {
  const { chats: [c], told } = await take(zip(files, { big })), [q, a, spoken, made, only] = c.messages;
  check(c.messages.length === 6 && q.images?.length === 1 && q.images[0].type === 'image/png' && q.content === 'What is this?', `${big ? 'a very large kind of .zip' : 'ChatGPT'}: the picture of a question`, JSON.stringify(c.messages));
  check(q.images?.[0].name === 'door.png', 'a name with a path and a sign that turns text around becomes a plain name', q.images?.[0].name);
  check(q.files?.[0].name === 'plan.md' && q.files[0].parts[0].text === 'Leave at nine.', 'the text of an attached file');
  check(JSON.stringify(q.lost) === '[{"name":"gone.jpg","picture":true}]', 'what is not in the .zip stays as a name', JSON.stringify(q.lost));
  check(a.content === 'A red door.' && spoken.content === 'Draw it for me.', 'no marks of sources, and the words of a spoken message', `${a.content} ${spoken.content}`);
  check(made.role === 'assistant' && made.images?.length === 1 && !made.content, 'a picture that ChatGPT made is in its answer, without the words for the model', JSON.stringify(made));
  check(only.role === 'user' && only.images?.length === 1 && only.lost?.length === 1, 'a message that is only a picture is there; sound in the place of a picture is not one', JSON.stringify(only));
  check(told.pictures === 3 && told.files === 1 && told.absent === 1 && told.unread === 1 && told.noRoom === 0, 'counted', JSON.stringify(told));
  check(c.messages.every((m) => !('media' in m)), 'nothing of the search is left on the messages');
}

const claude = [{ uuid: 'c1', name: '', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-02T00:00:00Z', chat_messages: [
  { uuid: 'm1', sender: 'human', text: '', created_at: '2026-01-01T00:00:00Z', attachments: [{ file_name: 'lease.pdf', file_type: 'pdf', file_size: 9, extracted_content: 'The deposit is 900.' }], files: [{ file_name: 'photo.jpg' }, { file_name: 'lease.pdf' }, { file_name: 'data.bin' }, null, 5] },
  { uuid: 'm2', sender: 'assistant', content: [{ type: 'text', text: 'Yes.' }], attachments: 'no', files: {} }] }];
{
  const { chats: [c], told } = await take(zip([['conversations.json', JSON.stringify(claude)]])), [q] = c.messages;
  check(q.files?.length === 1 && q.files[0].parts[0].text === 'The deposit is 900.' && c.title === 'lease.pdf', 'Claude: the text of an attachment, also when nothing was written', JSON.stringify(c));
  check(JSON.stringify(q.lost) === '[{"name":"photo.jpg","picture":true},{"name":"data.bin","picture":false}]' && told.absent === 2, 'Claude: pictures are named as missing, each once', JSON.stringify(q.lost));
}

/* ---------- hostile and broken ---------- */

const odd = async (swap, how) => (await take(zip(files.map((f) => (f[0].includes(A) ? [f[0], ...swap] : f))), how));
for (const [what, swap] of [['a picture that opens into more than it says', [Buffer.alloc(9_000_000), { full: 100 }]], ['one that says it holds 3 GB', [PNG, { full: 3e9 }]], ['a web page called .png', ['<svg onload=alert(1)>']], ['one with a password', [PNG, { flag: 1 }]], ['one packed in an unknown way', [PNG, { method: 99, stored: true }]], ['an empty one', ['']]]) {
  const { chats: [c], told } = await odd(swap);
  check(told.unread === 2 && !c.messages[0].images && c.messages[0].lost.some((l) => l.name === 'door.png') && c.messages[0].files?.length === 1 && told.pictures === 2, `${what} is left out, and the rest comes`, JSON.stringify(told));
}
{
  const { told } = await take(zip(files), { left: 1500 });
  check(told.pictures === 1 && told.noRoom >= 2, 'when the room is full the rest is named and not kept', JSON.stringify(told));
  const many = structuredClone(gpt); many[0].mapping.a.message.content.parts = Array.from({ length: 400 }, () => pic(`file-service://${A}`));
  const { chats: [c], told: t } = await take(zip([['conversations.json', JSON.stringify(many)], files[1], files[4]]));
  check(c.messages[0].images.length === 10 && c.messages[0].lost.length === 20 && t.noRoom === 390, 'one message with 400 pictures', JSON.stringify(t));
  const loop = structuredClone(gpt); loop[0].mapping.a.parent = 'f'; loop[0].mapping.b.message.metadata = null; loop[0].mapping.c.message.content.parts = [null, 4, [], { content_type: 'image_asset_pointer', asset_pointer: {} }];
  check((await take(zip([['conversations.json', JSON.stringify(loop)]]))).chats[0].messages.length === 6, 'a chat that goes round in a circle, with odd things in it');
}
for (const [what, file] of [['no .zip', new File(['PK and then nothing'], 'a.zip')], ['no chats', zip([['user.json', '{}']])], ['a list that points outside', new File([Buffer.concat([Buffer.from('PK'), Buffer.alloc(100), u32(0x06054b50), u32(0), u16(1), u16(1), u32(500), u32(4_000_000_000), u16(0)])], 'a.zip')]]) check(await openExport(file).then(() => false, (e) => e instanceof Error), `${what}: refused`);

/* ---------- an export in a chat, and what ChatGPT knew about the person ---------- */

for (const [name, file, want] of [['an export', zip([['conversations.json', '[]']]), true], ['another .zip', zip([['holiday.jpg', 'x']]), false], ['conversations (1).json', new File(['[]'], 'conversations (1).json'), true], ['notes.json', new File(['[]'], 'notes.json'), false], ['a damaged .zip', new File(['PK and then nothing'], 'a.zip'), false]]) check(await isExport(file) === want, `is it an export? ${name}`);
const told = (id, at, content, metadata = {}) => ({ id, update_time: at, mapping: Object.fromEntries([node('p', null, 'user', { content_type: 'user_editable_context', ...content }, { metadata })]) });
const older = told('o', 1, { user_profile: 'I was a pupil', user_instructions: '' }), newer = told('n', 2, { user_profile: 'The user said this about themselves:\n```I am a nurse in Lyon```', user_instructions: 'Answer briefly' });
check(aboutOf([[older], [newer]]) === 'I am a nurse in Lyon\n\nAnswer briefly', 'what the person told ChatGPT, from the newest chat, without the sentences around it', aboutOf([[older], [newer]]));
check(aboutOf([[told('m', 3, { user_profile: 'x' }, { user_context_message_data: { about_user_message: 'I bake', about_model_message: null } })]]) === 'I bake', 'the plain words, where the export has them');
check(aboutOf([gpt, [{ chat_messages: [] }, null]]) === '', 'nobody told anything');

/* ---------- how large a picture says it is ---------- */

const head = (...b) => { const x = new Uint8Array(64); x.set(b.flatMap((v) => (typeof v === 'string' ? [...v].map((c) => c.charCodeAt(0)) : [v]))); return x; };
check(pixelsOf(new Uint8Array(PNG)) === 72 && pixelsOf(head('GIF89a', 2, 1, 3, 0)) === 258 * 3, 'the size of a PNG and a GIF');
check(pixelsOf(head(0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xc0, 0, 17, 8, 0x10, 0, 0x20, 0)) === 0x1000 * 0x2000, 'of a JPEG', pixelsOf(head(0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xc0, 0, 17, 8, 0x10, 0, 0x20, 0)));
check(pixelsOf(head('RIFF', 0, 0, 0, 0, 'WEBPVP8X', 10, 0, 0, 0, 0, 0, 0, 0, 0xff, 0x0f, 0, 0xff, 0x07, 0)) === 4096 * 2048, 'of a WebP');
check(pixelsOf(new Uint8Array(3)) === 0 && pixelsOf(head(0xff, 0xd8, 0xff, 0xff, 0xff, 0xff)) === 0, 'of nothing');

console.log(bad ? `FAILED ${bad}` : 'all passed');
process.exit(bad ? 1 : 0);
