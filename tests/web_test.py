"""kabto web: the program that reads pages for the app, called the way the app does it, and once from the app itself.
python3 tests/web_test.py [path of kabto]      build first: cargo build --release, sh build.sh; the last part needs Playwright
How it reads pages, good and hostile, is in crates/cli/src/web.rs: that needs a server on this computer, which the program refuses.
A build without --release can be told to allow one (KABTO_TEST_LOCAL=1): then this file reads such a page too. No site is contacted."""
import functools, http.server, json, os, pathlib, re, ssl, subprocess, sys, tempfile, threading, time, urllib.error, urllib.request
ROOT = pathlib.Path(__file__).resolve().parent.parent
KABTO = sys.argv[1] if len(sys.argv) > 1 else str(ROOT / 'target/release' / ('kabto.exe' if sys.platform == 'win32' else 'kabto'))
PAGE = 'https://www.kabto.cloud'; bad = 0
def check(ok, what): global bad; bad += not ok; print('ok   ' if ok else 'FAIL ', what)
def start(**env):
    p = subprocess.Popen([KABTO, 'web', '--port', '0'], stdout=subprocess.PIPE, text=True, encoding='utf-8', env={**os.environ, **env}); said = ''
    while 'Stop with' not in said: said += p.stdout.readline() or sys.exit('it did not start')
    return p, int(re.search(r'http://localhost:(\d+)/mcp', said)[1]), re.search(r'Token\s+([0-9a-f]{64})\b', said)[1]
def ask(body, port, key, origin=PAGE, host=None, method='POST'):
    h = {'Content-Type': 'application/json', 'Host': host or f'localhost:{port}', 'Origin': origin, 'Authorization': f'Bearer {key}'}
    try: r = urllib.request.urlopen(urllib.request.Request(f'http://127.0.0.1:{port}/mcp', data=json.dumps(body).encode(), headers=h, method=method), timeout=40)
    except urllib.error.HTTPError as e: r = e
    text = r.read().decode(); return r.status, r.headers, json.loads(text) if text else None
rpc = lambda m, i=1, **k: {'jsonrpc': '2.0', 'id': i, 'method': m, 'params': k}
opens = lambda url, port, key, **k: ask(rpc('tools/call', name='open_page', arguments={'url': url, **k}), port, key)[2]['result']
class H(http.server.BaseHTTPRequestHandler):
    asked = []
    def log_message(s, *a): pass
    def do_GET(s): H.asked.append((s.path, dict(s.headers))); s.send_response(200); s.send_header('Content-Type', 'text/html; charset=utf-8'); s.end_headers(); s.wfile.write('<title>Tea</title><h1>Tea</h1><p>Tea is a “drink”, 5 €. <a href="/more">More</a>'.encode())
site = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=site.serve_forever, daemon=True).start()

p, port, key = start(KABTO_TEST_LOCAL='')
try:
    check(ask(rpc('initialize', protocolVersion='2025-06-18'), port, key)[2]['result']['protocolVersion'] == '2025-06-18' and [t['name'] for t in ask(rpc('tools/list'), port, key)[2]['result']['tools']] == ['open_page', 'find_in_page'], 'it speaks MCP and has two tools')
    check(ask(rpc('tools/list'), port, 'f' * 64)[0] == 401 and ask(rpc('tools/list'), port, key, origin='https://evil.example')[0] == 403 and ask(rpc('tools/list'), port, key, host='evil.example')[0] == 403 and ask(rpc('tools/list'), port, key, method='PUT')[0] == 405, 'another token, page or name: refused')
    if 'debug' not in KABTO:
        os.environ['KABTO_TEST_LOCAL'] = '1'; q = start(); check(opens(f'http://127.0.0.1:{site.server_port}/', *q[1:])['isError'], 'the switch of the tests does nothing in this program'); q[0].terminate()
        no = [f'http://127.0.0.1:{site.server_port}/', f'http://localhost:{site.server_port}/', f'http://[::1]:{site.server_port}/', f'http://[::ffff:7f00:1]:{site.server_port}/', f'http://2130706433:{site.server_port}/', 'http://169.254.169.254/latest/', 'http://192.168.1.1/', 'file:///etc/passwd', '']
        got = [opens(u, port, key) for u in no]; check(all(g['isError'] and 'structuredContent' not in g for g in got) and not H.asked, 'this computer and private networks: refused, and nobody was asked')
    try:
        from playwright.sync_api import sync_playwright
        class App(http.server.SimpleHTTPRequestHandler):
            def log_message(s, *a): pass
        a = http.server.ThreadingHTTPServer(('localhost', 0), functools.partial(App, directory=str(ROOT / 'dist'))); threading.Thread(target=a.serve_forever, daemon=True).start()
        with sync_playwright() as w:
            b = w.chromium.launch(); g = b.new_page(); g.goto(f'http://localhost:{a.server_port}/app/')
            r = g.evaluate("""async ([url, token]) => { const R = await import('/app/js/web-read.js'), T = await import('/app/js/web-tools.js'), at = { url, token }, tools = (await R.askReader('', {}, undefined, at)).tools.length; T.setReader(url, token);
              const said = await R.askReader('open_page', { url: 'http://192.168.0.1/' }); T.setReader(url, 'f'.repeat(64)); let kind = ''; try { await R.askReader('open_page', {}); } catch (e) { kind = e.kind; } return [tools, said.isError, kind, T.reader()]; }""", [f'http://localhost:{port}/mcp', key])
            check(r == [2, True, 'token', None], f'the app reaches it, and forgets a token that is over: {r}'); b.close()
    except ImportError: print('left out: Playwright is missing')
finally: p.terminate()

if 'debug' in KABTO:
    p, port, key = start(KABTO_TEST_LOCAL='1')
    try:
        r = opens(f'http://127.0.0.1:{site.server_port}/a?b=1', port, key)['structuredContent']; path, heads = H.asked[-1]; heads = {k.lower(): v for k, v in heads.items()}
        check(r == {'url': f'http://127.0.0.1:{site.server_port}/a?b=1', 'title': 'Tea', 'text': '# Tea\n\nTea is a “drink”, 5 €. More', 'links': [{'text': 'More', 'url': f'http://127.0.0.1:{site.server_port}/more'}], 'cut': False}, 'a page: title, text and links')
        check(path == '/a?b=1' and heads['user-agent'].startswith('Kabto/') and not {'cookie', 'referer', 'origin', 'authorization'} & set(heads), 'the site learns the address and who asks, nothing else')
        d = tempfile.mkdtemp(); subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', f'{d}/k', '-out', f'{d}/c', '-days', '1', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost'], check=True, capture_output=True)
        t = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); c = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); c.load_cert_chain(f'{d}/c', f'{d}/k'); t.socket = c.wrap_socket(t.socket, server_side=True); threading.Thread(target=t.serve_forever, daemon=True).start(); n = len(H.asked)
        r = opens(f'https://localhost:{t.server_port}/', port, key); check(r['isError'] and 'secure connection' in r['content'][0]['text'] and len(H.asked) == n, f"a certificate nobody vouches for: {r['content'][0]['text']}")
        p.terminate(); p, port, key = start(KABTO_TEST_LOCAL='1', SSL_CERT_FILE=f'{d}/c', CURL_CA_BUNDLE=f'{d}/c'); r = opens(f'https://localhost:{t.server_port}/', port, key); check(not r['isError'] and r['structuredContent']['title'] == 'Tea', 'https with a good certificate')
    finally: p.terminate()
print('FAILED' if bad else 'all passed'); sys.exit(bool(bad))
