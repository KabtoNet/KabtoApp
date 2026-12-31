// Memory: what is kept, what is refused, what goes to the model. node tests/memory_test.mjs
import assert from 'node:assert/strict';

const box = new Map();
globalThis.localStorage = { getItem: (k) => (box.has(k) ? box.get(k) : null), setItem: (k, v) => box.set(k, String(v)), removeItem: (k) => box.delete(k), key: (i) => [...box.keys()][i] ?? null, get length() { return box.size; } };
const M = await import('../app/js/memory.js');

const tests = {
  'a note is kept, newest first, and the same note is not kept twice'() {
    box.clear();
    assert.equal(M.remember('I am vegetarian').ok, true);
    assert.equal(M.remember('  I live   in Lyon ').note.text, 'I live in Lyon');
    assert.deepEqual(M.notes().map((n) => n.text), ['I live in Lyon', 'I am vegetarian']);
    const again = M.remember('i am VEGETARIAN');
    assert.equal(again.ok, true);
    assert.equal(M.notes().length, 2);
    assert.equal(M.notes()[0].text, 'i am VEGETARIAN');
  },
  'empty, long and secret notes are refused'() {
    box.clear();
    assert.equal(M.remember('   ').why, 'empty');
    assert.equal(M.remember('x'.repeat(301)).why, 'long');
    for (const t of ['my password is hunter2', 'key 0x' + 'ab'.repeat(32), 'use sk-abcdefghijklmnop1234', 'token hf_ABCDEFGHIJKLMNOPQRS', 'mot de passe : soleil', 'abandon ability able about above absent absorb abstract absurd abuse access accident'])
      assert.equal(M.remember(t).why, 'secret', t);
    assert.equal(M.notes().length, 0);
    assert.equal(M.remember('I like long walks, quiet music and short answers when I ask about cooking or about the weather in my town.').ok, true, 'a sentence of short words is not a recovery phrase');
  },
  'memory is full at 200 notes'() {
    box.clear();
    for (let i = 0; i < M.MOST; i++) assert.equal(M.remember(`note number ${i}`).ok, true);
    assert.equal(M.remember('one more').why, 'full');
    assert.equal(M.remember('note number 5').ok, true, 'the same note again moves up');
  },
  'forget one, change one, forget all'() {
    box.clear();
    const a = M.remember('I have two cats').note; M.remember('I work at night');
    assert.equal(M.change(a.id, 'I have three cats'), true);
    assert.equal(M.notes()[1].text, 'I have three cats');
    assert.equal(M.change(a.id, 'my password is x'), false);
    assert.equal(M.change('nope', 'x'), false);
    M.forget(a.id);
    assert.deepEqual(M.notes().map((n) => n.text), ['I work at night']);
    M.forgetAll();
    assert.equal(M.notes().length, 0);
    assert.equal(box.has('kabto.memory'), false);
  },
  'a message that asks to remember'() {
    const cases = {
      'remember that I am vegetarian': 'I am vegetarian', 'Remember: my son is called Leo': 'my son is called Leo', 'please remember that I use metric units': 'I use metric units',
      '/remember I live in Lyon': 'I live in Lyon', '/remember': '', 'souviens-toi que je suis prof': 'je suis prof', "retiens qu'il fait froid ici": 'il fait froid ici',
      'recuerda que soy médico': 'soy médico', 'lembra que eu moro no Porto': 'eu moro no Porto', 'merk dir, dass ich Lehrer bin': 'ich Lehrer bin', 'remember that "I hate onions"': 'I hate onions',
      'Запомни, что я вегетарианец': 'я вегетарианец', 'запомните: я живу в Казани': 'я живу в Казани', '覚えておいて：私はベジタリアンです': '私はベジタリアンです', '请记住：我吃素': '我吃素', '记住，我住在上海': '我住在上海',
    };
    for (const [t, want] of Object.entries(cases)) assert.equal(M.asked(t), want, t);
    for (const t of ['Do you remember the capital of France?', 'remember when we went to Rome', 'How do I remember things better?', 'I remember that song', 'Запомни это слово', '记住单词的方法有哪些？', '覚えておいてほしいことは何？']) assert.equal(M.asked(t), null, t);
  },
  'what the model reads: close notes first, within the room, nothing when off'() {
    box.clear();
    M.remember('I am allergic to peanuts'); M.remember('My cat is called Mochi'); M.remember('I live in Lyon');
    const text = M.asText('Which dessert without peanuts can I make?');
    assert.match(text, /^The user asked you to keep these notes/);
    const lines = text.split('\n').slice(1);
    assert.equal(lines[0], '- I am allergic to peanuts');
    assert.equal(lines.length, 3);
    const head = text.split('\n')[0].length;
    assert.equal(M.asText('peanuts', head + 1 + '- I am allergic to peanuts'.length).split('\n').length, 2, 'only what fits, with the line above the notes');
    assert.ok(M.asText('peanuts', head + 1 + '- I am allergic to peanuts'.length).length <= head + 1 + '- I am allergic to peanuts'.length, 'never more than the room');
    assert.equal(M.asText('hello', 40), '', 'no room even for the line above the notes');
    assert.deepEqual(M.chosen('peanuts'), { text: M.asText('peanuts'), n: 3 }, 'how many notes go along');
    assert.equal(M.chosen('peanuts', head + 1 + '- I am allergic to peanuts'.length).n, 1);
    assert.equal(M.chosen('peanuts', 0).n, 0); assert.equal(M.chosen('peanuts', NaN).n, 0); assert.equal(M.chosen('peanuts', 1e9).n, 3, 'a huge room is still at most the usual room');
    M.setOn(false);
    assert.equal(M.asText('peanuts'), '');
    assert.deepEqual(M.chosen('peanuts'), { text: '', n: 0 });
    assert.equal(M.isOn(), false);
    M.setOn(true);
    assert.equal(M.isOn(), true);
    M.forgetAll();
    assert.equal(M.asText('peanuts'), '');
  },
  'the file and the export come back'() {
    box.clear();
    M.remember('first'); M.remember('second');
    assert.equal(M.asFile(), '# What Kabto keeps about me\n\n- second\n- first\n');
    const out = M.notes().map((n) => n.text);
    M.forgetAll();
    assert.equal(M.bring(out), 2);
    assert.deepEqual(M.notes().map((n) => n.text), ['second', 'first'], 'the same order as before');
    assert.equal(M.bring(['second', 'my password is x', 42, { text: 'third' }]), 1);
    assert.equal(M.bring('nope'), 0);
  },
  'damaged storage reads as empty'() {
    box.set('kabto.memory', '{not json'); assert.deepEqual(M.notes(), []);
    box.set('kabto.memory', JSON.stringify([{ id: 1, text: 'x' }, null, { id: 'a', text: 'kept', ts: 1 }])); assert.deepEqual(M.notes().map((n) => n.text), ['kept']);
  },
};
let bad = 0;
for (const [name, run] of Object.entries(tests)) { try { run(); console.log('ok   ', name); } catch (e) { bad++; console.log('FAIL ', name, '\n', e.message); } }
// Two parts of the app never keep different things under one name, and the usual forms of a key are refused.
{
  const { readFileSync, readdirSync } = await import('node:fs'), dir = new URL('../app/js/', import.meta.url), where = {};
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.js'))) for (const [, k] of readFileSync(new URL(f, dir), 'utf8').matchAll(/=\s*'(kabto\.[A-Za-z.]+)'/g)) (where[k] ??= new Set()).add(f);
  const twice = Object.entries(where).filter(([k, v]) => k === 'kabto.memory' && v.size > 1); assert.deepEqual(twice, []);
  const M = await import('../app/js/memory.js'), words12 = 'legal winner thank year wave sausage worth useful legal winner thank yellow';
  for (const t of ['5'.repeat(87), `[${Array(64).fill(17).join(', ')}]`, words12.replace(/\b[a-z]/g, (c) => c.toUpperCase()), words12.split(' ').map((w, i) => `${i + 1}. ${w}`).join(' '), 'AKIAIOSFODNN7EXAMPLE']) assert.equal(M.looksSecret(t), true, t.slice(0, 30));
  // Only made-up ones. Joined here, so that no search for lost keys stops at this file.
  const A = 'abcdefghijklmnopqrstuvwxyz0123456789', j = (...p) => p.join('');
  for (const t of [j('github', '_pat_', A), j('gsk', '_', A), j('sk', '_live_', A), j('xai', '-', A), j('eyJhbGciOiJI', '.eyJzdWIiOiIx', '.dozjgNryP4J3'), j('123456789', ':', 'A'.repeat(35)), `xprv${'9s21'.repeat(27)}`, `L${'1aW4'.repeat(12)}abc`, 'мой пароль qwerty', 'パスワードは hunter2', '密码是 hunter2', 'card 4111 1111 1111 1111', '378282246310005', words12.replaceAll(' ', '-')]) assert.equal(M.looksSecret(t), true, t.slice(0, 30));
  for (const t of ['Call me at +33 6 12 34 56 78 or +49 1512 3456 7890 12', 'My order is 4111 1111 1111 1112', 'I live at 12 rue de la Paix, 75002 Paris', 'My sister-in-law makes state-of-the-art bread']) assert.equal(M.looksSecret(t), false, t);
  for (const t of ['I am vegetarian and live near the station with two cats and one very old dog', 'My meeting is every Monday at 9']) assert.equal(M.looksSecret(t), false, t);
  console.log('ok    Memory has its own place, and refuses the usual forms of a key');
}
process.exit(bad ? 1 : 0);
