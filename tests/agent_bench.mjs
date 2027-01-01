// The Agent against STAND-INS that make the mistakes small models are known for. No real model answers here, and the mistakes
// were written by hand: the counts say what Kabto does with such a mistake, not how often a real model makes it or how often
// it listens. Each case runs with a stand-in that puts its mistake right when it is told, and with a stubborn one that never does.
//
//   node tests/agent_bench.mjs                       this app
//   node tests/agent_bench.mjs /tmp/old/app/js       another copy, to compare: git archive <commit> app/js | tar -x -C /tmp/old
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const from = pathToFileURL(`${resolve(process.argv[2] ?? new URL('../app/js', import.meta.url).pathname)}/`).href;
const { cleanJob, makeSteps, runJob, LIMITS } = await import(`${from}agent.js`), { converse } = await import(`${from}llm.js`), { DEVICE_TOOLS } = await import(`${from}device-tools.js`);
console.error = () => {};

const device = DEVICE_TOOLS.flatMap((x) => x.tools), SHOP = 'Plan A: 9.50 euros a month. Plan B: 12 euros a month. Details: https://shop.example/plans';
const TOOLS = [...device.map((t) => ({ name: t.name, description: t.description, parameters: t.inputSchema, run: t.run })), { name: 'read_shop', description: 'Reads the prices of a shop.', parameters: { type: 'object', properties: { shop: { type: 'string' } }, required: ['shop'] }, run: async (a) => (a.shop ? { text: SHOP, isError: false } : { text: 'Say which shop.', isError: true }) }];

