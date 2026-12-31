// Do the examples still work with the app? Run: node docs/examples/check.mjs     Node only, nothing to install, no network.
// 1. Every model provider is complete: the places that docs/examples/provider/README.md names agree with each other.
// 2. The stand-in model server answers app/js/llm.js, 3. app/js/skills.js reads the skill, 4. app/js/extensions.js uses the
// extension, and only after a yes. docs/examples/check_app.py does 2 to 4 again in the built app, with clicks.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// What the modules of the app expect from a page.
const box = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } }; };
for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(globalThis, name, { value: box(), configurable: true });

const path = (f) => fileURLToPath(new URL(f, import.meta.url));
const running = [];
/** Starts an example on a free port and gives the address it prints. */
async function start(file) {
  const child = spawn(process.execPath, [path(file), '0'], { stdio: ['ignore', 'pipe', 'inherit'] });
  running.push(child);
  const [line] = await once(child.stdout, 'data');
  return /http:\S+/.exec(line)[0];
}
let bad = 0;
async function check(name, run) {
  try { await run(); console.log('ok   ', name); } catch (e) { bad++; console.log('FAIL ', name, `\n       ${e.message.replaceAll('\n', '\n       ')}`); }
}

const llm = await import('../../app/js/llm.js'), store = await import('../../app/js/store.js'), ext = await import('../../app/js/extensions.js');
const { parseSkillMd, pick } = await import('../../app/js/skills.js'), { W } = await import('../../app/js/words.js'), { TABLE } = await import('../../app/js/providers.js');

await check('every model provider is complete', () => {
  const ids = new Set(), host = (u) => new URL(u).host;
  for (const p of TABLE) {
    const at = `${p.id} in app/js/providers.js`, words = W.connect[p.id];
    assert.ok(p.id && p.name && !ids.has(p.id), `${at}: needs an id of its own and a name`);
    ids.add(p.id);
    assert.ok(['', 'yes', 'setup', 'bridge'].includes(p.web), `${at}: web must be '', 'yes', 'setup' or 'bridge'`);
    if (p.base) {
      assert.ok(p.here ? /^http:\/\/localhost:/.test(p.base) : p.base.startsWith('https://'), `${at}: a service needs an https address, a program one on localhost`);
      assert.ok(!/\/(chat\/completions|models)?$/.test(p.base), `${at}: base goes without a slash or /chat/completions at the end`);
      if (p.list) assert.equal(host(p.list), host(p.base), `${at}: list is on another host than base, and the key must not go there`);
      assert.equal(store.saveSettings({ provider: p.id, model: 'x' }).baseUrl, p.base, `${at}: the settings keep another address`);
    }
    for (const k of ['key', 'docs', 'privacy']) assert.ok(!p[k] || p[k].startsWith('https://'), `${at}: ${k} must be an https address`);
    if (p.needs && !words) assert.ok(p.key, `${at}: it needs a key, so say where keys are made`);
    if (!words) assert.ok(p.docs, `${at}: docs is missing`);
    if (words?.steps) assert.ok(words.line && words.privacy, `${p.id} in W.connect in app/js/words.js: line or privacy is missing`);
  }
});

await check('provider: the stand-in lists its model, streams an answer and calls a tool', async () => {
  const at = { provider: 'custom', baseUrl: await start('provider/server.mjs') };
  assert.deepEqual(await llm.listModels(at), ['example-model']);
  const say = async (text, tools) => {
    const out = { text: '', calls: [] };
    for await (const e of llm.converse({ ...at, model: 'example-model', messages: [{ role: 'user', content: text }], tools })) if (e.type === 'text') out.text += e.text; else if (e.type === 'tool_calls') out.calls = e.calls;
    return out;
  };
  assert.match((await say('Hello there')).text, /You said: Hello there/);
  assert.match((await say('show')).text, /"content": "show"/);
  const tools = [{ type: 'function', function: { name: 'add_note', parameters: { type: 'object', properties: { text: { type: 'string' } } } } }];
  const { calls: [call] } = await say('note: buy milk', tools);
  assert.deepEqual([call.name, call.args], ['add_note', { text: 'buy milk' }]);
});

await check('skill: the file is read, and the skill is found for the right question', () => {
  const skill = parseSkillMd(readFileSync(path('skill/SKILL.md'), 'utf8'));
  assert.equal(skill.name, 'meeting-notes');
  assert.equal(skill.note, ''); // nothing was cut, and it needs no other file
  assert.equal(skill.hidden, false);
  assert.equal(pick('Turn these meeting notes into tasks: Ana calls the printer', [skill]), skill);
  assert.equal(pick('How high is Mont Blanc?', [skill]), null);
});

await check('extension: connects, asks before a call, and answers', async () => {
  const { id } = ext.addExtension({ name: 'Notes', url: await start('mcp-extension/server.mjs') });
  assert.deepEqual((await ext.connect(id)).map((t) => t.name), ['add_note', 'list_notes']);
  const named = (what) => ext.toolsForModel().find((t) => t.function.name.includes(what)).function.name;
  ext.startQuestion('a chat');
  const call = { name: named('add_note'), args: { text: 'buy milk' } }, asked = ext.describeCall(call);
  assert.equal(asked.needsApproval, true);
  await assert.rejects(ext.runCall(call), (e) => e.kind === 'approval'); // nobody said yes
  ext.approve(asked);
  assert.match((await ext.runCall(call)).text, /Kept as note 1/);
  const list = { name: named('list_notes'), args: {} };
  ext.approve(ext.describeCall(list));
  assert.match((await ext.runCall(list)).text, /1\. buy milk/); // and the refused call never arrived
  const empty = { name: named('add_note'), args: { text: ' ' } };
  ext.approve(ext.describeCall(empty));
  assert.equal((await ext.runCall(empty)).isError, true);
});

await check('extension: the same tools as a program', async () => {
  const child = spawn(process.execPath, [path('mcp-extension/server.mjs'), '--stdio'], { stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = [{ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, { method: 'notifications/initialized' }, { id: 2, method: 'tools/call', params: { name: 'add_note', arguments: { text: 'x' } } }];
  child.stdin.end(lines.map((m) => `${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`).join(''));
  let said = '';
  for await (const piece of child.stdout) said += piece;
  const got = said.trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(got.length, 2); // a notification gets no answer
  assert.equal(got[0].result.protocolVersion, '2025-06-18');
  assert.equal(got[1].result.content[0].text, 'Kept as note 1.');
});

for (const child of running) child.kill();
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
