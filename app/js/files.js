// files.js: pictures, and the way to read-files.js, which reads the text of documents and is loaded with the first of them.
export const MAX_FILE = 40 * 1024 * 1024, MAX_PIXELS = 220_000_000; // the largest cameras of phones make 200 million
export class FileError extends Error { constructor(kind) { super(kind); this.name = 'FileError'; this.kind = kind; } } // 'type' | 'old' | 'large' | 'empty' | 'scan' | 'locked' | 'broken'

export const ACCEPT = 'image/*,.pdf,.docx,.xlsx,.pptx,.odt,.ods,.odp,.epub,.txt,.md,.csv,.tsv,.json,.html,.xml,.yml,.yaml,.log,.srt,.rtf,.py,.js,.ts,.rs,.go,.java,.c,.cpp,.cs,.rb,.php,.sh,.sql,.css,text/*';

/** The text of a file, see read-files.js. */
export const readFile = async (file, how) => (await import('./read-files.js')).readFile(file, how);

/** A picture, made smaller and written again as JPEG: a photo loses its place, date and camera on the way. Gives {name, url, w, h}. */
export const isPicture = (file) => /^image\//.test(file.type) || (!file.type && /\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(file.name ?? ''));
export async function readPicture(file, most = 1280) {
  const name = String(file.name || 'picture').replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, 120);
  if (file.size > MAX_FILE) throw new FileError('large');
  // A few bytes can say that they are a picture of a billion pixels, which would take all the memory to open.
  if (pixelsOf(new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer())) > MAX_PIXELS) throw new FileError('pixels');
  let from;
  try { from = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw new FileError('picture'); }
  const k = Math.min(1, most / Math.max(from.width, from.height)), w = Math.max(1, Math.round(from.width * k)), h = Math.max(1, Math.round(from.height * k));
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }), pen = canvas.getContext('2d');
  pen.fillStyle = '#fff'; pen.fillRect(0, 0, w, h); // what is see-through becomes white, not black
  pen.imageSmoothingQuality = 'high'; pen.drawImage(from, 0, 0, w, h); from.close();
  return { name, url: canvas.toDataURL('image/jpeg', 0.86), w, h };
}

// Width times height, as the first bytes of a picture say it. 0: they do not say, or it is another kind.
export function pixelsOf(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), n = b.length;
  if (n > 24 && starts(b, '\x89PNG')) return v.getUint32(16) * v.getUint32(20);
  if (n > 10 && starts(b, 'GIF8')) return v.getUint16(6, true) * v.getUint16(8, true);
  if (n > 26 && starts(b, 'BM')) return Math.abs(v.getInt32(18, true) * v.getInt32(22, true));
  if (n > 30 && starts(b, 'RIFF') && starts(b.subarray(8), 'WEBPVP8')) {
    if (b[15] === 0x58) return (1 + (v.getUint32(24, true) & 0xffffff)) * (1 + (v.getUint32(26, true) >>> 8)); // VP8X
    if (b[15] === 0x4c) { const x = v.getUint32(21, true); return (1 + (x & 0x3fff)) * (1 + ((x >>> 14) & 0x3fff)); } // VP8L
    return (v.getUint16(26, true) & 0x3fff) * (v.getUint16(28, true) & 0x3fff);
  }
  if (n > 4 && b[0] === 0xff && b[1] === 0xd8) for (let i = 2; i + 9 < n && b[i] === 0xff;) {
    if (b[i + 1] === 0xff) { i++; continue; }
    if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(b[i + 1])) return v.getUint16(i + 5) * v.getUint16(i + 7);
    i += 2 + v.getUint16(i + 2);
  }
  return 0;
}

const starts = (b, s) => [...s].every((c, i) => b[i] === c.charCodeAt(0));
