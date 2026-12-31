"""The film about Seal: the real app in Chromium, with captions. 1920x1080, 30 pictures a second, no sound.

    sh build.sh && python3 contracts/film/film.py seal-demo.mp4          everything on the test chain of chain.mjs
    python3 contracts/film/film.py stills/ --stills                      one picture for every caption, to look at first
    python3 contracts/film/film.py seal-demo.mp4 --keep                  again from the pictures of the last time

Once the contract is on X Layer:
    python3 contracts/film/film.py seal-demo.mp4 --real FOLDER

FOLDER holds one file and its seal, recorded on X Layer from your own browser. The friend, the changed letter and the check of both
signatures then ask X Layer itself and lose the words "Recorded on a test chain". What needs a wallet to say yes, recording and ending
a key, stays on the test chain and keeps the words: this script never holds a wallet.

KABTO_CHAIN=8545 uses a test chain that runs already. KABTO_REAL=http://… lets --real ask that address, to try it out; the words stay.
Needs Playwright, ffmpeg and the packages in contracts/README.md (KABTO_MODULES names their folder)."""
import argparse, functools, http.server, json, os, pathlib, re, shutil, socket, subprocess, sys, tempfile, threading, time, urllib.request
from playwright.sync_api import sync_playwright, expect

HERE = pathlib.Path(__file__).resolve().parent
REPO, DIST = HERE.parent.parent, HERE.parent.parent / 'dist'
a = argparse.ArgumentParser(); a.add_argument('out'); a.add_argument('--stills', action='store_true'); a.add_argument('--keep', action='store_true'); a.add_argument('--real', metavar='FOLDER'); a.add_argument('--only', help='scenes to draw, for example 3,4')
opt = a.parse_args(); out = pathlib.Path(opt.out).resolve()
WORK = pathlib.Path(os.environ.get('KABTO_FILM', tempfile.gettempdir() + '/kabto-film')); CAP = WORK / 'app'
FPS, SIZE, SHAPE = 30, (1200, 760), 1600 / 740

# ---------- the app, and what happens in it ----------
scenes = []   # [{name, shots: [{img, n, cam, hand, press, cap, test, text, card}]}]
class Film:
    """Takes pictures of the app. Where the camera looks, where the pointer is and what the caption says stays until it is changed."""
    def __init__(self): self.n, self.cam, self.hand, self.cap, self.test, self.page = 0, None, None, '', False, None
    def scene(self, name, test=False): scenes.append({'name': name, 'shots': []}); self.test, self.hand, self.cam = test, None, None
    def card(self, title, line, seconds): scenes[-1]['shots'].append({'card': [title, line], 'n': int(seconds * FPS)})
    def text(self, rows, seconds): scenes[-1]['shots'].append({**scenes[-1]['shots'][-1], 'text': rows, 'cap': self.cap, 'test': self.test, 'hand': None, 'press': False, 'n': int(seconds * FPS)}) if scenes[-1]['shots'] else self.shot(seconds, text=rows)
    def shot(self, seconds, press=False, **more):
        self.n += 1; img = CAP / f'{self.n:04}.jpg'
        self.page.screenshot(path=img, type='jpeg', quality=93, animations='disabled', caret='initial')
        scenes[-1]['shots'].append({'img': img.name, 'n': max(1, round(seconds * FPS)), 'cam': self.cam or [0, 0, SIZE[0], SIZE[0] / SHAPE], 'hand': self.hand, 'press': press, 'cap': self.cap, 'test': self.test, **more})
    def look(self, where, wide=900, up=0.5, column=None):
        """Turns the camera to an element: `up` says how high in the picture its middle is. `column` is what stands in the middle from left to right."""
        b = where.bounding_box(); c = (column or where).bounding_box(); w = max(wide, min(SIZE[0], c['width'] + 80)); h = w / SHAPE
        x, y = c['x'] + c['width'] / 2 - w / 2, b['y'] + b['height'] / 2 - h * up
        self.cam = [max(0, min(SIZE[0] - w, x)), max(0, min(SIZE[1] - h, y)), w, h]
    def go(self, where, dx=0.5):
        b = where.bounding_box(); self.hand = [b['x'] + b['width'] * dx, b['y'] + b['height'] * 0.6]
    def click(self, where, wait=0.9, act=None):
        self.go(where); self.shot(wait); self.shot(0.3, press=True); (act or where.click)()
    def type(self, where, words, each=2):
        where.click()
        for i in range(0, len(words), each): where.press_sequentially(words[i:i + each]); self.shot(each * 0.045)

