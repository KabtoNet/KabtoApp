"""The app in Firefox and in WebKit (the engine of Safari), through WebDriver.
Use, after sh build.sh: python3 tests/other_browsers.py firefox|webkit [path of the browser] [path of its driver]
Needs selenium. It needs no model and no network."""
import sys, time, base64, pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent
which, browser, driver = (sys.argv[1:] + [None] * 3)[:3]; sys.argv = sys.argv[:1]
src = (ROOT / 'tests/app_test.py').read_text().split('\ndef t_chat(')[0].replace('__file__', repr(str(ROOT / 'tests/app_test.py')))
exec(src) # the same server, with the headers of the real site, and the same pretend model
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support.ui import Select
if which == 'firefox':
    o = webdriver.FirefoxOptions(); o.set_preference('webgl.force-enabled', True)
    if browser: o.binary_location = browser
    d = webdriver.Firefox(options=o, service=webdriver.FirefoxService(executable_path=driver) if driver else None)
else:
    o = webdriver.WebKitGTKOptions(); o.binary_location = browser or '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser'; o.add_argument('--automation')
    d = webdriver.WebKitGTK(options=o, service=webdriver.WebKitGTKService(executable_path=driver or '/usr/bin/WebKitWebDriver'))
d.set_window_size(1280, 860); d.set_script_timeout(240); shots = ROOT / 'tests/shots'; shots.mkdir(exist_ok=True); bad = 0
find = lambda q: d.find_element(By.CSS_SELECTOR, q)
def wait(q, t=30, text=None):
    end = time.time() + t
    while time.time() < end:
        try:
            if text is None or text in find(q).get_property('textContent'): return find(q)
        except Exception: pass
        time.sleep(.2)
    raise AssertionError(f'{q} {text or ""} did not come')
js = lambda code, *a: d.execute_async_script("const end=arguments[arguments.length-1],a=arguments;(async()=>{" + code + "})().then((v)=>end({v}),(e)=>end({e:String(e&&e.stack||e)}))", *a)
def run(code, *a):
    r = js(code, *a)
    if 'e' in r: raise AssertionError(r['e'][:600])
    return r.get('v')
def home(): d.get(URL); wait('#input'); d.execute_script("localStorage.setItem('kabto.more','open')"); d.refresh(); wait('#input'); print('      shared memory:', run('return crossOriginIsolated'), ' graphics chip for models:', run('return !!navigator.gpu'))
def press(text, t=20, within=''):
    end = time.time() + t
    while time.time() < end:
        for b in d.find_elements(By.XPATH, f"{within}//button[contains(normalize-space(.),'{text}')]"):
            if b.is_displayed() and b.is_enabled(): d.execute_script('arguments[0].click()', b); return
        time.sleep(.2)
    raise AssertionError('no button ' + text)
def chat():
    mode['v'] = 'text'; find('#connection').click(); press('All models'); find('#model-custom > summary').click(); wait('#custom-url').send_keys(f'http://localhost:{A}/v1'); find('#custom-use').click(); time.sleep(2)
    d.execute_script("document.querySelector('[data-go=chat]').click()"); wait('#connection', 10, 'test-model')
    find('#input').send_keys('Hello', Keys.ENTER); wait('.msg.assistant .msg-actions', 15, 'Copy'); wait('.msg.assistant .msg-body', 5, 'Hello')
    d.refresh(); wait('.msg.assistant .msg-body', 10, 'Hello')
def files():
    r = run("const m=await import('/app/js/files.js');const b=(s)=>Uint8Array.from(atob(s),(c)=>c.charCodeAt(0));const o=[];for(const [n,s] of a[0]) o.push((await m.readFile(new File([b(s)],n))).parts.map((p)=>p.text).join('|'));return o", FILES)
    assert 'deposit' in r[0] and '820' in r[1], r
def scene():
    d.execute_script("document.querySelector('[data-go=scene]').click()"); wait('#scene-input', 10); wait('.scene-ideas button', 60)
    run("const m=await import('/app/js/draw3d.js'),s=await import('/app/js/scene3d.js');const c=document.createElement('canvas');const g=new m.Drawing(c);await g.ready();const sc=s.read('a red cube').scene,L=s.toNumbers(s.layOut(sc));g.scene(L.numbers,s.placeOf(sc));g.resize(160,120);g.fit(L.box,L.look);const b=await g.picture(160,120,8);const i=await createImageBitmap(b);const k=document.createElement('canvas');k.width=160;k.height=120;const x=k.getContext('2d');x.drawImage(i,0,0);const p=x.getImageData(80,64,1,1).data;if(!(p[0]>p[1]*2))throw new Error('no red cube: '+[...p])")
