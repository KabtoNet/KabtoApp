"""Does a real language model give the same numbers twice, on devices that are not alike? With the code of the app.
python3 tests/repeat_model.py folder      after sh build.sh. The folder holds the files of a small model: config.json,
generation_config.json, tokenizer_config.json, tokenizer.json, onnx/model_quantized.onnx. It stands in for SmolLM2 360M."""
import functools, hashlib, http.server, json, pathlib, sys, threading, time
from playwright.sync_api import sync_playwright
M, ROOT = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).resolve().parent.parent / 'dist'
FILES = ['config.json', 'generation_config.json', 'tokenizer_config.json', 'tokenizer.json', 'onnx/model_quantized.onnx']
data = {f: (M / f).read_bytes() for f in FILES}
# A page can say that it has 8 processors, but the worker asks for itself. So the number of threads is written into the file that is served, and the worker says what it got.
PICK = 'Math.min(8, Math.max(1, Math.ceil((navigator.hardwareConcurrency || 2) / 2)))'
def serve(shared, threads=0):
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
        def end_headers(self):
            if shared: self.send_header('Cross-Origin-Opener-Policy', 'same-origin'); self.send_header('Cross-Origin-Embedder-Policy', 'credentialless')
            super().end_headers()
        def do_GET(self):
            if not (threads and self.path.endswith('/js/browser-worker.js')): return super().do_GET()
            t = (ROOT / 'app/js/browser-worker.js').read_text(); assert PICK in t and '  spec = m;\n' in t
            b = ("let made = 0; const Plain = self.Worker; self.Worker = class extends Plain { constructor(...a) { super(...a); made++; } };\n" + t.replace(PICK, str(threads)).replace('  spec = m;\n', "  spec = m; new BroadcastChannel('threads').postMessage(made + 1);\n")).encode()
            self.send_response(200); self.send_header('content-type', 'text/javascript'); self.send_header('content-length', str(len(b))); self.end_headers(); self.wfile.write(b)
    H.extensions_map.update({'.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm'})
    s = http.server.ThreadingHTTPServer(('localhost', 0), functools.partial(H, directory=ROOT)); threading.Thread(target=s.serve_forever, daemon=True).start(); return s.server_port
def hub(r):
    u = r.request.url; head = {'access-control-allow-origin': '*'}
    if '/tree/' in u: r.fulfill(json=[{'path': f, 'size': len(d), 'oid': hashlib.sha1(b'blob %d\0' % len(d) + d).hexdigest()} for f, d in data.items()], headers=head); return
    f = next(f for f in FILES if u.split('?')[0].endswith('/' + f)); r.fulfill(body=data[f], headers={**head, 'content-type': 'application/octet-stream'})
ASKS = ['What is the capital of France?', 'Write one sentence about the sea.', 'Why is the sky blue? Answer in two sentences.', 'Schreibe einen Satz über Käse 🧀.']
WAYS = [('one thread', False, [], 1), ('three threads', True, [], 3), ('eight threads', True, [], 8), ('an older processor: no AVX, no FMA, two threads', True, ['--js-flags=--no-enable-avx --no-enable-avx2 --no-enable-fma3'], 2), ('slow compiler only', False, ['--js-flags=--liftoff-only'], 1)]
WAYS = WAYS[:0] if "--way" in sys.argv else WAYS
first, bad = None, 0
with sync_playwright() as p:
    for name, shared, args, threads in WAYS:
        b = p.chromium.launch(args=args); c = b.new_context(service_workers='block'); c.add_init_script("Object.defineProperty(navigator,'deviceMemory',{get:()=>8})")
        c.route('https://huggingface.co/**', hub); g = c.new_page(); g.on('pageerror', lambda e: print('     page:', str(e)[:300])); g.goto(f'http://localhost:{serve(shared, threads)}/app/'); t = time.time()
        got = g.evaluate("""async (asks) => { const B = await import('./js/browser.js'), R = await import('./js/repeat.js'), id = 'smollm2-360m'; let threads = 0; new BroadcastChannel('threads').onmessage = (e) => { threads = e.data; }; await B.load(id); const out = [];
            for (const ask of asks) out.push(R.writeAnswer({ model: B.BROWSER_MODELS.find((m) => m.id === id), ask, run: await B.repeat(id, { ask, most: R.WRITE_MOST }) })); return [threads, out]; }""", ASKS)
        first = first or got[1]; ok = got[1] == first and got[0] == threads; bad += not ok; print('ok   ' if ok else 'FAIL ', f'{name}: {len(ASKS)} answers, {sum(json.loads(r)["tokens"] for r in got[1])} words, threads: {got[0]}, {time.time() - t:.0f} s', flush=True); b.close()
