// read-files.js: reads the text of a file on this device: PDF, Word, Excel, PowerPoint, OpenDocument, EPUB, web pages and plain text.
// Gives {name, parts: [{at, text}], cut}. `at` says where a part is ("page 3", "slide 2", "sheet Budget"), or ''. A line that
// the file marks as a heading starts with # signs. cut: true when the file holds more than was kept.
// tables: true also gives the rows of a CSV or Excel file as they are, for tables.js: {..., tables: [{at, text}]}.
// Nothing is run, loaded or shown from a file: only its text is taken. Pictures of text are not read (no OCR):
// a PDF without any text is a "scan", see scans.js. blank: how many pages of a PDF have no text.
// The page asks files.js, which loads this file with the first document.
import { FileError, MAX_FILE, MAX_PIXELS } from './files.js';
import { formatKind, sheetCell, sheetFrom, shown, tableFrom } from './tables.js';

const MB = 1024 * 1024;
const MAX_TEXT = 2_000_000;   // characters kept from one file
const MAX_UNZIPPED = 60 * MB; // a small archive can hide a huge one
const MAX_PAGES = 1500;

const TEXT = /\.(txt|md|markdown|csv|tsv|json|jsonl|xml|ya?ml|toml|ini|log|srt|vtt|tex|rtf|py|js|mjs|ts|tsx|jsx|rs|go|java|kt|swift|c|h|cc|cpp|hpp|cs|rb|php|sh|ps1|sql|css|scss|html?|xhtml|vue|svelte|lua|r|m|scala|dart)$/i;
/** most: the largest file, text: characters kept, pages: pages kept, onPage(n, all): how far a PDF is. */
export async function readFile(file, { signal, most = MAX_FILE, text: keep = MAX_TEXT, pages = MAX_PAGES, onPage, tables = false } = {}) {
  const name = String(file.name || 'file').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, 120);
  if (file.size > most) throw new FileError('large');
  if (!file.size) throw new FileError('empty');
  const bytes = new Uint8Array(await file.arrayBuffer());
  signal?.throwIfAborted();
  let parts, cut = false;
  try {
    if (starts(bytes, '%PDF') || /\.pdf$/i.test(name)) { parts = await readPdf(bytes, signal, pages, onPage); cut = parts.cut; }
    else if (starts(bytes, 'PK')) parts = await readOffice(bytes, tables);
    else if (starts(bytes, '\xd0\xcf\x11\xe0')) throw new FileError(holds(bytes, 'EncryptedPackage') ? 'locked' : 'old'); // Word, Excel and PowerPoint before 2007, and new ones with a password
    else if (TEXT.test(name) || /^text\//.test(file.type) || looksLikeText(bytes)) parts = readText(bytes, name, tables && (/\.(csv|tsv)$/i.test(name) || /^text\/(csv|tab-separated-values)$/.test(file.type)));
    else throw new FileError('type');
  } catch (e) {
    if (e instanceof FileError || e?.name === 'AbortError') throw e;
    console.error(e);
    throw new FileError('broken');
  }
  let left = keep;
  const kept = [];
  for (const p of parts) {
    const whole = tidy(p.text), text = whole.slice(0, left);
    if (whole.length > left) cut = true;
    if (text) kept.push({ at: p.at, text });
    left -= text.length;
  }
  // The programs that scan often write their own name on every page, as the only text.
  if (parts.pdf && kept.every((p) => /^(?:scanned|digitized|escaneado|numérisé|gescannt|digitalizado|scansionato)\s\S[^\n]{0,40}$/i.test(p.text))) throw new FileError('scan');
  if (!kept.length) throw new FileError('empty');
  return { name, parts: kept, ...(cut ? { cut } : {}), ...(parts.pdf && kept.length < parts.length && !cut ? { blank: parts.length - kept.length, pages: parts.length } : {}), ...(parts.tables?.length ? { tables: parts.tables } : {}) };
}

const starts = (b, s) => [...s].every((c, i) => b[i] === c.charCodeAt(0));
// The names inside an old Office file are written with two bytes a letter.
const holds = (b, name) => { const want = [...name].flatMap((c) => [c.charCodeAt(0), 0]); for (let i = b.indexOf(want[0]); i >= 0; i = b.indexOf(want[0], i + 1)) if (want.every((x, k) => b[i + k] === x)) return true; return false; };
const looksLikeText = (b) => { const some = b.subarray(0, 4000); return !some.includes(0) && some.filter((x) => x < 9 || (x > 13 && x < 32)).length < 5; };
const tidy = (t) => t.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u00ad\ufeff]/g, '').replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();

