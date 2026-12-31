// games.js: a sentence becomes a game, and the next sentence changes it. No model is asked: the words are read here,
// so the same sentences always give the same game. A model can also write a game, as JSON (see fromModel).
// raw: the choices, small enough for a link. finish(raw): everything game-rules.js needs.
import { COLORS, LOOKS, NUMBERS, SIZES, fromModel as shapesFrom, layOut } from './scene3d.js';
import { THINGS, build, thingOf } from './things3d.js';
import { makeWorld, tryOut } from './game-rules.js';
import { ROLES, french, phrases, role as roleOf } from './game-words.js';

export const KINDS = ['fight', 'quest', 'run', 'jump', 'race', 'fly', 'defend'];
export const STYLES = ['clean', 'pixel', 'dots'];

/* ---------- what things are in a game ---------- */

const set = (s) => new Set(s.split(' '));
const TWO = set('person astronaut samurai robot zombie skeleton knight ninja pirate alien wizard');
const FOUR = set('horse unicorn cow pig sheep wolf elephant deer zebra giraffe');
const HOP = set('cat dog fox bear panda rabbit mouse frog penguin duck lion monkey snowman slime dragon owl dinosaur chicken squirrel hamster hedgehog tiger kangaroo');
const AIR = set('bat bee butterfly bird ghost ufo octopus fish shark whale mermaid dolphin');
const CRAWL = set('spider crab snail snake turtle ant crocodile seal');
const DRIVE = set('car truck bicycle motorcycle bus kart train boat tank skateboard');
const WINGS = set('plane rocket helicopter spaceship submarine broom');
const ALIVE = new Set([...TWO, ...FOUR, ...HOP, ...AIR, ...CRAWL]);
const BAD = set('zombie skeleton ghost slime bat spider alien wolf shark ufo bomb');
const SCENERY = set('tree pine palm cactus flower rock mountain cloud moon planet fire house castle tower temple gate windmill bridge tent bench lamp lantern barrel crate asteroid spikes mushroom building fence rainbow seaweed grave fridge table chair bed streetlamp');
const BUILDINGS = set('house castle tower temple gate windmill tent building');
// speed, life, way
const NATURE = {
  zombie: [0.72, 2, 'chase'], skeleton: [0.85, 1, 'shoot'], ghost: [0.95, 1, 'wave'], slime: [0.7, 2, 'jump'], bat: [1.25, 1, 'wave'], spider: [1.05, 1, 'jump'], alien: [0.9, 1, 'shoot'], wolf: [1.15, 1, 'jump'], shark: [1.1, 2, 'jump'], ufo: [0.9, 2, 'shoot'],
  dog: [1.1, 1, 'jump'], lion: [1.1, 2, 'jump'], dragon: [0.8, 3, 'shoot'], robot: [0.75, 2, 'shoot'], wizard: [0.75, 1, 'shoot'], pirate: [0.9, 2, 'shoot'], ninja: [1.3, 1, 'jump'], samurai: [1, 2, 'jump'], knight: [0.75, 3, 'chase'], bee: [1.2, 1, 'wave'], butterfly: [0.9, 1, 'wave'], bird: [1.2, 1, 'wave'],
  dinosaur: [0.9, 3, 'jump'], tiger: [1.15, 2, 'jump'], crocodile: [0.75, 3, 'jump'], chicken: [1.1, 1, 'wave'], squirrel: [1.3, 1, 'jump'], deer: [1.2, 1, 'chase'], zebra: [1.2, 1, 'chase'], giraffe: [0.8, 2, 'chase'], hedgehog: [0.9, 1, 'chase'], ant: [0.9, 1, 'chase'], seal: [0.8, 1, 'jump'], tank: [0.6, 3, 'shoot'], car: [1.2, 2, 'chase'], truck: [1, 3, 'chase'], cactus: [0.3, 1, 'chase'], fence: [0.3, 1, 'chase'], barrel: [1, 1, 'chase'],
  elephant: [0.7, 4, 'chase'], bear: [0.9, 3, 'chase'], snail: [0.45, 2, 'chase'], turtle: [0.55, 3, 'chase'], frog: [0.9, 1, 'jump'], rabbit: [1.3, 1, 'jump'], snake: [1, 1, 'chase'], octopus: [0.8, 2, 'shoot'], cannon: [0.3, 3, 'shoot'], monkey: [1.1, 1, 'jump'], mouse: [1.25, 1, 'chase'],
};
const gait = (name) => (TWO.has(name) ? 1 : FOUR.has(name) ? 2 : HOP.has(name) ? 3 : AIR.has(name) || WINGS.has(name) ? 4 : CRAWL.has(name) ? 5 : 0);

/* ---------- where it is ---------- */

const SETS = {
  day: { place: 'day', floor: '#6d9445', grass: true, props: 'tree pine rock flower', wall: '#6f9a4a', top: '#7fae55', road: '#a8906a', foes: 'fox slime' },
  forest: { place: 'day', floor: '#5b8339', grass: true, props: 'tree pine mushroom rock', wall: '#5d8a42', top: '#6fa04c', road: '#7d6a50', foes: 'wolf spider', words: 'forest woods wood garden park meadow grass field valley' },
  jungle: { place: 'day', floor: '#4a7a35', grass: true, props: 'palm tree palm flower', wall: '#6b5a3a', top: '#5f9a45', road: '#7d6a50', foes: 'snake spider', words: 'jungle rainforest' },
  swamp: { place: 'day', floor: '#55633a', grass: true, props: 'tree mushroom rock seaweed', wall: '#4f5a38', top: '#66763f', road: '#5a4f38', foes: 'frog snake', words: 'swamp marsh bog' },
  mountain: { place: 'day', floor: '#7f8a62', grass: true, props: 'mountain rock pine rock', wall: '#7b766f', top: '#93a06a', road: '#8f8677', foes: 'wolf bear', words: 'mountains mountain cliff cliffs canyon hills' },
  city: { place: 'day', stone: true, props: 'building building streetlamp house bench car', wall: '#8f8b85', top: '#a8a39b', road: '#56545a', floor: '#9a968e', foes: 'dog robot', words: 'city town street streets village rooftops rooftop school road highway airport mall station stadium' },
  harbor: { place: 'sea', stone: true, floor: '#8d8172', props: 'barrel crate boat streetlamp', wall: '#7a5c3c', top: '#a07c52', road: '#8a7460', foes: 'crab dog', words: 'harbor harbour port dock docks pier marina' },
  factory: { place: 'day', stone: true, floor: '#77777c', props: 'crate barrel building crate', wall: '#5f646c', top: '#848a92', road: '#4d5058', foes: 'robot', words: 'factory warehouse laboratory lab' },
  kitchen: { place: 'studio', stone: true, floor: '#cfc6b6', props: 'table fridge chair teapot cup', wall: '#b98a5c', top: '#e4d6bc', road: '#b9ab94', foes: 'mouse', words: 'kitchen restaurant bakery cafe' },
  room: { place: 'studio', floor: '#a8794c', props: 'bed chair lamp book sofa', wall: '#8a6a9a', top: '#c9a7c9', road: '#7f5a8a', foes: 'mouse spider', words: 'bedroom room house apartment attic library classroom hotel museum' },
  castle: { place: 'day', time: 'night', stone: true, props: 'barrel crate fire barrel', wall: '#7d776f', top: '#948d83', road: '#8d857a', floor: '#8a847a', foes: 'skeleton bat', words: 'dungeon castle fortress ruins crypt prison palace' },
  cave: { place: 'day', time: 'night', props: 'rock mushroom rock gem', wall: '#5f5a5c', top: '#7c767a', road: '#6b6468', floor: '#6a6366', foes: 'bat spider', words: 'cave cavern mine tunnel tunnels underground' },
  sewer: { place: 'day', time: 'night', stone: true, props: 'barrel crate barrel', wall: '#4f5f52', top: '#6b7d62', road: '#4a5a4c', floor: '#5a6a58', foes: 'mouse slime', words: 'sewer sewers' },
  grave: { place: 'day', time: 'night', props: 'pine grave lantern grave tree', wall: '#4d5a4c', top: '#5b6b58', road: '#5a5566', floor: '#4a5a48', grass: true, foes: 'ghost skeleton', words: 'graveyard cemetery haunted halloween' },
  farm: { place: 'day', floor: '#87954a', grass: true, props: 'windmill tree sheep flower pumpkin fence', wall: '#a07a48', top: '#8fae55', road: '#c9a870', foes: 'dog pig', words: 'farm countryside barn' },
  candy: { place: 'day', props: 'donut icecream cake strawberry', wall: '#e59ab8', top: '#f4c6d6', road: '#f6e3c8', floor: '#d98fae', foes: 'slime', words: 'candy sweets candyland dessert' },
  sky: { place: 'day', floor: '#8fb6d8', props: 'cloud balloon cloud rainbow', wall: '#7fa3c4', top: '#f3f6f9', road: '#6f97bd', foes: 'bird bat', words: 'clouds sky heaven' },
  snow: { place: 'snow', props: 'pine snowman rock pine', wall: '#a9c3d6', top: '#eef4f9', road: '#8fa3b4', foes: 'wolf bear', words: 'snow snowy winter ice icy arctic christmas north antarctica' },
  desert: { place: 'desert', props: 'cactus rock pyramid cactus', wall: '#c08a4e', top: '#dba868', road: '#86623c', foes: 'snake spider', words: 'desert egypt sahara dunes pyramid pyramids' },
  savanna: { place: 'desert', floor: '#b99a4e', grass: true, props: 'tree rock cactus flower', wall: '#b0843f', top: '#cfae5c', road: '#9a7444', foes: 'lion snake', words: 'savanna savannah safari africa' },
  beach: { place: 'desert', props: 'palm rock umbrella palm', wall: '#c9a468', top: '#ecd09a', road: '#8d7458', foes: 'crab bird', words: 'beach island sand tropical' },
  sea: { place: 'sea', props: 'boat rock palm', wall: '#8a6a44', top: '#b08d5c', road: '#a88558', foes: 'shark crab', words: 'sea ocean water lake river pond' },
  under: { place: 'sea', floor: '#3a6f78', air: 1, props: 'seaweed rock seaweed fish', wall: '#4a7a78', top: '#c9b27a', road: '#2f5f6c', foes: 'shark crab', words: 'underwater reef' },
  moon: { place: 'moon', props: 'rock asteroid rocket', wall: '#6f6d6a', top: '#8f8d89', road: '#5f5d5b', foes: 'alien', words: 'moon' },
  mars: { place: 'mars', props: 'rock asteroid rock', wall: '#8a452a', top: '#b05c38', road: '#6f3a26', foes: 'alien', words: 'mars' },
  space: { place: 'space', props: 'asteroid planet asteroid', wall: '#3b3f66', top: '#5a60a0', road: '#30345a', floor: '#1b1e36', foes: 'alien ufo', words: 'space galaxy universe stars outer' },
  lava: { place: 'mars', time: 'night', props: 'rock fire mountain', wall: '#4a2a24', top: '#6a3a2e', road: '#3a2420', floor: '#5a2418', foes: 'slime bat', words: 'lava hell volcano fire underworld' },
};
const SET_OF = new Map(Object.entries(SETS).flatMap(([k, s]) => [[k, k], ...(s.words ?? '').split(' ').filter(Boolean).map((w) => [w, k])]));

