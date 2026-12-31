// scene3d.js: a sentence becomes a scene, and the next sentence changes it. No model is asked: the words are read here,
// so the same sentence always gives the same picture. A model can also write a scene, as JSON (see fromModel).
import { MATTERS, SHAPES } from './draw3d.js';
import { NAMES, THINGS, build, move, multiply, reach, thingOf, turnOf } from './things3d.js';

/* ---------- words ---------- */

export const COLORS = {
  red: '#c2281f', crimson: '#a01522', orange: '#e8781e', yellow: '#f0c02c', green: '#3f8a3c', lime: '#9ac93a', olive: '#737a35', teal: '#1f8580', turquoise: '#35b5ac', cyan: '#3fc3d8', blue: '#2a5fc0', navy: '#1c2f5c',
  purple: '#7341a8', violet: '#7a4fc4', magenta: '#c02f8a', pink: '#ec8fb0', brown: '#6f4a2e', beige: '#d9c6a3', cream: '#f0e6cf', white: '#f3f1ec', grey: '#8c8a87', gray: '#8c8a87', black: '#1b1918', bronze: '#a8703a',
};
export const LOOKS = {
  gold: ['#e8ad34', 'metal'], golden: ['#e8ad34', 'metal'], silver: ['#cfd2d6', 'metal'], chrome: ['#dcdfe2', 'metal'], steel: ['#b5b9be', 'metal'], metal: ['#b9bcc0', 'metal'], iron: ['#77787c', 'metal'], copper: ['#c9733f', 'metal'], bronze: ['#a8703a', 'metal'],
  glass: ['#cfe6ea', 'glass'], crystal: ['#d6ecf4', 'glass'], ice: ['#bfe3f2', 'glass'], wooden: ['#a06f40', 'wood'], wood: ['#a06f40', 'wood'], stone: ['#8f8b86', 'stone'], marble: ['#e6e3de', 'gloss'], concrete: ['#a3a09b', 'stone'],
  plastic: [null, 'gloss'], shiny: [null, 'gloss'], glossy: [null, 'gloss'], matte: [null, 'matte'], clay: ['#b96f4e', 'matte'], neon: [null, 'glow'], glowing: [null, 'glow'], furry: [null, 'fur'], fluffy: [null, 'fur'], velvet: [null, 'cloth'], fabric: [null, 'cloth'], knitted: [null, 'cloth'], chocolate: ['#5a3420', 'gloss'],
};
export const SIZES = { tiny: 0.4, small: 0.65, little: 0.65, mini: 0.5, big: 1.5, large: 1.5, huge: 2.1, giant: 2.5, tall: 1.3 };
export const NUMBERS = { a: 1, an: 1, one: 1, two: 2, pair: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, several: 4, some: 3, many: 7 };
const MOST = 24;
const LINKS = [['on top of', 'on'], ['next to', 'beside'], ['in front of', 'front'], ['close to', 'beside'], ['made of', 'of'], ['sitting on', 'on'], ['standing on', 'on'], ['lying on', 'on'], ['riding on', 'on'], ['riding', 'on'], ['driving', 'in'], ['inside', 'in'], ['on', 'on'], ['over', 'above'], ['above', 'above'], ['under', 'under'], ['below', 'under'], ['beneath', 'under'], ['behind', 'behind'], ['beside', 'beside'], ['near', 'beside'], ['by', 'beside'], ['around', 'around'], ['holding', 'holding'], ['carrying', 'holding'], ['wearing', 'with'], ['with', 'with'], ['and', 'and'], ['in', 'in']];
const SKIP = new Set('the its his her their this that it them there is are of very really please make me draw create show want see i you to scene picture image model 3d render some standing sitting lying lots lot couple color colour colored coloured style cute beautiful nice cool old young happy sad new look looks like as at for from all everything one'.split(' '));

/* ---------- the light and the ground ---------- */

