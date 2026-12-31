#!/usr/bin/env python3
"""Uses the real desktop window on Linux the way a person does, closes it, opens it again, and looks whether all is still there.
  python3 desktop/try.py [path of the program] [folder for pictures] [only these parts]
Needs: a build, selenium, webkit2gtk-driver, Node, xdotool, openbox, xclip, and a screen:
  xvfb-run -a -s '-screen 0 1366x768x24' python3 desktop/try.py
It works in folders of its own, so the Kabto of the person who runs it is not touched. No network and no real model."""
import json, os, pathlib, shutil, subprocess, sys, tempfile, time

ROOT = pathlib.Path(__file__).resolve().parent.parent
APP = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / 'desktop/target/release/kabto-desktop').resolve()
only = sys.argv[3:]
SHOTS = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else None
VERSION = json.loads((ROOT / 'desktop/tauri.conf.json').read_text())['version']
HOME = pathlib.Path(tempfile.mkdtemp(prefix='kabto-try-'))
DOWNLOADS, OUTSIDE = HOME / 'My files', HOME / 'opened.txt'
for d in ('data', 'config', 'cache', 'run', 'bin'): (HOME / d).mkdir()
DOWNLOADS.mkdir(), (HOME / 'run').chmod(0o700)
(HOME / 'config/user-dirs.dirs').write_text(f'XDG_DOWNLOAD_DIR="{DOWNLOADS}"\n')
# A stand-in for the browser of the person: it writes down which address it was given.
for name in ('xdg-open', 'gio', 'gnome-open', 'kde-open', 'wslview'):
    (HOME / 'bin' / name).write_text(f'#!/bin/sh\nfor a do echo "$a" >> "{OUTSIDE}"; done\n'), (HOME / 'bin' / name).chmod(0o755)
os.environ.update(HOME=str(HOME), XDG_DATA_HOME=str(HOME / 'data'), XDG_CONFIG_HOME=str(HOME / 'config'), XDG_CACHE_HOME=str(HOME / 'cache'),
    XDG_RUNTIME_DIR=str(HOME / 'run'), PATH=f"{HOME / 'bin'}:{os.environ['PATH']}", GDK_BACKEND='x11', TAURI_WEBVIEW_AUTOMATION='true', LIBGL_ALWAYS_SOFTWARE='1')
os.environ.pop('WAYLAND_DISPLAY', None)

from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.common.options import ArgOptions