/* ---------- reading ---------- */

const KIND_WORDS = [
  ['defend', /\btower.?defen[cs]e\b|\bdefend(s|ing)?\b|\bprotect(s|ing)?\b|\bbuild(s|ing)? towers?\b|\bturrets?\b|\bdefen[cs]e\b/],
  ['race', /\brac(e|es|er|ing)\b|\bkarts?\b|\bgo-?karts?\b|\bgrand prix\b|\blaps?\b|\brally\b|\bspeedway\b|\bdrift(s|ing)?\b/],
  ['jump', /\bplat-?form(er|ers|ing|s)?\b|\bparkour\b|\bjump and run\b|\bside.?(view|scroll\w*)\b|\bjump(s|ing)? (game|between|over|from|on)\b|\bjumps?\b|\bjumping\b|\bclimb(s|ing)?\b/],
  ['run', /\brunner\b|\bendless\b|\brun(s|ning)? (game|away|through|from|along|in|on|down|over|across|to)\b|\bdownhill\b|\bdodg(e|es|ing)\b|\b(temple|subway) \w+\b|\blanes?\b/],
  ['fly', /\bfl(y|ies|ying|ight)\b|\bshoot.?.?em.?.?up\b|\bspace.?(ship|craft|shooter|battle|war|game)s?\b|\bstar.?fighter\b|\bpilots?\b|\bdog.?fight\b|\basteroids?\b|\bair (battle|combat)\b/],
  ['quest', /\bcollect(s|ing)?\b|\bfinds?\b|\bmaze\b|\blabyrinth\b|\btreasures?\b|\bexplor\w+\b|\bstealth\b|\b(steal|escap|rescu|search|sav|find|deliver|loot)(e|es|s|ing|ings)?\b|\bgather(s|ing)?\b|\bgrabs?\b|\bcatch(es)?\b|\beats?\b|\badventure\b|\bdungeon\b|\bheist\b|\breach(es|ing)?\b|\bget(s|ting)? (back )?(to|home)\b/],
  ['fight', /\bfight(s|er|ers|ing)?\b|\bsurviv\w+\b|\bwaves?\b|\barena\b|\bbattles?\b|\bkills?\b|\bslay(s|er)?\b|\bshoot(s|er|ing)?\b|\bhordes?\b|\bagainst\b|\bversus\b|\bvs\b|\bdefeats?\b|\bbeats?\b|\bduel\b|\bwars?\b|\bhunt(s|ing)?\b|\bapocalypse\b|\bboss\b|\bcombat\b|\battack(s|ed)?\b|\b(burn|destroy|smash|crush|stomp)(s|es|ing)?\b/],
];
const TURNS = [ // what comes next is a foe, a prize, the goal
  ['foe', set('fight fights fighting battle battles kill kills killing shoot shoots shooting slay slays hunt hunts hunting defeat defeats against versus vs avoid avoids avoiding dodge dodges dodging escape escapes escaping flee fleeing beat beats destroy destroys smash smashes crush crushes stomp stomps survive survives surviving from enemy enemies foe foes monster monsters villain villains guards guarded rivals rival opponents chased hunted chase chases chasing scare scares')],
  ['prize', set('collect collects collecting find finds finding gather gathers gathering catch catches eat eats eating steal steals stealing pick picks picking grab grabs grabbing get gets search searches rescue rescues save saves loot looting deliver delivers delivering rescuing saving searching saves escort')],
  ['goal', set('reach reaches reaching protect protects defend defends defending guard')],
  ['hero', set('where who play plays playing hero player character')],
];
const RIDES = set('ride rides riding drive drives driving on');
const GUNS = set('gun guns bow laser lasers blaster rifle pistol shotgun slingshot magic wand fireball fireballs arrows arrow bullets snowballs');
const BLADES = set('sword katana blade axe hammer knife spear lightsaber claws');
const NOT_YET = { puzzle: 'puzzle', chess: 'chess', cards: 'card', card: 'card', tetris: 'puzzle', sudoku: 'puzzle', multiplayer: 'multiplayer', online: 'multiplayer', rpg: 'role-playing', crafting: 'crafting', craft: 'crafting', inventory: 'inventory', quiz: 'quiz', soccer: 'ball', tennis: 'ball', golf: 'ball', basketball: 'ball', football: 'ball' };
const KNOWN = set('add put turn change swap replace give remove delete drop take make keep into instead them everything bigger called shuffle another map track world layout a an the and or in on at of to with without by for from into through over under around between then while when his her its their him them it is are be being been that this these those as but not no all every each some any more most less few many lots very really super just only also plus game games make made create build want like about style world level levels map stage time timer times second seconds minute minutes min sec life lives heart hearts wave waves lap laps speed fast faster slow slower hard harder easy easier difficult boss final last big bigger small smaller huge giant tiny little long longer short shorter new old evil angry crazy cute cool brave funny scary dark bright day night end start win lose score points power powers up ups down left right side top view camera behind first person third 2d 3d pixel pixels art retro dots dotted black white clean normal double jump jumps jumping dash dashes dashing shield run runs running walk walks walking move moves moving go goes going get gets before after until away off out one other others lane lanes tower towers defense defence platform platforms platformer platforming race races racing racer kart karts track circuit car endless maze labyrinth survival survive arena adventure action arcade shooter shooting runner simulator battle fight fights attack attacks attacking invade invades zombies chasing chase chases chased hero player character enemies enemy foes foe monsters monster rivals rival music sound color colors colour colours wearing wear wears holding hold holds carrying riding rides ride drive drives driving fly flies flying pilot pilots against versus vs hidden lost magic magical called named name title please can you your i me my we us our bit lot little kind type simple great best nice good full must should has have had having do does use uses using random different same next second third two three four five six seven eight nine ten hundred middle deep outer open rooftops back forward front near far where who what which there here them someone something everything everyone nobody alone together collecting finding');

