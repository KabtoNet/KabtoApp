// game-rules.js: what happens in a game, and nothing about how it looks: no page, no graphics, no clock of its own.
// A game is a small list of choices (see games.js). makeWorld gives a world; tick moves it by one step; draw says what stands where.
// The same code runs on the page, in a saved game file and in the tests, where bot() plays.
// x goes right, y goes up, and "far away" is -z. A thing looks towards +z when its yaw is 0.

export const STEP = 1 / 60;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const near = (a, b, r) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2 < r * r;
const between = (a, b) => b - a - TAU * Math.round((b - a) / TAU); // the short way from one direction to another
const turnTo = (a, b, most) => a + clamp(between(a, b), -most, most);

/** The same seed gives the same numbers. */
export function dice(seed) {
  let a = (seed >>> 0) + 0x9e3779b9;
  const f = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.of = (list) => list[Math.floor(f() * list.length)];
  f.from = (lo, hi) => lo + (hi - lo) * f();
  return f;
}

/** What a player presses. x and y go from -1 to 1. act and dash are true in the step they were pressed. */
export const noInput = () => ({ x: 0, y: 0, act: false, hold: false, pick: -1, tap: null, kind: 0, go: false });

class World {
  constructor(game, sizes) {
    this.g = game;
    this.sizes = sizes;
    this.r = dice(game.seed);
    this.t = 0;
    this.state = 'play'; // play, choose, won, lost
    this.score = 0;
    this.count = 0;      // prizes
    this.life = this.most = game.hero.life;
    this.safe = 0;       // seconds without harm after a hit
    this.events = [];
    this.gone = [];
    this.shots = [];
    this.theirs = [];
    this.foes = [];
    this.solids = [];
    this.scenery = [];
    this.boss = null;
    this.message = '';
    this.start();
  }
  start() {}
  say(name, o = null, more = {}) { this.events.push({ name, x: o?.x ?? 0, y: o?.y ?? 0, z: o?.z ?? 0, ...more }); }
  /** The scale that gives a thing a height or a length. */
  fit(key, tall) { const s = this.sizes[key]; return tall / Math.max(s.h, s.w * 1.5, s.d * 1.5); }
  hurt(by = 1, from = null) {
    if (this.safe > 0 || this.state !== 'play') return false;
    this.life -= by;
    this.safe = 1.3;
    this.say('hurt', this.hero, { from });
    if (this.life <= 0) this.end(false);
    return true;
  }
  end(won, text = '') { if (this.state === 'won' || this.state === 'lost') return; this.state = won ? 'won' : 'lost'; this.result = text; this.say(won ? 'won' : 'lost', this.hero); }
  prize(o, points = 10) { this.count++; this.score += points; this.say('prize', o); }
  drop(o, key, k) { this.gone.push({ key, x: o.x, y: o.y ?? 0, z: o.z, yaw: o.yaw ?? 0, k, t: 0 }); }

  tick(dt, input) {
    if (this.state !== 'play') { if (this.state === 'choose') this.chosen(input); return; }
    this.t += dt;
    this.safe = Math.max(0, this.safe - dt);
    for (const o of this.gone) o.t += dt;
    if (this.gone.length && this.gone[0].t > 0.35) this.gone = this.gone.filter((o) => o.t < 0.35);
    if (this.g.seconds && this.clock !== undefined) { this.clock -= dt; if (this.clock <= 0) { this.clock = 0; this.timeUp(); if (this.state !== 'play') return; } }
    this.move(dt, input);
  }
  timeUp() { this.end(false, 'time'); }
  chosen() {}

  /** Things that stand around: they are only for the eye, or in the way when r is set. */
  prop(x, z, solid = false, tall = 0, list = this.g.props) {
    if (!list.length) return null;
    const p = this.r.of(list), s = this.sizes[p.key], k = (tall || clamp(Math.max(s.h, s.w) * 1.5, 1, 4.2) * p.size) / Math.max(s.h, s.w * 1.5, s.d * 1.5) * this.r.from(0.85, 1.2);
    const o = { key: p.key, x, y: 0, z, yaw: this.r() * TAU, k, r: solid ? Math.min(1.3, Math.max(s.w, s.d) * k * (s.h > s.w * 2.4 ? 0.45 : 0.85)) : 0 };
    this.scenery.push(o);
    if (solid) this.solids.push(o);
    return o;
  }
  out(o, r) { // out of what is in the way
    for (const s of this.solids) { const dx = o.x - s.x, dz = o.z - s.z, d = Math.hypot(dx, dz), m = r + s.r; if (d < m && d > 1e-5) { o.x = s.x + (dx / d) * m; o.z = s.z + (dz / d) * m; } }
  }

  /* ---------- the hero of the games seen from above ---------- */

  walker(x = 0, z = 0) {
    const h = this.g.hero, k = this.fit(h.key, 1.5 * h.size);
    this.hero = { x, y: 0, z, vx: 0, vz: 0, yaw: Math.PI, walk: 0, k, r: 0.42 * h.size, dash: 0, rest: 0 };
    this.arm = { rate: h.weapon === 'sword' ? 0.55 : 0.5, power: 1, more: 0, reach: h.weapon === 'sword' ? 2.3 : 9.5, pierce: 0, orbit: 0, pull: 2.4, speed: 6.2 * h.speed, wait: 0.4, swing: 0, side: 1 };
  }
  walk(dt, input) {
    const h = this.hero, a = this.arm, n = Math.max(1, Math.hypot(input.x, input.y));
    let wx = (input.x / n) * a.speed, wz = (-input.y / n) * a.speed;
    h.rest = Math.max(0, h.rest - dt);
    if (input.act && this.g.hero.dash && h.rest <= 0 && this.g.kind !== 'defend') { h.dash = 0.2; h.rest = 1.5; this.safe = Math.max(this.safe, 0.32); const l = Math.hypot(wx, wz); h.dx = l > 0.5 ? wx / l : Math.sin(h.yaw); h.dz = l > 0.5 ? wz / l : Math.cos(h.yaw); this.say('dash', h); }
    if (h.dash > 0) { h.dash -= dt; wx = h.dx * a.speed * 3.4; wz = h.dz * a.speed * 3.4; h.vx = wx; h.vz = wz; }
    const f = 1 - Math.exp(-dt * 14);
    h.vx += (wx - h.vx) * f; h.vz += (wz - h.vz) * f;
    h.x += h.vx * dt; h.z += h.vz * dt;
    const v = Math.hypot(h.vx, h.vz);
    if (v > 0.4) h.yaw = turnTo(h.yaw, Math.atan2(h.vx, h.vz), dt * 14);
    h.walk += v * dt; h.go = Math.min(1, v / 4);
    this.out(h, h.r);
  }
  /** The weapon works by itself: it takes the closest one. */
  attack(dt) {
    const h = this.hero, a = this.arm, w = this.g.hero.weapon;
    a.swing = Math.max(0, a.swing - dt * 3.6);
    if (w === 'none') return;
    a.wait -= dt;
    let to = null, best = a.reach ** 2;
    for (const f of this.foes) { if (f.born > 0) continue; const d = (f.x - h.x) ** 2 + (f.z - h.z) ** 2 - f.r ** 2; if (d < best && (!this.sees || this.sees(h, f))) { best = d; to = f; } }
    h.aim = to;
    if (to && a.wait <= 0) {
      a.wait = a.rate;
      const yaw = Math.atan2(to.x - h.x, to.z - h.z);
      if (w === 'sword') {
        a.swing = 1; a.side = -a.side; a.yaw = yaw;
        this.say('swing', h);
        for (const f of [...this.foes]) { if (f.born > 0 || !near(f, h, a.reach + f.r)) continue; const d = Math.abs(between(yaw, Math.atan2(f.x - h.x, f.z - h.z))); if (d < 1.35 + a.more * 0.4) this.harm(f, a.power * 1.6, h); }
      } else {
        this.say('shot', h);
        for (let i = -a.more; i <= a.more; i++) { const y = yaw + i * 0.16; this.shots.push({ x: h.x + Math.sin(y) * 0.6, y: 0.8 * this.g.hero.size, z: h.z + Math.cos(y) * 0.6, vx: Math.sin(y) * 17, vz: Math.cos(y) * 17, left: 1, power: a.power, pierce: a.pierce, hit: new Set() }); }
      }
    }
    for (const s of this.shots) {
      s.x += s.vx * dt; s.z += s.vz * dt; s.left -= dt;
      if (this.blocked?.(s.x, s.z)) s.left = 0;
      for (const o of this.solids) if (o.r && near(o, s, o.r)) s.left = 0;
      for (const f of [...this.foes]) if (s.left > 0 && f.born <= 0 && !s.hit.has(f) && near(f, s, f.r + 0.25)) { s.hit.add(f); if (s.pierce-- <= 0) s.left = 0; this.harm(f, s.power, s); }
    }
    this.shots = this.shots.filter((s) => s.left > 0);
    for (let i = 0; i < a.orbit; i++) { const y = this.t * 3.2 + (i / a.orbit) * TAU, o = { x: h.x + Math.sin(y) * 2.1, z: h.z + Math.cos(y) * 2.1 }; for (const f of [...this.foes]) if (f.born <= 0 && (f.cut ?? 0) < this.t && near(f, o, f.r + 0.4)) { f.cut = this.t + 0.4; this.harm(f, a.power * 0.8, o); } }
  }
  harm(f, by, from) {
    f.life -= by; f.flash = 1;
    const dx = f.x - from.x, dz = f.z - from.z, d = Math.hypot(dx, dz) || 1, push = f === this.boss ? 0.5 : 3.2 / f.size;
    f.px = (f.px ?? 0) + (dx / d) * push; f.pz = (f.pz ?? 0) + (dz / d) * push;
    this.say('hit', f);
    if (f.life <= 0) this.kill(f);
  }
  kill(f) {
    this.foes = this.foes.filter((o) => o !== f);
    // One after the other counts more: 1, 1, 2, 2, 3 ... up to five times.
    this.row = this.t - (this.rowAt ?? -9) < 2 ? (this.row ?? 0) + 1 : 1; this.rowAt = this.t;
    this.score += f === this.boss ? 250 : 10 * this.times();
    this.drop(f, f.key, f.k);
    this.say(f === this.boss ? 'bigpop' : 'pop', f, { size: f.size });
    if (f === this.boss) { this.boss = null; this.bossDead = true; }
    this.killed?.(f);
  }

  times() { return this.t - (this.rowAt ?? -9) < 2 ? Math.min(5, 1 + Math.floor((this.row ?? 0) / 3)) : 1; }

  foe(kind, x, z, tough = 1) {
    const hard = this.g.hard, k = this.fit(kind.key, 1.35 * kind.size);
    return { key: kind.key, way: kind.way, x, y: 0, z, yaw: 0, k, r: 0.42 * kind.size, size: kind.size, life: kind.life * tough, speed: 2.9 * kind.speed * (0.8 + 0.2 * hard) * this.r.from(0.9, 1.1), born: 0.5, flash: 0, walk: this.r() * 9, t: this.r() * 3, go: 1 };
  }
  bossFoe(x, z) {
    const b = this.g.boss, k = this.fit(b.key, 3.4 * b.size);
    const f = { key: b.key, way: 'boss', x, y: 0, z, yaw: 0, k, r: 1.15 * b.size, size: 3, life: b.life, speed: 2.3 * (0.85 + 0.15 * this.g.hard), born: 1.4, flash: 0, walk: 0, t: 0, go: 1, all: b.life };
    this.boss = f; this.foes.push(f); this.say('boss', f);
    return f;
  }
  spit(f, yaw, speed = 6.5, r = 0.3) { this.theirs.push({ x: f.x + Math.sin(yaw) * f.r, y: 0.75 + (f === this.boss ? 0.5 : 0), z: f.z + Math.cos(yaw) * f.r, vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed, left: 4, r }); }

