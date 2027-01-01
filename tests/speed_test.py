#!/usr/bin/env python3
"""How fast the app is, and what it does when things go wrong. Needs Playwright and a build (sh build.sh).
python3 tests/speed_test.py [part of a test name ...]
Every test prints what it measured. The limits are wide: they catch a real step back, not a slow machine.
The app is served as on the site: gzip, ETag, the same CSP. HTTP/1.1, so a first opening is a little slower here than there."""
import gzip, hashlib, json, os, re, shutil, sys, tempfile, threading, time
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
expect.set_options(timeout=15000)
ROOT = Path(__file__).resolve().parent.parent
CSP = next(h['value'] for r in json.load(open(ROOT / 'vercel.json'))['headers'] if r['source'].startswith('/app') for h in r['headers'] if h['key'].lower() == 'content-security-policy')
KIND = {'html': 'text/html; charset=utf-8', 'js': 'text/javascript', 'mjs': 'text/javascript', 'css': 'text/css', 'json': 'application/json', 'webmanifest': 'application/manifest+json', 'wasm': 'application/wasm', 'webp': 'image/webp', 'png': 'image/png', 'woff2': 'font/woff2'}
SLOW = 1_600_000 / 8 # bytes a second: 1.6 Mbit/s
WAIT = .15
DIST = Path(os.environ.get('DIST') or ROOT / 'dist') # another build to compare with

class Net: # what the network does at the moment
    slow = off = False; bad = set(); hits = []; lock = threading.Lock(); free = 0; dist = DIST
    @classmethod
    def reset(c): c.slow = c.off = False; c.bad = set(); c.hits = []; c.dist = DIST