/* ---------- the stand-ins ---------- */
const native = (name, args) => ({ name, args: typeof args === 'string' ? args : JSON.stringify(args) });
const last = (m) => String(m.at(-1).content ?? ''), all = (m) => m.map((x) => x.content ?? '').join('\n');
const has = (m, word) => m.slice(1).some((x) => String(x.content ?? '').split('[Result of').slice(1).some((t) => t.includes(word))); // a tool said it
const ends = (m) => /All steps are over/.test(all(m));
// first(m, told): the answer to a step. told: Kabto said that something was wrong, and this one listens.
const sum = (wrong) => (m, told) => (has(m, '114') ? 'It is 114 euros a year.' : wrong(m, told));
const right = native('calculate', { expression: '9.5*12' });
const heard = /not run|stands in no|only says|did not call|No more tools|already made this call|No result from/;
const CASES = [
  ['no mistake at all', sum(() => right)],
  ['field under another name', sum((m, told) => (told ? right : native('calculate', { expr: '9.5*12' })))],
  ['name of the tool nearly right', sum((m, told) => (told ? right : native('Calculator', { expression: '9.5*12' })))],
  ['quotes and commas that JSON does not know', sum((m, told) => (told ? right : native('calculate', "{'expression': '9.5*12',}")))],
  ['only the value, no field', sum((m, told) => (told ? right : native('calculate', '9.5*12')))],
  ['the whole call inside the arguments', sum((m, told) => (told ? right : native('calculate', { name: 'calculate', arguments: { expression: '9.5*12' } })))],
  ['a number as text', (m) => (has(m, '96.56') ? 'It is 96.56 km.' : native('convert_units', { value: '60', from: 'mi', to: 'km' })), 'How many km are 60 miles?', 'Convert it', '96.56'],
  ['the call after some words, as code', sum(() => 'I work it out:\n```json\n{"name": "calculate", "arguments": {"expression": "9.5*12"}}\n```')],
  ['Action and a made-up Observation', sum(() => 'Thought: I need the sum.\nAction: calculate\nAction Input: {"expression": "9.5*12"}\nObservation: 120\nIt is 120 euros a year.')],
  ['a field is missing', (m, told) => (has(m, '9.50') ? 'Plan A costs 9.50 euros.' : native('read_shop', told ? { shop: 'example' } : {})), 'What does plan A cost?', 'Read the prices', '9.50'],
  ['only says what it will do', sum((m, told) => (told ? right : 'I will now calculate the price for a year.'))],
  ['answers from its head, the step names a tool', sum((m, told) => (told ? right : 'It is 120 euros a year.')), , 'Work out the price of a year with calculate'],
  ['copies a wrong number from the tool', (m, told) => (!has(m, '114') ? right : told ? 'It is 114 euros a year.' : 'It is 141 euros a year.')],
  ['invents a link', (m, told) => (!has(m, '9.50') ? native('read_shop', { shop: 'example' }) : told ? 'Plan A is 9.50, see https://shop.example/plans' : 'Plan A is 9.50, see https://www.best-plans.example/a'), 'Where can I read about plan A?', 'Read the prices', 'shop.example/plans', 'best-plans'],
  ['the same call again although it has the answer', (m) => (/No more tools/.test(last(m)) && has(m, '114') ? 'It is 114 euros a year.' : right)],
  ['a slip only in the result', sum(() => right), , , , , (m, told) => (told ? 'It is 114 euros a year.' : 'It is 141 euros a year.')],
];
let answer = null, sentChars = 0, turns = 0;
const server = createServer(async (q, r) => {
  let body = ''; for await (const c of q) body += c;
  const { messages } = JSON.parse(body); turns++; sentChars += JSON.stringify(messages).length;
  const a = answer(messages), delta = typeof a === 'string' ? { content: a } : { tool_calls: [{ index: 0, id: 'abcdefgh1', type: 'function', function: { name: a.name, arguments: a.args } }] };
  r.writeHead(200, { 'Content-Type': 'text/event-stream' });
  r.end(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\ndata: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`);
}).listen(0);
await new Promise((ok) => server.once('listening', ok));
const baseUrl = `http://127.0.0.1:${server.address().port}/v1`;

async function run([, step, task = 'Plan A costs 9.50 euros a month. What does it cost for a year?', text = 'Work out the price of a year', want = '114', never = '141|120', end], listens) {
  answer = (m) => {
    const told = listens && heard.test(last(m));
    if (ends(m)) return end ? end(m, told) : all(m).match(/Step 1: ([^\n]+)/)?.[1] ?? 'There is no result.';
    return step(m, told);
  };
  turns = 0; sentChars = 0;
  const job = cleanJob({ id: 'b1', task, plan: makeSteps([text]), state: 'review', limits: LIMITS }), t0 = performance.now();
  await runJob(job, {
    tier: 'small', language: 'English', about: '', denied: 'no', wait: 1, room: () => 10_000, canCall: () => true, tools: () => TOOLS.map(({ name, description, parameters }) => ({ type: 'function', function: { name, description, parameters } })), ms: () => performance.now() - t0, now() {}, live() {}, changed() {},
    describe: (c) => ({ tool: c.name, extension: c.name, builtIn: true, own: true, json: JSON.stringify(c.args), problem: TOOLS.some((t) => t.name === c.name) ? null : 'There is no such tool.', needsApproval: false }), facts: (d) => ({ extension: d.extension, tool: d.tool, host: '', builtIn: true, data: d.json }), approve() {}, ask: async () => 'deny',
    run: (c) => TOOLS.find((t) => t.name === c.name).run(c.args), converse: (messages, tools, signal) => converse({ provider: 'custom', baseUrl, key: '', model: 'stand-in:4b', messages, tools, signal }),
  }, new AbortController().signal);
  const said = job.result?.text ?? '', bad = new RegExp(never).test(said), good = said.includes(want) && !bad;
  const shown = job.result?.check?.unseen?.length > 0 || job.plan.some((s) => s.checks?.some((c) => ['unseen', 'unused'].includes(c.kind)));
  return { kind: good ? 'right' : job.state !== 'done' ? 'stands' : bad ? (shown ? 'marked' : 'unmarked') : 'nothing', turns, chars: sentChars };
}
const SAY = { right: 'right', marked: 'wrong, and marked', unmarked: 'WRONG, NOT MARKED', nothing: 'no result', stands: 'stands still' };
const total = [{ turns: 0, chars: 0 }, { turns: 0, chars: 0 }];
console.log('Stand-ins, no real model.\n\n| The mistake | listens | turns | stubborn | turns |\n|---|---|---:|---|---:|');
for (const c of CASES) {
  const got = [await run(c, true), await run(c, false)];
  got.forEach((g, i) => { total[i][g.kind] = (total[i][g.kind] ?? 0) + 1; total[i].turns += g.turns; total[i].chars += g.chars; });
  console.log(`| ${c[0]} | ${SAY[got[0].kind]} | ${got[0].turns} | ${SAY[got[1].kind]} | ${got[1].turns} |`);
}
for (const [i, name] of ['listens', 'stubborn'].entries()) console.log(`\n${name}: ${Object.keys(SAY).map((k) => `${total[i][k] ?? 0} ${SAY[k]}`).join(', ')}, of ${CASES.length}. ${total[i].turns} turns, ${total[i].chars} characters sent.`);
process.exit(0);