  /** One foe goes after the hero, each in its way. A foe that will jump or shoot stops first, so that you see it coming. */
  hunt(f, dt, to = this.hero) {
    f.t += dt; f.flash = Math.max(0, f.flash - dt * 6);
    if (f.born > 0) { f.born -= dt; return; }
    const dx = to.x - f.x, dz = to.z - f.z, d = Math.hypot(dx, dz) || 1;
    let yaw = Math.atan2(dx, dz), v = f.speed;
    if (f.stun > 0) { f.stun -= dt; v = 0; }
    if (f.way === 'jump') {
      if (f.leap > 0) { f.leap -= dt; v = f.speed * 3.3; yaw = f.to; }
      else if (f.warn > 0) { f.warn -= dt; v = 0; if (f.warn <= 0) { f.leap = 0.42; f.to = yaw; this.say('leap', f); } }
      else if (d < 5.2 && f.t > 2.2) { f.warn = 0.55; f.t = 0; }
    } else if (f.way === 'shoot') {
      if (f.warn > 0) { f.warn -= dt; v = 0; if (f.warn <= 0) { this.spit(f, yaw); this.say('spit', f); } } else if (d < 9 && f.t > 2.6) { f.warn = 0.5; f.t = 0; } else if (d < 6) v = d < 4.5 ? -f.speed * 0.6 : 0;
    } else if (f.way === 'wave') yaw += Math.sin(f.t * 4) * 0.9;
    else if (f.way === 'boss') {
      const low = f.life < f.all / 2;
      if (f.leap > 0) { f.leap -= dt; v = 11; yaw = f.to; if (f.leap <= 0) this.say('thud', f); }
      else if (f.warn > 0) {
        f.warn -= dt; v = 0;
        if (f.warn <= 0) {
          if (f.next === 'ring') { const n = low ? 16 : 11, a0 = this.r() * TAU; for (let i = 0; i < n; i++) this.spit(f, a0 + (i / n) * TAU, 5.2, 0.38); this.say('spit', f); }
          else if (f.next === 'three') { for (let i = -1; i <= 1; i++) this.spit(f, yaw + i * 0.28, 7.5, 0.36); this.say('spit', f); }
          else { f.leap = 0.62; f.to = yaw; this.say('leap', f); }
        }
      } else if (f.t > (low ? 1.9 : 2.7)) { f.t = 0; f.warn = 0.75; f.next = this.r.of(low ? ['ring', 'three', 'leap'] : ['three', 'leap', 'ring']); }
    }
    f.px = (f.px ?? 0) * Math.exp(-dt * 9); f.pz = (f.pz ?? 0) * Math.exp(-dt * 9);
    f.x += (Math.sin(yaw) * v + f.px) * dt; f.z += (Math.cos(yaw) * v + f.pz) * dt;
    f.go = Math.min(1, Math.abs(v) / 2); f.walk += Math.abs(v) * dt;
    f.yaw = turnTo(f.yaw, f.leap > 0 ? f.to : Math.atan2(dx, dz), dt * 9);
    const x = f.x, z = f.z; this.out(f, f.r);
    // Something is in the way: around it, always on the same side.
    if (v > 0 && (f.x - x) ** 2 + (f.z - z) ** 2 > (v * dt * 0.5) ** 2) { f.around = 0.5; f.hand ??= this.r() < 0.5 ? 1 : -1; }
    if (f.around > 0) { f.around -= dt; const y = yaw + f.hand * 1.25; f.x += Math.sin(y) * v * dt * 1.2; f.z += Math.cos(y) * v * dt * 1.2; }
  }
  apart() { // they do not stand in each other
    const a = this.foes;
    for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) {
      const dx = a[i].x - a[j].x, dz = a[i].z - a[j].z, m = a[i].r + a[j].r, d2 = dx * dx + dz * dz;
      if (d2 < m * m && d2 > 1e-6) { const d = Math.sqrt(d2), p = ((m - d) / d) * 0.5, w = a[i] === this.boss ? 0 : a[j] === this.boss ? 1 : 0.5; a[i].x += dx * p * w * 2; a[i].z += dz * p * w * 2; a[j].x -= dx * p * (1 - w) * 2; a[j].z -= dz * p * (1 - w) * 2; }
    }
  }
  bullets(dt) {
    for (const s of this.theirs) { s.x += s.vx * dt; s.z += s.vz * dt; s.left -= dt; if (this.blocked?.(s.x, s.z)) s.left = 0; for (const o of this.solids) if (o.r && near(o, s, o.r)) s.left = 0; if (s.left > 0 && near(s, this.hero, this.hero.r + s.r * 0.8)) { if (this.hero.dash <= 0) { this.hurt(1, s); s.left = 0; } } }
    this.theirs = this.theirs.filter((s) => s.left > 0);
  }

  /* ---------- what is seen ---------- */

  drawHero(add, more = {}) {
    const h = this.hero;
    if (this.state !== 'lost' && this.safe > 0 && h.dash <= 0 && Math.sin(this.t * 38) > 0.2) return;
    add(this.g.hero.key, h.x, h.y, h.z, { yaw: h.yaw, k: h.k, walk: h.walk, go: h.go ?? 0, flash: this.safe > 1.15 ? 1 : 0, t: this.t, ...more });
  }
  drawFoe(add, f) {
    const grow = f.born > 0 ? 1 - f.born / (f === this.boss ? 1.4 : 0.5) : 1, warn = f.warn > 0 ? 1 : 0;
    add(f.key, f.x, f.y, f.z, { yaw: f.yaw, k: f.k * (0.2 + 0.8 * grow), walk: f.walk, go: f.go, flash: Math.max(f.flash, warn * (0.35 + 0.35 * Math.sin(this.t * 26))), sq: warn ? 0.82 : 1, t: this.t + f.walk, tint: f.cold > 0 ? '#7fc4ff' : null, mix: f.cold > 0 ? 0.45 : 0 });
  }
  drawArms(add) {
    const h = this.hero, a = this.arm, w = this.g.hero.weapon;
    for (const s of this.shots) add('*ball', s.x, s.y, s.z, { k: 0.2, tint: '#ffd25a', mix: 1, glow: 1.6 });
    for (const s of this.theirs) add('*ball', s.x, s.y, s.z, { k: s.r, tint: '#ff5a3c', mix: 1, glow: 1.5 });
    if (w === 'sword' && a.swing > 0) for (let i = 0; i < 9; i++) { const q = (1 - a.swing) * 2.7 - 1.35 - i * 0.09; if (q < -1.35) break; const y = a.yaw + q * a.side; add('*ball', h.x + Math.sin(y) * a.reach * 0.8, 0.8, h.z + Math.cos(y) * a.reach * 0.8, { k: 0.3 - i * 0.025, tint: '#f4f1ea', mix: 1, glow: 1.2 }); }
    for (let i = 0; i < a.orbit; i++) { const y = this.t * 3.2 + (i / a.orbit) * TAU; add('*gem', h.x + Math.sin(y) * 2.1, 0.8, h.z + Math.cos(y) * 2.1, { k: 0.42, yaw: this.t * 6, tint: '#7fe0ff', mix: 0.8, glow: 0.7 }); }
  }
  drawRest(add) {
    for (const o of this.gone) add(o.key, o.x, o.y + o.t * 1.5, o.z, { yaw: o.yaw + o.t * 9, k: o.k * (1 - o.t / 0.35), flash: 0.8 });
    for (const o of this.scenery) add(o.key, o.x, o.y, o.z, { yaw: o.yaw, k: o.k, still: true });
  }
  /** An arrow on the ground from the hero to what matters now. */
  arrow(add, to) { const h = this.hero; if (!to || near(to, h, 4)) return; const y = Math.atan2(to.x - h.x, to.z - h.z); add('*arrow', h.x + Math.sin(y) * 1.5, 0.12, h.z + Math.cos(y) * 1.5, { yaw: y, k: 0.42, tint: '#f4f1ea', mix: 1, glow: 0.6 }); }
  camera() { const h = this.hero, top = this.g.view === 'top'; return { eye: [h.x, top ? 18 : 8.8, h.z + (top ? 5 : 7.7)], at: [h.x, 0.4, h.z - (top ? 0 : 0.6)], fov: 45 }; }
  land() { return null; }
  bars() { return []; }
  bot() { return noInput(); }
}

/* ---------- waves of foes ---------- */

export const UPGRADES = ['rate', 'power', 'more', 'speed', 'life', 'pull', 'orbit', 'pierce'];
class Fight extends World {
  start() {
    this.R = 19;
    this.walker(0, 0);
    this.wave = 0; this.queue = []; this.wait = 1.1; this.gems = []; this.level = 1; this.xp = 0; this.need = 5;
    this.clock = this.g.seconds || undefined;
    for (let i = 0; i < 9; i++) { const a = this.r() * TAU, d = this.r.from(6, 16); this.prop(Math.sin(a) * d, Math.cos(a) * d, true); }
    for (let i = 0; i < 46; i++) { const a = (i / 46) * TAU + this.r() * 0.1, d = this.r.from(21, 33); this.prop(Math.sin(a) * d, Math.cos(a) * d); }
  }
  nextWave() {
    this.wave++;
    const { g } = this, last = this.wave === g.rounds, n = Math.round((5 + this.wave * 3.2) * g.hard * g.crowd * (last && g.boss ? 0.6 : 1));
    // Every wave brings a new kind, until all are there.
    const kinds = g.foes.slice(0, Math.max(1, Math.ceil((this.wave / g.rounds) * g.foes.length * 1.4)));
    this.queue = kinds.length ? Array.from({ length: Math.min(70, n) }, () => this.r.of(kinds)) : [];
    this.every = Math.max(0.14, 0.75 - this.wave * 0.07);
    this.said = 2.2;
    this.say('wave');
    if (last && g.boss) { const a = this.r() * TAU; this.bossFoe(Math.sin(a) * 13, Math.cos(a) * 13); }
  }
  move(dt, input) {
    const h = this.hero;
    this.said = Math.max(0, (this.said ?? 0) - dt);
    this.walk(dt, input);
    const far = Math.hypot(h.x, h.z);
    if (far > this.R) { h.x *= this.R / far; h.z *= this.R / far; }
    // The next wave does not wait for the last one or two.
    if (!this.queue.length && this.foes.length <= (this.wave && this.wave < this.g.rounds ? 2 : 0)) {
      if (this.wave >= this.g.rounds) { if (this.wave) { this.end(true); return; } }
      this.wait -= dt;
      if (this.wait <= 0) { this.wait = 1.2; this.nextWave(); }
    }
    this.next = (this.next ?? 0) - dt;
    if (this.queue.length && this.next <= 0 && this.foes.length < 60) {
      this.next = this.every;
      let a, x, z, i = 0;
      do { a = this.r() * TAU; const d = this.r.from(11, this.R); x = Math.sin(a) * d; z = Math.cos(a) * d; } while (Math.hypot(x - h.x, z - h.z) < 8 && i++ < 12);
      this.foes.push(this.foe(this.queue.pop(), x, z, 1 + (this.wave - 1) * 0.22 * this.g.hard));
    }
    for (const f of this.foes) { this.hunt(f, dt); if (f.born <= 0 && h.dash <= 0 && near(f, h, f.r + h.r * 0.8)) this.hurt(1, f); }
    this.apart(); this.attack(dt); this.bullets(dt);
    for (const o of this.gems) {
      const dx = h.x - o.x, dz = h.z - o.z, d = Math.hypot(dx, dz);
      if (d < this.arm.pull || o.come) { o.come = true; const v = 13 * dt; o.x += (dx / d) * v; o.z += (dz / d) * v; }
      if (d < 0.75) { o.got = true; if (o.key === 'heart') { this.life = Math.min(this.most, this.life + 1); this.say('heart', o); } else { this.prize(o, 5); this.xp++; } }
    }
    this.gems = this.gems.filter((o) => !o.got);
    if (this.xp >= this.need && this.state === 'play') {
      this.xp -= this.need; this.level++; this.need = Math.round(this.need * 1.32 + 2);
      const can = UPGRADES.filter((u) => (this.g.hero.weapon === 'sword' ? u !== 'pierce' : true) && (u !== 'more' || this.arm.more < 3) && (u !== 'orbit' || this.arm.orbit < 4) && (this.g.hero.weapon !== 'none' || ['speed', 'life', 'pull', 'orbit'].includes(u)));
      this.choices = [];
      while (this.choices.length < 3) { const u = this.r.of(can); if (!this.choices.includes(u)) this.choices.push(u); }
      this.state = 'choose'; this.say('level', h);
    }
  }
  chosen(input) {
    if (input.pick < 0 || input.pick > 2) return;
    const a = this.arm, u = this.choices[input.pick];
    if (u === 'rate') a.rate *= 0.76; if (u === 'power') a.power += 0.6; if (u === 'more') a.more++; if (u === 'speed') a.speed *= 1.13;
    if (u === 'life') { this.most++; this.life = Math.min(this.most, this.life + 2); } if (u === 'pull') { a.pull *= 1.7; a.reach *= 1.15; } if (u === 'orbit') a.orbit++; if (u === 'pierce') a.pierce++;
    this.state = 'play'; this.safe = Math.max(this.safe, 0.8); this.say('pick', this.hero);
  }
  killed(f) {
    if (f.size === 3 && this.bossDead) return;
    const p = this.g.prizes.length ? this.r.of(this.g.prizes) : null;
    // Who is hurt finds a heart now and then.
    if (this.life < this.most && this.r() < (this.life < 2 ? 0.14 : 0.05)) { this.gems.push({ key: 'heart', x: f.x, y: 0, z: f.z }); return; }
    this.gems.push({ key: p?.key ?? '*gem', x: f.x, y: 0, z: f.z });
  }
  draw(add) {
    this.drawHero(add); for (const f of this.foes) this.drawFoe(add, f); this.drawArms(add); this.drawRest(add);
    for (const o of this.gems) add(o.key, o.x, 0.25 + Math.sin(this.t * 4 + o.x) * 0.08, o.z, { yaw: this.t * 2.5 + o.x, k: o.key === '*gem' ? 0.5 : this.fit(o.key, 0.7), ...(o.key === '*gem' ? { tint: '#6fe0a8', mix: 0.9, glow: 0.5 } : { glow: 0.12 }) });
    if (this.foes.length === 1 && this.foes[0] !== this.boss) this.arrow(add, this.foes[0]);
    // Where the arena ends.
    for (let i = 0; i < 44; i++) { const a = (i / 44) * TAU, q = this.R + 0.75; if (i % 2) add('*box', Math.sin(a) * q, 0.16, Math.cos(a) * q, { yaw: a, kx: 2.3, ky: 0.32, kz: 0.34, tint: this.g.wall, mix: 1, still: true }); else add('*box', Math.sin(a) * q, 0.35, Math.cos(a) * q, { yaw: a, kx: 0.42, ky: 0.7, kz: 0.42, tint: this.g.top, mix: 1, still: true }); }
  }
  hud() { return { goal: ['wave', Math.max(1, this.wave), this.g.rounds], big: this.said > 0 ? ['wave', this.wave] : null, xp: this.xp / this.need, times: this.times() }; }
  bot() {
    const h = this.hero, i = noInput();
    if (this.state === 'choose') { i.pick = Math.max(0, ['more', 'rate', 'orbit', 'power', 'life'].map((u) => this.choices.indexOf(u)).find((n) => n >= 0) ?? 0); return i; }
    let x = -h.x * 0.03, z = -h.z * 0.03;
    const edge = Math.hypot(h.x, h.z); if (edge > 13) { x -= (h.x / edge) * (edge - 13) * 0.35; z -= (h.z / edge) * (edge - 13) * 0.35; }
    let close = 99;
    for (const f of [...this.foes, ...this.theirs.map((s) => ({ x: s.x + s.vx * 0.25, z: s.z + s.vz * 0.25, r: 0.3 }))]) { const dx = h.x - f.x, dz = h.z - f.z, d = Math.max(0.3, Math.hypot(dx, dz) - f.r); close = Math.min(close, d); const w = (this.g.hero.weapon === 'sword' ? 3.2 : 9) / (d * d); if (d < 6) { x += (dx / d) * w; z += (dz / d) * w; if (d < 3) { x += (-dz / d) * w * 0.5; z += (dx / d) * w * 0.5; } } }
    for (const o of this.gems) { const dx = o.x - h.x, dz = o.z - h.z, d = Math.hypot(dx, dz); if (d < 9) { x += (dx / d) * 0.5 / (0.6 + d * 0.2); z += (dz / d) * 0.5 / (0.6 + d * 0.2); } }
    if (this.g.hero.weapon === 'shot' && this.foes.length < 4 && this.foes.length && close > 9 && !this.queue.length) { const f = this.foes[0]; x += (f.x - h.x) * 0.08; z += (f.z - h.z) * 0.08; }
    if (this.g.hero.weapon === 'sword' && this.foes.length) { // close enough to hit, then a step back
      const f = this.foes.reduce((a, b) => (near(a, h, Math.hypot(b.x - h.x, b.z - h.z) - b.r + a.r) ? a : b)), dx = f.x - h.x, dz = f.z - h.z, d = Math.hypot(dx, dz) || 1, gap = d - f.r, go = f.leap > 0 || (f.warn > 0 && f.way === 'jump') || gap < 0.75 ? -2.2 : gap > this.arm.reach * 0.8 ? 1.6 : this.arm.wait > 0.2 ? -0.9 : 0.4;
      x = x * 0.35 + (dx / d) * go; z = z * 0.35 + (dz / d) * go;
      for (const s of this.theirs) { const px = h.x - s.x, pz = h.z - s.z, q = Math.hypot(px, pz); if (q < 3.5 && px * s.vx + pz * s.vz > 0) { const side = px * s.vz - pz * s.vx > 0 ? 1 : -1; x += (s.vz / 6) * side * 1.6; z -= (s.vx / 6) * side * 1.6; } }
    }
    const n = Math.hypot(x, z) || 1; i.x = x / n; i.y = -z / n; i.act = close < 1.1 && h.rest <= 0;
    return i;
  }
}

