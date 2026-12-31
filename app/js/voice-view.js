// voice-view.js: the Speak button of the message box, and its part in Settings.
import { HEARS, canListen, get, here, listen, rest, spoken, write } from './voice.js';
import { remove } from './browser.js';
import { LANGS, W } from './words.js';
import { $, button, el, field, local, openSheet, toast } from './ui.js';

const V = W.voice, KEY = 'kabto.voice';
const language = () => { const v = local.get(KEY); return LANGS.some(([k]) => k === v) ? v : spoken(); };
const pick = () => {
  const s = el('select', { id: 'voice-language' }, ...LANGS.map(([value, textContent]) => el('option', { value, textContent, lang: value, selected: value === language() })));
  s.onchange = () => local.set(KEY, s.value);
  return field(V.lang, s);
};

let now = null; // {stop, drop} while it listens
let busy = false;
const show = (state, text = state === 'on' ? V.stop : V.speak) => { const b = $('talk'); b.dataset.state = state; b.lastElementChild.textContent = text; b.title = V.hint; b.disabled = state === 'busy'; b.setAttribute('aria-pressed', String(state === 'on')); };

/** Asks before the download. True when the model is here. */
async function ready() {
  if (await here()) return true;
  const ctl = new AbortController();
  const said = await openSheet({ title: V.title, line: V.line, body(box) {
    const bar = el('progress', { max: 1, value: 0, hidden: true }), status = el('p', { className: 'get-status' });
    status.setAttribute('role', 'status'); bar.setAttribute('aria-label', V.getting);
    const go = button(V.get, async () => {
      go.disabled = true; bar.hidden = false; status.dataset.state = ''; status.textContent = V.getting;
      try { await get(({ loaded, total }) => { bar.value = total ? loaded / total : 0; }, ctl.signal); box.close('yes'); } catch (e) {
        if (ctl.signal.aborted) return;
        console.warn(e); go.disabled = false; bar.hidden = true; status.dataset.state = 'error'; status.textContent = V.failed;
      }
    }, 'btn btn-main');
    go.id = 'voice-get';
    return el('div', { className: 'get' }, pick(), el('div', { className: 'get-row' }, go), bar, status, el('p', { className: 'help', textContent: V.where }));
  } });
  if (said !== 'yes') ctl.abort();
  return said === 'yes';
}

async function begin() {
  if (!await ready()) return;
  try { now = await listen({ full: () => end(V.full) }); } catch (e) {
    toast(e?.name === 'NotFoundError' ? V.none : e?.name === 'NotAllowedError' || e?.name === 'SecurityError' ? V.denied : V.failed, true); show('off'); return;
  }
  show('on'); toast(V.listening);
}
async function end(note = '') {
  const mic = now; now = null;
  if (!mic) return;
  show('busy', V.writing);
  try {
    const text = await write(await mic.stop(), { language: language() });
    if (text) { const box = $('input'); box.setRangeText(`${box.selectionStart && !/\s$/.test(box.value.slice(0, box.selectionStart)) ? ' ' : ''}${text}`, box.selectionStart, box.selectionEnd, 'end'); box.dispatchEvent(new Event('input', { bubbles: true })); if (note) toast(note); } else toast(V.nothing, true);
  } catch (e) { console.error(e); toast(V.failed, true); }
  show('off'); $('input').focus();
}

/** Called once at the start. The button is there only when this browser can listen. */
export function drawVoice() {
  const b = $('talk');
  b.hidden = !canListen(); show('off');
  b.onclick = async () => { if (busy) return; busy = true; try { await (now ? end() : begin()); } finally { busy = false; } };
  addEventListener('pagehide', () => { now?.drop(); now = null; });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && now && !document.querySelector('dialog[open]')) { now.drop(); now = null; show('off'); } });
}

/** For Settings: the language, and the way to get rid of the model. */
export function voicePart() {
  if (!canListen()) return null;
  const row = el('div', { className: 'get-row' });
  here().then((yes) => { if (!yes) return; const b = button(V.remove, async () => { rest(); try { await remove(HEARS); toast(V.removed); b.remove(); } catch { toast(V.failed, true); } }, 'btn'); b.id = 'voice-remove'; row.append(b); });
  return el('div', {}, el('p', { className: 'where', textContent: V.hint }), pick(), row);
}
