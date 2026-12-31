// qr.js: makes a QR code on this device. Bytes only, error correction M, versions 1 to 20 (666 bytes), from ISO/IEC 18004.
// tests/qr_test.py reads the codes back with another program.
const EC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26]; // correction bytes in each block
const BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16];
export const MOST = 666;

const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
const times = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
function correction(data, n) {
  let g = [1];
  for (let i = 0; i < n; i++) { const next = new Array(g.length + 1).fill(0); g.forEach((c, k) => { next[k] ^= c; next[k + 1] ^= times(c, EXP[i]); }); g = next; }
  const rest = new Uint8Array(n);
  for (const b of data) { const f = b ^ rest[0]; rest.copyWithin(0, 1); rest[n - 1] = 0; for (let i = 0; i < n; i++) rest[i] ^= times(g[i + 1], f); }
  return rest;
}
const room = (v) => { let n = (16 * v + 128) * v + 64; if (v > 1) { const a = Math.floor(v / 7) + 2; n -= (25 * a - 10) * a - 55; if (v > 6) n -= 36; } return n >> 3; }; // all bytes of a version

/** The code as rows of true (dark) and false. Null when the text is too long. */
export function qr(text) {
  const bytes = new TextEncoder().encode(text);
  let v = 1; const long = () => (v > 9 ? 16 : 8), holds = () => room(v) - EC[v] * BLOCKS[v];
  while (v <= 20 && 4 + long() + bytes.length * 8 > holds() * 8) v++;
  if (v > 20) return null;
  const bits = [], push = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push((x >>> i) & 1); }, most = holds() * 8;
  push(4, 4); push(bytes.length, long()); for (const b of bytes) push(b, 8);
  push(0, Math.min(4, most - bits.length)); push(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < most; pad ^= 0xec ^ 0x11) push(pad, 8);
  const data = Uint8Array.from({ length: most / 8 }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8).join(''), 2));

  // Blocks, one byte of each in turn. The last ones hold one byte more.
  const count = BLOCKS[v], small = Math.floor(data.length / count), few = count - (data.length % count), parts = [];
  for (let i = 0, at = 0; i < count; i++) { const d = data.subarray(at, at += small + (i >= few ? 1 : 0)); parts.push([d, correction(d, EC[v])]); }
  const all = [];
  for (let i = 0; i <= small; i++) for (const [d] of parts) if (i < d.length) all.push(d[i]);
  for (let i = 0; i < EC[v]; i++) for (const [, e] of parts) all.push(e[i]);

  const size = v * 4 + 17, dark = Array.from({ length: size }, () => new Array(size).fill(false)), fixed = dark.map((r) => [...r]);
  const set = (x, y, on) => { if (x >= 0 && y >= 0 && x < size && y < size) { dark[y][x] = !!on; fixed[y][x] = true; } };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const d = Math.max(Math.abs(x), Math.abs(y)); set(cx + x, cy + y, d !== 2 && d !== 4); }
  if (v > 1) {
    const n = Math.floor(v / 7) + 2, step = Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2, at = [6, ...Array.from({ length: n - 1 }, (_, i) => size - 7 - (n - 2 - i) * step)], last = n - 1;
    at.forEach((cy, i) => at.forEach((cx, k) => { if ((i === 0 && k === 0) || (i === 0 && k === last) || (i === last && k === 0)) return; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(cx + x, cy + y, Math.max(Math.abs(x), Math.abs(y)) !== 1); }));
  }
  const format = (mask) => {
    let r = mask; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537); // level M is 00
    const b = ((mask << 10) | r) ^ 0x5412, bit = (i) => (b >>> i) & 1;
    for (let i = 0; i < 6; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, 1);
  };
  format(0);
  if (v > 6) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); const b = (v << 12) | r; for (let i = 0; i < 18; i++) { const x = size - 11 + (i % 3), y = Math.floor(i / 3); set(x, y, (b >>> i) & 1); set(y, x, (b >>> i) & 1); } }
  let k = 0;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    for (let i = 0; i < size; i++) for (const x of [right, right - 1]) { const y = ((right + 1) & 2) === 0 ? size - 1 - i : i; if (!fixed[y][x] && k < all.length * 8) { dark[y][x] = !!((all[k >> 3] >>> (7 - (k & 7))) & 1); k++; } }
  }
  const MASKS = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => ((x * y) % 2) + ((x * y) % 3), (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2];
  const turn = (m) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y][x] && MASKS[m](x, y) === 0) dark[y][x] = !dark[y][x]; };
  let best = 0, least = Infinity;
  for (let m = 0; m < 8; m++) { turn(m); format(m); const p = ugly(dark, size); if (p < least) { least = p; best = m; } turn(m); }
  turn(best); format(best);
  return dark;
}

// What is hard to read costs points: long runs, squares, and rows that look like a corner mark.
function ugly(d, size) {
  let p = 0, on = 0;
  for (const get of [(a, b) => d[a][b], (a, b) => d[b][a]]) for (let a = 0; a < size; a++) {
    let run = 0, last = null, row = '';
    for (let b = 0; b < size; b++) { const c = get(a, b); row += c ? '1' : '0'; if (c === last) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else { last = c; run = 1; } }
    p += 40 * (row.match(/(?=10111010000|00001011101)/g) ?? []).length;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { if (d[y][x]) on++; if (x && y && d[y][x] === d[y - 1][x] && d[y][x] === d[y][x - 1] && d[y][x] === d[y - 1][x - 1]) p += 3; }
  return p + 10 * Math.floor(Math.abs((on * 20) / (size * size) - 10));
}

/** Draws a code, with the empty border that a camera needs, in a square of at most `side` pixels. The side that it took. */
export function drawQr(g, rows, x, y, side) {
  const n = rows.length + 8, one = Math.max(1, Math.floor(side / n));
  g.fillStyle = '#fff'; g.fillRect(x, y, n * one, n * one); g.fillStyle = '#000';
  rows.forEach((r, j) => r.forEach((c, i) => { if (c) g.fillRect(x + (i + 4) * one, y + (j + 4) * one, one, one); }));
  return n * one;
}
export function qrPicture(text) {
  const rows = qr(text);
  if (!rows) return null;
  const c = document.createElement('canvas'), one = Math.max(4, Math.floor(720 / (rows.length + 8))); c.width = c.height = (rows.length + 8) * one;
  drawQr(c.getContext('2d'), rows, 0, 0, c.width);
  return c.toDataURL('image/png');
}
