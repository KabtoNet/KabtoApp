"""kabto bridge: a program that speaks MCP on its input and output, called over http the way the app does it.
python3 tests/bridge_test.py [path of kabto]      needs only Python; build first: cargo build --release"""
import json, os, pathlib, re, subprocess, sys, threading, time, urllib.error, urllib.request
HERE = pathlib.Path(__file__).resolve().parent
KABTO = sys.argv[1] if len(sys.argv) > 1 else str(HERE.parent / 'target/release' / ('kabto.exe' if sys.platform == 'win32' else 'kabto'))
PAGE = 'https://www.kabto.cloud'
# The program: says hello, has one tool, sends news before a slow answer, asks us something, and can die.
PROGRAM = r'''
import json, sys, time
def out(o): print(json.dumps(o), flush=True)
print("this line is not JSON", flush=True)
n = 0
for line in sys.stdin:
    m = json.loads(line); i = m.get("id"); w = m.get("method")
    if w == "initialize": out({"jsonrpc":"2.0","id":i,"result":{"protocolVersion":"2025-06-18","capabilities":{"tools":{}},"serverInfo":{"name":"t","version":"1"}}})
    elif w == "tools/list": out({"jsonrpc":"2.0","id":i,"result":{"tools":[{"name":"count","inputSchema":{"type":"object"}}]}})
    elif w == "tools/call":
        what = m["params"]["arguments"].get("what")
        if what == "die": sys.exit(3)
        n += 1
        out({"jsonrpc":"2.0","method":"notifications/progress","params":{"progress":1}}); out({"jsonrpc":"2.0","id":"mine","method":"roots/list"}); reply = json.loads(sys.stdin.readline())
        out({"jsonrpc":"2.0","id":i,"result":{"content":[{"type":"text","text":f"{what} {n} {reply['error']['code']}"}]}})
'''
p = subprocess.Popen([KABTO, 'bridge', '--port', '0', '--page', 'https://my.site/', sys.executable, '-c', PROGRAM], stdout=subprocess.PIPE, text=True, encoding='utf-8')
said = ''
while 'Stop with' not in said: said += p.stdout.readline() or sys.exit('it did not start')
url, token = re.search(r'(http://localhost:\d+/mcp)', said)[1], re.search(r'Token\s+(\w+)', said)[1]
port = int(re.search(r':(\d+)/', url)[1]); url = url.replace('localhost', '127.0.0.1')

def ask(body=None, session='', key=token, origin=PAGE, method='POST', host=None, path=''):
    h = {'Content-Type': 'application/json', 'Host': host or f'localhost:{port}'}
    if key: h['Authorization'] = f'Bearer {key}'
    if origin: h['Origin'] = origin
    if session: h['Mcp-Session-Id'] = session
    data = body.encode() if isinstance(body, str) else json.dumps(body).encode() if body is not None else None
    try: r = urllib.request.urlopen(urllib.request.Request(url + path, data=data, headers=h, method=method), timeout=30)
    except urllib.error.HTTPError as e: r = e
    text = r.read().decode(); return r.status, r.headers, [json.loads(x[6:]) for x in text.split('\n') if x.startswith('data: ')] or (json.loads(text) if text else None)
rpc = lambda i, m, **k: {'jsonrpc': '2.0', 'id': i, 'method': m, 'params': k}
bad = 0
def check(ok, what):
    global bad; bad += not ok; print('ok   ' if ok else 'FAIL ', what)