const tokens = (text) => text.toLowerCase().replace(/[\u2019']s\b/g, '').replace(/\btower.?defen[cs]e\b/g, ' ').replace(/\bchristmas tree/g, 'pine').replace(/\bice cream/g, 'icecream').replace(/\btop hat/g, 'tophat').replace(/\bbow tie/g, 'bowtie').replace(/\bgo-?kart/g, 'kart').replace(/\bspace ?ship/g, 'spaceship').replace(/\bspace ?craft/g, 'spaceship').replace(/\bsnow ?balls?\b/g, 'snowballs').replace(/\bfinish line\b/g, 'flag').replace(/\btreasure chests?\b/g, 'chests').match(/\d+|[\p{L}][\p{L}-]*|[,.;:!]/gu)?.filter((w) => w !== 'constructor') ?? []; // the one word that every list here seems to hold
const number = (w) => (/^\d+$/.test(w ?? '') ? +w : NUMBERS[w] && !/^(a|an|some)$/.test(w) ? NUMBERS[w] : 0);
const known = (w) => KNOWN.has(w) || SET_OF.has(w) || COLORS[w] || LOOKS[w] || SIZES[w] || NUMBERS[w] || GUNS.has(w) || BLADES.has(w) || NOT_YET[w] || TURNS.some(([, s]) => s.has(w)) || KIND_WORDS.some(([, r]) => r.test(w)) || !!thingOf(w) || !!roleOf(w);
const LIKE = { // "a ninja cat": the first word dresses the second
  ninja: { color: '#2a2c35', wears: [{ name: 'scarf', color: '#c23b2e' }] }, zombie: { color: '#7f9a66' }, ghost: { color: '#eef0f4', matter: 'glass' }, robot: { color: '#c3c7cc', matter: 'metal' }, fire: { color: '#ff7a2a', matter: 'glow' }, king: { wears: ['crown'] }, queen: { wears: ['crown'] }, prince: { wears: ['crown'] }, princess: { wears: ['crown'] }, samurai: { wears: ['helmet'] }, knight: { wears: ['helmet'] }, pirate: { wears: ['hat'] }, cowboy: { wears: ['hat'] }, wizard: { wears: ['hat'] }, alien: { color: '#79b35a' }, slime: { color: '#5cc46a' }, skeleton: { color: '#ece6d6' }, star: { color: '#f4c33a' }, moon: { color: '#d9d5cb' }, gentleman: { wears: ['tophat'] },
};

/** Things with their colour, size and clothes, and the part of the sentence they are in. */
function listen(text, first = 'hero') {
  const list = tokens(text), found = [], unknown = [];
  let role = first, now = {}, joined = '', no = false, one = true, over = '', attackAt = -1, meAt = -1;
  for (let i = 0; i < list.length; i++) {
    const w = list[i], next = list[i + 1] ?? '', was = list[i - 1] ?? '', n = number(w);
    if (/^[,.;:!]$/.test(w)) { now = {}; if (/[.;!]/.test(w)) role = first; joined = 'and'; over = ''; continue; }
    if (w === 'no' || w === 'without') { no = true; continue; }
    // "I am a deer", "play as a deer": this one is the hero, whoever was named before.
    if (w === 'heroself') { role = 'me'; now = {}; joined = ''; continue; }
    if ((w === 'i' || w === 'you') && first === 'hero' && /^(and|while|,|so|but|then)$/.test(was)) { meAt = i; role = 'hero'; now = {}; continue; }
    if (first === 'hero' && (w === 'while' || w === 'before' || w === 'until')) { role = 'foe'; now = {}; joined = ''; continue; }
    if (/^(attack|attacks|attacking|invade|invades|chase|hunt)$/.test(w) && attackAt < 0) attackAt = i;
    if (/^throw(s|ing)?$/.test(w)) { role = 'thrown'; now = {}; continue; }
    if (/^(over|across)$/.test(w) && /jump/.test(list.slice(Math.max(0, i - 2), i).join(' '))) { over = 'jump'; continue; }
    if (/^(wearing|wears|with|has|holding|holds|carrying|using|uses|and)$/.test(w)) { joined = w === 'and' && /with|wear|hold|carry|has|us/.test(joined) ? joined : w; continue; }
    if (w === 'from' && /^(prize|goal)$/.test(role)) { role = 'away'; now = {}; joined = ''; continue; }
    const turn = TURNS.find(([, s]) => s.has(w));
    if (turn && !(w === 'from' && !/^(run|runs|running|escape|escapes|escaping|away|flee|hide|hides)$/.test(was) && role !== 'foe') && !(w === 'guard' && /^(a|an|the)$/.test(was)) && !(/^(guards|guarded)$/.test(w) && /^(the|with|and|some|avoiding)$/.test(was))) { role = turn[0]; now = {}; joined = ''; over = ''; if (/^(where|who)$/.test(w)) role = 'hero'; continue; }
    if (RIDES.has(w)) { joined = 'ride'; continue; }
    if (GUNS.has(w) || BLADES.has(w)) { found.push({ role: 'arm', name: GUNS.has(w) ? 'shot' : 'sword', blade: ['sword', 'katana', 'blade'].includes(w), of: role === 'foe' && now.one && joined === 'with' ? 'hero' : role, no }); now = {}; continue; }
    if (n) { now.n = n; continue; }
    if (/^(a|an|the|one)$/.test(w)) { now.one = true; continue; }
    const pair = next && thingOf(`${w}-${next}`), part = roleOf(w), thing = pair || (part ? { kind: 'thing', name: part.thing, many: part.many } : thingOf(w));
    if (part && /^(hat|helmet|costume|suit)$/.test(next)) continue;
    if (LOOKS[w] && (!thing || thingOf(next))) { now.color ??= LOOKS[w][0]; now.matter = LOOKS[w][1]; continue; }
    if (COLORS[w] && !(w === 'orange' && !thingOf(next))) { now.color = COLORS[w]; continue; }
    if (SIZES[w]) { now.size = SIZES[w]; continue; }
    if (/^(fast|quick|speedy)$/.test(w)) { now.speed = 1.3; continue; }
    if (/^(slow|lazy)$/.test(w)) { now.speed = 0.75; continue; }
    if (w === 'boss' || (w === 'final' && next === 'boss')) { if (found.length && found.at(-1).i === i - 1) found.at(-1).role = 'boss'; else role = 'boss'; continue; }
    // "Kart race", "space ship": the word says what kind of game it is.
    if (thing?.name === 'kart') { found.push({ role: 'kart' }); if (!/^(race|races|racing|game)$/.test(next) && joined === 'ride') { /* rides it */ } now = {}; continue; }
    if (LIKE[w] && next && thingOf(next) && ALIVE.has(thingOf(next).name) && !pair && !roleOf(next)) { Object.assign(now, LIKE[w], { like: w }); continue; }
    if (/^(in|through|inside|across|between|among|into)$/.test(w)) { joined = w === 'between' ? 'between' : 'place'; continue; }
    if (thing) {
      if (pair) i++;
      if (thing.kind === 'worn' || (['hat', 'crown', 'helmet'].includes(thing.name) && /wear|with|has|and/.test(joined) && found.some((f) => ALIVE.has(f.name)))) { const to = found.findLast?.((f) => ALIVE.has(f.name)); if (to) (to.wears ??= []).push(now.color ? { name: thing.name, color: now.color } : thing.name); now = {}; continue; }
      if (SET_OF.has(w) && joined === 'place' && (/^(house|pyramid|clouds?|mountains?|castle|building)$/.test(w) || (!/^(day)$/.test(w) && role !== 'goal' && role !== 'prize' && !ALIVE.has(thing.name) && BUILDINGS.has(thing.name)))) { now = {}; if (/mountain|cloud/.test(w)) found.push({ role: 'prop', name: thing.name, i }); continue; }
      const after = list[pair ? i + 1 : i + 1] ?? '';
      const f = { role: no ? 'none' : joined === 'ride' ? 'ride' : over && role !== 'foe' && role !== 'prize' ? 'foe' : joined === 'place' && SCENERY.has(thing.name) ? 'prop' : role, name: thing.name, many: thing.many || now.n > 1, i, no, after, joined, ...(part ? { as: part.as, color: part.color, size: part.size, wears: part.wears && [...part.wears] } : {}), ...now };
      if (part?.size && now.size) f.size = clampTo(part.size * now.size, 0.4, 2.5);
      // "A dragon rider" rides a dragon. "A ghost hunter" is a person, and ghosts are what is hunted.
      if (/^riders?$/.test(after) && f.role !== 'none') { found.push({ role: f.role, name: 'person', i, after: list[i + 2] ?? '' }, { ...f, role: 'ride' }); i++; now = {}; joined = ''; continue; }
      if (/^(hunters?|slayers?|killers?|busters?)$/.test(after) && f.role === 'hero') { found.push({ ...roleIn('hunter'), role: 'hero', i, after: '' }, { ...f, role: 'foe', many: true }); i++; now = {}; joined = ''; role = 'foe'; continue; }
      if (part?.ride) f.ride = part.ride;
      found.push(f);
      now = {}; no = false; if (joined !== 'and' && joined !== 'between') joined = ''; continue;
    }
    if (NOT_YET[w] && !unknown.some((u) => u.kind)) { unknown.push({ kind: NOT_YET[w] }); continue; }
    if (!known(w) && w.length > 2 && (/^(a|an|the|and|with|as|of|giant|evil|angry|zombie)$/.test(list[i - 1] ?? 'a') || turnOf(list[i - 1]) || number(list[i - 1]) || COLORS[list[i - 1]] || SIZES[list[i - 1]]) && !/(ing|ly|ed)$/.test(w)) unknown.push({ word: w });
  }
  return { found, unknown, attackAt, meAt };
}
const roleIn = (name) => { const { thing, color, wears, size } = ROLES[name]; return { name: thing, as: name, color, size, wears: wears && [...wears] }; };
const turnOf = (w) => TURNS.some(([, s]) => s.has(w));

const thingIn = (f) => ({ thing: f.name, ...(f.as ? { as: f.as } : {}), ...(f.like ? { like: f.like } : {}), ...(f.color ? { color: f.color } : {}), ...(f.matter ? { matter: f.matter } : {}), ...(f.size ? { size: f.size } : {}), ...(f.speed ? { speed: f.speed } : {}), ...(f.wears ? { wears: f.wears } : {}), ...(f.ride ? { ride: f.ride } : {}) });
const seedOf = (text) => { let h = 2166136261; for (const c of text.toLowerCase().trim()) h = Math.imul(h ^ c.codePointAt(0), 16777619); return (h >>> 0) % 1e9; };

/** What the whole sentence says: numbers, place, camera, how hard. Changes raw, gives what it changed. */
function settings(text, raw, did = []) {
  const t = text.toLowerCase(), num = '(\\d+|two|three|four|five|six|seven|eight|nine|ten|one)', get = (re) => { const m = t.match(new RegExp(re)); return m ? number(m[1]) || (m[1] === 'one' ? 1 : 0) : 0; };
  let n;
  if ((n = get(`${num} (?:more )?(?:waves?|rounds?|levels?|laps?|stages?)`))) { raw.rounds = n; did.push('rounds'); }
  if ((n = get(`${num} (?:lives|life|hearts?)`))) { raw.hero = { ...raw.hero, life: n }; did.push('life'); }
  if ((n = get(`${num} (?:seconds?|secs?|s)\\b`))) { raw.seconds = n; did.push('time'); }
  if ((n = get(`${num} (?:minutes?|mins?)\\b`))) { raw.seconds = n * 60; did.push('time'); }
  if ((n = get(`${num} (?:meters?|metres?|m)\\b`))) { raw.length = n; did.push('length'); }
  if ((n = get(`${num} (?:rivals?|opponents?|racers?|karts?|cars?)\\b`))) { raw.rivals = n; did.push('rivals'); }
  if (/\bno (timer|time limit|clock)\b/.test(t)) { raw.seconds = 0; did.push('time'); }
  if (/\b(very|super|really|extremely) (hard|difficult)\b|\bimpossible\b/.test(t)) { raw.hard = 1.7; did.push('hard'); } else if (/\b(hard|difficult|challenging)\b/.test(t)) { raw.hard = 1.35; did.push('hard'); } else if (/\b(easy|relaxing|relaxed|calm|for kids|simple)\b/.test(t)) { raw.hard = 0.65; did.push('hard'); }
  if (/\bpixel|\bretro\b|\b8.?bit\b/.test(t)) { raw.style = 'pixel'; did.push('style'); } else if (/\bdots\b|\bdotted\b|\bdither\w*|\bblack and white\b|\bnoir\b/.test(t)) { raw.style = 'dots'; did.push('style'); } else if (/\b(clean|normal|smooth) (style|look|graphics)\b/.test(t)) { raw.style = 'clean'; did.push('style'); }
  if (/\btop.?down\b|\bfrom above\b|\bbird.?s?.?eye\b/.test(t)) { raw.view = 'top'; did.push('view'); } else if (/\bfirst.?person\b|\bcockpit\b/.test(t)) { raw.view = 'eyes'; did.push('view'); } else if (/\bthird.?person\b|\bfrom behind\b/.test(t)) { raw.view = 'behind'; did.push('view'); }
  if (/\bmaze\b|\blabyrinth\b/.test(t)) raw.maze = true;
  if (/\bendless\b|\bforever\b|\binfinite\b/.test(t)) { raw.endless = true; did.push('length'); }
  if (/\bdouble.?jump\b/.test(t)) { raw.hero = { ...raw.hero, jumps: 2 }; did.push('jumps'); }
  if (/\btriple.?jump\b/.test(t)) { raw.hero = { ...raw.hero, jumps: 3 }; did.push('jumps'); }
  if (/\b(no|without) dash\b/.test(t)) { raw.hero = { ...raw.hero, dash: false }; did.push('dash'); } else if (/\bdash\b/.test(t)) { raw.hero = { ...raw.hero, dash: true }; did.push('dash'); }
  let where = '', time = '';
  for (const w of tokens(t.replace(/\bspace ?(ship|craft)s?\b/g, ' '))) { if (/^(night|midnight|moonlight)$/.test(w) || (w === 'dark' && !where)) time = 'night'; else if (/^(sunset|sunrise|dusk|dawn|evening)$/.test(w)) time = 'sunset'; else if (/^(day|daylight|noon|morning)$/.test(w)) time = 'day'; else if (SET_OF.has(w) && !(BUILDINGS.has(w) && !new RegExp(`\\b(in|inside|through|around) (a |an |the |old |dark |haunted )*${w}`).test(t)) && !(w === 'fire' || w === 'stars' || w === 'wood' || w === 'ice') && !(w === 'moon' && !/\bon the moon\b|\bmoon (base|game|race)\b/.test(t))) where ||= SET_OF.get(w); }
  if (/\bon fire\b|\blava\b/.test(t)) where ||= 'lava';
  if (where) { raw.set = where; raw.time = ''; did.push('place'); }
  // "On the rooftops in the snow": the ground of one, the houses of the other.
  if (['city', 'harbor', 'castle'].includes(where) && /\bsnow(y|ing)?\b|\bwinter\b/.test(t)) { raw.set = 'snow'; raw.props = SETS[where].props.split(' ').slice(0, 3).map((thing) => ({ thing })); }
  if (time) { raw.time = time === 'day' ? '' : time; if (time === 'day' && ['grave'].includes(raw.set)) raw.set = 'day'; did.push('light'); }
  const name = text.match(/\b(?:called|named|call it|name it)\s+["\u201c]?([^".,\u201d]{2,40})/i); if (name) { raw.title = name[1].trim().replace(/\s+(where|with|and)\b.*$/i, ''); did.push('title'); }
  return did;
}

/** The words as the reader likes them: French becomes English, several words that mean one thing become one. */
const plainly = (text) => phrases(` ${(french(text) ?? text).toLowerCase()} `).replace(/\b(?:i am|i.m|you are|you.re|(?:i|you)? ?play(?:ing)? as|(?:i|you) (?:play|control)) (a|an|the)\b/g, 'heroself $1').replace(/\s+/g, ' ').trim();

/** A sentence becomes a game. Gives {raw, unknown}. */
export function read(text) {
  const t = plainly(text), raw = { v: 2, seed: seedOf(text), hero: {}, foes: [], prizes: [], props: [] }, name = settingsTitle(text);
  const { found, unknown, attackAt, meAt } = listen(t, 'hero');
  settings(t, raw); if (name) raw.title = name;
  const things = found.filter((f) => f.name && f.role !== 'arm' && f.role !== 'none'), at = found.findIndex((f) => f.role === 'hero');
  const score = Object.fromEntries(KIND_WORDS.map(([k, re]) => [k, (t.match(new RegExp(re.source, 'g')) ?? []).length]));
  // "Zombies attack a castle": who attacks is not the hero, except where a hero was named first.
  const attacker = attackAt >= 0 && !/\bwhere (a|an|the|you|one)\b/.test(t) ? things.findLast?.((f) => f.i < attackAt && lives(f)) : null, attack = !!attacker;
  if (attack && attacker.role === 'hero') attacker.role = 'foe';
  // "Ghosts chase a boy": the boy is the hero.
  if (attack && !things.some((f) => f.role === 'hero' && lives(f))) { const f = things.find((o) => o.i > attackAt && o.role === 'foe' && ALIVE.has(o.name)); if (f) f.role = 'hero'; }
  // "With cats as enemies" says it after the thing.
  for (const f of things) if (new RegExp(`\\b${f.name}\\w* (as|are) (the )?(enem|foe|monster|rival|guard)`).test(t)) f.role = 'foe';
  if (things.length === 1 && at >= 0 && BAD.has(things[0].name) && !things[0].as && !/\b(play as|heroself|hero|where)\b/.test(t) && !(!things[0].many && /^(who|that|which|runs?|jumps?|flies|flying|running|jumping|eats?|race|racing|driving)$/.test(things[0].after))) things[0].role = 'foe';
  const me = things.find((f) => f.role === 'me'); if (me) me.role = 'hero';
  // "A gorilla throws barrels and I climb": all of that is against me.
  if (me || meAt > 0) for (const f of things) if (f !== me && f.role === 'hero' && lives(f) && (me || f.i < meAt)) f.role = 'foe';
  for (const f of things) if (f.role === 'thrown') { if (things.some((o) => o.role === 'foe')) f.role = 'foe'; else { f.role = 'none'; raw.hero.weapon = 'shot'; } }
  // "Save the princess from the dragon": who is alive is against you, the rest stands around.
  for (const f of things) if (f.role === 'away') f.role = ALIVE.has(f.name) || DRIVE.has(f.name) ? 'foe' : SCENERY.has(f.name) ? 'prop' : 'prize';
  let kind = '';
  for (const k of ['defend', 'race', 'jump', 'run', 'fly', 'fight', 'quest']) if (score[k] && (!kind || (k === 'quest' && /\b(maze|labyrinth|collect\w*|find|rescu\w+|sav(e|es|ing)|steal\w*|escap\w+|heist|search\w*|deliver\w*|get to|getting to|reach)\b/.test(t) && kind === 'fight' && !/\b(waves?|surviv\w+|arena|horde|fights?|fighting|battle)\b/.test(t)))) kind = k;
  if (/\b(space|star) ?(ship|fighter)/.test(t) && !kind) kind = 'fly';
  if (kind === 'defend' && things.some((f) => f.role === 'hero' && lives(f) && f.i < attackAt) && !/\b(defen|protect|tower)/.test(t)) kind = 'quest';
  if (attack && things.some((f) => BUILDINGS.has(f.name) && f.role !== 'prop' && f.i > attackAt)) kind = 'defend';
  // Who is who.
  const first = things[0];
  for (const f of things) {
    if (f.role === 'none') continue;
    if (f.role === 'ride' && !raw.hero.thing && !things.some((o) => o.role === 'hero' && lives(o))) f.role = 'hero';
    if (f.role === 'ride') { raw.hero.ride = f.name; continue; }
    if (f.role === 'boss') { raw.boss = thingIn(f); continue; }
    if (f.role === 'prop') { raw.props.push({ thing: f.name, ...(f.color ? { color: f.color } : {}) }); continue; }
    if (f.role === 'goal') { if (lives(f) && kind !== 'defend') raw.prizes.push(thingIn(f)); else raw.goal = thingIn(f); continue; }
    if (f.role === 'prize' && f.joined === 'with' && lives(f) && !f.many && !things.some((o) => o.role === 'hero' && lives(o))) { raw.hero = { ...raw.hero, ...thingIn(f) }; continue; }
    if (f.role === 'prize' && BUILDINGS.has(f.name)) { raw.goal = thingIn(f); continue; }
    if (f.role === 'prize') { raw.prizes.push(thingIn(f)); continue; }
    // "A fight between snowmen", "space invaders but with cows".
    if (f.role === 'foe' && f.joined === 'between' && !raw.hero.thing && lives(f)) { raw.hero = { ...raw.hero, ...thingIn(f) }; raw.foes.push(rival(thingIn(f))); continue; }
    if (f.role === 'hero' && f.joined === 'with' && f.many && !raw.hero.thing && lives(f) && /^(fly|fight|run|defend)$/.test(kind)) f.role = 'foe';
    // One dragon is the big one at the end. Small ones come before it.
    if (f.role === 'foe' && f.one && !f.many && !raw.boss && kind !== 'race' && kind !== 'run' && (f.name === 'dragon' || f.size > 1.4)) { raw.boss = { ...thingIn(f), size: 1 }; if (kind !== 'quest') raw.foes.push({ ...thingIn(f), size: 0.7 }); continue; }
    if (f.role === 'foe') { if (kind === 'fly' && f.name === 'asteroid') continue; raw.foes.push(thingIn(f)); continue; }
    const taken = raw.hero.thing, alive = lives(f);
    if (SCENERY.has(f.name) && !(f === first && f.as)) { if (BUILDINGS.has(f.name) && kind === 'defend') raw.goal = thingIn(f); else raw.props.push({ thing: f.name, ...(f.color ? { color: f.color } : {}) }); continue; }
    // "A burger that runs away" plays, "a cheese game" does not.
    if (!alive) { if (!taken && (things.length === 1 || (f === first && !f.many && /^(that|who|which|runs?|jumps?|flies|running|jumping|trying|fights?|escap\w+|with|on|and)$/.test(f.after)))) raw.hero = { ...raw.hero, ...thingIn(f) }; else raw.prizes.push(thingIn(f)); continue; }
    if (attack && kind === 'defend' && !taken && f.i > attackAt) { raw.goal = thingIn(f); continue; }
    if (!taken && (f.as || !(BAD.has(f.name) && (f.many || things.some((o) => o !== f && o.role === 'hero' && ALIVE.has(o.name) && !BAD.has(o.name))))) ) { raw.hero = { ...raw.hero, ...thingIn(f) }; if (f.role === 'hero' && (f.n === 2 || f.joined === 'between') && kind === 'fight') raw.foes.push(rival(thingIn(f))); continue; }
    raw.foes.push(thingIn(f));
  }
  for (const f of found) if (f.role === 'arm' && f.of !== 'foe') { raw.hero.weapon = f.name; if (f.blade) raw.hero.holds = 'sword'; }
  if (found.some((f) => f.role === 'kart') || (kind === 'race' && raw.hero.thing && ALIVE.has(raw.hero.thing) && !raw.hero.ride && !FOUR.has(raw.hero.thing) && /\b(cars?|driv\w+|karts?|cup|grand prix)\b/.test(t))) raw.karts = true; else if (kind === 'race' && ALIVE.has(raw.hero.thing)) raw.karts = false;
  if (WINGS.has(raw.hero.thing) && raw.hero.thing !== 'submarine' && kind === 'fight') kind = 'fly';
  if (!kind) kind = raw.hero.thing === 'tank' ? 'fight' : raw.hero.thing === 'submarine' ? 'quest' : WINGS.has(raw.hero.thing) ? 'fly' : DRIVE.has(raw.hero.thing) ? 'race' : raw.foes.length ? 'fight' : 'quest';
  // "A tank battle", "snowmen at war": they fight each other.
  if (kind === 'fight' && !raw.foes.length && raw.hero.thing && !raw.boss && /\b(battle|duel|war|wars|fight between|versus)\b/.test(t)) raw.foes.push(rival({ ...raw.hero }));
  if (kind === 'race' && raw.hero.ride && raw.hero.ride !== 'kart' && DRIVE.has(raw.hero.ride)) { raw.karts = false; }
  if (/\bboss\b/.test(t) && !raw.boss) raw.boss = raw.foes.length ? { ...raw.foes.at(-1) } : { thing: 'dragon' };
  if (/\bfinal boss\b|\bboss\b/.test(t) && raw.boss && !raw.foes.length && kind === 'fight') raw.foes.push({ thing: 'slime' });
  if (raw.boss && raw.hero.thing === raw.boss.thing && !raw.hero.as && raw.foes.length && things.length > 1 && /\bboss\b/.test(t)) delete raw.hero.thing;
  // Nobody said where: some bring their place with them.
  if (!raw.set && kind !== 'fly') { const o = [raw.hero, ...raw.foes, ...raw.prizes].map((q) => HOME[q.as] ?? HOME[q.thing]).find(Boolean); if (o && !(kind === 'race' && o === 'under')) raw.set = o; }
  // Who swims plays under water.
  if (raw.set === 'sea' && /^(fish|shark|whale|octopus|mermaid|dolphin|submarine)$/.test(raw.hero.thing) && kind !== 'race') raw.set = 'under';
  raw.kind = kind;
  return { raw, unknown, nothing: !things.length && !Object.values(score).some(Boolean) && !raw.set && !found.length };
}
const HOME = { penguin: 'snow', 'polar-bear': 'snow', santa: 'snow', snowman: 'snow', seal: 'snow', skier: 'snow', farmer: 'farm', chicken: 'farm', tractor: 'farm', cowboy: 'desert', mummy: 'desert', cactus: 'desert', dinosaur: 'jungle', monkey: 'jungle', gorilla: 'jungle', zebra: 'savanna', giraffe: 'savanna', lion: 'savanna', kangaroo: 'desert', pirate: 'beach', crab: 'beach', shark: 'under', fish: 'under', octopus: 'under', whale: 'under', dolphin: 'under', mermaid: 'under', submarine: 'under', vampire: 'castle', skeleton: 'castle', ghost: 'grave', witch: 'grave', crocodile: 'swamp', robber: 'city', police: 'city', tank: 'city', chef: 'kitchen', astronaut: 'moon', boat: 'sea', deer: 'forest', squirrel: 'forest', wolf: 'forest', bear: 'forest' };
const lives = (f) => ALIVE.has(f.name) || DRIVE.has(f.name) || WINGS.has(f.name) || f.name === 'cannon';
const rival = ({ ride, weapon, life, jumps, dash, ...o }) => ({ ...o, color: o.color === '#a01522' ? '#2a5fc0' : '#a01522' });
const settingsTitle = (text) => { const o = {}; settings(text, o); return o.title; };

// The name of a thing can come from a link or a model: every sign of it stands for itself.
const exactly = (name) => (typeof name === 'string' && name ? name.replace(/[^a-z0-9]/gi, '\\$&') : '(?!)');

/** The next sentence changes the game. Gives {raw, did, unknown}; did is empty when nothing was understood. */
export function change(text, old) {
  const raw = structuredClone(old), t = ` ${plainly(text)} `, did = [];
  // A whole new idea is a new game.
  if (/^\s*(make|create|build|start|new|i want|give me)?\s*(me\s+)?(a|an)\b.*\b(game|platformer|runner|race|racer|shooter|maze|tower.?defen[cs]e|adventure)\b/i.test(text) && !/^\s*make it\b/i.test(text)) return { ...read(text), did: ['new'], fresh: true };
  settings(t, raw, did); if (settingsTitle(text)) raw.title = settingsTitle(text);
  const { found, unknown } = listen(t, 'any'), things = found.filter((f) => f.name && !['arm', 'kart'].includes(f.role));
  const heroT = /\b(hero|player|character|me|him|her|he|she|my (cat|dog|car|ship))\b/.test(t) || (raw.hero.thing && new RegExp(`\\b${exactly(raw.hero.thing)}\\b`).test(t)), foeT = /\b(enem(y|ies)|foes?|monsters?|rivals?|opponents?|guards?)\b/.test(t) || raw.foes.some((f) => new RegExp(`\\b${exactly(f?.thing)}s?\\b`).test(t)), prizeT = /\b(prizes?|coins?|things to (collect|find))\b/.test(t) || raw.prizes.some((f) => new RegExp(`\\b${exactly(f?.thing)}s?\\b`).test(t));
  const more = /\b(more|extra|another|additional)\b/.test(t), less = /\b(fewer|less|not so many|not as many)\b/.test(t), step = /\b(much|a lot|way|far)\b/.test(t) ? 1.6 : 1.3;
  const speed = /\b(faster|quicker|speed up|fast)\b/.test(t) ? step : /\b(slower|slow down|slow)\b/.test(t) ? 1 / step : 0;
  // "Turn it into a race": the kind changes, who plays stays.
  const to = t.match(/\b(?:into|make (?:it|this)|turn (?:it|this) into|as|now) (?:a |an )?(.*)$/);
  if (to) { const k = KIND_WORDS.find(([, re]) => re.test(to[1]) && /\b(race|racing|kart|platform\w*|runner|endless|maze|tower|shooter|fight|arena|survival|flying|fly|quest|adventure|side.?scroll\w*|waves)\b/.test(to[1])); if (k && k[0] !== raw.kind) { raw.kind = k[0]; delete raw.rounds; delete raw.title; if (k[0] === 'race' && ALIVE.has(raw.hero.thing ?? 'cat') && !FOUR.has(raw.hero.thing)) raw.karts = true; did.push('kind'); } }
  if (speed && !did.includes('kind')) { if (foeT && !heroT) { raw.foeSpeed = clampTo((raw.foeSpeed ?? 1) * speed, 0.4, 2.4); did.push('foes'); } else if (heroT) { raw.hero.speed = clampTo((raw.hero.speed ?? 1) * speed, 0.5, 2); did.push('hero'); } else { raw.hero.speed = clampTo((raw.hero.speed ?? 1) * Math.sqrt(speed), 0.5, 2); raw.foeSpeed = clampTo((raw.foeSpeed ?? 1) * speed, 0.4, 2.4); did.push('speed'); } }
  if (/\b(harder|more difficult|too easy)\b/.test(t)) { raw.hard = clampTo((raw.hard ?? 1) * step, 0.35, 2.5); did.push('hard'); }
  if (/\b(easier|less difficult|too hard|too difficult)\b/.test(t)) { raw.hard = clampTo((raw.hard ?? 1) / step, 0.35, 2.5); did.push('hard'); }
  if ((more || less) && !/\b(more difficult|less difficult)\b/.test(t)) {
    const k = more ? 1.6 : 0.6;
    if (/\b(waves?|rounds?|levels?|laps?)\b/.test(t)) { raw.rounds = clampTo(Math.round((raw.rounds ?? finish(raw).rounds) + (more ? 2 : -1)), 1, 12); did.push('rounds'); }
    else if (/\b(lives|life|hearts?)\b/.test(t)) { raw.hero.life = clampTo((raw.hero.life ?? 3) + (more ? 2 : -1), 1, 9); did.push('life'); }
    else if (/\btime\b/.test(t)) { raw.seconds = clampTo(Math.round((raw.seconds || 90) * k), 15, 900); did.push('time'); }
    else if (foeT) { raw.crowd = clampTo((raw.crowd ?? 1) * k, 0.3, 3); if (raw.kind === 'race') raw.rivals = clampTo((raw.rivals ?? 5) + (more ? 2 : -2), 1, 7); did.push('foes'); }
    else if (prizeT) { raw.count = clampTo(Math.round((raw.count ?? 10) * k), 3, 40); did.push('prizes'); }
  }
  const size = found.length ? 0 : /\b(bigger|larger|giant|huge|big)\b/.test(t) ? 1.4 : /\b(smaller|tiny|small)\b/.test(t) ? 0.7 : 0;
  if (size) { if (foeT) raw.foes = finish(raw).raw.foes.map((f) => ({ ...f, size: clampTo((f.size ?? 1) * size, 0.4, 2.2) })); else raw.hero.size = clampTo((raw.hero.size ?? 1) * size, 0.5, 2); did.push(foeT ? 'foes' : 'hero'); }
  const drops = /\b(remove|delete|without|no|take away|drop)\b/.test(t);
  if (drops) {
    if (/\b(enem(y|ies)|foes|monsters)\b/.test(t)) { raw.foes = []; raw.noFoes = true; delete raw.boss; did.push('foes'); }
    if (/\bboss\b/.test(t)) { delete raw.boss; did.push('boss'); }
    if (/\b(weapon|gun|sword|shooting)\b/.test(t)) { raw.hero.weapon = 'none'; delete raw.hero.holds; did.push('weapon'); }
    if (/\bkarts?\b/.test(t)) { raw.karts = false; did.push('hero'); }
    for (const f of things) { const n = raw.foes.length + raw.prizes.length + raw.props.length + (raw.hero.wears?.length ?? 0); raw.foes = raw.foes.filter((o) => o.thing !== f.name); raw.prizes = raw.prizes.filter((o) => o.thing !== f.name); raw.props = raw.props.filter((o) => o.thing !== f.name); if (raw.hero.wears) raw.hero.wears = raw.hero.wears.filter((o) => (o.name ?? o) !== f.name); if (raw.boss?.thing === f.name) delete raw.boss; if (raw.foes.length + raw.prizes.length + raw.props.length + (raw.hero.wears?.length ?? 0) < n) did.push('less'); }
    if (raw.foes.length === 0 && old.foes.length) raw.noFoes = true;
    return { raw, did: [...new Set(did)], unknown };
  }
  if (/\bboss\b/.test(t) && !found.some((f) => f.role === 'boss')) { raw.boss = things.length ? thingIn(things.shift()) : { thing: raw.foes.at(-1)?.thing ?? 'dragon' }; did.push('boss'); }
  if (/\b(another|new|different) (map|level|track|maze|world|layout)\b|\bshuffle\b/.test(t)) { raw.seed = (raw.seed * 7 + 13) % 1e9; did.push('map'); }
  for (const f of found) if (f.role === 'arm') { raw.hero.weapon = f.name; if (f.blade) raw.hero.holds = 'sword'; else delete raw.hero.holds; did.push('weapon'); }
  if (found.some((f) => f.role === 'kart') && raw.kind === 'race') { raw.karts = true; did.push('hero'); }
  // "Play as a panda", "make the hero a robot", "the hero is a fox"
  const asHero = /\b(play as|be an?|hero (is|be|should be|to be)|hero an? |hero (in)?to|instead of (him|her|the hero)|change the (hero|player|character)|make (me|him|her|the (hero|player|character)) an? )\b/.test(t) || /\b(make|turn) (me|him|her|the (hero|player|character)) (into )?an? /.test(t);
  const swap = t.match(/\b(?:replace|swap|change)\s+(?:the )?([a-z-]+)\s+(?:with|for|to|into|by)\b/) ?? t.match(/\b(?:enemies|foes) (?:are|into|to|should be)\b/);
  const wear = things.filter((f) => ['hat', 'crown', 'helmet'].includes(f.name)); for (const f of wear) if (/\b(give|wear|wears|wearing|add|put|with)\b/.test(t) && !foeT) { raw.hero.wears = [...(raw.hero.wears ?? []).filter((o) => (o.name ?? o) !== f.name), f.color ? { name: f.name, color: f.color } : f.name]; did.push('hero'); things.splice(things.indexOf(f), 1); }
  for (const w of tokens(t)) { const g = thingOf(w); if (g?.kind === 'worn') { raw.hero.wears = [...(raw.hero.wears ?? []).filter((o) => (o.name ?? o) !== g.name), g.name]; did.push('hero'); } }
  let swapped = false;
  for (const f of things) {
    if (did.includes('place') && SET_OF.has(f.name)) continue;
    if (f.role === 'boss') { raw.boss = thingIn(f); did.push('boss'); continue; }
    if (f.role === 'ride') { raw.hero.ride = f.name; did.push('hero'); continue; }
    if (asHero) { const { speed: s, life, weapon, jumps, dash } = raw.hero; raw.hero = { ...JSON.parse(JSON.stringify({ speed: s, life, weapon, jumps, dash })), ...thingIn(f) }; did.push('hero'); continue; }
    const from = swap?.[1] && thingOf(swap[1]);
    if (swap && (!swap[1] || from)) {
      if (from && from.name === f.name && !swapped) { swapped = true; continue; }
      const put = (list) => { const i = list.findIndex((o) => !from || o.thing === from.name); if (i < 0) return false; if (from) list[i] = thingIn(f); else { if (!swapped) list.length = 0; swapped = true; list.push(thingIn(f)); } return true; };
      const full = finish(raw).raw; if (!raw.foes.length) raw.foes = full.foes; if (!raw.prizes.length) raw.prizes = full.prizes;
      if (put(raw.foes)) { did.push('foes'); continue; } if (put(raw.prizes)) { did.push('prizes'); continue; }
      if (from && raw.hero.thing === from.name) { raw.hero = { ...raw.hero, ...thingIn(f) }; did.push('hero'); continue; }
      if (from && !raw.hero.thing && full.hero.thing === from.name) { raw.hero = { ...raw.hero, ...thingIn(f) }; did.push('hero'); continue; }
    }
    // A colour for something that is there.
    const there = [raw.hero, ...raw.foes, ...raw.prizes, ...(raw.boss ? [raw.boss] : [])].find((o) => o.thing === f.name);
    if (there && (f.color || f.matter || f.size || f.speed)) { Object.assign(there, thingIn(f)); did.push('look'); continue; }
    const full = finish(raw).raw;
    if (f.role === 'prize' || (f.role !== 'foe' && !foeT && !ALIVE.has(f.name) && !SCENERY.has(f.name) && !DRIVE.has(f.name) && !WINGS.has(f.name) && f.name !== 'bomb')) { raw.prizes = [...(raw.prizes.length ? raw.prizes : []), thingIn(f)].slice(-3); did.push('prizes'); continue; }
    if (SCENERY.has(f.name) && f.role !== 'foe') { raw.props = [...(raw.props.length ? raw.props : full.props), { thing: f.name }].slice(-5); did.push('props'); continue; }
    if (f.role === 'goal') { raw.goal = thingIn(f); did.push('goal'); continue; }
    delete raw.noFoes; raw.foes = [...(raw.foes.length ? raw.foes : old.noFoes ? [] : full.foes).filter((o) => o.thing !== f.name), thingIn(f)].slice(-4); did.push('foes');
  }
  if (!things.length && !foeT) { // "make him gold"
    const w = tokens(t).find((x) => COLORS[x] || LOOKS[x]);
    if (w && !did.includes('hero') && !did.includes('style')) { raw.hero = { ...finish(raw).raw.hero, ...raw.hero, color: LOOKS[w]?.[0] ?? COLORS[w], ...(LOOKS[w] ? { matter: LOOKS[w][1] } : {}) }; did.push('hero'); }
  }
  return { raw, did: [...new Set(did)], unknown };
}

/* ---------- from the choices to a whole game ---------- */

const clampTo = (v, a, b) => Math.min(b, Math.max(a, v));
const num = (v, a, b, or) => (typeof v === 'number' && Number.isFinite(v) ? clampTo(v, a, b) : or);
const HEROES = { fight: 'samurai', quest: 'fox', run: 'cat', jump: 'frog', race: 'panda', fly: 'spaceship', defend: 'cannon' };
const FOES = { fight: ['zombie', 'slime', 'bat'], quest: ['ghost'], run: ['cactus', 'rock', 'barrel'], jump: ['slime', 'crab'], race: ['fox', 'robot', 'penguin', 'pig', 'frog'], fly: ['ufo', 'bat'], defend: ['slime', 'zombie', 'wolf'] };
const PRIZES = { fight: ['gem'], quest: ['gem'], run: ['coin'], jump: ['coin'], race: ['coin'], fly: ['star'], defend: ['coin'] };
const ROUNDS = { fight: 5, quest: 2, run: 1, jump: 2, race: 3, fly: 5, defend: 6 };
const MOST = { fight: 12, quest: 6, run: 1, jump: 6, race: 9, fly: 12, defend: 12 };

const hex = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : undefined);
/** Only known things, colours and sizes get through: raw can come from a link or from a model. */
function look(o, or, shapes) {
  if (typeof o === 'string') o = { thing: o };
  const own = o && typeof o.thing === 'string' && shapes && Object.hasOwn(shapes, o.thing), name = own ? o.thing : (o && typeof o.thing === 'string' && (Object.hasOwn(THINGS, o.thing) ? o.thing : thingOf(o.thing)?.kind === 'thing' ? thingOf(o.thing).name : '')) || or;
  if (!name) return null;
  const out = { thing: name };
  if (own) out.own = true;
  if (typeof o?.like === 'string' && Object.hasOwn(LIKE, o.like)) out.like = o.like;
  if (typeof o?.as === 'string' && Object.hasOwn(ROLES, o.as) && ROLES[o.as].thing === name) out.as = o.as;
  if (hex(o?.color)) out.color = o.color.toLowerCase(); else if (typeof o?.color === 'string' && Object.hasOwn(COLORS, o.color)) out.color = COLORS[o.color];
  if (['matte', 'gloss', 'metal', 'glass', 'fur', 'cloth', 'wood', 'stone', 'glow'].includes(o?.matter)) out.matter = o.matter;
  const wears = (Array.isArray(o?.wears) ? o.wears : []).slice(0, 4).map((w) => ({ name: thingOf(String(w?.name ?? w))?.name, color: hex(w?.color) })).filter((w) => ['hat', 'crown', 'helmet', 'sunglasses', 'glasses', 'scarf', 'bowtie'].includes(w.name));
  if (wears.length) out.wears = wears.map((w) => (w.color ? w : w.name));
  if (o?.holds === 'sword') out.holds = 'sword';
  if (typeof o?.ride === 'string' && (DRIVE.has(o.ride) || FOUR.has(o.ride) || WINGS.has(o.ride) || /^(dragon|dinosaur|turtle|dolphin)$/.test(o.ride))) out.ride = o.ride;
  if (hex(o?.paint)) out.paint = o.paint;
  out.size = num(o?.size, 0.4, 2.5, 1); out.speed = num(o?.speed, 0.4, 2.2, 1);
  return out;
}
const keyOf = (o) => JSON.stringify([o.thing, o.color ?? 0, o.matter ?? 0, o.wears ?? 0, o.holds ?? 0, o.ride ?? 0, o.paint ?? 0]);

