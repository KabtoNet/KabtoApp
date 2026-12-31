// A stand-in for a model server, to try the app and to test a change without a model. Node only, nothing to install:
//   node docs/examples/provider/server.mjs [port]
// It speaks the part of the OpenAI format that Kabto uses: GET /v1/models, and POST /v1/chat/completions as a stream.
// It is not a model. It says back what it was sent, which shows what the app sends.
//   "show"            answers with the messages it got, word for word
//   "note: buy milk"  calls a tool with "note" in its name, when the app offers one
//   anything else     a short answer
import { createServer } from 'node:http';

const port = Number(process.argv[2] ?? 8099);
const HERE = /^(https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?|tauri:\/\/localhost|http:\/\/tauri\.localhost)$/; // pages on this computer, and the desktop app

function reply({ messages = [], tools = [] }) {
  const last = messages.at(-1) ?? {}, text = typeof last.content === 'string' ? last.content : 'a message with a picture';
  if (last.role === 'tool') return { content: `The tool answered:\n\n${text}` };
  if (/^show\b/i.test(text)) return { content: `This is what I was sent:\n\n\`\`\`json\n${JSON.stringify(messages, null, 2)}\n\`\`\`` };
  const note = /^note:\s*(.+)/is.exec(text)?.[1], tool = note && tools.find((t) => /note/i.test(t.function?.name));
  if (tool) return { tool_calls: [{ index: 0, id: `call${messages.length}`, type: 'function', function: { name: tool.function.name, arguments: JSON.stringify({ text: note }) } }] };
  const skill = /The user chose the skill "([^"]+)"/.exec(messages[0]?.content)?.[1];
  return { content: `You said: ${text.slice(0, 200)}\n\nI am a stand-in, not a model.${skill ? ` I was told to use the skill ${skill}.` : ''}${tools.length ? ` I was offered ${tools.length} tools.` : ''}` };
}

const server = createServer(async (req, res) => {
  const page = req.headers.origin;
  // A web page may only read the answer when the server says so (CORS). This one says it to pages on this computer.
  if (page && HERE.test(page)) { res.setHeader('Access-Control-Allow-Origin', page); res.setHeader('Vary', 'Origin'); }
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'authorization, content-type' }).end(); return; }
  const json = (code, o) => res.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify(o));
  if (req.method === 'GET' && req.url === '/v1/models') { json(200, { object: 'list', data: [{ id: 'example-model', object: 'model' }] }); return; }
  if (req.method !== 'POST' || req.url !== '/v1/chat/completions') { json(404, { error: { message: 'Nothing here. The address ends in /v1.' } }); return; }
  let body = '';
  for await (const piece of req) body += piece;
  try { body = JSON.parse(body); } catch { json(400, { error: { message: 'This is not JSON.' } }); return; }
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  const send = (delta, finish_reason = null) => res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason }] })}\n\n`);
  const answer = reply(body);
  if (answer.tool_calls) send(answer);
  else for (const word of answer.content.match(/\s*\S+/g)) { send({ content: word }); await new Promise((go) => { setTimeout(go, 5); }); } // a few words at a time, as a model does
  send({}, answer.tool_calls ? 'tool_calls' : 'stop');
  res.end('data: [DONE]\n\n');
});
server.listen(port, '127.0.0.1', () => console.log(`In Kabto: Models, Other service, http://localhost:${server.address().port}/v1`));