const as = (label, bytes, fatal = false) => { try { return new TextDecoder(label, { fatal }).decode(bytes); } catch { return null; } };
/** The letters of a text file. Most are UTF-8. An older one seldom says what it is: then its bytes are looked at. */
export function decode(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return as('utf-16le', bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return as('utf-16be', bytes);
  const some = bytes.subarray(0, 4000), zeros = [0, 0];
  some.forEach((x, i) => { if (!x) zeros[i % 2]++; });
  if (Math.max(...zeros) > some.length * 0.2 && Math.min(...zeros) < some.length * 0.02) return as(zeros[1] > zeros[0] ? 'utf-16le' : 'utf-16be', bytes); // two bytes a letter, without the sign for it
  const good = as('utf-8', bytes, true);
  if (good !== null) return good;
  const top = as('windows-1252', bytes.subarray(0, 2048)), said = /<meta[^>]{1,200}charset\s*=\s*["']?([\w-]{3,20})/i.exec(top)?.[1] ?? /^\s*<\?xml[^>]{1,100}encoding\s*=\s*["']([\w-]{3,20})/i.exec(top)?.[1];
  if (said && !/^utf-?(8|16)/i.test(said)) { const t = as(said, bytes); if (t !== null) return t; }
  // One damaged letter, or an end that was cut off, does not make it another alphabet.
  const nearly = as('utf-8', bytes.subarray(0, 200_000)), wrong = (nearly.match(/\ufffd/g) ?? []).length, right = (nearly.match(/[^\u0000-\u007f\ufffd]/g) ?? []).length;
  if (right > wrong * 4) return as('utf-8', bytes).replace(/\ufffd$/, '');
  return as(guess(bytes.subarray(0, 200_000)), bytes);
}
// Old alphabets of one byte, or of two for Chinese, Japanese and Korean.
function guess(b) {
  let high = 0, runs = 0, alone = 0, upper = 0, small = 0, pairs = 0, hangul = 0;
  for (let i = 0; i < b.length; i++) {
    if (b[i] < 0x80) continue;
    const from = i;
    while (i < b.length && b[i] >= 0x80) { high++; if (b[i] >= 0xc0 || b[i] === 0xa8 || b[i] === 0xb8) upper++; if (b[i] >= 0xe0) small++; if ((i - from) % 2 === 0) { pairs++; if (b[i] >= 0xb0 && b[i] <= 0xc8) hangul++; } i++; }
    runs++;
    if (i - from === 1) alone++;
  }
  if (high < 6) return 'windows-1252';
  const whole = b.subarray(0, b.length - 4), kana = (label) => { const t = as(label, whole, true) ?? as(label, whole.subarray(0, -1), true); return t === null ? 0 : (t.match(/[ぁ-ヿ]/g) ?? []).length / (t.match(/[^\u0000-\u007f]/g) ?? [1]).length; };
  for (const label of ['shift_jis', 'euc-jp']) if (kana(label) > 0.2) return label;
  if (alone > runs * 0.4) return 'windows-1252'; // an accent here and there
  if (upper > high * 0.97) return small > high * 0.5 ? 'windows-1251' : 'koi8-r';
  return hangul > pairs * 0.95 ? 'euc-kr' : 'gb18030';
}

function readText(bytes, name, table = false) {
  const text = decode(bytes);
  if (/\.x?html?$/i.test(name) || /^\s*<(!doctype html|html)/i.test(text)) return [{ at: '', text: textOf(new DOMParser().parseFromString(text, 'text/html').body) }];
  if (/\.rtf$/i.test(name) || text.startsWith('{\\rtf')) return [{ at: '', text: fromRtf(text) }];
  if (table) return Object.assign([{ at: '', text }], { tables: [tableFrom(text, name)] });
  // Old programs put a form feed between the pages.
  const pages = text.split('\f');
  return pages.length > 1 && pages.length < 5000 ? pages.map((t, i) => ({ at: `page ${i + 1}`, text: t })) : [{ at: '', text }];
}

// The text of a page, with a line break where the page breaks. A parsed page runs no script and loads nothing.
const BLOCK = /^(p|div|h[1-6]|li|tr|br|section|article|table|ul|ol|blockquote|pre|header|footer|dt|dd|figcaption)$/i;
function textOf(node) {
  let out = '';
  const walk = (n) => {
    if (n.nodeType === 3) { out += n.data.replace(/\s+/g, ' '); return; }
    if (n.nodeType !== 1 || /^(script|style|noscript|template|svg|head)$/i.test(n.localName)) return;
    const block = BLOCK.test(n.localName);
    if (block) out += '\n';
    if (/^h[1-6]$/i.test(n.localName) && n.textContent.trim()) out += `${'#'.repeat(+n.localName[1])} `;
    for (const c of n.childNodes) walk(c);
    if (/^(td|th)$/i.test(n.localName)) out += ' | ';
    if (block) out += '\n';
  };
  if (node) walk(node);
  return out;
}

function fromRtf(t) {
  // Groups that hold settings, not text, are taken out whole. They hold other groups, so braces are counted.
  const skip = /^\{(\\\*)?\\(fonttbl|colortbl|stylesheet|info|pict|object|themedata|datastore|generator|listtable|rsidtbl)/;
  let kept = '';
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== '{' || !skip.test(t.slice(i, i + 30))) { kept += t[i]; continue; }
    for (let open = 0; i < t.length; i++) { if (t[i] === '\\') i++; else if (t[i] === '{') open++; else if (t[i] === '}' && --open === 0) break; }
  }
  const page = /\\ansicpg(\d{3,5})/.exec(t)?.[1], label = { 932: 'shift_jis', 936: 'gb18030', 949: 'euc-kr', 950: 'big5' }[page] ?? `windows-${page}`, letters = (l) => as(l, new Uint8Array(0)) !== null ? l : 'windows-1252', own = letters(label);
  return kept
    .replace(/\\u(-?\d+) ?(?:\?|\\'[0-9a-f]{2})?/gi, (_, n) => String.fromCharCode(+n & 0xffff)) // behind it stands a letter for old programs
    .replace(/(?:\\'[0-9a-f]{2})+/gi, (run) => as(own, new Uint8Array(run.match(/[0-9a-f]{2}/gi).map((h) => parseInt(h, 16)))))
    .replace(/\\(par|line|row)\b ?/g, '\n').replace(/\\(tab|cell)\b ?/g, ' ').replace(/\\[a-z]+-?\d* ?/gi, '').replace(/\\([\\{}])/g, '$1').replace(/[{}]/g, '');
}

/* ---------- PDF ---------- */

let pdfjs = null;
export async function openPdf(bytes) {
  pdfjs ??= import('../vendor/pdfjs/pdf.min.mjs').then((m) => { m.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href; return m; });
  const lib = await pdfjs.catch((e) => { pdfjs = null; throw e; });
  const task = lib.getDocument({ data: bytes, isEvalSupported: false, maxImageSize: MAX_PIXELS, disableFontFace: true, useSystemFonts: false, stopAtErrors: false, enableXfa: false, verbosity: 0 });
  try { return await task.promise; } catch (e) { task.destroy(); throw new FileError(e?.name === 'PasswordException' ? 'locked' : 'broken'); }
}
async function readPdf(bytes, signal, most, onPage) {
  const doc = await openPdf(bytes);
  try {
    const parts = Object.assign([], { pdf: true }), heights = new Map(); // height of the letters -> how many have it
    const all = Math.min(doc.numPages, most);
    for (let n = 1; n <= all; n++) {
      signal?.throwIfAborted();
      const page = await doc.getPage(n);
      const { items } = await page.getTextContent({ includeMarkedContent: false });
      parts.push({ at: `page ${n}`, text: lines(items, heights) });
      page.cleanup();
      onPage?.(n, all);
    }
    // Most letters have the size of the text. A short line in larger letters is a heading.
    const usual = [...heights].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10;
    for (const p of parts) p.text = p.text.replace(/\u0002(\d+)\u0003([^\n\u0002]*)/g, (_, h, line) => { const k = h / usual; return (k > 1.12 && line.length < 110 && /\p{L}{2}/u.test(line) ? `${k > 1.7 ? '#' : k > 1.35 ? '##' : '###'} ` : '') + line; });
    parts.cut = doc.numPages > all;
    return parts;
  } finally { doc.loadingTask.destroy(); }
}

// A PDF has pieces of text with a place, not lines. A new height is a new line; a large step down, a new paragraph.
// Every line starts with its height between two signs that readPdf() takes out again.
function lines(items, heights) {
  let out = '', y = null, end = null, size = 10;
  for (const it of items) {
    if (typeof it.str !== 'string') continue;
    const h = Math.abs(it.transform[3]) || it.height || size, ny = it.transform[5], x = it.transform[4];
    if (y !== null && it.str) {
      const down = Math.abs(y - ny);
      if (down > h * 0.5) out += out.endsWith('-') && down < h * 2 ? '\u0001' : down > h * 1.9 ? '\n\n' : '\n';
      else if (end !== null && x - end > h * 1.6) out += '  ';
      else if (end !== null && x - end > h * 0.18 && !out.endsWith(' ') && !it.str.startsWith(' ')) out += ' ';
    }
    if (it.str.trim()) {
      const tall = Math.round(h * 5);
      heights.set(tall, (heights.get(tall) ?? 0) + it.str.length);
      if (!out || out.endsWith('\n')) out += `\u0002${tall}\u0003`;
    }
    out += it.str;
    if (it.str) { y = ny; end = x + it.width; size = h; }
  }
  // "contin-" at the end of a line and "ued" on the next are one word; "well-known" cut after its hyphen stays readable.
  return out.replace(/(\p{Ll})-\u0001(\p{Ll})/gu, '$1$2').replace(/\u0001/g, '\n');
}

/* ---------- files that are really a zip of XML ---------- */

async function unzip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), files = new Map();
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new FileError('broken');
  let at = view.getUint32(end + 16, true), total = 0;
  for (let n = view.getUint16(end + 10, true); n > 0 && at + 46 <= bytes.length; n--) {
    if (view.getUint32(at, true) !== 0x02014b50) break;
    const method = view.getUint16(at + 10, true), packed = view.getUint32(at + 20, true), nameLen = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen)), local = view.getUint32(at + 42, true);
    if (view.getUint16(at + 8, true) & 1) throw new FileError('locked');
    files.set(name, async () => {
      const from = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true), data = bytes.subarray(from, from + packed);
      // A file that is not packed counts too: a list can name the same one a thousand times.
      if (method === 0) { total += data.length; if (total > MAX_UNZIPPED) throw new FileError('large'); return new TextDecoder().decode(data); }
      if (method !== 8) throw new FileError('broken');
      const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      const decoder = new TextDecoder();
      let out = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return out + decoder.decode();
        total += value.length;
        if (total > MAX_UNZIPPED) { reader.cancel().catch(() => {}); throw new FileError('large'); }
        out += decoder.decode(value, { stream: true });
      }
    });
    at += 46 + nameLen + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return files;
}