def hello(): s, h, r = ask(rpc(1, 'initialize', protocolVersion='2025-06-18', capabilities={}, clientInfo={'name': 'x', 'version': '1'})); return h.get('Mcp-Session-Id'), h, r
try:
    check(ask(rpc(1, 'initialize'), key='')[0] == 401 and ask(rpc(1, 'initialize'), key='x' * 64)[0] == 401, 'no token, or a wrong one: refused')
    check(all(ask(rpc(1, 'initialize'), origin=o)[0] == 403 for o in ('https://evil.example', 'null', PAGE + '.evil.example')), 'another page: refused, even with the token')
    check(ask(rpc(1, 'initialize'), host='evil.example')[0] == 403, 'another name for this computer: refused')
    s, h, _ = ask(method='OPTIONS', key=''); check(s == 204 and h['Access-Control-Allow-Origin'] == PAGE and 'Mcp-Session-Id' in h['Access-Control-Allow-Headers'], 'the browser may ask first')
    check(ask(rpc(1, 'server/discover'))[2]['error']['code'] == -32601, 'the newer way of connecting is refused in a way the app understands')
    sid, h, r = hello(); check(bool(sid) and r[0]['result']['serverInfo']['name'] == 't' and h['Access-Control-Expose-Headers'] == 'Mcp-Session-Id', 'a session starts')
    check(ask({'jsonrpc': '2.0', 'method': 'notifications/initialized'}, sid)[0] == 202, 'news from the page')
    check(ask(rpc(2, 'tools/list'), sid)[2][0]['result']['tools'][0]['name'] == 'count', 'the tools')
    r = ask(rpc('a"b', 'tools/call', name='count', arguments={'what': 'é\n1'}), sid)[2]; check(r[0]['method'] == 'notifications/progress' and r[-1]['id'] == 'a"b' and r[-1]['result']['content'][0]['text'] == 'é\n1 1 -32601', f'a call, with news before the answer {r[-1:]}')
    two, _, _ = hello(); check(two != sid and ask(rpc(3, 'tools/call', name='count', arguments={'what': 'x'}), two)[2][-1]['result']['content'][0]['text'].startswith('x 1'), 'a second session is a second program')
    check(ask(rpc(4, 'tools/list'))[0] == 400 and ask(rpc(4, 'tools/list'), 'f' * 64)[0] == 404, 'without a session, or with an old one')
    check(all(ask(b, sid)[0] == 400 for b in ('[]', 'no', '{"id":1', '')), 'what is not one JSON object')
    check(ask(rpc(5, 'tools/call', name='count', arguments={'what': 'die'}), sid)[2][-1]['error']['code'] == -32603, 'a program that ends is reported')
    check(ask(None, two, method='DELETE')[0] == 204 and ask(rpc(6, 'tools/list'), two)[0] == 404, 'a session ends')
    check(ask(rpc(1, 'initialize'), origin='https://my.site')[0] == 200 and ask(None, method='GET')[0] == 405 and ask(rpc(1, 'x'), path='/../x')[0] == 404, 'your own copy of the app; nothing else is served')
    many = [hello()[0] for _ in range(9)]; time.sleep(.3); check(ask(rpc(7, 'tools/list'), many[-1])[0] == 200 and ask(rpc(7, 'tools/list'), many[0])[0] == 404, 'old sessions make room')
finally: p.terminate()

# Several programs from the file that other apps use.
import os, tempfile
def several():
    with tempfile.TemporaryDirectory() as d:
        f = pathlib.Path(d) / 'mcp.json'; who = PROGRAM.replace('"name":"t"', '"name":__import__("os").environ.get("WHO", "nobody") + __import__("os").path.basename(__import__("os").getcwd())')
        good = lambda w: {'command': sys.executable, 'args': ['-c', who], 'env': {'WHO': w}, 'cwd': d}
        f.write_text(json.dumps({'mcpServers': {'One': good('first'), 'Two of them': good('second'), 'gone': {'command': 'no-such-program-here'}, 'dead': {'command': sys.executable, 'args': ['-c', 'import sys; sys.exit(3)']}, 'far': {'url': 'https://a.example/mcp'}}}))
        p = subprocess.Popen([KABTO, 'bridge', '--port', '0', '--config', str(f)], stdout=subprocess.PIPE, text=True, encoding='utf-8'); said = ''
        while 'Stop with' not in said: said += p.stdout.readline() or sys.exit('it did not start')
        global token, port; token, port = re.search(r'Token\s+(\w+)', said)[1], int(re.search(r'localhost:(\d+)/', said)[1]); base = f'http://127.0.0.1:{port}'
        def at(path, body, session=''):
            h = {'Content-Type': 'application/json', 'Host': f'localhost:{port}', 'Authorization': f'Bearer {token}', 'Origin': PAGE, **({'Mcp-Session-Id': session} if session else {})}
            try: r = urllib.request.urlopen(urllib.request.Request(base + path, data=json.dumps(body).encode(), headers=h), timeout=30)
            except urllib.error.HTTPError as e: r = e
            return r.status, r.headers.get('Mcp-Session-Id'), r.read().decode()
        try:
            here = os.path.basename(d); a, b = at('/one/mcp', rpc(1, 'initialize')), at('/two-of-them/mcp', rpc(1, 'initialize'))
            check(f'"first{here}"' in a[2] and f'"second{here}"' in b[2], 'a file with several programs: each has its address, its variables and its folder')
            check(at('/one/mcp', rpc(2, 'tools/list'), a[1])[0] == 200 and at('/two-of-them/mcp', rpc(2, 'tools/list'), a[1])[0] == 404 and at('/mcp', rpc(1, 'initialize'))[0] == 404, 'a session belongs to one program')
            check(all(w in said for w in ('gone: left out, because it did not start', 'dead: left out, because it did not start', 'far: left out, because it is an address', '2 programs are ready')), 'what cannot be used is named')
        finally: p.terminate()
        r = subprocess.run([KABTO, 'bridge', '--config', str(f), '--only', 'nobody'], capture_output=True, text=True); check(r.returncode == 1 and 'One, Two of them' in r.stderr, 'a name that is not in the file')
        f.write_text('{"mcpServers": {\n"a": {"command": "C:\\Users"}}}'); r = subprocess.run([KABTO, 'bridge', '--config', str(f)], capture_output=True, text=True); check(r.returncode == 1 and 'line 2' in r.stderr and 'Windows path' in r.stderr, 'a mistake in the file: the line, and what to do')
        r = subprocess.run([KABTO, 'bridge', sys.executable, '-c', 'pass'], capture_output=True, text=True, timeout=20); check(r.returncode == 1 and 'ended at once' in r.stderr, 'a program that ends at once')
