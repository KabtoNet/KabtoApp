// What Kabto understands of a game, what a link or a model may send, and whether every kind of game can be won.
// node tests/games_test.mjs
import assert from 'node:assert/strict';
import { KINDS, balance, change, finish, fromModel, partsOf, read, sizesOf } from '../app/js/games.js';
import { STEP, goals, later, makeWorld, noInput, reached, tryOut } from '../app/js/game-rules.js';
import { toNumbers } from '../app/js/scene3d.js';
import { FRENCH, LATER, LATER_FRENCH, WISHES, count } from './game_wishes.mjs';

const game = (t) => finish(read(t).raw), who = (l) => l.map((o) => o.thing).join(' ');
const tests = {
  'the kind of game'() {
    for (const [t, k] of [['a cat fights zombies', 'fight'], ['zombie game', 'fight'], ['a mouse collects cheese', 'quest'], ['a penguin runs and dodges bears', 'run'], ['an endless runner with a fox', 'run'], ['a frog platformer', 'jump'], ['kart racing', 'race'], ['a horse race', 'race'], ['a spaceship fights ufos', 'fly'], ['a plane shoots ufos over the sea', 'fly'], ['defend the castle against wolves', 'defend'], ['zombies attack my house', 'defend'], ['tower defense', 'defend'], ['a maze with ghosts', 'quest']]) assert.equal(game(t).kind, k, t);
  },
  'who is who'() {
    let g = game('a ninja cat with a crown fights zombies and bats, with a dragon boss, at night in the snow');
    assert.equal(g.hero.thing, 'cat'); assert.equal(g.title, 'Ninja Cat vs Zombies'); assert(g.hero.wears.includes('crown')); assert.equal(who(g.foes), 'zombie bat'); assert.equal(g.boss.thing, 'dragon'); assert.equal(g.set, 'snow'); assert.equal(g.time, 'night');
    g = game('a mouse steals cheese in a maze with cats as enemies, 90 seconds'); assert.equal(g.hero.thing, 'mouse'); assert.equal(who(g.prizes), 'cheese'); assert.equal(who(g.foes), 'cat'); assert(g.maze); assert.equal(g.seconds, 90);
    g = game('a red car race with 5 laps'); assert.equal(g.hero.color, '#c2281f'); assert.equal(g.rounds, 5); assert.equal(g.foes.length, 5); assert(!g.karts);
    assert.equal(read('a platypus collects bananas').unknown[0].word, 'platypus'); assert(read('hello').nothing);
  },
  'what a wish asks for is in the game'() { // node tests/game_wishes.mjs lists what is missing. These numbers only go up.
    for (const [name, list, least] of [['English', WISHES, 240], ['French', FRENCH, 45], ['later, English', LATER, 83], ['later, French', LATER_FRENCH, 18]]) { const c = count(list); assert(c.shown >= least, `${name}: ${c.shown} of ${c.asked}, it was ${least}. ${c.missing.map(([t, no]) => `${t}: ${no}`).join('; ')}`); }
  },
  'the next sentence changes it'() {
    let raw = read('a cat fights zombies').raw; const say = (t) => { const r = change(t, raw); assert(r.did.length, t); raw = r.raw; return finish(raw); };
    assert.equal(say('add a dragon boss').boss.thing, 'dragon'); assert.equal(who(say('add wolves').foes), 'zombie wolf'); assert.equal(who(say('replace zombies with robots').foes), 'robot wolf');
    assert.equal(say('make the hero a panda').hero.thing, 'panda'); assert.equal(say('8 waves').rounds, 8); assert(say('faster').hero.speed > 1); assert.equal(say('in the snow').set, 'snow'); assert.equal(say('at night').time, 'night'); assert.equal(say('pixel style').style, 'pixel');
    assert.equal(say('give the hero a sword').hero.weapon, 'sword'); assert(say('more enemies').crowd > 1); assert(say('easier').hard < 1); assert.equal(say('remove the boss').boss, null); const g = say('turn it into a race'); assert.equal(g.kind, 'race'); assert.equal(g.hero.thing, 'panda');
    assert.equal(change('hmm okay', raw).did.length, 0); assert(change('make a platformer with a frog', raw).fresh);
  },
  'the same sentence gives the same game'() { const a = game('a fox collects gems'), b = game('a fox collects gems'); assert.equal(JSON.stringify(a), JSON.stringify(b)); const run = (g) => JSON.stringify(tryOut(g, sizesOf(g))); assert.equal(run(a), run(b)); },
  'a robot can win every kind, and what it cannot win becomes easier'() {
    for (const t of ['a samurai fights zombies', 'a robot shoots bats', 'a fox collects gems', 'a mouse collects cheese in a maze with cats as enemies', 'a cat runner', 'a frog platformer with a boss', 'a kart race', 'a spaceship fights ufos with a boss', 'defend the castle against wolves']) for (let i = 0; i < 3; i++) { const b = balance({ ...read(t).raw, seed: i * 977 + 5 }); assert(b.wins, `${t}, map ${i}`); }
  },
  'there is something to reach, and the next round can be won too'() {
    for (const t of ['a cat fights zombies', 'a fox collects gems', 'a cat runner', 'a frog platformer', 'a kart race', 'a spaceship fights ufos', 'defend the castle against wolves']) {
      const b = balance(read(t).raw), list = goals(b.g, b.robot); assert.equal(list.length, 3, t); assert(list.every(([, n]) => Number.isFinite(n)), t);
      const w = makeWorld(b.g, b.sizes ?? sizesOf(b.g)); assert.deepEqual(reached(list, w), [false, false, false]); for (let n = 0; n < 420 / STEP && w.state !== 'won' && w.state !== 'lost'; n++) { w.tick(STEP, w.bot()); w.events.length = 0; } if (w.state === 'won') { assert(reached(list, w)[0], t); if (list[2][0] !== 'hearts') assert(reached(list, w)[2], `${t}: the robot reaches what it set`); }
      const g = later(b.g, 4); assert(g.hard > b.g.hard && g.seed !== b.g.seed); assert([1, 0.82, 0.67, 0.55].some((e) => tryOut(later(b.g, 4, e), sizesOf(b.g), 300).won), t);
    }
    assert.equal(goals(game('an endless runner with a fox'), null)[2][1], 1600);
  },
  'games from before keep what they had'() { // stored games and old links hold choices without a version
    const g = finish({ kind: 'quest', seed: 5, hero: {}, foes: [], prizes: [], props: [] }); assert.equal(who(g.foes), 'ghost'); assert.equal(finish({ kind: 'race', seed: 5 }).rounds, 3);
    for (const [t, title, kind] of [['A mouse steals cheese in a maze guarded by cats', 'Mouse', 'quest'], ['A kart race on the beach', 'Panda Kart Cup', 'race'], ['A spaceship fights ufos with a dragon boss', 'Spaceship vs Ufos', 'fly']]) { const h = game(t); assert(h.title.startsWith(title), h.title); assert.equal(h.kind, kind); }
  },
  'a player who does nothing does not win'() { for (const t of ['a cat fights zombies', 'a penguin runner', 'a fox collects gems', 'a frog platformer', 'defend the castle against wolves']) { const g = game(t), w = makeWorld(g, sizesOf(g)); for (let n = 0; n < 200 / STEP && (w.state === 'play' || w.state === 'choose'); n++) { w.tick(STEP, noInput()); w.events.length = 0; } assert.notEqual(w.state, 'won', t); } },
  'everything drawn has a model, and every number is a number'() {
    for (const kind of KINDS) for (const view of ['auto', 'eyes']) { const g = finish({ kind, seed: 3, view, boss: { thing: 'dragon' }, hero: { weapon: 'sword' } }), w = makeWorld(g, sizesOf(g)); for (let n = 0; n < 2400 && w.state !== 'lost' && w.state !== 'won'; n++) { w.tick(STEP, w.bot()); if (n % 60) continue; w.draw((key, x, y, z, o = {}) => { assert(key[0] === '*' || g.cast.has(key), `${kind}: ${key}`); assert([x, y, z, o.k ?? 1, o.yaw ?? 0].every(Number.isFinite), `${kind} ${key}`); }); const c = w.camera(); assert([...c.eye, ...c.at, c.fov].every(Number.isFinite), kind); assert(w.hud().goal); } for (const o of g.cast.values()) assert(toNumbers(partsOf(o, g.shapes)).numbers.every(Number.isFinite), o.thing); }
  },
  'a link or a model cannot send anything but a game'() {
    assert.equal(fromModel('no'), null); assert.equal(fromModel('{"kind":"virus"}'), null);
    const raw = fromModel('Here: {"kind":"quest","title":"<b>x</b>","hero":{"thing":"platypus","speed":1e9,"life":-4,"color":"url(x)"},"foes":[{"thing":"__proto__"},{"thing":"Wolf","size":99}],"prizes":"all","rounds":1e9,"count":"many","shapes":{"platypus":{"groups":[{"parts":[{"shape":"ball","at":[0,0.5,0],"size":[0.4,0.5,0.6],"color":"#ffffff"}]}]},"cat":{"groups":[]}}}');
    const g = finish(raw); assert.equal(g.hero.thing, 'platypus'); assert(g.hero.own); assert.equal(g.hero.speed, 2); assert.equal(g.hero.life, 1); assert.equal(g.hero.color, undefined); assert.equal(who(g.foes), 'wolf'); assert(g.foes[0].size <= 2.5); assert.equal(g.rounds, 6); assert.equal(who(g.prizes), 'gem'); assert(tryOut(g, sizesOf(g), 30).time > 0);
    for (const bad of [null, 7, [], { kind: 'race', foes: 'x', hero: 'cat' }, { kind: 'fight', hero: { thing: { a: 1 } }, props: [null, 5, {}] }]) assert(finish(bad).cast.size);
  },
};
let bad = 0;
for (const [name, f] of Object.entries(tests)) { const t = Date.now(); try { f(); console.log(`ok    ${name}  ${Date.now() - t} ms`); } catch (e) { bad++; console.log(`FAIL  ${name}\n      ${e.message.split('\n').slice(0, 4).join('\n      ')}`); } }
process.exit(bad ? 1 : 0);