# The clock of the page can be held, so that a game runs evenly however slow this computer is. Between two pictures of the film
# the rules of the game go on and nothing is drawn.
CLOCK = """(()=>{const now=performance.now.bind(performance),raf=requestAnimationFrame.bind(window),stop=cancelAnimationFrame.bind(window);let at=null,q=new Map(),id=1e6;
performance.now=()=>at??now();window.requestAnimationFrame=(f)=>{if(at===null)return raf(f);q.set(++id,f);return id};window.cancelAnimationFrame=(i)=>{if(!q.delete(i))stop(i)};
let draws=true;for(const n of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){const was=WebGL2RenderingContext.prototype[n];WebGL2RenderingContext.prototype[n]=function(...a){if(draws)was.apply(this,a)}}
window.film={hold(){at=now()},step(ms){at+=ms;const l=[...q.values()];q.clear();for(const f of l)f(at)},run(n){for(let i=1;i<=n;i++){draws=i===n;this.step(1000/60)}draws=true}}})()"""
# The stand-in for a wallet, as in app_test.py. Only the test chain takes its word.
WALLET = """(()=>{const me='0x'+'ab'.repeat(20);let chain='0xc4';const provider={request:async({method,params})=>{if(method==='eth_requestAccounts')return [me];if(method==='eth_chainId')return chain;if(method==='wallet_switchEthereumChain'){chain=params[0].chainId;return null}
if(method==='eth_sendTransaction'){const r=await fetch('https://rpc.xlayer.tech',{method:'POST',body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});return (await r.json()).result}throw new Error(method)}};
addEventListener('eip6963:requestProvider',()=>dispatchEvent(new CustomEvent('eip6963:announceProvider',{detail:{info:{uuid:'t',name:'Test wallet'},provider}})))})()"""

