"""desktop/run/: the folder of the app without the kabto command. python3 tests/run_test.py      build first: sh build.sh
start.sh is started for real. serve.ps1 needs Windows: only its rules are compared with vercel.json."""
import json, os, pathlib, shutil, socket, subprocess, sys, tempfile, urllib.request
ROOT = pathlib.Path(__file__).resolve().parent.parent
rules = {r['source']: {h['key']: h['value'] for h in r['headers']} for r in json.loads((ROOT / 'vercel.json').read_text())['headers']}
every, app, site = rules['/(.*)'], rules['/app/(.*)'], rules['/((?!app/).*)']
bad = 0
def check(ok, what):
    global bad; bad += not ok; print('ok   ' if ok else 'FAIL ', what)
ps = (ROOT / 'desktop/run/serve.ps1').read_text().replace("''", "'")
check(all(f"'{k}'='{v}'" in ps for k, v in every.items()) and f"$forApp = '{app['Content-Security-Policy']}'" in ps and f"$forSite = '{site['Content-Security-Policy']}'" in ps, 'serve.ps1 has the rules of vercel.json')
with tempfile.TemporaryDirectory() as d:
    shutil.copy(ROOT / 'desktop/run/start.sh', d); os.symlink(ROOT / 'dist', d + '/kabto')
    with socket.socket() as s: s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]
    p = subprocess.Popen(['sh', d + '/start.sh'], stdout=subprocess.PIPE, text=True, env={**os.environ, 'KABTO_PYTHON': '1', 'KABTO_NO_OPEN': '1', 'KABTO_PORT': str(port)})
    try:
        p.stdout.readline(); get = lambda path: urllib.request.build_opener(urllib.request.ProxyHandler({})).open(f'http://127.0.0.1:{port}{path}')
        a, b = get('/app/').headers, get('/docs/').headers
        check(all(a.get_all(k) == [v] for k, v in {**every, **app}.items()) and all(b.get_all(k) == [v] for k, v in {**every, **site}.items()) and not b['Cross-Origin-Embedder-Policy'], 'start.sh sends them')
        check(get('/app/js/main.js').headers['Content-Type'].startswith('text/javascript') and get('/app/engine/kabto.wasm').headers['Content-Type'] == 'application/wasm', 'start.sh: the kinds of files')
    finally: p.kill(); p.wait()
sys.exit(bool(bad))
