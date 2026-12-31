#!/usr/bin/env python3
"""The public site from dist/, in Chromium: python3 tests/site_test.py [part of a name]. GitHub is a stand-in, nothing leaves this computer."""
import json, pathlib, re, sys, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import expect, sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
CSP = next(h['value'] for r in json.loads((ROOT / 'vercel.json').read_text())['headers'] if r['source'] == '/((?!app/).*)' for h in r['headers'])
SHOTS = ROOT / 'tests/shots'
SHOTS.mkdir(parents=True, exist_ok=True)


class Site(SimpleHTTPRequestHandler):
    def __init__(s, *a): super().__init__(*a, directory=str(ROOT / 'dist'))
    def log_message(s, *a): pass
    def end_headers(s):
        if not s.path.startswith('/app/'): s.send_header('Content-Security-Policy', CSP)
        super().end_headers()
    def send_error(s, code, *a, **k): # as the host does it: 404.html at the address that was asked for
        data = (ROOT / 'dist/404.html').read_bytes()
        s.send_response(code); s.send_header('Content-Type', 'text/html'); s.send_header('Content-Length', str(len(data))); s.end_headers(); s.wfile.write(data)


server = ThreadingHTTPServer(('localhost', 0), Site); server.daemon_threads = True
threading.Thread(target=server.serve_forever, daemon=True).start()
URL = f'http://localhost:{server.server_port}'
SHIFT = "new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)window.moved=(window.moved||0)+e.value}).observe({type:'layout-shift',buffered:true})"
wide = lambda p: p.evaluate('document.documentElement.scrollWidth')


def walk(p):
    for _ in range(p.evaluate('Math.ceil(document.documentElement.scrollHeight / 600)')): p.mouse.wheel(0, 600); p.wait_for_timeout(120)


def t_first(p): # one click from the page to the question, waiting in the app
    p.goto(URL); expect(p.locator('h1')).to_be_in_viewport(ratio=1); expect(p.locator('#ask')).to_be_in_viewport(ratio=1); assert p.evaluate('window.moved||0') < .01
    p.fill('#ask-1', 'Why is the sky blue? & more #1'); p.keyboard.press('Enter'); p.wait_for_url('**/app/**'); expect(p.locator('#input')).to_have_value('Why is the sky blue? & more #1')
    p.goto(URL); p.click('#ask button'); p.wait_for_url('**/app/'); expect(p.locator('#input')).to_be_visible()
    p.goto(URL); p.locator('.chip').nth(1).click(); expect(p.locator('.play-go')).to_be_visible(timeout=60000) # a game, without a model
def t_light(p): # what is far down is not loaded at the start, and nothing jumps
    got = []; p.on('request', lambda r: got.append(r.url.removeprefix(URL))); p.goto(URL); p.wait_for_timeout(800); first = list(got)
    assert not [u for u in first if 'projects.json' in u or 'skills.json' in u], first; assert sum('.woff2' in u for u in first) == 1, first
    walk(p); p.wait_for_timeout(500); assert p.evaluate('window.moved||0') < .01, p.evaluate('window.moved'); assert any('projects.json' in u for u in got); assert not [u for u in got if not u.startswith('/') and not u.startswith('https://api.github.com/repos/')], got # GitHub is asked once, for the files of the release
    expect(p.locator('#results .row')).to_have_count(6); expect(p.locator('#skill-list a')).to_have_count(6)
def t_skills(p):
    p.goto(f'{URL}/#skills'); tabs = p.locator('#skill-list [role=tab]'); expect(tabs).to_have_count(6); tabs.first.focus(); p.keyboard.press('ArrowDown'); expect(tabs.nth(1)).to_have_attribute('aria-selected', 'true'); expect(p.locator('#skill-text h3')).to_have_text(tabs.nth(1).inner_text())
    expect(p.get_by_role('link', name=re.compile(r'^See all \d+ in the app'))).to_have_attribute('href', 'app/#v=skills')