def capture():
    shutil.rmtree(CAP, ignore_errors=True); CAP.mkdir(parents=True); (WORK / 'files').mkdir(exist_ok=True)
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(('localhost', 0), functools.partial(H, directory=DIST)); threading.Thread(target=srv.serve_forever, daemon=True).start(); APP = f'http://localhost:{srv.server_port}/app/'
    with socket.socket() as s: s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]
    if os.environ.get('KABTO_CHAIN'): port = int(os.environ['KABTO_CHAIN']) # a test chain that is running already
    chain = subprocess.Popen(['node', HERE.parent / 'chain.mjs', str(port)], stdout=subprocess.PIPE, text=True) if not os.environ.get('KABTO_CHAIN') else None
    if chain: assert 'where the app looks for it' in chain.stdout.readline()
    direct = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    def rpc(route, to=None): route.fulfill(body=direct.open(urllib.request.Request(to or f'http://127.0.0.1:{port}', data=route.request.post_data.encode()), timeout=60).read(), content_type='application/json')
    f, PASS = Film(), 'four small green boats'
    try:
        with sync_playwright() as pw:
            b = pw.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
            def person(real=False, wallet=False):
                c = b.new_context(viewport={'width': SIZE[0], 'height': SIZE[1]}, device_scale_factor=2, accept_downloads=True, service_workers='block', reduced_motion='reduce', timezone_id='UTC')
                other = os.environ.get('KABTO_REAL')
                if not real or other: c.route(re.compile(r'https://(rpc\.xlayer\.tech|xlayerrpc\.okx\.com)/?'), (lambda route: rpc(route, other)) if real else (lambda route: rpc(route)))
                p = c.new_page(); p.set_default_timeout(60000); p.add_init_script(CLOCK)
                if wallet: p.add_init_script(WALLET)
                return p
            def save(p, act, name=None):
                with p.expect_download() as d: act()
                to = WORK / 'files' / (name or d.value.suggested_filename); d.value.save_as(to); return to
            # Before the film: Ana has a key, made on a screen of its own.
            ana = person(wallet=True); ana.goto(APP + '#v=seal'); ana.get_by_role('button', name='Make a key').click(); ana.fill('#pass-1', PASS); ana.fill('#pass-2', PASS); ana.get_by_role('button', name='Make the key').click()
            backup = save(ana, lambda: ana.get_by_role('button', name='Save the file').click()); ana.get_by_role('button', name='I have the file').click(); expect(ana.locator('dialog')).to_have_count(0); ana.wait_for_timeout(300)

            f.scene('title'); f.card('Who made this file?\nDid anyone change it?', '', 4)

            f.scene('game'); f.page = ana; f.cap = 'Make a game from one sentence.'
            ana.evaluate('film.hold()'); ana.click('[data-go=game]'); box = ana.locator('#game-input'); box.wait_for(); stage = ana.locator('.game-wrap')
            def skip(seconds): ana.evaluate('(n) => film.run(n)', round(seconds * 60)) # 60 steps a second: a slower clock would make the game save on its shadows
            def run(n, each=2, **k):
                for _ in range(n): skip(each / FPS); f.shot(each / FPS, **k)
            expect(ana.locator('.game-busy')).to_be_hidden(timeout=120000); run(1); f.look(box, 1000, 0.62); f.go(box, 0.2); f.shot(1.2); f.type(box, 'A race with pandas in the snow'); f.click(ana.get_by_role('button', name='Make it', exact=True), 0.5)
            expect(ana.locator('.game-busy')).to_be_hidden(timeout=120000); f.hand = None; f.look(stage, 1064); run(26); f.click(ana.locator('.play-go'), 0.5); f.hand = None; skip(3.2); [(run(n), ana.keyboard.down('ArrowLeft'), run(left), ana.keyboard.up('ArrowLeft')) for n, left in ((18, 4), (14, 3))]; run(21)
            f.cap = 'Then seal it, in the same place.'; more = ana.locator('.scene-bar').get_by_role('button', name=re.compile('Save|Share')); game = save(ana, lambda: (more.click(), ana.locator('.menu-item', has_text=re.compile('file|page', re.I)).first.click())); print('the game:', game.name, flush=True)
            f.look(more, 1000, 0.66, ana.locator('.scene-under')); f.click(more, 1); f.click(ana.locator('.menu-item', has_text='Seal it'), 1)

            f.scene('seal'); f.cap = 'Your key signs it. The file stays on your device.'
            form = ana.locator('#seal-form'); form.wait_for(); ana.wait_for_timeout(400); by = ana.locator('#seal-by'); f.look(by, 900, 0.45, form); f.shot(1.2); f.go(by, 0.3); f.type(by, 'Ana', 1); f.shot(0.4)
            sign = form.get_by_role('button', name='Seal it'); sign.scroll_into_view_if_needed(); f.look(sign, 900, 0.6, form); f.click(sign, 1.2); card = ana.locator('#sealed .seal-card'); card.wait_for(); f.hand = None; f.look(card, 900); f.shot(2.4)
            seal = save(ana, lambda: ana.locator('#sealed').get_by_role('button', name='Save the seal').click())

            f.scene('record', test=True); f.cap = 'X Layer keeps the time. Your wallet asks you first.'
            ana.evaluate("document.querySelector('#toast').replaceChildren()"); rec = ana.locator('#sealed').get_by_role('button', name='Record it on X Layer'); f.look(card, 900); f.click(rec, 1.6); said = ana.locator('#sealed .where'); expect(said).to_contain_text('On record since'); f.hand = None; f.look(card, 900); f.shot(3)
            ana.evaluate("()=>{window.copied='';Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async(t)=>{window.copied=t}}})}")
            ana.locator('#sealed').get_by_role('button', name='Link to check it').click(); ana.locator('.menu-item', has_text='Copy the link').click(); ana.wait_for_function('window.copied'); link = ana.evaluate('window.copied').split('#')[1]

            real = bool(opt.real)
            if real: # the file and the seal that the owner recorded: the page then asks X Layer, not the test chain
                there = [x for x in pathlib.Path(opt.real).iterdir() if x.is_file() and not x.name.startswith('.')]; seal = next(x for x in there if x.name.endswith('.seal.json')); game = next(x for x in there if x != seal)
            eve = person(real); label = not real or bool(os.environ.get('KABTO_REAL')) # another address is not X Layer, so the words stay
            def check(files):
                eve.set_input_files('#seal-check', files); expect(eve.locator('.seal-card h3')).to_be_visible(); expect(eve.locator('.seal-facts .state.wait')).to_have_count(0); eve.wait_for_timeout(200)
            f.scene('friend', test=label); f.page = eve; f.cap = 'A friend opens the link and chooses the file.' if not real else 'A friend chooses the file and its seal.'
            eve.goto(APP + 'check.html' + ('' if real else '#' + link)); pick = eve.locator('#seal-check'); pick.wait_for(); eve.wait_for_timeout(300); f.look(eve.locator('h1'), 900, 0.2); f.go(pick, 0.08); f.shot(1.8); f.shot(0.3, press=True)
            check(game if not real else [game, seal]); f.hand = None; f.cap = 'Unchanged, and X Layer says yes too.'; f.look(eve.locator('.seal-facts'), 900); f.shot(4)

            f.scene('letter', test=label); f.cap = 'Now one letter changes.'
            raw = game.read_bytes(); m = re.search(rb'<title>([^<]+)</title>', raw); at = m.start(1) if m else next(i for i, c in enumerate(raw) if 97 <= (c | 32) <= 122)
            word = m[1].decode() if m else raw[at:at + 30].decode('utf-8', 'replace'); i = next((k for k in range(len(word) - 1, -1, -1) if word[k] in 'aeiou'), 0); new = 'o' if word[i] != 'o' else 'a'
            place = at + len(word[:i].encode()); bad = WORK / 'files' / 'changed' / game.name; bad.parent.mkdir(exist_ok=True); bad.write_bytes(raw[:place] + new.encode() + raw[place + 1:]); assert sum(x != y for x, y in zip(raw, bad.read_bytes())) == 1 and len(raw) == bad.stat().st_size
            f.text([['In the file that was sealed', word[:i], word[i], word[i + 1:]], ['In the file that arrived', word[:i], new, word[i + 1:]]], 3.6)
            check(bad if not real else [bad, seal]); f.cap = 'The check says so.'; f.look(eve.locator('.seal-facts'), 900); f.shot(3.6)

            f.scene('both', test=label); f.cap = 'X Layer checks both post-quantum signatures itself.'
            eve.goto(APP + 'xlayer.html'); facts = eve.locator('.seal-facts'); rows = facts.locator('.fact'); expect(rows).to_have_count(6); f.look(facts, 900); f.shot(1.2)
            for _ in range(200):
                now = facts.locator('.state.wait').count()
                if now != getattr(f, 'was', None): f.was = now; f.look(facts, 900); f.shot(0.7)
                if not now: break
                eve.wait_for_timeout(60)
            expect(rows.nth(1).locator('.state.ok')).to_be_visible(); expect(rows.nth(3).locator('.state.ok')).to_be_visible(); f.look(facts, 900); f.shot(2.4); f.cap = 'With one bit changed, it says no.'; f.go(rows.nth(2).locator('dt'), 0.9); f.shot(2.8)

            f.scene('stolen', test=True); f.page = ana; f.cap = 'A stolen key? The second key ends it.'
            end = ana.locator('#seal-key').get_by_role('button', name='End this key'); end.scroll_into_view_if_needed(); f.look(end, 900, 0.7, ana.locator('#seal-key')); f.click(end, 1.6); sheet = ana.locator('dialog'); sheet.wait_for(); ana.wait_for_timeout(300); f.look(sheet.locator('h2'), 900, 0.2, sheet); f.hand = None; f.shot(1.8)
            ana.set_input_files('#backup-file', backup); f.shot(0.8); pw_box = ana.locator('#backup-pass'); f.go(pw_box, 0.4); f.look(pw_box, 900, 0.5, sheet); f.type(pw_box, PASS, 3); yes = sheet.get_by_role('button', name='End the key'); f.look(yes, 900, 0.7, sheet); f.click(yes, 0.9)
            done = ana.locator('#toast'); expect(done).to_contain_text('The key has ended', timeout=90000); f.hand = None; todo = ana.locator('#seal-todo'); expect(todo).to_contain_text('Your key ended on')
            late = WORK / 'files' / 'from-the-thief.html'; late.write_text('<h1>A game of the thief</h1>'); ana.set_input_files('#seal-what', late); ana.get_by_role('button', name='Seal it').last.click(); expect(ana.locator('#sealed h3')).to_contain_text('from-the-thief'); late_seal = save(ana, lambda: ana.locator('#sealed').get_by_role('button', name='Save the seal').click())
            ana.evaluate("document.querySelector('#toast').replaceChildren()"); todo.scroll_into_view_if_needed(); ana.evaluate("document.querySelector('#view-seal .page').parentElement.scrollTo(0,0)"); f.look(todo, 900, 0.3); f.shot(2.6)
            eve = person(); f.page = eve; eve.goto(APP + 'check.html'); eve.locator('#seal-check').wait_for(); check([late, late_seal]); expect(eve.locator('.seal-card h3')).to_have_text('The seal came after the end of this maker'); f.cap = 'What the thief signs after that does not count.'; f.look(eve.locator('.seal-facts'), 900); f.shot(4)

            f.scene('end'); f.card('Kabto Seal', 'Free. No account. Checking needs no wallet.\nwww.kabto.cloud/app/#v=seal', 5.5)
            b.close()
    finally:
        if chain: chain.terminate()
    (WORK / 'film.json').write_text(json.dumps(scenes, indent=1))