export const linear = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255].map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); };
const PLACES = {
  studio: { sky: '#b9b3aa', low: '#5e5952', floor: '#8b857b', sun: [0.55, 0.9, 0.6], sunColor: [1.0, 0.95, 0.87], bright: 1.12 },
  day: { sky: '#7fb2e0', low: '#dbe8f0', floor: '#8fa463', floorKind: 2, sun: [0.6, 0.85, 0.5], sunColor: [1.25, 1.14, 0.95], bright: 1.0, lamps: 0.4 },
  night: { sky: '#0d1530', low: '#2c3d68', floor: '#46527a', floorKind: 3, sun: [-0.5, 0.8, 0.45], sunColor: [0.34, 0.42, 0.64], bright: 1.55, lamps: 0.5 },
  sunset: { sky: '#4f5686', low: '#f0a068', floor: '#c49a78', floorKind: 3, sun: [-0.85, 0.3, 0.35], sunColor: [1.7, 0.86, 0.42], bright: 1.05, sunWide: 0.05, lamps: 0.5 },
  snow: { sky: '#b9cbdc', low: '#e9eff4', floor: '#eef3f8', floorKind: 3, sun: [0.5, 0.75, 0.6], sunColor: [0.95, 0.93, 0.9], bright: 0.92, lamps: 0.5 },
  desert: { sky: '#8fbbe0', low: '#f3dcb4', floor: '#dcb277', floorKind: 3, sun: [0.6, 0.7, 0.35], sunColor: [1.4, 1.2, 0.9], bright: 0.95, lamps: 0.4 },
  sea: { sky: '#6fa6d6', low: '#d3e4ee', floor: '#1f6a8c', floorKind: 4, sun: [0.55, 0.7, 0.5], sunColor: [1.25, 1.12, 0.94], bright: 1.0, lamps: 0.5 },
  moon: { sky: '#05060a', low: '#0a0b10', floor: '#8d8b87', floorKind: 5, sun: [-0.7, 0.55, 0.5], sunColor: [1.7, 1.64, 1.55], bright: 1.15, lamps: 0.45, sunWide: 0.02 },
  mars: { sky: '#a8653f', low: '#e0a878', floor: '#a8552f', floorKind: 5, sun: [0.6, 0.6, 0.45], sunColor: [1.4, 1.1, 0.85], bright: 1.0, lamps: 0.4 },
  space: { sky: '#05060d', low: '#0b0d1a', floor: '#05060d', floorKind: 0, sun: [0.8, 0.5, 0.55], sunColor: [1.5, 1.42, 1.3], bright: 1.2, lamps: 0.55, sunWide: 0.02 },
};
export const PLACE_WORDS = { night: 'night', midnight: 'night', dark: 'night', moonlight: 'night', sunset: 'sunset', sunrise: 'sunset', dusk: 'sunset', dawn: 'sunset', snow: 'snow', snowy: 'snow', winter: 'snow', desert: 'desert', beach: 'desert', sand: 'desert', sea: 'sea', ocean: 'sea', water: 'sea', lake: 'sea', space: 'space', galaxy: 'space', mars: 'mars', studio: 'studio', day: 'day', daylight: 'day', outside: 'day', outdoors: 'day', garden: 'day', park: 'day', grass: 'day', field: 'day', forest: 'day', meadow: 'day' };

export const placeOf = ({ place = 'studio', time = '', background = '' }) => {
  const ground = PLACES[place] ?? PLACES.studio, s = { ...ground }, back = background && linear(background);
  // "In the snow at night": the ground of one, the light of the other.
  if (time && place !== 'space' && place !== 'moon') Object.assign(s, PLACES[time], place === 'studio' ? {} : { floor: ground.floor, floorKind: ground.floorKind });
  if (!back) return { ...s, sky: linear(s.sky), low: linear(s.low), floor: linear(s.floor) };
  // A coloured wall does not make coloured light: only a little of it falls on the things.
  const soft = (k) => back.map((v) => (v * 0.35 + 0.3) * k);
  return { ...PLACES.studio, sky: soft(1), low: soft(0.7), floor: back, floorKind: 1 };
};

/* ---------- reading a sentence ---------- */

