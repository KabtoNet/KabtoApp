"""The kabto command: what it serves, what it says, and what it does with bad input.
python3 tests/command_test.py [path of kabto]      needs only Python; build first: sh build.sh && cargo build --release"""
import json, os, pathlib, re, socket, subprocess, sys, tempfile, threading, time, urllib.error, urllib.request
HERE = pathlib.Path(__file__).resolve().parent
KABTO = sys.argv[1] if len(sys.argv) > 1 else str(HERE.parent / 'target/release' / ('kabto.exe' if sys.platform == 'win32' else 'kabto'))
PAGE = 'https://www.kabto.cloud'
bad = 0
def check(ok, what):
    global bad; bad += not ok; print('ok   ' if ok else 'FAIL ', what, flush=True)
def run(*a, **k): return subprocess.run([KABTO, *map(str, a)], capture_output=True, text=True, encoding='utf-8', timeout=120, **k)
class Started:
    """A command that goes on until it is stopped."""
    def __init__(self, *a, until='Ctrl+C', **k):
        self.p = subprocess.Popen([KABTO, *map(str, a)], stdout=subprocess.PIPE, text=True, encoding='utf-8', **k); self.said = ''
        while until not in self.said:
            line = self.p.stdout.readline()
            if not line: sys.exit(f'it did not start: {a} {self.said}')
            self.said += line
    def __enter__(self): return self
    def __exit__(self, *a): self.p.kill(); self.p.wait()
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a): return None
web = urllib.request.build_opener(NoRedirect, urllib.request.ProxyHandler({}))
def get(port, path, method='GET', body=None, **heads):
    h = {'Host': f'localhost:{port}', **{k.replace('_', '-'): v for k, v in heads.items()}}
    try: r = web.open(urllib.request.Request(f'http://127.0.0.1:{port}{path}', data=body, headers=h, method=method), timeout=60)
    except urllib.error.HTTPError as e: r = e
    r.text = r.read().decode('utf-8', 'replace'); return r
def raw(port, data):
    s = socket.create_connection(('127.0.0.1', port), 10); s.sendall(data); s.shutdown(socket.SHUT_WR); out = b''
    while b := s.recv(65536): out += b
    return out

def t_open():
    site = {r['source']: {h['key']: h['value'] for h in r['headers']} for r in json.loads((HERE.parent / 'vercel.json').read_text())['headers']}
    with Started('open', '--port', '0', '--no-browser', '--folder', HERE.parent / 'dist') as s:
        port = int(re.search(r'http://localhost:(\d+)/app/', s.said)[1])
        r = get(port, '/app/'); want = {**site['/(.*)'], **site['/app/(.*)']}
        check(r.status == 200 and '<title>' in r.text and all(r.headers.get_all(k) == [v] for k, v in want.items()), 'open: the app, with every header of the public site')
        r = get(port, '/docs/'); check(r.status == 200 and r.headers['Content-Security-Policy'] == site['/((?!app/).*)']['Content-Security-Policy'] and not r.headers['Cross-Origin-Embedder-Policy'], 'open: the site has its own rules')
        r = get(port, '/app/engine/kabto.wasm', 'HEAD'); size = (HERE.parent / 'dist/app/engine/kabto.wasm').stat().st_size
        check(r.headers['Content-Type'] == 'application/wasm' and int(r.headers['Content-Length']) == size and r.text == '', 'open: only the heads of a file')
        again = get(port, '/app/engine/kabto.wasm', If_None_Match=r.headers['ETag']); check(again.status == 304 and again.text == '' and again.headers['Cross-Origin-Embedder-Policy'] == 'require-corp', 'open: a file that did not change is not sent again')
        r = get(port, '/build.json', Range='bytes=2-3'); check(r.status == 206 and r.text == 'id', 'open: a part of a file, for films')
        r = get(port, '/app?x=1'); check(r.status == 308 and r.headers['Location'] == '/app/', 'open: a folder without its slash')
        out = [get(port, p).status for p in ('/../Cargo.toml', '/%2e%2e/Cargo.toml', '/app/%2e%2e/%2e%2e/Cargo.toml', '/..%5cCargo.toml', '//evil.example/', '/nothing', '/app/index.html/', '/.git/', '/%00', '/%')]
        check(set(out) == {404}, f'open: nothing outside the folder {out}')
        check(get(port, '/app/', Host='evil.example').status == 403 and get(port, '/app/', 'POST', b'x').status == 405, 'open: another name, or a question that changes something: refused')
        heads = [raw(port, b).split(b'\r\n')[0] for b in (b'GET /' + b'a' * 20000 + b' HTTP/1.1\r\n\r\n', b'\xff\xfe\r\n\r\n', b'\r\n\r\n', b'GET /app/ HTTP/1.1\r\nHost: localhost:%d\r\nContent-Length: 99999999999\r\n\r\n' % port, b'')]
        check(all(re.match(rb'HTTP/1.1 4\d\d', h) for h in heads) and get(port, '/app/').status == 200, f'open: broken questions {heads}')
        idle = [socket.create_connection(('127.0.0.1', port)) for _ in range(40)]; check(get(port, '/app/').status == 200, 'open: calls that say nothing hold nobody up'); [i.close() for i in idle]
        two = run('open', '--port', port, '--no-browser', '--folder', HERE.parent / 'dist'); check(two.returncode == 0 and 'already running' in two.stdout, 'open: a second time says where the first one is')
    with tempfile.TemporaryDirectory() as d:
        r = run('open', '--no-browser', '--folder', d); check(r.returncode == 1 and 'app/index.html is missing' in r.stderr, 'open: a folder without the app')
        r = run('open', '--no-browser', '--folder', d + '/no'); check(r.returncode == 1, 'open: a folder that is not there')
    r = run('open', '--port', '99999'); check(r.returncode == 1 and '65535' in r.stderr, 'open: a port that cannot be')

