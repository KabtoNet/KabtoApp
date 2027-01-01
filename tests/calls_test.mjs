// Tool calls that models write as text: app/js/read-calls.js and readCalls() in app/js/llm.js.   node tests/calls_test.mjs
// The shapes are those the makers of the models document or put in their chat templates. No model runs here.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { converse, readCalls } from '../app/js/llm.js';
import { callFilter } from '../app/js/read-calls.js';

const tool = (name, properties) => ({ type: 'function', function: { name, parameters: { type: 'object', properties } } });
const TOOLS = [tool('get_weather', { city: { type: 'string' }, days: { type: 'integer' }, now: { type: 'boolean' } }), tool('search', { query: { type: 'string' } })];
const names = (list) => list.map((c) => c.name);
let passed = 0, failed = 0;
async function test(name, run) { try { await run(); passed++; } catch (e) { failed++; console.error(`FAIL ${name}\n     ${e.stack}`); } }

const need = (name, properties, required) => ({ type: 'function', function: { name, parameters: { type: 'object', properties, required } } });
const REAL = [need('calculate', { expression: { type: 'string' } }, ['expression']), need('convert_units', { value: { type: 'number' }, from: { type: 'string' }, to: { type: 'string' } }, ['value', 'from', 'to']), need('count_text', { text: { type: 'string' }, change: { type: 'string', enum: ['upper', 'sort_lines'] } }, ['text']), need('ext_files_delete_ab12', { path: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } }, force: { type: 'boolean' } }, ['path'])];
const wrote = (name, args) => readCalls(`<tool_call>${JSON.stringify({ name, arguments: args })}</tool_call>`, REAL)[0];
await test('a call that is nearly right is put right, and says so', () => {
  for (const [name, args, to, want] of [['calculate', { expr: '3*9' }, 'calculate', { expression: '3*9' }], ['Calculator', { expression: '3*9' }, 'calculate', { expression: '3*9' }], ['calculate', '3*9', 'calculate', { expression: '3*9' }], ['convertUnits', { Value: '5', from: 'mi', to: 'km' }, 'convert_units', { value: 5, from: 'mi', to: 'km' }], ['calculate', { arguments: { expression: '1' } }, 'calculate', { expression: '1' }], ['count_text', { text: 5, change: 'Sort lines' }, 'count_text', { text: '5', change: 'sort_lines' }], ['count_text', { text: 'a', change: null }, 'count_text', { text: 'a' }], ['ext_files_delete_ab12', { Path: 'a', force: 'false', tags: 'x' }, 'ext_files_delete_ab12', { path: 'a', force: false, tags: ['x'] }]]) {
    const c = wrote(name, args); assert.equal(c.error, undefined, c.error); assert.deepEqual([c.name, c.args, c.fixed], [to, want, true]);
  }
  const good = wrote('calculate', { expression: '1' }); assert.equal(good.fixed, undefined);
});
await test('what is not certain is not guessed: the model hears what is missing', () => {
  assert.match(wrote('convert_units', { value: 5, from: 'mi' }).error, /"to" is missing\. Call convert_units again with arguments like \{"value":5,"from":"mi","to":"<string>"\}/);
  assert.match(wrote('ext_files_delete_ab12', { file: 'a' }).error, /"path" is missing/); assert.match(wrote('ext_files_delete', { path: 'a' }).error, /no tool named/); assert.match(wrote('ext_files_delete_ab12', 'a').error, /not run/);
  assert.match(wrote('calculate', { a: 1, b: 2 }).error, /"expression" is missing/); assert.match(wrote('google', { q: 1 }).error, /no tool named/);
  assert.equal(wrote('convert_units', { value: 'five', from: 'a', to: 'b' }).args.value, 'five', 'the tool says what is wrong');
});
await test('a call after words counts only when it is asked for', () => {
  const text = 'I add:\n{"name": "calculate", "arguments": {"expression": "3*9"}}'; assert.equal(readCalls(text, REAL).length, 0); assert.deepEqual(readCalls(text, REAL, { atEnd: true })[0].args, { expression: '3*9' });
  assert.equal(readCalls(`${text}\nThat is how it works.`, REAL, { atEnd: true }).length, 0); assert.equal(readCalls('I add {"name": "calculate", "arguments": {"expr', REAL, { atEnd: true }).length, 0, 'cut'); assert.equal(readCalls('In general calculate("x") is a call.', REAL, { atEnd: true }).length, 0);
});

