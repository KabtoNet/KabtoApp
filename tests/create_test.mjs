// Create, without a page: who is asked, where the token goes, what every answer becomes. The services are stand-ins in the shape
// of the official client; none was reached. node tests/create_test.mjs
import { strict as a } from 'node:assert';
import { CreateError, MODELS, create, kindOf, typeOf, whoRuns } from '../app/js/create.js';
let n = 0; const ok = async (name, f) => { await f(); n++; console.log('ok   ', name); };
const [qwen] = MODELS, wan = MODELS.find((m) => m.kind === 'video'), KEY = 'hf_secret_token', PNG = new Uint8Array([0x89, 80, 78, 71, 13, 10, 26, 10]), MP4 = new Uint8Array([0, 0, 0, 24, ...'ftypmp42'].map((c) => (typeof c === 'string' ? c.charCodeAt(0) : c)));
const fal = { 'fal-ai': { status: 'live', providerId: 'fal-ai/qwen-image', task: 'text-to-image' } };
let calls = [];
const serve = (routes) => { calls = []; globalThis.fetch = async (url, o = {}) => { calls.push({ url: String(url), method: o.method ?? 'GET', auth: o.headers?.Authorization ?? '', body: o.body ?? '' }); for (const [part, answer] of routes) if (String(url).includes(part)) { const r = typeof answer === 'function' ? answer() : answer; if (r instanceof Error) throw r; return r instanceof Response ? r : Response.json(r); } throw new TypeError('no route'); }; };
const who = (m) => ['/api/models/', { inferenceProviderMapping: m }], run = (m = qwen, o = {}) => create(m, ' A red boat ', { key: KEY, every: 1, ...o });
const falWay = (file = new Response(PNG), url = 'https://v3.fal.media/files/a.png') => { let i = 0; return [who(fal), ['/status', () => ({ status: ['IN_QUEUE', 'IN_PROGRESS', 'COMPLETED'][i++] })], ['/requests/r1', { images: [{ url }] }], ['?_subdomain=queue', { request_id: 'r1', status: 'IN_QUEUE', response_url: 'https://queue.fal.run/fal-ai/qwen-image/requests/r1' }], ['fal.media', file]]; };

await ok('a picture through fal: the addresses, the sentence, the parts', async () => {
  const parts = []; serve(falWay()); const { blob, by } = await run(qwen, { told: (p) => parts.push(p.part) });
  a.equal(blob.type, 'image/png'); a.equal(by, 'fal'); a.deepEqual([...new Set(parts)], ['who', 'line', 'work', 'file']);
  a.deepEqual(calls.map((c) => `${c.method} ${c.url}`), ['GET https://huggingface.co/api/models/Qwen/Qwen-Image?expand[]=inferenceProviderMapping', 'POST https://router.huggingface.co/fal-ai/fal-ai/qwen-image?_subdomain=queue', ...Array(3).fill('GET https://router.huggingface.co/fal-ai/fal-ai/qwen-image/requests/r1/status?_subdomain=queue'), 'GET https://router.huggingface.co/fal-ai/fal-ai/qwen-image/requests/r1?_subdomain=queue', 'GET https://v3.fal.media/files/a.png']);
  a.deepEqual(JSON.parse(calls[1].body), { prompt: 'A red boat' });
});
await ok('the token goes to the router and nowhere else, whatever the service answers', async () => {
  for (const c of calls) a.equal(c.auth, c.url.startsWith('https://router.huggingface.co/') ? `Bearer ${KEY}` : '', c.url);
  serve([who(fal), ['/x/status', { status: 'COMPLETED' }], ['/x', { images: [] }], ['?_subdomain=queue', { response_url: 'https://evil.example/x' }]]); await a.rejects(run(), { kind: 'bad' }); a.ok(calls.every((c) => !c.url.includes('evil.example')));
  serve([who({ 'fal-ai': { ...fal['fal-ai'], providerId: '../../evil' } })]); await a.rejects(run(), { kind: 'nobody' }); a.equal(calls.length, 1);
});
await ok('a video through WaveSpeedAI', async () => {
  let i = 0; serve([who([{ provider: 'wavespeed', status: 'live', providerId: 'wavespeed-ai/wan', task: 'text-to-video' }]), ['/predictions/', () => ({ data: i++ ? { status: 'completed', outputs: ['https://cdn.example/a.mp4'] } : { status: 'processing' } })], ['/api/v3/wavespeed-ai/wan', { data: { id: '1', urls: { get: 'https://api.wavespeed.ai/api/v3/predictions/1/result' } } }], ['cdn.example', new Response(MP4)]]);
  const { blob, by } = await run(wan); a.equal(blob.type, 'video/mp4'); a.equal(by, 'WaveSpeedAI'); a.ok(calls.some((c) => c.url === 'https://router.huggingface.co/wavespeed/api/v3/predictions/1/result'));
});
await ok('nobody runs it: the sentence is not sent', async () => { for (const m of [{}, { replicate: { status: 'live', task: 'text-to-image', providerId: 'x' } }, { 'fal-ai': { ...fal['fal-ai'], status: 'error' } }, { 'fal-ai': { ...fal['fal-ai'], task: 'text-to-video' } }]) { serve([who(m)]); await a.rejects(run(), { kind: 'nobody' }); a.equal(calls.length, 1); } });
await ok('what a service refuses', async () => {
  for (const [status, kind] of [[401, 'auth'], [402, 'credit'], [403, 'auth'], [429, 'limit'], [422, 'refused'], [500, 'bad']]) { serve([who(fal), ['router', Response.json({ error: 'Because <b>of</b>\u202e this' }, { status })]]); await a.rejects(run(), (e) => e instanceof CreateError && e.kind === kind && e.detail === 'Because <b>of</b> this'); a.equal(calls.filter((c) => c.method === 'POST').length, 1, 'never sent twice'); }
  serve([who(fal), ['router', new TypeError('cors')]]); await a.rejects(run(), { kind: 'offline' });
});
await ok('a short gap while it works does not lose it, a file that cannot be read keeps its address', async () => {
  const way = falWay(); let gap = 2; const status = way[1][1]; way[1][1] = () => (gap-- > 0 ? new TypeError('gone') : status()); serve(way); a.equal((await run()).blob.type, 'image/png');
  serve(falWay(new TypeError('cors'))); await a.rejects(run(), { kind: 'blocked', url: 'https://v3.fal.media/files/a.png' }); serve(falWay(new Response('<html>'))); await a.rejects(run(), { kind: 'blocked' }); serve(falWay(undefined, 'http://plain.example/a.png')); await a.rejects(run(), { kind: 'bad' });
});
await ok('stop ends it', async () => { const c = new AbortController(); serve([who(fal), ['/status', () => { setTimeout(() => c.abort(), 5); return { status: 'IN_PROGRESS' }; }], ['router', { response_url: 'https://queue.fal.run/a/requests/1' }]]); await a.rejects(run(qwen, { signal: c.signal }), { name: 'AbortError' }); });
await ok('pictures and videos by words, files by their first bytes', async () => { a.deepEqual(['a cat', 'a video of a cat', 'Animate a boat', 'short film, rain', 'a filming crew'].map(kindOf), ['picture', 'video', 'video', 'video', 'picture']); a.equal(typeOf(new Uint8Array([1, 2])), ''); a.equal(MODELS[0].kind, 'picture'); serve([who(fal)]); a.deepEqual(await whoRuns(qwen), { provider: 'fal-ai', id: 'fal-ai/qwen-image' }); });
console.log(`all passed: ${n}`);