several()

# A model server that knows nothing of web pages: the bridge hands questions to it and answers back.
import http.server
class Model(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def log_message(self, *a): pass
    def do_GET(self): self.out(json.dumps({'data': [{'id': 'm', 'seen': dict(self.headers)}]}).encode())
    def out(self, d): self.send_response(200); self.send_header('Content-Type', 'application/json'); self.send_header('Set-Cookie', 'a=b'); self.send_header('Access-Control-Allow-Origin', '*'); self.send_header('Content-Length', str(len(d))); self.end_headers(); self.wfile.write(d)
    def do_POST(self):
        b = self.rfile.read(int(self.headers['Content-Length'])); self.send_response(200); self.send_header('Content-Type', 'text/event-stream'); self.send_header('Transfer-Encoding', 'chunked'); self.end_headers()
        for t in (b'data: ' + b + b'\n\n', b'data: [DONE]\n\n'): self.wfile.write(b'%x\r\n%s\r\n' % (len(t), t)); self.wfile.flush(); time.sleep(.6)
        self.wfile.write(b'0\r\n\r\n')
m = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Model); threading.Thread(target=m.serve_forever, daemon=True).start()
p = subprocess.Popen([KABTO, 'bridge', '--port', '0', f'http://localhost:{m.server_port}/v1'], stdout=subprocess.PIPE, text=True, encoding='utf-8'); said = ''
while 'Stop with' not in said: said += p.stdout.readline() or sys.exit('it did not start')
at = re.search(r'http://localhost:(\d+)/(\w{64})/v1\n', said); base = f'http://127.0.0.1:{at[1]}/{at[2]}'
def get(url, data=None, origin=PAGE, host=f'localhost:{at[1]}'):
    try: return urllib.request.urlopen(urllib.request.Request(url, data=data, headers={'Origin': origin, 'Host': host, 'Authorization': 'Bearer k', 'Cookie': 'c=1', 'Content-Type': 'application/json'}), timeout=20)
    except urllib.error.HTTPError as e: return e
try:
    r = get(base + '/v1/models'); seen = {k.lower(): v for k, v in json.loads(r.read())['data'][0]['seen'].items()}
    check(r.status == 200 and r.headers.get_all('Access-Control-Allow-Origin') == [PAGE] and 'Set-Cookie' not in r.headers, 'a model server: the list of models')
    check(seen['authorization'] == 'Bearer k' and 'origin' not in seen and 'cookie' not in seen, 'the key goes through, the rest stays')
    t = time.time(); r = get(base + '/v1/chat/completions', '{"q":"é"}'.encode()); first = r.readline(); soon = time.time() - t; rest = r.read(); check(first == 'data: {"q":"é"}\n'.encode() and b'[DONE]' in rest and soon < .5, 'an answer comes piece by piece')
    check(get(base + '/v1/models', origin='https://evil.example').status == 403 and get(base + '/v1/models', host='evil.example').status == 403, 'another page, another name: refused')
    check(get(base.replace(at[2], 'f' * 64) + '/v1/models').status == 401 and get(base + '/admin').status == 404 and get(base + '/v1/../admin').status == 404 and get(base + '/v1/%2e%2e/admin').status == 404, 'a wrong token, and what is outside the address')
    m.shutdown(); m.server_close(); check(get(base + '/v1/models').status == 502, 'a server that stopped')