/* ---------- find everything, then the way out ---------- */

class Quest extends World {
  start() { this.stage = 0; this.arm = null; this.nextStage(); }
  nextStage() {
    this.stage++;
    const { g, r } = this, n = this.n = g.maze ? 11 + 2 * Math.min(4, this.stage) : 13 + 2 * Math.min(4, this.stage), c = this.c = g.maze ? 2.5 : 2.3;
    this.half = (n * c) / 2;
    this.wall = new Uint8Array(n * n); this.solids = []; this.scenery = []; this.foes = []; this.shots = []; this.theirs = []; this.boss = null;
    const at = (x, z) => z * n + x;
    if (g.maze) {
      this.wall.fill(1);
      const go = [[1, 1]]; this.wall[at(1, 1)] = 0;
      while (go.length) {
        const [x, z] = go.at(-1), to = [[2, 0], [-2, 0], [0, 2], [0, -2]].filter(([a, b]) => x + a > 0 && z + b > 0 && x + a < n - 1 && z + b < n - 1 && this.wall[at(x + a, z + b)]);
        if (!to.length) { go.pop(); continue; }
        const [a, b] = r.of(to); this.wall[at(x + a / 2, z + b / 2)] = 0; this.wall[at(x + a, z + b)] = 0; go.push([x + a, z + b]);
      }
      // A few more openings: with only one way, a guard in it would end the game.
      for (let i = 0; i < n * 1.6; i++) { const x = 1 + Math.floor(r() * (n - 2)), z = 1 + Math.floor(r() * (n - 2)); if ((x + z) % 2) this.wall[at(x, z)] = 0; }
    } else for (let i = 0; i < n * n * 0.17; i++) this.wall[Math.floor(r() * n * n)] = 1;
    const s = g.maze ? [1, 1] : [n >> 1, n - 2];
    this.wall[at(...s)] = 0; if (!g.maze) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) this.wall[at(s[0] + a, clamp(s[1] + b, 0, n - 1))] = 0;
    this.home = this.mid(...s);
    const far = this.steps(this.home), free = [...far.keys()].filter((i) => far[i] < 999 && far[i] > 3).sort((a, b) => far[b] - far[a]);
    for (let i = 0; i < n * n; i++) if (!this.wall[i] && far[i] >= 999) this.wall[i] = 1;
    const pick = (list) => list.splice(Math.floor(r() * list.length), 1)[0];
    this.door = { ...this.mid(free[0] % n, Math.floor(free[0] / n)), open: 0 }; free.shift();
    const count = Math.min(free.length - 8, Math.round(g.count * (0.8 + 0.2 * this.stage)));
    this.prizes = Array.from({ length: Math.max(3, count) }, () => { const i = pick(free); return { key: r.of(g.prizes).key, ...this.mid(i % n, Math.floor(i / n)) }; });
    this.all = this.prizes.length;
    if (!g.maze) for (let i = 0; i < n * n; i++) if (this.wall[i]) { const p = this.mid(i % n, Math.floor(i / n)); this.prop(p.x, p.z, false, r.from(1.9, 2.6)); }
    for (let i = 0; i < 60; i++) { const a = r() * TAU, d = this.half * 1.15 + r() * 12; const x = Math.sin(a) * d * 1.2, z = Math.cos(a) * d * 1.2; if (Math.max(Math.abs(x), Math.abs(z)) > this.half + 1.4) this.prop(x, z); }
    const guards = free.filter((i) => far[i] > 7), m = Math.round((2 + this.stage * 1.3) * g.hard * g.crowd);
    if (g.foes.length) for (let i = 0; i < Math.min(16, m) && guards.length; i++) { const j = pick(guards), p = this.mid(j % n, Math.floor(j / n)), f = this.foe(r.of(g.foes), p.x, p.z); f.speed *= 0.62; f.to = null; this.foes.push(f); }
    if (g.boss && this.stage === g.rounds) { const p = this.door; const b = this.bossFoe(p.x, p.z); b.speed *= 0.8; b.r = Math.min(b.r, 0.95); b.k *= 0.8; }
    const keep = this.arm, old = this.hero;
    this.walker(this.home.x, this.home.z);
    if (keep) this.arm = keep; else this.arm.reach = g.hero.weapon === 'sword' ? 2.3 : 7;
    if (old) this.hero.rest = 0;
    this.clock = g.seconds || undefined; this.said = 2; this.safe = 1.5; this.landed = this.stage;
    this.say('wave');
  }
  mid(x, z) { return { x: (x + 0.5) * this.c - this.half, z: (z + 0.5) * this.c - this.half }; }
  cell(o) { return [clamp(Math.floor((o.x + this.half) / this.c), 0, this.n - 1), clamp(Math.floor((o.z + this.half) / this.c), 0, this.n - 1)]; }
  blocked(x, z) { const a = Math.floor((x + this.half) / this.c), b = Math.floor((z + this.half) / this.c); return a < 0 || b < 0 || a >= this.n || b >= this.n || !!this.wall[b * this.n + a]; }
  /** How many cells it is from everywhere to one place. */
  steps(to) {
    const { n } = this, far = new Int16Array(n * n).fill(999), [x, z] = this.cell(to), q = [z * n + x];
    far[q[0]] = 0;
    for (let k = 0; k < q.length; k++) { const i = q[k], a = i % n; for (const j of [a > 0 ? i - 1 : -1, a < n - 1 ? i + 1 : -1, i - n, i + n]) if (j >= 0 && j < n * n && !this.wall[j] && far[j] === 999) { far[j] = far[i] + 1; q.push(j); } }
    return far;
  }
  sees(a, b) { const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / 0.5); for (let i = 1; i < n; i++) if (this.blocked(mix(a.x, b.x, i / n), mix(a.z, b.z, i / n))) return false; return true; }
  keepIn(o, r) { // the walls: a circle against squares
    const { c, half } = this;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (this.blocked(o.x + a * r, o.z + b * r)) { if (a) o.x = (Math.floor((o.x + a * r + half) / c) + (a > 0 ? 0 : 1)) * c - half - a * (r + 0.001); else o.z = (Math.floor((o.z + b * r + half) / c) + (b > 0 ? 0 : 1)) * c - half - b * (r + 0.001); }
    for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { const q = r * 0.707; if (this.blocked(o.x + a * q, o.z + b * q)) { const cx = (Math.floor((o.x + a * q + half) / c) + (a > 0 ? 0 : 1)) * c - half, cz = (Math.floor((o.z + b * q + half) / c) + (b > 0 ? 0 : 1)) * c - half, dx = o.x - cx, dz = o.z - cz, d = Math.hypot(dx, dz); if (d < r && d > 1e-4) { o.x = cx + (dx / d) * r; o.z = cz + (dz / d) * r; } } }
  }
  /** The next cell on the way down to the goal of a list of steps. */
  down(o, far) { const { n } = this, [x, z] = this.cell(o); let best = far[z * n + x], to = null; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Z = z + b; if (X < 0 || Z < 0 || X >= n || Z >= n) continue; if (far[Z * n + X] < best) { best = far[Z * n + X]; to = this.mid(X, Z); } } return to; }
  move(dt, input) {
    const h = this.hero;
    this.said = Math.max(0, this.said - dt);
    // Steps of less than the radius: a dash must not go through a wall.
    const parts = h.dash > 0 || input.act ? 3 : 1;
    for (let i = 0; i < parts; i++) { this.walk(dt / parts, i ? { ...input, act: false } : input); this.keepIn(h, h.r); }
    if (!this.way || this.t - this.wayAt > 0.25) { this.way = this.steps(h); this.wayAt = this.t; }
    for (const f of this.foes) {
      const sees = near(f, h, f === this.boss ? 9 : 6.5) && this.sees(f, h);
      if (sees) { if (!(f.angry > 0)) this.say('seen', f); f.angry = 2.6; } else f.angry = Math.max(0, (f.angry ?? 0) - dt);
      const speed = f.speed;
      if (f.angry > 0) { f.speed *= 1.5; this.hunt(f, dt, sees ? h : this.down(f, this.way) ?? h); }
      else {
        if (!f.to || near(f, f.to, 0.25)) { const [x, z] = this.cell(f), ways = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => !this.blocked(f.x + a * this.c, f.z + b * this.c)); if (ways.length > 1 && f.from) { const k = ways.findIndex(([a, b]) => a === -f.from[0] && b === -f.from[1]); if (k >= 0) ways.splice(k, 1); } if (ways.length) { f.from = this.r.of(ways); f.to = this.mid(x + f.from[0], z + f.from[1]); } else f.to = { x: f.x, z: f.z }; }
        const way = f.way; f.way = 'chase'; this.hunt(f, dt, f.to); f.way = way;
      }
      f.speed = speed;
      if (this.blocked(f.x, f.z)) f.to = null;
      this.keepIn(f, Math.min(f.r, this.c * 0.42));
      if (f.born <= 0 && h.dash <= 0 && near(f, h, f.r * 0.9 + h.r * 0.75) && this.hurt(1, f)) f.stun = 1.4;
    }
    this.apart(); this.attack(dt); this.bullets(dt);
    for (const o of this.prizes) if (near(o, h, h.r + 0.5)) { o.got = true; this.prize(o); }
    this.prizes = this.prizes.filter((o) => !o.got);
    const free = !this.prizes.length && !this.boss;
    if (free && !this.door.open) { this.say('door', this.door); this.door.open = 0.01; }
    if (this.door.open) { this.door.open = Math.min(1, this.door.open + dt * 2); if (near(this.door, h, 1.1)) { this.score += 100; if (this.stage >= this.g.rounds) this.end(true); else this.nextStage(); } }
  }
  draw(add) {
    this.drawHero(add); for (const f of this.foes) { this.drawFoe(add, f); if (f.angry > 2) add('*ball', f.x, this.sizes[f.key].h * f.k + 0.45, f.z, { k: 0.13, tint: '#ff5a3c', mix: 1, glow: 1.4 }); }
    this.drawArms(add); this.drawRest(add);
    for (const o of this.prizes) add(o.key, o.x, 0.3 + Math.sin(this.t * 3 + o.x) * 0.1, o.z, { yaw: this.t * 2 + o.z, k: this.fit(o.key, 0.95), glow: 0.12 });
    const d = this.door; if (d.open) add(this.g.goal.key, d.x, 0, d.z, { k: this.fit(this.g.goal.key, 2.2) * d.open, yaw: 0, t: this.t }); 
    if (this.g.maze) { const { n, c } = this; for (let i = 0; i < n * n; i++) if (this.wall[i]) { const p = this.mid(i % n, Math.floor(i / n)); add('*box', p.x, 0.6, p.z, { kx: c, ky: 1.2, kz: c, tint: this.g.wall, mix: 1, still: true }); } }
    else for (let i = 0; i < 4; i++) { const s = i % 2 ? 1 : -1, f = i < 2; add('*box', f ? s * (this.half + 0.2) : 0, 0.3, f ? 0 : s * (this.half + 0.2), { kx: f ? 0.4 : this.half * 2 + 0.8, ky: 0.6, kz: f ? this.half * 2 : 0.4, tint: this.g.wall, mix: 1, still: true }); }
    let to = d.open ? d : null, best = 1e9; if (!to) for (const o of this.prizes) { const q = (o.x - this.hero.x) ** 2 + (o.z - this.hero.z) ** 2; if (q < best) { best = q; to = o; } }
    this.arrow(add, to);
  }
  hud() { return { goal: ['found', this.all - this.prizes.length, this.all], big: this.said > 0 && this.g.rounds > 1 ? ['level', this.stage] : this.door.open && this.door.open < 1 ? ['door'] : null, level: this.g.rounds > 1 ? [this.stage, this.g.rounds] : null }; }
  bot() {
    const h = this.hero, i = noInput(), n = this.n;
    // The way to the closest prize that is not next to a guard.
    if (!this.plan || this.t - this.planAt > 0.2 || this.planStage !== this.stage) {
      this.planAt = this.t; this.planStage = this.stage;
      const cost = new Float32Array(n * n).fill(1);
      for (const f of this.foes) { const [x, z] = this.cell(f); for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const X = x + a, Z = z + b; if (X >= 0 && Z >= 0 && X < n && Z < n) cost[Z * n + X] += 26 / (1 + a * a + b * b); } }
      const to = this.door.open ? [this.door] : this.prizes.length ? this.prizes : this.boss ? [this.boss] : [this.door], far = new Float32Array(n * n).fill(1e9), q = [];
      for (const o of to) { const [x, z] = this.cell(o); far[z * n + x] = 0; q.push(z * n + x); }
      for (let pass = 0, some = true; some && pass < 80; pass++) { some = false; for (let k = 0; k < n * n; k++) if (!this.wall[k]) for (const j of [k % n ? k - 1 : -1, k % n < n - 1 ? k + 1 : -1, k - n, k + n]) if (j >= 0 && j < n * n && far[j] + cost[k] < far[k] - 1e-6) { far[k] = far[j] + cost[k]; some = true; } }
      this.plan = far;
    }
    const [x, z] = this.cell(h); let best = this.plan[z * n + x], to = best === 0 ? (this.door.open ? this.door : this.prizes.find((o) => { const [a, b] = this.cell(o); return a === x && b === z; })) : null;
    if (!to) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Z = z + b; if (X >= 0 && Z >= 0 && X < n && Z < n && this.plan[Z * n + X] < best) { best = this.plan[Z * n + X]; to = this.mid(X, Z); } }
    to ??= this.mid(x, z);
    const dx = to.x - h.x, dz = to.z - h.z, d = Math.hypot(dx, dz) || 1; i.x = dx / d; i.y = -dz / d;
    i.act = h.rest <= 0 && this.foes.some((f) => near(f, h, 1.7));
    return i;
  }
}

