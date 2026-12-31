// What Kabto understands of a sentence, what a model may send, and which corrections come back. node tests/scene_test.mjs
import assert from 'node:assert/strict';
import { read, layOut, toNumbers, fromModel } from '../app/js/scene3d.js';
import { NAMES, build } from '../app/js/things3d.js';
import { recall } from '../app/js/learned.js';

const names = (s) => s.things.map((t) => t.name).join(' ');
const tests = {
  'every thing can be drawn'() { for (const name of NAMES) { const n = toNumbers(build({ name }).groups); assert(n.numbers.every(Number.isFinite), name); assert(n.box[0][1] > -0.2, `${name} is under the ground`); } },
  'on, wearing, colour'() {
    const { scene } = read('a black cat with sunglasses on a red sofa');
    assert.equal(names(scene), 'cat sofa'); assert.equal(scene.things[0].wears[0].name, 'sunglasses'); assert.equal(scene.things[0].link, 'on'); assert.equal(scene.things[1].color, '#c2281f');
  },
  'two on the same thing do not stand in each other'() { const g = layOut(read('a cat and a dog on a sofa').scene); const x = g.map((p) => p[0].at[0]); assert(Math.abs(x[0] - x[2]) > 0.5); },
  'numbers and many'() { assert.equal(read('five tiny frogs').scene.things.length, 5); assert.equal(read('1000 cats').scene.things.length, 24); },
  'the next sentence changes the scene'() {
    let s = read('a cat').scene; s = read('make it gold', s).scene; assert.equal(s.things[0].matter, 'metal');
    s = read('add a crown', s).scene; assert.equal(s.things.length, 1); assert.equal(s.things[0].wears[0].name, 'crown');
    s = read('at night', s).scene; assert.equal(s.time, 'night'); s = read('remove the crown', s).scene; assert.equal(s.things[0].wears.length, 0);
    s = read('a castle', s).scene; assert.equal(names(s), 'castle'); assert.equal(s.time, '');
  },
  'words it does not know are said'() { const r = read('a platypus with a hat'); assert.deepEqual(r.unknown.slice(0, 1), ['platypus']); },
  'who can stand rides with a leg on each side'() {
    const g = layOut(read('an astronaut riding a horse on the moon').scene).flat(), legs = g.filter((q) => q.leg); assert.equal(legs.length, 4); assert(Math.min(...legs.map((q) => q.at[0])) < 0 && Math.max(...legs.map((q) => q.at[0])) > 0);
    assert.equal(read('a robot on the moon').scene.place, 'moon'); assert.equal(names(read('a cat on a moon').scene), 'cat moon'); assert.equal(read('a rocket on mars').scene.place, 'mars');
  },
  'a text'() { assert.equal(read('the word HELLO in gold').scene.things[0].text, 'HELLO'); assert.equal(read('"Kabto" in red').scene.things[0].color, '#c2281f'); },
  'a model cannot send anything but shapes'() {
    assert.equal(fromModel('sorry, no'), null); assert.equal(fromModel('{"groups":[{"parts":[{"shape":"__proto__","size":[1]}]}]}'), null);
    const g = fromModel('Here: {"groups":[{"parts":[{"shape":"ball","at":[0,1e99,0],"size":["x",-4,1],"color":"url(x)","matter":"constructor"},{"shape":"stick","from":[0,0,0],"to":[0,1,0],"size":[0.1,0.1]}]}]}');
    assert.equal(g[0].length, 2); assert.equal(g[0][0].color, '#b9b4aa'); assert.equal(g[0][0].matter, 'matte'); assert(toNumbers(g).numbers.every(Number.isFinite));
    assert(fromModel(JSON.stringify({ parts: Array.from({ length: 5000 }, () => ({ shape: 'box', size: [1, 1, 1] })) }))[0].length <= 400);
  },
  'corrections come back for the same question only'() {
    const list = [{ ask: 'What is the capital of Zorland?', answer: 'Mirabel' }, { ask: 'How do I make green tea?', answer: '80 degrees' }];
    assert.equal(recall('Tell me the capital of Zorland', list)[0].answer, 'Mirabel'); assert.equal(recall('What is the capital of France?', list).length, 0); assert.equal(recall('Write a poem about the sea', list).length, 0);
  },
  'corrections in German and Spanish too'() {
    const found = (ask, question) => recall(question, [{ ask, answer: 'Mirabel' }, { ask: 'How do I make green tea?', answer: '80 degrees' }]).length;
    const german = 'Wie heißt die Hauptstadt von Zorland?', spanish = '¿Cuál es la capital de Zorland?';
    for (const q of [german, 'wie heisst die hauptstadt von zorland', 'Was ist die Hauptstadt von Zorland?', 'Nenne mir bitte die Hauptstadt von Zorland']) assert.equal(found(german, q), 1, q);
    for (const q of ['Wie heißt die Hauptstadt von Frankreich?', 'Wie heißt die Mutter von Anna?', 'Wo ist die Milch?', 'What is the capital of France?']) assert.equal(found(german, q), 0, q);
    for (const q of [spanish, 'cual es la capital de zorland', '¿Cómo se llama la capital de Zorland?', 'Dime por favor la capital de Zorland']) assert.equal(found(spanish, q), 1, q);
    for (const q of ['¿Cuál es la capital de Francia?', '¿Cuál es la edad de Ana?', '¿Dónde está la leche?', 'Cuéntame algo de la historia de Roma']) assert.equal(found(spanish, q), 0, q);
    assert.equal(found('Für wen ist der Schlüssel?', 'Für wen ist der Brief?'), 0);
    assert.equal(found('Who won the war of Zorland?', 'Who won the war of Zorland'), 1); assert.equal(found('Did people die in Zorland?', 'How old is Zorland?'), 0); // "war" and "die" are English words too
    assert.equal(found('Quelle est la capitale de Zorland ?', 'Quelle est la capitale de la France ?'), 0); assert.equal(found('Quelle est la capitale de Zorland ?', 'capitale de Zorland'), 1);
  },
};
let bad = 0;
for (const [name, run] of Object.entries(tests)) { try { run(); console.log('ok   ', name); } catch (e) { bad++; console.log('FAIL ', name, '\n', e.message); } }
process.exit(bad ? 1 : 0);