const PARIS = { city: 'Paris', days: 3 };
const SHAPES = {
  'Hermes, Qwen': '<tool_call>\n{"name": "get_weather", "arguments": {"city": "Paris", "days": 3}}\n</tool_call>',
  'the same, never closed': '<tool_call>\n{"name": "get_weather", "arguments": {"city": "Paris", "days": 3}}',
  'the same, one bracket short': '<tool_call>{"name": "get_weather", "arguments": {"city": "Paris", "days": 3}</tool_call>',
  'the same, one bracket too many': '<tool_call>{"name": "get_weather", "arguments": {"city": "Paris", "days": 3}}}</tool_call>',
  'after some words': 'Let me look.\n<tool_call>{"name": "get_weather", "arguments": {"city": "Paris", "days": 3}}</tool_call>',
  'arguments as text': '<tool_call>{"name": "get_weather", "arguments": "{\\"city\\": \\"Paris\\", \\"days\\": 3}"}</tool_call>',
  'Python instead of JSON': "<tool_call>{'name': 'get_weather', 'arguments': {'city': 'Paris', 'days': 3,}}</tool_call>",
  'Qwen Coder': '<tool_call>\n<function=get_weather>\n<parameter=city>\nParis\n</parameter>\n<parameter=days>\n3\n</parameter>\n</function>\n</tool_call>',
  'Qwen Coder without the outer tag': '<function=get_weather>\n<parameter=city>\nParis\n</parameter>\n<parameter=days>\n3\n</parameter>\n</function>',
  'Llama, its own tools': '<function=get_weather>{"city": "Paris", "days": 3}</function>',
  'Llama, plain': '{"name": "get_weather", "parameters": {"city": "Paris", "days": 3}}',
  'Llama with its mark': '<|python_tag|>{"type": "function", "name": "get_weather", "parameters": {"city": "Paris", "days": 3}}<|eom_id|>',
  'Llama, as Python': '[get_weather(city="Paris", days=3)]',
  'in a block of code, and nothing else': '```json\n{"name": "get_weather", "arguments": {"city": "Paris", "days": 3}}\n```',
  'Gemma': '```tool_code\nget_weather(city="Paris", days=3)\n```',
  'Gemma with print': "```tool_code\nprint(get_weather(city='Paris', days=3))\n```",
  'Gemma for functions': '<start_function_call>call:get_weather{city:<escape>Paris<escape>,days:3}<end_function_call>',
  'Mistral': '[TOOL_CALLS] [{"name": "get_weather", "arguments": {"city": "Paris", "days": 3}}]',
  'Mistral, newer': '[TOOL_CALLS]get_weather[ARGS]{"city": "Paris", "days": 3}',
  'Granite': '<|tool_call|>[{"name": "get_weather", "arguments": {"city": "Paris", "days": 3}}]',
  'Phi': '<|tool_call|>[{"name": "get_weather", "arguments": {"city": "Paris", "days": 3}}]<|/tool_call|>',
  'Phi, older': 'functools[{"name": "get_weather", "arguments": {"city": "Paris", "days": 3}}]',
  'LFM': '<|tool_call_start|>[get_weather(city="Paris", days=3)]<|tool_call_end|>',
  'GLM': '<tool_call>get_weather\n<arg_key>city</arg_key>\n<arg_value>Paris</arg_value>\n<arg_key>days</arg_key>\n<arg_value>3</arg_value>\n</tool_call>',
  'Kimi': '<|tool_calls_section_begin|><|tool_call_begin|>functions.get_weather:0<|tool_call_argument_begin|>{"city": "Paris", "days": 3}<|tool_call_end|><|tool_calls_section_end|>',
  'MiniMax': '<minimax:tool_call>\n<invoke name="get_weather">\n<parameter name="city">Paris</parameter>\n<parameter name="days">3</parameter>\n</invoke>\n</minimax:tool_call>',
  'DeepSeek R1': '<｜tool▁calls▁begin｜><｜tool▁call▁begin｜>function<｜tool▁sep｜>get_weather\n```json\n{"city": "Paris", "days": 3}\n```<｜tool▁call▁end｜><｜tool▁calls▁end｜>',
  'DeepSeek V3.1': '<｜tool▁calls▁begin｜><｜tool▁call▁begin｜>get_weather<｜tool▁sep｜>{"city": "Paris", "days": 3}<｜tool▁call▁end｜><｜tool▁calls▁end｜>',
  'the form of the OpenAI service': '{"tool_calls": [{"type": "function", "function": {"name": "get_weather", "arguments": {"city": "Paris", "days": 3}}}]}',
};
for (const [shape, text] of Object.entries(SHAPES)) {
  await test(shape, () => {
    const calls = readCalls(text, TOOLS);
    assert.equal(calls.length, 1); assert.equal(calls[0].error, undefined); assert.equal(calls[0].name, 'get_weather'); assert.deepEqual(calls[0].args, PARIS);
  });
  await test(`${shape}, letter by letter`, () => { // the screen never shows a piece of it
    const f = callFilter(TOOLS); let shown = '';
    for (const c of text) shown += f.push(c);
    shown += f.end();
    assert.equal(shown.trimEnd(), text.startsWith('Let') ? 'Let me look.' : ''); assert.equal(readCalls(f.held, TOOLS).length, 1);
  });
}