/** The parts of one thing, dressed, on what it rides. */
export function partsOf(o, shapes) {
  if (o.own) return structuredClone(shapes[o.thing]);
  const thing = { name: o.thing, color: o.color ?? null, matter: o.matter ?? null, size: 1, text: '', wears: (o.wears ?? []).map((w) => (typeof w === 'string' ? { name: w } : w)), holds: o.holds ? { name: o.holds } : null, group: 1, link: null, of: null };
  if (!o.ride) return build(thing).groups;
  const small = DRIVE.has(o.ride) || WINGS.has(o.ride) ? 0.62 : 0.8;
  return layOut({ things: [{ ...thing, size: small, link: 'on', of: 2 }, { name: o.ride, color: o.paint ?? null, matter: null, size: 1, text: '', wears: [], holds: null, group: 2, link: null, of: null }] });
}
function sizeOf(o, shapes) {
  if (!o.own && !o.ride) { const b = build({ name: o.thing, wears: (o.wears ?? []).map((w) => (typeof w === 'string' ? { name: w } : w)) }); return { h: b.height, w: b.wide, d: b.deep, gait: gait(o.thing) }; }
  let h = 0.2, w = 0.2, d = 0.2; for (const g of partsOf(o, shapes)) for (const q of g) if (!q.cut) { const r = Math.min(1, Math.max(...q.size.slice(0, q.shape === 'ring' ? 2 : 3))); h = Math.max(h, q.at[1] + r * 0.8); w = Math.max(w, Math.abs(q.at[0]) + r * 0.6); d = Math.max(d, Math.abs(q.at[2]) + r * 0.8); }
  return { h, w, d, gait: o.own ? 3 : FOUR.has(o.ride) ? 2 : 0 };
}

