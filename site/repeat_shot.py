#!/usr/bin/env python3
"""The picture of "Did the AI really say this?" on the site and in README.md: python3 site/repeat_shot.py folder, after sh build.sh.
The app is the real one from dist/. The folder holds the files of a small model, as for tests/repeat_model.py: it stands in for
SmolLM2 360M, and really answers, twice. The words beside the picture say so. Needs Playwright and Pillow. build.sh leaves this file out."""
import functools, hashlib, io, pathlib, sys, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from PIL import Image
from playwright.sync_api import expect, sync_playwright
ROOT, MODEL, ASK = pathlib.Path(__file__).resolve().parent.parent, pathlib.Path(sys.argv[1]), 'What is the capital of France?'
data = {f: (MODEL / f).read_bytes() for f in ('config.json', 'generation_config.json', 'tokenizer_config.json', 'tokenizer.json', 'onnx/model_quantized.onnx')}
class Site(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm'}
    def log_message(self, *a): pass
    def end_headers(self): self.send_header('Cross-Origin-Opener-Policy', 'same-origin'); self.send_header('Cross-Origin-Embedder-Policy', 'credentialless'); super().end_headers()
def hub(r):
    u, head = r.request.url.split('?')[0], {'access-control-allow-origin': '*'}
    if '/tree/' in u: return r.fulfill(json=[{'path': f, 'size': len(d), 'oid': hashlib.sha1(b'blob %d\0' % len(d) + d).hexdigest()} for f, d in data.items()], headers=head)
    r.fulfill(body=data[next(f for f in data if u.endswith('/' + f))], headers={**head, 'content-type': 'application/octet-stream'})
# One question to the model, and the answer sealed with a key that is thrown away. The link is the one that people send.
MAKE = """async (ask) => { const [B, R, S, M, L] = await Promise.all(['browser', 'repeat', 'seal', 'maker', 'seal-link'].map((n) => import(`./js/${n}.js`))), id = 'smollm2-360m';
  await B.load(id); const said = R.writeAnswer({ model: B.BROWSER_MODELS.find((m) => m.id === id), ask, run: await B.repeat(id, { ask, most: R.WRITE_MOST }) });
  await M.makeMe('only for a picture', () => true); const me = await M.me(), file = await S.sha256(S.utf8(said)), note = S.makeNote({ name: R.ANSWER_NAME, kind: 'text' });
  const signature = await M.sign(await S.sealMessage(me.id, file, await S.sha256(S.utf8(note)))), s = await S.readSeal(S.writeSeal({ file, size: S.utf8(said).length, note, key: me.key, backup: me.backup, signature, maker: me.id }));
  return [L.sealLink(s, null, location.origin + '/app/check.html', said), said]; }"""
def save(png, *files):
    im = Image.open(io.BytesIO(png)).convert('RGB')
    for f, w in files: s = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS); s.save(ROOT / f, quality=78, method=6); print(f, s.size, (ROOT / f).stat().st_size)
server = ThreadingHTTPServer(('localhost', 0), functools.partial(Site, directory=str(ROOT / 'dist'))); threading.Thread(target=server.serve_forever, daemon=True).start(); url = f'http://localhost:{server.server_port}/app/'
with sync_playwright() as pw:
    b = pw.chromium.launch(); c = b.new_context(viewport={'width': 660, 'height': 1000}, device_scale_factor=2, service_workers='block', reduced_motion='reduce'); c.set_default_timeout(400_000)
    c.add_init_script("Object.defineProperty(navigator,'deviceMemory',{get:()=>8})"); c.route('https://huggingface.co/**', hub)
    p = c.new_page(); p.goto(url); link, said = p.evaluate(MAKE, ASK); print(said); p.goto('about:blank')
    q = c.new_page(); q.goto(link); expect(q.locator('#seal-result .seal-card')).to_have_attribute('data-state', 'ok', timeout=60_000); q.get_by_role('button', name='Ask the model again').click(); expect(q.locator('#repeat-result h3')).to_have_text('Yes, the same answer'); q.wait_for_timeout(400)
    q.locator('#repeat-result .seal-card').evaluate('(n) => n.blur()')
    # The check of the seal stands between the two parts. It is left out here, and the words beside the picture say so.
    q.add_style_tag(content='#seal-result { display: none }')
    def part():
        top, end = q.locator('.repeat-text').bounding_box(), q.locator('#repeat-result .seal-card').bounding_box(); return q.screenshot(full_page=True, clip={'x': 0, 'y': top['y'] - 16, 'width': q.viewport_size['width'], 'height': end['y'] + end['height'] - top['y'] + 32})
    q.evaluate('scrollTo(0, 0)'); save(part(), ('site/assets/shots/answer-1100.webp', 1100))
    q.set_viewport_size({'width': 360, 'height': 900}); q.evaluate('scrollTo(0, 0)'); q.wait_for_timeout(300); save(part(), ('site/assets/shots/answer-phone-700.webp', 700))
    b.close()