await test('several calls', () => {
  const one = '<tool_call>{"name":"search","arguments":{"query":"a"}}</tool_call>', two = one.replace('"a"', '"b"');
  for (const t of [one + two, `${one}\n${two}`, '<tool_call>[{"name":"search","arguments":{"query":"a"}},{"name":"search","arguments":{"query":"b"}}]</tool_call>',
    '[search(query="a"), search(query="b")]', '{"name":"search","parameters":{"query":"a"}}; {"name":"search","parameters":{"query":"b"}}', '[TOOL_CALLS]search[ARGS]{"query":"a"}[TOOL_CALLS]search[ARGS]{"query":"b"}',
    '<tool_call><function=search><parameter=query>a</parameter></function><function=search><parameter=query>b</parameter></function></tool_call>']) {
    assert.deepEqual(readCalls(t, TOOLS).map((c) => c.args.query), ['a', 'b'], t);
  }
});
await test('a call without data', () => assert.deepEqual(readCalls('<tool_call>search</tool_call>', TOOLS)[0].args, {}));
await test('text in a value stays as it was written', () => {
  const v = 'a "b" \\ {c} <d>\n\ttrue 3 é 😀';
  assert.equal(readCalls(`<tool_call>${JSON.stringify({ name: 'search', arguments: { query: v } })}</tool_call>`, TOOLS)[0].args.query, v);
  assert.equal(readCalls(`<tool_call><function=search><parameter=query>\n${v}\n</parameter></function></tool_call>`, TOOLS)[0].args.query, v);
  assert.equal(readCalls('<tool_call>{"name":"search","arguments":{"query":"two\nlines"}}</tool_call>', TOOLS)[0].args.query, 'two\nlines');
  assert.equal(readCalls('<tool_call><function=search><parameter=query>3</parameter></function></tool_call>', TOOLS)[0].args.query, '3', 'a text that looks like a number');
});

