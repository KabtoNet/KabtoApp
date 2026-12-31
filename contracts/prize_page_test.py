"""The page of the prize, from end to end: prize.html in Chromium, KabtoPrize in a real EVM (chain.mjs), a stand-in for $KABTO and one for a wallet.
sh build.sh && KABTO_MODULES=folder/node_modules python3 contracts/prize_page_test.py [folder for pictures]
It starts two chains itself, on free ports. KABTO_PORTS=8645,8646 when two fresh ones (node contracts/chain.mjs PORT empty) run already.
Nobody can forge a signature: for the way of a winner the stand-in for the check of X Layer is told to say yes to one made up signature."""
import datetime, functools, http.server, json, os, pathlib, re, socket, subprocess, sys, threading, urllib.request
from playwright.sync_api import sync_playwright, expect
HERE = pathlib.Path(__file__).resolve().parent; ROOT, SHOTS = HERE.parent / 'dist', sys.argv[1] if len(sys.argv) > 1 else ''
CSP = next(h['value'] for r in json.loads((HERE.parent / 'vercel.json').read_text())['headers'] if r['source'].startswith('/app') for h in r['headers'] if h['key'] == 'Content-Security-Policy')
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header('Content-Security-Policy', CSP); super().end_headers()
srv = http.server.ThreadingHTTPServer(('localhost', 0), functools.partial(H, directory=ROOT)); threading.Thread(target=srv.serve_forever, daemon=True).start(); URL = f'http://localhost:{srv.server_port}/app/prize.html'
started = []
def free():
    with socket.socket() as s: s.bind(('127.0.0.1', 0)); return s.getsockname()[1]
def chain():
    port = free(); c = subprocess.Popen(['node', HERE / 'chain.mjs', str(port), 'empty'], stdout=subprocess.PIPE, text=True); started.append(c); first = c.stdout.readline(); assert 'ready' in first, first; return port
ONE, TWO = map(int, os.environ['KABTO_PORTS'].split(',')) if 'KABTO_PORTS' in os.environ else (chain(), chain())
opener = urllib.request.build_opener(urllib.request.ProxyHandler({})); mode = {'chain': 'on', 'port': ONE}; asked = []
def post(port, body): return opener.open(urllib.request.Request(f'http://127.0.0.1:{port}', data=body, headers={'content-type': 'application/json'}), timeout=60).read()
def tell(method, *params, port=None):
    r = json.loads(post(port or mode['port'], json.dumps({'jsonrpc': '2.0', 'id': 1, 'method': method, 'params': params}).encode())); assert 'result' in r, r; return r['result']
def rpc(route):
    q = json.loads(route.request.post_data); asked.append(q['method'])
    if mode['chain'] == 'off': route.abort(); return
    route.fulfill(body=post(mode['port'], route.request.post_data.encode()), content_type='application/json')
J = json.loads((ROOT / 'app/prize-contract.json').read_text()); PRIZE, SEL = J['address'], J['selectors']; call_js = (ROOT / 'app/js/prize-call.js').read_text(); TOKEN = re.search(r"TOKEN = '(0x\w{40})'", call_js)[1]; END = int(re.search(r'END = ([\d_]+)', call_js)[1].replace('_', '')); DEAD = '0x' + '0' * 36 + 'dead'
ME, PROXY, TEN = '0x' + 'ab' * 20, '0x4e59b44847b379578588920ca78fbf26c0b4956c', 10_000_000 * 10 ** 18
word = lambda a: a[2:].lower().rjust(64, '0')
held = lambda who: int(tell('eth_call', {'to': TOKEN, 'data': '0x70a08231' + word(who)}), 16)
def prize_there(): tell('eth_sendTransaction', {'from': '0x' + '11' * 20, 'to': PROXY, 'data': '0x' + '0' * 64 + J['bytecode'][2:]}); assert tell('eth_getCode', PRIZE) == J['deployed'], 'the contract is not where the page looks for it'
WALLET = re.search(r'WALLET = """(.*?)"""', (HERE / 'app_test.py').read_text(), re.S)[1].replace("'0x'+'ab'.repeat(20)", f"'{ME}'") # the same stand-in for a wallet
def ok(what): print('ok   ', what, flush=True)
BAD_LAYOUT = """()=>{const out=[],W=document.documentElement.clientWidth;if(document.documentElement.scrollWidth>W)out.push('scrolls sideways');
 for(const e of document.querySelectorAll('#prize *')){if(!e.checkVisibility()||e.closest('pre'))continue;const r=e.getBoundingClientRect();if(r.width&&(r.right>W+1||r.left<-1))out.push('sticks out: '+e.tagName+' '+e.className)}
 for(const h of document.querySelectorAll('#prize .part > h2')){const n=h.nextElementSibling;if(n.getBoundingClientRect().top-h.getBoundingClientRect().bottom<8)out.push('no space under: '+h.textContent)}
 for(const e of document.querySelectorAll('#prize :is(button,input,textarea)'))if(e.checkVisibility()&&!(e.innerText||e.labels?.[0]?.innerText||'').trim())out.push('no name: '+e.id);return out}"""
