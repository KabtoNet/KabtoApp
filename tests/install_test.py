"""install.sh against a stand-in for the releases, in folders of its own. python3 tests/install_test.py      Linux or macOS, needs curl
install.ps1 is not covered: it needs Windows."""
import hashlib, http.server, io, os, pathlib, platform, subprocess, sys, tarfile, tempfile, threading
HERE = pathlib.Path(__file__).resolve().parent
NAME = 'Kabto-command-macos-universal.tar.gz' if sys.platform == 'darwin' else 'Kabto-command-linux-x64.tar.gz'
bad = 0
def check(ok, what):
    global bad; bad += not ok; print('ok   ' if ok else 'FAIL ', what)
def packed(files):
    out = io.BytesIO()
    with tarfile.open(fileobj=out, mode='w:gz') as t:
        for name, text in files.items(): i = tarfile.TarInfo(name); i.size = len(text); i.mode = 0o755; t.addfile(i, io.BytesIO(text))
    return out.getvalue()
files, code = {}, 404
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path.startswith('/plain/'): self.send_response(302); self.send_header('Location', '/' + self.path[7:]); self.end_headers(); return
        b = files.get(self.path[1:]); self.send_response(code if b is None else 200); self.end_headers(); self.wfile.write(b or b'Not Found')
s = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=s.serve_forever, daemon=True).start()
def publish(content, sum=None): files.clear(); files[NAME] = content; files['SHA256SUMS.txt'] = f'{"0" * 64}  other.zip\n{sum or hashlib.sha256(content).hexdigest()}  {NAME}\n'.encode()
with tempfile.TemporaryDirectory() as d:
    home = pathlib.Path(d) / 'a home'; home.mkdir(); bin, share = home / '.local/bin', home / '.local/share/kabto'; tmp = pathlib.Path(d) / 'tmp'; tmp.mkdir()
    def go(*a, **env): return subprocess.run(['sh', '-s', '--', *a], input=(HERE.parent / 'install.sh').read_bytes(), capture_output=True, env={'PATH': os.environ['PATH'], 'HOME': str(home), 'TMPDIR': str(tmp), 'NO_PROXY': '127.0.0.1', 'KABTO_FROM': f'http://127.0.0.1:{s.server_port}', **env})
    r = go(); check(r.returncode == 1 and b'the releases of Kabto are not public' in r.stderr and not bin.exists(), 'nothing is published: a plain sentence, and nothing is written')
    code = 500; r = go(); check(r.returncode == 1 and b'answered 500' in r.stderr, 'a server in trouble')
    r = go(KABTO_FROM='http://127.0.0.1:9'); check(r.returncode == 1 and b'Are you online' in r.stderr, 'no way to the server')
    one = packed({'kabto': b'#!/bin/sh\necho kabto 1.0\n', 'dist/app/index.html': b'<p>1', 'dist/old.txt': b'x'}); publish(one, 'f' * 64); r = go(); check(r.returncode == 1 and b'not the one that was published' in r.stderr and not bin.exists(), 'another sum: refused')
    publish(one); files['SHA256SUMS.txt'] = b'<html>'; r = go(); check(r.returncode == 1 and b'does not name' in r.stderr and not bin.exists(), 'a list without this file')
    publish(b'not an archive'); r = go(); check(r.returncode == 1 and b'could not be opened' in r.stderr, 'a file that is no archive')
    publish(packed({'kabto': b'#!/bin/sh\nexit 1\n'})); r = go(); check(r.returncode == 1 and b'does not run' in r.stderr and not bin.exists(), 'a program that does not run here')
    publish(one); r = go(); check(r.returncode == 0 and b'kabto 1.0 is in' in r.stdout and (bin / 'kabto').stat().st_mode & 0o777 == 0o755 and (share / 'dist/app/index.html').read_text() == '<p>1' and b'does not look in' in r.stdout, 'installed, with the app')
    publish(packed({'kabto': b'#!/bin/sh\necho kabto 2.0\n', 'dist/app/index.html': b'<p>2'})); r = go(PATH=f'{bin}:{os.environ["PATH"]}'); check(r.returncode == 0 and subprocess.run([bin / 'kabto'], capture_output=True).stdout == b'kabto 2.0\n' and not (share / 'dist/old.txt').exists() and b'Try: kabto help' in r.stdout, 'a newer one replaces it whole')
    r = go(KABTO_FROM=f'http://127.0.0.1:{s.server_port}/plain'); check(r.returncode == 1 and b'could not be downloaded' in r.stderr, 'sent on to an address without https: not followed')
    (home / 'notes.kbt').write_text('mine'); r = go('--uninstall'); check(r.returncode == 0 and not (bin / 'kabto').exists() and not share.exists() and (home / 'notes.kbt').exists(), 'removed, without the files of the person')
    r = go('--uninstall'); check(r.returncode == 0 and b'Nothing was removed' in r.stdout, 'removed twice')
    r = go('--what'); check(r.returncode == 1, 'an unknown option')
    check(not list(tmp.iterdir()), 'nothing is left behind')
sys.exit(bool(bad))