import http.server
def stand_in(answers, allow, code=200):
    """A program with models: answers {path: object}, and lets the pages in `allow` read."""
    class H(http.server.BaseHTTPRequestHandler):
        def log_message(self, *a): pass
        def do_GET(self):
            origin, body = self.headers.get('Origin'), answers.get(self.path); data = json.dumps(body).encode()
            self.send_response(404 if body is None else code); self.send_header('Content-Length', str(len(data)))
            if origin and (allow == '*' or origin in allow): self.send_header('Access-Control-Allow-Origin', origin)
            self.end_headers(); self.wfile.write(data)
        def do_OPTIONS(self): self.do_GET()
    s = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=s.serve_forever, daemon=True).start(); return s.server_port
def free():
    with socket.socket() as s: s.bind(('127.0.0.1', 0)); return s.getsockname()[1]

def t_doctor():
    two = {'data': [{'id': 'a'}, {'id': 'b'}]}
    ollama = stand_in({'/api/version': {'version': '1.2.3'}, '/v1/models': two}, ['http://localhost:4680'])
    studio, jan, llama = stand_in({'/v1/models': two}, []), stand_in({'/v1/models': {'error': 'key'}}, '*', 401), stand_in({'/v1/models': two, '/props': {'build_info': 'b77-abc'}, '/health': {'status': 'ok'}}, '*')
    env = {**os.environ, 'OLLAMA_ORIGINS': 'https://a.example', 'OLLAMA_HOST': '0.0.0.0'}
    r = run('doctor', '--ollama', ollama, '--lmstudio', studio, '--jan', jan, '--llamacpp', llama, env=env); part = {n: r.stdout.split(n, 1)[-1][:900] for n in ('Ollama  ', 'LM Studio  ', 'Jan  ', 'llama.cpp  ')}
    check(r.returncode == 0 and f'runs 1.2.3 at port {ollama}, 2 models' in part['Ollama  '] and 'kabto open' in part['Ollama  '] and f'https://a.example,{PAGE}' in part['Ollama  '], 'doctor: Ollama that knows only localhost, and the line to type, with what was allowed before')
    check('does not answer web pages' in part['LM Studio  '] and 'lms server start --cors' in part['LM Studio  '] and f'kabto bridge http://localhost:{studio}/v1' in part['LM Studio  '], 'doctor: LM Studio without CORS')
    check('wants its key' in part['Jan  '] and 'answers the app, from this computer and from the public site' in part['Jan  '].split('llama.cpp')[0], 'doctor: Jan with a key')
    check('runs b77-abc' in part['llama.cpp  '] and 'Other devices on your network' in r.stdout, 'doctor: llama.cpp, and an Ollama open to the network')
    empty = stand_in({'/api/version': {'version': '1'}, '/v1/models': {'data': None}}, '*'); other = stand_in({'/x': 1}, '*')
    r = run('doctor', '--ollama', empty, '--lmstudio', other, '--jan', free(), '--llamacpp', other); check('ollama pull' in r.stdout and r.stdout.count('another program answers there') == 2 and 'Local API Server' in r.stdout, 'doctor: no model yet, another program at the port, nobody there')
    r = run('doctor', '--ollama', free(), '--lmstudio', free(), '--jan', free(), '--llamacpp', free(), env={'PATH': ''}); check(r.returncode == 0 and 'None of them runs' in r.stdout and 'was not found' in r.stdout, 'doctor: a computer with nothing')
    silent = socket.socket(); silent.bind(('127.0.0.1', 0)); silent.listen(); t = time.time(); r = run('doctor', '--ollama', silent.getsockname()[1], '--lmstudio', free(), '--jan', free(), '--llamacpp', free()); check(time.time() - t < 20 and 'another program answers there' in r.stdout, 'doctor: a program that never answers')

