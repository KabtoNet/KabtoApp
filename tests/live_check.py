"""Is the site that people use fine? python3 tests/live_check.py [address]. Needs Playwright. It writes nothing there."""
import json, re, sys, time, urllib.request, pathlib
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE = (sys.argv[1] if len(sys.argv) > 1 else re.search(r"DOMAIN = '(.+?)'", (ROOT / 'site/settings.js').read_text())[1]).rstrip('/')
bad = []
def check(ok, what): print('ok   ' if ok else 'FAIL ', what); ok or bad.append(what)
def get(path):
    for again in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(SITE + path, headers={'User-Agent': 'kabto-live-check'}), timeout=20) as r: return r.status, r.headers, r.read()
        except Exception as e: last = e; time.sleep(5 * (again + 1))
    return 0, {}, str(last).encode()
for path in ('/', '/app/', '/docs/', '/docs/roadmap.html', '/projects.json', '/app/engine/kabto.wasm', '/app/js/start.js', '/assets/og.png'):
    status, head, data = get(path); check(status == 200 and len(data) > 100, f'{path} answers ({status}, {len(data)} bytes)')
_, head, _ = get('/app/')
csp = head.get('Content-Security-Policy', '')
check("default-src 'none'" in csp and 'unsafe-inline' not in csp and "frame-ancestors 'none'" in csp, 'the app has its strict policy')
check(head.get('Cross-Origin-Embedder-Policy') == 'require-corp' and head.get('Cross-Origin-Opener-Policy') == 'same-origin', 'shared memory for Teach is allowed')
check('max-age' in head.get('Strict-Transport-Security', ''), 'only https')
with sync_playwright() as pw:
    b = pw.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']); p = b.new_page(); errors = []
    p.on('pageerror', lambda e: errors.append(str(e))); p.goto(SITE + '/app/'); p.locator('#suggestions button').first.wait_for(timeout=20000); check(True, 'the app starts')
    p.click('[data-go=models]'); p.locator('#get-model').wait_for(timeout=20000); check(True, 'a model can be downloaded')
    seen = p.evaluate("async()=>{const s=await import('/app/js/scene3d.js');const sc=s.read('a red cat on a sofa').scene;const {mesh}=await import('/app/js/engine.js');return (await mesh(s.toNumbers(s.layOut(sc)).numbers,'glb',60))?.file?.length ?? 0}"); check(seen > 5000, f'the engine works ({seen} bytes of 3D)')
    p.goto(SITE + '/app/#v=game&say=a+kart+race+on+the+beach'); p.reload(); p.locator('.play-go').wait_for(timeout=60000); title = p.locator('.play-panel h2').inner_text(); p.click('.play-go'); p.wait_for_timeout(6000); check(title == 'Panda Kart Cup' and p.locator('.play[data-mode=play]').count() == 1 and 'Lap' in p.locator('.play-goal').inner_text(), f'a sentence becomes a game that runs ({title})')
    check(p.evaluate('crossOriginIsolated'), 'the page is isolated'); check(not errors, f'no error in the page {errors[:2]}'); b.close()
print(SITE, 'is fine' if not bad else f'has {len(bad)} problem(s)'); sys.exit(bool(bad))
