// import-chats.js: reads the chat export of ChatGPT and of Claude, here on the device, and gives chats for store.importChats().
//
// Both give a .zip with conversations.json in it, or with conversations-0.json, conversations-1.json and so on.
// The formats have no official description. This follows what these pages agree on, read on 30 December 2026:
//   https://tomzxcode.github.io/llm-conversations-viewer/docs/formats
//   https://difegam.github.io/chatgpt-to-markdown/explanation/export-format
//   https://docs.rs/pond-db/0.3.2/src/pond/adapter/claude_ai_export.rs.html
//   https://community.openai.com/t/chatgpt-export-data-organization-has-changed-again-with-no-documentation/1161967
//   https://privacy.claude.com/en/articles/9450526-how-do-i-export-my-claude-data
// What they say about pictures and files:
//   ChatGPT  the .zip holds them as file-<id>-<name>, file_<id>-<more>.png or file_<id>.dat, in any folder. A message names
//            only the id: "file-service://file-<id>" or "sediment://file_<id>". What was attached is in metadata.attachments.
//   Claude   the .zip holds no files and no pictures. A message has their names, and the text of some documents.
// Of a ChatGPT chat only the versions that were shown last come over. Anything unknown is skipped.

const NAME = /(^|\/)conversations(-\d+)?\.json$/;
const MAX_JSON = 1_000_000_000, MAX_LIST = 200_000_000;
const MAX_MEDIA = 40 * 1024 * 1024; // one picture or file, unpacked
const MOST = 10;                    // of each kind in one message, as in store.js
const FILE_TEXT = { pages: 500, text: 500_000 };
const idOf = (kind, id) => (/^[\w-]{1,100}$/.test(id ?? '') ? `${kind}-${id}` : undefined);
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const list = (v) => (Array.isArray(v) ? v : []).filter(isObject);
const fileId = (text) => /(?:^|[/#])(file[-_][A-Za-z0-9]{6,80})(?![A-Za-z0-9])/.exec(typeof text === 'string' ? text.replace(/^[a-z-]+:\/\//, '') : '')?.[1];
const nameOf = (v) => (typeof v === 'string' ? v : '').split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, 120);

/** File -> list of parsed JSON files. Not a .zip: the file itself is JSON. */
export const readExport = async (file) => (await openExport(file)).data;

/** File -> {data: the parsed JSON files, media: Map(id of a file -> () => its Blob)}. Nothing of the media is read yet. */
export async function openExport(file) {
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (!(head[0] === 0x50 && head[1] === 0x4B)) {
    if (file.size > 700_000_000) throw new Error('size');
    return { data: [JSON.parse(await file.text())], media: new Map() };
  }
  const data = [], media = new Map();
  let total = 0; // of all files together: a list can name the same one a thousand times
  for (const e of await entries(file)) {
    if (NAME.test(e.name)) {
      total += e.full;
      if (total > MAX_JSON) throw new Error('zip');
      data.push(e);
    } else {
      const id = fileId(e.name);
      if (id && !media.has(id)) media.set(id, async () => { if (e.full > MAX_MEDIA) throw new Error('large'); return open(file, e); });
    }
  }
  if (!data.length) throw new Error('no conversations.json');
  for (const [i, e] of data.entries()) data[i] = JSON.parse(await (await open(file, e)).text());
  return { data, media };
}

const viewOf = async (file, from, to) => new DataView(await file.slice(from, to).arrayBuffer());
const big = (view, at) => Number(view.getBigUint64(at, true));

// The list of a .zip: [{name, method, packed, full, local}]. An export with years of pictures can be larger than the first
// kind of .zip allows: then the true numbers stand beside the old places (zip64).
async function entries(file) {
  const start = Math.max(0, file.size - 66_000), tail = await viewOf(file, start, file.size);
  let at = tail.byteLength - 22;
  while (at >= 0 && tail.getUint32(at, true) !== 0x06054b50) at--;
  if (at < 0) throw new Error('zip');
  let from = tail.getUint32(at + 16, true), size = tail.getUint32(at + 12, true);
  if ((from === 0xffffffff || size === 0xffffffff || tail.getUint16(at + 10, true) === 0xffff) && at >= 20 && tail.getUint32(at - 20, true) === 0x07064b50) {
    const where = big(tail, at - 12), end = await viewOf(file, where, where + 56);
    if (end.byteLength < 56 || end.getUint32(0, true) !== 0x06064b50) throw new Error('zip');
    size = big(end, 40); from = big(end, 48);
  }
  if (size > MAX_LIST) throw new Error('zip');
  const all = await viewOf(file, from, from + size), out = [], coder = new TextDecoder();
  for (let p = 0; p + 46 <= all.byteLength && all.getUint32(p, true) === 0x02014b50;) {
    const e = { method: all.getUint16(p + 10, true), locked: !!(all.getUint16(p + 8, true) & 1), packed: all.getUint32(p + 20, true), full: all.getUint32(p + 24, true), local: all.getUint32(p + 42, true) };
    const nameSize = all.getUint16(p + 28, true), more = p + 46 + nameSize, stop = more + all.getUint16(p + 30, true);
    if (stop > all.byteLength) break;
    e.name = coder.decode(new Uint8Array(all.buffer, p + 46, nameSize));
    for (let x = more; x + 4 <= stop; x += 4 + all.getUint16(x + 2, true)) if (all.getUint16(x, true) === 1) {
      let k = x + 4;
      for (const f of ['full', 'packed', 'local']) if (e[f] === 0xffffffff && k + 8 <= stop) { e[f] = big(all, k); k += 8; }
    }
    p = stop + all.getUint16(p + 32, true);
    if (!e.name.endsWith('/')) out.push(e);
  }
  return out;
}

async function open(file, { method, locked, packed, full, local }) {
  if (locked || (method !== 0 && method !== 8)) throw new Error('zip');
  const h = await viewOf(file, local, local + 30);
  if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) throw new Error('zip');
  const data = local + 30 + h.getUint16(26, true) + h.getUint16(28, true), body = file.slice(data, data + packed);
  return method ? inflate(body, full) : body;
}

