// import-chats.js: reads the chat export of ChatGPT and of Claude, here on the device, and gives chats for store.importChats().
//
// Both give a .zip with conversations.json in it, or with conversations-0.json, conversations-1.json and so on.
// The formats have no official description. This follows what these pages agree on, read on 30 December 2026:
//   https://tomzxcode.github.io/llm-conversations-viewer/docs/formats
//   https://difegam.github.io/chatgpt-to-markdown/explanation/export-format
//   https://docs.rs/pond-db/0.3.2/src/pond/adapter/claude_ai_export.rs.html
// Only text comes over, and of a ChatGPT chat only the versions that were shown last. Anything unknown is skipped.

const NAME = /(^|\/)conversations(-\d+)?\.json$/;
const MAX_JSON = 1_000_000_000;
const idOf = (kind, id) => (/^[\w-]{1,100}$/.test(id ?? '') ? `${kind}-${id}` : undefined);
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** File -> list of parsed JSON files. Not a .zip: the file itself is JSON. */
export async function readExport(file) {
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (!(head[0] === 0x50 && head[1] === 0x4B)) return [JSON.parse(await file.text())];
  const out = [];
  for (const blob of await entries(file)) out.push(JSON.parse(await blob.text()));
  if (!out.length) throw new Error('no conversations.json');
  return out;
}

// The parts of a .zip that hold chats. Only these are read: an export can hold gigabytes of pictures.
async function entries(file) {
  const view = async (from, to) => new DataView(await file.slice(from, to).arrayBuffer());
  const start = Math.max(0, file.size - 66_000), tail = await view(start, file.size);
  let at = tail.byteLength - 22;
  while (at >= 0 && tail.getUint32(at, true) !== 0x06054b50) at--;
  if (at < 0) throw new Error('zip');
  const from = tail.getUint32(at + 16, true), size = tail.getUint32(at + 12, true);
  const list = await view(from, from + size), out = [];
  let total = 0; // of all files together: a list can name the same one a thousand times
  for (let p = 0; p + 46 <= list.byteLength && list.getUint32(p, true) === 0x02014b50;) {
    const method = list.getUint16(p + 10, true), packed = list.getUint32(p + 20, true), full = list.getUint32(p + 24, true);
    const nameSize = list.getUint16(p + 28, true), local = list.getUint32(p + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(list.buffer, p + 46, nameSize));
    p += 46 + nameSize + list.getUint16(p + 30, true) + list.getUint16(p + 32, true);
    if (!NAME.test(name)) continue;
    total += full;
    if (total > MAX_JSON || (method !== 0 && method !== 8)) throw new Error('zip');
    const h = await view(local, local + 30), data = local + 30 + h.getUint16(26, true) + h.getUint16(28, true);
    const body = file.slice(data, data + packed);
    out.push(method ? await inflate(body, full) : body);
  }
  return out;
}

async function inflate(body, full) {
  const reader = body.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = [];
  let size = 0;
  for (let step = await reader.read(); !step.done; step = await reader.read()) {
    size += step.value.length;
    if (size > full) { reader.cancel(); throw new Error('zip'); } // it says it is smaller than it is
    parts.push(step.value);
  }
  return new Blob(parts);
}

/** Parsed JSON -> chats, or null when it is no export we know. */
export function readChats(data) {
  const list = Array.isArray(data) ? data : [data];
  const known = list.filter((c) => isObject(c) && (isObject(c.mapping) || Array.isArray(c.chat_messages)));
  if (!known.length) return null;
  return known.map((c) => (c.mapping ? fromChatGpt(c) : fromClaude(c))).filter((c) => c.messages.length);
}

function fromChatGpt(c) {
  const messages = [], met = new Set();
  let at = c.current_node;
  if (!isObject(c.mapping[at])) at = Object.keys(c.mapping).findLast((k) => !c.mapping[k]?.children?.length);
  for (; isObject(c.mapping[at]) && !met.has(at); at = c.mapping[at].parent) { // from the last message back to the first
    met.add(at);
    const m = c.mapping[at].message, role = m?.author?.role, content = m?.content;
    if ((role !== 'user' && role !== 'assistant') || !['text', 'multimodal_text'].includes(content?.content_type) || !Array.isArray(content.parts)) continue;
    if (m.metadata?.is_visually_hidden_from_conversation || (m.recipient && m.recipient !== 'all')) continue;
    const text = content.parts.filter((p) => typeof p === 'string').join('\n').replace(/\ue200[^\ue200\ue201]*\ue201/g, '').trim();
    if (text) messages.unshift({ id: idOf('gpt', m.id), role, content: text, ts: m.create_time * 1000, ...(role === 'assistant' ? { model: String(m.metadata?.model_slug || 'ChatGPT') } : {}) });
  }
  return { id: idOf('gpt', c.id ?? c.conversation_id), title: titleOf(c.title, messages), createdAt: c.create_time * 1000, updatedAt: (c.update_time || c.create_time) * 1000, messages };
}

function fromClaude(c) {
  const messages = [];
  for (const m of c.chat_messages) {
    if (m?.sender !== 'human' && m?.sender !== 'assistant') continue;
    const blocks = Array.isArray(m.content) ? m.content.filter((b) => b?.type === 'text' && typeof b.text === 'string').map((b) => b.text) : [];
    const text = (blocks.join('\n\n') || (typeof m.text === 'string' ? m.text : '')).trim();
    if (text) messages.push({ id: idOf('claude', m.uuid), role: m.sender === 'human' ? 'user' : 'assistant', content: text, ts: Date.parse(m.created_at), ...(m.sender === 'assistant' ? { model: 'Claude' } : {}) });
  }
  return { id: idOf('claude', c.uuid), title: titleOf(c.name, messages), createdAt: Date.parse(c.created_at), updatedAt: Date.parse(c.updated_at ?? c.created_at), messages };
}

const titleOf = (title, messages) => (typeof title === 'string' && title.trim() ? title.trim() : messages[0]?.content.replace(/\s+/g, ' ').slice(0, 60) ?? '');