helpers = [subprocess.Popen(['openbox'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL),
    subprocess.Popen(['WebKitWebDriver', '--port=4455']),
    subprocess.Popen(['node', str(ROOT / 'docs/examples/provider/server.mjs'), '8099'], stdout=subprocess.DEVNULL)]
d, bad, shot = None, 0, 0


class Options(ArgOptions):
    # No name of a browser: the driver would compare it with the name that the window gives itself.
    def to_capabilities(self): return {'webkitgtk:browserOptions': {'binary': str(APP), 'args': []}}


def start():
    global d
    d = webdriver.Remote('http://127.0.0.1:4455', options=Options())
    d.set_script_timeout(120)
    wait('#input')
    wait('#open-extensions b')


def windows(name='^Kabto$'):
    return subprocess.run(['xdotool', 'search', '--onlyvisible', '--name', name], capture_output=True, text=True).stdout.split()


def close():
    """The way a person closes it: Alt and F4, which openbox turns into the same request as the cross. It has to end by itself."""
    global d
    w, end = windows()[0], time.time() + 15
    subprocess.run(['xdotool', 'windowactivate', '--sync', w, 'key', 'alt+F4'], timeout=10)
    while time.time() < end and subprocess.run(['pgrep', '-f', f'^{APP}'], capture_output=True).stdout: time.sleep(.1)
    left = subprocess.run(['pgrep', '-f', f'^{APP}'], capture_output=True, text=True).stdout.split()
    try: d.quit()
    except Exception: pass
    d = None
    assert not left, f'still running 15 seconds after it was closed: {left}'


find = lambda q: d.find_element(By.CSS_SELECTOR, q)


def wait(q, text=None, t=30):
    end, last = time.time() + t, ''
    while time.time() < end:
        try:
            last = find(q).get_property('textContent')
            if text is None or text in last: return find(q)
        except Exception: pass
        time.sleep(.2)
    raise AssertionError(f'{q} {text or ""} did not come. There is: {last[:200]!r}')


def run(code, *a):
    r = d.execute_async_script("const end=arguments[arguments.length-1],a=arguments;(async()=>{" + code + "})().then((v)=>end({v}),(e)=>end({e:String(e&&e.stack||e)}))", *a)
    if 'e' in r: raise AssertionError(r['e'][:600])
    return r.get('v')


def press(text, t=20, within=''):
    end = time.time() + t
    while time.time() < end:
        for b in d.find_elements(By.XPATH, f"{within}//button[contains(normalize-space(.),'{text}')]"):
            if b.is_displayed() and b.is_enabled(): b.click(); return
        time.sleep(.2)
    raise AssertionError('no button ' + text)


def go(part): d.execute_script("document.querySelector(`[data-go=${arguments[0]}]`).click()", part)


def picture(name):
    global shot
    if SHOTS:
        SHOTS.mkdir(exist_ok=True, parents=True)
        shot += 1
        subprocess.run(['import', '-window', 'root', str(SHOTS / f'{shot:02}-{name}.png')])


def saved(part, t=15):
    """The file that the window put in the folder for downloads."""
    end = time.time() + t
    while time.time() < end:
        got = [f for f in DOWNLOADS.iterdir() if part in f.name and f.stat().st_size]
        if got: return max(got, key=lambda f: f.stat().st_mtime)
        time.sleep(.2)
    raise AssertionError(f'no file with {part}: {[f.name for f in DOWNLOADS.iterdir()]}')


def outside(address, t=8):
    end = time.time() + t
    while time.time() < end:
        if OUTSIDE.exists() and address in OUTSIDE.read_text(): return
        time.sleep(.2)
    raise AssertionError(f'{address} was not given to the browser: {OUTSIDE.read_text() if OUTSIDE.exists() else "nothing"}')


PUT = "const [q, list] = a, t = new DataTransfer(); for (const [n, b] of list) t.items.add(new File([b], n)); const i = document.querySelector(q); i.files = t.files; i.dispatchEvent(new Event('change'))"


# ---------- what a person does ----------
def facts():
    """What this window can do, as the app itself reports it."""
    for f in run("return (await (await import('./js/health.js')).facts())"): print('     ', f['what'] + ':', f['value'])
    print('      files', run('try { return String(await navigator.storage.getDirectory()) } catch (e) { return String(e) }'), ' storage', run('return typeof navigator.storage'))
    print('      film', run("return ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].filter((t) => globalThis.MediaRecorder?.isTypeSupported(t))"), ' sound', run("const c = new AudioContext(); const s = c.state; c.close(); return s"),
        ' full screen', run('return !!document.body.requestFullscreen'), ' graphics chip for models', run('return !!navigator.gpu'), ' workers', run('return typeof Worker'), ' printing', run('return typeof print'))
    print('      secure', run('return isSecureContext'), ' shared memory', run('return crossOriginIsolated'), ' indexedDB kept', run('return navigator.storage?.persisted?.()'))


def question():
    find('#connection').click(); press('All models'); find('#model-custom > summary').click()
    wait('#custom-url').send_keys('http://localhost:8099/v1'); find('#custom-use').click(); wait('#connection', 'example-model')
    go('chat'); find('#input').send_keys('Hello from the window', Keys.ENTER); time.sleep(.5)
    wait('.msg.assistant .msg-body', 'You said: Hello from the window'); wait('.msg.assistant .msg-actions', 'Copy'); picture('answer')


def library():
    go('library'); wait('#view-library .drop input[type=file]')
    run(PUT, '#view-library .drop input[type=file]', [['lease-flat-12.txt', (ROOT / 'tests/library/lease-flat-12.txt').read_text()]]); wait('.job', 'added'); picture('library')


def game():
    go('game'); wait('#game-input', t=60).send_keys('a kart race in the snow', Keys.ENTER); wait('.play-panel h2', 'Panda Kart Cup', 90); wait('.play-go').click(); time.sleep(3)
    assert find('.play').get_attribute('data-mode') == 'play', find('.play-panel').text
    picture('game')


def seal():
    go('seal'); press('Make a key')
    for q in ('#pass-1', '#pass-2'): find(q).send_keys('ten letters or more')
    press('Make the key'); press('Save the file', 60); saved('kabto-maker-'); press('I have the file'); wait('.maker-code')
    run(PUT, '#seal-what', [['a.txt', 'mine']]); press('Seal it'); press('Save the seal', 30)
    text = saved('a.txt.seal').read_text(); assert '"kabto_seal": 1' in text, text[:80]
    run(PUT, '#seal-check', [['a.txt', 'mine'], ['a.txt.seal.json', text]]); wait('#seal-result h3', 'The seal is good'); picture('seal')


def again():
    """Closed with the cross and opened again: the chat, the document, the game, the seal and the model are there."""
    close()
    start(); wait('#connection', 'example-model'); wait('#chat-list', 'Hello from the window')
    d.execute_script("document.querySelector('#chat-list button').click()"); wait('.msg.assistant .msg-body', 'You said: Hello')
    go('library'); wait('#view-library', 'lease-flat-12', 20)
    go('seal'); wait('#view-seal', 'a.txt', 20); assert find('.maker-code').text
    go('game'); press('My games', 60); wait('.menu-box', 'Kart'); picture('again'); find('body').send_keys(Keys.ESCAPE)


def links():
    """https goes to the browser of the person, everything else goes nowhere, and the window stays where it is."""
    d.execute_script("const a = document.createElement('a'); a.id = 'try-link'; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.href = 'https://example.com/page'; a.textContent = 'A link to try'; a.style = 'position:fixed;top:60px;left:600px;z-index:99'; document.body.append(a)")
    find('#try-link').click(); outside('https://example.com/page'); d.execute_script("document.getElementById('try-link').remove()")
    for address in ('http://example.com/plain', 'file:///etc/hostname'):
        d.execute_script("location.href = arguments[0]", address)
    time.sleep(1); assert 'plain' not in OUTSIDE.read_text() and 'hostname' not in OUTSIDE.read_text(); wait('#input')
    go('settings'); wait('#set-download').click(); outside('www.kabto.cloud/download')
    assert VERSION in find('#view-settings').text, 'the version is not in Settings'; picture('settings')


def web():
    """The small window for the web opens, and closes with Kabto. There is no network here, so its page stays empty."""
    go('web'); wait('#web-input').send_keys('example.com', Keys.ENTER)
    end = time.time() + 15
    while not windows('Kabto Web$') and time.time() < end: time.sleep(.2)
    assert windows('Kabto Web$'), 'no small window'; picture('web')


def share():
    """A copied link has to work for other people."""
    go('scene'); wait('#scene-input', t=60); press('Save', 60); press('Copy a link'); wait('#toast', 'Link copied')
    got = subprocess.run(['xclip', '-o', '-selection', 'clipboard'], capture_output=True, text=True, timeout=10).stdout
    assert got.startswith('https://www.kabto.cloud/app/#v=scene'), got[:100]


def twice():
    """A picture saved twice: two files, the first one as it was, and the name on the screen."""
    go('game'); wait('.play-go', t=60)
    for _ in range(2): press('Share', 60); press('Picture'); wait('#toast', 'Saved in My files: '); time.sleep(5)
    assert len(list(DOWNLOADS.glob('*.png'))) == 2, [f.name for f in DOWNLOADS.iterdir()]


def nearby():
    """The first question of a new person, with programs in the places of Ollama, LM Studio and Jan that accept the address of the
    window as they do. The question is kept, Kabto finds them, and the answer comes."""
    wait('#first', 'cannot keep one itself'); picture('first'); go('models'); time.sleep(1.5); picture('models'); go('chat')
    find('#input').send_keys('My very first question', Keys.ENTER); wait('#look-near'); picture('question')
    run("for (const a of ['11434', '1234', '1337']) await fetch(`http://localhost:${a}/v1/models`).then(() => { throw new Error('something answers on port ' + a) }, () => {})")
    three = [subprocess.Popen(['node', str(ROOT / 'docs/examples/provider/server.mjs'), p], stdout=subprocess.DEVNULL) for p in ('11434', '1234', '1337')]
    try:
        time.sleep(1.5); wait('#look-near').click()
        for name in ('Ollama', 'LM Studio', 'Jan'): wait('.get-near', f'Use {name}: example-model')
        picture('nearby'); press('Use Ollama'); wait('#connection', 'example-model'); wait('.msg.assistant .msg-body', 'You said: My very first question'); press('New chat')
    finally:
        for p in three: p.kill()


def second():
    """Kabto is opened a second time: the window that is there comes back, and no second one opens."""
    subprocess.run(['xdotool', 'windowminimize', '--sync', *windows()[:1]], timeout=10); assert not windows()
    t = time.time(); r = subprocess.run([str(APP)], timeout=15); assert r.returncode == 0
    time.sleep(1); assert len(windows()) == 1, windows(); print(f'      the second one ended after {time.time() - t - 1:.1f} s')


def place():
    """The size and the place are kept. So is a place that is on no screen any more: then the window opens in the middle."""
    look = lambda: [int(l.split('=')[1]) for l in subprocess.run(['xdotool', 'getwindowgeometry', '--shell', windows()[0]], capture_output=True, text=True).stdout.split() if l.split('=')[0] in ('X', 'Y', 'WIDTH', 'HEIGHT')]
    x, y, w, h = look(); print('      first', x, y, w, h); assert w <= 1366 and h <= 768 and x >= 0 and y >= 0, 'larger than the screen'
    subprocess.run(['xdotool', 'windowsize', '--sync', windows()[0], '900', '600', 'windowmove', '--sync', windows()[0], '300', '80']); time.sleep(1.2)
    before = look(); close(); start(); time.sleep(1); after = look(); print('      then', before, after)
    assert all(abs(a - b) <= 2 for a, b in zip(before, after)), 'not the same place'
    close(); f = next(HOME.glob('data/*/window')); print('      kept as', f.read_text().strip()); f.write_text('9000 9000 900 600 0\n')
    start(); time.sleep(1); x, y, w, h = look(); assert 0 <= x < 800 and 0 <= y < 500, (x, y)
    close(); f.write_text('not a place'); start(); time.sleep(1); assert look()[2] > 900


def middle():
    """Closed while an answer is coming: the question is there afterwards."""
    go('chat'); press('New chat'); long = 'word ' * 60
    find('#input').send_keys(long, Keys.ENTER); wait('.msg.assistant .msg-body', 'You'); close(); start(); wait('#chat-list', 'word word')


def forget():
    """Delete everything really does."""
    go('settings'); press('Delete everything'); time.sleep(.5); press('Delete', within="//dialog[@open]"); time.sleep(2); wait('#input'); wait('#toast', 'Everything deleted')
    left = run("const n = {}; for (const { name } of await indexedDB.databases()) { const db = await new Promise((y, n) => { const r = indexedDB.open(name); r.onsuccess = () => y(r.result); r.onerror = n; }); for (const s of db.objectStoreNames) n[`${name} ${s}`] = await new Promise((y) => { const r = db.transaction(s).objectStore(s).count(); r.onsuccess = () => y(r.result); }); db.close(); } return {keys: Object.keys(localStorage), n}"); print('      left', left)
    assert not any(left['n'].values()) and not left['keys'], left
    go('library'); time.sleep(1); assert 'lease' not in find('#view-library').text; assert 'Hello from' not in find('#chat-list').text


PARTS = [facts, nearby, question, library, game, seal, again, links, share, twice, web, second, place, middle, forget]
if only: PARTS = [f for f in PARTS if f.__name__ in only]

try:
    time.sleep(2)
    start()
    for f in PARTS:
        try: f(); print('ok   ', f.__name__)
        except Exception as e:
            bad += 1; print('FAIL ', f.__name__, str(e)[:700]); picture('failed-' + f.__name__)
            if d is None: start()
finally:
    try: d.quit()
    except Exception: pass
    for h in helpers: h.kill()
    shutil.rmtree(HOME, ignore_errors=True)
sys.exit(bool(bad))