/* ---------- run, jump and change lanes ---------- */

const LANE = 2.3;
class Run extends World {
  start() {
    const k = this.fit(this.g.hero.key, 1.55 * this.g.hero.size);
    this.hero = { x: 0, y: 0, z: 0, vy: 0, yaw: Math.PI, walk: 0, go: 1, k, lane: 0, r: 0.45, low: 0 };
    this.v = 9 * this.g.hero.speed; this.rows = []; this.at = -22; this.side = 6; this.goal = this.g.length; this.pull = 0; this.held = 0; this.last = 0;
    this.clock = this.g.seconds || undefined;
    while (this.side > -90) this.aside();
    this.ahead();
  }
  timeUp() { this.end(true, 'time'); }
  aside() { this.side -= this.r.from(1.6, 3.4); for (const s of [-1, 1]) if (this.r() < 0.8) this.prop(s * this.r.from(5.6, 13), this.side + this.r()); }
  ahead() {
    const { g, r } = this, blocks = g.foes.length ? g.foes : g.props;
    while (this.at > this.hero.z - 95) {
      const speed = this.v, hard = Math.min(1, (-this.at / this.goal) * 0.8 + 0.2 * g.hard), gap = speed * mix(1.25, 0.82, hard) / Math.sqrt(g.hard * g.crowd);
      const lanes = [-1, 0, 1], free = r.of(lanes), q = r();
      const n = hard > 0.35 && r() < 0.35 + hard * 0.4 ? 2 : 1;
      const used = [];
      for (const l of lanes.sort(() => r() - 0.5)) if (l !== free && used.length < n && blocks.length) { used.push(l); const b = r.of(blocks), low = r() < 0.4, runs = !low && b.way !== undefined && g.foes.length && r() < 0.35 * g.hard; this.rows.push({ what: low ? 'low' : 'tall', key: low ? '*low' : b.key, x: l * LANE, y: 0, z: this.at, k: low ? 1 : this.fit(b.key, 1.75 * Math.min(1.25, b.size)), v: runs ? 3.2 * b.speed : 0, r: 0.62, walk: r() * 5 }); }
      // Sometimes all three lanes are closed, but low enough to jump, or high enough to slide.
      if (q < 0.16 * (0.5 + hard) && this.at < -60) { for (const o of this.rows) if (o.z === this.at) o.out = true; this.rows = this.rows.filter((o) => !o.out); const bar = q < 0.07; for (const l of [-1, 0, 1]) this.rows.push({ what: bar ? 'high' : 'low', key: bar ? '*bar' : '*low', x: l * LANE, y: 0, z: this.at, k: 1, v: 0, r: 0.62 }); }
      if (g.prizes.length) { const over = this.rows.find((o) => o.z === this.at && o.x === free * LANE && o.what === 'low'), l = free * LANE, key = r.of(g.prizes).key; if (r() < 0.75) for (let i = -2; i <= 2; i++) this.rows.push({ what: 'prize', key, x: l, y: over ? Math.max(0, 1.9 - i * i * 0.35) : 0.35, z: this.at + i * 1.35, r: 0.6 }); }
      if (r() < 0.045) this.rows.push({ what: 'heart', key: 'heart', x: free * LANE, y: 0.5, z: this.at + gap * 0.5, r: 0.7 });
      this.at -= gap;
    }
  }
  move(dt, input) {
    const h = this.hero;
    this.v = Math.min(23, (9 + Math.min(1, -h.z / 900) * 10) * this.g.hero.speed * (0.85 + 0.15 * this.g.hard));
    h.z -= this.v * dt; h.walk += this.v * dt * 0.8;
    // One press is one lane; a finger that stays goes on after a moment.
    const s = input.x > 0.5 ? 1 : input.x < -0.5 ? -1 : 0;
    this.held = s && s === this.last ? this.held + dt : 0;
    if (s && (s !== this.last || this.held > 0.26)) { const l = clamp(h.lane + s, -1, 1); if (l !== h.lane) { h.lane = l; this.say('step', h); } this.held = 0; }
    this.last = s;
    const dx = h.lane * LANE - h.x; h.x += clamp(dx, -13 * dt, 13 * dt); h.yaw = Math.PI - clamp(dx, -1, 1) * 0.5;
    this.want = input.act || input.y > 0.6 && !this.upHeld ? 0.14 : Math.max(0, (this.want ?? 0) - dt); this.upHeld = input.y > 0.6;
    h.low = Math.max(0, h.low - dt);
    if (h.y <= 0 && this.want > 0) { h.vy = 11.4; this.want = 0; h.low = 0; this.say('jump', h); }
    if (input.y < -0.6 && h.low <= 0 && !this.downHeld) { h.low = 0.62; if (h.y > 0) h.vy = -16; this.say('slide', h); } this.downHeld = input.y < -0.6;
    h.vy -= 34 * dt; h.y = Math.max(0, h.y + h.vy * dt); if (h.y === 0) h.vy = 0;
    this.score = Math.max(this.score, Math.round(-h.z) + this.count * 10);
    for (const o of this.rows) {
      if (o.v) { o.z += o.v * dt; o.walk += o.v * dt; }
      if (o.what === 'prize' || o.what === 'heart') { if (Math.abs(o.z - h.z) < 0.9 && Math.abs(o.x - h.x) < 0.9 && Math.abs(o.y - h.y) < 1.3) { o.got = true; if (o.what === 'heart') { this.life = Math.min(this.most, this.life + 1); this.say('heart', o); } else this.prize(o); } continue; }
      if (o.hit || Math.abs(o.z - h.z) > o.r + 0.25 || Math.abs(o.x - h.x) > 1.05) continue;
      if (o.what === 'low' ? h.y < 0.75 : o.what === 'high' ? h.low <= 0 : h.y < 1.5) { o.hit = true; if (this.hurt(1, o) && o.what === 'tall') { o.got = true; this.drop(o, o.key, o.k); this.say('pop', o, { size: 1 }); } }
    }
    this.rows = this.rows.filter((o) => !o.got && o.z < h.z + 9);
    if (this.scenery.length && this.scenery[0].z > h.z + 14) this.scenery = this.scenery.filter((o) => o.z < h.z + 12);
    while (this.side > h.z - 90) this.aside();
    this.ahead();
    if (!this.g.endless && -h.z >= this.goal && this.state === 'play') this.end(true);
  }
  draw(add) {
    const h = this.hero;
    this.drawHero(add, { sq: h.low > 0 ? 0.5 : 1, air: h.y > 0.05, pitch: h.low > 0 ? -0.35 : 0 });
    for (const o of this.rows) {
      if (o.what === 'low') { add('*box', o.x, 0.28, o.z, { kx: 1.75, ky: 0.56, kz: 0.5, tint: '#d8432e', mix: 1 }); add('*box', o.x, 0.4, o.z, { kx: 1.77, ky: 0.13, kz: 0.52, tint: '#f4efe4', mix: 1 }); }
      else if (o.what === 'high') { add('*box', o.x, 1.62, o.z, { kx: LANE, ky: 0.62, kz: 0.4, tint: '#e6b13a', mix: 1 }); add('*box', o.x, 1.62, o.z, { kx: LANE + 0.01, ky: 0.14, kz: 0.42, tint: '#1f1c1a', mix: 1 }); if (o.x) add('*box', o.x * 1.48, 0.95, o.z, { kx: 0.16, ky: 1.9, kz: 0.16, tint: '#5a554e', mix: 1 }); }
      else if (o.what === 'tall') add(o.key, o.x, 0, o.z, { k: o.k, yaw: 0, walk: o.walk, go: o.v ? 1 : 0, t: this.t + o.x });
      else add(o.key, o.x, o.y + 0.15, o.z, { k: this.fit(o.key, 0.8), yaw: this.t * 3 + o.z * 0.3, glow: 0.12 });
    }
    for (let i = 0; i < 4; i++) add('*box', (i - 1.5) * LANE, 0, h.z - 42, { kx: 0.09, ky: 0.07, kz: 100, tint: '#f4efe4', mix: 1, still: true });
    add('*box', 0, 0, h.z - 42, { kx: LANE * 3.2, ky: 0.05, kz: 100, tint: this.g.road, mix: 1, still: true });
    for (let i = 0; i < 12; i++) { const z = Math.floor(h.z / 8) * 8 - i * 8; for (const s of [-1, 1]) add('*box', s * LANE * 1.68, 0.09, z, { kx: 0.28, ky: 0.3, kz: 5.4, tint: '#ece6d8', mix: 1, still: true }); }
    if (!this.g.endless && this.goal + h.z < 110) add(this.g.goal.key, 0, 0, -this.goal - 1.5, { k: this.fit(this.g.goal.key, 4), yaw: 0 });
    this.drawRest(add);
  }
  camera() { const h = this.hero; if (this.g.view === 'eyes') return { eye: [h.x, h.y + (h.low > 0 ? 0.7 : 1.5), h.z - 0.2], at: [h.x * 0.9, 1.1 + h.y * 0.8, h.z - 9], fov: 74, hide: true }; return { eye: [h.x * 0.62, 4.7 + h.y * 0.25, h.z + 7.2], at: [h.x * 0.7, 1.1 + h.y * 0.2, h.z - 6], fov: 54 + clamp(this.v - 8, 0, 14) * 0.9 }; }
  hud() { return { goal: this.g.endless ? ['far', Math.round(-this.hero.z)] : ['way', Math.round(-this.hero.z), this.goal] }; }
  bot() {
    const h = this.hero, i = noInput(), see = this.v * 0.85;
    const bad = (l, from, to) => this.rows.filter((o) => (o.what === 'tall' || o.what === 'low' || o.what === 'high') && !o.hit && Math.round(o.x / LANE) === l && h.z - o.z > from && h.z - o.z - o.v * 0.6 < to);
    const cost = (l) => { let c = Math.abs(l - h.lane) * 0.6; for (const o of bad(l, -0.6, see * 1.6)) c += (o.what === 'tall' ? 9 : 2.5) * (h.z - o.z < see ? 2 : 1); for (const o of this.rows) if (o.what === 'prize' && Math.round(o.x / LANE) === l && h.z - o.z < see * 1.4 && h.z > o.z) c -= 0.25; return c; };
    const to = [-1, 0, 1].sort((a, b) => cost(a) - cost(b))[0];
    if (to !== h.lane && Math.abs(h.x - h.lane * LANE) < 0.2) { const next = h.lane + Math.sign(to - h.lane); if (!bad(next, -0.9, 2.2).some((o) => o.what === 'tall')) i.x = this.last ? 0 : Math.sign(to - h.lane); }
    const soon = bad(h.lane, 0, this.v * 0.22 + 0.9);
    if (soon.some((o) => o.what === 'low') && h.y <= 0) i.act = true;
    if (soon.some((o) => o.what === 'high')) i.y = -1;
    return i;
  }
}

/* ---------- from platform to platform ---------- */

