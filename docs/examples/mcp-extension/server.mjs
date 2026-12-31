// A small extension for Kabto: an MCP server with two tools, add_note and list_notes. Node only, nothing to install.
//   node docs/examples/mcp-extension/server.mjs [port]     an address for the app: Extensions, Add an extension
//   node docs/examples/mcp-extension/server.mjs --stdio    a program, for kabto bridge and for other apps
// The notes are in memory: they are gone when the server stops.
import { createServer } from 'node:http';
import { createInterface } from 'node:readline';

/* ---------- the tools: change this part ---------- */

const notes = [];
const TOOLS = [
  {
    name: 'add_note',
    description: 'Keeps one short note. Use it when the user asks to note or remember something.', // the model reads this to decide
    inputSchema: { type: 'object', properties: { text: { type: 'string', description: 'The note, in one sentence.' } }, required: ['text'], additionalProperties: false },
    run({ text }) {
      if (typeof text !== 'string' || !text.trim()) throw new Error('A note needs a text.'); // what a model sends can be wrong: check it
      notes.push(text.trim().slice(0, 500));
      return `Kept as note ${notes.length}.`;
    },
  },
  {
    name: 'list_notes',
    description: 'Gives all notes.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    run: () => notes.map((n, i) => `${i + 1}. ${n}`).join('\n') || 'There are no notes.',
  },
];

/* ---------- the protocol: the four messages that a server with tools has to answer ---------- */

const VERSIONS = ['2025-11-25', '2025-06-18'];

/** One JSON-RPC message in, one answer out. null: it was a notification, which gets none. */
function answer({ id, method, params = {} }) {
  if (id === undefined) return null;
  const ok = (result) => ({ jsonrpc: '2.0', id, result }), no = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
  if (method === 'initialize') return ok({ protocolVersion: VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: 'example-notes', version: '1.0.0' } });
  if (method === 'ping') return ok({});
  if (method === 'tools/list') return ok({ tools: TOOLS.map(({ run, ...tool }) => tool) });
  if (method === 'tools/call') {
    const tool = TOOLS.find((t) => t.name === params.name);
    if (!tool) return no(-32602, `There is no tool named ${params.name}.`);
    // A tool that fails says so in its result, so that the model can read why.
    try { return ok({ content: [{ type: 'text', text: tool.run(params.arguments ?? {}) }] }); } catch (e) { return ok({ content: [{ type: 'text', text: e.message }], isError: true }); }
  }
  return no(-32601, 'This server does not know that.'); // Kabto asks for server/discover first and goes on with initialize
}

/* ---------- two ways to reach it ---------- */

if (process.argv[2] === '--stdio') { // one message on each line. Print nothing else to the output.
  for await (const line of createInterface({ input: process.stdin })) {
    let out;
    try { out = answer(JSON.parse(line)); } catch { out = { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'This is not JSON.' } }; }
    if (out) process.stdout.write(`${JSON.stringify(out)}\n`);
  }
} else {
  const HERE = /^(https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?|tauri:\/\/localhost|http:\/\/tauri\.localhost)$/; // pages on this computer, and the desktop app
  const server = createServer(async (req, res) => {
    const page = req.headers.origin;
    if (page && !HERE.test(page)) { res.writeHead(403).end(); return; } // any web page can call your computer: refuse the ones you do not know
    if (page) { res.setHeader('Access-Control-Allow-Origin', page); res.setHeader('Vary', 'Origin'); }
    // Without these the browser does not let the app send its headers (CORS).
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'authorization, content-type, mcp-protocol-version, mcp-session-id, mcp-method, mcp-name' }).end(); return; }
    if (req.method !== 'POST' || req.url !== '/mcp') { res.writeHead(req.url === '/mcp' ? 405 : 404).end(); return; }
    let body = '', out;
    for await (const piece of req) { body += piece; if (body.length > 100_000) { res.writeHead(413).end(); return; } }
    try { out = answer(JSON.parse(body)); } catch { res.writeHead(400).end(); return; }
    if (out) res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(out)); else res.writeHead(202).end();
  });
  const port = Number(process.argv[2] ?? 8098);
  server.listen(port, '127.0.0.1', () => console.log(`In Kabto: Extensions, Add an extension, http://localhost:${server.address().port}/mcp`));
}
