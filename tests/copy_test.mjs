// The file of "Export everything", read part by part: the same as JSON.parse, wherever the pieces are cut. node tests/copy_test.mjs
import { strict as assert } from 'node:assert';
import { isOurs, readParts } from '../app/js/read-parts.js';
/** A file that comes in pieces of n bytes. */
const cut = (text, n) => { const b = new TextEncoder().encode(text); return { stream: () => new ReadableStream({ start(c) { for (let i = 0; i < b.length; i += n) c.enqueue(b.slice(i, i + n)); c.close(); } }) }; };
const read = async (file, most) => { const out = []; for await (const p of readParts(file, most)) out.push(p); return out; };
const flat = (o) => Object.entries(o).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : [[k, v]]));

const whole = { app: 'kabto', 'a "name", [odd]: {\\': 'x', none: [], empty: {}, n: -1.5e3, yes: true, nil: null, about: 'I said "[}]," \\ and \\" \u00e9 \u{1f642} \u2028\n', chats: [{ id: 'one', messages: [{ content: '"}],{[:\\\\' }, [], [[1, [2]]]] }, 'words, with ] and "', 7, null, [], [1, 2], {}], after: { deep: [{ a: [] }] }, last: [[]] };
for (const text of [JSON.stringify(whole), JSON.stringify(whole, null, 2), ` \n${JSON.stringify(whole, null, '\t')}\r\n `]) for (const n of [1, 2, 3, 7, 64, 1e6]) assert.deepEqual(await read(cut(text, n)), flat(whole));
assert.deepEqual(await read(cut('{}', 1)), []);

const bad = ['', ' ', '[]', '[{"app":"kabto"}]', 'x', '"{}"', '{', '{"a"', '{"a":', '{"a":1', '{"a":1,}', '{,}', '{"a":1}}', '{"a":1} x', '{"a":1}{}', '{"a":[1,]}', '{"a":[,1]}', '{"a":[1}', '{"a":[1]', '{"a":[1] 2}', '{"a":[1]"b":2}', '{"a" 1}', '{a:1}', '{1:2}', '{"a":1:2}', '{"a":{]}', '{"a":[{"b":1]]}', '{"a":"\n"}', '{"a":}', '{"a":x[1]}', '{"a":1 "b":2}', '{"a":"never closed}'];
for (const text of bad) for (const n of [1, 3, 1e6]) await assert.rejects(read(cut(text, n)), undefined, text);
const good = JSON.stringify(whole); for (let i = 0; i < good.length; i++) await assert.rejects(read(cut(good.slice(0, i), 50)), undefined, `cut at ${i}`);

// One part has a limit, the whole file has none.
const many = JSON.stringify({ app: 'kabto', chats: Array.from({ length: 50 }, (_, i) => 'x'.repeat(90) + i) }); assert.equal((await read(cut(many, 64), 100)).length, 51);
const odd = JSON.stringify({ a: 1, chats: ['x'.repeat(99), 'y', 'z'.repeat(99)], b: 2 }); for (const n of [1, 64, 1e6]) assert.deepEqual(await read(cut(odd, n), 50), [['a', 1], ['chats', undefined], ['chats', 'y'], ['chats', undefined], ['b', 2]]); // too long: said, and the others come

assert(await isOurs(new Blob(['\ufeff{\n  "app": "kabto",'])) && await isOurs(new Blob(['{"app":"kabto"}'])) && !await isOurs(new Blob(['{"app":"other"}'])) && !await isOurs(new Blob(['[{"title":"x"}]'])));
console.log('all passed');