# ---------- every picture of the film ----------
soft = lambda t: (lambda x: x * x * (3 - 2 * x))(max(0, min(1, t)))
def frames(shots):
    """The states of one scene, one after the other: the camera and the pointer glide, captions and pictures fade."""
    cam = hand = cap = under = None; since = 99; total, done = sum(s['n'] for s in shots), 0
    for s in shots:
        if 'card' in s:
            for i in range(s['n']): yield {'card': s['card'], 'logo': soft(i / 15), 'one': soft((i - 8) / 15), 'two': soft((i - 22) / 15)}
            continue
        c0, h0 = cam or s['cam'], hand or s['hand']; turn = max(1, min(27, s['n'])); fresh = s['cap'] != cap
        if fresh: since = 0
        jump = under is not None and s['img'] != under and s['n'] > 6 # short shots follow each other: no fade between them
        for i in range(s['n']):
            t = soft((i + 1) / turn); now = [x + (y - x) * t for x, y in zip(c0, s['cam'])]; to = soft((i + 1) / max(1, min(20, s['n'])))
            yield {'img': s['img'], 'under': under or s['img'], 'mix': soft((i + 1) / 7) if jump else 1, 'cam': [round(x, 2) for x in now], 'size': SIZE, 'hand': [round(x + (y - x) * to, 1) for x, y in zip(h0, s['hand'])] if s['hand'] else None,
                   'press': round((i + 1) / s['n'], 2) if s['press'] else 0, 'cap': s['cap'], 'capOn': round(soft(since / 12), 3), 'test': s['test'], 'text': s.get('text'), 'two': soft((i - 24) / 12)}
            since += 1
        cam, cap, under = s['cam'], s['cap'], None if s.get('text') else s['img']; hand = s['hand'] # after a card with text nothing older shines through