class Jump extends World {
  start() { this.stage = 0; this.nextStage(); }
  nextStage() {
    this.stage++;
    const { g, r } = this, hard = clamp((this.stage - 1) / 4 + (g.hard - 1) * 0.5 + 0.15, 0, 1);
    this.blocks = [{ x: 3, y: 0, w: 12 }]; this.prizes = []; this.foes = []; this.traps = []; this.scenery = []; this.flags = []; this.boss = null;
    let x = 9, y = 0;
    const steps = 13 + this.stage * 3;
    for (let i = 0; i < steps; i++) {
      const up = clamp(r.from(-1.6, 1.75), -y + 0.1, 8 - y), gap = r.from(1.3, mix(2.5, 3.5, hard) - Math.max(0, up) * 0.45), w = r.from(mix(5, 3.2, hard), mix(9, 6, hard));
      const moves = i > 2 && i % 4 === 3 && r() < 0.35 + hard * 0.5;
      y += up;
      const b = { x: x + gap + w / 2, y, w: moves ? Math.max(3.4, w * 0.6) : w }; if (moves) { b.x = x + gap + b.w / 2 + 0.6; b.bx = b.x; b.by = y; b.far = r() < 0.5 ? [1.1, 0] : [0, 1.1]; b.p = r() * TAU; }
      this.blocks.push(b);
      const mid = i === Math.floor(steps / 2);
      if (mid) { b.w = Math.max(b.w, 5); b.x = x + gap + b.w / 2; b.far = null; this.flags.push({ x: b.x - b.w * 0.3, y, on: false }); }
      else if (!b.far && w > 4.6 && g.foes.length && i > 0 && r() < (0.45 + hard * 0.4) * g.crowd) { const f = this.foe(r.of(g.foes), b.x, 0); f.y = y; f.lo = b.x - b.w / 2 + 2; f.hi = b.x + b.w / 2 - 0.6; f.x = r.from(b.x, f.hi); f.dir = -1; f.speed = Math.min(2.6, f.speed * 0.6); f.born = 0; this.foes.push(f); }
      else if (!b.far && w > 5 && i > 3 && r() < 0.2 + hard * 0.4) this.traps.push({ x: b.x + r.from(-0.6, 0.9), y });
      if (g.prizes.length) { const n = r() < 0.5 ? 3 : 2; for (let k = 0; k < n; k++) this.prizes.push({ key: r.of(g.prizes).key, x: r() < 0.4 ? x + (gap * (k + 0.5)) / n : b.x + (k - (n - 1) / 2) * 1.25, y: y + (b.far ? 1.6 : 0.9) + (k === 1 && n === 3 ? 0.45 : 0) }); }
      x = b.x + b.w / 2 + (b.far ? 0.6 : 0);
    }
    this.blocks.push({ x: x + 1.8 + 6, y, w: 12 }); this.end0 = { x: x + 1.8 + 8.5, y };
    if (g.boss && this.stage === g.rounds) { const b = this.blocks.at(-1); b.w = 20; b.x += 4; this.end0.x = b.x + 8; const f = this.foe({ key: g.boss.key, size: 2, life: 3, speed: 1.1, way: 'chase' }, b.x + 2, 0); f.y = y; f.lo = b.x - 6; f.hi = b.x + 5.5; f.dir = -1; f.all = f.life = 3; f.r = 1; f.k = this.fit(f.key, 2.7); f.size = 3; f.born = 0; this.boss = f; this.foes.push(f); }
    for (let i = 0; i < 60; i++) { const o = this.prop(r.from(-12, x + 26), -r.from(7, 26)); if (o) o.y = -r.from(5, 8); if (o) o.k *= r.from(1.2, 2); }
    this.back = { x: 0, y: 0 }; this.all = this.prizes.length;
    const k = this.fit(g.hero.key, 1.35 * g.hero.size);
    this.hero = { x: 0, y: 0, z: 0, vx: 0, vy: 0, yaw: Math.PI / 2, walk: 0, go: 0, k, r: 0.36, floor: null, coyote: 0, left: 0 };
    this.clock = g.seconds || undefined; this.said = 2; this.safe = 1; this.landed = `j${this.stage}`; this.say('wave');
  }
  move(dt, input) {
    const h = this.hero, { g } = this;
    this.said = Math.max(0, this.said - dt);
    for (const b of this.blocks) if (b.far) { const a = Math.sin(this.t * 1.35 + b.p), x = b.bx + a * b.far[0], y = b.by + a * b.far[1]; b.vx = (x - b.x) / dt; b.vy = (y - b.y) / dt; b.x = x; b.y = y; if (h.floor === b) { h.x += b.vx * dt; h.y = b.y; } }
    const v = 6.6 * g.hero.speed;
    h.vx += (input.x * v - h.vx) * (1 - Math.exp(-dt * (h.floor ? 16 : 9)));
    const was = h.y;
    h.coyote = h.floor ? 0.09 : Math.max(0, h.coyote - dt);
    if (h.floor) h.left = g.hero.jumps - 1;
    const up = input.act || (input.y > 0.6 && !this.upHeld); this.upHeld = input.y > 0.6;
    this.want = up ? 0.12 : Math.max(0, (this.want ?? 0) - dt);
    if (this.want > 0 && (h.coyote > 0 || (up && h.left > 0))) { if (h.coyote <= 0) { h.left--; this.say('jump2', h); } else this.say('jump', h); h.vy = 13.2; h.floor = null; h.coyote = 0; this.want = 0; }
    // A short press is a small jump.
    if (h.vy > 4 && !input.hold && input.y <= 0.6) h.vy -= 48 * dt;
    h.vy = Math.max(-20, h.vy - 34 * dt);
    h.x = Math.max(-2.5, h.x + h.vx * dt); h.y += h.vy * dt;
    if (h.vy <= 0) { let on = null; for (const b of this.blocks) if (Math.abs(h.x - b.x) < b.w / 2 + 0.22 && was >= b.y - 0.12 - Math.abs(b.vy ?? 0) * dt * 2 && h.y <= b.y + (h.floor === b ? 0.06 : 0)) on = b; if (on) { if (!h.floor && h.vy < -6) this.say('land', h); h.y = on.y; h.vy = 0; } h.floor = on; } else h.floor = null;
    if (Math.abs(h.vx) > 0.4) h.yaw = turnTo(h.yaw, h.vx > 0 ? Math.PI / 2 : -Math.PI / 2, dt * 16);
    h.go = h.floor ? Math.min(1, Math.abs(h.vx) / 4) : 0; h.walk += Math.abs(h.vx) * dt;
    for (const f of [...this.foes]) {
      f.flash = Math.max(0, f.flash - dt * 5); f.x += f.dir * f.speed * dt; if (f.x < f.lo) f.dir = 1; if (f.x > f.hi) f.dir = -1;
      f.yaw = turnTo(f.yaw, f.dir > 0 ? Math.PI / 2 : -Math.PI / 2, dt * 8); f.walk += f.speed * dt; f.go = 1;
      const tall = Math.min(2.4, this.sizes[f.key].h * f.k);
      if (Math.abs(f.x - h.x) < f.r + h.r * 0.8 && h.y < f.y + tall && h.y > f.y - 1.1) {
        if (h.vy < -1 && h.y > f.y + tall * 0.42) { h.vy = 11; h.left = g.hero.jumps - 1; f.life = f.all ? f.life - 1 : 0; f.flash = 1; this.say('hit', f); if (f.all) { f.speed *= 1.25; this.safe = 0.7; } if (f.life <= 0) this.kill(f); }
        else if (this.hurt(1, f)) { h.vy = 7; h.vx = -Math.sign(f.x - h.x) * 9; }
      }
    }
    for (const s of this.traps) if (Math.abs(s.x - h.x) < 0.75 && h.y < s.y + 0.55 && h.y > s.y - 0.2 && this.hurt(1, s)) { h.vy = 10; h.floor = null; }
    for (const o of this.prizes) if (Math.abs(o.x - h.x) < 0.8 && Math.abs(o.y - h.y - 0.5) < 1) { o.got = true; this.prize(o); }
    this.prizes = this.prizes.filter((o) => !o.got);
    for (const f of this.flags) if (!f.on && Math.abs(f.x - h.x) < 1 && Math.abs(f.y - h.y) < 2) { f.on = true; this.back = { x: f.x, y: f.y }; this.say('door', f); }
    if (h.y < -7) { this.safe = 0; this.hurt(1); if (this.state === 'play') { Object.assign(h, { x: this.back.x, y: this.back.y + 1.2, vx: 0, vy: 0, floor: null }); this.say('back', h); } }
    if (!this.boss && this.state === 'play' && Math.abs(h.x - this.end0.x) < 1 && Math.abs(h.y - this.end0.y) < 2.4) { this.score += 100; if (this.stage >= g.rounds) this.end(true); else this.nextStage(); }
  }
  draw(add) {
    const h = this.hero; this.drawHero(add, { air: !h.floor, sq: h.floor ? 1 : 1 + clamp(Math.abs(h.vy) * 0.012, 0, 0.14) }); for (const f of this.foes) this.drawFoe(add, f);
    for (const b of this.blocks) { const deep = b.far ? 0.5 : 5; add('*box', b.x, b.y - deep / 2 - 0.12, 0, { kx: b.w, ky: deep, kz: 2.6, tint: this.g.wall, mix: 1, still: !b.far }); add('*box', b.x, b.y - 0.13, 0, { kx: b.w + 0.16, ky: 0.26, kz: 2.76, tint: this.g.top, mix: 1, still: !b.far }); }
    for (const s of this.traps) add('spikes', s.x, s.y, 0, { k: 1.15, still: true });
    for (const o of this.prizes) add(o.key, o.x, o.y + Math.sin(this.t * 3 + o.x) * 0.08, 0, { yaw: this.t * 2.4 + o.x, k: this.fit(o.key, 0.8), glow: 0.12 });
    for (const f of this.flags) add('flag', f.x, f.y, -0.8, { k: 0.8, tint: f.on ? '#53b06a' : null, mix: f.on ? 0.55 : 0 });
    if (!this.boss) add(this.g.goal.key, this.end0.x, this.end0.y, -0.2, { k: this.fit(this.g.goal.key, 2.6), t: this.t, yaw: this.g.goal.thing === 'flag' ? 0 : -0.5 });
    this.drawRest(add);
  }
  camera() { const h = this.hero; return { eye: [h.x + 2.2, Math.max(h.y, -2) + 2.9, 13], at: [h.x + 2.2, Math.max(h.y, -2) + 0.7, 0], fov: 44, deep: true }; }
  hud() { return { goal: ['found', this.all - this.prizes.length, this.all], big: this.said > 0 ? ['level', this.stage] : null, level: [this.stage, this.g.rounds] }; }
  bot() {
    const h = this.hero, i = noInput(); i.x = 1; i.hold = h.vy > 0 && this.long > 0;
    if (this.boss && Math.abs(this.boss.x - h.x) < 7 && Math.abs(this.boss.y - h.y) < 6) { // three times on its head
      const f = this.boss, dx = f.x - h.x, d = Math.abs(dx), to = Math.sign(dx) || 1; i.hold = h.vy > 0; this.long = 0.5;
      if (h.floor) { if (d < 2.6 && this.safe < 0.3) i.x = h.x - to * 2 > f.lo - 2 && h.x - to * 2 < f.hi + 4 ? -to : to; else { i.x = to; } if (d < 4) i.act = true; }
      else { i.x = h.y > f.y + 1.5 || d > 2.4 ? clamp(dx * 1.4, -1, 1) : -to; if (h.vy < 3 && h.left > 0 && h.y < f.y + 3) i.act = true; }
      return i;
    }
    const on = h.floor;
    const next = this.blocks.find((b) => b.x - b.w / 2 > h.x + 0.05 && (!on || b.x > on.x + 0.1));
    const danger = this.foes.find((f) => f.x - h.x > -0.3 && f.x - h.x < 2.3 + f.r && Math.abs(f.y - h.y) < 1.4) ?? this.traps.find((s) => s.x - h.x > 0 && s.x - h.x < 1.9 && Math.abs(s.y - h.y) < 1);
    const edge = on ? on.x + on.w / 2 - h.x : 9;
    this.long = Math.max(0, (this.long ?? 0) - STEP);
    if (on && danger) { i.act = true; this.long = 0.3; }
    else if (on && next && edge < 0.35) {
      // On to a moving one only when it is close enough.
      const gap = next.x - next.w / 2 - h.x, up = next.y - h.y;
      if (gap < 4.6 - Math.max(0, up) * 0.6 && up < 2.3) { i.act = true; this.long = 0.5; } else i.x = edge < 0 ? -1 : 0;
    } else if (!on && h.vy < 0) {
      // It would come down in front of a foe, not on it: slower.
      const g = this.foes.find((o) => o.x - h.x > 0.2 && o.x - h.x < 3.4 && h.y - o.y > -0.5 && h.y - o.y < 3.5);
      if (g) { const tall = Math.min(2.4, this.sizes[g.key].h * g.k); if ((h.y - g.y - tall * 0.5) / Math.max(1, -h.vy) < (g.x - h.x - 0.8) / Math.max(1, h.vx + g.speed)) { i.x = h.vx > 1 ? -1 : 0; if (this.blocks.some((b) => h.x > b.x - b.w / 2 + 0.3 && h.x < b.x + b.w / 2 && b.y <= h.y + 0.05)) return i; i.x = 1; } }
      const under = this.blocks.find((b) => h.x > b.x - b.w / 2 && h.x < b.x + b.w / 2 + 0.2 && b.y <= h.y + 0.05);
      if (under) { // land on it, and not on what walks there
        const hi = under.x + under.w / 2, f = this.foes.find((o) => Math.abs(o.x - h.x) < 1.6 && Math.abs(o.y - under.y) < 0.5);
        if (h.x > hi - 1.1 && !(f && f.x < h.x)) i.x = h.vx > 1 ? -1 : 0;
        if (this.traps.some((s) => Math.abs(s.x - h.x) < 1.2 && Math.abs(s.y - under.y) < 0.2) && h.left > 0 && h.y < under.y + 1.2) { i.act = true; this.long = 0.4; }
      } else if (h.vy < -2 && h.left > 0 && next && h.y < next.y + 0.5) { i.act = true; this.long = 0.5; }
    }
    return i;
  }
}

/* ---------- a race ---------- */

