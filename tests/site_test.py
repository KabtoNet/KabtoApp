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
FEES, WALLET, DEAD, KABTO = '0x8ccbc7287025de1f7ed11ab4767b58195a8e01a0', '0x02e87cb5af4082696f67d7b41cb24d97cd6a8595', '0x000000000000000000000000000000000000dead', '0xa965a7468286dd7914bb5068f7092a973ca17777'
def chain(p, burned=30_000_000, ours=0, fees=5.5, moves=(), sent=(), old=True, most=100, copy=None): # a stand-in for the X Layer server. moves: (block, from, to, how many), sent: (block, to, OKB, data)
    p.route('**/burns.json', lambda r: r.fulfill(json=copy or {})); state = {'moves': list(moves), 'burned': burned, 'head': 80_000_000, 'asked': [], 'down': False, 'posts': 0, 'most': 0}; t = lambda b: 1798694541 + (b - 79_925_505); pad = lambda a: '0x' + a[2:].rjust(64, '0')
    def answer(r):
        if state['down']: r.abort(); return
        q = json.loads(r.request.post_data); state['posts'] += 1; state['most'] = max(state['most'], len(q) if isinstance(q, list) else 1)
        r.fulfill(json=[one(x) for x in q] if isinstance(q, list) else one(q), headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*'})
    def one(q):
        m, a = q['method'], q['params']; state['asked'].append(m); d = a[0].get('data', '') if m == 'eth_call' else ''; v = None
        if m == 'eth_getLogs':
            f = a[0]; lo, hi = int(f['fromBlock'], 16), int(f['toBlock'], 16); fits = lambda want, x: want is None or x in (want if isinstance(want, list) else [want])
            if hi - lo < most: v = [{'address': KABTO, 'topics': [f['topics'][0], pad(x), pad(y)], 'data': '0x' + hex(n * 10**18)[2:].rjust(64, '0'), 'blockNumber': hex(b), 'transactionHash': '0x' + f'{b:064x}', 'logIndex': '0x1'} for b, x, y, n in state['moves'] if lo <= b <= hi and fits(f['topics'][1], pad(x)) and (len(f['topics']) < 3 or fits(f['topics'][2], pad(y)))]
        elif m == 'eth_getBlockByNumber':
            b = int(a[0], 16); v = {'timestamp': hex(t(b)), 'transactions': [{'hash': '0x' + f'{x:064x}', 'from': WALLET, 'to': y, 'value': hex(int(n * 10**18)), 'input': z} for x, y, n, z in sent if x == b] if a[1] else []}
        elif m == 'eth_getTransactionCount': v = hex(5 + sum(1 for x in sent if a[1] == 'latest' or x[0] <= int(a[1], 16))) if old or a[1] == 'latest' else None
        elif m == 'eth_getTransactionReceipt': v = {'logs': []}
        else: v = hex(196 if m == 'eth_chainId' else state['head'] if m == 'eth_blockNumber' else 268 * 10**17 if m == 'eth_getBalance' else 10**27 if d == '0x18160ddd' else int(fees * 10**18) if d == '0x209d2b04' else state['burned'] * 10**18 if d.endswith('dead') else ours * 10**18)
        return {'jsonrpc': '2.0', 'id': q['id'], **({'result': v} if v is not None else {'error': {'code': -32000, 'message': 'no'}})}
    for u in ('https://rpc.xlayer.tech/**', 'https://xlayerrpc.okx.com/**'): p.route(u, answer)
    return state
def t_token_numbers(p): # fresh from the chain, and without the chain the last check with its date
    chain(p); p.goto(URL + '/token.html'); now = p.locator('.token-now'); expect(now).to_contain_text('at block 80,000,000'); expect(p.locator('[data-now=burned]')).to_have_text('30,000,000'); expect(p.locator('[data-now=left]')).to_have_text('970,000,000'); expect(p.locator('[data-now=share]')).to_contain_text('3.00%'); expect(p.locator('[data-now=fees]')).to_have_text('5.5 OKB'); expect(p.locator('[data-now=squares]')).to_have_text('30')
    for w in (1280, 1000, 768, 360, 320): p.set_viewport_size({'width': w, 'height': 800}); p.wait_for_timeout(150); assert wide(p) <= w, (w, wide(p)); now.screenshot(path=str(SHOTS / f'site-token-numbers-{w}.png'))
    for u in ('https://rpc.xlayer.tech/**', 'https://xlayerrpc.okx.com/**'): p.unroute(u); p.route(u, lambda r: r.abort())
    p.reload(); p.wait_for_timeout(400); expect(now).to_contain_text('As they were on 31 December 2026'); expect(p.locator('[data-now=burned]')).to_have_text('24,146,562'); assert 'NaN' not in now.inner_text()
    rows = [int(n.replace(',', '')) for n in p.locator('.token-lists > div:first-child td:nth-child(3)').all_inner_texts()]; assert sum(rows) == 24_146_562, rows
def t_token_lists(p): # every burn and what the wallet did, read live: newest first, no double, no hole, and what happens now lights up
    pool = '0x2f145f6d38016d762b1f9b50325905330fa83e44'; burns = [(79_930_000 + i * 3000, FEES, DEAD, 1000 + i) for i in range(9)]; total = 24_146_562 + sum(b[3] for b in burns)
    c = chain(p, burned=total, moves=[*burns, (79_970_000, pool, WALLET, 10_000_000), (79_925_505, FEES, DEAD, 2_021_994)], sent=[(79_940_000, '0x2f9d654c82d59c041d2d51049933100b12747b1c', 0, '0xabcd'), (79_970_000, pool, 1, '0x12'), (79_980_000, '0x' + '77' * 20, 1.5, '0x')])
    p.goto(URL + '/token.html'); b, w = p.locator('[data-list=burns]'), p.locator('[data-list=wallet]'); expect(b).to_contain_text('All 14 burns, newest first. Together they are the number above.', timeout=60_000); assert c['posts'] < 160 and c['most'] == 10, c; rows = b.locator('tbody tr:visible'); expect(rows).to_have_count(7); expect(rows.first).to_contain_text('1,008'); expect(rows.first).to_contain_text('From the fees')
    assert rows.first.locator('time').get_attribute('datetime') == '2026-12-31T13:17:16.000Z', rows.first.locator('time').get_attribute('datetime')
    expect(w).to_contain_text('has sent 8 transactions in all.'); said = w.locator('tbody tr:visible').all_inner_texts(); assert 'Sent 1.5 OKB to 0x7777' in said[0] and 'Bought\t' in said[1] and '+10,000,000' in said[1] and 'Recorded a seal' in said[2] and 'Recorded the first seal' in said[3], said
    p.locator('.token-lists').scroll_into_view_if_needed(); p.wait_for_timeout(200); p.locator('.token-now').screenshot(path=str(SHOTS / 'site-token-lists.png')); b.get_by_role('button', name='Show all 14').click(); expect(b.locator('tbody tr:visible')).to_have_count(14); assert p.evaluate("document.activeElement.textContent") == 'See it'; expect(b.locator('tbody')).not_to_contain_text('Not read')
    for v in (1280, 768, 360): p.set_viewport_size({'width': v, 'height': 800}); p.wait_for_timeout(100); assert wide(p) <= v, v
    c['asked'].clear(); c['moves'].append((80_000_010, '0x' + '99' * 20, DEAD, 500)); c['burned'] += 500; c['head'] += 20; expect(b.locator('tbody tr').first).to_contain_text('By 0x9999', timeout=25_000); assert b.locator('tr.is-new').count() == 1; assert c['asked'].count('eth_getLogs') <= 6, c['asked']
    p.reload(); expect(b).to_contain_text('All 15 burns'); assert c['asked'].count('eth_getLogs') <= 10, 'a second visit reads everything again'
def t_token_copy(p): # burns.json of the site: a first visit reads only what is newer, and a copy that is wrong is found and read again
    burns = [(79_930_000 + i * 3000, FEES, DEAD, 1000 + i) for i in range(9)]; total = 24_146_562 + sum(b[3] for b in burns); t = lambda b: (1798694541 + (b - 79_925_505)) * 1000
    copy = lambda more=0: {'token': KABTO, 'to': 79_995_000, 'low': 79_925_506, 'rows': [['0x' + f'{b:064x}', 1, b, x, y, str((n + more) * 10**18), t(b)] for b, x, y, n in reversed(burns)]}
    c = chain(p, burned=total + 7, moves=[*burns, (79_999_000, FEES, DEAD, 7)], copy=copy()); p.add_init_script("window.seen=[];addEventListener('DOMContentLoaded',()=>new MutationObserver(()=>seen.push(document.querySelector('[data-now=burns-line]').textContent)).observe(document.querySelector('[data-now=burns-line]'),{childList:true}))")
    p.goto(URL + '/token.html'); b = p.locator('[data-list=burns]'); expect(b).to_contain_text('All 15 burns, newest first. Together they are the number above.', timeout=10_000); assert c['asked'].count('eth_getLogs') <= 60, c['asked'].count('eth_getLogs')
    said = p.evaluate('seen'); assert 'Reading the newest from X Layer' in said[0] and not any('differs' in s for s in said), said # while it reads, nothing is said to be wrong
    assert b.locator('tr.is-new').count() == 0
    p.evaluate('localStorage.clear()'); p.unroute('**/burns.json'); p.route('**/burns.json', lambda r: r.fulfill(json=copy(5))); p.reload(); expect(b).to_contain_text('differs by 45', timeout=15_000); expect(b).to_contain_text('Together they are the number above', timeout=90_000)
def t_token_lists_wrong(p): # small steps, a server without old blocks, a number that does not fit, and silence
    c = chain(p, burned=24_146_562 + 5_000, moves=[(79_990_000, FEES, DEAD, 1_000)], sent=[(79_980_000, WALLET, 0, '0x')], old=False, most=2000); p.goto(URL + '/token.html'); b, w = p.locator('[data-list=burns]'), p.locator('[data-list=wallet]')
    expect(b).to_contain_text('The number above differs by 4,000 from this list.', timeout=60_000); expect(w).to_contain_text('could not be read here'); p.evaluate("localStorage.setItem('kabto.token.moves','{\"token\":1}')"); c['down'] = True; p.reload(); p.wait_for_timeout(600); expect(b.locator('tbody tr')).to_have_count(5); assert 'NaN' not in p.locator('.token-now').inner_text()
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
    p.goto(URL); expect(p.locator('.top-get')).to_have_attribute('href', 'https://github.com/KabtoNet/KabtoApp/releases/latest'); p.goto(URL + '/download.html'); expect(p.locator('#systems li')).to_have_count(3); expect(p.locator('#systems')).to_contain_text('The link to the file did not load'); expect(p.locator('#terminal')).to_be_hidden()
    out['v'] = {'tag_name': 'v9.9.9', 'assets': [{'name': n, 'size': 5e7} for n in ('Kabto-windows-x64-setup.exe', 'Kabto-macos-universal.dmg', 'Kabto-linux-x64.AppImage', 'Kabto-linux-x64.deb', 'Kabto-command-linux-x64.tar.gz')]}
    p.reload(); expect(p.locator('#systems .files a')).to_have_count(4); expect(p.locator('#systems a').first).to_have_attribute('href', re.compile('/releases/latest/download/Kabto-windows-x64-setup.exe$')); expect(p.locator('#terminal')).to_be_visible(); expect(p.locator('#systems')).not_to_contain_text('did not load')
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