try:
  with sync_playwright() as pw:
    b = pw.chromium.launch(); errors = []
    def person(wallet=True, width=1200, height=900, script=None, **more):
        c = b.new_context(viewport={'width': width, 'height': height}, accept_downloads=True, service_workers='block', **more); c.route(re.compile(r'https://(rpc\.xlayer\.tech|xlayerrpc\.okx\.com)/?'), rpc); p = c.new_page(); p.set_default_timeout(20000); p.on('dialog', lambda d: d.accept())
        p.on('pageerror', lambda e: errors.append(str(e))); p.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'net::ERR' not in m.text else None)
        if wallet: p.add_init_script(WALLET)
        if script: p.add_init_script(script)
        p.goto(URL); return p
    top, under, state = (lambda p: p.locator('.prize-amount')), (lambda p: p.locator('.prize-under')), (lambda p, s: expect(p.locator('#prize')).to_have_attribute('data-state', s, timeout=60000)); press = lambda p, n: p.get_by_role('button', name=n, exact=True).click()
    def look(name, p=None):
        """What somebody without a wallet sees now, at three sizes."""
        for w, h in ((360, 640), (768, 1024), (1280, 900)):
            q = person(False, w, h); state(q, name.split('-')[0]); q.wait_for_timeout(400); wrong = q.evaluate(BAD_LAYOUT); assert not wrong, (name, w, wrong)
            main = q.locator('.prize-act .btn-main'); assert main.count() == 1, name; expect(main).to_be_in_viewport(ratio=1)
            if SHOTS: q.screenshot(path=f'{SHOTS}/{name}-{w}.png', full_page=w != 1280)
            q.context.close()
    for port in (ONE, TWO): tell('test_clock', END - 3 * 86400 - 5 * 3600 - 90, port=port); tell('test_token', port=port)

    # ---------- the contract is not there, then it is, then it is filled ----------
    look('absent'); ana = person(); state(ana, 'absent'); expect(top(ana)).to_have_text('Not there yet'); expect(under(ana)).to_contain_text('Do not send anything')
    press(ana, 'Put the contract on the chain'); state(ana, 'empty'); assert tell('eth_getCode', PRIZE) == J['deployed']; t = ana.evaluate('sent[0]'); assert t['to'].lower() == PROXY and t['value'] == '0x0'; expect(ana.get_by_role('button', name='Put the contract on the chain')).to_have_count(0); ok('not there: said, and a wallet puts the contract where the page looks for it')
    look('empty'); assert tell('test_give', PRIZE, hex(TEN)) and held(PRIZE) == TEN; look('filled'); ana.reload(); state(ana, 'filled'); expect(top(ana)).to_have_text('10,000,000 $KABTO'); expect(ana.locator('.prize-time')).to_have_text('3 days 5 hours'); ok('empty, then 10,000,000 lie there; the time comes from X Layer')
    late = person(False, script=f'Date.now=(()=>{{const n=Date.now;return()=>n()+{40 * 86400000}}})()'); state(late, 'filled'); expect(late.locator('.prize-time')).to_have_text('3 days 5 hours'); late.context.close(); ok('a device with a wrong clock shows the right time')

    # ---------- the one button, with the keyboard, and with less motion ----------
    assert 'eth_requestAccounts' not in asked; go = ana.get_by_role('button', name='Make up a signature'); go.focus(); told = ana.locator('.prize-told')
    for n in ('1 try', '2 tries', '3 tries'): ana.keyboard.press('Enter'); expect(told).to_contain_text(n); expect(ana.locator('.prize-answer')).to_have_text('No'); expect(go).to_be_focused()
    expect(told).to_have_attribute('role', 'status'); assert ana.evaluate("getComputedStyle(document.querySelector('.prize-answer')).animationName") == 'prize-in'
    calm = person(False, reduced_motion='reduce'); state(calm, 'filled'); press(calm, 'Make up a signature'); expect(calm.locator('.prize-answer')).to_have_text('No'); assert calm.evaluate("[getComputedStyle(document.querySelector('.prize-answer')).animationName,getComputedStyle(document.querySelector('.prize-strip i')).transitionDuration]") == ['none', '0s']; calm.context.close(); ok('one button, X Layer says no, the focus stays, and nothing moves for who asked for that')
    if SHOTS: q = person(False, 360, 640); state(q, 'filled'); press(q, 'Make up a signature'); expect(q.locator('.prize-answer')).to_have_text('No'); q.wait_for_timeout(700); q.screenshot(path=f'{SHOTS}/try-360.png'); q.context.close(); ana.wait_for_timeout(600); ana.screenshot(path=f'{SHOTS}/try-1200.png')
    steps = ana.locator('.prize-steps'); assert steps.evaluate("e=>getComputedStyle(e).listStyleType") == 'decimal' and steps.locator('li').count() == 4 and steps.evaluate("e=>parseFloat(getComputedStyle(e).paddingLeft)") >= 24; ok('the steps have numbers')

    # ---------- the address and the message ----------
    box, sign = ana.locator('.prize-message'), ana.locator('.prize-message code').first; mine, sig = ana.locator('#prize-address'), ana.locator('#prize-signature'); expect(box).to_be_hidden()
    mine.fill('0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAee'); expect(ana.locator('.prize-fault')).to_contain_text('There is a mistake'); expect(box).to_be_hidden(); mine.fill(TOKEN); expect(ana.locator('.prize-fault')).to_contain_text('Nobody could take'); expect(box).to_be_hidden(); mine.fill('0x12'); expect(ana.locator('.prize-fault')).to_be_empty(); expect(box).to_be_hidden()
    press(ana, 'Use the address of my wallet'); expect(box).to_be_visible(); assert mine.input_value().lower() == ME; message = tell('eth_call', {'to': PRIZE, 'data': '0x' + SEL['message(address)'] + word(ME)}); expect(sign).to_have_text(message[2:]); assert box.locator('code').last.inner_text().lower() == ME; ok('the message is there only with an address, and it is the one of the contract; a typing mistake is found')
    
    if SHOTS: ana.locator('form').screenshot(path=f'{SHOTS}/form.png'); q = person(True, 360, 640); press(q, 'Use the address of my wallet'); expect(q.locator('.prize-message')).to_be_visible(); assert not q.evaluate(BAD_LAYOUT); q.locator('form').screenshot(path=f'{SHOTS}/form-360.png'); q.context.close()
    press(ana, 'Check it'); expect(ana.locator('form')).to_contain_text('not a signature of 3,309 bytes'); expect(sig).to_be_focused(); made = '5a' * 3309; sig.fill(made); press(ana, 'Check it'); expect(ana.locator('form')).to_contain_text('X Layer says no'); expect(ana.locator('#prize-win')).to_be_hidden(); assert len(ana.evaluate('sent')) == 0
    ana.reload(); expect(sig).to_have_value(made); assert mine.input_value().lower() == ME; expect(sign).to_have_text(message[2:]); ok('a signature that does not fit is refused, and what was pasted is still there after a reload')

    # ---------- the way of a winner, with everything that can go wrong before it goes right ----------
    key = tell('eth_call', {'to': PRIZE, 'data': '0x' + SEL['key()']})[2 + 128:][:1952 * 2]; tell('test_trust', '0x' + key + made + message[2:])
    win, said = ana.locator('#prize-win'), ana.locator('.prize-said'); press(ana, 'Check it'); expect(win.locator('h2')).to_have_text('X Layer says yes. Your signature fits.'); expect(win.locator('h2')).to_be_focused(); expect(win).to_contain_text('Do not close this page'); expect(win).to_contain_text('kept in this browser'); assert win.locator('code').inner_text().lower() == ME
    if SHOTS: ana.wait_for_timeout(600); win.screenshot(path=f'{SHOTS}/win.png')
    with ana.expect_download() as d: press(ana, 'Save the signature as a file')
    file = pathlib.Path(d.value.path()).read_text(); data = '0x' + SEL['claim(address,bytes)'] + word(ME) + word('0x40') + word(hex(3309)) + made + '00' * 19; assert made in file and message[2:] in file and data in file and ME in file.lower()
    mine.fill(''); sig.fill('oops'); expect(win).to_be_visible(); ana.reload(); expect(win).to_be_visible(); expect(win.get_by_role('button', name='Take the prize')).to_be_in_viewport(); ok('a signature that fits is kept, also when the form is emptied and the page is loaded again, and goes into a file')
    again = lambda: win.get_by_role('button', name=re.compile('Take the prize')).click(); kept = lambda: expect(said).to_contain_text('Your signature is kept.')
    ana.evaluate("window.say='no'"); again(); expect(said).to_contain_text('You said no'); kept(); expect(win.get_by_role('button', name='Take the prize again')).to_be_enabled(); ana.evaluate("window.say='yes'")
    mode['chain'] = 'off'; again(); expect(said).to_contain_text('did not answer'); kept(); expect(top(ana)).to_have_text('No answer'); mode['chain'] = 'on'
    ana.evaluate('window.stay=true'); ana.reload(); ana.evaluate('window.stay=true'); again(); expect(said).to_contain_text('did not change'); kept(); ana.evaluate('window.stay=false')
    tell('test_balance', ME, '0x1'); again(); expect(said).to_contain_text('Not enough OKB'); kept(); tell('test_balance', ME, '0xde0b6b3a7640000'); tell('test_checks', False); again(); expect(said).to_contain_text('switched off'); kept(); tell('test_checks', True); assert len(ana.evaluate('sent')) == 0; ok('a no, a silent chain, another network, no money for the fee, checks switched off: said, nothing sent, and the button is there again')
    ana.evaluate("()=>{window.quick=true;window.fake='0x'+'77'.repeat(32)}"); again(); expect(said).to_contain_text('has not confirmed it yet', timeout=30000); expect(win.get_by_role('button', name='Look again')).to_be_visible(); ana.reload(); expect(said).to_contain_text('has not confirmed it yet'); expect(win.get_by_role('button', name='Look again')).to_be_visible()
    other = tell('eth_sendTransaction', {'from': ME, 'to': TOKEN, 'data': '0x70a08231' + word(ME)}); ana.evaluate('t=>{window.fake=t}', other); again(); expect(said).to_contain_text('did not pay the prize'); kept(); assert held(PRIZE) == TEN and 'You broke it' not in ana.locator('#prize').inner_text(); ok('a transaction that never comes, or of something else, is not called a win')
    ana.evaluate("()=>{window.fake=''}"); again(); expect(win.locator('h2')).to_have_text('You broke it. The prize is yours.', timeout=30000); expect(said).to_contain_text('10,000,000 $KABTO went to your address'); state(ana, 'won'); assert held(ME) == TEN and held(PRIZE) == 0; t = ana.evaluate('sent'); assert len(t) == 1 and t[0]['to'].lower() == PRIZE and t[0]['data'] == data and t[0]['value'] == '0x0'; expect(win.get_by_role('button', name=re.compile('Take the prize'))).to_have_count(0); ok('the prize is paid to the winner, all of it, and the page says so')
    if SHOTS: ana.screenshot(path=f'{SHOTS}/paid.png', full_page=True)
    look('won'); tell('test_give', PRIZE, hex(3 * 10 ** 18)); tell('test_logs', 2000); eve = person(False); state(eve, 'won'); expect(top(eve)).to_have_text('10,000,000 $KABTO'); expect(under(eve)).to_contain_text(re.compile('Paid to 0x.{4}….{4} on')); eve.context.close(); ana.reload(); expect(win.locator('h2')).to_have_text('You broke it. The prize is yours.'); expect(win.get_by_role('button', name=re.compile('Take the prize'))).to_have_count(0); ok('everybody sees that it was won, also after somebody sent three more tokens there')

    # ---------- a hit with the one button ----------
    mode['port'] = TWO; prize_there(); tell('test_give', PRIZE, hex(TEN)); bo = person(); state(bo, 'filled'); expect(bo.locator('#prize-whom')).to_contain_text('could not be paid'); tell('test_trust', 'next'); press(bo, 'Make up a signature'); expect(bo.locator('.prize-told')).to_contain_text('nobody can be paid'); expect(bo.locator('#prize-win')).to_be_hidden(); expect(bo.locator('#prize-address')).to_be_focused()
    bo.fill('#prize-address', ME); expect(bo.locator('#prize-whom')).to_contain_text('your address'); tell('test_trust', 'next'); press(bo, 'Make up a signature'); expect(bo.locator('#prize-win h2')).to_be_focused(); w = bo.evaluate("JSON.parse(localStorage.getItem('kabto.prize')).wins"); assert len(w) == 1 and len(w[0]['signature']) == 6618; ok('a hit by luck is kept for the address of the person, and without an address the page says what is missing')

    # ---------- the time is over ----------
    tell('test_clock', END - 30); near = person(); state(near, 'filled'); expect(near.locator('.prize-time')).to_have_text('Less than a minute'); tell('test_clock', END + 60); near.context.close()
    bo.get_by_role('button', name=re.compile('Take the prize')).click(); expect(bo.locator('.prize-said')).to_contain_text('does not pay any more'); state(bo, 'over'); assert not bo.evaluate('sent'); look('over')
    dan = person(); state(dan, 'over'); expect(dan.locator('.prize-time')).to_have_text('Time is up'); dan.evaluate("window.say='no'"); press(dan, 'Burn what is left'); expect(dan.locator('.prize-told')).to_contain_text('You said no'); assert held(PRIZE) == TEN; dan.evaluate("window.say='yes'"); press(dan, 'Burn what is left'); state(dan, 'burned'); assert held(PRIZE) == 0 and held(DEAD) == TEN; t = dan.evaluate('sent'); assert len(t) == 1 and t[0]['data'] == '0x' + SEL['burn()']; expect(under(dan)).to_contain_text('Nobody took the prize'); expect(top(dan)).to_have_text('10,000,000 $KABTO'); look('burned'); ok('after the end nobody can win, and anybody burns it')

    # ---------- a silent chain ----------
    mode['chain'] = 'off'; look('silent'); cat = person(False); state(cat, 'silent'); expect(under(cat)).to_contain_text('cannot say what lies'); assert not re.search(r'\d,\d{3},\d{3}', cat.locator('.prize-top').inner_text()); mode['chain'] = 'on'; cat.get_by_role('button', name='Ask again').focus(); cat.keyboard.press('Enter'); state(cat, 'burned'); assert cat.evaluate("document.activeElement?.textContent") == 'Make up a signature'; ok('a silent chain: no amount is made up, and asking again helps, with the keyboard too')
    # Tab goes through everything in the order of the page
    seen = []; cat.evaluate('document.activeElement.blur()')
    for _ in range(40):
        cat.keyboard.press('Tab'); x = cat.evaluate("()=>{const e=document.activeElement;if(!e||e===document.body)return null;const s=getComputedStyle(e);return [Math.round(e.getBoundingClientRect().top+scrollY),e.tagName+' '+(e.id||e.textContent.slice(0,30)),s.outlineStyle!=='none']}")
        if not x or x in seen: break
        seen.append(x)
    assert len(seen) >= 8 and all(x[2] for x in seen) and all(a[0] <= z[0] + 60 for a, z in zip(seen, seen[1:])), seen; ok(f'the keyboard reaches all {len(seen)} places, in order, each with a ring')
    b.close()
finally:
  for c in started: c.terminate()
print('errors:', errors) if errors else ok('no error in the console'); sys.exit(bool(errors))
