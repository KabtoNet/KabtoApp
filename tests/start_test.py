#!/usr/bin/env python3
"""The first five minutes, the settings and the installed app, in Chromium: python3 tests/start_test.py [part of a test name]
Needs a build. A stand-in for huggingface.co sends small files, slowly, and a stand-in for the model library
answers one sentence. So this tests everything around a model, and no model: that is tests/browser_model.py."""
import hashlib, sys
from pathlib import Path
mine, sys.argv = sys.argv[1:], sys.argv[:1]
ROOT = Path(__file__).resolve().parent.parent
exec((ROOT / 'tests/app_test.py').read_text().split('\ndef t_chat(')[0]) # the same servers, with the headers of the real site

SIZE, hub = 9_000_000, {'speed': 1_800_000, 'log': [], 'down': False}
names = {'qwen': ['config.json', 'generation_config.json', 'tokenizer_config.json', 'tokenizer.json', 'chat_template.jinja', 'onnx/model_q4f16.onnx', 'onnx/model_quantized.onnx']}['qwen']
data = {n: (b'KABTO test ' * (SIZE // 11 + 1))[:SIZE] if n.startswith('onnx') else b'{"model_type": "llama", "vocab_size": 1000, "hidden_size": 64, "max_position_embeddings": 8192}' if n == 'config.json' else b'{"test": true}' for n in names}
SHA = 'ab' * 20
def public(path): # what huggingface.co says about three models
    q = path.split('?')[1] if '?' in path else ''
    m = lambda id, *tags, **more: {'id': id, 'downloads': 1234567, 'gated': False, 'sha': SHA, 'tags': [*tags, 'license:apache-2.0'], 'inferenceProviderMapping': {}, 'safetensors': {'total': 3.2e9}, **more}
    big = m('Maker/Strong-70B-Instruct', 'conversational', safetensors={'total': 7e10}, inferenceProviderMapping={'fast': {'status': 'live', 'task': 'conversational'}}); small = m('some/Small-1B-ONNX', 'transformers.js', 'onnx', config={'chat_template_jinja': 'x'})
    if '/some/Small-1B-ONNX' in path: return small
    if 'gguf' in q: return [m('Quant/Strong-70B-Instruct-GGUF', 'gguf', 'base_model:quantized:Maker/Strong-70B-Instruct')]
    return [small] if 'transformers.js' in q else [big, m('<img src=x>', 'conversational'), small]
class Hub(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def log_message(s, *a): pass
    def head(s, code, n, **more):
        s.send_response(code); s.send_header('Access-Control-Allow-Origin', '*'); s.send_header('Access-Control-Allow-Headers', 'range'); s.send_header('Cross-Origin-Resource-Policy', 'cross-origin'); s.send_header('Content-Length', str(n)); s.send_header('Connection', 'close')
        for k, v in more.items(): s.send_header(k.replace('_', '-'), v)
        s.end_headers()
    def do_OPTIONS(s): s.head(200, 0)
    def do_GET(s):
        if hub['down']: s.close_connection = True; s.connection.close(); return
        hub['log'].append((s.path, s.headers.get('range')))
        if s.path.startswith('/api/models?') or 'expand' in s.path: b = json.dumps(public(s.path)).encode(); s.head(200, len(b), Content_Type='application/json'); s.wfile.write(b); return
        if '/api/models/' in s.path:
            b = json.dumps([{'type': 'file', 'path': n, 'size': len(d), 'oid': '', 'lfs': {'size': len(d), 'oid': hashlib.sha256(d).hexdigest()}} for n, d in data.items()]).encode(); s.head(200, len(b), Content_Type='application/json'); s.wfile.write(b); return
        d = data[next(n for n in names if s.path.endswith('/' + n))]; at = int(s.headers['range'][6:-1]) if s.headers.get('range') else 0
        s.head(206 if at else 200, len(d) - at)
        try:
            while at < len(d) and not hub['down']: s.wfile.write(d[at:at + 60_000]); at += 60_000; time.sleep(60_000 / hub['speed'])
        except OSError: pass
        if hub['down']: s.connection.close()
H = ThreadingHTTPServer(('localhost', 0), Hub); H.daemon_threads = True; H.handle_error = lambda *a: None
threading.Thread(target=H.serve_forever, daemon=True).start()
LIB = """const tok={apply_chat_template:()=>({input_ids:{dims:[1,9]}})};
export const env={backends:{onnx:{wasm:{}}}},LogLevel={ERROR:0},AutoTokenizer={from_pretrained:async()=>tok},AutoProcessor=AutoTokenizer;
export class InterruptableStoppingCriteria{interrupt(){}} export class TextStreamer{constructor(t,o){this.o=o}}
export const AutoModelForCausalLM={from_pretrained:async()=>({forward:async()=>{},generate:async({streamer})=>{for(const w of ['Rome ','is ','the answer.']){streamer.o.callback_function(w);await new Promise(r=>setTimeout(r,30))}}})},AutoModelForImageTextToText=AutoModelForCausalLM;"""
BROWSER = (ROOT / 'dist/app/js/browser.js').read_text().replace("'https://huggingface.co'", f"'http://localhost:{H.server_port}'")
GPU = "Object.defineProperty(navigator,'gpu',{value:{requestAdapter:async()=>({features:{has:()=>true},limits:{maxStorageBufferBindingSize:2e9,maxBufferSize:2e9}})}})"
NO_GPU = "Object.defineProperty(navigator,'gpu',{value:undefined})"
shot = lambda p, name: p.screenshot(path=str(ROOT / f'tests/shots/start_{name}.png'))
go_on = lambda p: p.locator('#download-model')
def seen_whole(p, q): # no scrolling needed, and nothing covers it
    expect(p.locator(q)).to_be_visible(); r = p.locator(q).bounding_box(); top = p.locator('#composer').bounding_box()['y']; assert r and r['y'] > 0 and r['y'] + r['height'] <= top, (q, r, top)

def t_first(p):
    expect(p.locator('#first')).to_contain_text('only after you agree'); expect(p.locator('#first')).to_contain_text('350 to 600 MB'); shot(p, 'home'); ask(p, 'What is the capital of Italy?')
    expect(p.locator('.get-card')).to_contain_text('Qwen3 0.6B'); expect(p.locator('.get-card')).to_contain_text('579 MB, once'); expect(p.locator('.get-more')).not_to_have_attribute('open', ''); expect(p.locator('.get .btn:visible')).to_have_count(1); assert not hub['log'], 'a download before the yes'; seen_whole(p, '#download-model'); shot(p, 'asked')
    p.keyboard.press('Tab'); go_on(p).click(); expect(p.locator('.get-count')).to_contain_text(' of 9 MB'); expect(p.locator('.get-count')).to_contain_text('left'); shot(p, 'downloading')
    p.click('.get-free button:has-text("Teach")'); expect(p.locator('#getting')).to_contain_text(re.compile(r'Model \d+%')); assert re.match(r'\d+% ', p.title()), p.title(); shot(p, 'elsewhere')
    p.click('#getting'); p.get_by_role('button', name='Pause').click(); expect(p.locator('.get-status')).to_contain_text('Paused'); shot(p, 'paused'); n = len(hub['log'])
    go_on(p).click(); expect(answer(p)).to_contain_text('Rome is the answer.', timeout=20000); idle(p); assert any(r for _, r in hub['log'][n:]), 'it began again from zero'
    expect(p.locator('#connection')).to_contain_text('Qwen3 0.6B'); assert not re.match(r'\d+%', p.title()); p.click('#new-chat'); expect(p.locator('#first')).to_be_hidden()
def t_other_chat(p): # the question waits in one chat while the person is in another
    ask(p, 'First question'); go_on(p).click(); expect(p.locator('.get-count')).to_contain_text(' of '); p.click('#new-chat'); expect(p.locator('#connection')).to_contain_text(re.compile('Model'))
    expect(p.locator('#connection')).to_contain_text('Qwen3 0.6B', timeout=20000); p.locator('.chat-open').first.click(); expect(answer(p)).to_contain_text('Rome is the answer.', timeout=10000)
def t_closed_tab(p):
    ask(p, 'What is the capital of Italy?'); go_on(p).click(); expect(p.locator('.get-count')).to_contain_text(re.compile(r'[2-9] MB of')); p.goto('about:blank'); p.goto(URL)
    expect(p.locator('#first')).to_contain_text('not here completely'); shot(p, 'unfinished'); p.get_by_role('button', name='Go on and answer').click(); expect(answer(p)).to_contain_text('Rome is the answer.', timeout=20000)
def t_line_gone(p):
    ask(p, 'Hi'); go_on(p).click(); expect(p.locator('.get-count')).to_contain_text(re.compile(r'[1-9] MB of')); p.evaluate("Object.defineProperty(navigator,'onLine',{value:false,configurable:true})"); hub['down'] = True
    expect(p.locator('.get-status')).to_contain_text('goes on by itself', timeout=40000); shot(p, 'line_gone'); hub['down'] = False; p.evaluate("delete navigator.onLine;dispatchEvent(new Event('online'))"); expect(answer(p)).to_contain_text('Rome is the answer.', timeout=20000)
def t_other_choice(p): # a service chosen during the download stays chosen
    ask(p, 'Hi'); go_on(p).click(); expect(p.locator('.get-count')).to_contain_text(' of '); connect(p); expect(p.locator('#getting')).to_be_hidden(timeout=20000); p.wait_for_timeout(300); expect(p.locator('#connection')).to_contain_text('test-model')
    mode['v'] = 'text'; p.get_by_role('button', name='Answer now').click(); expect(answer(p)).to_contain_text('Hello there')
def t_slow_computer(p): ask(p, 'Hi'); expect(p.locator('.get-card')).to_contain_text('Qwen 2.5 0.5B'); expect(p.locator('.get')).to_contain_text('slowly'); p.locator('.get-more summary').click(); expect(p.locator('.get-more')).to_contain_text('SmolLM2 360M'); p.locator('.get-more summary').click(); seen_whole(p, '#download-model'); shot(p, 'no_gpu')
def t_phone_first(p):
    ask(p, 'What is the capital of Italy?'); seen_whole(p, '#download-model'); expect(p.locator('#look-near')).to_have_count(0); assert p.evaluate('document.documentElement.scrollWidth') <= 390; shot(p, 'phone')
def t_private(p): ask(p, 'Hi'); expect(p.locator('.get-status')).to_contain_text('private window'); expect(go_on(p)).to_be_hidden(); expect(p.locator('.get-lead')).to_contain_text('another place'); expect(p.locator('.get-free')).to_be_visible(); shot(p, 'private')
def t_full(p): p.evaluate("navigator.storage.estimate=async()=>({quota:2e8,usage:1e8})"); ask(p, 'Hi'); expect(p.locator('.get-status')).to_contain_text('room for 100 MB'); expect(go_on(p)).to_be_disabled(); shot(p, 'full')
def t_hub(p): # any model from Hugging Face: found, added, downloaded, it answers, and it is still there after a reload
    hub['log'].clear(); p.click('[data-go=models]'); expect(p.locator('#models-hub')).to_be_visible(); assert not hub['log'], hub['log']
    p.fill('#hub-words', 'strong'); p.keyboard.press('Enter'); rows = p.locator('#hub-list .row'); expect(rows).to_have_count(2); expect(rows.first).to_contain_text('70 B parameters'); expect(rows.first).to_contain_text('Online'); assert 'search=strong' in hub['log'][0][0]
    rows.first.locator('summary').click(); expect(rows.first).to_contain_text('ollama run hf.co/Quant/Strong-70B-Instruct-GGUF'); shot(p, 'hub'); p.get_by_role('button', name='Use it online').click(); expect(p.locator('#huggingface-model')).to_have_value('Maker/Strong-70B-Instruct'); expect(p.locator('#huggingface-key')).to_be_focused()
    p.click('#sidebar [data-go=models]'); p.fill('#hub-words', 'https://huggingface.co/some/Small-1B-ONNX'); p.keyboard.press('Enter'); expect(rows).to_have_count(1); p.get_by_role('button', name='Run it in this browser').click()
    chosen = p.locator('#models-panel input:checked'); expect(chosen).to_have_value('some--small-1b-onnx'); expect(p.locator('#models-panel')).to_contain_text('Small-1B'); expect(p.locator('#get-model')).to_be_focused(); shot(p, 'hub_added'); p.click('#get-model'); expect(p.locator('#connection')).to_contain_text('Small-1B', timeout=20000)
    p.click('[data-go=chat]'); ask(p, 'What is the capital of Italy?'); expect(answer(p)).to_contain_text('Rome is the answer.', timeout=20000); idle(p); p.reload(); expect(p.locator('#connection')).to_contain_text('Small-1B')
    p.click('[data-go=models]'); expect(chosen).to_have_value('some--small-1b-onnx'); p.locator('#models-panel').get_by_role('button', name='Delete').click(); expect(p.locator('#models-panel input[value="some--small-1b-onnx"]')).to_have_count(0); assert p.evaluate("localStorage['kabto.added']") == '[]'
    p.evaluate("localStorage['kabto.added']=JSON.stringify([{id:'a--b',repo:'a/b',files:['../x']},7])"); p.reload(); expect(p.locator('#connection')).to_contain_text('Automatic')
def t_near(p):
    asked = []
    def reply(r): asked.append(r.request.url); r.fulfill(json={'data': [{'id': 'nomic-embed-text'}, {'id': 'qwen3.5:4b'}, {'id': 'gemma'}]}, headers={'Access-Control-Allow-Origin': '*'}) if ':11434/v1/models' in r.request.url else r.fulfill(body='data: {"choices":[{"index":0,"delta":{"content":"From Ollama"}}]}\n\ndata: [DONE]\n\n', content_type='text/event-stream', headers={'Access-Control-Allow-Origin': '*'}) if ':11434' in r.request.url else r.abort()
    p.context.route(re.compile(r'http://localhost:(11434|1234|1337)/'), reply); ask(p, 'Hi'); expect(go_on(p)).to_be_visible(); assert not asked, 'it looked before it was asked to'
    p.locator('.get-more summary').click(); p.click('#look-near'); expect(p.locator('.get-near')).to_contain_text('Use Ollama: qwen3.5:4b'); shot(p, 'near'); assert len(asked) == 3, asked
    p.get_by_role('button', name='Use Ollama').click(); expect(answer(p)).to_contain_text('From Ollama'); expect(p.locator('#connection')).to_contain_text('qwen3.5:4b'); assert p.evaluate("JSON.parse(localStorage['kabto.settings']).provider") == 'ollama'
def t_near_none(p):
    p.context.route(re.compile(r'http://localhost:(11434|1234|1337)/'), lambda r: r.abort()); ask(p, 'Hi'); p.locator('.get-more summary').click(); p.click('#look-near'); expect(p.locator('.get-near')).to_contain_text('No answer from Ollama'); shot(p, 'near_none')
    p.get_by_role('button', name='Set up Jan').click(); expect(p.locator('#model-jan')).to_have_attribute('open', '')
def apps(p, ollama=(), jan=(), log=None): # stand-ins for the programs on this computer
    def reply(r):
        u = r.request.url; log is not None and log.append(u); cors = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}; have = ollama if ':11434' in u else jan if ':1337' in u else ()
        if not have: r.abort()
        elif u.endswith('/models'): r.fulfill(json={'data': list(have)}, headers=cors)
        else: r.fulfill(body='data: {"choices":[{"index":0,"delta":{"content":"From this computer"}}]}\n\ndata: [DONE]\n\n', content_type='text/event-stream', headers=cors)
    p.context.route(re.compile(r'http://localhost:(11434|1234|1337)/'), reply)
WINDOW = URL.replace('localhost', 'tauri.localhost'); m = lambda id, by='x': {'id': id, 'owned_by': by}; provider = lambda p: p.evaluate("JSON.parse(localStorage['kabto.settings']||'{}').provider")
def t_window_takes_what_is_here(p): # the desktop app: a model of Ollama answers, without a download and without a question
    apps(p, [m('gpt-oss:120b-cloud'), m('nomic-embed-text'), m('llama3.1:70b'), m('gemma3:4b'), m('qwen3.5:9b')]); p.goto(WINDOW); expect(p.locator('#toast')).to_contain_text('No download needed: Ollama, on this computer, answers with qwen3.5:9b'); expect(p.locator('#first')).to_be_hidden(); shot(p, 'window_here')
    ask(p, 'Hi'); expect(answer(p)).to_contain_text('From this computer'); idle(p); assert not hub['log'], hub['log']; p.click('[data-go=models]'); p.get_by_role('button', name='Forget: Ollama').click(); p.click('[data-go=chat]'); p.click('#new-chat'); p.reload(); expect(p.locator('#first')).to_contain_text('needs a download'); p.wait_for_timeout(500); expect(p.locator('#connection')).to_contain_text('Automatic') # a no stays a no
def t_window_opened_later(p): # nothing at the start, and Ollama is open when the question comes
    have = []; apps(p, have); p.goto(WINDOW); expect(p.locator('#first')).to_contain_text('needs a download'); have.append(m('gemma3:4b')); ask(p, 'Hi'); expect(answer(p)).to_contain_text('From this computer')
def t_window_nothing_that_goes_out(p): # a model that runs at a service is never taken by itself
    apps(p, [m('gpt-oss:120b-cloud'), m('kimi-k2.5:cloud')], [m('gpt-5', 'remote'), m('old-jan')]); p.goto(WINDOW); expect(p.locator('#first')).to_contain_text('needs a download'); ask(p, 'Hi'); expect(go_on(p)).to_be_visible(); assert provider(p) in (None, 'browser'), provider(p)
def t_best_here(p):
    best = lambda app, l: p.evaluate("async ([a, l]) => (await import('/app/js/nearby.js')).bestHere(a, l)", [app, l])
    assert best('ollama', [m('codellama:13b'), m('llama3.2:latest'), m('gemma3:1b')]) == 'gemma3:1b'; assert best('ollama', [m('llama3.3:70b'), m('mixtral:8x7b')]) == 'mixtral:8x7b'; assert best('lmstudio', [m('text-embedding-nomic')]) == ''; assert best('jan', [m('a-8b', 'remote'), m('b-3b', 'llama.cpp')]) == 'b-3b'
def t_weak_computer(p): ask(p, 'Hi'); expect(p.locator('.get-card')).to_contain_text('SmolLM2 360M'); expect(p.locator('.get-card')).to_contain_text('367 MB, once')
def t_weak_french(p): ask(p, 'Bonjour'); expect(p.locator('.get-card')).to_contain_text('Qwen 2.5 0.5B') # the smallest one only knows English
def t_little_room(p): p.evaluate("navigator.storage.estimate=async()=>({quota:5.4e8,usage:1e7})"); ask(p, 'Hi'); expect(p.locator('.get-card')).to_contain_text('Qwen 2.5 0.5B'); expect(go_on(p)).to_be_enabled()
def t_too_much(p): # the model does not start: a lighter one is proposed, and nothing more is loaded before the yes
    p.context.route('**/vendor/transformers.min.js', lambda r: r.fulfill(body=LIB.replace('from_pretrained:async()=>({forward', "from_pretrained:async(id,o)=>{if(o?.dtype==='q4f16')throw new Error('out of memory');return({forward").replace('30))}}})}', '30))}}})}}'), content_type='text/javascript', headers={'Cross-Origin-Resource-Policy': 'same-origin'}))
    ask(p, 'What is the capital of Italy?'); go_on(p).click(); expect(p.locator('.get-status')).to_contain_text('now proposes Qwen 2.5 0.5B', timeout=20000); expect(p.locator('.get-card')).to_contain_text('Qwen 2.5 0.5B'); n = len(hub['log']); p.wait_for_timeout(400); assert len(hub['log']) == n; shot(p, 'too_much')
    go_on(p).click(); expect(answer(p)).to_contain_text('Rome is the answer.', timeout=20000)
def t_choice_in_the_menu(p): # no page in between
    p.click('#connection'); p.locator('.menu-item', has_text='Qwen3.5 0.8B').click(); expect(p.locator('#toast')).to_contain_text('Qwen3.5 0.8B is chosen'); expect(p.locator('body')).to_have_attribute('data-view', 'home'); expect(p.locator('#input')).to_be_focused()
    ask(p, 'Hi'); expect(p.locator('.get-card')).to_contain_text('Qwen3.5 0.8B'); p.click('#connection'); p.locator('.menu-item', has_text='Granite').click(); expect(p.locator('.get-card')).to_contain_text('Granite'); expect(go_on(p)).to_be_focused(); assert not hub['log']
def t_agent_first(p): # the same proposal over the Agent, and the task goes on by itself
    p.click('[data-go=agent]'); box = p.locator('#view-agent textarea').first; box.fill('Compare two cities'); p.locator('#view-agent .btn-main').first.click(); d = p.locator('dialog.get-sheet'); expect(d).to_contain_text('This needs a model'); shot(p, 'sheet'); p.keyboard.press('Escape'); expect(d).to_have_count(0); expect(box).to_have_value('Compare two cities')
    p.locator('#view-agent .btn-main').first.click(); p.click('#sheet-model'); expect(d.locator('.get-count')).to_contain_text(' of 9 MB'); expect(d).to_have_count(0, timeout=20000); expect(p.locator('#view-agent')).to_contain_text('Compare two cities'); expect(p.locator('#connection')).to_contain_text('Qwen3 0.6B')
def t_settings(p):
    connect(p); mode['v'] = 'text'; p.click('[data-go=settings]'); expect(p.locator('.space')).to_contain_text('Room left'); shot(p, 'settings'); p.locator('#view-settings').screenshot(path=str(ROOT / 'tests/shots/start_settings_top.png'))
    p.select_option('#set-theme', 'light'); assert p.evaluate("getComputedStyle(document.body).backgroundColor") == 'rgb(243, 240, 236)'; p.select_option('#set-size', 'large'); assert p.evaluate("getComputedStyle(document.documentElement).fontSize") == '18px'
    p.select_option('#set-language', 'French'); p.reload(); assert p.evaluate("document.documentElement.dataset.theme") == 'light'; shot(p, 'light'); p.click('[data-go=chat]'); ask(p, 'Hi'); idle(p); shot(p, 'light_chat')
    assert 'Answer in French, unless' in [x for x in seen if x[0] == 'POST'][-1][3]['messages'][0]['content']
    p.click('[data-go=settings]'); p.select_option('#set-theme', 'system'); p.emulate_media(color_scheme='dark'); expect(p.locator('html')).to_have_attribute('data-theme', 'dark'); p.emulate_media(color_scheme='light'); expect(p.locator('html')).to_have_attribute('data-theme', 'light')
    p.click('#set-clear-chats'); p.locator('dialog button').last.click(); expect(p.locator('.chat-item')).to_have_count(0); expect(p.locator('#set-theme')).to_have_value('system'); p.click('[data-go=chat]'); expect(p.locator('#connection')).to_contain_text('test-model')
    p.click('[data-go=settings]'); p.click('#set-clear'); p.locator('dialog button').last.click(); expect(p.locator('#toast')).to_contain_text('Everything deleted'); assert p.evaluate("Object.keys(localStorage).filter(k=>/^kabto\\./.test(k)&&k!=='kabto.more').length") == 0 # this file sets kabto.more itself
OFFER = "()=>{const e=new Event('beforeinstallprompt',{cancelable:true});e.prompt=async()=>{window.asked=(window.asked||0)+1};e.userChoice=Promise.resolve({outcome:'accepted'});dispatchEvent(e)}"
def t_install(p):
    connect(p); mode['v'] = 'text'; p.evaluate(OFFER); p.wait_for_timeout(200); expect(p.locator('#hint')).to_have_count(0); ask(p, 'Hi'); expect(p.locator('#hint')).to_contain_text('Install Kabto'); idle(p); shot(p, 'install'); p.get_by_role('button', name='No thanks').click()
    ask(p, 'Hi again'); idle(p); p.wait_for_timeout(1500); expect(p.locator('#hint')).to_have_count(0); p.reload(); p.evaluate(OFFER); ask(p, 'And again'); idle(p); p.wait_for_timeout(1500); expect(p.locator('#hint')).to_have_count(0)
    p.click('[data-go=settings]'); p.click('#set-install'); assert p.evaluate('window.asked') == 1; expect(p.locator('#set-install')).to_have_count(0)
def t_open_file(p): expect(p.locator('#file-chips')).to_contain_text('notes.txt'); expect(p.locator('#input')).to_be_focused()
def kept(p): p.evaluate('navigator.serviceWorker.ready.then(()=>1)'); [p.wait_for_timeout(100) for _ in range(100) if not p.evaluate('!!navigator.serviceWorker.controller')] # the app is on this device now
def t_offline(p):
    kept(p); p.context.set_offline(True); p.reload(); expect(p.locator('#suggestions button').first).to_be_visible()
    for part in ('agent', 'models', 'skills', 'extensions', 'game', 'scene', 'teach', 'seal', 'web', 'settings'): p.click(f'[data-go={part}]'); expect(p.locator(f'#view-{part} :is(h1, input, button)').first).to_be_visible(timeout=20000); expect(p.locator('#toast')).not_to_contain_text('did not load')
def t_slow_line(p): # the page itself hangs: after a few seconds the copy opens
    kept(p); late['s'] = 30; t = time.time(); p.goto(URL, wait_until='commit', timeout=15000); expect(p.locator('#suggestions button').first).to_be_visible(timeout=15000); late['s'] = 0; assert 3 < time.time() - t < 12, time.time() - t

late = {'s': 0}; plain = App.do_GET
def slowly(s): time.sleep(late['s']); plain(s)
App.do_GET = slowly
CORES = ";Object.defineProperty(navigator,'hardwareConcurrency',{value:%d});Object.defineProperty(navigator,'deviceMemory',{value:%s})"
SETUP = {'slow_computer': NO_GPU + CORES % (8, 8), 'weak_computer': NO_GPU + CORES % (2, 8), 'weak_french': GPU + CORES % (8, 4) + ";Object.defineProperty(navigator,'language',{value:'fr-FR'})", 'private': "navigator.storage.getDirectory=async()=>{throw new Error('no')}", 'open_file': "Object.defineProperty(globalThis,'launchQueue',{value:{setConsumer(f){setTimeout(()=>f({files:[{getFile:async()=>new File(['hello from a file'],'notes.txt',{type:'text/plain'})}]}),50)}}})"}
os.makedirs(ROOT / 'tests/shots', exist_ok=True); bad = 0
with sync_playwright() as pw:
    b = pw.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    for name, fn in [(k[2:], v) for k, v in list(globals().items()) if k.startswith('t_')]:
        if mine and not any(o in name for o in mine): continue
        hub.update(log=[], down=False); view = {**pw.devices['Pixel 7'], 'viewport': {'width': 390, 'height': 844}} if name.startswith('phone') else {'viewport': {'width': 1200, 'height': 800}}
        c = b.new_context(service_workers='allow' if name in ('offline', 'slow_line') else 'block', **view); c.add_init_script(SETUP.get(name, GPU + CORES % (8, 8))); c.add_init_script("try { localStorage['kabto.more'] ??= 'open'; } catch {}"); c.route('**/js/browser.js', lambda r: r.fulfill(body=BROWSER, content_type='text/javascript')); c.route('**/vendor/transformers.min.js', lambda r: r.fulfill(body=LIB, content_type='text/javascript', headers={'Cross-Origin-Resource-Policy': 'same-origin'}))
        p = c.new_page(); p.set_default_timeout(8000); errs = []; p.on('pageerror', lambda e: errs.append(str(e))); p.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Content Security' in m.text else None)
        try: p.goto(URL); p.wait_for_timeout(300); fn(p); assert not errs, errs; print('ok   ', name, flush=True)
        except Exception as e: bad += 1; print('FAIL ', name, '\n      ', (str(e) or traceback.format_exc())[:700].replace('\n', '\n       '), flush=True); p.screenshot(path=str(ROOT / f'tests/shots/fail_{name}.png'))
        c.close()
    b.close()
print('FAILED' if bad else 'all passed', bad or ''); sys.exit(bool(bad))
