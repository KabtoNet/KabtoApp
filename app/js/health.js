// health.js: what this device can do, in words that can be copied into a bug report. Nothing here is sent by the app.
import * as store from './store.js';
import { support } from './browser.js';
import { corrections } from './learned.js';
import { notes } from './memory.js';
import { build, errors } from './start.js';
import { inTauri } from './ui.js';

const quiet = async (f) => { try { return await f(); } catch { return null; } };
const size = (n) => (n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.round(n / 1e6)} MB`);
// An error can hold an address with a key in it. Only the place of an address is kept.
const safe = (t) => t.replace(/(https?:\/\/[^\s/?#"')]+)([^\s?#"')]*)[^\s"')]*/g, (all, host, path) => (host === location.origin ? host + path : host)).replace(/\b(sk|hf|gh[pousr])[-_][\w-]{8,}/g, '[key]').replace(/\b[A-Za-z0-9_-]{40,}\b/g, '[long text]');

function card() {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return null;
  const more = gl.getExtension('WEBGL_debug_renderer_info');
  const name = gl.getParameter(more ? more.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  const real = !!gl.getExtension('EXT_color_buffer_float');
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return { name: String(name).slice(0, 120), real };
}

/** [{what, ok: true | false | null, value}]. ok is null when it is only a fact. */
export async function facts() {
  const s = store.getSettings();
  const [can, room, kept, chats] = await Promise.all([quiet(support), quiet(() => navigator.storage.estimate()), quiet(() => navigator.storage.persisted()), quiet(() => store.listChats())]);
  const graphics = await quiet(card);
  const works = await quiet(async () => { const root = await navigator.storage.getDirectory(), h = await root.getFileHandle('kabto-check', { create: true }); await root.removeEntry('kabto-check'); return !!h; });
  return [
    { what: 'Version', ok: null, value: `${build() || 'unknown'}${inTauri ? ', desktop app' : ''}` },
    { what: 'Browser', ok: null, value: navigator.userAgent },
    { what: inTauri ? 'Models in this window' : 'Models in this browser', ok: !!can?.ok, value: inTauri && !can?.ok ? 'no, this window gives no place for the files' : can?.ok ? (can.webgpu ? 'yes, with the graphics chip' : 'the small one only, without the graphics chip') : can?.reason || 'no' },
    { what: '3D', ok: !!graphics?.real, value: graphics ? `${graphics.name}${graphics.real ? '' : ', simple light only'}` : 'no WebGL 2' },
    { what: 'Teach', ok: typeof WebAssembly === 'object', value: self.crossOriginIsolated ? `${Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1))} workers` : '1 worker: this page has no shared memory' },
    { what: 'Room for models', ok: works !== null, value: room ? `${size(room.usage ?? 0)} used of ${size(room.quota ?? 0)}${kept ? ', kept' : `, the ${inTauri ? 'system' : 'browser'} may delete it`}` : 'unknown' },
    { what: 'Computer', ok: null, value: `${navigator.hardwareConcurrency || '?'} threads${navigator.deviceMemory ? `, at least ${navigator.deviceMemory} GB of memory` : ''}, screen ${screen.width} by ${screen.height}` },
    { what: 'In use', ok: null, value: s.model ? `${s.provider}, ${safe(s.model).slice(0, 80)}` : 'no model' },
    { what: 'Saved here', ok: null, value: `${chats?.length ?? '?'} chats, ${corrections().length} corrections, ${notes().length} notes in memory` },
  ];
}

/** Everything as text, for a bug report. */
export const report = (list) => `Kabto\n${list.map((f) => `${f.what}: ${f.value}`).join('\n')}\n\nUnexpected errors: ${errors.length ? `\n${errors.map((e) => `${e.at}\n${safe(e.text)}`).join('\n\n')}` : 'none'}\n`;
export { errors };