async function inflate(body, full) {
  const reader = body.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = [];
  let size = 0;
  for (let step = await reader.read(); !step.done; step = await reader.read()) {
    size += step.value.length;
    if (size > full) { reader.cancel().catch(() => {}); throw new Error('zip'); } // it says it is smaller than it is
    parts.push(step.value);
  }
  return new Blob(parts);
}

/** Are these the chats of ChatGPT or Claude? Looks at the name, and in a .zip at its list: nothing is unpacked. */
export async function isExport(file) {
  if (/^conversations[-\d() ]*\.json$/i.test(file.name)) return true;
  try { return (await entries(file)).some((e) => NAME.test(e.name)); } catch { return false; } // no .zip, or a damaged one
}

/** What the person had told ChatGPT about themselves and about how to answer: from the newest chat that has it, '' when none has. */
export function aboutOf(data) {
  const chats = data.flatMap((d) => (Array.isArray(d) ? d : [d])).filter((c) => isObject(c) && isObject(c.mapping)).sort((a, b) => (b.update_time || 0) - (a.update_time || 0));
  const plain = (t) => (typeof t === 'string' ? (/```\n?([\s\S]*?)\n?```/.exec(t)?.[1] ?? t).trim() : ''); // ChatGPT puts its own sentences around the words of the person
  for (const c of chats) for (const n of Object.values(c.mapping)) {
    const m = n?.message, own = m?.metadata?.user_context_message_data;
    if (m?.content?.content_type !== 'user_editable_context') continue;
    const said = [plain(own?.about_user_message ?? m.content.user_profile), plain(own?.about_model_message ?? m.content.user_instructions)].filter(Boolean).join('\n\n');
    if (said) return said;
  }
  return '';
}

/** Parsed JSON -> chats, or null when it is no export we know. */
export function readChats(data) {
  const list = Array.isArray(data) ? data : [data];
  const known = list.filter((c) => isObject(c) && (isObject(c.mapping) || Array.isArray(c.chat_messages)));
  if (!known.length) return null;
  return known.map((c) => (c.mapping ? fromChatGpt(c) : fromClaude(c))).filter((c) => c.messages.length);
}