const ODD = { Mouse: 'Mice', Person: 'People', Police: 'Police', Thief: 'Thieves', Goose: 'Geese', Tuna: 'Tuna', Honey: 'Honey', Bread: 'Bread', Cheese: 'Cheese', Sushi: 'Sushi', Gold: 'Gold', Deer: 'Deer', Children: 'Children', Trashcan: 'Trash Cans' };
const title = (g) => { const n = (o) => { const x = o.as ?? o.thing, up = (v) => v.split('-').map((q) => q[0].toUpperCase() + q.slice(1)).join(' '), w = o.like ? `${o.like} ${up(x)}` : up(x); return w[0].toUpperCase() + w.slice(1); }, many = (o) => { const w = n(o); return ODD[w] ?? (/^(Fish|Octopus)$/.test(w) ? w : /(s|x|ch|sh)$/.test(w) ? `${w}es` : /[^aeo]y$/.test(w) ? `${w.slice(0, -1)}ies` : /f$/.test(w) ? `${w.slice(0, -1)}ves` : /^(Sheep|Fish|Octopus)$/.test(w) ? w : `${w}s`); }; const h = n(g.hero);
  return { fight: g.foes[0] ? `${h} vs ${many(g.foes[0])}` : `${h} Arena`, quest: `${h} and the ${g.prizes[0].count === 1 ? n(g.prizes[0]) : many(g.prizes[0])}`, run: `${h} Run`, jump: `${h} Jump`, race: g.karts ? `${h} Kart Cup` : `${h} Race`, fly: g.foes[0] ? `${h} vs ${many(g.foes[0])}` : `${h} Flight`, defend: `Defend the ${n(g.goal)}` }[g.kind]; };

