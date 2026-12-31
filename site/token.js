// token.js: the moving picture on the $KABTO page. One trade, in dots: a small part goes to the launchpad, the rest is shared as the page says.
// What falls on the left builds a helmet, dot by dot; what falls in the middle burns; what falls on the right is a pile that is paid out.
// Someone who asked for less motion gets the finished picture. The numbers under it are text and work without the picture.
const box = document.querySelector('[data-trade]');
if (box) {
  const range = box.querySelector('input'), money = (n) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: n % 1 ? 2 : 0 });
  const parts = { trade: 1, fee: .02, pad: .003, ours: .017, infra: .0085, burn: .00425, team: .00425 };
  const tell = () => { const n = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000][range.value]; range.setAttribute('aria-valuetext', money(n)); for (const o of document.querySelectorAll('[data-part]')) o.textContent = money(n * parts[o.dataset.part]); speed = 60 + range.value * 16; };
  let speed = 60;
  range.addEventListener('input', tell); tell();

  const canvas = box.querySelector('canvas'), pen = canvas.getContext('2d'), still = matchMedia('(prefers-reduced-motion: reduce)');
  const ORDER = ['pad', 'infra', 'burn', 'infra', 'team', 'infra', 'burn', 'pad', 'infra', 'team', 'infra', 'burn', 'infra', 'team']; // 2 of 14 for the launchpad. Of the others 6, 3 and 3: half, a quarter, a quarter
  let W = 0, H = 0, C = 6, helmet = [], cells = [], built = 0, rest = 0, pile = 0, dots = [], embers = [], turn = 0, debt = 0, last = 0, seen = false, going = 0;
  const image = new Image(); image.src = 'assets/logo/kabto-small.webp';

  function measure() {
    const r = canvas.getBoundingClientRect(), k = Math.min(2, devicePixelRatio || 1); if (!r.width) return;
    W = r.width; H = r.height; canvas.width = W * k; canvas.height = H * k; pen.setTransform(k, 0, 0, k, 0, 0); C = W < 640 ? 4 : 7;
    if (!image.naturalWidth) return;
    // The helmet as cells: how bright each one is
    const w = Math.floor(Math.min(W * .44, H * .82) / C), h = Math.round(w * image.naturalHeight / image.naturalWidth), c = new OffscreenCanvas(w, h).getContext('2d'); c.drawImage(image, 0, 0, w, h);
    const px = c.getImageData(0, 0, w, h).data, left = Math.round((W * .25 - w * C / 2) / C) * C, top = Math.round((H - h * C - 4) / C) * C; helmet = [];
    for (let y = h - 1; y >= 0; y--) { const row = []; for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (px[i + 3] > 110) row.push({ x: left + x * C, y: top + y * C, light: .28 + .72 * (px[i] / 255) }); } for (let i = row.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [row[i], row[j]] = [row[j], row[i]]; } helmet.push(...row); }
    cells = helmet.map(() => 0); built = Math.floor(helmet.length * .3); dots = [];
  }
  const square = (x, y, s, a) => { pen.globalAlpha = a; pen.fillRect(Math.round(x), Math.round(y), s, s); };
  function send() {
    const to = ORDER[turn++ % ORDER.length], from = { x: W / 2 + (Math.random() - .5) * 26, y: -8 };
    const aim = to === 'infra' ? helmet[(built + dots.filter((d) => d.to === 'infra').length) % Math.max(1, helmet.length)] : to === 'burn' ? { x: W * .625 + (Math.random() - .5) * W * .11, y: H - 14 - Math.random() * 16 } : to === 'team' ? { x: W * .875 + (Math.floor(Math.random() * 12) - 6) * C, y: H - 10 - Math.floor(pile / 12) * C } : { x: W + 12, y: H * .13 + (Math.random() - .5) * 18 };
    if (aim) dots.push({ to, from, aim, t: 0, wait: .9 + Math.random() * .5, bend: (Math.random() - .5) * 26 });
  }
  function step(dt) {
    if (rest > 0) { rest -= dt; if (rest <= 0) { built = 0; cells.fill(0); } }
    debt += dt * speed * (rest > 0 ? .5 : 1); while (debt > 1) { debt--; send(); }
    for (const d of dots) d.t += dt / d.wait;
    dots = dots.filter((d) => {
      if (d.t < 1) return true;
      if (d.to === 'infra' && rest <= 0) for (let i = 0; i < 2 && built < helmet.length; i++) cells[built++] = 1;
      if (d.to === 'infra' && built >= helmet.length && rest <= 0) rest = 3.2;
      if (d.to === 'burn') for (let i = 0; i < 4; i++) embers.push({ x: d.aim.x, y: d.aim.y, up: 30 + Math.random() * 90, side: (Math.random() - .5) * 34, life: .7 + Math.random() * .9, age: 0 });
      if (d.to === 'team') pile = Math.min(12 * 14, pile + 1);
      return false;
    });
    for (const e of embers) { e.age += dt; e.y -= e.up * dt; e.x += e.side * dt + Math.sin(e.age * 9 + e.side) * .5; } embers = embers.filter((e) => e.age < e.life);
    pile = Math.max(0, pile - dt * speed * .14); for (let i = 0; i < built; i++) if (cells[i] > .0) cells[i] = Math.max(.001, cells[i] - dt * 2.2);
  }
  function draw(now) {
    pen.clearRect(0, 0, W, H); pen.fillStyle = '#f3f0ec';
    helmet.forEach((c, i) => { if (i < built) { const shine = rest > 0 ? Math.max(0, 1 - Math.abs((c.x + c.y * .5) / W * 2.4 - (3.2 - rest) * 1.1) * 5) : 0; square(c.x, c.y, C - 1, Math.min(1, c.light + cells[i] * .7 + shine * .6)); } else if ((c.x / C + c.y / C) % 2 === 0) square(c.x, c.y, C - 1, .07); });
    for (const d of dots) { const t = d.t < .5 ? 2 * d.t * d.t : 1 - (2 - 2 * d.t) ** 2 / 2, u = 1 - t, mx = d.to === 'pad' ? W * .62 : (d.from.x + d.aim.x) / 2 + d.bend, my = d.to === 'pad' ? H * .16 : H * .16; square(u * u * d.from.x + 2 * u * t * mx + t * t * d.aim.x, u * u * d.from.y + 2 * u * t * my + t * t * d.aim.y, C - 2, d.to === 'pad' ? .45 * (1 - t * .7) : .9); }
    for (const e of embers) { const l = 1 - e.age / e.life; square(e.x, e.y, Math.max(1, (C - 2) * l), l * (.5 + .5 * Math.random())); }
    for (let i = 0; i < 26; i++) { const x = W * .625 + (i - 13) * C * .9, h = 1 + Math.floor((1.4 + Math.sin(now / 130 + i * 1.7) + Math.sin(now / 83 + i * 2.9)) * (1 - Math.abs(i - 13) / 15) * 1.6); for (let k = 0; k < h; k++) square(Math.round(x / C) * C, H - 10 - k * C, C - 1, .5 - k * .09); }
    for (let i = 0; i < pile; i++) square(W * .875 + (i % 12 - 6) * C, H - 10 - Math.floor(i / 12) * C, C - 1, .62);
    pen.globalAlpha = 1;
  }
  function frame(now) { going = 0; if (!seen || document.hidden) return; const dt = Math.min(.05, (now - last) / 1000 || .016); last = now; step(dt); draw(now); going = requestAnimationFrame(frame); }
  const run = () => { if (!going && seen && W && !still.matches) { last = performance.now(); going = requestAnimationFrame(frame); } };
  const finished = () => { built = helmet.length; cells.fill(0); pile = 90; dots = []; embers = []; draw(400); };
  const ready = () => { measure(); if (still.matches) finished(); else run(); };
  if (image.complete) ready(); else image.onload = ready;
  let wide = 0; new ResizeObserver(([e]) => { if (Math.abs(e.contentRect.width - wide) > 1) { wide = e.contentRect.width; ready(); } }).observe(canvas);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); }).observe(canvas);
  document.addEventListener('visibilitychange', run); still.addEventListener('change', ready);
}