// media on a message: {pictures: [{id, name}], files: [{id, name, text}]}: what bring() looks for in the .zip.
const some = (pictures, files) => (pictures.length || files.length ? { media: { pictures, files } } : {});

function fromChatGpt(c) {
  const messages = [], met = new Set();
  let at = c.current_node;
  if (!isObject(c.mapping[at])) at = Object.keys(c.mapping).findLast((k) => !c.mapping[k]?.children?.length);
  for (; isObject(c.mapping[at]) && !met.has(at); at = c.mapping[at].parent) { // from the last message back to the first
    met.add(at);
    const m = c.mapping[at].message, role = m?.author?.role, content = m?.content;
    if (!['user', 'assistant', 'tool'].includes(role) || !['text', 'multimodal_text'].includes(content?.content_type) || !Array.isArray(content.parts)) continue;
    if (m.metadata?.is_visually_hidden_from_conversation || (m.recipient && m.recipient !== 'all')) continue;
    // A picture that ChatGPT made is the result of a tool. The words of a tool are for the model, not for the person.
    // "#file_...#p_2" is a page of an attached PDF: the PDF itself is among the attachments.
    const names = new Map(list(m.metadata?.attachments).map((a) => [fileId(a.id), a])), seen = new Set();
    const pictures = list(content.parts).filter((p) => p.content_type === 'image_asset_pointer' && !/#p_\d/.test(p.asset_pointer)).map((p) => { const id = fileId(p.asset_pointer); seen.add(id); return { id, name: nameOf(names.get(id)?.name) }; });
    if (role === 'tool' && !pictures.length) continue;
    const files = [];
    for (const a of role === 'user' ? list(m.metadata?.attachments) : []) {
      const id = fileId(a.id), name = nameOf(a.name);
      if (id && seen.has(id)) continue;
      seen.add(id);
      (/^image\//.test(a.mime_type ?? a.mimeType) ? pictures : files).push({ id, name });
    }
    // A spoken message has its words in a part of its own.
    const said = role === 'tool' ? [] : content.parts.map((p) => (typeof p === 'string' ? p : p?.content_type === 'audio_transcription' && typeof p.text === 'string' ? p.text : ''));
    const text = said.filter(Boolean).join('\n').replace(/\ue200[^\ue200\ue201]*\ue201/g, '').replace(/【\d{1,4}(?::\d{1,4})?†[^】\n]{0,100}】/g, '').trim();
    if (text || pictures.length || files.length) messages.unshift({ id: idOf('gpt', m.id), role: role === 'user' ? role : 'assistant', content: text, ts: m.create_time * 1000, ...(role === 'user' ? {} : { model: String(m.metadata?.model_slug || 'ChatGPT') }), ...some(pictures, files) });
  }
  return { id: idOf('gpt', c.id ?? c.conversation_id), title: titleOf(c.title, messages), createdAt: c.create_time * 1000, updatedAt: (c.update_time || c.create_time) * 1000, messages };
}

const PICTURE = /\.(png|jpe?g|webp|gif|avif|bmp|heic)$/i;
function fromClaude(c) {
  const messages = [];
  for (const m of c.chat_messages) {
    if (m?.sender !== 'human' && m?.sender !== 'assistant') continue;
    const blocks = Array.isArray(m.content) ? m.content.filter((b) => b?.type === 'text' && typeof b.text === 'string').map((b) => b.text) : [];
    const text = (blocks.join('\n\n') || (typeof m.text === 'string' ? m.text : '')).trim();
    // attachments come with their text. files are only names: the .zip does not hold them.
    const files = list(m.attachments).map((a) => ({ name: nameOf(a.file_name) || 'Pasted text', text: typeof a.extracted_content === 'string' ? a.extracted_content : '' }));
    const pictures = [], known = new Set(files.map((f) => f.name));
    for (const f of list(m.files)) {
      const name = nameOf(f.file_name);
      if (known.has(name)) continue;
      known.add(name);
      (f.file_kind === 'image' || PICTURE.test(name) ? pictures : files).push({ name });
    }
    if (text || pictures.length || files.length) messages.push({ id: idOf('claude', m.uuid), role: m.sender === 'human' ? 'user' : 'assistant', content: text, ts: Date.parse(m.created_at), ...(m.sender === 'assistant' ? { model: 'Claude' } : {}), ...some(pictures, files) });
  }
  return { id: idOf('claude', c.uuid), title: titleOf(c.name, messages), createdAt: Date.parse(c.created_at), updatedAt: Date.parse(c.updated_at ?? c.created_at), messages };
}

const titleOf = (title, messages) => (typeof title === 'string' && title.trim() ? title.trim() : messages.map((m) => m.content.replace(/\s+/g, ' ').slice(0, 60) || [...(m.media?.files ?? []), ...(m.media?.pictures ?? [])][0]?.name).find(Boolean) ?? '');

/* ---------- the pictures and files of a chat ---------- */

// What a file is, by its first bytes: the name can say anything, and the newer exports call everything .dat.
function pictureType(b) {
  const has = (at, s) => [...s].every((c, i) => b[at + i] === c.charCodeAt(0));
  return has(0, '\x89PNG') ? 'image/png' : has(0, '\xff\xd8\xff') ? 'image/jpeg' : has(0, 'GIF8') ? 'image/gif' : has(0, 'RIFF') && has(8, 'WEBP') ? 'image/webp' : has(4, 'ftypavif') ? 'image/avif' : has(0, 'BM') ? 'image/bmp' : '';
}

export const nothingYet = () => ({ pictures: 0, files: 0, absent: 0, unread: 0, noRoom: 0 });

/**
 * Puts the pictures and the text of files into the messages of a chat, as images and files. What cannot come stays as a name
 * in lost: [{name, picture}]. told: how many of each, see nothingYet(). room: {left}, the characters that may still be kept.
 * readPicture and readFile are those of files.js: a picture is drawn again, so nothing of the original file is kept.
 */
export async function bring(chat, media, { readPicture, readFile, told, room, signal, step = () => {} }) {
  for (const m of chat.messages) {
    if (!m.media) continue;
    const { pictures, files } = m.media, images = [], texts = [], lost = [];
    delete m.media;
    const miss = (why, name, picture) => { told[why]++; if (lost.length < 20) lost.push({ name, picture }); };
    const fits = (n) => { if (n > room.left) return false; room.left -= n; return true; };
    const take = async (x, picture, work) => {
      signal?.throwIfAborted();
      const get = media.get(x.id), many = (picture ? images : texts).length >= MOST;
      if (!get) return miss('absent', x.name, picture);
      if (many || room.left <= 0) return miss('noRoom', x.name, picture);
      let why = 'unread';
      try { const done = await work(await get()); if (done === true) why = ''; else if (done === false) why = 'noRoom'; } catch (e) { if (e?.name === 'AbortError') throw e; } // damaged, too large, or of another kind
      if (why) miss(why, x.name, picture); else told[picture ? 'pictures' : 'files']++;
      step();
    };
    const picture = async (x, blob) => {
      const type = pictureType(new Uint8Array(await blob.slice(0, 16).arrayBuffer()));
      if (!type) return null;
      const got = await readPicture(new File([blob], x.name || 'picture', { type }));
      if (!fits(got.url.length)) return false;
      images.push(got);
      return true;
    };
    for (const x of pictures) await take(x, true, (blob) => picture(x, blob));
    for (const x of files) {
      if (x.text?.trim()) {
        const text = x.text.slice(0, FILE_TEXT.text);
        if (texts.length >= MOST || !fits(text.length)) miss('noRoom', x.name, false); else { texts.push({ name: x.name, parts: [{ at: '', text }] }); told.files++; }
      } else await take(x, false, async (blob) => {
        const got = await readFile(new File([blob], x.name || 'file'), { ...FILE_TEXT, signal });
        if (!fits(got.parts.reduce((n, p) => n + p.text.length, 0))) return false;
        texts.push({ name: got.name, parts: got.parts });
        return true;
      });
    }
    if (images.length) m.images = images;
    if (texts.length) m.files = texts;
    if (lost.length) m.lost = lost;
  }
  return chat;
}