/** Everything the rules and the screen need. */
export function finish(given) {
  const o = given && typeof given === 'object' ? given : {}, kind = KINDS.includes(o.kind) ? o.kind : 'quest', shapes = o.shapes && typeof o.shapes === 'object' ? o.shapes : null;
  const setName = Object.hasOwn(SETS, o.set) ? o.set : kind === 'fly' ? 'space' : kind === 'race' ? 'forest' : 'day', S = SETS[setName];
  const list = (v, or, most) => { const l = (Array.isArray(v) ? v : []).slice(0, most).map((x) => look(x, '', shapes)).filter(Boolean); return l.length ? l : or.map((x) => look(x, '')); };
  const h = o.hero && typeof o.hero === 'object' ? o.hero : {}, base = look(h.thing || h.wears || h.color ? h : HEROES[kind], HEROES[kind], shapes);
  const karts = kind === 'race' && !DRIVE.has(base.thing) && !WINGS.has(base.thing) && !base.ride && o.karts !== false && (o.karts === true || !FOUR.has(base.thing));
  if (kind === 'race' && karts) { base.ride = 'kart'; base.paint = '#e0412e'; }
  if (kind !== 'race' && base.ride === 'kart') delete base.ride;
  const weapon = ['none', 'shot', 'sword'].includes(h.weapon) ? h.weapon : kind === 'fight' ? (['samurai', 'knight', 'ninja', 'pirate'].includes(base.thing) ? 'sword' : 'shot') : 'none';
  if (weapon === 'sword' && ['person', 'cat', 'dog', 'bear', 'panda', 'fox', 'robot', 'ninja', 'samurai', 'pirate', 'skeleton', 'zombie', 'astronaut', 'monkey', 'lion', 'rabbit', 'penguin'].includes(base.thing)) base.holds = 'sword';
  const hero = { ...base, key: keyOf(base), weapon, life: Math.round(num(h.life, 1, 9, kind === 'fight' ? 5 : kind === 'fly' ? 5 : 3)), dash: h.dash !== false, jumps: Math.round(num(h.jumps, 1, 3, 2)), speed: num(h.speed, 0.5, 2, 1) };
  const way = (f) => { const n = NATURE[f.thing] ?? [1, 1, 'chase'], given0 = (Array.isArray(o.foes) ? o.foes : []).find((q) => q?.thing === f.thing) ?? {}; return { ...f, key: keyOf(f), speed: clampTo(n[0] * f.speed * num(o.foeSpeed, 0.4, 2.5, 1), 0.3, 2.4), life: num(given0.life, 1, 20, n[1] * (f.size > 1.3 ? 2 : 1)), way: ['chase', 'jump', 'shoot', 'wave'].includes(given0.way) ? given0.way : n[2] }; };
  // Who is not named fits the place. Games from before this rule (no v) keep the foes they had.
  const wild = o.v >= 2 && S.foes && /^(quest|jump|fight|defend)$/.test(kind) ? (S.foes.includes(' ') ? S.foes.split(' ') : [S.foes, ...FOES[kind]]) : FOES[kind];
  let foes = o.noFoes && kind !== 'defend' ? [] : list(o.foes, kind === 'race' && !karts ? [base.ride && !DRIVE.has(base.thing) ? 'person' : base.thing] : wild.filter((f) => f !== base.thing).slice(0, 3), 4);
  const rawFoes = foes.map(({ size, speed, ...f }) => ({ ...f, ...(size !== 1 ? { size } : {}), ...(speed !== 1 ? { speed } : {}) }));
  const rivals = Math.round(num(o.rivals, 1, 7, 5));
  if (kind === 'race' && foes.length) { const paint = ['#2f6fd0', '#e6b13a', '#4aa35a', '#8a5cd0', '#e88ab0', '#3fb5b0', '#d8d4ca']; foes = Array.from({ length: rivals }, (_, i) => { const f = { ...foes[i % foes.length] }; if (karts && !DRIVE.has(f.thing)) { f.ride = 'kart'; f.paint = paint[i]; } else if (DRIVE.has(f.thing) || base.ride) { if (base.ride && !DRIVE.has(f.thing)) f.ride = base.ride; if (f.ride) f.paint = paint[i]; else f.color ??= paint[i]; } else if (f.thing === base.thing) f.color ??= ['#3a2c24', '#d9c6a3', '#8c8a87', '#1f1c1a', '#b9824e', '#f0e6cf', '#6b3a2a'][i]; return f; }); }
  foes = foes.map(way);
  const b = o.boss && kind !== 'run' && kind !== 'race' ? look(o.boss, 'dragon', shapes) : null, boss = b && { ...b, key: keyOf(b), size: clampTo(b.size, 0.7, 1.4), life: num(o.boss.life, 5, 200, 26 * Math.sqrt(num(o.hard, 0.35, 2.5, 1))) };
  const prizes = list(o.prizes, PRIZES[kind], 3).map((p) => ({ ...p, key: keyOf(p) }));
  // What only stands around must not look like a foe or a prize.
  const shown = new Set([...foes, ...prizes].map((f) => f.thing));
  const props = list(o.props?.length ? [...o.props, ...(o.props.length < 2 ? S.props.split(' ').slice(0, 2) : [])] : null, S.props.split(' '), 6).filter((p, i, all) => !(o.v >= 2) || !shown.has(p.thing) || all.every((q) => shown.has(q.thing))).map((p) => ({ ...p, key: keyOf(p) }));
  const goal = look(o.goal, { quest: 'portal', defend: 'castle', fight: 'flag', fly: 'planet' }[kind] ?? 'flag', shapes); goal.key = keyOf(goal);
  const rock = look(setName === 'space' || S.place === 'moon' || S.place === 'mars' || S.time === 'night' ? 'asteroid' : 'cloud', 'asteroid'); if (rock.thing === 'cloud') rock.color = '#7d8594'; rock.key = keyOf(rock);
  const towers = ['cannon', 'cannon', 'cannon'].map((x, i) => { const t = look({ thing: i === 0 && kind === 'defend' && base.thing !== 'cannon' ? base.thing : ['cannon', 'dragon', 'wizard'][i], ...(i === 0 && base.color ? { color: base.color } : {}) }, x); return { ...t, key: keyOf(t) }; });
  const extra = ['heart', ...(kind === 'jump' ? ['spikes', 'flag'] : [])].map((t) => ({ ...look(t, t), key: t }));
  const g = {
    v: 1, kind, seed: Math.floor(num(o.seed, 0, 1e9, 7)), set: setName, place: S.place, time: ['night', 'sunset'].includes(o.time) ? o.time : o.time === '' && o.set ? S.time ?? '' : S.time ?? '', style: STYLES.includes(o.style) ? o.style : 'clean', view: ['top', 'eyes', 'behind'].includes(o.view) ? o.view : 'auto',
    floor: S.floor ?? '', grass: !!S.grass, stone: !!S.stone, wall: S.wall, top: S.top, road: kind === 'race' && base.thing === 'boat' && S.place === 'sea' ? '#4aa3c4' : S.road, sky: kind === 'fly' && S.place === 'space',
    hero, foes, boss, prizes, props, goal, rock, towers, karts, rivals: foes.length ? rivals : 0, maze: !!o.maze, endless: !!o.endless && kind === 'run',
    rounds: Math.round(num(o.rounds, 1, MOST[kind], ROUNDS[kind] + (kind === 'race' && o.v >= 2 ? 1 : 0))), count: Math.round(num(o.count, 3, 40, 8)), seconds: Math.round(num(o.seconds, 0, 1800, 0)), length: num(o.length, 100, 5000, 700),
    hard: num(o.hard, 0.35, 2.5, 1), crowd: num(o.crowd, 0.3, 3, 1),
  };
  if (kind === 'defend' && !foes.length) g.foes = ['slime'].map((x) => way(look(x, x)));
  if (kind === 'quest' || kind === 'jump') g.count = Math.round(num(o.count, 3, 40, 8));
  const cast = new Map(); for (const x of [hero, ...g.foes, ...(boss ? [boss] : []), ...prizes, ...props, goal, ...(kind === 'fly' ? [rock] : []), ...(kind === 'defend' ? towers : []), ...extra]) if (!cast.has(x.key)) cast.set(x.key, x);
  g.title = typeof o.title === 'string' && o.title.trim() ? o.title.trim().slice(0, 44) : title(g);
  // The same choices with nothing left open: what a change starts from.
  const plain = ({ key, own, life, way: w, ...x }) => x;
  g.raw = { ...o, kind, set: setName, hero: { ...plain(look(h.thing ? h : HEROES[kind], HEROES[kind], shapes)), ...h }, foes: rawFoes, prizes: prizes.map(plain), props: props.map(plain) };
  return Object.defineProperties(g, { cast: { value: cast }, shapes: { value: shapes } });
}
export const sizesOf = (g) => Object.fromEntries([...g.cast].map(([k, o]) => [k, sizeOf(o, g.shapes)]));