for r in first or []: o = json.loads(r); print('    ', o['ask'], '->', o['answer'][:150].replace('\n', ' '), o['tokens'], o['end'], o['numbers'][:12])
# The whole way, as people go it: ask, seal, copy the link. Then somebody else, on another device, opens it and asks the model again.
with sync_playwright() as p:
    from playwright.sync_api import expect
    import base64
    b = p.chromium.launch(); port = serve(True); shots = ROOT.parent / 'tests/shots'; shots.mkdir(exist_ok=True)
    def person(size=(1280, 900)):
        c = b.new_context(service_workers='block', viewport={'width': size[0], 'height': size[1]}); c.set_default_timeout(400_000); c.add_init_script("Object.defineProperty(navigator,'deviceMemory',{get:()=>8})"); c.route('https://huggingface.co/**', hub)
        g = c.new_page(); g.on('pageerror', lambda e: print('     page:', str(e)[:300])); return g
    def step(ok, what):
        global bad; bad += not ok; print('ok   ' if ok else 'FAIL ', what, flush=True)
    g = person(); g.goto(f'http://localhost:{port}/app/#v=seal')
    g.get_by_role('button', name='Seal an answer of an AI').click(timeout=30_000); g.fill('#repeat-ask', ASKS[0]); expect(g.locator('#repeat-size')).to_contain_text('367 MB'); g.screenshot(path=str(shots / 'repeat-ask.png'))
    g.get_by_role('button', name='Get the answer').click(); g.get_by_role('button', name='Seal this answer').click(); expect(g.locator('#seal-words-part')).to_contain_text('This answer waits for you'); g.screenshot(path=str(shots / 'repeat-wait.png'))
    g.locator('#seal-words-part').get_by_role('button', name='Make a key').click(); g.fill('#pass-1', 'ten letters or more'); g.fill('#pass-2', 'ten letters or more'); g.get_by_role('button', name='Make the key').click()
    # By name: the dialog for the password stays open under the one for the backup, and its button is off for as long.
    with g.expect_download(timeout=60_000): g.get_by_role('button', name='Save the file').click(timeout=60_000)
    g.get_by_role('button', name='I have the file').click(timeout=30_000); g.get_by_role('button', name='Seal this answer').click(timeout=30_000); expect(g.locator('#sealed-answer h3')).to_have_text('The answer is sealed', timeout=30_000); g.screenshot(path=str(shots / 'repeat-sealed.png'))
    said = g.evaluate("async()=>(await (await import('./js/sealed.js')).all())[0].said"); link = g.evaluate("async()=>{const B=await import('./js/sealed.js'),L=await import('./js/seal-link.js'),S=await import('./js/seal.js');const o=(await B.all())[0];return L.sealLink(await S.readSeal(o.text),null,location.origin+'/app/check.html',o.said)}")
    step('Paris' in said and len(link) < 16000, f'asked and sealed, a link of {len(link)} letters')
    h = person((390, 844)); h.goto(link); expect(h.locator('.repeat-text')).to_contain_text('Paris', timeout=20_000); expect(h.locator('#seal-result .seal-card')).to_have_attribute('data-state', 'ok', timeout=20_000); print('     the seal says:', h.locator('#seal-result h3').inner_text())
    h.screenshot(path=str(shots / 'repeat-check.png'), full_page=True); h.get_by_role('button', name='Ask the model again').click(); expect(h.locator('#repeat-result h3')).to_have_text('Yes, the same answer', timeout=200_000); step(True, 'somebody else on a phone: the same answer'); h.screenshot(path=str(shots / 'repeat-same.png'), full_page=True)
    # Somebody changes the answer and seals the lie with a key of their own: the seal is fine, the model is not fooled.
    lie = said.replace('Paris', 'Lyon')
    false = g.evaluate("""async(said)=>{const S=await import('./js/seal.js'),M=await import('./js/maker.js'),L=await import('./js/seal-link.js');const me=await M.me(),file=await S.sha256(S.utf8(said)),note=S.makeNote({name:'answer.json',kind:'text'}),signature=await M.sign(await S.sealMessage(me.id,file,await S.sha256(S.utf8(note))));
        const s=await S.readSeal(S.writeSeal({file,size:S.utf8(said).length,note,key:me.key,backup:me.backup,signature,maker:me.id}));return L.sealLink(s,null,location.origin+'/app/check.html',said)}""", lie)
    h.goto('about:blank'); h.goto(false); expect(h.locator('.repeat-text')).to_contain_text('Lyon', timeout=20_000); expect(h.locator('#seal-result .seal-card')).to_have_attribute('data-state', 'ok', timeout=20_000); h.get_by_role('button', name='Ask the model again').click(); expect(h.locator('#repeat-result h3')).to_have_text('No, another answer', timeout=200_000); expect(h.locator('#repeat-result')).to_contain_text('Paris'); step(True, 'a false answer with a good seal is found out by the model'); h.screenshot(path=str(shots / 'repeat-lie.png'), full_page=True)
    # And without a new seal, one changed word breaks it.
    w = base64.urlsafe_b64encode(lie.encode()).decode().rstrip('='); h.goto('about:blank'); h.goto(link.split('&w=')[0] + '&w=' + w); expect(h.locator('#seal-result .seal-card')).to_have_attribute('data-state', 'bad', timeout=20_000); step(True, 'a changed word without a new seal: ' + h.locator('#seal-result h3').inner_text())
    b.close()
sys.exit(bool(bad))