class Race extends World {
  start() {
    const { g, r } = this, n = 11 + Math.floor(r() * 4), pts = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU, d = r.from(34, 66); pts.push([Math.sin(a) * d * 1.25, Math.cos(a) * d]); }
    for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) { const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n]; pts[i] = [pts[i][0] * 0.72 + (a[0] + b[0]) * 0.14, pts[i][1] * 0.72 + (a[1] + b[1]) * 0.14]; }
    const all = [];
    for (let i = 0; i < n; i++) { const [a, b, c, d] = [-1, 0, 1, 2].map((k) => pts[(i + k + n) % n]); for (let k = 0; k < 40; k++) { const t = k / 40, f = (q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3); all.push([f(0), f(1)]); } }
    // Points at the same distance, one metre apart.
    const line = []; let left = 0;
    for (let i = 0; i < all.length; i++) { const p = all[i], q = all[(i + 1) % all.length], d = Math.hypot(q[0] - p[0], q[1] - p[1]); while (left < d) { line.push([mix(p[0], q[0], left / d), mix(p[1], q[1], left / d)]); left += 1; } left -= d; }
    this.line = line; const m = this.m = line.length; this.wide = 5.2;
    this.dir = line.map((p, i) => { const a = line[(i + m - 2) % m], b = line[(i + 2) % m], d = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; });
    this.bend = this.dir.map((d, i) => { const e = this.dir[(i + 9) % m]; return Math.atan2(d[1] * e[0] - d[0] * e[1], d[0] * e[0] + d[1] * e[1]); });
    // A bend that is too tight for the road: another track.
    if (Math.max(...this.bend.map(Math.abs)) > 0.82 && (this.tries = (this.tries ?? 0) + 1) < 40) { this.start(); return; }
    this.cars = [];
    const cast = [g.hero, ...Array.from({ length: g.rivals }, (_, i) => (g.foes.length ? g.foes[i % g.foes.length] : g.hero))];
    cast.forEach((c, i) => {
      const place = i === 0 ? cast.length - 1 : i - 1, s = m - 5 - Math.floor(place / 2) * 4.2, side = (place % 2 ? 1 : -1) * 2, p = this.on(s, side);
      this.cars.push({ key: c.key, paint: i, x: p.x, y: 0, z: p.z, yaw: p.yaw, v: 0, s: Math.floor(s), lap: 0, k: this.fit(c.key, 2.15 * (i ? 1 : g.hero.size)), top: i ? 1.075 - i * 0.022 + r.from(-0.012, 0.012) : 1, side, want: r.from(-2.6, 2.6), boost: 0, lean: 0, spin: 0, wheel: 0, r: 0.95 });
    });
    this.hero = this.cars[0]; this.hero.lap = 0; this.max = 21 * g.hero.speed; this.fuel = 0; this.ready = 3.2; this.order = [];
    this.pads = Array.from({ length: Math.max(2, Math.round(m / 95)) }, (_, i, a) => ({ s: Math.floor(((i + 0.5) / 1) * (m / Math.max(2, Math.round(m / 95))) + r.from(-9, 9)) % m, side: r.from(-2.8, 2.8) })).map((p) => ({ ...p, ...this.on(p.s, p.side) }));
    this.prizes = [];
    if (g.prizes.length) for (let i = 0; i < m / 34; i++) { const s = Math.floor(i * 34 + r.from(6, 20)) % m, side = r.from(-3.2, 3.2); for (let k = 0; k < 3; k++) this.prizes.push({ key: r.of(g.prizes).key, ...this.on(s + k * 2.4, side), back: 0 }); }
    for (let i = 0; i < 230 && this.scenery.length < 62; i++) { const x = r.from(-100, 100), z = r.from(-86, 86); if (this.lane(x, z) > this.wide + 3.4) this.prop(x, z); }
    // What stands close to the road is what makes it feel fast.
    for (let i = 0; i < m; i += 7) for (const s of [-1, 1]) if (r() < 0.45) { const p = this.on(i, s * r.from(this.wide + 3.6, this.wide + 6)); if (this.lane(p.x, p.z) > this.wide + 3) this.prop(p.x, p.z, false, r.from(1.2, 2.8)); }
    this.clock = undefined;
  }
  on(s, side = 0) { const m = this.m, i = ((Math.floor(s) % m) + m) % m, [x, z] = this.line[i], [a, b] = this.dir[i]; return { x: x - b * side, z: z + a * side, yaw: Math.atan2(a, b) }; }
  lane(x, z) { let d = 1e9; for (let i = 0; i < this.m; i += 3) d = Math.min(d, (this.line[i][0] - x) ** 2 + (this.line[i][1] - z) ** 2); return Math.sqrt(d); }
  find(c) { // where on the line a car is: only close to where it was
    const { m, line } = this; let best = 1e9, at = c.s;
    for (let k = -8; k <= 14; k++) { const i = (c.s + k + m) % m, d = (line[i][0] - c.x) ** 2 + (line[i][1] - c.z) ** 2; if (d < best) { best = d; at = i; } }
    if (c.s > m * 0.75 && at < m * 0.25) c.lap++; else if (c.s < m * 0.25 && at > m * 0.75) c.lap--;
    c.s = at; const [a, b] = this.dir[at]; c.off = (c.x - line[at][0]) * -b + (c.z - line[at][1]) * a;
  }
  far(c) { return c.lap * this.m + c.s; }
  steer(c) { // what a driver does
    const see = this.on(c.s + 5 + c.v * 0.42, c.want), yaw = Math.atan2(see.x - c.x, see.z - c.z);
    return clamp(between(c.yaw, yaw) * -2.6, -1, 1);
  }
  drive(c, dt, steer, brake) {
    const hero = c === this.hero, off = Math.abs(c.off ?? 0) > this.wide, bend = Math.abs(this.bend[(c.s + 8) % this.m]);
    let top = this.max * c.top * (c.boost > 0 ? 1.42 : 1) * (off ? 0.52 : 1);
    if (!hero) { const gap = this.far(c) - this.far(this.hero); top *= (1 - clamp(gap / 150, -0.17, 0.13)) * (1 - clamp(bend - 0.35, 0, 0.6) * 0.32) * (0.93 + 0.05 * this.g.hard); }
    if (brake) top *= 0.35;
    c.v += clamp(top - c.v, -26 * dt, (c.boost > 0 ? 34 : 11) * dt);
    c.boost = Math.max(0, c.boost - dt);
    c.spin = Math.max(0, c.spin - dt);
    c.yaw -= steer * dt * 2.25 * clamp(c.v / 9, 0, 1) * (1 - clamp((c.v - 16) / 60, 0, 0.3));
    c.lean += (steer * clamp(c.v / 18, 0, 1) - c.lean) * (1 - Math.exp(-dt * 8));
    c.x += Math.sin(c.yaw) * c.v * dt; c.z += Math.cos(c.yaw) * c.v * dt; c.wheel += c.v * dt;
    this.find(c);
    const edge = this.wide + 2.6;
    if (Math.abs(c.off) > edge) { const p = this.on(c.s), [a, b] = this.dir[c.s], by = c.off - Math.sign(c.off) * edge; c.x += b * by; c.z -= a * by; if ((Math.sin(c.yaw) * -b + Math.cos(c.yaw) * a) * Math.sign(c.off) > 0) c.yaw = turnTo(c.yaw, p.yaw, dt * 5); if (c.v > 12) { c.v *= Math.exp(-dt * 1.6); if (hero && this.t - (this.bump ?? 0) > 0.5) { this.bump = this.t; this.say('thud', c); } } }
  }
  move(dt, input) {
    const h = this.hero;
    if (this.ready > 0) { const was = Math.ceil(this.ready); this.ready -= dt; if (Math.ceil(this.ready) !== was) this.say(this.ready <= 0 ? 'go' : 'tick'); if (this.ready > 0) { this.t -= dt; return; } }
    if (input.act && this.fuel >= 5) { this.fuel -= 5; h.boost = 1.5; this.say('boost', h); }
    for (const c of this.cars) {
      if (c === h) this.drive(c, dt, input.x, input.y < -0.5);
      else { if (this.r() < dt * 0.4) c.want = this.r.from(-3, 3); this.drive(c, dt, this.steer(c), false); }
      for (const p of this.pads) if (near(p, c, 1.7) && c.boost < 0.6) { c.boost = 1.1; if (c === h) this.say('boost', c); }
      if (c.lap > this.g.rounds && !c.done) { c.done = this.order.push(c); if (c === h) { this.score = Math.round(Math.max(0, 1500 - this.t * 4)) + this.count * 10; this.end(c.done === 1, `place ${c.done}`); return; } }
    }
    for (let i = 0; i < this.cars.length; i++) for (let j = i + 1; j < this.cars.length; j++) { const a = this.cars[i], b = this.cars[j], dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz); if (d < 1.7 && d > 1e-4) { const p = (1.7 - d) / d / 2; a.x += dx * p; a.z += dz * p; b.x -= dx * p; b.z -= dz * p; if ((a === h || b === h) && this.t - (this.bump ?? 0) > 0.5) { this.bump = this.t; this.say('thud', h); } } }
    for (const o of this.prizes) { if (o.back > 0) o.back -= dt; else if (near(o, h, 1.45)) { o.back = 9; this.prize(o); this.fuel = Math.min(15, this.fuel + 1); } }
  }
  place() { const f = this.far(this.hero); return 1 + this.cars.filter((c) => c !== this.hero && (c.done || this.far(c) > f)).length; }
  draw(add) {
    const paint = ['#e0412e', '#2f6fd0', '#e6b13a', '#4aa35a', '#8a5cd0', '#e88ab0', '#3fb5b0', '#d8d4ca'];
    for (const c of this.cars) add(c.key, c.x, 0.02, c.z, { yaw: c.yaw - c.lean * 0.16, roll: c.lean * 0.1, k: c.k, walk: c.wheel * 0.7, go: this.sizes[c.key].gait ? clamp(c.v / 6, 0, 1) : 0, t: this.t + c.paint, shake: c.v * 0.0006, kart: this.g.karts ? paint[c.paint % paint.length] : '', trail: c.boost > 0 });
    for (const p of this.pads) for (let i = 0; i < 3; i++) add('*arrow', p.x + Math.sin(p.yaw) * (i - 1) * 0.95, 0.06, p.z + Math.cos(p.yaw) * (i - 1) * 0.95, { yaw: p.yaw, k: 0.85, tint: '#ffb43a', mix: 1, glow: 0.6 + 0.6 * Math.sin(this.t * 9 - i) });
    for (const o of this.prizes) if (o.back <= 0) add(o.key, o.x, 0.35, o.z, { yaw: this.t * 2.6, k: this.fit(o.key, 0.95), glow: 0.12 });
    const s = this.on(0); add(this.g.goal.thing === 'flag' ? '*gate' : this.g.goal.key, s.x, 0, s.z, { yaw: s.yaw, k: this.g.goal.thing === 'flag' ? 1 : this.fit(this.g.goal.key, 6) });
    this.drawRest(add);
  }
  camera() { const h = this.hero, a = Math.sin(h.yaw), b = Math.cos(h.yaw), far = h.boost > 0 ? 6.5 : 5.5, fast = clamp(h.v / this.max, 0, 1); if (this.g.view === 'eyes') return { eye: [h.x + a * 0.5, 1.15, h.z + b * 0.5], at: [h.x + a * 10, 0.9, h.z + b * 10], fov: h.boost > 0 ? 88 : 78, hide: true, tight: true }; return { eye: [h.x - a * far, 2.6, h.z - b * far], at: [h.x + a * 5, 0.8, h.z + b * 5], fov: h.boost > 0 ? 78 : 56 + fast * 10, tight: true }; }
  /** The road, as triangles. */
  land() {
    const pos = [], col = [], idx = [], road = this.g.road, put = (i, side, y, c) => { const p = this.on(i, side); pos.push(p.x, y, p.z); col.push(c); };
    const strip = (a, b, y, colors) => { const from = pos.length / 3; for (let i = 0; i <= this.m; i++) { const c = colors(i); put(i, a, y, c); put(i, b, y, c); if (i < this.m) { const q = from + i * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); } } };
    const w = this.wide;
    strip(-w, w, 0.02, () => road);
    for (const s of [-1, 1]) strip(s < 0 ? -w - 0.55 : w, s < 0 ? -w : w + 0.55, 0.035, (i) => (Math.floor(i / 3) % 2 ? '#e8e2d6' : '#d0402c'));
    for (let i = 4; i < this.m - 3; i += 9) { const f = pos.length / 3; put(i, -0.09, 0.03, '#e8e2d6'); put(i, 0.09, 0.03, '#e8e2d6'); put(i + 3, -0.09, 0.03, '#e8e2d6'); put(i + 3, 0.09, 0.03, '#e8e2d6'); idx.push(f, f + 2, f + 1, f + 1, f + 2, f + 3); }
    for (let a = 0; a < 12; a++) for (let b = 0; b < 2; b++) { const f = pos.length / 3, x0 = -w + (a * w) / 6, x1 = -w + ((a + 1) * w) / 6, c = (a + b) % 2 ? '#f4f1ea' : '#1b1918'; for (const [i, x] of [[b, x0], [b, x1], [b + 1, x0], [b + 1, x1]]) put(i, x, 0.034, c); idx.push(f, f + 2, f + 1, f + 1, f + 2, f + 3); }
    return { pos, col, idx };
  }
  hud() { return { goal: ['lap', clamp(this.hero.lap, 1, this.g.rounds), this.g.rounds], place: [this.place(), this.cars.length], big: this.ready > 0 ? ['count', Math.ceil(this.ready)] : this.t < 0.8 ? ['go'] : null, fuel: this.g.prizes.length ? this.fuel : null, time: this.t }; }
  bot() { const i = noInput(), h = this.hero; h.want = 0; const pad = this.pads.find((p) => { const d = (p.s - h.s + this.m) % this.m; return d > 2 && d < 26; }); if (pad) h.want = pad.side; else { const c = this.prizes.find((o) => o.back <= 0 && near(o, h, 14) && (o.x - h.x) * Math.sin(h.yaw) + (o.z - h.z) * Math.cos(h.yaw) > 4); if (c) { const s = this.line[h.s], [a, b] = this.dir[h.s]; h.want = clamp((c.x - s[0]) * -b + (c.z - s[1]) * a, -3.4, 3.4); } } i.x = this.steer(h); i.act = this.fuel >= 5 && Math.abs(this.bend[(h.s + 10) % this.m]) < 0.2; return i; }
}

/* ---------- fly and shoot ---------- */