/** Plays it before you do. When the robot never gets through, the game becomes easier. */
export function balance(raw, tries = 4) {
  let g = finish(raw), sizes = sizesOf(g), wins = 0, best = null, robot = null, eased = 0; // best: the fastest win. robot: what a player is measured against
  if (g.endless) return { g, sizes, wins: 1, tries: 1, best: null, eased };
  for (let round = 0; round < 5; round++) {
    wins = 0; best = robot = null;
    for (let i = 0; i < tries; i++) { const r = tryOut({ ...g, seed: g.seed + i * 101 * (g.kind === 'fight' || g.kind === 'fly' ? 1 : 0) }, sizes, g.seconds ? g.seconds * g.rounds + 60 : 420); if (r.won) { wins++; if (!best || r.time < best.time) best = r; robot = { time: Math.max(r.time, robot?.time ?? 0), score: Math.min(r.score, robot?.score ?? 1e9) }; } if (g.kind !== 'fight' && g.kind !== 'fly') { if (r.won) wins = tries; break; } }
    if (wins || round === 4) break;
    eased++; raw = { ...raw, hard: clampTo((raw.hard ?? 1) * 0.75, 0.35, 2.5), ...(g.seconds ? { seconds: Math.round(g.seconds * 1.3) } : {}) }; g = finish(raw); sizes = sizesOf(g);
  }
  return { g, sizes, wins, tries, best, robot, eased, raw };
}

