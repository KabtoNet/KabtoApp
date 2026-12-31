// words-card.js: sealed words as a picture to share. A picture proves nothing, so it carries the way to check them.
import { drawQr, qr } from './qr.js';
import { W } from './words.js';

const WIDE = 1600, HIGH = 900, EDGE = 96;

function wrap(g, text, width) {
  const lines = [];
  for (const part of text.split(/\n+/)) {
    let line = '';
    // By words, and by letters where a word is longer than the line or the language writes none.
    for (const w of part.match(/\s+|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+/gu) ?? []) {
      if (g.measureText(line + w).width <= width) { line += w; continue; }
      if (line.trim()) lines.push(line.trimEnd());
      line = w.trimStart();
      while (g.measureText(line).width > width) { let n = line.length; while (n > 1 && g.measureText(line.slice(0, n)).width > width) n--; if (/[\ud800-\udbff]/.test(line[n - 1])) n--; n = Math.max(1, n); lines.push(line.slice(0, n)); line = line.slice(n); }
    }
    if (line.trim()) lines.push(line.trimEnd());
  }
  return lines;
}

/** {said, code, when, link} as a canvas. */
export async function wordsCard({ said, code, when, link }) {
  const T = W.seal, c = document.createElement('canvas'), g = c.getContext('2d'), font = (size, weight = 400) => `${weight} ${size}px Geist, system-ui, sans-serif`;
  c.width = WIDE; c.height = HIGH;
  await document.fonts?.load(font(40)).catch(() => {});
  g.fillStyle = '#0a0a0a'; g.fillRect(0, 0, WIDE, HIGH); g.textBaseline = 'alphabetic';
  const logo = new Image(); logo.src = 'logo.webp'; await logo.decode().then(() => g.drawImage(logo, EDGE, 74, 48, 41), () => {});
  g.fillStyle = '#fff'; g.font = font(32, 500); g.fillText('Kabto Seal', EDGE + 64, 106);

  const rows = qr(link), side = 290, foot = HIGH - EDGE;
  let size = 84, lines = [];
  for (; size >= 22; size -= 2) { g.font = font(size, 500); lines = wrap(g, said, WIDE - EDGE * 2); if (lines.length * size * 1.22 <= HIGH - 190 - side - 110) break; }
  const high = size * 1.22, top = 180 + (HIGH - 190 - side - 110 - lines.length * high) / 2 + size;
  g.direction = /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(said) ? 'rtl' : 'ltr'; g.textAlign = 'start';
  lines.forEach((l, i) => g.fillText(l, g.direction === 'rtl' ? WIDE - EDGE : EDGE, top + i * high));
  g.direction = 'ltr';

  let right = WIDE - EDGE;
  if (rows) { const n = rows.length + 8, took = Math.floor(side / n) * n; drawQr(g, rows, WIDE - EDGE - took, foot - took, side); right -= took + 48; }
  const lineOf = (t, y, px, color) => { let s = px; do g.font = font(s, 400); while (g.measureText(t).width > right - EDGE && (s -= 1) > 14); g.fillStyle = color; g.fillText(t, EDGE, y); };
  lineOf(T.cardWhen(when), foot - 92, 34, '#fff'); lineOf(T.cardKey(code), foot - 46, 28, '#a1a1a1'); lineOf(rows ? T.cardCheck : T.cardLink, foot, 28, '#a1a1a1');
  return c;
}