finally: p.terminate()

# npx starts the real program as a child of its own. When the session ends, that one must end too.
import tempfile
gone = os.path.join(tempfile.mkdtemp(), 'gone'); child = PROGRAM + f"\nopen({gone!r}, 'w').write('x')\n"
p = subprocess.Popen([KABTO, 'bridge', '--port', '0', sys.executable, '-c', f'import subprocess, sys; subprocess.run([sys.executable, "-c", {child!r}])'], stdout=subprocess.PIPE, text=True, encoding='utf-8'); said = ''
while 'Stop with' not in said: said += p.stdout.readline() or sys.exit('it did not start')
port = int(re.search(r':(\d+)/mcp', said)[1]); url = f'http://127.0.0.1:{port}/mcp'; key = re.search(r'Token\s+(\w+)', said)[1]
try:
    time.sleep(3); os.path.exists(gone) and os.remove(gone) # the first start only tries the program
    sid = ask(rpc(1, 'initialize', protocolVersion='2025-06-18', capabilities={}, clientInfo={}), key=key)[1].get('Mcp-Session-Id'); time.sleep(.5); check(not os.path.exists(gone), 'a program behind a program runs')
    ask(None, sid, key=key, method='DELETE'); [time.sleep(.1) for _ in range(40) if not os.path.exists(gone)]; check(os.path.exists(gone), 'and ends with its session')
finally: p.terminate()

# Programs that do not want to end: a child that never looks at its input, and one that shuts its output and goes on.
if sys.platform != 'win32':
    def alive(f):
        try: pid = int(open(f).read()); os.kill(pid, 0); state = subprocess.run(['ps', '-o', 'stat=', '-p', str(pid)], capture_output=True, text=True).stdout.strip(); return bool(state) and 'Z' not in state # nothing: it went between the two questions
        except (OSError, ValueError): return False
    def wait(ok, s): end = time.time() + s; [time.sleep(.1) for _ in iter(lambda: time.time() < end and not ok(), False)]; return ok()
    who = os.path.join(tempfile.mkdtemp(), 'pid'); deaf = f"import os, time; open({who!r}, 'w').write(str(os.getpid())); time.sleep(120)"
    behind = f'import subprocess, sys; subprocess.Popen([sys.executable, "-c", {deaf!r}], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL)\n' + PROGRAM
    shut = PROGRAM + f"\n" ; shut = shut.replace('if what == "die": sys.exit(3)', f'if what == "die": open({who!r}, "w").write(str(__import__("os").getpid())); __import__("os").close(1); time.sleep(120)')
    flood = PROGRAM.replace('if what == "die": sys.exit(3)', f'if what == "die": open({who!r}, "w").write(str(__import__("os").getpid())); [sys.stdout.write("x" * 1000000) for _ in range(70)]; sys.stdout.flush(); time.sleep(120)')
    for program, act, what in ((behind, lambda sid: ask(None, sid, key=key, method='DELETE'), 'a child that never looks at its input ends with its session'), (shut, lambda sid: ask(rpc(2, 'tools/call', name='count', arguments={'what': 'die'}), sid, key=key), 'a program that shuts its output is stopped'), (flood, lambda sid: ask(rpc(2, 'tools/call', name='count', arguments={'what': 'die'}), sid, key=key), 'a program that writes a line without an end is stopped')):
        p = subprocess.Popen([KABTO, 'bridge', '--port', '0', sys.executable, '-c', program], stdout=subprocess.PIPE, text=True, encoding='utf-8'); said = ''
        while 'Stop with' not in said: said += p.stdout.readline() or sys.exit('it did not start')
        port = int(re.search(r':(\d+)/mcp', said)[1]); url = f'http://127.0.0.1:{port}/mcp'; key = re.search(r'Token\s+(\w+)', said)[1]
        try:
            time.sleep(4); os.path.exists(who) and os.remove(who) # the first start only tries the program
            sid = ask(rpc(1, 'initialize', protocolVersion='2025-06-18', capabilities={}, clientInfo={}), key=key)[1].get('Mcp-Session-Id')
            ran = wait(lambda: alive(who), 3) if program is behind else True; act(sid); check(ran and wait(lambda: os.path.exists(who) and not alive(who), 25), what)
        finally:
            p.terminate()
            if alive(who): os.kill(int(open(who).read()), 9)
            os.path.exists(who) and os.remove(who)
sys.exit(bool(bad))