def draw():
    all_ = json.loads((WORK / 'film.json').read_text()); only = {int(x) for x in opt.only.split(',')} if opt.only else None; parts = []
    if opt.stills: out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--allow-file-access-from-files']); p = b.new_page(viewport={'width': 1920, 'height': 1080}); p.goto((HERE / 'stage.html').as_uri()); p.evaluate("Promise.all([document.fonts.load('500 56px Geist'), document.fonts.load('600 104px Geist'), ...[...document.images].filter(i=>i.getAttribute('src')).map(i=>i.decode())])")
        def take(s, to=None):
            if 'img' in s: s = {**s, 'img': (CAP / s['img']).as_uri(), 'under': (CAP / s['under']).as_uri()}
            p.evaluate('(s) => put(s)', s); return p.screenshot(type='jpeg', quality=95, path=to)
        for k, sc in enumerate(all_, 1):
            if only and k not in only: continue
            states = list(frames(sc['shots']))
            if opt.stills: # the last picture of every caption, and of every shot that stays a while
                at, last = 0, None
                for s in sc['shots']:
                    at += s['n']
                    if s['n'] >= 24: take(states[at - 1], out / f'{k}-{sc["name"]}-{at:04}.jpg')
                print(sc['name'], round(len(states) / FPS, 1), 's', flush=True); continue
            part = WORK / f'{k:02}-{sc["name"]}.mp4'; parts.append(part)
            ff = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'image2pipe', '-framerate', str(FPS), '-c:v', 'mjpeg', '-i', '-', '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709:flags=bicubic+accurate_rnd+full_chroma_int+full_chroma_inp,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-threads', '2', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-video_track_timescale', '30000', str(part)], stdin=subprocess.PIPE)
            was = pic = None; drawn = 0; t = time.time()
            for s in states:
                if s != was: pic = take(s); was = s; drawn += 1
                ff.stdin.write(pic)
            ff.stdin.close(); assert ff.wait() == 0; print(f'{sc["name"]}: {len(states) / FPS:.1f} s, {drawn} pictures drawn in {time.time() - t:.0f} s', flush=True)
        b.close()
    if opt.stills or only: return
    (WORK / 'parts.txt').write_text(''.join(f"file '{x}'\n" for x in parts)); out.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', WORK / 'parts.txt', '-c', 'copy', '-movflags', '+faststart', out], check=True); print(out)

if not opt.keep: capture()
draw()
