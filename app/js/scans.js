// scans.js: a PDF that holds pictures of pages and no text. Nothing in it can be searched, so its pages can go to a model that
// looks at pictures, a few at a time. The screen says how many and where they go before anything is drawn. Loaded when such a file comes.
import { openPdf } from './read-files.js';
import { W } from './words.js';
import { button, el, field, openSheet } from './ui.js';

const S = W.scan;
const SIDE = 1600; // pixels of the longer side: small print can still be read

/** One page as a picture: {name, url, w, h}. null when nothing is on it, or nothing that this reader can draw. */
async function drawPage(doc, n, name) {
  const page = await doc.getPage(n), one = page.getViewport({ scale: 1 }), viewport = page.getViewport({ scale: SIDE / Math.max(one.width, one.height, 1) });
  const w = Math.max(1, Math.round(viewport.width)), h = Math.max(1, Math.round(viewport.height)), canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }), pen = canvas.getContext('2d', { willReadFrequently: true });
  pen.fillStyle = '#fff'; pen.fillRect(0, 0, w, h);
  await page.render({ canvas, canvasContext: pen, viewport }).promise;
  page.cleanup();
  const { data } = pen.getImageData(0, 0, w, h);
  let dark = 0;
  for (let i = 0; i < data.length; i += 16) if (data[i] + data[i + 1] + data[i + 2] < 690) dark++;
  if (dark < 20) return null;
  let url = canvas.toDataURL('image/jpeg', 0.82);
  if (url.length > 2_500_000) url = canvas.toDataURL('image/jpeg', 0.5);
  return { name: S.page(name, n), url, w, h };
}

/**
 * Asks which pages to attach. sees: true, false, or null when nobody knows. model: its name. place: the online service the
 * pictures would go to, '' when they stay on this computer. room: how many pictures the message can still take.
 * Gives the pictures, [] when the person said no.
 */
export async function offerPages(file, { sees, model, place, room, choose }) {
  const name = String(file.name || 'PDF').slice(0, 100);
  let doc, out = [];
  try {
    doc = await openPdf(new Uint8Array(await file.arrayBuffer()));
    const all = doc.numPages, most = Math.min(room, all);
    await openSheet({ title: S.title, line: S.line(name, all), body: (box) => {
      if (sees === false) return el('div', {}, el('p', { textContent: S.blind(model) }), el('div', { className: 'get-row' }, button(S.choose, () => { box.close(); choose(); }, 'btn btn-main'), button(W.confirm.cancel, () => box.close(), 'btn')));
      const from = el('input', { type: 'number', min: 1, max: Math.max(1, all - most + 1), value: 1, inputMode: 'numeric' }), said = el('p', { className: 'help', role: 'status' });
      const first = () => Math.min(Math.max(1, Math.round(+from.value) || 1), all - most + 1);
      const name_ = () => { go.textContent = S.attach(first(), first() + most - 1); };
      const go = button('', async () => {
        const at = first(), empty = [];
        go.disabled = from.disabled = true;
        const got = [];
        try {
          for (let n = at; n < at + most && box.isConnected; n++) {
            said.textContent = S.drawing(n);
            const p = await drawPage(doc, n, name);
            if (p) got.push(p); else empty.push(n);
          }
        } catch (e) { console.error(e); said.textContent = S.failed; go.disabled = from.disabled = false; return; }
        if (!box.isConnected) return; // closed meanwhile: a no
        if (!got.length) { said.textContent = S.empty(at, at + most - 1); go.disabled = from.disabled = false; return; }
        out = got;
        out.empty = empty;
        box.close();
      }, 'btn btn-main');
      from.oninput = name_;
      name_();
      return el('div', {}, all > most ? field(S.from, from, S.most(most)) : null, el('p', { textContent: place ? S.goes(place) : S.stays }), sees === null ? el('p', { className: 'help', textContent: S.unknown(model) }) : null,
        el('div', { className: 'get-row' }, go, button(W.confirm.cancel, () => box.close(), 'btn')), said);
    } });
  } finally { doc?.loadingTask?.destroy(); }
  return out;
}
