"""kabto open in a real browser: the app starts, may use several processor cores, trains a model and keeps its data.
python3 tests/open_browser_test.py      needs Playwright; build first: sh build.sh && cargo build --release"""
import pathlib, re, subprocess, sys
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
KABTO = sys.argv[1] if len(sys.argv) > 1 else str(ROOT / 'target/release' / ('kabto.exe' if sys.platform == 'win32' else 'kabto'))
SHOTS = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else None
s = subprocess.Popen([KABTO, 'open', '--port', '0', '--no-browser', '--folder', str(ROOT / 'dist')], stdout=subprocess.PIPE, text=True)
said = ''
while 'Ctrl+C' not in said: said += s.stdout.readline() or sys.exit('it did not start')
url = re.search(r'http://\S+/app/', said)[0]
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        for width in (1200, 390):
            page = b.new_page(viewport={'width': width, 'height': 800}); wrong = []
            page.on('console', lambda m: wrong.append(m.text) if m.type == 'error' and 'ERR_' not in m.text else None); page.on('pageerror', lambda e: wrong.append(str(e)))
            page.goto(url); page.wait_for_selector('textarea'); page.wait_for_timeout(1000)
            assert page.evaluate('crossOriginIsolated'), 'the page may not share memory between workers'
            assert page.evaluate("navigator.serviceWorker.ready.then(() => true)"), 'no service worker'
            if SHOTS: page.screenshot(path=str(SHOTS / f'open-{width}.png'))
            out = page.evaluate("""async () => { const { Brain, fit } = await import('./js/engine.js'); const b = new Brain(); let team = 0;
              const text = 'The smith folds the iron. The rider ties the helmet. '.repeat(80);
              await b.train({ text, size: fit(text.length), begin: 'The', until: 1500, onNote() {}, onReady: (i) => { team = i.team; } });
              const t = await b.write('The', { count: 5 }); b.end(); return [team, t.length > 0]; }""")
            assert out[1] and out[0] >= 1, out
            assert not wrong, wrong
            print('ok   ', width, 'px: starts, trains with', out[0], 'worker(s), no error in the console')
        b.close()
finally: s.kill()