class Fly extends World {
  start() {
    const k = this.fit(this.g.hero.key, 2.1 * this.g.hero.size);
    this.hero = { x: 0, y: 4, z: 0, vx: 0, vy: 0, yaw: Math.PI, walk: 0, go: 1, k, r: 0.6, base: this.sizes[this.g.hero.key].h * k * 0.5 };
    this.power = 1; this.wave = 0; this.wait = 1.6; this.rocks = []; this.gifts = []; this.fire = 0; this.side = 10; this.speed = 24; this.way = 0; this.rock = 2;
    this.clock = this.g.seconds || undefined;
    while (this.side > -130) this.aside();
  }
  timeUp() { this.end(true, 'time'); }
  aside() { this.side -= this.r.from(3, 7); for (const s of [-1, 1]) if (this.r() < 0.75) { const o = this.prop(s * this.r.from(this.g.sky ? 26 : 13, this.g.sky ? 52 : 36), this.side); if (o) { o.k *= 1.7; if (this.g.sky) { const far = this.r() < 0.4; o.y = this.r.from(-11, 14); if (far) { o.x *= 2; o.k *= this.r.from(1.6, 3.4); } else o.k *= 0.8; } } } }
  nextWave() {
    this.wave++; this.said = 2; this.say('wave');
    const { g, r } = this;
    if (this.wave === g.rounds && g.boss) { const f = this.bossFoe(0, -80); f.y = 5; f.base = this.sizes[f.key].h * f.k * 0.5; f.born = 0; f.life = f.all = g.boss.life * 0.8; f.t = 0; return; }
    if (!g.foes.length) return;
    const n = Math.min(14, Math.round((3 + this.wave * 0.9) * g.hard * g.crowd)), kind = r.of(g.foes.slice(0, Math.max(1, Math.ceil((this.wave / g.rounds) * g.foes.length * 1.3)))), shape = r.of(['line', 'v', 'ring']);
    for (let i = 0; i < n; i++) {
      const f = this.foe(kind, 0, 0, 1 + this.wave * 0.12), q = n > 1 ? i / (n - 1) - 0.5 : 0, a = (i / n) * TAU;
      f.k = this.fit(f.key, 2.7 * kind.size); f.r = 1.15 * kind.size; f.born = 0; f.base = this.sizes[f.key].h * f.k * 0.5;
      f.hx = shape === 'ring' ? Math.sin(a) * 5 : q * 15; f.hy = shape === 'ring' ? 4.7 + Math.cos(a) * 2.6 : shape === 'v' ? 3 + Math.abs(q) * 7 : r.from(2.4, 7.4);
      f.x = f.hx * 2.6; f.y = f.hy + 6; f.z = -75 - i * 3; f.t = 0; f.p = r() * TAU; f.stay = r.from(8, 12); f.next = r.from(2, 5) / g.hard; this.foes.push(f);
    }
  }
  shoot(from, to, v, r = 0.32) { const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, d = Math.hypot(dx, dy, dz) || 1; this.theirs.push({ x: from.x, y: from.y, z: from.z, vx: (dx / d) * v, vy: (dy / d) * v, vz: (dz / d) * v, r, left: 6 }); }
  hits(a, b, r) { return (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2 < r * r; }
  move(dt, input) {
    const h = this.hero, { g, r } = this, v = 11 * g.hero.speed, f0 = 1 - Math.exp(-dt * 8);
    this.said = Math.max(0, (this.said ?? 0) - dt);
    h.vx += (input.x * v - h.vx) * f0; h.vy += (input.y * v * 0.85 - h.vy) * f0;
    h.x = clamp(h.x + h.vx * dt, -8.5, 8.5); h.y = clamp(h.y + h.vy * dt, 1.3, 8.6); h.dash = 0; h.walk += dt * 6;
    this.way += this.speed * dt;
    for (const o of this.scenery) o.z += this.speed * dt; this.side += this.speed * dt;
    if (this.scenery.length && this.scenery[0].z > 14) this.scenery = this.scenery.filter((o) => o.z < 14); while (this.side > -130) this.aside();
    if (!this.foes.length) { this.wait -= dt; if (this.wait <= 0) { if (this.wave >= g.rounds) { this.end(true); return; } this.wait = 1.4; this.nextWave(); } }
    this.fire -= dt;
    if (this.fire <= 0) { this.fire = 0.19; const n = this.power; for (let i = 0; i < n; i++) this.shots.push({ x: h.x + (i - (n - 1) / 2) * 0.62, y: h.y, z: -1.2, vx: 0, vy: 0, left: 1.6 }); if (this.foes.length || this.rocks.length) this.say('shot', h, { soft: true }); }
    for (const s of this.shots) {
      // A shot bends a little to what is almost in front of it.
      let to = null, best = 7; for (const f of [...this.foes, ...this.rocks]) { const dz = s.z - f.z; if (dz > 0 && dz < 60) { const d = Math.hypot(f.x - s.x, f.y - s.y); if (d < best && d < 0.9 + dz * 0.055) { best = d; to = f; } } }
      if (to) { const t = Math.max(0.05, (s.z - to.z) / 52); s.vx += ((to.x - s.x) / t - s.vx) * Math.min(1, dt * 10); s.vy += ((to.y - s.y) / t - s.vy) * Math.min(1, dt * 10); }
      s.x += s.vx * dt; s.y += s.vy * dt; s.z -= 52 * dt; s.left -= dt;
      for (const f of [...this.foes]) if (s.left > 0 && this.hits(s, f, f.r + 0.45)) { s.left = 0; f.life -= 0.7; f.flash = 1; this.say('hit', f); if (f.life <= 0) { this.kill(f); if (r() < 0.24 || this.bossDead) this.gifts.push({ x: f.x, y: f.y, z: f.z, key: r() < 0.35 && this.life < this.most ? 'heart' : this.power < 4 && r() < 0.6 ? '*gem' : r.of(g.prizes.length ? g.prizes : [{ key: '*gem' }]).key }); } }
      for (const o of this.rocks) if (s.left > 0 && this.hits(s, o, o.r + 0.3)) { s.left = 0; o.life -= 1; o.flash = 1; this.say('hit', o); if (o.life <= 0) { o.got = true; this.score += 5; this.drop(o, o.key, o.k); this.say('pop', o, { size: 1 }); } }
    }
    this.shots = this.shots.filter((s) => s.left > 0);
    for (const f of this.foes) {
      f.t += dt; f.flash = Math.max(0, f.flash - dt * 6); f.walk += dt * 5;
      if (f === this.boss) {
        f.z += (-27 - f.z) * (1 - Math.exp(-dt * 1.1)); f.x = Math.sin(f.t * 0.7) * 5.5; f.y = 5 + Math.sin(f.t * 1.1) * 1.8; const low = f.life < f.all / 2;
        f.next2 = (f.next2 ?? 3) - dt; if (f.next2 < 0.6) f.warn = 0.5; if (f.next2 <= 0) { f.warn = 0; f.next2 = low ? 1.25 : 1.9; f.turn = (f.turn ?? 0) + 1; if (f.turn % 3 === 0) for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; this.shoot(f, { x: h.x + Math.sin(a) * 3.4, y: h.y + Math.cos(a) * 3.4, z: 0 }, 15, 0.36); } else for (const q of low ? [-2, 0, 2] : [-1.2, 1.2]) this.shoot(f, { x: h.x + q, y: h.y, z: 0 }, 18, 0.36); this.say('spit', f); }
      } else if (f.t < f.stay) { const e = 1 - Math.exp(-dt * 1.7); f.x += (f.hx + Math.sin(f.t * 1.3 + f.p) * 1.8 - f.x) * e; f.y += (f.hy + Math.sin(f.t * 1.9 + f.p) * 0.9 - f.y) * e; f.z += (-24 - f.z) * e; f.next -= dt; f.warn = f.next < 0.45 && f.z > -45 ? 1 : 0; if (f.next <= 0) { f.next = r.from(3, 6.5) / g.hard; if (f.z > -45) { this.shoot(f, h, 14.5); this.say('spit', f); } } }
      else { f.z += 26 * dt; f.x += Math.sign(f.hx || 1) * 5 * dt; if (f.z > 8) f.off = true; }
      if (this.hits(f, h, f.r + h.r)) this.hurt(1, f);
    }
    this.foes = this.foes.filter((f) => !f.off);
    this.rock -= dt; if (this.rock <= 0 && !this.boss) { this.rock = r.from(0.7, 2) / g.hard; const aim = r() < 0.45, k = this.fit(g.rock.key, r.from(1.5, 2.6)); this.rocks.push({ key: g.rock.key, x: aim ? h.x : r.from(-8.5, 8.5), y: aim ? h.y : r.from(1.5, 8.5), z: -95, k, r: k * 0.55 * Math.max(this.sizes[g.rock.key].w, 0.5) * 1.3, life: 2, yaw: r() * TAU, spin: r.from(-2, 2) }); }
    for (const o of this.rocks) { o.z += this.speed * 0.95 * dt; o.yaw += o.spin * dt; o.flash = Math.max(0, (o.flash ?? 0) - dt * 6); if (o.z > 8) o.got = true; else if (this.hits(o, h, o.r + h.r * 0.8) && this.hurt(1, o)) { o.got = true; this.drop(o, o.key, o.k); this.say('pop', o, { size: 1 }); } }
    this.rocks = this.rocks.filter((o) => !o.got);
    for (const s of this.theirs) { s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.left -= dt; if (s.z > 6) s.left = 0; if (s.left > 0 && this.hits(s, h, s.r + h.r * 0.65)) { s.left = 0; this.hurt(1, s); } }
    this.theirs = this.theirs.filter((s) => s.left > 0);
    for (const o of this.gifts) { o.z += 15 * dt; if (o.z > -14) { o.x += (h.x - o.x) * dt * 1.6; o.y += (h.y - o.y) * dt * 1.6; } if (o.z > 5) o.got = true; else if (this.hits(o, h, 1.7)) { o.got = true; if (o.key === 'heart') { this.life = Math.min(this.most, this.life + 1); this.say('heart', o); } else if (o.key === '*gem') { this.power = Math.min(4, this.power + 1); this.score += 20; this.say('level', o); } else this.prize(o, 25); } }
    this.gifts = this.gifts.filter((o) => !o.got);
  }
  draw(add) {
    const h = this.hero; this.drawHero(add, { y: h.y, roll: h.vx * 0.055, pitch: -h.vy * 0.035, lift: -h.base });
    for (const f of this.foes) add(f.key, f.x, f.y - f.base, f.z, { k: f.k, yaw: f.t > f.stay ? 0.3 : 0, roll: Math.sin(f.t * 1.3 + (f.p ?? 0)) * 0.15, flash: Math.max(f.flash, f.warn ? 0.5 : 0), walk: f.walk, go: 0.4, t: this.t, glow: 0.22 });
    for (const o of this.rocks) add(o.key, o.x, o.y - o.r, o.z, { k: o.k, yaw: o.yaw, pitch: o.yaw * 0.7, flash: o.flash, tint: '#ff7a3a', mix: 0.45, glow: 0.12 });
    for (const s of this.shots) add('*ball', s.x, s.y, s.z, { kx: 0.13, ky: 0.13, kz: 0.75, tint: '#7fe0ff', mix: 1, glow: 1.8 });
    for (const s of this.theirs) add('*ball', s.x, s.y, s.z, { k: s.r, tint: '#ff5a3c', mix: 1, glow: 1.7 });
    for (const o of this.gifts) add(o.key, o.x, o.y - 0.4, o.z, { k: o.key === '*gem' ? 0.9 : this.fit(o.key, 1.3), yaw: this.t * 3, ...(o.key === '*gem' ? { tint: '#ffd25a', mix: 0.9 } : {}), glow: 0.5 });
    for (const d of [-13, -26]) add('*ring', h.x, h.y, d, { k: d === -13 ? 0.55 : 0.8, tint: '#f4f1ea', mix: 1, glow: 0.7 });
    this.drawRest(add);
  }
  camera() { const h = this.hero; if (this.g.view === 'eyes') return { eye: [h.x, h.y + 0.3, 0], at: [h.x, h.y, -20], fov: 72, hide: true, sky: true }; return { eye: [h.x * 0.72, h.y * 0.72 + 2.9, 8.6], at: [h.x * 0.82, h.y * 0.84 + 0.7, -12], fov: 56, sky: true }; }
  hud() { return { goal: ['wave', Math.max(1, this.wave), this.g.rounds], big: this.said > 0 ? ['wave', this.wave] : null, times: this.times() }; }
  bot() {
    const h = this.hero, i = noInput(); let x = 0, y = 0;
    const to = [...this.gifts, ...this.foes, ...this.rocks].sort((a, b) => Math.abs(a.x - h.x) + Math.abs(a.y - h.y) - Math.abs(b.x - h.x) - Math.abs(b.y - h.y))[0];
    if (to) { x += (to.x - h.x) * 0.45; y += (to.y - h.y) * 0.45; } else { x -= h.x * 0.1; y += (4.5 - h.y) * 0.1; }
    for (const o of [...this.rocks.map((q) => ({ ...q, vx: 0, vy: 0, vz: this.speed * 0.95 })), ...this.theirs, ...this.foes.filter((f) => f.t > f.stay).map((f) => ({ ...f, vx: Math.sign(f.hx || 1) * 5, vy: 0, vz: 26 }))]) { const t = -o.z / o.vz; if (t < 0 || t > 1.15) continue; const px = o.x + o.vx * t - h.x, py = o.y + o.vy * t - h.y, d = Math.hypot(px, py), m = o.r + h.r + 0.9; if (d < m) { const w = 5 * (1.3 - t); x -= (d > 0.05 ? px / d : 1) * w; y -= (d > 0.05 ? py / d : 0.4) * w; } }
    if (h.y > 7.6) y -= 0.6; if (h.y < 2.2) y += 0.6; if (Math.abs(h.x) > 7.5) x -= Math.sign(h.x) * 0.8;
    i.x = clamp(x, -1, 1); i.y = clamp(y, -1, 1); return i;
  }
}

/* ---------- build towers and hold the line ---------- */