def games():
    d.execute_script("document.querySelector('[data-go=game]').click()"); wait('.play-go', 90, 'Play'); find('#game-input').send_keys('a kart race in the snow', Keys.ENTER); wait('.play-panel h2', 60, 'Panda Kart Cup')
    find('.play-go').click(); time.sleep(4); assert find('.play').get_attribute('data-mode') == 'play', find('.play-panel').text
    run("const c=document.querySelector('.play-canvas');await new Promise(r=>requestAnimationFrame(r));const i=await createImageBitmap(c);if(i.width<50)throw new Error('no picture')")
def teach():
    d.execute_script("document.querySelector('[data-go=teach]').click()"); press('Try it with small stories'); press('Start learning'); wait('.teach-line', 60, 'It is learning')
    wait('.teach-pair pre', 120); time.sleep(3); press('Stop here'); wait('.teach-line', 40, 'Stopped'); press('Go on', 40); wait('.teach-line', 30, 'It is learning'); time.sleep(1); press('Stop here'); wait('.teach-line', 40, 'Stopped')
    assert len(find('.teach-pair').text) > 20, 'it wrote nothing'
PUT = "const [q, list] = arguments, t = new DataTransfer(); for (const [n, b] of list) t.items.add(new File([b], n)); const i = document.querySelector(q); i.files = t.files; i.dispatchEvent(new Event('change'))"
def seal():
    # The seal is caught on its way to the disk: a browser under test saves nothing.
    d.execute_script("window.saved = []; const u = URL.createObjectURL; URL.createObjectURL = (b) => { b.text().then((t) => saved.push(t)); return u(b); }; document.querySelector('[data-go=seal]').click()")
    press('Make a key')
    for q in ('#pass-1', '#pass-2'): find(q).send_keys('ten letters or more')
    press('Make the key'); press('Save the file', 60); time.sleep(.5); press('I have the file'); wait('.maker-code', 30)
    run(PUT, '#seal-what', [['a.txt', 'mine']]); press('Seal it'); press('Save the seal', 30); time.sleep(1); seal = run('return saved.at(-1)'); assert '"kabto_seal": 1' in seal, seal[:80]
    run(PUT, '#seal-check', [['a.txt', 'mine'], ['a.txt.seal.json', seal]]); wait('#seal-result h3', 30, 'The seal is good')
    run(PUT, '#seal-check', [['a.txt', 'Mine'], ['a.txt.seal.json', seal]]); wait('#seal-result h3', 30, 'not the file')
def library():
    mode['v'] = 'quote'; d.execute_script("document.querySelector('[data-go=library]').click()"); wait('#view-library .drop input[type=file]', 15)
    run(PUT, '#view-library .drop input[type=file]', [[n, (ROOT / 'tests/library' / n).read_text()] for n in ('lease-flat-12.txt', 'handbook.md')]); wait('.job', 30, '2 documents added')
    press('Ask in a chat'); wait('#library-chip', 10, ''); find('#input').send_keys('How much is the deposit for flat 12?', Keys.ENTER); wait('.msg.assistant .cite', 20)
    d.execute_script("document.querySelector('.msg.assistant .cite').click()"); wait('dialog .passage', 10, '1,880 euros'); find('body').send_keys(Keys.ESCAPE)
    d.refresh(); wait('.msg.assistant .cite', 15); d.execute_script("document.querySelector('[data-go=library]').click()"); wait('.docs', 15, 'lease-flat-12'); mode['v'] = 'text'
def versions():
    d.execute_script("document.querySelector('[data-go=chat]').click()"); find('#input').send_keys('Hello again', Keys.ENTER); wait('.msg.assistant:last-of-type .msg-actions', 15, 'Copy'); time.sleep(1)
    press('Try again'); end = time.time() + 15
    while time.time() < end and '2 of 2' not in find('#thread').get_property('textContent'): time.sleep(.2)
    assert '2 of 2' in find('#thread').get_property('textContent'), find('#thread').get_property('textContent')[-300:]
