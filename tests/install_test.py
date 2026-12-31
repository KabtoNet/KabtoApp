"""install.sh against a stand-in for the releases, in folders of its own. python3 tests/install_test.py      Linux or macOS, needs curl
Of install.ps1 only the part that puts the new files in place is covered. Without PowerShell its lines are read as Python here: that
tries the order of the steps with real folders, and says nothing about Windows. With pwsh they run in PowerShell too."""
import hashlib, http.server, io, os, pathlib, platform, re, shutil, subprocess, sys, tarfile, tempfile, threading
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

# ---------- install.ps1 ----------
PS = (HERE.parent / 'install.ps1').read_text(); found = re.search(r'^    \$begun = @\(\)\n.*?^    # end$', PS, re.S | re.M); PART = found[0] if found else ''
def as_python(ps):
    """The few words of PowerShell in this part, as Python. Anything else stops the test."""
    ps = re.sub(r'(^|\s)#.*', '', ps); out, depth = [], 0
    for w, r in ((r'Rename-Item -LiteralPath (\S+) -NewName \(Split-Path -Leaf (\S+)\)', r'rename(\1, \2)'), (r'Remove-Item -Recurse -Force -LiteralPath (\S+)', r'remove(\1)'), (r'Copy-Item -Recurse -LiteralPath (\S+) -Destination (\S+)', r'copy(\1, \2)'),
                 (r'Write-Host "[^\n]*"', 'told.append(1)'), (r'Test-Path -LiteralPath ([^\s)]+)', r'exists(\1)'), (r'\$begun \+= \$at', 'begun += [at]'), (r'\$null = \$_', 'pass'), (r'"\$at\.(new|old)"', r'(at + ".\1")'), (r'\$put\.Keys', 'list(put)'), (r'@\(\)', '[]'),
                 (r'\$true', 'True'), (r'\$false', 'False'), (r'-not ', 'not '), (r'-and ', 'and '), (r'\$begun -contains \$at', 'at in begun'), (r'foreach \((.*?) in (.*?)\) \{', r'for \1 in \2 {'), (r'\bcatch \{', 'except Exception {'), (r'\$(\w+)', r'\1')): ps = re.sub(w, r, ps)
    for t in (x.strip() for x in re.split(r'([{}\n])', ps)):
        if t == '{': out[-1] += ':'; depth += 1
        elif t == '}': depth -= 1
        elif t: out.append('    ' * depth + t)
    left = re.search(r'[$@]|\w-[A-Z]| -[a-z]', '\n'.join(out)); assert not left and depth == 0, f'install.ps1 has words this test cannot read: {left}'
    return compile('\n'.join(out), 'install.ps1', 'exec')
class Off(BaseException): """The computer went off: nothing after it happens."""
def whole(at): return (at.read_text() if at.is_file() else (at / 'app/index.html').read_text() + str(len(list(at.rglob('*'))))) if at.exists() else None
check(bool(PART), 'install.ps1: the part that puts the files in place is there')
if PART:
    code = as_python(PART)
    def world(d, old):
        d = pathlib.Path(d); shutil.rmtree(d, ignore_errors=True); put = {}
        for v, at in (('new', d / 'tmp'), ('old', d / 'Kabto')):
            if v == 'old' and not old: at.mkdir(); continue
            (at / 'dist/app').mkdir(parents=True); (at / 'kabto.exe').write_text(v); (at / 'dist/app/index.html').write_text(v); [(at / f'dist/{v}{i}').write_text(v) for i in range(3 + (v == 'new'))]
        return {str(d / 'Kabto' / n): str(d / 'tmp' / n) for n in ('kabto.exe', 'dist')}
    def install(put, stop=None, how=OSError, locked=()):
        """Runs it. At step `stop` something happens: an error, Ctrl+C or no more power. Copying a folder stops halfway."""
        n = [0]
        def step(f, *a):
            if n[0] is None: raise Off
            n[0] += 1
            if n[0] - 1 == stop:
                if f is shutil.copytree: os.makedirs(a[1] + '/app')
                if how is Off: n[0] = None
                raise how
            if a[0] in locked: raise OSError
            f(*a)
        def rename(a, b): b = os.path.join(os.path.dirname(a), os.path.basename(b)); assert not os.path.exists(b), b; os.rename(a, b)
        names = {'put': put, 'told': [], 'exists': os.path.exists, 'rename': lambda a, b: step(rename, a, b), 'remove': lambda a: step(shutil.rmtree if os.path.isdir(a) else os.remove, a), 'copy': lambda a, b: step(shutil.copytree if os.path.isdir(a) else shutil.copyfile, a, b)}
        try: exec(code, names)
        except (Off, KeyboardInterrupt): pass
        return names['done'], n[0]
    with tempfile.TemporaryDirectory() as d:
        d = os.path.join(d, 'w'); see = lambda put: [whole(pathlib.Path(p)) for p in put]; here = lambda: sorted(p.name for p in (pathlib.Path(d) / 'Kabto').iterdir())
        OLD, NEW = ['old', 'old5'], ['new', 'new6']
        put = world(d, True); done, steps = install(put); check(done and see(put) == NEW and here() == ['dist', 'kabto.exe'], f'install.ps1: a newer one replaces it whole, in {steps} steps')
        for old in (True, False):
            ends = []
            for how in (OSError, KeyboardInterrupt):
                for i in range(steps):
                    put = world(d, old); done, _ = install(put, i, how); now = see(put); ends.append(now == (NEW if done else OLD if old else [None, None]))
            check(all(ends), f'install.ps1: an error or Ctrl+C at any step, {"over an old one: the old one stays whole" if old else "the first time: nothing half is left"}, or the new one is ready')
        ends = []
        for i in range(steps):
            put = world(d, True); install(put, i, Off); names = here(); halves = all(whole(pathlib.Path(p)) in (o, w) or whole(pathlib.Path(p + '.old')) == o for p, o, w in zip(put, OLD, NEW)); done, _ = install(put); ends.append(halves and done and see(put) == NEW and here() == ['dist', 'kabto.exe'])
        check(all(ends), 'install.ps1: no more power at any step: a whole one is still there, and the next time finishes it')
        put = world(d, True); install(put, 2, Off); done, _ = install(put, 0); now = see(put); check(not done and now == OLD, 'install.ps1: an error in the attempt after that: the old one stays')
        put = world(d, True); exe = list(put)[0]; done, _ = install(put, locked=(exe + '.old',)); check(done and see(put) == NEW, 'install.ps1: the old program still runs and cannot be deleted: the new one is there')
        shell = shutil.which('pwsh')
        if not shell: print('--    install.ps1 did not run in PowerShell: there is no pwsh here')
        else:
            fail = "$script:n = 0; function Rename-Item { param([string]$LiteralPath, [string]$NewName) $script:n++; if ($script:n -eq 4) { throw 'test' }; Microsoft.PowerShell.Management\\Rename-Item -LiteralPath $LiteralPath -NewName $NewName }\n"
            for more, want in (('', NEW), (fail, OLD)):
                put = world(d, True); script = pathlib.Path(d) / 'try.ps1'; script.write_text("$ErrorActionPreference = 'Stop'\n$put = [ordered]@{}\n" + ''.join(f"$put['{k}'] = '{v}'\n" for k, v in put.items()) + more + PART)
                r = subprocess.run([shell, '-NoProfile', '-File', script], capture_output=True, text=True); check(see(put) == want and here() == ['dist', 'kabto.exe'], f'install.ps1 in PowerShell: {"a newer one replaces it" if want is NEW else "an error in the last step: the old one stays"} {r.stderr[:200]}')
sys.exit(bool(bad))