const TOWERS = [{ name: 'bolt', cost: 50, reach: 4.6, wait: 0.55, power: 1 }, { name: 'boom', cost: 90, reach: 5.4, wait: 1.7, power: 1.7 }, { name: 'frost', cost: 70, reach: 4, wait: 0.9, power: 0.45 }];
const CELL = 2.1;
class Defend extends World {
  start() {
    const { g, r } = this, w = this.w = 15, d = this.d = 9;
    let x = 0, z = 1 + Math.floor(r() * (d - 2)); const path = [[-2, z], [-1, z]]; let left = 2;
    while (x < w - 1) { path.push([x, z]); if (--left <= 0 && x < w - 3) { let to; do to = 1 + Math.floor(r() * (d - 2)); while (Math.abs(to - z) < 2); while (z !== to) { z += Math.sign(to - z); path.push([x, z]); } left = 2 + Math.floor(r() * 2); } x++; }
    path.push([w - 1, z]);
    this.path = path.map(([a, b]) => this.mid(a, b)); this.taken = new Set(path.map(([a, b]) => `${a},${b}`)); this.taken.add(`${w - 1},${z}`);
    this.base = this.path.at(-1); this.life = this.most = Math.max(5, g.hero.life * 3); this.money = 130; this.towers = []; this.wave = 0; this.queue = []; this.wait = 7; this.balls = [];
    this.cursor = [w >> 1, z > d / 2 ? 2 : d - 3]; this.hero = { x: 0, y: 0, z: 0.5, r: 0, vx: 0, vz: 0 }; this.kind = 0; this.hold = 0;
    for (let i = 0; i < 70; i++) { const px = r.from(-34, 34), pz = r.from(-26, 16); if (Math.abs(px) > (w * CELL) / 2 + 1.6 || pz < -(d * CELL) / 2 - 1.6 || pz > (d * CELL) / 2 + 2.4) this.prop(px, pz); }
  }
  mid(a, b) { return { x: (a - (this.w - 1) / 2) * CELL, z: (b - (this.d - 1) / 2) * CELL }; }
  price(t) { return t.level >= 3 ? 0 : Math.round(TOWERS[t.kind].cost * (t.level === 1 ? 0.8 : 1.3)); }
  at(a, b) { return this.towers.find((t) => t.a === a && t.b === b); }
  build(kind) {
    const [a, b] = this.cursor, old = this.at(a, b);
    if (old) { const c = this.price(old); if (!c || this.money < c) { this.say('no'); return; } this.money -= c; old.level++; old.t = 0; this.say('build', old); return; }
    if (a < 0 || b < 0 || a >= this.w || b >= this.d || this.taken.has(`${a},${b}`) || this.money < TOWERS[kind].cost) { this.say('no'); return; }
    this.money -= TOWERS[kind].cost; const t = { a, b, ...this.mid(a, b), kind, level: 1, wait: 0.3, yaw: 0, t: 0, y: 0 }; this.towers.push(t); this.say('build', t);
  }
  nextWave() {
    this.wave++; this.said = 2; this.say('wave'); const { g } = this, n = Math.round((6 + this.wave * 2.2) * g.crowd * Math.sqrt(g.hard)), kinds = g.foes.slice(0, Math.max(1, Math.ceil((this.wave / g.rounds) * g.foes.length * 1.3)));
    this.queue = Array.from({ length: Math.min(60, n) }, () => this.r.of(kinds)); this.every = Math.max(0.35, 1.15 - this.wave * 0.07); this.next = 0;
    if (g.boss && this.wave === g.rounds) this.queue.unshift('boss');
  }
  move(dt, input) {
    const { g } = this;
    this.said = Math.max(0, (this.said ?? 0) - dt); this.kind = input.kind ?? this.kind;
    if (input.point) { const a = Math.round(input.point.x / CELL + (this.w - 1) / 2), b = Math.round(input.point.z / CELL + (this.d - 1) / 2); if (a >= 0 && b >= 0 && a < this.w && b < this.d) this.cursor = [a, b]; }
    this.hold -= dt; const ix = Math.abs(input.x) > 0.5 ? Math.sign(input.x) : 0, iz = Math.abs(input.y) > 0.5 ? -Math.sign(input.y) : 0, [sx, sz] = this.tall ? [iz, -ix] : [ix, iz]; if (!sx && !sz) this.hold = 0; else if (this.hold <= 0) { this.hold = 0.15; this.cursor = [clamp(this.cursor[0] + sx, 0, this.w - 1), clamp(this.cursor[1] + sz, 0, this.d - 1)]; }
    if (input.act || input.tap) this.build(this.kind);
    if (!this.queue.length && !this.foes.length) { if (this.wave >= g.rounds) { this.end(true); return; } this.wait -= dt; if (this.wait <= 0 || input.go) { if (this.wave) this.money += 20 + this.wave * 4; this.wait = 5; this.nextWave(); } }
    this.next = (this.next ?? 0) - dt;
    if (this.queue.length && this.next <= 0) { this.next = this.every; const q = this.queue.pop(), p = this.path[0], tough = (1 + (this.wave - 1) * 0.36) * Math.sqrt(g.hard); const f = q === 'boss' ? this.bossFoe(p.x, p.z) : this.foe(q, p.x, p.z, tough * 1.5); if (q === 'boss') { f.life = f.all = g.boss.life * 1.6; f.speed = 1.1; f.k *= 0.62; f.born = 0.1; } else { f.speed *= 0.72; f.k *= 0.95; } f.step = 1; f.side = this.r.from(-0.35, 0.35); this.foes.push(...(q === 'boss' ? [] : [f])); }
    for (const f of [...this.foes]) {
      f.flash = Math.max(0, f.flash - dt * 6); f.cold = Math.max(0, (f.cold ?? 0) - dt); f.born = Math.max(0, f.born - dt); const to = this.path[f.step], v = f.speed * (f.cold > 0 ? 0.48 : 1), dx = to.x + f.side - f.x, dz = to.z + f.side - f.z, d = Math.hypot(dx, dz); f.gone = (f.gone ?? 0) + v * dt; f.px = f.pz = 0;
      if (d < v * dt + 0.05) { f.step++; if (f.step >= this.path.length) { this.foes = this.foes.filter((o) => o !== f); const by = f === this.boss ? 6 : 1; if (f === this.boss) this.boss = null; this.life -= by; this.say('hurt', this.base); if (this.life <= 0) { this.life = 0; this.end(false); return; } continue; } } else { f.x += (dx / d) * v * dt; f.z += (dz / d) * v * dt; f.yaw = turnTo(f.yaw, Math.atan2(dx, dz), dt * 9); f.walk += v * dt; f.go = Math.min(1, v / 2); }
    }
    for (const t of this.towers) {
      const T = TOWERS[t.kind]; t.wait -= dt; t.t += dt; t.kick = Math.max(0, (t.kick ?? 0) - dt * 5); const reach = T.reach + (t.level - 1) * 0.6; let to = null, best = -1; for (const f of this.foes) if (f.born <= 0 && near(f, t, reach + f.r * 0.5) && f.gone > best) { best = f.gone; to = f; }
      if (to) { t.yaw = turnTo(t.yaw, Math.atan2(to.x - t.x, to.z - t.z), dt * 12); if (t.wait <= 0) { t.wait = T.wait * (t.level === 3 ? 0.8 : 1); t.kick = 1; this.balls.push({ x: t.x, y: 1.3, z: t.z, to, kind: t.kind, power: T.power * [0, 1, 1.8, 3][t.level] }); this.say(t.kind === 1 ? 'cannon' : 'shot', t, { soft: true }); } }
    }
    for (const b of this.balls) { const f = b.to, dx = f.x - b.x, dy = 0.6 - b.y, dz = f.z - b.z, d = Math.hypot(dx, dy, dz), v = (b.kind === 1 ? 12 : 17) * dt; if (d < v + 0.3) { b.got = true; const hits = b.kind === 1 ? this.foes.filter((o) => near(o, f, 1.9)) : b.kind === 2 ? this.foes.filter((o) => near(o, f, 1.2)) : this.foes.includes(f) ? [f] : []; if (b.kind === 1) this.say('boom', f); for (const o of hits) { if (b.kind === 2) o.cold = 2; o.life -= b.power; o.flash = 1; if (o.life <= 0) { this.money += o === this.boss ? 100 : 6; this.kill(o); } else this.say('hit', o, { soft: true }); } } else { b.x += (dx / d) * v; b.y += (dy / d) * v; b.z += (dz / d) * v; } }
    this.balls = this.balls.filter((b) => !b.got);
  }
  draw(add) {
    const { g } = this, tint = ['#e6b13a', '#d0402c', '#5fb4e0'];
    for (const f of this.foes) { this.drawFoe(add, f); const all = f.all ?? (f.top ??= f.life); if (f.life < all) add('*box', f.x, this.sizes[f.key].h * f.k + 0.35, f.z, { kx: this.tall ? 0.1 : 0.9 * (f.life / all), ky: 0.1, kz: this.tall ? 0.9 * (f.life / all) : 0.1, tint: '#6fe08a', mix: 1, glow: 0.8 }); }
    for (const t of this.towers) { const look = g.towers[t.kind % g.towers.length], up = Math.min(1, t.t * 4), k = 0.85 + t.level * 0.1; add('*box', t.x, 0.16, t.z, { kx: 1.75, ky: 0.32, kz: 1.75, tint: '#8d877d', mix: 1 }); for (let i = 0; i < t.level; i++) add('*box', this.tall ? t.x + 0.9 : t.x + (i - (t.level - 1) / 2) * 0.42, 0.2, this.tall ? t.z + (i - (t.level - 1) / 2) * 0.42 : t.z + 0.9, { kx: this.tall ? 0.08 : 0.3, ky: 0.2, kz: this.tall ? 0.3 : 0.08, tint: tint[t.kind], mix: 1, glow: 0.4 }); add(look.key, t.x - Math.sin(t.yaw) * t.kick * 0.12, 0.32, t.z - Math.cos(t.yaw) * t.kick * 0.12, { k: this.fit(look.key, 1.7) * k * up, yaw: t.yaw, tint: t.kind === 2 ? '#7fc4ff' : null, mix: t.kind === 2 ? 0.4 : 0, t: this.t }); }
    for (const b of this.balls) add('*ball', b.x, b.y, b.z, { k: b.kind === 1 ? 0.26 : 0.16, tint: tint[b.kind], mix: 1, glow: b.kind === 1 ? 0.2 : 1.5 });
    this.path.forEach((p, i) => { add('*box', p.x, 0.02, p.z, { kx: CELL, ky: 0.06, kz: CELL, tint: g.road, mix: 1, still: true }); });
    for (let a = 0; a < this.w; a++) for (let b = 0; b < this.d; b++) if (!this.taken.has(`${a},${b}`) && (a + b) % 2) { const p = this.mid(a, b); add('*box', p.x, 0.005, p.z, { kx: CELL, ky: 0.02, kz: CELL, tint: 'floor', mix: 1, still: true }); }
    add(g.goal.key, this.base.x + 1.6, 0, this.base.z, { k: this.fit(g.goal.key, 3.6), yaw: this.tall ? Math.PI / 2 : -Math.PI / 2 });
    const c = this.mid(...this.cursor), t = this.at(...this.cursor), ok = t ? this.price(t) && this.money >= this.price(t) : !this.taken.has(this.cursor.join()) && this.money >= TOWERS[this.kind].cost, reach = TOWERS[t ? t.kind : this.kind].reach + ((t?.level ?? 1) - 1) * 0.6;
    for (const [x, z, a, b] of [[-1, 0, 0.12, CELL], [1, 0, 0.12, CELL], [0, -1, CELL, 0.12], [0, 1, CELL, 0.12]]) add('*box', c.x + (x * CELL) / 2, 0.1, c.z + (z * CELL) / 2, { kx: a, ky: 0.1, kz: b, tint: ok ? '#f4f1ea' : '#ff5a3c', mix: 1, glow: 0.7 });
    for (let i = 0; i < 28; i++) { const a = (i / 28) * TAU; add('*ball', c.x + Math.sin(a) * reach, 0.08, c.z + Math.cos(a) * reach, { k: 0.07, tint: '#f4f1ea', mix: 1, glow: 0.6 }); }
    this.drawRest(add);
  }
  /** On a phone held upright the board stands upright too: they come from above, and the castle is close. */
  camera(tall) { this.tall = tall; return tall ? { eye: [17.6, 21, 0], at: [1.4, 0, 0], fov: 44, wide: (this.d + 3) * CELL, up: 0.13 } : { eye: [0, 21, 16.5], at: [0, 0, 0.6], fov: 44, wide: (this.w + 2.6) * CELL }; }
  hud() { const t = this.at(...this.cursor); return { goal: ['wave', Math.max(1, this.wave), this.g.rounds], money: this.money, towers: TOWERS.map((o) => [o.name, o.cost]), kind: this.kind, up: t ? this.price(t) : null, wait: !this.queue.length && !this.foes.length && this.wave < this.g.rounds ? Math.ceil(this.wait) : 0, big: this.said > 0 ? ['wave', this.wave] : null, base: true }; }
  bot() {
    const i = noInput(); this.think = (this.think ?? 0) - 1; if (this.think > 0) return i; this.think = 12;
    const n = this.towers.length, kind = n % 4 === 2 ? 2 : n % 3 === 1 ? 1 : 0;
    if (n >= 7) { const t = this.towers.filter((o) => o.level < 3).sort((a, b) => a.level - b.level)[0]; if (t && this.money >= this.price(t)) { this.cursor = [t.a, t.b]; i.kind = t.kind; i.act = true; return i; } if (n >= 14) return i; if (t) return i; }
    if (this.money < TOWERS[kind].cost) return i;
    let best = -1; for (let a = 1; a < this.w - 1; a++) for (let b = 0; b < this.d; b++) { if (this.taken.has(`${a},${b}`) || this.at(a, b)) continue; const p = this.mid(a, b); let v = 0; for (const q of this.path) if (near(p, q, TOWERS[kind].reach)) v++; if (v > best) { best = v; this.cursor = [a, b]; } }
    i.kind = kind; i.act = true; return i;
  }
}

const KINDS = { fight: Fight, quest: Quest, run: Run, jump: Jump, race: Race, fly: Fly, defend: Defend };
export const makeWorld = (game, sizes) => new KINDS[game.kind](game, sizes);

/** The same game one round later: another map, and harder. The score goes on. */
export const later = (game, round, ease = 1) => (round < 2 ? game : { ...game, seed: game.seed + (round - 1) * 101, hard: Math.min(3, game.hard * (1 + (round - 1) * 0.2) * ease) });

/** Three things to reach. robot: what tryOut said about this game. A list of [name, number]. */
export function goals(game, robot) {
  if (game.endless) return [['far', 300], ['far', 800], ['far', 1600]];
  const most = game.kind === 'defend' ? Math.max(5, game.hero.life * 3) : game.hero.life, hearts = Math.max(1, Math.ceil(most * 0.6));
  const second = game.kind === 'race' ? (game.prizes.length ? ['prizes', 3 * game.rounds] : ['time', 0]) : most > 1 ? ['hearts', hearts] : ['prizes', 10];
  const fast = robot?.time ? ['time', Math.ceil(robot.time * (game.kind === 'race' ? 1.02 : 1.1))] : null, many = robot?.score ? ['score', Math.floor((robot.score * 0.9) / 10) * 10] : null;
  const third = game.kind === 'defend' ? ['hearts', most] : ['fight', 'fly', 'run'].includes(game.kind) ? many : fast;
  return [['win', 0], second[1] ? second : null, third].filter(Boolean);
}
/** Which of them are reached: a list of true and false. from: the score this round began with. */
export function reached(list, w, from = 0) {
  const won = w.state === 'won', far = -(w.hero?.z ?? 0);
  return list.map(([name, n]) => (name === 'far' ? far >= n : won && (name === 'win' || (name === 'hearts' && w.life >= n) || (name === 'time' && w.t <= n) || (name === 'score' && w.score - from >= n) || (name === 'prizes' && w.count >= n))));
}

/** A robot plays it, faster than the clock. Gives {won, time, life}. */
export function tryOut(game, sizes, most = 420) {
  const w = makeWorld(game, sizes);
  let n = 0;
  for (; n < most / STEP && w.state !== 'won' && w.state !== 'lost'; n++) { w.tick(STEP, w.bot()); w.events.length = 0; }
  return { won: w.state === 'won', done: w.state !== 'play', time: w.t, life: w.life, score: w.score, result: w.result };
}
