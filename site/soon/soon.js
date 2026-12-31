// soon.js: the film once, then its last scene, which goes on: a planet at dawn in small squares, and the way to follow us.
import { NAMES, latest, mySystem } from '../download.js';
const $ = (id) => document.getElementById(id);
const film = $('film'), end = $('end'), sky = $('sky'), sound = $('sound'), again = $('again');
const still = matchMedia('(prefers-reduced-motion: reduce)');
if (location.pathname.endsWith('/soon/') && !/vercel\.app$|^localhost$/.test(location.hostname)) history.replaceState(null, '', '/');

/* ---------- the last scene: the same light as in the film ---------- */
const DOTS = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21];
const part = (v) => v - Math.floor(v), limit = (v) => Math.min(1, Math.max(0, v)), chance = (i) => part(Math.sin(i * 127.1 + 311.7) * 43758.5453);
const smooth = (t) => t * t * (3 - 2 * t);
function noise(a, b) {
  const i = Math.floor(a), j = Math.floor(b), u = smooth(a - i), v = smooth(b - j), r = (p, q) => chance(p * 57 + q * 131);
  return (r(i, j) * (1 - u) + r(i + 1, j) * u) * (1 - v) + (r(i, j + 1) * (1 - u) + r(i + 1, j + 1) * u) * v;
}
const cloud = (a, b) => noise(a, b) * 0.55 + noise(a * 2.1, b * 2.1) * 0.3 + noise(a * 4.3, b * 4.3) * 0.15;

const paper = sky.getContext('2d', { alpha: false });
let wide = 0, high = 0, picture = null, size = 1, left = 0, top = 0;
function fit() {
  const w = innerWidth, h = innerHeight, cover = w / h >= 1.4 && w / h <= 2.1, u = cover ? Math.max(w / 1920, h / 1080) : w / h < 1.4 ? Math.max(w / 1500, h / 1500) : h / 1080;
  document.body.style.setProperty('--u', `${Math.min(u, w / 780)}px`);
  size = 4 * u;
  wide = Math.ceil(w / size) + 1;
  high = Math.ceil(h / size) + 1;
  // Square number 0 of the film sits where the film has it, so nothing jumps when one becomes the other.
  left = w / 2 / size - 240;
  top = h / 2 / size - 135;
  sky.width = wide;
  sky.height = high;
  sky.style.width = `${wide * size}px`;
  sky.style.height = `${high * size}px`;
  sky.style.transform = `translate(${(part(left) - 1) * size}px, ${(part(top) - 1) * size}px)`;
  left = Math.floor(left) + 1;
  top = Math.floor(top) + 1;
  picture = paper.createImageData(wide, high);
}
function dawn(s) {
  const Q = 760, cy = 244 + Q, sun = 253 + 26 * Math.sin((s - 2.05) * 0.16), k = 0.9, F = 0.12, px = picture.data;
  for (let y = 0, o = 0; y < high; y++) {
    const j = y - top;
    for (let x = 0; x < wide; x++, o += 4) {
      const i = x - left, d = Math.hypot(i - 240, j - cy) - Q, side = Math.exp(-(((i - sun) / 190) ** 2));
      let v = 0;
      if (d < 0) { if (d > -70 && side > 0.004) v = (Math.exp(d / 3.2) * 0.95 * side + Math.exp(d / 26) * 0.3 * side * (0.55 + 0.9 * cloud(i / 26 + (s + 3) * 0.25, j / 9 + 3))) * k; }
      else {
        if (side > 0.004 && d < 190) {
          const ray = 0.75 + 0.5 * noise(Math.atan2(i - sun, cy - j) * 46 + (s + 3) * 0.6, 2);
          v = (Math.exp(-d / 5) * 1.1 + Math.exp(-d / (12 + 18 * F)) * 0.62 * ray + Math.exp(-d / 95) * 0.24 * ray * F) * side * k;
        }
        const f = part(Math.sin(i * 127.1 + j * 311.7) * 43758.5453);
        if (f > 0.9972) v += 0.35 + 0.6 * Math.abs(Math.sin((s + 3) * 3 + i));
      }
      const lit = limit(v) > (DOTS[(j & 7) * 8 + (i & 7)] + 0.5) / 64;
      px[o] = lit ? 243 : 17;
      px[o + 1] = lit ? 240 : 15;
      px[o + 2] = lit ? 236 : 14;
      px[o + 3] = 255;
    }
  }
  paper.putImageData(picture, 0, 0);
}
let from = 0, last = 0;
function go(now) {
  if (end.hidden || document.hidden) return;
  if (now - last > 80) { last = now; dawn(2.05 + (now - from) / 1000); }
  if (!still.matches) requestAnimationFrame(go);
}
function finish() {
  if (!end.hidden) return;
  fit();
  from = performance.now();
  dawn(2.05);
  end.hidden = false;
  film.pause();
  sound.hidden = true;
  again.hidden = false;
  requestAnimationFrame(go);
}
fit();
addEventListener('resize', () => { fit(); if (!end.hidden) dawn(2.05 + (performance.now() - from) / 1000); });
document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (!end.hidden) requestAnimationFrame(go); else if (!film.ended) start(); });

/* ---------- the film ---------- */
// On a tall screen the bars above and below take the colour of the edge of the film, ten times a second.
const EDGE = [19, 12, 9, 8, 8, 8, 8, 8, 8, 8, 8, 8, 221, 221, 221, 221, 222, 222, 223, 223, 224, 224, 229, 237, 237, 237, 237, 110, 58, 52, 56, 58, 53, 56, 50, 52, 47, 10, 9, 9, 9, 10, 10, 194, 192, 198, 196, 183, 11, 11, 11, 11, 11, 11, 20, 20, 20, 20, 20, 20, 229, 230, 230, 230, 230, 123, 123, 123, 123, 122, 122, 122, 122, 44, 45, 45, 44, 44, 93, 92, 93, 92, 91, 92, 181, 183, 183, 183, 182, 25, 26, 27, 28, 28, 29, 29, 29, 29, 28, 29, 29, 29, 29, 29, 29, 28, 29, 28, 28, 29];
let was = -1;
function edge() {
  if (!end.hidden) return;
  const now = EDGE[Math.min(EDGE.length - 1, Math.floor(film.currentTime * 10))] ?? 8;
  if (now !== was) { was = now; document.body.style.backgroundColor = `rgb(${now} ${Math.round(now * 0.98)} ${Math.round(now * 0.955)})`; }
  requestAnimationFrame(edge);
}
const start = () => film.play().catch((e) => { if (e.name === 'NotAllowedError') finish(); }); // a phone that saves power starts no film: straight to the end
function replay(loud) {
  end.hidden = true;
  again.hidden = true;
  sound.hidden = loud;
  film.muted = !loud;
  film.currentTime = 0;
  start();
  edge();
}
film.onended = finish;
setTimeout(() => { if (!film.currentTime) finish(); }, 12_000); // a very slow line: do not keep anyone waiting
film.lastElementChild.onerror = finish; // none of the files plays here
sound.onclick = () => replay(true); // from the start, so that nothing of it is missed
again.onclick = () => replay(true);
if (still.matches) finish(); else { start(); edge(); }

// The download shows up by itself on the day a version is published.
const release = await latest(), mine = mySystem(), file = release?.files[mine]?.[0];
if (file) { $('get').href = file.url; $('get').textContent = `Download for ${NAMES[mine]}`; $('get').hidden = false; }