const xml = (text) => { const d = new DOMParser().parseFromString(text, 'application/xml'); if (d.querySelector('parsererror')) throw new FileError('broken'); return d; };
const all = (node, name) => [...node.getElementsByTagNameNS('*', name)];
const attr = (node, name) => (node ? [...node.attributes].find((a) => a.localName === name)?.value : undefined);
// The words of a cell or a string. Japanese files also hold how it is spoken: that would be the same word twice.
const wordsOf = (node) => all(node, 't').filter((t) => t.parentElement?.localName !== 'rPh').map((t) => t.textContent).join('');
const byNumber = (a, b) => (+(/\d+/.exec(a.split('/').pop()) ?? 0)) - (+(/\d+/.exec(b.split('/').pop()) ?? 0));

const LINKS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
async function readOffice(bytes, tables) {
  const files = await unzip(bytes);
  const get = async (name) => (files.has(name) ? xml(await files.get(name)()) : null);
  // A file with a password can still be a good zip: its list says what is locked. Fonts alone may be, that locks nobody out.
  const list = files.has('META-INF/manifest.xml') ? await files.get('META-INF/manifest.xml')() : '';
  if (/encryption-data/.test(list) || (files.has('META-INF/encryption.xml') && /xmlenc#aes|CipherReference[^>]*x?html/i.test(await files.get('META-INF/encryption.xml')()))) throw new FileError('locked');
  const names = (re) => [...files.keys()].filter((n) => re.test(n)).sort(byNumber);

  if (files.has('word/document.xml')) {
    const out = [], heads = headingStyles(await get('word/styles.xml'));
    for (const n of ['word/document.xml', ...names(/^word\/(footnotes|endnotes)\.xml$/)]) out.push(wordText(await get(n), heads));
    return [{ at: '', text: out.join('\n\n') }];
  }
  let slides = names(/^ppt\/slides\/slide\d+\.xml$/);
  if (slides.length && files.has('ppt/presentation.xml') && files.has('ppt/_rels/presentation.xml.rels')) { // the order of the talk, not of the names
    const links = new Map(all(await get('ppt/_rels/presentation.xml.rels'), 'Relationship').map((r) => [r.getAttribute('Id'), (r.getAttribute('Target') ?? '').replace(/^\/?(ppt\/)?/, 'ppt/')]));
    const order = all(await get('ppt/presentation.xml'), 'sldId').map((s) => links.get(s.getAttributeNS(LINKS, 'id'))).filter((n) => slides.includes(n));
    if (order.length) slides = [...new Set([...order, ...slides])];
  }
  if (slides.length) return Promise.all(slides.map(async (n, i) => ({ at: `slide ${i + 1}`, text: slideText(await get(n)) })));
  if (files.has('xl/workbook.xml')) return readSheets(files, get, tables);
  if (files.has('content.xml')) return [{ at: '', text: odfText(await get('content.xml')) }];
  if (files.has('META-INF/container.xml')) return readEpub(files, get);
  throw new FileError('type');
}

// Which styles are headings, and of which level. The names of the styles are translated, the outline level is not.
function headingStyles(doc) {
  const level = new Map();
  if (doc) for (const s of all(doc, 'style')) {
    const n = all(s, 'outlineLvl')[0], name = /^heading (\d)$/i.exec(attr(all(s, 'name')[0], 'val') ?? '');
    const at = n ? +attr(n, 'val') + 1 : name ? +name[1] : /^title$/i.test(attr(all(s, 'name')[0], 'val') ?? '') ? 1 : 0;
    if (at >= 1 && at <= 6) level.set(attr(s, 'styleId'), at);
  }
  return level;
}

function slideText(doc) {
  return all(doc, 'p').map((p) => {
    const text = all(p, 't').map((t) => t.textContent).join('');
    let box = p.parentElement;
    while (box && box.localName !== 'sp') box = box.parentElement;
    return text.trim() && box && all(box, 'ph').some((h) => /^(title|ctrTitle)$/.test(h.getAttribute('type') ?? '')) ? `# ${text}` : text;
  }).join('\n');
}

function wordText(doc, heads) {
  const line = (p) => { let s = ''; for (const n of p.getElementsByTagNameNS('*', '*')) if (n.localName === 't') s += n.closest('*|Fallback') ? '' : n.textContent; else if (n.localName === 'noBreakHyphen') s += '-'; else if (n.localName === 'tab') s += ' '; else if (n.localName === 'br') s += '\n'; return s; };
  const out = [];
  const walk = (n) => {
    for (const c of n.children) {
      if (c.localName === 'p') {
        const style = [...c.children].find((x) => x.localName === 'pPr'), level = heads.get(style && attr(all(style, 'pStyle')[0], 'val')), text = line(c);
        out.push(level && text.trim() ? `\n${'#'.repeat(level)} ${text}` : text);
      } else if (c.localName === 'tr') out.push([...c.children].filter((x) => x.localName === 'tc').map((x) => all(x, 'p').map(line).join(' ')).join(' | '));
      else walk(c);
    }
  };
  walk(doc.documentElement);
  return out.join('\n');
}

async function readSheets(files, get, tables) {
  const strings = files.has('xl/sharedStrings.xml') ? all(await get('xl/sharedStrings.xml'), 'si').map(wordsOf) : [];
  const links = new Map(all(await get('xl/_rels/workbook.xml.rels'), 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target').replace(/^\/?(xl\/)?/, 'xl/')]));
  const parts = [], look = looks(await get('xl/styles.xml').catch(() => null)), since1904 = /^(1|true)$/.test(all(await get('xl/workbook.xml'), 'workbookPr')[0]?.getAttribute('date1904') ?? '');
  let room = MAX_UNZIPPED; // a million cells can point to the same long text
  const count = (t) => { room -= t.length; if (room < 0) throw new FileError('large'); return t; };
  for (const s of all(await get('xl/workbook.xml'), 'sheet')) {
    const doc = await get(links.get(s.getAttributeNS(LINKS, 'id')) ?? '');
    if (!doc) continue;
    // As a person sees them: a date is a date, and an empty cell keeps its place, so that a value stays under its name.
    const cells = [...cellsOf(doc, strings, look, since1904, count)], rows = cells.map(([, c]) => { let gap = 0; return c.map((x) => shown(TYPED, x)).filter((x) => { gap = x ? 0 : gap + 1; return gap < 30; }).join(' | ').replace(/[ |]+$/, ''); });
    parts.push({ at: `sheet ${s.getAttribute('name')}`.slice(0, 60), text: rows.filter((r) => /[^\s|]/.test(r)).join('\n') });
    if (tables) (parts.tables ??= []).push(sheetFrom(cells, parts.at(-1).at));
  }
  return parts;
}

// What the number format of each style says, see tables.js: the file holds a date as a bare number.
function looks(doc) {
  if (!doc) return [];
  const codes = new Map(all(doc, 'numFmt').map((f) => [+f.getAttribute('numFmtId'), f.getAttribute('formatCode') ?? '']));
  return all(all(doc, 'cellXfs')[0] ?? doc.createElement('none'), 'xf').map((x) => { const id = +(x.getAttribute('numFmtId') ?? 0); return formatKind(id, codes.get(id)); });
}
// The rows of a sheet with their numbers. A cell stands where its address says: an empty one before it is not in the file.
const TYPED = { typed: true };
function* cellsOf(doc, strings, look, since1904, count) {
  let last = 0;
  for (const r of all(doc, 'row')) {
    last = +r.getAttribute('r') || last + 1;
    const cells = [];
    for (const c of all(r, 'c')) {
      const at = [.../^[A-Z]{1,3}/.exec(c.getAttribute('r') ?? '')?.[0] ?? ''].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) - 1, kind = c.getAttribute('t') ?? '', v = all(c, 'v')[0]?.textContent ?? '';
      const cell = sheetCell({ kind, value: kind === 's' ? strings[+v] ?? '' : kind === 'inlineStr' ? wordsOf(c) : v, formula: !!all(c, 'f').length, look: look[+(c.getAttribute('s') ?? 0)] ?? '', since1904 });
      count(cell);
      if (at > cells.length) count(' '.repeat(Math.min(at, 16_384) - cells.length)); // one value in the last column of every row takes room as well
      while (at > cells.length && cells.length < 16_384) cells.push('');
      cells[at >= 0 ? Math.min(at, cells.length) : cells.length] = cell;
    }
    yield [last, cells];
  }
}

// Spaces, tabs and line breaks are elements here, and a remark in the margin stands in the middle of the sentence.
function odfLine(node) {
  let s = '';
  for (const n of node.childNodes) s += n.nodeType === 3 ? n.data : n.nodeType !== 1 || n.localName === 'annotation' ? '' : n.localName === 's' || n.localName === 'tab' ? ' ' : n.localName === 'line-break' ? '\n' : odfLine(n);
  return s;
}
function odfText(doc) {
  const out = [];
  const walk = (n) => {
    for (const c of n.children) {
      if (c.localName === 'h') out.push(`\n${'#'.repeat(Math.min(6, +attr(c, 'outline-level') || 1))} ${odfLine(c)}`);
      else if (c.localName === 'p') out.push(odfLine(c));
      else if (c.localName === 'tracked-changes') continue; // what was deleted
      else if (c.localName === 'table-row') { const cells = [...c.children].flatMap((x) => Array(Math.min(30, +attr(x, 'number-columns-repeated') || 1)).fill(all(x, 'p').map(odfLine).join(' ').trim())); while (cells.length && !cells.at(-1)) cells.pop(); if (cells.some(Boolean)) out.push(cells.join(' | ')); } else walk(c);
    }
  };
  walk(doc.documentElement);
  return out.join('\n');
}

async function readEpub(files, get) {
  const opf = all(await get('META-INF/container.xml'), 'rootfile')[0]?.getAttribute('full-path');
  const book = opf && await get(opf);
  if (!book) throw new FileError('broken');
  const base = opf.includes('/') ? opf.slice(0, opf.lastIndexOf('/') + 1) : '';
  const items = new Map(all(book, 'item').map((i) => [i.getAttribute('id'), i.getAttribute('href')]));
  const parts = [];
  for (const [i, ref] of all(book, 'itemref').entries()) {
    const raw = (items.get(ref.getAttribute('idref')) ?? '').split('#')[0], path = new URL(`http://x/${base}${raw}`).pathname.slice(1); // "../text/a.html" as well
    let file = base + raw;
    try { file = decodeURIComponent(path); } catch { /* a % in the name itself */ }
    if (!files.has(file)) file = base + raw;
    if (!files.has(file)) continue;
    parts.push({ at: `part ${i + 1}`, text: textOf(new DOMParser().parseFromString(await files.get(file)(), 'text/html').body) });
  }
  return parts;
}
