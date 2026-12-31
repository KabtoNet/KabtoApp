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
def home(): d.get(URL); wait('#input'); print('      shared memory:', run('return crossOriginIsolated'), ' graphics chip for models:', run('return !!navigator.gpu'))
def press(text, t=20, within=''):
    end = time.time() + t
    while time.time() < end:
        for b in d.find_elements(By.XPATH, f"{within}//button[contains(normalize-space(.),'{text}')]"):
            if b.is_displayed() and b.is_enabled(): d.execute_script('arguments[0].click()', b); return
        time.sleep(.2)
    raise AssertionError('no button ' + text)
def chat():
    mode['v'] = 'text'; find('#connection').click(); press('Other service'); wait('#custom-url').send_keys(f'http://localhost:{A}/v1'); find('#custom-use').click(); time.sleep(2)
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
    d.execute_script("document.querySelector('[data-go=teach]').click()"); press('Try it with small stories'); press('Start learning'); end = time.time() + 120
    while time.time() < end and not re.search(r'Step (1\d|[2-9]\d)', find('.teach-line').text): time.sleep(.3)
    assert re.search(r'Step (1\d|[2-9]\d)', find('.teach-line').text), find('.teach-line').text
    press('Stop here'); press('Go on', 40); time.sleep(4); assert len(find('.teach-out').text) > 8, 'it wrote nothing'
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
import io, zipfile
def docx(): z = io.BytesIO(); f = zipfile.ZipFile(z, 'w', zipfile.ZIP_DEFLATED); f.writestr('word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>The rent is 820 euros.</w:t></w:r></w:p></w:body></w:document>'); f.close(); return z.getvalue()
PDF = b"%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj 4 0 obj<</Length 60>>stream\nBT /F1 18 Tf 20 100 Td (The deposit is 1450 euros) Tj ET\nendstream endobj 5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>"
FILES = [['a.pdf', base64.b64encode(PDF).decode()], ['b.docx', base64.b64encode(docx()).decode()]]
for f in (home, chat, files, library, versions, scene, games, teach, seal):
    try: f(); print('ok   ', f.__name__, flush=True)
    except Exception as e: bad += 1; print('FAIL ', f.__name__, str(e)[:700], flush=True)
    d.save_screenshot(str(shots / f'{which}_{f.__name__}.png'))
print(which, d.capabilities.get('browserVersion')); d.quit(); sys.exit(bool(bad))