SMALL = {}
def small(d):
    """A model of a few steps, made once."""
    if not SMALL:
        t = pathlib.Path(d) / 'tale.txt'; t.write_text('The smith folds the iron. The rider ties the helmet. The café is open: été, 日本.\n' * 60, encoding='utf-8')
        r = run('train', t, '--steps', 25); check(r.returncode == 0 and 'Saved in' in r.stdout, 'train: a small model'); SMALL['at'] = t.with_suffix('.kbt')
    return SMALL['at']

def t_serve():
    with tempfile.TemporaryDirectory() as d, Started('serve', small(d), '--port', '0', '--page', 'https://my.site/') as s:
        SMALL.clear(); port = int(re.search(r'http://localhost:(\d+)/v1', s.said)[1])
        def ask(path, body, **h): r = get(port, path, 'POST', json.dumps(body).encode() if not isinstance(body, bytes) else body, **h); return r, (json.loads(r.text) if r.headers['Content-Type'] == 'application/json' else r.text)
        check('very small model' in s.said and 'does not answer questions' in s.said, 'serve: says what kind of model it is')
        r = get(port, '/v1/models', Origin=PAGE); check(json.loads(r.text)['data'][0]['id'] == 'tale' and r.headers['Access-Control-Allow-Origin'] == PAGE, 'serve: the list of models, for the app')
        chat = {'model': 'tale', 'messages': [{'role': 'system', 'content': 'x'}, {'role': 'user', 'content': 'The smith'}], 'max_tokens': 12, 'seed': 3}
        r, a = ask('/v1/chat/completions', chat); _, b = ask('/v1/chat/completions', chat); text = a['choices'][0]['message']['content']
        check(text and text == b['choices'][0]['message']['content'] and a['choices'][0]['finish_reason'] == 'length' and a['usage']['completion_tokens'] == 12, f'serve: a chat, the same for the same seed {text!r}')
        r, lines = ask('/v1/chat/completions', {**chat, 'stream': True, 'stream_options': {'include_usage': True}}); parts = [json.loads(l[6:]) for l in lines.split('\n') if l.startswith('data: {')]
        check(r.headers['Content-Type'] == 'text/event-stream' and lines.endswith('data: [DONE]\n\n') and ''.join(p['choices'][0]['delta'].get('content', '') for p in parts if p['choices']) == text and parts[-1]['usage']['completion_tokens'] == 12 and parts[-2]['choices'][0]['finish_reason'] == 'length', 'serve: the same chat, piece by piece')
        _, c = ask('/v1/completions', {'prompt': 'The smith', 'max_tokens': 12, 'seed': 3}); check(c['object'] == 'text_completion' and c['choices'][0]['text'] == text, 'serve: a text to go on with')
        cut = text[3:5]; _, c = ask('/v1/completions', {'prompt': 'The smith', 'max_tokens': 12, 'seed': 3, 'stop': [cut]}); check(c['choices'][0]['text'] == text[:text.index(cut)] and c['choices'][0]['finish_reason'] == 'stop', 'serve: a stop')
        _, c = ask('/v1/completions', {'prompt': '', 'max_tokens': 3}); _, e = ask('/v1/completions', {'prompt': 'é日🙂 ' * 20000, 'max_tokens': 300}); check(c['usage']['completion_tokens'] == 3 and e['usage']['completion_tokens'] == 300, 'serve: an empty beginning, a very long one, more pieces than it can hold')
        codes = [ask('/v1/chat/completions', b)[0].status for b in (b'', b'[]', b'{', b'{"messages":[]}', b'[' * 100000, {**chat, 'model': 'gpt'}, {**chat, 'max_tokens': -1}, {**chat, 'temperature': 1e99}, {**chat, 'n': 3})]; check(codes == [400] * 5 + [404] + [400] * 3, f'serve: bad questions {codes}')
        check(get(port, '/v1/models', Origin='https://evil.example').status == 403 and get(port, '/v1/models', Host='evil.example').status == 403 and get(port, '/v1/models', Origin='https://my.site').status == 200 and get(port, '/').status == 404, 'serve: another page or name: refused; your own copy: fine')
        check(get(port, '/v1/chat/completions', 'OPTIONS', Origin=PAGE).status == 204, 'serve: the browser may ask first')
        gone = [socket.create_connection(('127.0.0.1', port)) for _ in range(5)]; long = json.dumps({'prompt': 'The', 'max_tokens': 4000, 'stream': True}).encode()
        for g in gone: g.sendall(b'POST /v1/completions HTTP/1.1\r\nHost: localhost:%d\r\nContent-Length: %d\r\n\r\n' % (port, len(long)) + long); g.recv(10); g.close()
        t = time.time(); ask('/v1/completions', {'prompt': 'The', 'max_tokens': 5}); check(time.time() - t < 3, 'serve: people who leave free their place')
        with Started('serve', s.p.args[2], '--port', '0', '--key', 'secret') as k:
            p = int(re.search(r'localhost:(\d+)', k.said)[1]); check('secret' not in k.said and get(p, '/v1/models').status == 401 and get(p, '/v1/models', Authorization='Bearer secret').status == 200, 'serve: with a key')
        f = pathlib.Path(d) / 'key.txt'; f.write_bytes(b'\xef\xbb\xbffrom a file\r\n'); model = s.p.args[2]
        for how, word, more, env in (('a file', 'from a file', ('--key-file', f), {}), ('KABTO_KEY', 'from-outside', (), {'KABTO_KEY': 'from-outside'}), ('a file, before KABTO_KEY', 'from a file', ('--key-file', f), {'KABTO_KEY': 'other'})):
            with Started('serve', model, '--port', '0', *more, env={**os.environ, **env}) as k:
                p = int(re.search(r'localhost:(\d+)', k.said)[1]); shown = pathlib.Path(f'/proc/{k.p.pid}/cmdline'); seen = shown.read_bytes().decode() if shown.exists() else ' '.join(k.p.args)
                check(word not in seen and word not in k.said and get(p, '/v1/models').status == 401 and get(p, '/v1/models', Authorization='Bearer other').status == 401 and get(p, '/v1/models', Authorization=f'Bearer {word}').status == 200, f'serve: a key from {how}, and the list of programs does not show it')
        def refused(*a, **env): r = subprocess.run([KABTO, 'serve', model, '--port', '0', *map(str, a)], capture_output=True, text=True, timeout=10, env={**os.environ, **env}); return r.returncode == 1 and r.stderr.startswith('kabto: ')
        empty = pathlib.Path(d) / 'empty'; empty.write_text('\n'); two = pathlib.Path(d) / 'two'; two.write_text('a\nb')
        check(refused('--key-file', empty) and refused('--key-file', two) and refused('--key-file', 'none.txt') and refused(KABTO_KEY='') and refused('--key', 'a', '--key-file', f), 'serve: an empty key, two lines, no file, or two ways at once: it does not start without a key')
    r = run('serve', '/nothing.kbt'); check(r.returncode == 1 and 'nothing.kbt' in r.stderr, 'serve: a file that is not there')

