"""A model of the catalog, for real: downloaded from Hugging Face, started and asked inside Chromium, with the code of the app.
python3 tests/browser_model.py qwen3.5-0.8b      builds nothing: run sh build.sh first
A machine without a graphics chip draws WebGPU on the processor, which has no 16-bit numbers. There the 4-bit files with
32-bit numbers are taken instead: the same model and the same code, larger and much slower."""
import functools, http.server, json, pathlib, sys, threading, time
from playwright.sync_api import sync_playwright
ID, ROOT = sys.argv[1], pathlib.Path(__file__).resolve().parent.parent / 'dist'
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header('Cross-Origin-Opener-Policy', 'same-origin'); self.send_header('Cross-Origin-Embedder-Policy', 'require-corp'); super().end_headers()
H.extensions_map.update({'.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm'})
s = http.server.ThreadingHTTPServer(('localhost', 0), functools.partial(H, directory=ROOT)); threading.Thread(target=s.serve_forever, daemon=True).start()
bad = 0
def check(ok, what):
    global bad; bad += not ok; print('ok   ' if ok else 'FAIL ', what, flush=True)
with sync_playwright() as p:
    b = p.chromium.launch_persistent_context('', channel='chromium', args=['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader']); g = b.new_page(); g.set_default_timeout(3_000_000)
    g.on('console', lambda m: print('     page:', m.text[:400], flush=True) if m.type == 'error' else None); g.on('pageerror', lambda e: print('     page:', str(e)[:400], flush=True))
    g.goto(f'http://localhost:{s.server_port}/app/')
    real = g.evaluate("""async(id)=>{ const a=await navigator.gpu?.requestAdapter(); window.B=await import('/app/js/browser.js'); window.L=await import('/app/js/llm.js'); await import('/app/js/models.js'); const m=B.BROWSER_MODELS.find(o=>o.id===id);
        if(m.gpu && !a?.features.has('shader-f16')){ m.files=m.files.map(f=>f.replace('q4f16','q4')); m.dtype='q4'; const ask=navigator.gpu.requestAdapter.bind(navigator.gpu); navigator.gpu.requestAdapter=async(o)=>{const x=await ask(o); return x&&{features:{has:()=>true},limits:x.limits}}; }
        return [m.dtype, a?.info?.description ?? ''] }""", ID); print('files', real)
    t = time.time(); g.evaluate("async(id)=>{ await B.load(id,{onProgress:({phase,loaded,total})=>{ if(phase!==window.ph||loaded===total){window.ph=phase;console.log(phase,loaded,total)} }}) }", ID); check(True, f'downloaded, checked and started in {time.time() - t:.0f} s')
    def ask(messages, tools=()):
        t = time.time(); r = g.evaluate("""async([model,history,tools])=>{ let text='',calls=[],first=0,n=0; const t=performance.now(); for await (const e of L.converse({provider:'browser',model,messages:L.buildMessages({history,tools}),tools})){ if(e.type==='text'){first||=performance.now()-t;text+=e.text;n++} else calls=e.calls; } return {text,calls,first:first/1000,n} }""", [ID, messages, list(tools)])
        print(f"     {time.time() - t:.0f} s, first word after {r['first']:.0f} s: {r['text'][:300]!r} {json.dumps(r['calls'])[:200] if r['calls'] else ''}", flush=True); return r
    r = ask([{'role': 'user', 'content': 'What is the capital of Italy? One word.'}]); check('rome' in r['text'].lower(), 'an answer')
    can = g.evaluate("(id)=>{const m=B.BROWSER_MODELS.find(o=>o.id===id);return [!!m.sees,!!m.tools]}", ID)
    if can[0]:
        url = g.evaluate("()=>{const c=document.createElement('canvas');c.width=320;c.height=240;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,320,240);x.fillStyle='#d01818';x.beginPath();x.arc(160,120,80,0,7);x.fill();return c.toDataURL('image/jpeg',.9)}")
        r = ask([{'role': 'user', 'content': 'Which shape is in this picture, and which color is it? Answer in a few words.', 'images': [{'url': url}]}]); check('red' in r['text'].lower() and any(w in r['text'].lower() for w in ('circle', 'round', 'disc', 'ball', 'dot')), 'it sees a picture')
    if can[1]:
        tool = {'type': 'function', 'function': {'name': 'get_weather', 'description': 'The weather in a city today.', 'parameters': {'type': 'object', 'properties': {'city': {'type': 'string'}}, 'required': ['city']}}}
        q = {'role': 'user', 'content': 'What is the weather in Lisbon today?'}; r = ask([q], [tool]); ok = len(r['calls']) == 1 and not r['calls'][0].get('error') and 'lisbo' in r['calls'][0]['args'].get('city', '').lower(); check(ok, 'it calls a tool')
        if ok: c = r['calls'][0]; r = ask([q, {'role': 'assistant', 'content': r['text'], 'calls': r['calls']}, {'role': 'tool', 'callId': c['id'], 'name': c['name'], 'content': 'Sunny, 23 degrees.'}], [tool]); check('23' in r['text'] or 'sunny' in r['text'].lower(), 'it answers with what the tool found')
    b.close()
sys.exit(bool(bad))