packed = {}
class App(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def log_message(s, *a): pass
    def do_HEAD(s): s.do_GET()
    def do_GET(s):
        path = s.path.split('?')[0]; path += 'index.html' if path.endswith('/') else ''; f = Net.dist / path.lstrip('/')
        if Net.off: s.connection.close(); s.close_connection = True; return
        ok = f.is_file() and f.name not in Net.bad
        raw = f.read_bytes() if ok else b'not here'; tag = '"%s"' % hashlib.sha1(raw).hexdigest()[:16]; ext = f.suffix[1:]
        small = ext in ('html', 'js', 'mjs', 'css', 'json', 'webmanifest', 'wasm')
        if small and (tag not in packed): packed[tag] = gzip.compress(raw, 9)
        body = packed[tag] if small else raw; same = ok and s.headers.get('if-none-match') == tag
        code = 304 if same else 200 if ok else 404; body = b'' if same else body
        if Net.slow:
            time.sleep(WAIT)
            with Net.lock: Net.free = max(Net.free, time.time()) + (len(body) + 300) / SLOW; till = Net.free
            time.sleep(max(0, till - time.time()))
        Net.hits.append((path, code, len(body) if s.command == 'GET' else 0))
        try:
            s.send_response(code)
            for k, v in {'Content-Type': KIND.get(ext, 'text/plain'), 'Content-Length': str(len(body)), 'ETag': tag, 'Cache-Control': 'public, max-age=0, must-revalidate', 'Content-Security-Policy': CSP, 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', **({'Content-Encoding': 'gzip'} if small and not same else {})}.items(): s.send_header(k, v)
            s.end_headers(); s.wfile.write(body if s.command == 'GET' else b'')
        except OSError: pass

say = {'mode': 'text', 'gone': 0}; asked = []
def long_answer(size):
    """Text, code and tables, as a model writes them."""
    out = []; n = 0; have = 0
    while have < size:
        n += 1; part = f'## Part {n}\n\nSome **bold** text with `code`, a [link](https://example.org/{n}) and $x^2 + {n}$ in it. ' + ' '.join(f'Word {n * 12 + k} follows here.' for k in range(12)) + ' ' + f'\n\n```python\n' + ''.join(f'def f{n}_{i}(x):\n    return x * {i} + {n}\n' for i in range(14)) + '```\n\n| Name | Value | Note |\n|---|---:|---|\n' + ''.join(f'| row {i} | {i * n} | *some* text {i} |\n' for i in range(12)) + '\n- one\n- two\n  - deeper\n- three\n\n'
        out.append(part); have += len(part)
    return ''.join(out)[:size]
class Llm(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def log_message(s, *a): pass
    def head(s, kind, length=None):
        s.send_response(200)
        for k, v in {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*, authorization, content-type, accept', 'Cross-Origin-Resource-Policy': 'cross-origin', 'Content-Type': kind, 'Connection': 'close', **({'Content-Length': str(length)} if length is not None else {})}.items(): s.send_header(k, v)
        s.end_headers(); s.close_connection = True
    def do_OPTIONS(s): s.head('text/plain', 0)
    def do_GET(s): b = b'{"object":"list","data":[{"id":"test-model-70b"}]}'; s.head('application/json', len(b)); s.wfile.write(b)
    def do_POST(s):
        body = json.loads(s.rfile.read(int(s.headers['content-length']))); asked.append(body); mode = say['mode']
        put = lambda b: (s.wfile.write(b), s.wfile.flush()); delta = lambda t: put(f'data: {json.dumps({"choices": [{"index": 0, "delta": {"content": t}}]})}\n\n'.encode())
        try:
            if mode == 'html': b = b'<html><script>alert(1)</script>'; s.head('text/html', len(b)); put(b); return
            if mode == 'noise': b = os.urandom(300_000); s.head('text/event-stream', len(b)); put(b); return
            s.head('text/event-stream')
            if mode == 'broken': delta('The first half '); put(b'data: {"choices":[{"delta":{"content":"lost\n\n'); return
            if mode == 'cut': delta('The first half '); time.sleep(.3); return
            if mode == 'silent': delta('The first half '); time.sleep(say.get('wait', 60)); return
            if mode == 'flood': # never ends
                while True: delta('word ' * 4000)
            if mode == 'oneline': # never ends, and never a line end
                put(b'data: ')
                while True: put(b'x' * 65536)
            if mode == 'slow':
                for i in range(400): delta(f'w{i} '); time.sleep(.05)
            elif mode == 'long':
                text = long_answer(200_000)
                for i in range(0, len(text), 400): delta(text[i:i + 400]); time.sleep(.02)
            else: delta('Fine, '); delta('**done**.')
            put(b'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')
        except OSError: say['gone'] += 1

class Server(ThreadingHTTPServer): daemon_threads = True; request_queue_size = 64; handle_error = lambda *a: None # a tab that closes is no error
def serve(h): s = Server(('localhost', 0), h); threading.Thread(target=s.serve_forever, daemon=True).start(); return s.server_port
APP, MODEL = serve(App), serve(Llm); URL = f'http://localhost:{APP}/app/'

# ---------- the page tells what it does ----------
WATCH = """(() => { const w = window.__w = { long: [], contexts: 0, lost: 0, workers: 0, audio: [], urls: 0, focus: 0, paint: 0 };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) w.long.push(Math.round(e.duration)); }).observe({ type: 'longtask', buffered: true }); } catch {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === 'first-contentful-paint') w.paint = Math.round(e.startTime); }).observe({ type: 'paint', buffered: true }); } catch {}
  document.addEventListener('focusin', (e) => { if (e.target.id === 'input') w.focus ||= Math.round(performance.now()); }, true);
  const get = HTMLCanvasElement.prototype.getContext, seen = new WeakSet(); HTMLCanvasElement.prototype.getContext = function (k, ...a) { const c = get.call(this, k, ...a); if (c && /webgl/.test(k) && !seen.has(c)) { seen.add(c); w.contexts++; } return c; };
  const W = window.Worker; window.Worker = class extends W { constructor(...a) { super(...a); w.workers++; } terminate() { w.workers--; super.terminate(); } };
  const A = window.AudioContext; window.AudioContext = class extends A { constructor(...a) { super(...a); w.audio.push(this); } };
  const make = URL.createObjectURL, drop = URL.revokeObjectURL; URL.createObjectURL = (o) => { w.urls++; return make.call(URL, o); }; URL.revokeObjectURL = (u) => { w.urls--; drop.call(URL, u); };
  let raf = 0; const ask = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => { w.frames = ++raf; return ask(f); }; })()"""
told = []
def tell(what, value, most=None, unit='ms'):
    ok = most is None or value <= most; told.append((what, value, unit, most, ok)); print(f'        {what}: {value} {unit}' + ('' if most is None else f' (limit {most})')); assert ok, f'{what}: {value} {unit}, the limit is {most}'
settle = lambda p, ms=300: p.wait_for_timeout(ms)
def until(p, js, arg=None, ms=30000): # wait_for_function needs eval, which the CSP refuses
    end = time.time() + ms / 1000
    while True:
        try:
            if p.evaluate(js, arg): return
        except Exception as e:
            if 'navigation' not in str(e): raise
        assert time.time() < end, f'never: {js}'
        p.wait_for_timeout(30)
def model(p): # a model is in use, without a click
    p.evaluate("(u) => localStorage.setItem('kabto.settings', JSON.stringify({ provider: 'custom', baseUrl: u, model: 'test-model-70b', saved: [{ provider: 'custom', baseUrl: u, model: 'test-model-70b', keyed: false }] }))", f'http://localhost:{MODEL}/v1')
def start(p, url=URL): p.goto(url); expect(p.locator('#connection')).to_contain_text(re.compile('.')); until(p, 'window.__w?.focus > 0 || document.body?.dataset.view !== "home"')
def begin(p): p.add_init_script("try { localStorage.setItem('kabto.more', 'open'); } catch {}"); start(p); model(p); p.reload(); expect(p.locator('#connection')).to_contain_text('test-model-70b')
def ask(p, text): p.fill('#input', text); p.keyboard.press('Enter')
answer = lambda p: p.locator('.msg.assistant').last
def idle(p, ms=20000): expect(p.locator('body[data-busy]')).to_have_count(0, timeout=ms)
def pauses(p, act): p.evaluate('window.__w.long = []'); act(); settle(p, 200); return p.evaluate('[Math.max(0, ...window.__w.long), window.__w.long.filter((n) => n > 200).length]')
def give(p, chats): return p.evaluate("async (l) => (await import('/app/js/store.js')).importChats(l)", chats)
def stored(p, id): return p.evaluate("async (id) => (await import('/app/js/store.js')).getChat(id)", id)
def holds(p, id, n): until(p, "async ([id, n]) => (await (await import('/app/js/store.js')).getChat(id))?.messages.length === n", [id, n]) # a slow computer writes later
def chats(p): return p.evaluate("async () => (await import('/app/js/store.js')).listChats()")
NOW = int(time.time() * 1000)
def chat(i, n=2, words=30): return {'id': f'chat-{i}', 'title': f'Chat number {i}', 'createdAt': NOW - i * 3_600_000, 'updatedAt': NOW - i * 3_600_000, 'messages': [{'id': f'm{i}-{k}', 'role': 'user' if k % 2 == 0 else 'assistant', 'content': f'Text {k} of chat {i}. ' + ('**Bold** and `code`. ' if k % 2 else '') + 'word ' * words, 'ts': NOW, **({'model': 'test-model-70b'} if k % 2 else {})} for k in range(n)]}
def heap(p):
    c = p.context.new_cdp_session(p); c.send('HeapProfiler.enable'); c.send('Performance.enable')
    for _ in range(3): c.send('HeapProfiler.collectGarbage')
    m = {x['name']: x['value'] for x in c.send('Performance.getMetrics')['metrics']}; c.detach(); return round(m['JSHeapUsedSize'] / 1e6, 1), int(m['Nodes']), int(m['JSEventListeners'])

# ---------- 1. opening ----------
def t_open_first(p):
    c = p.context.new_cdp_session(p); c.send('Network.enable'); got = {}; kinds = {}
    c.on('Network.responseReceived', lambda e: kinds.setdefault(e['requestId'], e['response']['url'])); c.on('Network.loadingFinished', lambda e: got.__setitem__(e['requestId'], e['encodedDataLength']))
    c.send('Network.emulateNetworkConditions', {'offline': False, 'latency': 150, 'downloadThroughput': SLOW, 'uploadThroughput': SLOW}); c.send('Emulation.setCPUThrottlingRate', {'rate': 4})
    p.goto(URL, wait_until='commit'); until(p, 'window.__w?.focus > 0', ms=90000); w = p.evaluate('window.__w'); before = {kinds.get(k, '?').split('/app/')[-1] or 'index.html': v for k, v in got.items()}
    if '-v' in sys.argv: [print('          ', v, k) for k, v in sorted(before.items(), key=lambda x: -x[1])]
    tell('files before one can type', len(before), 60, 'files'); tell('size of them', round(sum(before.values()) / 1000), 450, 'KB'); tell('first picture', w['paint'], 8000); tell('one can type', w['focus'], 15000)
    until(p, '!!navigator.serviceWorker.controller', ms=90000); settle(p, 500); tell('everything, with the copy for offline', round(sum(n for _, _, n in Net.hits) / 1000), 1500, 'KB')
def t_open_again(p):
    start(p); until(p, '!!navigator.serviceWorker.controller', ms=60000); settle(p, 800); c = p.context.new_cdp_session(p); c.send('Emulation.setCPUThrottlingRate', {'rate': 4})
    for what in ('slow', 'off'):
        Net.hits = []; setattr(Net, what, True); p.goto(URL, wait_until='commit', timeout=60000); until(p, 'window.__w?.focus > 0', ms=90000)
        tell('second opening, slow network' if what == 'slow' else 'second opening, no network', p.evaluate('window.__w.focus'), 15000 if what == 'slow' else 8000)
        if what == 'slow': tell('files asked from the network', len(Net.hits), 80, 'files')
        settle(p, 500); setattr(Net, what, False)

# ---------- 2. a lot of data, with a processor four times slower ----------
def slow(p, rate=4): p.context.new_cdp_session(p).send('Emulation.setCPUThrottlingRate', {'rate': rate})
def t_many_chats(p):
    begin(p); give(p, [chat(i, 6) for i in range(500)]); slow(p); p.reload(); expect(p.locator('.chat-item')).to_have_count(200, timeout=20000)
    w = p.evaluate('[window.__w.focus, Math.max(0, ...window.__w.long)]'); tell('500 chats: one can type', w[0], 8000); tell('500 chats: longest pause at the start', w[1], 1500)
    tell('500 chats: longest pause of a question', pauses(p, lambda: (ask(p, 'Hi'), idle(p)))[0], 1000)
    def find(): p.keyboard.press('Control+k'); expect(p.locator('#search-words')).to_be_focused(timeout=30000); p.keyboard.type('number 499'); expect(p.locator('#search-found .pick')).to_have_count(1, timeout=60000)
    t = time.time(); tell('500 chats: longest pause of a search', pauses(p, find)[0], 1000); tell('500 chats: time of a search', round((time.time() - t) * 1000), 60000)
def t_long_chat(p):
    begin(p); give(p, [chat(1, 1000, 60), chat(2)]); p.reload(); expect(p.locator('.chat-item')).to_have_count(2); slow(p); t = time.time()
    n = pauses(p, lambda: (p.locator('.chat-open').nth(0).click(), expect(p.locator('.msg').last).to_contain_text('Text 999'))); tell('1,000 messages: opened after', round((time.time() - t) * 1000), 10000); tell('1,000 messages: longest pause when opened', n[0], 2500)
    n = pauses(p, lambda: (ask(p, 'And now?'), expect(answer(p)).to_contain_text('Fine, done'), idle(p))); tell('1,000 messages: longest pause of a question', n[0], 1500)
    p.locator('#thread').evaluate('(t) => { t.scrollTop = 0; }'); settle(p); expect(p.locator('.msg').first).to_contain_text('Text 0 of'); assert p.locator('.msg').count() == 1002
    assert p.locator('#thread').evaluate('(t) => t.scrollTop') < 3000, 'the top of the chat moved away'
def t_keyboard_room(p): # the keyboard of a phone takes half of the page: the end of the chat stays in sight, and a place further up stays too
    begin(p); give(p, [chat(1, 20, 60)]); p.set_viewport_size({'width': 390, 'height': 844}); p.goto(URL + '#c=chat-1'); p.reload(); expect(p.locator('.msg')).to_have_count(20); settle(p)
    under = lambda: p.locator('#thread').evaluate('(t) => Math.round(t.scrollHeight - t.scrollTop - t.clientHeight)'); p.focus('#input'); p.set_viewport_size({'width': 390, 'height': 504}); settle(p); assert under() < 3, under()
    p.keyboard.type('a long line that goes on and on ' * 5); settle(p); assert under() < 3, under()
    p.locator('#thread').evaluate('(t) => { t.scrollTop = 900; }'); settle(p); p.set_viewport_size({'width': 390, 'height': 844}); settle(p); assert abs(p.locator('#thread').evaluate('(t) => t.scrollTop') - 900) < 3
def t_long_answer(p):
    begin(p); slow(p); say['mode'] = 'long'; ask(p, 'Write'); expect(p.locator('body[data-busy]')).to_have_count(1); n = pauses(p, lambda: idle(p, 180000)); body = answer(p).locator('.msg-body')
    tell('200 KB answer: longest pause while it is written', n[0], 1500); tell('200 KB answer: pauses over 200 ms', n[1], 60, 'times')
    want = p.evaluate("async (t) => { const m = await import('/app/js/markdown.js'), b = document.createElement('div'); b.append(m.render(t, { copyLabel: 'x', copiedLabel: 'x', tableLabel: 'x' })); return [b.children.length, b.textContent.replace(/\\s|x/g, '').length]; }", long_answer(200_000))
    assert body.evaluate('(b) => b.children.length') == want[0], 'the blocks differ from a drawing in one go'
    assert body.evaluate("(b) => [...new Set([...b.querySelectorAll('h1, h2, h3')].map((h) => h.getAttribute('aria-level')))].join()") == '3', 'a heading has the wrong level for a screen reader'
GROWS = [ # long blocks that grow at their end, and what can end them
    'Steps:\n1. one\n2. two\n   more of two\n3. a | b\n|---|---|\n| 1 | 2 |\n4. four\n\n5. five\n\n   par\n\n6. six\n- other\n- list\nlazy line\n- c\n\nend\n',
    '1. one\n2. ```js\n   a\n\nb\n   ```\n3. $$\n   x\n   $$\n4. # head\n   ## two\n5. - in\n   - in\n     - deep\n6) six\n* * *\n7. seven\n\n\nwords\n1. again\n2. $$\ny\n$$\n3. z\n',
    'Text\n- a\n- b\n  1. c\n  2. d\n\n     e\n- f\n\n\n- g\n---\n- h\n+ i\n> q\n1. r\n\n- s\n\n1. t\n2. u\n',
    '| a | b |\n|---|--:|\n| 1 | `x|y` |\n| 2 | **b** |\n3 | no edge\nplain\n\n| c | d |\n| - | - |\n| 1 | 2 |\n- x | y\n- z\n\na | b\n--|--\n1 | 2\n# end | x\n```\n| not |\n',
    '```html\n<a>\u200b\n\n<b>\U000e0041x\n`` `\n~~~\n ```\nafter\n~~~ x\n1. a\n```\n~~~~\ntext\n```js\nlast',
    '3. three\ntext\n1. one\n\n1. x\n\ny\n\n2. z\n\t- tab\n10. ten\n\n    code\n11. eleven\r\n12. twelve\r\n13. a\n',
]
def t_styles(p): # a new word in a long answer: the browser looks at the style of a few things, not of the whole page
    begin(p); give(p, [{**chat(1), 'messages': [chat(1)['messages'][0], {'id': 'long', 'role': 'assistant', 'content': long_answer(20_000) + '\n\nend\n\n' + ''.join(f'{i}. step\n' for i in range(1, 300)), 'ts': NOW}]}]); p.goto(URL + '#c=chat-1'); p.reload(); expect(p.locator('.msg')).to_have_count(2); settle(p, 500)
    k = p.context.browser.new_browser_cdp_session(); ev, over = [], []; k.on('Tracing.dataCollected', lambda e: ev.extend(e['value'])); k.on('Tracing.tracingComplete', lambda e: over.append(1)); k.send('Tracing.start', {'transferMode': 'ReportEvents', 'traceConfig': {'includedCategories': ['devtools.timeline']}})
    p.evaluate("async () => { const ol = document.querySelector('.msg.assistant .msg-body > ol:last-child'); for (let i = 0; i < 12; i++) { const li = document.createElement('li'); li.textContent = 'new'; ol.append(li); document.querySelector('#thread').scrollTop = 1e9; await new Promise((r) => setTimeout(r, 20)); } }"); k.send('Tracing.end')
    while not over: settle(p, 50)
    seen = sorted(e['args'].get('elementCount', 0) for e in ev if e['name'] in ('UpdateLayoutTree', 'RecalculateStyles')); assert len(seen) >= 12, seen; tell('a new line in a long answer: elements that are styled again', seen[len(seen) // 2], 200, 'elements')
def t_grow(p): # a text drawn piece by piece is the same as one drawn at once, at every length
    start(p); odd = '# A\n\ntext | more\n\n1. one\n\n   in it\n\n2. two\n\nend *of\n\nit*\n\n$$\nx = 1\n\ny = 2\n$$\n\nabc\n\n\\[ a\n\nb \\]\n\n> quote\n\nnext\n\n```js\na\n\nb\n~~~\n\n``\n```\n\n~~~~\n\nx\n```\n\ny\n~~~~\nlast | row\n|---|---|\n| 1 | 2 |\n\n- a\n\n  ```\n  in\n\nout\n  ```\n\nz\r\n\r\nw\n\n$$\nnever closed\n\nmore\n\n'
    # Lines that look like the end of a formula and are not: a code block that begins there, and a formula that begins there.
    formulas = '$$\n```$$ sh\n\nnpm test\n```\n\nafter\n\n\\[\n```\\] js\n\nlet a\n```\n\n$$\n$$ is it\n\n`$$\n\nend\n\n'
    bad = p.evaluate("""async (texts) => { const m = await import('/app/js/markdown.js'), o = { copyLabel: 'x', copiedLabel: 'x', tableLabel: 'x' }, bad = [];
      for (const [t, step] of texts) { const a = document.createElement('div'); for (let i = 0; i <= t.length + step; i += step) { m.write(a, t.slice(0, i), o); const b = document.createElement('div'); b.append(m.render(t.slice(0, i), o)); if (a.innerHTML !== b.innerHTML) { const x = a.innerHTML, y = b.innerHTML; let d = 0; while (x[d] === y[d]) d++; bad.push([i, x.slice(d - 60, d + 120), y.slice(d - 60, d + 120), t.slice(Math.max(0, i - 60), i)]); break; } } m.write(a, 'other', o); if (a.innerHTML !== '<p>other</p>') bad.push(a.innerHTML); } return bad; }""", [[odd, 1], [odd * 3, 7], [long_answer(20_000), 97], [formulas, 1], *[[t, n] for t in GROWS for n in (1, 13)]]); assert not bad, bad
    # The start of a long block stays the same node while its end grows: it is not drawn again and again.
    for name, text, first in (('code', '```js\n' + 'let a = 1;\n' * 300, 'code'), ('list', 'Steps:\n1. one\n' + ''.join(f'{i}. step {i}\n' for i in range(2, 300)), 'li'), ('table', '| a | b |\n|---|---|\n' + ''.join(f'| {i} | x |\n' for i in range(300)), 'tbody tr')):
        kept = p.evaluate("async ([t, first]) => { const m = await import('/app/js/markdown.js'), a = document.createElement('div'), o = {}; m.write(a, t.slice(0, 200), o); const n = a.querySelector(first), x = n.firstChild; m.write(a, t.slice(0, 900), o); m.write(a, t, o); return a.querySelector(first) === n && n.firstChild === x; }", [text, first]); assert kept, f'{name}: drawn again as a whole'
def t_pictures(p):
    begin(p); url = p.evaluate("() => { const c = document.createElement('canvas'); c.width = 1200; c.height = 900; const x = c.getContext('2d'), d = x.createImageData(1200, 900); for (let i = 0; i < d.data.length; i++) d.data[i] = i % 4 === 3 ? 255 : (i * 7919) % 251 * Math.random(); x.putImageData(d, 0, 0); return c.toDataURL('image/jpeg', .8); }")
    c = chat(1, 20)
    for m in c['messages'][::2]: m['images'] = [{'name': f'p{k}.jpg', 'url': url, 'w': 1200, 'h': 900} for k in range(4)]
    give(p, [c, chat(2)]); p.reload(); print(f'        40 pictures of {len(url) // 1000} KB'); slow(p)
    tell('40 pictures: longest pause when opened', pauses(p, lambda: (p.locator('.chat-open').nth(0).click(), expect(p.locator('.msg img').last).to_be_visible()))[0], 2000)
    tell('40 pictures: longest pause of a question', pauses(p, lambda: (ask(p, 'And?'), expect(answer(p)).to_contain_text('Fine, done'), idle(p)))[0], 2500); assert len(stored(p, 'chat-1')['messages']) == 22
def t_memory(p):
    begin(p); give(p, [chat(i, 60) for i in range(4)]); p.reload(); rows = p.locator('.chat-open'); expect(rows).to_have_count(4)
    def round_(n):
        for i in range(n): p.evaluate("(i) => document.querySelectorAll('.chat-open')[i].click()", i % 4); until(p, "(i) => !!document.querySelectorAll('.chat-open')[i]?.getAttribute('aria-current')", i % 4)
    round_(8); a = heap(p); round_(50); b = heap(p); print('        before', a, 'after', b, '(MB, nodes, listeners)'); tell('50 chats opened and left: memory grew by', round(b[0] - a[0], 1), 6, 'MB'); tell('50 chats opened and left: more nodes', b[1] - a[1], 3000, 'nodes')
def t_parts_first(p): # the box and the ideas are on the screen before the graphics card starts, and what is asked meanwhile is made
    p.context.add_init_script("""(() => { const get = HTMLCanvasElement.prototype.getContext; let drawnAt = {}; window.__then = {};
      new MutationObserver(() => { for (const v of ['scene', 'game']) if (!drawnAt[v] && document.querySelector(`#view-${v} .scene-ideas button`) && document.querySelector(`#${v}-input`)) { drawnAt[v] = 1; requestAnimationFrame(() => setTimeout(() => { drawnAt[v] = 2; })); } }).observe(document, { childList: true, subtree: true });
      HTMLCanvasElement.prototype.getContext = function (k, ...a) { const v = document.body.dataset.view; if (/webgl/.test(k)) { window.__then[v] ??= drawnAt[v] ?? 0; const end = performance.now() + 1500; while (performance.now() < end); } return get.call(this, k, ...a); }; })()""")
    begin(p)
    for v, words in (('scene', 'a red cube'), ('game', 'a fox collects gems in the snow')):
        p.click(f'[data-go={v}]'); p.locator(f'#{v}-input').fill(words); p.keyboard.press('Enter'); expect(p.locator(f'#view-{v} .scene-said')).to_have_text(re.compile('red cube|Fox'), timeout=90000)
        p.screenshot(path=str(ROOT / f'tests/shots/speed_{v}.png')); assert v != 'game' or p.locator('.play-canvas').first.evaluate("(n) => getComputedStyle(n).position") == 'absolute', 'a game without its style'; assert p.evaluate('window.__then')[v] >= 1, p.evaluate('window.__then')
def t_parts(p):
    begin(p); go = lambda to: p.click(f'[data-go={to}]'); marks = []
    for n in range(6):
        go('scene'); expect(p.locator('#view-scene .scene-ideas button').first).to_be_visible(timeout=60000); go('game'); expect(p.locator('.play-go')).to_be_visible(timeout=60000); p.click('.play-go'); settle(p, 400); go('teach'); expect(p.locator('#teach-text')).to_be_visible(); go('chat'); settle(p, 1200)
        if n == 1: marks.append(heap(p))
    marks.append(heap(p)); w = p.evaluate('({ contexts: window.__w.contexts, workers: window.__w.workers, urls: window.__w.urls, sound: window.__w.audio.map((a) => a.state) })'); print('       ', marks, w)
    f = p.evaluate('window.__w.frames'); settle(p, 1000); tell('frames asked for in a second, in a chat', p.evaluate('window.__w.frames') - f, 5, 'frames')
    tell('3D, games and Teach opened 4 times more: memory grew by', round(marks[1][0] - marks[0][0], 1), 12, 'MB'); tell('WebGL contexts', w['contexts'], 3, ''); tell('workers left', w['workers'], 2, ''); tell('object URLs left', w['urls'], 0, ''); assert 'running' not in w['sound'], w

# ---------- 3. two tabs ----------
def both(p, id='chat-1'): # the same chat, open in two tabs
    begin(p); give(p, [chat(1), chat(2)]); q = p.context.new_page(); q.set_default_timeout(15000); q.errs = []; q.on('pageerror', lambda e: q.errs.append(str(e)))
    for t in (p, q): t.goto(URL + '#c=' + id); t.reload(); expect(t.locator('.msg').last).to_contain_text('Text 1')
    return q
texts = lambda c: [m['content'][:12] for m in c['messages']]
def t_tabs_write(p): # one after the other, then both at once
    q = both(p); ask(p, 'From tab A'); idle(p); expect(answer(p)).to_contain_text('Fine, done'); settle(p, 800); ask(q, 'From tab B'); idle(q); settle(q, 500)
    got = [m['content'] for m in stored(p, 'chat-1')['messages'] if m['role'] == 'user']; assert 'From tab A' in got and 'From tab B' in got, got
    expect(q.locator('.msg.user')).to_have_count(3); expect(p.locator('.msg.user').last).to_contain_text('From tab B')
    say['mode'] = 'slow'; ask(p, 'Both, A'); ask(q, 'Both, B'); settle(p, 1000); p.click('#stop'); idle(p); settle(q, 500); q.click('#stop'); idle(q); settle(q, 800); c = stored(p, 'chat-1')['messages']; said = [m['content'] for m in c if m['role'] == 'user']
    assert said[-2:] in (['Both, A', 'Both, B'], ['Both, B', 'Both, A']) and len(said) == 5, said; assert [m['role'] for m in c] == ['user', 'assistant'] * 5, c; assert all(len(m['content']) > 5 for m in c), texts(stored(p, 'chat-1'))
    for t in (p, q): expect(t.locator('.msg')).to_have_count(10)
    assert not q.errs, q.errs
def t_tabs_retry(p): # a new answer in one tab must not bring back or lose the old one in the other
    q = both(p); p.locator('.msg').last.get_by_role('button', name=re.compile('another|again', re.I)).first.click(); idle(p); expect(answer(p)).to_contain_text('Fine, done'); expect(answer(q)).to_contain_text('Fine, done'); ask(q, 'Next'); idle(q); settle(q, 500)
    c = stored(p, 'chat-1')['messages']; assert [m['role'] for m in c] == ['user', 'assistant', 'user', 'assistant'], texts({'messages': c}); assert len(c[1]['alts']['all']) == 2, c[1]
def t_import_old(p): # a backup that is older than the open chat changes nothing in it
    begin(p); give(p, [chat(1)]); p.goto(URL + '#c=chat-1'); p.reload(); expect(p.locator('.msg')).to_have_count(2); ask(p, 'Newer'); idle(p); holds(p, 'chat-1', 4); give(p, [chat(1)]); assert len(stored(p, 'chat-1')['messages']) == 4; ask(p, 'More'); idle(p); holds(p, 'chat-1', 6)
def t_tabs_delete(p):
    q = both(p); q.fill('#input', 'half a sentence'); p.locator('.chat-item[data-id=chat-1]').hover(); p.locator('.chat-item[data-id=chat-1] .chat-more').click(); p.get_by_role('button', name='Delete chat').click(); p.locator('dialog[open] button').last.click(); expect(p.locator('.chat-item')).to_have_count(1)
    expect(q.locator('.chat-item')).to_have_count(1); expect(q.locator('#toast')).to_contain_text('another tab'); expect(q.locator('#input')).to_have_value('half a sentence'); assert q.locator('.msg').count() == 0; ask(q, 'A new one'); idle(q); settle(q, 500)
    assert sorted(c['title'] for c in chats(p)) == ['A new one', 'Chat number 2'], chats(p)
def t_tabs_delete_running(p):
    q = both(p); say['mode'] = 'slow'; ask(q, 'Long one'); expect(answer(q)).to_contain_text('w3'); p.evaluate("async () => (await import('/app/js/store.js')).deleteChat('chat-1')"); expect(q.locator('body[data-busy]')).to_have_count(0); settle(q, 800); assert [c['id'] for c in chats(p)] == ['chat-2'], chats(p)
def t_tabs_settings(p): # the second tab must not go on saying the old model
    q = both(p); p.evaluate("async (u) => (await import('/app/js/store.js')).saveSettings({ provider: 'custom', baseUrl: u, model: 'other-model' })", f'http://localhost:{MODEL}/v1'); expect(q.locator('#connection')).to_contain_text('other-model'); ask(q, 'Hi'); idle(q); assert asked[-1]['model'] == 'other-model'

# ---------- 4. trouble ----------
def full(p, on): p.evaluate("(on) => { if (window.__full === undefined) { const put = IDBObjectStore.prototype.put, set = Storage.prototype.setItem; IDBObjectStore.prototype.put = function (...a) { const r = put.apply(this, a); if (window.__full) queueMicrotask(() => { try { this.transaction.abort(); } catch {} }); return r; }; Storage.prototype.setItem = function (...a) { if (window.__full) throw new DOMException('full', 'QuotaExceededError'); return set.apply(this, a); }; } window.__full = on; }", on) # as when the disk is full: the write is taken, then undone
def t_storage_full(p):
    begin(p); ask(p, 'First'); idle(p); settle(p); full(p, True)
    big = 'word ' * 60000; ask(p, 'Second ' + big); expect(p.locator('#toast')).to_contain_text('not saving', timeout=10000); idle(p); expect(answer(p)).to_contain_text('Fine, done'); print('        said:', p.locator('#toast').text_content())
    id = chats(p)[0]['id']; assert len(stored(p, id)['messages']) == 4, 'the tab lost it'; full(p, False); ask(p, 'Third'); idle(p); settle(p, 500); p.reload(); expect(p.locator('.msg')).to_have_count(6)
def t_storage_refused(p): # cookies blocked: every kind of storage throws
    p.context.add_init_script("for (const k of ['localStorage', 'sessionStorage', 'indexedDB', 'caches']) Object.defineProperty(window, k, { get() { throw new DOMException('denied', 'SecurityError'); } }); navigator.storage.getDirectory = () => Promise.reject(new DOMException('denied', 'SecurityError'));")
    p.goto(URL); until(p, 'window.__w?.focus > 0'); p.evaluate("async (u) => (await import('/app/js/store.js')).saveSettings({ provider: 'custom', baseUrl: u, model: 'test-model-70b' })", f'http://localhost:{MODEL}/v1')
    ask(p, 'Hi'); expect(answer(p)).to_contain_text('Fine, done'); idle(p); expect(p.locator('#toast')).to_contain_text('not saving'); expect(p.locator('.chat-item')).to_have_count(1)
    p.click('#more') if p.locator('[data-go=models]').is_hidden() else None
    for v in ('models', 'skills', 'library', 'extensions', 'settings', 'teach', 'game', 'scene'): p.click(f'[data-go={v}]'); expect(p.locator(f'#view-{v} h1')).to_have_count(1, timeout=30000)
    p.click('[data-go=chat]'); expect(p.locator('.msg')).to_have_count(2)
def t_clock(p): # set back by three days, with a chat open and storage that failed a moment ago
    begin(p); ask(p, 'Before'); idle(p); settle(p); p.evaluate('() => { const n = Date.now.bind(Date), D = Date; Date.now = () => n() - 3 * 86400e3; }'); ask(p, 'After'); idle(p); settle(p, 500); p.reload(); expect(p.locator('.msg')).to_have_count(4); assert len(chats(p)) == 1
def t_clock_storage(p):
    begin(p); p.evaluate("() => { const o = IDBFactory.prototype.open; IDBFactory.prototype.open = function (...a) { if (window.__no) throw new DOMException('no', 'UnknownError'); return o.apply(this, a); }; window.__no = true; const t = IDBDatabase.prototype.transaction; IDBDatabase.prototype.transaction = function (...a) { if (window.__no) throw new DOMException('no', 'InvalidStateError'); return t.apply(this, a); }; }")
    ask(p, 'One'); idle(p); p.evaluate('() => { window.__no = false; const n = Date.now.bind(Date); Date.now = () => n() - 3 * 86400e3; }'); settle(p, 10500); ask(p, 'Two'); idle(p); settle(p, 500); p.reload(); expect(p.locator('.chat-item')).to_have_count(1); expect(p.locator('.msg')).to_have_count(4)
def t_update(p): # a new version arrives while the tab is open: its files do not fit the ones already here
    begin(p); ask(p, 'Hi'); idle(p); tmp = Path(tempfile.mkdtemp()); shutil.copytree(DIST / 'app', tmp / 'app'); (tmp / 'app/build.json').write_text('{"id":"newer"}'); w = tmp / 'app/js/words.js'; w.write_text(w.read_text() + '\nexport const NEWER = 1;\n')
    for f in ('teach-view.js', 'skills-view.js'): v = tmp / 'app/js' / f; v.write_text(v.read_text().replace("import { W } from './words.js';", "import { W, NEWER } from './words.js';"))
    Net.dist = tmp; p.fill('#input', 'not sent yet'); p.click('[data-go=teach]'); expect(p.locator('#update')).to_contain_text('new version'); p.screenshot(path=str(ROOT / 'tests/shots/speed_update.png')); p.locator('#update').get_by_role('button', name='Reload').click(); expect(p.locator('#teach-text')).to_be_visible(); p.click('[data-go=chat]'); expect(p.locator('#input')).to_have_value('not sent yet'); shutil.rmtree(tmp)
def t_worker(p): # the service worker does not come, or one of its files does not
    Net.bad = {'sw.js'}; begin(p); ask(p, 'Hi'); idle(p); expect(answer(p)).to_contain_text('Fine, done'); Net.bad = {'xlayer.html'}; p.reload(); settle(p, 3000); assert not p.evaluate('!!navigator.serviceWorker.controller'); ask(p, 'Hi'); idle(p)
    Net.bad = set(); p.reload(); until(p, '!!navigator.serviceWorker.controller', ms=60000); settle(p, 800); Net.bad = {'main.js', 'build.json'}; p.reload(); settle(p, 1500); Net.bad = set(); expect(p.locator('#broken')).to_contain_text('did not load'); p.locator('#broken button').click(); expect(p.locator('.msg').first).to_be_visible()
    Net.off = True; p.reload(); expect(p.locator('.msg').first).to_be_visible(); p.click('[data-go=scene]'); expect(p.locator('#scene-input')).to_be_visible(); Net.off = False
t_worker.worker = True
def t_same_build(p): # nothing new on the site: the copy opens, with one question to the site. Something new: it is never hidden
    start(p); until(p, '!!navigator.serviceWorker.controller', ms=60000); settle(p, 800); Net.hits = []; p.reload(); until(p, 'window.__w?.focus > 0'); asked_ = [h[0].split('/app/')[-1] for h in Net.hits if '/app/' in h[0]]; print('        asked for:', sorted(set(asked_)))
    assert not [f for f in asked_ if f.endswith(('.css', 'main.js', 'store.js', 'index.html'))], asked_
    tmp = Path(tempfile.mkdtemp()); shutil.copytree(DIST / 'app', tmp / 'app'); (tmp / 'app/build.json').write_text('{"id":"newer"}'); m = tmp / 'app/js/main.js'; m.write_text(m.read_text() + '\nwindow.__newer = 1;\n'); (tmp / 'app/index.html').write_text((tmp / 'app/index.html').read_text().replace('<title>', '<title data-newer="1">'))
    Net.dist = tmp; p.reload(); until(p, 'window.__newer === 1'); assert p.locator('title[data-newer]').count() == 1; settle(p, 500)
    Net.dist = DIST; p.reload(); until(p, 'window.__w?.focus > 0'); assert not p.evaluate('window.__newer'), 'back to the old build, and files of the newer one are used'; assert p.locator('title[data-newer]').count() == 0
    Net.off = True; p.reload(); until(p, 'window.__w?.focus > 0'); Net.off = False; shutil.rmtree(tmp)
t_same_build.worker = True
def t_part_offline(p): # a part that was never loaded, without a network, then with one: no reload needed
    begin(p); Net.slow = True; p.click('[data-go=teach]'); expect(p.locator('#view-teach')).to_contain_text('Loading'); p.screenshot(path=str(ROOT / 'tests/shots/speed_loading.png')); expect(p.locator('#teach-text')).to_be_visible(); Net.slow = False; p.click('[data-go=chat]'); p.reload(); expect(p.locator('#connection')).to_contain_text('test-model-70b') # the app itself is there before the network goes
    Net.off = True; p.click('[data-go=teach]'); expect(p.locator('#toast')).to_contain_text('did not load'); p.click('[data-go=chat]'); Net.off = False; p.click('[data-go=teach]'); expect(p.locator('#teach-text')).to_be_visible()
def t_stream(p): # what a server can do wrong
    begin(p)
    for mode, keeps, said in (('cut', 'The first half', 'cut off'), ('broken', 'The first half', 'incomplete|unreadable|cut off'), ('html', '', 'unreadable|address'), ('noise', '', 'unreadable|address')):
        say['mode'] = mode; ask(p, mode); idle(p); m = answer(p); expect(m).to_contain_text(re.compile(said)); expect(m).to_contain_text(keeps); print(f'        {mode}:', m.locator('.msg-note').last.text_content()); expect(m.get_by_role('button', name=re.compile('Retry'))).to_be_visible()
    say['mode'] = 'text'; answer(p).get_by_role('button', name='Retry').click(); idle(p); expect(answer(p)).to_contain_text('Fine, done'); n = p.locator('.msg').count(); settle(p, 500); p.reload(); expect(p.locator('.msg')).to_have_count(n)
def t_stream_endless(p): # a server that never ends: the page stays usable and the chat is saved
    begin(p)
    for mode in ('flood', 'oneline'):
        say['mode'] = mode; t = time.time(); ask(p, mode); idle(p, 90000); tell(f'{mode}: Kabto ended it after', round((time.time() - t) * 1000), 60000); print('        said:', answer(p).locator('.msg-note').last.text_content()); settle(p, 1500); assert say['gone'], 'the connection is still open'; say['gone'] = 0
        got = [m for c in chats(p) for m in stored(p, c['id'])['messages'] if m['role'] == 'user']; assert got[-1]['content'] == mode, got
    n = p.locator('.msg').count(); p.reload(); expect(p.locator('.msg')).to_have_count(n)
def t_stream_silent(p): # the laptop slept, or the server hangs: 95 seconds pass at once
    p.clock.install(); begin(p); say['mode'] = 'silent'; ask(p, 'Hi'); expect(answer(p)).to_contain_text('The first half'); p.clock.fast_forward(95_000); idle(p); m = answer(p); expect(m).to_contain_text('The first half'); print('        said:', m.locator('.msg-note').last.text_content()); expect(m.get_by_role('button', name='Retry')).to_be_visible()
def t_reload(p): # the tab is closed in the middle of an answer
    begin(p); say['mode'] = 'slow'; ask(p, 'A question'); expect(answer(p)).to_contain_text('w70'); p.reload(); expect(p.locator('.msg.user')).to_contain_text('A question'); print('        kept of the answer:', (answer(p).locator('.msg-body').text_content(timeout=3000) if answer(p).locator('.msg-body').count() else 'nothing')[:60]); expect(answer(p)).to_contain_text('w10')
def t_crash(p): # what is on disk while the answer is written: that is what stays when the page dies with no warning
    begin(p); say['mode'] = 'slow'; ask(p, 'A question'); expect(answer(p)).to_contain_text('w150', timeout=30000); q = p.context.new_page(); q.goto(URL); expect(q.locator('.chat-item')).to_have_count(1)
    q.locator('.chat-open').click(); expect(q.locator('.msg.user')).to_contain_text('A question'); expect(answer(q)).to_contain_text('w20'); expect(answer(q)).to_contain_text(re.compile('w20.*Stopped')); p.click('#stop'); idle(p); settle(p, 500); expect(answer(q)).to_contain_text('w150')

only = [a for a in sys.argv[1:] if not a.startswith('-')]
def main():
    bad = 0
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        for name, fn in [(k[2:], v) for k, v in list(globals().items()) if k.startswith('t_')]:
            if only and not any(o in name for o in only): continue
            Net.reset(); say.clear(); say.update(mode='text', gone=0); asked.clear()
            c = b.new_context(viewport={'width': 1280, 'height': 800}, service_workers='allow' if getattr(fn, 'worker', name.startswith('open')) else 'block'); c.add_init_script(WATCH); p = c.new_page(); p.set_default_timeout(15000); errs, said_ = [], []; p.on('pageerror', lambda e: errs.append(str(e))); p.on('console', lambda m: said_.append(m.text[:200]) if m.type in ('error', 'warning') else None)
            print('     ', name)
            try: fn(p); assert not errs, errs; print('ok   ', name)
            except Exception as e:
                bad += 1; print('FAIL ', name, '\n      ', str(e)[:700].replace('\n', '\n       '), '\n       console:', said_[-6:], '\n       network:', Net.hits[-8:], 'off' if Net.off else '')
                try: Net.off = False; p.screenshot(path=str(ROOT / f'tests/shots/fail_speed_{name}.png'))
                except Exception: pass
            sys.stdout.flush(); c.close()
        b.close()
    print('FAILED' if bad else 'all passed', bad or ''); return bool(bad)
if __name__ == '__main__': os.makedirs(ROOT / 'tests/shots', exist_ok=True); sys.exit(main())