const words = (text) => text.toLowerCase().replace(/christmas tree/g, 'christmas-tree').replace(/ice cream/g, 'icecream').replace(/top hat/g, 'tophat').replace(/bow tie/g, 'bowtie').replace(/hot air /g, '').replace(/\b(pine|palm|fir|oak|spruce) trees?\b/g, '$1').match(/[\p{L}\d$'-]+|[,.;]/gu)?.filter((w) => w !== 'constructor') ?? []; // the one word that every list below seems to hold

/**
 * Reads a sentence. now: the scene before, or null.
 * Gives {scene, unknown: [words it has no shape for], did: 'new' | 'changed' | 'nothing'}.
 */
export function read(text, now = null) {
  const said = [...text.matchAll(/["\u201c\u00ab]\s*([^"\u201d\u00bb]{1,14}?)\s*["\u201d\u00bb]|\b(?:the )?(?:word|text|letters)\s+([\p{L}\d$!?&.-]{1,14})/giu)].map((m) => m[1] ?? m[2]);
  let rest = text.replace(/["\u201c\u00ab][^"\u201d\u00bb]*["\u201d\u00bb]/g, ' \u0001 ').replace(/\b(?:the )?(?:word|text|letters)\s+(?!\u0001)[\p{L}\d$!?&.-]{1,14}/giu, ' \u0001 ').replace(/\b(?:the )?(?:word|text|letters)\s+\u0001/giu, ' \u0001 ');
  const scene = now ? structuredClone(now) : { things: [], place: 'studio', time: '', background: '', spin: false };
  const adds = /^\s*(?:please\s+)?(?:add|put|also|and|plus|with)\b/i.test(rest);
  const drops = /\b(?:remove|delete|without|no more|take away)\b/i.test(rest);
  const changes = /^\s*(?:please\s+)?(?:make (?:it|them|the)|turn|paint|color|colour|now|bigger|smaller|larger|change)\b/i.test(rest);

  // The place, the background and the motion belong to the whole scene.
  let place = '', time = '', background = '', spin = null;
  const where = (k) => { if (k === 'night' || k === 'sunset') time = k; else place = k; };
  rest = rest.replace(/\b(?:on|with|against|in front of)?\s*(?:an?|the)?\s*([a-z]+) (?:background|backdrop)\b/gi, (all, c) => { if (COLORS[c.toLowerCase()]) { background = COLORS[c.toLowerCase()]; return ' '; } return all; });
  rest = rest.replace(/\b(?:at|in|on|during|under|by|into)\s+(?:the\s+|an?\s+)?(?:(?:middle of|open|deep|outer)\s+(?:the\s+)?)?([a-z]+)\b/gi, (all, w) => { const k = w.toLowerCase(); if (PLACE_WORDS[k] && !(k === 'water' && now)) { where(PLACE_WORDS[k]); return ' '; } return all; });
  // "On the moon" is a place, "a cat on a moon" is not.
  rest = rest.replace(/\bon (?:the )?(?:surface of )?(?:the )?(moon|mars)\b(?!\s+(?:base|rock))/gi, (all, w) => { if (w.toLowerCase() === 'moon' && !/the/i.test(all)) return all; where(w.toLowerCase()); return ' '; });
  if (/\b(spin|spins|spinning|rotate|rotating|turning|turntable)\b/i.test(rest)) { spin = !/\b(stop|don't|no)\b/i.test(rest); rest = rest.replace(/\b(make it |make them )?(stop )?(spin|spins|spinning|rotate|rotating|turning|turntable)\b/gi, ' '); }

  const unknown = [];
  const found = [];
  const fresh = () => ({ n: 1, color: null, matter: null, size: 1 });
  let now1 = fresh(), link = 'and', all = null, compare = 0;
  const list = rest.includes('\u0001') ? rest.split(/(\u0001)/).flatMap((s) => (s === '\u0001' ? [s] : words(s))) : words(rest);
  let texts = 0;
  for (let i = 0; i < list.length; i++) {
    const w = list[i];
    if (w === '\u0001') { found.push({ ...now1, link, name: 'text', text: said[texts++] ?? 'KABTO' }); now1 = fresh(); link = 'and'; continue; }
    const three = LINKS.find(([l]) => { const p = l.split(' '); return p.every((x, k) => list[i + k] === x); });
    if (three) {
      const to = three[1];
      i += three[0].split(' ').length - 1;
      const after = list[i + 1] ?? '', prev = found.at(-1);
      if (to === 'in' && prev && (LOOKS[after] || COLORS[after]) && !thingOf(list[i + 2] ?? '')) { const [c, m] = LOOKS[after] ?? [COLORS[after], null]; prev.color = c ?? prev.color; prev.matter = m ?? prev.matter; i++; continue; }
      if (to === 'on' && prev && /^(it|them|top|him|her)$/.test(after)) { prev.onIt = true; i++; continue; }
      if (to === 'of') continue;
      // "A cat and a dog on a sofa": and keeps the link of what comes next.
      link = to;
      continue;
    }
    if (/^[,.;]$/.test(w)) { if (link === 'and' || found.length) link = 'and'; continue; }
    const pair = list[i + 1] && thingOf(`${w}-${list[i + 1]}`);
    const thing = pair || thingOf(w);
    const next = list[i + 1] ?? '';
    // "A stone house", "a gold ring": the first word says what it is made of when a thing follows.
    if (LOOKS[w] && (!thing || thingOf(next) || COLORS[next])) { const [c, m] = LOOKS[w]; now1.matter = m; now1.color ??= c; now1.look = true; continue; }
    if (COLORS[w] && !(w === 'orange' && !thingOf(next) && thing && !changes)) { now1.color = COLORS[w]; continue; }
    if (/^(colou?rful|multicolou?r(ed)?|rainbow)$/.test(w) && !(w === 'rainbow' && !thingOf(list[i + 1] ?? ''))) { now1.rainbow = true; continue; }
    if (SIZES[w]) { now1.size = SIZES[w]; continue; }
    if (/^(bigger|larger|taller)$/.test(w)) { compare = 1.35; continue; }
    if (/^(smaller|tinier)$/.test(w)) { compare = 0.72; continue; }
    if (NUMBERS[w] && !(w === 'one')) { now1.n = NUMBERS[w]; continue; }
    if (/^\d+$/.test(w)) { now1.n = Math.min(MOST, Math.max(1, +w)); continue; }
    if (thing) {
      if (pair) i++;
      if (thing.many && now1.n === 1) now1.n = 3;
      found.push({ ...now1, link, name: thing.name, kind: thing.kind });
      now1 = fresh();
      link = 'and';
      continue;
    }
    if (PLACE_WORDS[w]) { where(PLACE_WORDS[w]); continue; }
    if (SKIP.has(w) || /^(add|put|also|plus|remove|delete|without|no|more|take|away|turn|paint|now|change|into|be|have|has|wear|wears|holds|hold|big|word|background)$/.test(w) || !/[a-z]/.test(w)) continue;
    unknown.push(w);
  }
  all = now1; // what is left without a thing: "make it gold"

  if (place) { scene.place = place; scene.background = ''; if (!time && place !== 'snow') scene.time = ''; }
  if (time) { scene.time = time; scene.background = ''; }
  if (background) { scene.background = background; scene.place = 'studio'; scene.time = ''; }
  if (spin !== null) scene.spin = spin;
  const whole = place || time || background || spin !== null;

  if (now && drops && found.length) {
    const names = new Set(found.map((f) => f.name));
    const count = scene.things.length;
    scene.things = scene.things.filter((t) => !names.has(t.name));
    let less = scene.things.length < count;
    for (const t of scene.things) { const b = t.wears.length; t.wears = t.wears.filter((x) => !names.has(x.name)); less ||= t.wears.length < b; if (t.holds && names.has(t.holds.name)) { t.holds = null; less = true; } }
    fix(scene);
    return { scene, unknown, did: less || whole ? 'changed' : 'nothing' };
  }
  const has = (f) => scene.things.some((t) => t.name === f.name);
  if (now && scene.things.length && (compare || ((all.color || all.matter || all.size !== 1) && !found.length) || (changes && found.length && found.every(has)))) {
    // A change of what is there: of the thing that is named, or of the first one.
    const target = found.find(has);
    const to = target ? scene.things.filter((t) => t.name === target.name) : [scene.things[0], ...scene.things.filter((t) => t !== scene.things[0] && t.name === scene.things[0].name)];
    const how = { color: target?.color ?? all.color, matter: target?.matter ?? all.matter, size: target && target.size !== 1 ? target.size : all.size };
    for (const t of to) { if (how.color) t.color = how.color; if (how.matter) t.matter = how.matter; if (how.size !== 1) t.size = Math.min(4, Math.max(0.2, t.size * how.size)); if (compare) t.size = Math.min(4, Math.max(0.2, t.size * compare)); }
    return { scene, unknown, did: 'changed' };
  }
  if (!found.length) return { scene, unknown, did: whole && scene.things.length ? 'changed' : 'nothing' };

  const wearsIt = (f) => f.kind === 'worn' || ['hat', 'crown', 'helmet'].includes(f.name);
  const start = now && (adds || (found.every(wearsIt) && scene.things.length)) ? scene.things : (scene.things = []);
  if (!now || start.length === 0) { if (!place) scene.place = 'studio'; if (!time) scene.time = ''; if (!background) scene.background = ''; if (spin === null) scene.spin = false; }
  let last = start.findLast?.((t) => !t.of) ?? null;
  let worn = false; // "a scarf and a crown": both are worn
  let before = null; // the things before "and": "a cat and a dog on a sofa" puts both on it
  for (const f of found) {
    const can = last && canWear(last.name);
    if (f.kind === 'worn' || (wearsIt(f) && can && (f.link === 'with' || f.link === 'on' || (f.link === 'and' && worn) || (now && adds)))) {
      const to = last && canWear(last.name) ? last : start.find((t) => canWear(t.name));
      if (!to) { unknown.push(f.name); continue; }
      worn = true;
      const w = { name: f.name, color: f.color, matter: f.matter };
      for (const t of start) if (t.name === to.name && t.group === to.group) t.wears = [...t.wears.filter((x) => x.name !== f.name), w];
      continue;
    }
    worn = false;
    if (last && f.link === 'holding' && THINGS[last.name]) {
      const o = { name: f.name, color: f.color, matter: f.matter, text: f.text };
      if (build({ name: last.name }).groups && canHold(last.name)) { for (const t of start) if (t.group === last.group) t.holds = o; continue; }
      f.link = 'beside';
    }
    const group = (Math.max(0, ...start.map((t) => t.group)) || 0) + 1;
    const link1 = f.link === 'with' ? 'beside' : f.link;
    const rainbow = ['red', 'yellow', 'blue', 'green', 'orange', 'purple', 'pink'];
    const made = Array.from({ length: Math.min(MOST, f.n) }, (_, k) => ({ name: f.name, color: f.rainbow ? COLORS[rainbow[k % 7]] : f.color, matter: f.matter, size: f.size, text: f.text ?? '', wears: [], holds: null, group, link: null, of: null }));
    if (last && f.onIt) { for (const t of made) { t.link = 'on'; t.of = last.group; } start.push(...made); continue; }
    if (last && link1 !== 'and') {
      if (link1 === 'on' || link1 === 'in') {
        // What was said first stands on the new thing.
        const up = [last.group, ...(before ? [before] : [])];
        for (const t of start) if (up.includes(t.group) && !t.of) { t.link = link1; t.of = group; }
      } else if (link1 === 'under') for (const t of made) { t.link = 'above'; t.of = null; for (const o of start) if (o.group === last.group && !o.of) { o.link = 'under'; o.of = group; } t.link = null; }
      else if (link1 === 'above') { for (const o of start) if (o.group === last.group && !o.of) { o.link = 'above'; o.of = group; } }
      else if (link1 === 'around') { for (const t of made) { t.link = 'around-of'; t.of = null; t.link = null; } for (const o of start) if (o.group === last.group && !o.of) { o.link = 'around'; o.of = group; } }
      else if (link1 === 'behind') { for (const o of start) if (o.group === last.group && !o.of) { o.link = 'behind'; o.of = group; } }
      else if (link1 === 'front') { for (const o of start) if (o.group === last.group && !o.of) { o.link = 'front'; o.of = group; } }
      else for (const t of made) { t.link = 'beside'; t.of = last.group; }
      before = null;
    } else before = link1 === 'and' && last && !last.of ? last.group : null;
    start.push(...made);
    last = made[0];
  }
  return { scene, unknown, did: now && adds ? 'changed' : 'new' };
}

const canWear = (name) => name !== 'text' && !!THINGS[name]?.draw(THINGS[name].color, THINGS[name].matter).head;
const canHold = (name) => name !== 'text' && !!THINGS[name]?.draw(THINGS[name].color, THINGS[name].matter).hand;
function fix(scene) { const groups = new Set(scene.things.map((t) => t.group)); for (const t of scene.things) if (t.of && !groups.has(t.of)) { t.of = null; t.link = null; } }

/* ---------- from the scene to shapes ---------- */

/** Every shape of the scene, in groups, where it stands. */
export function layOut(scene) {
  if (scene.parts) return scene.parts;
  const groups = new Map();
  for (const t of scene.things) groups.set(t.group, [...(groups.get(t.group) ?? []), t]);
  const done = new Map(); // group -> {x, y, z, wide, deep, top, items}
  const measure = (g) => { const t = groups.get(g)[0], b = build(t.name === 'text' ? { ...t, text: t.text } : t); return { b, k: t.size, n: groups.get(g).length }; };
  const placeGroup = (g, seen = new Set()) => {
    if (done.has(g)) return done.get(g);
    seen.add(g);
    let { b, k, n } = measure(g);
    const t = groups.get(g)[0];
    const under = t.of && !seen.has(t.of) ? placeGroup(t.of, seen) : null;
    // Who can stand rides a horse with a leg on each side.
    const saddle = under && t.link === 'on' && b.stands ? (under.b.saddle * under.k) / k : 0;
    if (saddle) b = build(t, saddle);
    const w = b.wide * k, d = b.deep * k;
    let x = 0, y = b.float * k, z = 0, spread = w * 2 + 0.18 * k;
    const items = [];
    const row = Math.min(n, n > 5 ? Math.ceil(Math.sqrt(n * 1.6)) : n);
    const wide = (row * spread) / 2, deep = (Math.ceil(n / row) * (d * 2 + 0.25 * k)) / 2;
    if (under) {
      if (t.link === 'on') {
        // Several on the same thing share the room.
        const all = [...groups.keys()].filter((o) => groups.get(o)[0].of === t.of && groups.get(o)[0].link === 'on');
        x = under.x + under.seat[0] + (all.length > 1 ? ((all.indexOf(g) + 0.5) / all.length - 0.5) * Math.max(under.wide * 1.6, w * 2 * all.length) : 0); y = under.y + under.seat[1] - b.drop * k; z = under.z + under.seat[2]; }
      else if (t.link === 'in') { x = under.x; z = under.z; y = under.y + (['car', 'boat', 'bottle', 'cup', 'vase', 'bed'].includes(groups.get(t.of)[0].name) ? under.seat[1] * 0.75 : 0); if (under.y + under.seat[1] > 0 && !['car', 'boat', 'bottle', 'cup', 'vase', 'bed'].includes(groups.get(t.of)[0].name)) z = under.z + under.deep + d + 0.15; }
      else if (t.link === 'under') { x = under.x; z = under.z + 0.05; }
      else if (t.link === 'above') { x = under.x; z = under.z; y = under.top + 0.35; }
      else if (t.link === 'behind') { x = under.x + under.wide * 0.35; z = under.z - under.deep - deep - 0.2; }
      else if (t.link === 'front') { x = under.x - under.wide * 0.25; z = under.z + under.deep + deep + 0.2; }
      else if (t.link === 'beside') { x = under.right + wide + 0.2; under.right = x + wide; z = under.z; }
    }
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / row), inRow = Math.min(row, n - r * row);
      let px = x + (i % row - (inRow - 1) / 2) * spread, pz = z + (r ? -r * (d * 2 + 0.25 * k) : 0), turn = n > 1 ? ((i * 37) % 23) - 11 : 0;
      if (under && t.link === 'on' && n > 1) { const most = under.wide * 1.7 / n; px = x + (i - (n - 1) / 2) * Math.min(spread, most); pz = z; }
      if (under && t.link === 'around') { const a = (i / n) * 2 * Math.PI + 0.4, R = Math.max(under.wide, under.deep) + w + 0.35; px = under.x + Math.sin(a) * R; pz = under.z + Math.cos(a) * R; turn = (a * 180) / Math.PI + 180; }
      const own = groups.get(g)[i];
      items.push({ at: [px, y, pz], k, turn, b: i && own.color !== t.color ? build(own, saddle) : b });
    }
    const out = { x, y, z, wide, deep, right: x + wide, top: y + b.height * k, seat: b.seat.map((v) => v * k), items, b, k };
    done.set(g, out);
    return out;
  };
  // The groups that stand on their own are set side by side, those said together near each other.
  const free = [...groups.keys()].filter((g) => !groups.get(g)[0].of);
  let edge = null;
  for (const g of free) {
    placeGroup(g);
    for (const o of groups.keys()) if (rootOf(o, groups) === g) placeGroup(o);
    const mine = [...groups.keys()].filter((o) => rootOf(o, groups) === g).map((o) => done.get(o));
    const lo = Math.min(...mine.flatMap((m) => m.items.map((i) => i.at[0] - m.b.wide * i.k))), hi = Math.max(...mine.flatMap((m) => m.items.map((i) => i.at[0] + m.b.wide * i.k)));
    if (edge !== null) { const by = edge + 0.22 - lo; for (const m of mine) for (const i of m.items) i.at[0] += by; edge = hi + by; } else edge = hi;
  }
  const all = [];
  for (const g of done.values()) for (const i of g.items) for (const parts of i.b.groups) all.push(move(parts, i.at, i.k, i.turn));
  return all;
}
const rootOf = (g, groups, left = 20) => { const of = groups.get(g)[0].of; return of && left && groups.has(of) ? rootOf(of, groups, left - 1) : g; };

/** The numbers draw3d.js and the engine read, and the camera that sees everything. */
export function toNumbers(groups) {
  const list = groups.filter((g) => g.length).slice(0, 126);
  const parts = list.flat();
  const out = new Float32Array(4 + list.length * 8 + parts.length * 20);
  out.set([list.length, parts.length, 0, 0]);
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  let first = 0;
  list.forEach((g, i) => {
    const a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9];
    for (const q of g) if (!q.cut) { const r = reach(q); for (let k = 0; k < 3; k++) { a[k] = Math.min(a[k], q.at[k] - r[k]); b[k] = Math.max(b[k], q.at[k] + r[k]); } }
    const mid = a.map((v, k) => (v + b[k]) / 2);
    // The ball around the group: no larger than its parts need.
    let r = 0;
    for (const q of g) if (!q.cut) r = Math.max(r, Math.hypot(...q.at.map((v, k) => v - mid[k])) + Math.min(Math.hypot(...reach(q)), longest(q)));
    r = Math.min(r, Math.hypot(...a.map((v, k) => (b[k] - v) / 2))) + 0.02;
    out.set([first, g.length, 0, 0, ...mid, r], 4 + i * 8);
    g.forEach((q, j) => {
      out.set([SHAPES[q.shape], q.cut ? 1 : 0, q.melt ?? 0, q.round ?? 0, ...q.at, q.fuzz ?? 0, ...q.turn, q.size[0], q.size[1], q.size[2] ?? 0, q.size[3] ?? 0, ...linear(q.color), MATTERS[q.matter] ?? 0], 4 + list.length * 8 + (first + j) * 20);
      if (q.shape === 'ring') out[4 + list.length * 8 + (first + j) * 20 + 15] = q.size[2] ?? 3.2;
    });
    first += g.length;
    for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], a[k]); hi[k] = Math.max(hi[k], b[k]); }
  });
  const look = [(lo[0] + hi[0]) / 2, (Math.max(0, lo[1]) + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  return { numbers: out, look, box: [lo, hi] };
}
const longest = (q) => { const [a, b, c] = q.size; return { ball: Math.max(a, b, c), box: Math.hypot(a, b, c), tube: Math.hypot(a, b), cone: Math.hypot(Math.max(a, b), c), stick: c + Math.max(a, b), ring: a + b, star: Math.hypot(a, c), heart: Math.hypot(a * 0.7, b), roof: Math.hypot(a, b, c), bowl: a, gem: Math.max(a, b, c), pyramid: Math.hypot(a * 1.42, b) }[q.shape]; };

/* ---------- a scene written by a model ---------- */

export const MODEL_PROMPT = `You build small 3D models out of simple shapes. Answer with JSON only, no other text.
Format: {"groups":[{"parts":[{"shape":"ball","at":[x,y,z],"size":[...],"turn":[x,y,z],"color":"#rrggbb","matter":"matte","melt":0.05}]}]}
y is up, the ground is y=0, the front looks towards +z. One unit is about the height of the whole object. Everything must stand on the ground.
Shapes and their size, all are half sizes or radii: ball [x,y,z]; box [x,y,z]; tube [radius, half height]; cone [bottom radius, top radius, half height]; ring [radius, thickness]; star [radius, 0.45, half depth]; heart [size, half depth]; roof [half width, half height, half depth]; gem [x,y,z]; pyramid [half base, half height]; stick has "from":[x,y,z],"to":[x,y,z] and size [start radius, end radius].
"turn" is in degrees and optional. "matter" is one of matte, gloss, metal, glass, fur, cloth, wood, stone, glow. "melt" from 0 to 0.2 melts a part into the parts before it in its group. "cut": true removes the shape instead. "round" rounds the edges of box, tube and cone.
Use 12 to 60 parts. Give it the features that make it easy to recognise. Put parts that touch and belong together in one group.`;

const num = (v, least, most, or) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.min(most, Math.max(least, +v)) : or);
/** Reads the JSON of a model. Everything is checked: only known shapes, colours and sizes get through. Gives groups, or null. */
export function fromModel(text) {
  const from = text.indexOf('{'), to = text.lastIndexOf('}');
  if (from < 0 || to <= from) return null;
  let data;
  try { data = JSON.parse(text.slice(from, to + 1)); } catch { return null; }
  const list = Array.isArray(data?.groups) ? data.groups : Array.isArray(data?.parts) ? [data] : [];
  const groups = [];
  let left = 400;
  for (const g of list.slice(0, 60)) {
    const parts = [];
    for (const o of (Array.isArray(g?.parts) ? g.parts : []).slice(0, left)) {
      if (!o || typeof o !== 'object' || !Object.hasOwn(SHAPES, o.shape)) continue;
      const three = (v, or) => (Array.isArray(v) ? [0, 1, 2].map((i) => num(v[i], -10, 10, or[i])) : or);
      const size = Array.isArray(o.size) ? o.size.map((v) => num(v, 0.004, 8, 0.1)) : [0.1, 0.1, 0.1];
      while (size.length < 3) size.push(o.shape === 'ring' ? 3.2 : 0.1);
      if (o.shape === 'ring') size[2] = 3.2;
      const at = three(o.at, [0, 0.5, 0]);
      let turn = turnOf(three(Array.isArray(o.turn) ? o.turn.map((v) => num(v, -360, 360, 0) / 36) : null, [0, 0, 0]).map((v) => v * 36));
      let place = at;
      if (o.shape === 'stick') {
        const a = three(o.from, at), b = three(o.to, [at[0], at[1] + 0.3, at[2]]), d = b.map((v, i) => v - a[i]), l = Math.hypot(...d) || 0.001;
        const q = [d[2] / l, 0, -d[0] / l, 1 + d[1] / l], n = Math.hypot(...q);
        turn = n < 1e-5 ? [1, 0, 0, 0] : q.map((v) => v / n);
        size[2] = l / 2;
        place = a.map((v, i) => (v + b[i]) / 2);
      }
      parts.push({ shape: o.shape, at: place, size, turn, color: /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : '#b9b4aa', matter: Object.hasOwn(MATTERS, o.matter) ? o.matter : 'matte', melt: num(o.melt, 0, 0.3, 0), round: Math.min(num(o.round, 0, 1, 0), 0.95 * Math.min(...size.slice(0, o.shape === 'tube' ? 2 : 3))), cut: o.cut === true });
      left--;
    }
    if (parts.some((q) => !q.cut)) { if (parts[0].cut) parts.sort((a, b) => a.cut - b.cut); groups.push(parts); }
  }
  if (!groups.length) return null;
  // On the ground, and of a size the camera knows.
  let low = 1e9, high = -1e9;
  for (const g of groups) for (const q of g) if (!q.cut) { const r = reach(q); low = Math.min(low, q.at[1] - r[1]); high = Math.max(high, ...[0, 1, 2].map((i) => Math.abs(q.at[i]) + r[i])); }
  const k = high > 4 ? 3 / high : 1;
  return groups.map((g) => move(g.map((q) => ({ ...q, at: [q.at[0], q.at[1] - low, q.at[2]] })), [0, 0, 0], k));
}
export { NAMES, multiply };