def t_index(p):
    p.goto(URL); p.wait_for_timeout(300); p.keyboard.press('/'); expect(p.locator('#search')).to_be_focused(); p.keyboard.type('whisper'); expect(p.locator('#results .row-name').first).to_contain_text('isper'); p.locator('.row-main').first.click(); expect(p.locator('.row-panel')).to_be_visible(); assert 's=whisper' in p.url
    p.goto(f'{URL}/?s=ollama'); expect(p.locator('#results .row-name').first).to_have_text('Ollama'); expect(p.locator('#search')).to_be_in_viewport()
    p.fill('#search', 'zzzzqq'); expect(p.locator('#results')).to_contain_text('Nothing found'); p.fill('#search', 'x' * 50000); expect(p.locator('#results')).to_contain_text('Nothing found')
    p.route('**/projects.json', lambda r: r.abort()); p.goto(f'{URL}/#index'); expect(p.locator('#results')).to_contain_text('did not load')
def t_without_github(p): # no address of the code: no button, no icon, no request, no sentence that leads nowhere
    code = (ROOT / 'dist/settings.js').read_text(); p.route('**/settings.js', lambda r: r.fulfill(body=re.sub(r"GITHUB = '[^']*'", "GITHUB = ''", code), content_type='text/javascript'))
    p.goto(URL); walk(p); expect(p.locator('[data-until=files]')).to_be_visible(); expect(p.locator('[data-until=command]')).to_be_visible()
    for hidden in ('#terminal', '#unsigned', '#get-line', '[data-system]'): assert not [n for n in p.locator(hidden).all() if n.is_visible()], hidden
    assert p.locator('[aria-label=GitHub]').count() == 0; assert not [n.inner_text() for n in p.locator('a:visible, button:visible').all() if not (n.inner_text().strip() or n.get_attribute('aria-label'))]
def t_with_github(p): # the address is back: everything comes back
    code = (ROOT / 'dist/settings.js').read_text(); p.route('**/settings.js', lambda r: r.fulfill(body=re.sub(r"GITHUB = '[^']*'", "GITHUB = 'https://github.com/example/kabto'", code), content_type='text/javascript')); asked = []
    names = ['Kabto-windows-x64-setup.exe', 'Kabto-linux-x64.AppImage', 'Kabto-command-linux-x64']; files = [{'name': n, 'size': 9_400_000} for n in names]
    p.route('https://api.github.com/**', lambda r: (asked.append(r.request.url), r.fulfill(json={'tag_name': 'v0.2.0', 'assets': files}, headers={'access-control-allow-origin': '*'})))
    p.goto(URL); expect(p.locator('#get-line a').first).to_have_attribute('href', 'https://github.com/example/kabto/releases/latest/download/Kabto-linux-x64.AppImage'); assert asked == ['https://api.github.com/repos/example/kabto/releases/latest'], asked
    expect(p.locator('[data-until]:visible')).to_have_count(0); expect(p.locator('[data-system]:visible')).to_have_count(3); expect(p.locator('[data-system=windows] .files a')).to_contain_text('.exe'); expect(p.locator('[data-system=mac]')).to_contain_text('No file for this system yet')
    expect(p.locator('#terminal')).to_be_visible(); expect(p.locator('#line-sh')).to_have_text('curl -fsSL https://raw.githubusercontent.com/example/kabto/main/install.sh | sh'); expect(p.locator('#line-ps')).to_contain_text('example/kabto/main/install.ps1'); expect(p.locator('#unsigned a')).to_have_attribute('href', 'https://github.com/example/kabto/releases')
    expect(p.locator('header [aria-label=GitHub]')).to_be_visible(); expect(p.locator('footer [aria-label=GitHub]')).to_be_visible(); p.locator('#install').screenshot(path=str(SHOTS / 'site-install.png'))
    p.set_viewport_size({'width': 360, 'height': 740}); assert wide(p) <= 360; p.unroute('https://api.github.com/**'); p.route('https://api.github.com/**', lambda r: r.abort()); p.goto(URL); expect(p.locator('[data-until=files]')).to_be_visible(); expect(p.locator('#terminal')).to_be_hidden()