def t_files():
    with tempfile.TemporaryDirectory() as d:
        d = pathlib.Path(d); k = small(d); SMALL.clear(); one = k.read_bytes(); t = d / 'tale.txt'
        if hasattr(os, 'sched_setaffinity') and len(os.sched_getaffinity(0)) > 1:
            r = run('train', t, '--steps', 25, '--out', d / 'one.kbt', preexec_fn=lambda: os.sched_setaffinity(0, {min(os.sched_getaffinity(0))})); check('1 threads' in r.stdout and (d / 'one.kbt').read_bytes() == one, 'train: one processor core gives the same model as several')
        r = run('write', k, 'The smith', '--count', 9, '--heat', 0); check(r.returncode == 0 and r.stdout.startswith('The smith'), 'write')
        check(all(run('write', k, w, '--count', n, '--heat', h, '--seed', 2**64 - 1).returncode == 0 for w, n, h in (('', 10**15, 'nan'), ('é🙂' * 5000, 3, 'inf'), ('x', 0, -5))), 'write: an empty beginning, huge numbers')
        r = run('teach', k, 'The capital is', 'a helmet'); check(r.returncode == 0 and 'Now it says' in r.stdout and run('teach', k, '', '').returncode == 1, 'teach')
        r = run('export', k); g = d / 'tale.gguf'; check(r.returncode == 0 and 'Modelfile' in r.stdout and g.read_bytes()[:4] == b'GGUF', 'export')
        r = run('info', g); check('llama' in r.stdout and 'tale' in r.stdout and '32.' in r.stdout, 'info: a GGUF file')
        r = run('write', g, 'x'); check(r.returncode == 1 and 'needs the .kbt file' in r.stderr, 'write: a GGUF file is not for this')
        broken = {'cut': one[:-5], 'empty': b'', 'other': b'hello', 'odd': one[:4] + b'\xff' * 28 + one[32:], 'nan': one[:-4] + b'\x00\x00\xc0\x7f'}; said = {}
        for n, b in broken.items(): (d / n).write_bytes(b); said[n] = [run(*c) for c in (('info', d / n), ('write', d / n, 'x'), ('serve', d / n), ('export', d / n))]
        check(all(r.returncode == 1 and r.stderr.startswith('kabto: ') for l in said.values() for r in l) and 'damaged' in said['cut'][0].stderr, 'damaged models: one sentence, never a crash')
        whole = g.read_bytes(); ends = []
        for b in (whole[:100], whole[:len(whole) // 2], whole[:8] + b'\xff' * 16 + whole[24:], b'GGUF'): (d / 'bad.gguf').write_bytes(b); r = run('info', d / 'bad.gguf'); ends.append(r.returncode == 1 and r.stderr.startswith('kabto: '))
        check(all(ends), 'damaged GGUF files: the same')
        (d / 'short.txt').write_text('too short'); (d / 'bin.txt').write_bytes(b'\xff\xfe' * 4000); (d / 'same.txt').write_text('ab ' * 2000); (d / 'blank.txt').write_text(' \n' * 5000)
        check([run('train', d / f, '--steps', 2).returncode for f in ('short.txt', 'bin.txt', 'blank.txt', 'none.txt', 'same.txt')] == [1, 1, 1, 1, 0], 'train: texts that cannot work, and one letter only')
        check([run(*c).returncode for c in (['nothing'], ['train'], ['train', t, '--steps', 'x'], ['train', t, '--size', 'big'], ['train', t, '--steps'], ['write', k], [], ['version'])] == [1] * 6 + [0, 0], 'words it does not know')
        r, w = os.pipe(); os.close(r); q = subprocess.run([KABTO, 'help'], stdout=w, stderr=subprocess.PIPE); os.close(w); check(q.returncode == 0 and not q.stderr, 'help: a reader that stops early')

if __name__ == '__main__':
    for name, f in list(globals().items()):
        if name.startswith('t_'): f()
    sys.exit(bool(bad))
