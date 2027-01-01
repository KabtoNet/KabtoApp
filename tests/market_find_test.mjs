// The sentence of Kabto Market: what it reads out of a skill, and what it finds. Run: node tests/market_find_test.mjs
import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { exampleOf, find, index, jobOf, title, withExample } from '../app/js/market-find.js'; import { parseSkillMd, toSkillMd } from '../app/js/skills.js';
const job = (description, name = 'some-skill') => jobOf({ name, description });
for (const [from, to] of [['Turns meeting notes into tasks: who does what', 'turn meeting notes into tasks'], ['Answers a mail.', 'answer a mail'], ['Fixes a text; keeps the voice', 'fix a text'], ['Replies to a customer', 'reply to a customer'], ['Discuss a plan', 'discuss a plan'], ['SQL for a table', 'SQL for a table'], ['Use when the user asks', 'use Some skill'], ['  ', 'use Some skill'], ['ünïcode 你好', 'ünïcode 你好']]) assert.equal(job(from), to);
assert.ok(job(`Write ${'very '.repeat(40)}long`).length <= 60); assert.equal(title('kind-mail'), 'Kind mail');
const e = { ask: 'Say no.\nTo Tom.', without: 'No.', with: '# Dear Tom\n\n- no' }, text = withExample('Be kind.\n', e); assert.deepEqual(exampleOf(text), e); assert.equal(exampleOf(withExample('Be kind.', null)), null);
assert.deepEqual(exampleOf(parseSkillMd(toSkillMd({ name: 'A b', description: 'x', body: text })).body), e); // through the file and back
assert.equal(exampleOf('## Example\n\n### Request\nx\n### With\ny'), null); assert.equal(exampleOf('the word ## Example in a line'), null);
const all = JSON.parse(readFileSync(new URL('../app/market-first.json', import.meta.url), 'utf8')).map((t) => { const s = parseSkillMd(t); assert.ok(exampleOf(s.body), s.name); return { name: s.name, index: index(s) }; });
assert.equal(all.length, 8); const first = (q) => { const r = find(q, all); return r.kind === 'found' ? r.list[0].name : r.kind; };
for (const [q, want] of [['angry client', 'answer-unhappy-customer'], ['put my notes into todos', 'meeting-to-tasks'], ['invoce', 'check-invoice'], ['compare two contracts', 'compare-contract-versions'], ['my boss wants a status report', 'weekly-update'], ['a colleague replaces me on holiday', 'handover-note'], ['bake a cake', 'none'], ['', 'start'], ['write', 'start'], ['constructor __proto__', 'none']]) assert.equal(first(q), want, q);
const began = performance.now(); find('x '.repeat(5000) + 'contract', all); assert.ok(performance.now() - began < 200);
console.log('ok    the sentence of the market: jobs, examples and ten searches');