def chain(p, burned=30_000_000, ours=0, fees=5.5): # a stand-in for the X Layer server
    def answer(r):
        q = json.loads(r.request.post_data); d = q['params'][0].get('data', '') if q['params'] else ''; n = 196 if q['method'] == 'eth_chainId' else 80_000_000 if q['method'] == 'eth_blockNumber' else 10**27 if d == '0x18160ddd' else int(fees * 10**18) if d == '0x209d2b04' else burned * 10**18 if d.endswith('dead') else ours * 10**18
        r.fulfill(json={'jsonrpc': '2.0', 'id': q['id'], 'result': hex(n)}, headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*'})
    for u in ('https://rpc.xlayer.tech/**', 'https://xlayerrpc.okx.com/**'): p.route(u, answer)
def t_token_numbers(p): # fresh from the chain, and without the chain the last check with its date
    chain(p); p.goto(URL + '/token.html'); now = p.locator('.token-now'); expect(now).to_contain_text('at block 80,000,000'); expect(p.locator('[data-now=burned]')).to_have_text('30,000,000'); expect(p.locator('[data-now=left]')).to_have_text('970,000,000'); expect(p.locator('[data-now=share]')).to_contain_text('3.00%'); expect(p.locator('[data-now=fees]')).to_have_text('5.5 OKB'); expect(p.locator('[data-now=squares]')).to_have_text('30')
    for w in (1280, 1000, 768, 360, 320): p.set_viewport_size({'width': w, 'height': 800}); p.wait_for_timeout(150); assert wide(p) <= w, (w, wide(p)); now.screenshot(path=str(SHOTS / f'site-token-numbers-{w}.png'))
    for u in ('https://rpc.xlayer.tech/**', 'https://xlayerrpc.okx.com/**'): p.unroute(u); p.route(u, lambda r: r.abort())
    p.reload(); p.wait_for_timeout(400); expect(now).to_contain_text('As they were on 31 December 2026'); expect(p.locator('[data-now=burned]')).to_have_text('24,146,562'); assert 'NaN' not in now.inner_text()
    rows = [int(n.replace(',', '')) for n in p.locator('.token-lists > div:first-child td:nth-child(3)').all_inner_texts()]; assert sum(rows) == 24_146_562, rows
def t_rules(p): # no page asks for something that the security rules refuse
    chain(p)
    p.route('https://api.github.com/**', lambda r: r.fulfill(json={'tag_name': 'v0.0.0', 'assets': []}, headers={'access-control-allow-origin': '*'}))
    bad = []; p.on('console', lambda m: m.type == 'error' and bad.append((p.url, m.text[:160])))
    for f in sorted((ROOT / 'dist').glob('*.html')):
        if f.name not in ('404.html',): p.goto(f'{URL}/{f.name}'); p.wait_for_timeout(300)
    assert not bad, bad
    p.goto(URL + '/token.html'); w = p.evaluate("[...document.querySelectorAll('.token-bar i')].map(x=>x.getBoundingClientRect().width)"); assert abs(w[0] - 2 * w[1]) < 12 and abs(w[1] - w[2]) < 1, w
def t_download(p): # a file for each system once there is a release, and before it the way that works today
    out = {}; p.route('https://api.github.com/**', lambda r: r.fulfill(json=out.get('v', {}), status=200 if out else 404, headers={'access-control-allow-origin': '*'}))
    p.goto(URL); expect(p.locator('.top-get')).to_have_attribute('href', 'https://github.com/KabtoNet/KabtoApp/releases/latest'); p.goto(URL + '/download.html'); expect(p.locator('#systems li')).to_have_count(3); expect(p.locator('#systems')).to_contain_text('The file is being made'); expect(p.locator('#terminal')).to_be_hidden()
    out['v'] = {'tag_name': 'v9.9.9', 'assets': [{'name': n, 'size': 5e7} for n in ('Kabto-windows-x64-setup.exe', 'Kabto-macos-universal.dmg', 'Kabto-linux-x64.AppImage', 'Kabto-linux-x64.deb', 'Kabto-command-linux-x64.tar.gz')]}
    p.reload(); expect(p.locator('#systems .files a')).to_have_count(4); expect(p.locator('#systems a').first).to_have_attribute('href', re.compile('/releases/latest/download/Kabto-windows-x64-setup.exe$')); expect(p.locator('#terminal')).to_be_visible(); expect(p.locator('#systems')).not_to_contain_text('being made')
    expect(p.locator('#get-github')).to_have_attribute('href', re.compile('/releases/latest$'))
    for w in (1280, 1181, 1100, 1000, 920, 390, 320): p.set_viewport_size({'width': w, 'height': 800}); p.wait_for_timeout(150); assert wide(p) <= w and p.locator('.top-row').evaluate('o=>o.scrollWidth<=o.clientWidth'), w
LIVE = '0x' + 'ab' * 20
def live(p): # as on the day of the launch
    code = (ROOT / 'dist/settings.js').read_text(); assert "address: ''" in code or re.search(r"address: '0x[0-9a-fA-F]{40}'", code)
    code = re.sub(r"address: '[^']*'", f"address: '{LIVE}'", code); code = re.sub(r"page: '[^']*'", "page: 'https://flap.sh/xlayer/" + LIVE + "'", code)
    p.route('**/settings.js', lambda r: r.fulfill(body=code, content_type='text/javascript')); p.route('https://api.github.com/**', lambda r: r.abort()); chain(p)
def t_token_live(p): # the address, and one note until it is closed
    live(p); p.goto(URL + '/token.html'); expect(p.locator('[data-fill=address]')).to_have_text(LIVE); expect(p.get_by_text('Not launched yet.')).to_be_hidden(); expect(p.locator('[data-fill=page]')).to_have_attribute('href', re.compile('^https://flap.sh/')); expect(p.locator('[data-fill=pump]')).to_have_attribute('href', f'https://pump.fun/coin/{LIVE}'); expect(p.locator('#token-note')).to_have_count(0); p.screenshot(path=str(SHOTS / 'site-token-live.png'))
    p.goto(URL); note = p.locator('#token-note'); expect(note).to_be_visible(); expect(note).to_contain_text('$KABTO is live'); p.wait_for_timeout(500); p.screenshot(path=str(SHOTS / 'site-note.png'))
    p.goto(URL + '/app/'); expect(note).to_be_visible(); p.wait_for_timeout(500); p.screenshot(path=str(SHOTS / 'site-note-app.png')); note.get_by_role('button', name='Close').click(); expect(note).to_have_count(0); p.goto(URL); p.wait_for_timeout(600); expect(note).to_have_count(0)
def t_lost(p):
    r = p.goto(f'{URL}/docs/old/page/that-moved'); assert r.status == 404; expect(p.locator('h1')).to_have_text('This page does not exist'); assert p.evaluate("getComputedStyle(document.body).backgroundColor") == 'rgb(17, 15, 14)'; expect(p.locator('header [aria-label=X]')).to_be_visible(); p.screenshot(path=str(SHOTS / 'site-404.png'))
    p.locator('main').get_by_role('link', name=re.compile('^Docs')).click(); expect(p.locator('h1')).to_have_text('Start')
def t_phone(p):
    p.set_viewport_size({'width': 360, 'height': 740})
    for path in ('/', '/docs/', '/docs/models.html', '/docs/library.html', '/privacy.html', '/nothing/here'):
        p.goto(URL + path); p.wait_for_timeout(300); assert wide(p) <= 360, (path, wide(p)); p.click('.menu-btn'); expect(p.locator('#menu')).to_be_visible(); p.locator('#menu summary').click(); expect(p.locator('#menu .drop-box a').first).to_be_visible(); assert wide(p) <= 360; p.keyboard.press('Escape'); p.keyboard.press('Escape'); expect(p.locator('#menu')).to_be_hidden()
    p.goto(URL); expect(p.locator('#ask')).to_be_in_viewport(ratio=1); p.click('.menu-btn'); p.locator('#menu').get_by_role('link', name='Library', exact=True).first.click(); expect(p.locator('#menu')).to_be_hidden(); expect(p.locator('#library-title')).to_be_in_viewport()
def t_keyboard(p): # every stop is visible and has a name
    p.goto(URL); p.keyboard.press('Tab'); expect(p.locator('.skip')).to_be_focused(); expect(p.locator('.skip')).to_be_in_viewport(); n = 0
    for _ in range(140):
        p.keyboard.press('Tab')
        got = p.evaluate("""() => { const n = document.activeElement; if (n === document.body) return null; const b = n.getBoundingClientRect(), s = getComputedStyle(n), f = n.closest('.ask, .bar');
          return { name: (n.innerText || n.getAttribute('aria-label') || n.labels?.[0]?.textContent || '').trim(), seen: b.width > 0 && b.height > 0, ring: s.outlineStyle !== 'none' || !!f, html: n.outerHTML.slice(0, 90) } }""")
        if not got: break
        n += 1; assert got['name'] and got['seen'] and got['ring'], got
    assert n > 60, n
def t_still(b): # reduced motion
    c = b.new_context(reduced_motion='reduce', viewport={'width': 1280, 'height': 800}); p = c.new_page(); p.goto(URL); walk(p); assert p.evaluate("document.getAnimations().filter((a) => a.playState === 'running').length") == 0; c.close()
def t_no_script(b): # everything can be read, and nothing waits for a script
    c = b.new_context(java_script_enabled=False, viewport={'width': 1280, 'height': 800}); p = c.new_page(); p.goto(URL)
    for id in ('chat', 'library', 'answers', 'in-this-browser', 'on-your-computer', 'online', 'skill-panel', 'make', 'seal', 'teach', 'install', 'faq'): expect(p.locator(f'#{id}')).to_be_visible()
    assert 'The app needs JavaScript' in p.locator('body').inner_text(); expect(p.locator('#approve button').first).to_be_hidden(); expect(p.locator('.bar')).to_be_hidden(); expect(p.locator('#results')).to_be_hidden(); p.screenshot(path=str(SHOTS / 'site-no-script.png'), full_page=True)
    p.locator('.faq summary').first.click(); expect(p.locator('.faq p').first).to_be_visible(); p.goto(URL + '/docs/'); expect(p.locator('h1')).to_have_text('Start'); c.close()


bad, only = 0, sys.argv[1:]
with sync_playwright() as pw:
    b = pw.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    for name, fn in [(k[2:], v) for k, v in list(globals().items()) if k.startswith('t_')]:
        if only and not any(o in name for o in only): continue
        c = b.new_context(viewport={'width': 1280, 'height': 800}, service_workers='block'); p = c.new_page(); p.set_default_timeout(10000); p.add_init_script(SHIFT); errs = []
        p.on('pageerror', lambda e: errs.append(str(e))); p.on('console', lambda m: errs.append(m.text) if 'Content Security' in m.text else None)
        try: fn(b if name in ('still', 'no_script') else p); assert not errs, errs; print('ok   ', name)
        except Exception as e:
            bad += 1; print('FAIL ', name, '\n      ', str(e)[:700].replace('\n', '\n       '))
            if p.url != 'about:blank': p.screenshot(path=str(SHOTS / f'fail_site_{name}.png'))
        c.close()
    b.close()
print('FAILED' if bad else 'all passed', bad or ''); sys.exit(bool(bad))