def narrow(): assert run('return document.documentElement.scrollWidth <= innerWidth'), 'the page is wider than the window'
def fill(q, text): e = wait(q); e.send_keys(Keys.CONTROL, "a"); e.send_keys(text, Keys.TAB); time.sleep(.3) # not clear(): it fires a change, and the form is drawn again
def launch():
    d.get(URL + '#v=launch'); d.refresh(); wait('.launch-msg:last-child', 20, 'What is its name')
    def say_(text, then): find('#launch-input').send_keys(text, Keys.ENTER); wait('.launch-msg:last-child', 10, then)
    say_('Blue Shale', 'ticker'); say_('$shale', 'What is it about'); say_('A small stone from the hills.', 'Choose its picture')
    assert find('#launch-name').get_property('value') == 'Blue Shale' and find('#launch-ticker').get_property('value') == 'SHALE'
    # The app makes its file input only when asked: it is put on the page so that the driver can give it the file.
    d.execute_script("const c = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () { if (this.type !== 'file') return c.call(this); this.id = 'pick'; this.style.cssText = 'position:fixed;top:0;left:0'; document.body.append(this); }")
    press('Choose a picture', within="//*[@class='launch-chips']"); wait('#pick').send_keys(str(ROOT / 'app/icons/icon-512.png')); wait('.launch-msg:last-child', 15, 'Where do you want'); d.execute_script("document.getElementById('pick').remove()")
    press('Xeno, on X Layer'); wait('.launch-msg:last-child', 10, 'website'); press('Skip'); wait('.launch-msg:last-child', 10, 'X account'); say_('@blueshale', 'Telegram'); press('Skip'); wait('.launch-msg:last-child', 10, 'on every trade')
    press('3%'); wait('.launch-msg:last-child', 10, 'inside the launch'); press('1%', within="//*[@class='launch-chips']"); wait('.launch-msg:last-child', 10, 'Who gets'); press('I keep all of it'); wait('.launch-msg:last-child', 10, 'Everything is there')
    fill('#launch-about', 'A small stone from the green hills.'); fill('#launch-buyback', '25'); wait('#launch-mine', 5, '75%'); narrow(); d.save_screenshot(str(shots / f'{which}_launch_form.png'))
    press('Check and launch', within="//*[@id='launch-side']"); wait('#launch-side h2', 10, 'Ready to launch'); assert find('#launch-go').get_attribute('href') == 'https://xeno.cash/launch'; narrow()
    d.save_screenshot(str(shots / f'{which}_launch_hand.png'))
    fill('#launch-address', '0x' + 'cd' * 20); press('Show my token'); wait('#launch-side code', 10, '0x' + 'cd' * 20); d.refresh(); wait('#launch-side code', 15, 'cdcd'); narrow()
    end = time.time() + 10
    while not run("return document.querySelector('#launch-side img.launch-face')?.naturalWidth"): assert time.time() < end, 'the picture was not kept'; time.sleep(.2)
    time.sleep(.5)
def language():
    d.get(URL); wait('#speaks')
    for code, word in (('de', ''), ('ru', ''), ('pt', ''), ('es', ''), ('ja', ''), ('zh', ''), ('fr', 'Lancer'), ('en', 'Launch')):
        Select(find('#speaks')).select_by_value(code); wait(f'html[lang^={code}] [data-go=launch]', 20, word); wait('#speaks'); assert find('#speaks').get_property('value') == code; narrow()
        assert run("const a = document.querySelector('#new-chat span').getBoundingClientRect(), b = document.querySelector('#private').getBoundingClientRect(); return a.right <= b.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1"), code + ': New chat and Temporary overlap'
        d.save_screenshot(str(shots / f'{which}_language_{code}.png'))
def projects():
    mode['v'] = 'text'; d.get(URL + '#v=chat'); wait('#input'); find('[data-go=projects]').click(); press('New project'); wait('dialog input').send_keys('My bakery', Keys.ENTER); wait('#view-projects h1', 10, 'My bakery')
    fill('#project-instructions-text', 'Prices are in euros.'); wait('#view-projects', 10, 'Saved')
    run(PUT, '#view-projects input[type=file]', [['prices.txt', 'A sourdough loaf costs 6 euros. The croissant costs 2 euros.']]); wait('#project-files li', 10, 'prices.txt'); narrow()
    press('New chat here'); wait('#project-chip', 10, 'My bakery'); find('#input').send_keys('What does a croissant cost?', Keys.ENTER); wait('.msg.assistant .msg-actions', 15, 'Copy')
    sent = json.dumps([x for x in seen if x[0] == 'POST'][-1][3]['messages']); assert 'Prices are in euros' in sent and 'costs 2 euros' in sent, sent[:600]
    d.refresh(); wait('#in-project', 15, 'My bakery'); find('#in-project').click(); wait('#project-instructions-text'); assert find('#project-instructions-text').get_property('value') == 'Prices are in euros.'
import io, zipfile
def docx(): z = io.BytesIO(); f = zipfile.ZipFile(z, 'w', zipfile.ZIP_DEFLATED); f.writestr('word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>The rent is 820 euros.</w:t></w:r></w:p></w:body></w:document>'); f.close(); return z.getvalue()
PDF = b"%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj 4 0 obj<</Length 60>>stream\nBT /F1 18 Tf 20 100 Td (The deposit is 1450 euros) Tj ET\nendstream endobj 5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>"
FILES = [['a.pdf', base64.b64encode(PDF).decode()], ['b.docx', base64.b64encode(docx()).decode()]]
for f in (home, launch, language, chat, projects, files, library, versions, scene, games, teach, seal):
    try: f(); print('ok   ', f.__name__, flush=True)
    except Exception as e: bad += 1; print('FAIL ', f.__name__, str(e)[:700], flush=True)
    d.save_screenshot(str(shots / f'{which}_{f.__name__}.png'))
print(which, d.capabilities.get('browserVersion')); d.quit(); sys.exit(bool(bad))