// What must not become a call.
await test('ordinary answers stay answers', () => {
  for (const t of ['Hello.', '{"name": "Ada", "age": 36}', '{"name": "delete_all", "arguments": {}}', '[1, 2, 3]', '```json\n{"name": "Ada"}\n```', '```python\nprint("search")\n```', 'Use `<tool_call>` to call a tool.',
    'Example:\n```\n<tool_call>{"name":"search","arguments":{"query":"x"}}</tool_call>\n```\nThat is all.', 'You can write {"name": "search", "arguments": {"query": "x"}} yourself.', 'search(query="x") is how you call it.',
    '[search(query="x")] is how you call it.', '```json\n{"name":"search","arguments":{"query":"x"}}\n```\nThis is an example.', 'a < b and c <tool', '{', '[', '```', '', '   ']) {
    assert.deepEqual(readCalls(t, TOOLS), [], t);
    const f = callFilter(TOOLS); let shown = '';
    for (const c of t) shown += f.push(c);
    assert.equal(shown + f.end() + f.held, t, 'nothing of it is lost');
  }
});
await test('an ordinary answer is shown while it comes in', () => {
  for (const [t, by] of [['Hello there, how are you?', 3], ['{"title": "A list of things", "items": []}', 12], ['[1, 2, 3, 4]', 4], ['```python\nprint(1)\nprint(2)\n```', 18], ['The answer <b> is', 14]]) {
    const f = callFilter(TOOLS); let shown = '';
    for (const c of t.slice(0, by)) shown += f.push(c);
    assert.ok(shown, `still nothing of: ${t}`);
  }
});
await test('a call that was cut is not guessed', () => {
  const whole = '<tool_call>{"name":"get_weather","arguments":{"city":"Paris","days":300}}';
  for (let n = '<tool_call>'.length; n < whole.length - 2; n++) {
    const [c] = readCalls(whole.slice(0, n), TOOLS);
    assert.ok(!c || c.error, `ran after ${whole.slice(0, n)}: ${JSON.stringify(c)}`);
  }
  assert.ok(readCalls('<tool_call>{"name":"search"', TOOLS)[0].error);
});
await test('a tool that does not exist, or a call that cannot be read, is told to the model', () => {
  assert.match(readCalls('<tool_call>{"name":"rm","arguments":{}}</tool_call>', TOOLS)[0].error, /no tool named "rm"/);
  assert.match(readCalls('<tool_call>{"name":"search","arguments":{"query":}}</tool_call>', TOOLS)[0].error, /not valid JSON/);
});
await test('names that could touch the program', () => {
  for (const t of ['<tool_call>{"name":"search","arguments":{"__proto__":{"x":1},"query":"a",}}</tool_call>', '<tool_call><function=search><parameter=__proto__>{"x":1}</parameter></function></tool_call>', '<tool_call>{"name":"constructor","arguments":{}}</tool_call>', '<tool_call>__proto__</tool_call>', '[TOOL_CALLS]toString[ARGS]{}']) {
    const [c] = readCalls(t, TOOLS);
    assert.equal({}.x, undefined); assert.equal(Object.getPrototypeOf(c.args), Object.prototype); assert.ok(c.name === 'search' || c.error);
  }
});
await test('nothing takes long', () => {
  const began = performance.now();
  for (const t of ['<tool_call>'.repeat(5000), `<tool_call>${'['.repeat(50_000)}`, `<tool_call>{"name":"search","arguments":{"query":"${'a'.repeat(400_000)}"}}</tool_call>`, `{"name":"${'\\'.repeat(50_000)}`, `<tool_call>${' '.repeat(50_000)}x`, `<function=${'a'.repeat(50_000)}`, `${'<parameter='.repeat(5000)}`, `[search(${'a='.repeat(20_000)}`, `<tool_call>${'a'.repeat(100_000)} <`]) readCalls(t, TOOLS);
  assert.ok(performance.now() - began < 3000, `${Math.round(performance.now() - began)} ms`);
});

// Through converse(), from a server that does not know the format of its model.
let say = [];
const server = createServer((q, r) => { q.resume(); q.on('end', () => { r.writeHead(200, { 'content-type': 'text/event-stream' }); for (const d of say) r.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: d }] })}\n\n`); r.end('data: [DONE]\n\n'); }); });
await new Promise((go) => server.listen(0, '127.0.0.1', go));
async function answer(tools, ...deltas) {
  say = deltas; let text = ''; const calls = [];
  for await (const e of converse({ provider: 'custom', baseUrl: `http://127.0.0.1:${server.address().port}/v1`, model: 'm', messages: [{ role: 'user', content: 'x' }], tools })) { if (e.type === 'text') text += e.text; if (e.type === 'tool_calls') calls.push(...e.calls); }
  return { text, calls };
}
await test('a server that passes a call on as text', async () => {
  const cut = SHAPES['Hermes, Qwen'].match(/[\s\S]{1,7}/g).map((content) => ({ content }));
  const got = await answer(TOOLS, { content: 'I look it up.' }, ...cut);
  assert.equal(got.text, 'I look it up.'); assert.deepEqual(names(got.calls), ['get_weather']); assert.deepEqual(got.calls[0].args, PARIS);
  assert.match((await answer([], ...cut)).text, /<tool_call>/, 'without tools it is only text');
});
await test('a server that sends the call twice, as text and for real', async () => {
  const got = await answer(TOOLS, { content: SHAPES['Llama, plain'] }, { tool_calls: [{ index: 0, id: 'a', function: { name: 'get_weather', arguments: '{"city":"Paris"}' } }] });
  assert.equal(got.text, ''); assert.equal(got.calls.length, 1); assert.deepEqual(got.calls[0].args, { city: 'Paris' });
});
await test('JSON as an answer arrives whole', async () => {
  for (const t of ['{"name": "Ada", "type": "person"}', '[{"name": "x"}]', '```json\n{"name": 1}\n```']) assert.equal((await answer(TOOLS, ...[...t].map((content) => ({ content })))).text, t);
});
server.close();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