/* ---------- a game written by a model ---------- */

export const MODEL_PROMPT = `You design small 3D games. Answer with one JSON object only, no other text.
{"kind":"fight|quest|run|jump|race|fly|defend","title":"...","set":"${Object.keys(SETS).join('|')}","time":"|night|sunset","style":"clean|pixel|dots","view":"auto|top|eyes","hero":{"thing":"...","color":"#rrggbb","wears":["crown"],"weapon":"none|shot|sword","speed":1,"life":3,"jumps":2},"foes":[{"thing":"...","color":"#rrggbb","speed":1,"life":1,"size":1,"way":"chase|jump|shoot|wave"}],"boss":{"thing":"..."} or null,"prizes":[{"thing":"..."}],"props":[{"thing":"..."}],"goal":{"thing":"..."},"rounds":4,"count":8,"seconds":0,"hard":1,"maze":false,"karts":false}
kinds: fight = waves of foes in an arena; quest = find all prizes past guards, then the way out (maze: true for a maze); run = an endless track with three lanes; jump = platforms from the side; race = laps against rivals (foes are the rivals); fly = fly forward and shoot; defend = place towers along a path.
rounds = waves, levels or laps. count = prizes in one level. seconds = 0 for no clock. hard from 0.5 to 2. speed and size from 0.5 to 2.
"thing" is one of: ${Object.keys(THINGS).join(' ')}.
Something else? Build it: add "shapes":{"name":{"groups":[{"parts":[{"shape":"ball","at":[x,y,z],"size":[...],"color":"#rrggbb","matter":"matte","melt":0.05}]}]}} and use that name as the thing. y is up, the ground is y=0, the front looks towards +z, one unit is about its whole height, 8 to 40 parts. Shapes and half sizes: ball [x,y,z]; box [x,y,z]; tube [radius, half height]; cone [bottom radius, top radius, half height]; ring [radius, thickness]; stick has "from","to" and size [start radius, end radius]. matter: matte gloss metal glass fur cloth wood stone glow.
Leave out what the idea does not need. Pick the kind that is closest to the idea.`;

/** Reads the JSON of a model. Gives raw, or null. */
export function fromModel(text, idea = '') {
  const from = text.indexOf('{'), to = text.lastIndexOf('}');
  if (from < 0 || to <= from) return null;
  let o; try { o = JSON.parse(text.slice(from, to + 1)); } catch { return null; }
  if (!o || typeof o !== 'object' || !KINDS.includes(o.kind)) return null;
  const shapes = {};
  if (o.shapes && typeof o.shapes === 'object') for (const [name, s] of Object.entries(o.shapes).slice(0, 6)) { const key = name.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24); if (!key || Object.hasOwn(THINGS, key)) continue; const groups = shapesFrom(JSON.stringify(s)); if (groups) shapes[key] = groups; }
  const lower = (x) => (x && typeof x === 'object' && typeof x.thing === 'string' ? { ...x, thing: x.thing.toLowerCase().replace(/[^a-z0-9-]/g, '') } : x);
  const raw = { ...o, hero: lower(o.hero) ?? {}, foes: (Array.isArray(o.foes) ? o.foes : []).map(lower), prizes: (Array.isArray(o.prizes) ? o.prizes : []).map(lower), props: (Array.isArray(o.props) ? o.props : []).map(lower), boss: lower(o.boss), goal: lower(o.goal), seed: seedOf(idea || text) };
  delete raw.shapes; if (Object.keys(shapes).length) raw.shapes = shapes;
  return raw;
}
/** A saved game from a file, or null. Its link is left out: it would be shared as if it were the person's own. */
export function cleanGame(g) {
  try {
    if (!g || typeof g !== 'object' || !/^[\w-]{1,64}$/.test(g.id) || !g.raw || typeof g.raw !== 'object' || Array.isArray(g.raw) || JSON.stringify(g.raw).length > 200_000) return null;
    const best = num(g.best, 0, 1e9, 0), marks = (Array.isArray(g.marks) ? g.marks : []).slice(0, 3).map((m) => m === true);
    return { id: g.id, title: String(finish(g.raw).title).slice(0, 120), raw: g.raw, said: (Array.isArray(g.said) ? g.said : []).filter((t) => typeof t === 'string').slice(0, 50).map((t) => t.slice(0, 1000)), when: num(g.when, 0, Date.now(), 0), ...(best ? { best } : {}), ...(marks.length ? { marks } : {}) };
  } catch { return null; } // damaged: the others still come
}
export { makeWorld };
