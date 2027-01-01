#!/usr/bin/env python3
"""Walks through every screen of dist/ at five sizes, and at one in the light theme and checks what a phone, a keyboard and a screen reader need:
nothing scrolls sideways, no text is cut, touch targets are 40 px high, text has a contrast of 4.5 to 1, every control has
a name, headings are in order. Then the keyboard: focus, dialogs, Escape, what is said aloud.
python3 tests/access_test.py [--shots] [--all: the slow screens at every size too] [part of the name of a screen]   Needs a build. Talks to no real service."""
import json, re, sys, threading, time, traceback
from http.server import BaseHTTPRequestHandler, SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / 'tests/shots/access'
only = [a for a in sys.argv[1:] if not a.startswith('-')]
shots = '--shots' in sys.argv

# ---------- stand-ins ----------
class Files(SimpleHTTPRequestHandler):
    def __init__(s, *a): super().__init__(*a, directory=str(ROOT / 'dist'))
    def log_message(s, *a): pass
ANSWER = '''## What it does

It reads a file with `readFile("notes.txt")`, then **counts** the words. See [the page](https://example.com).

- First, a list with an item that is long enough to go on to a second line on a phone
- Then another

```js
const words = (await readFile('a/very/long/path/to/some/notes.txt', { encoding: 'utf8' })).split(/\\s+/).filter(Boolean).length;
```

| Name | What it is | Price in euros | Where it is made | Weight |
|---|---|---|---|---|
| Green tea | A drink | 5 | Somewhere far away | 100 g |

$$x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a} + \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a} + \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$$

> Averyveryveryveryveryveryveryveryveryveryveryveryveryverylongwordthatdoesnotendbeforetheedge'''
class Model(BaseHTTPRequestHandler):
    slow = False
    def log_message(s, *a): pass
    def head(s, code, kind):
        s.send_response(code)
        for k, v in {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*, authorization, content-type, accept, mcp-session-id, mcp-protocol-version', 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS', 'Content-Type': kind, 'Connection': 'close'}.items(): s.send_header(k, v)
        s.end_headers()
    def js(s, o): s.head(200, 'application/json'); s.wfile.write(json.dumps(o).encode())
    def do_OPTIONS(s): s.head(200, 'text/plain')
    def do_GET(s): s.js({'object': 'list', 'data': [{'id': 'test-model'}]})
    def do_POST(s):
        q = json.loads(s.rfile.read(int(s.headers['content-length'])))
        if s.path == '/mcp': # one server for tools
            if 'id' not in q: s.head(202, 'text/plain'); return
            s.js({'jsonrpc': '2.0', 'id': q['id'], 'result': {'initialize': lambda: {'protocolVersion': q['params']['protocolVersion'], 'capabilities': {'tools': {}}, 'serverInfo': {'name': 'mock', 'version': '1'}},
                'tools/list': lambda: {'tools': [{'name': 'save_note', 'description': 'Saves a note', 'inputSchema': {'type': 'object', 'properties': {'text': {'type': 'string'}}}}]},
                'tools/call': lambda: {'content': [{'type': 'text', 'text': 'saved'}]}}.get(q['method'], dict)()}); return
        s.head(200, 'text/event-stream')
        def say(**d): s.wfile.write(f"data: {json.dumps({'choices': [{'index': 0, 'delta': d, 'finish_reason': None}]})}\n\n".encode()); s.wfile.flush()
        last = q['messages'][-1]
        tool = next((t['function']['name'] for t in q.get('tools', []) if 'note' in t['function']['name']), None)
        step = next((str(m['content']).split('Do step ')[1][0] for m in reversed(q['messages']) if 'Do step ' in str(m['content'])), None)
        try:
            if 'Save a note' in str(last['content']) and tool: say(tool_calls=[{'index': 0, 'id': 'c1', 'type': 'function', 'function': {'name': tool, 'arguments': '{"text": "hello"}'}}])
            elif 'Write a plan of' in str(last['content']): say(content='1. Work out the numbers with the calculator, for each of the three years\n2. Keep it as a note\n3. Say it in words')
            elif 'Do step 2' in str(last['content']) and tool: say(tool_calls=[{'index': 0, 'id': 'c1', 'type': 'function', 'function': {'name': tool, 'arguments': '{"text": "hello"}'}}])
            elif 'Write the result for the user now' in str(last['content']): say(content=ANSWER + '\n\nNOT DONE:\n- The price of next year')
            elif step: say(content='Done. ' * int(step) + ANSWER) # also when the Agent asks to correct it
            elif 'battery' in str(last['content']): say(content='A battery that is swollen, hot or smells sweet goes into the sand box outside at once. Never charge a battery that fell.')
            elif Model.slow:
                for i in range(12): say(content=f'word{i} '); time.sleep(.06)
            else: say(content=ANSWER)
            s.wfile.write(b'data: [DONE]\n\n')
        except OSError: pass
def serve(h):
    s = ThreadingHTTPServer(('localhost', 0), h); s.daemon_threads = True; threading.Thread(target=s.serve_forever, daemon=True).start(); return s.server_port
SITE, LLM = f'http://localhost:{serve(Files)}/', serve(Model)
URL = SITE + 'app/'

# ---------- what is checked on every screen ----------
CHECK = r'''(touch) => {
  const bad = [], W = document.documentElement.clientWidth;
  const top = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body; // behind an open dialog nothing counts
  const all = [...top.querySelectorAll('*')].filter((e) => !e.closest('svg') || e.matches('svg'));
  const says = (e) => `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${e.classList.length ? `.${[...e.classList].join('.')}` : ''} "${(e.getAttribute('aria-label') || e.innerText || e.value || '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`;
  const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !e.closest('[inert], .sr-only, .skip'); };
  const shown = all.filter(seen);

  // 1. Nothing goes over the edge, except in a box that is made to scroll: code, tables, formulas, a row of ideas.
  const ROLLS = 'pre, .md-table, .cat-table, .md-math, .scene-ideas, .table, .tabs, .doc-nav';
  if (document.scrollingElement.scrollWidth > W) bad.push(`the page is ${document.scrollingElement.scrollWidth} px wide in ${W}`);
  if (document.querySelector('#main') && document.querySelector('#composer') && document.scrollingElement.scrollHeight > innerHeight) bad.push('the page itself scrolls: something lies outside of its box');
  for (const e of shown) {
    const s = getComputedStyle(e);
    if (!e.matches(ROLLS) && e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(s.overflowX) && e.clientWidth && !e.matches('input, textarea, select')) bad.push(`scrolls sideways: ${says(e)}`);
    const r = e.getBoundingClientRect();
    if (e.closest('.steps')) continue; // squares outside of the frame of the site, cut by the page
    let clip = null; for (let p = e.parentElement; p; p = p.parentElement) if (getComputedStyle(p).overflowX !== 'visible') { clip = p; break; }
    if ((r.right > W + 1 || r.left < -1) && !(clip && clip !== document.body && clip !== document.documentElement) && s.position !== 'fixed') bad.push(`over the edge: ${says(e)}`);
  }

  // 2. No text is cut. A name that ends in dots has its whole text somewhere else.
  for (const e of shown) {
    const s = getComputedStyle(e), own = [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
    if (!own || e.matches('textarea, select, option')) continue;
    const wide = e.scrollWidth > e.clientWidth + 1 && s.display !== 'inline', tall = e.scrollHeight > e.clientHeight + 3 && s.display !== 'inline';
    if (wide && s.textOverflow === 'ellipsis') { if (!e.closest('[title], [aria-label], .chat-item, .menu-item, .row-main')) bad.push(`cut with dots, and nowhere whole: ${says(e)}`); }
    else if ((wide && /hidden|clip/.test(s.overflowX)) || (tall && /hidden|clip/.test(s.overflowY))) bad.push(`text is cut: ${says(e)}`);
    else if (e.matches('button, a, summary') && s.display !== 'inline' && (() => { const t = document.createRange(), b = e.getBoundingClientRect(); t.selectNodeContents(e); const r = t.getBoundingClientRect(); return r.width > b.width + 1 || r.height > b.height + 1; })()) bad.push(`text is larger than its button: ${says(e)}`);
  }

  // 3. What a finger has to hit is 40 px high. A link inside a sentence, and the number of a source, are as high as the line.
  const parts = shown.filter((e) => e.matches('button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [tabindex="0"]:not(pre, #thread, .table)') && !e.disabled);
  if (touch) for (const e of parts) {
    if (e.matches('.cite') || (e.matches('a') && getComputedStyle(e).display === 'inline')) continue;
    const box = e.matches('input[type=radio], input[type=checkbox]') ? e.closest('label') ?? e : e;
    e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const r = box.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (r.height >= 39.5) continue;
    const hits = (dy) => { const at = document.elementFromPoint(x, y + dy); return at && (box.contains(at) || at.closest('label')?.contains(box) || at.closest('label')?.control === box); };
    if (!(hits(-19) && hits(19))) bad.push(`${Math.round(r.height)} px high for a finger: ${says(e)}`);
  }

  // 4. Contrast, from the colours the browser worked out, with everything that lies under the text.
  const cv = CHECK_CANVAS.getContext('2d', { willReadFrequently: true });
  const memo = new Map();
  const rgba = (c) => { if (!memo.has(c)) { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; memo.set(c, [d[0], d[1], d[2], d[3] / 255]); } return memo.get(c); };
  const over = (a, b) => a.slice(0, 3).map((v, i) => v * a[3] + b[i] * (1 - a[3])).concat(1);
  const light = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
  const under = (e) => { const stack = []; for (let p = e; p; p = p.parentElement) { const s = getComputedStyle(p); if (s.backgroundImage !== 'none' || p.matches('.play')) return null; const c = rgba(s.backgroundColor); if (c[3]) stack.push(c); if (c[3] === 1) break; } return stack.reverse().reduce((b, c) => over(c, b), [17, 15, 14, 1]); };
  const measure = (e, pseudo) => {
    const s = getComputedStyle(e, pseudo), back = under(e);
    if (!back) return;
    let dim = 1; for (let p = e; p; p = p.parentElement) dim *= +getComputedStyle(p).opacity;
    const ink = rgba(pseudo || !e.matches('text') ? s.color : s.fill), text = over([...ink.slice(0, 3), ink[3] * dim], back);
    const [a, b] = [light(text), light(back)].sort((x, y) => y - x), ratio = (a + .05) / (b + .05), big = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.6 && +s.fontWeight >= 700);
    if (ratio < (big ? 3 : 4.5)) bad.push(`contrast ${ratio.toFixed(2)}: ${says(e)}${pseudo ?? ''}`);
  };
  for (const e of [...top.querySelectorAll('*')].filter(seen)) {
    if (e.closest('[data-photo]')) continue;
    if ([...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) && !e.matches('option, script, style')) measure(e);
    if (e.placeholder && !e.value) measure(e, '::placeholder');
    if (e.matches('input, textarea, select') && e.value && !e.matches('[type=radio], [type=checkbox], [type=file]')) measure(e);
  }

  // Nothing lies over the text of an empty chat.
  if (document.body.dataset.view === 'home' && top === document.body && !document.querySelector('.menu-box') && document.body.dataset.sidebar !== 'open') for (const e of document.querySelectorAll('#home > *, #suggestions button, .topbar button, #composer button')) {
    if (!seen(e)) continue;
    e.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    const r = e.getBoundingClientRect();
    for (const y of [r.top + 3, r.top + r.height / 2, r.bottom - 3]) { const at = document.elementFromPoint(r.left + r.width / 2, y); if (at && !e.contains(at) && !at.contains(e)) { bad.push(`${says(e)} is under ${says(at)}`); break; } }
  }

  // 5. Code looks like code.
  for (const e of shown) if (e.matches('code, .md-code pre') && !/^ui-monospace/.test(getComputedStyle(e).fontFamily)) bad.push(`code in ${getComputedStyle(e).fontFamily.slice(0, 20)}: ${says(e)}`);

  // 6. One h1, and no level left out on the way down.
  const heads = [...top.querySelectorAll('h1, h2, h3, h4, h5, h6, [role=heading]')].filter((e) => e.checkVisibility({ visibilityProperty: true }) && !e.closest('[inert]') && !e.closest('#sidebar')).map((e) => [+(e.getAttribute('aria-level') ?? e.tagName[1]), e]);
  if (top === document.body && !document.querySelector('#main > [inert]') && heads.filter(([n]) => n === 1).length !== 1) bad.push(`${heads.filter(([n]) => n === 1).length} headings of level 1`);
  let last = heads[0]?.[0] === 1 ? 0 : 1;
  for (const [n, e] of heads) { if (n > last + 1) bad.push(`a heading jumps from ${last} to ${n}: ${says(e)}`); if (!e.textContent.trim()) bad.push('an empty heading'); last = n; }
  const ids = [...document.querySelectorAll('[id]')].map((e) => e.id), twice = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (twice.length) bad.push(`the same id twice: ${[...new Set(twice)]}`);
  return [...new Set(bad)];
}'''.replace('CHECK_CANVAS', "(window.checkCanvas ??= document.createElement('canvas'))")
NEEDS_NAME = {'button', 'link', 'textbox', 'searchbox', 'checkbox', 'switch', 'radio', 'combobox', 'menuitem', 'img', 'image', 'dialog', 'DisclosureTriangle', 'spinbutton', 'slider', 'progressbar', 'application', 'navigation', 'complementary', 'tab', 'listbox', 'log'}

def names(p):
    """What the browser tells a screen reader: every control and picture has a name, and two buttons side by side do not have the same."""
    cdp = p.context.new_cdp_session(p); bad = []
    for n in cdp.send('Accessibility.getFullAXTree')['nodes']:
        role = n.get('role', {}).get('value')
        if n.get('ignored') or role not in NEEDS_NAME or (n.get('name', {}).get('value') or '').strip(): continue
        try: what = cdp.send('DOM.describeNode', {'backendNodeId': n['backendDOMNodeId']})['node']; what = f"{what['localName']} {what.get('attributes')}"
        except Exception: what = '?'
        bad.append(f'no name: {role} {what}')
    cdp.detach(); return bad
found, walked = [], 0
def look(p, where, touch):
    global walked
    p.wait_for_timeout(20); walked += 1
    if shots: SHOTS.mkdir(parents=True, exist_ok=True); p.screenshot(path=str(SHOTS / f"{where.replace(' ', '-').replace('/', '_')}.png"))
    for b in p.evaluate(CHECK, touch) + names(p): found.append((where, b))

# ---------- the walk ----------
SIZES = {'320': (320, 640, True), '390': (390, 844, True), '768': (768, 1024, True), '1280': (1280, 800, False), '200%': (640, 400, False), 'light': (391, 844, True)} # 1280 by 800 at 200 % has the room of 640 by 400
def sidebar(p, on):
    if p.evaluate("matchMedia('(max-width: 859.98px)').matches") and p.evaluate("document.body.dataset.sidebar === 'open'") != on: p.click('#menu'); p.wait_for_timeout(230)
def go(p, part):
    p.evaluate("(v) => document.querySelector(v === 'chat' ? '#back' : `#sidebar [data-go=${v}]`).click()", part); p.wait_for_selector(f'#view-{part}' if part != 'chat' else '#composer', state='visible')
def ask(p, text): p.fill('#input', text); p.keyboard.press('Enter')
idle = lambda p: expect(p.locator('body[data-busy]')).to_have_count(0, timeout=15000)
esc = lambda p: p.keyboard.press('Escape')
few = lambda p: p.viewport_size['width'] in (390, 768) and '--all' not in sys.argv # the long and slow screens are looked at in the other sizes
rows = lambda p, view: p.evaluate("(v) => document.querySelectorAll(`#view-${v} details.row`).forEach((d) => { d.open = true; })", view)
def chain(r): m = json.loads(r.request.post_data); r.fulfill(json={'jsonrpc': '2.0', 'id': m['id'], 'result': '0x' if m['method'] == 'eth_getCode' else '0x' + '0' * 63 + '1'} if isinstance(m, dict) else [{'jsonrpc': '2.0', 'id': x['id'], 'result': '0x' + '0' * 63 + '1'} for x in m])

def app_screens(p, see):
    see('home')
    turn = lambda: p.evaluate("() => document.querySelector('#private-on').click()"); turn(); see('home temporary'); turn(); sidebar(p, True); p.click('#more'); see('sidebar more'); p.click('#more'); sidebar(p, False)
    ask(p, 'What is a cat?'); expect(p.locator('#download-model')).to_be_visible(); see('first question'); p.locator('.get-more summary').click(); see('first question others')
    go(p, 'models'); expect(p.locator('#models-panel .get-model').first).to_be_visible(); see('models')
    one = {'created': 1790000000, 'context_length': 131072, 'architecture': {'input_modalities': ['text', 'image'], 'output_modalities': ['text']}, 'supported_parameters': ['tools']}; p.route('https://openrouter.ai/**', lambda r: r.fulfill(json={'data': [{**one, 'id': 'google/gemma-4-12b-it', 'name': 'Google: Gemma 4 12B', 'hugging_face_id': 'google/gemma-4-12b-it', 'pricing': {'prompt': '0', 'completion': '0'}}, {**one, 'id': 'z-ai/glm-5.3', 'name': 'Z.ai: GLM 5.3', 'hugging_face_id': 'zai-org/GLM-5.3', 'pricing': {'prompt': '0.000001', 'completion': '0.000003'}}]}))
    p.click('#all-models'); expect(p.locator('.cat-row')).to_have_count(2); p.click('[data-filter=fits]'); p.locator('.cat-memory select').select_option('16'); expect(p.locator('.cat-row')).to_have_count(1); p.click('[data-filter=fits]'); [b.click() for b in p.locator('.cat-row').get_by_role('button', name=re.compile('^Compare')).all()]; see('models all'); p.click('#cat-side'); see('models side by side'); esc(p)
    p.locator('.cat-row').get_by_role('button', name=re.compile('^Run')).click(); see('models run here'); esc(p); p.locator('.cat-row').get_by_role('button', name=re.compile('^Use ')).last.click(); see('models sign in'); esc(p); p.click('#pick-model'); p.click('#cat-show'); expect(p.locator('.cat-pick')).to_have_count(1); see('models pick'); esc(p); p.click('#all-models')
    rows(p, 'models'); few(p) or see('models open')
    p.fill('#custom-url', f'http://localhost:{LLM}/v1'); p.click('#custom-use'); expect(p.locator('#custom-status')).to_contain_text(re.compile(r'\w')); expect(p.locator('#connection')).to_contain_text('test-model')
    p.fill('#ollama-url', f'http://localhost:{LLM}/v1'); p.click('#ollama-use'); expect(p.locator('.conn')).to_have_count(2); see('models several'); go(p, 'extensions'); see('extensions'); p.get_by_role('button', name='Add an extension').click(); see('extensions add')
    f = p.locator('dialog[open] input'); f.nth(0).fill(f'http://localhost:{LLM}/mcp'); f.nth(1).fill('Notes'); p.locator('dialog[open]').get_by_role('button', name='Connect').click(); expect(p.locator('dialog[open]')).to_have_count(0); rows(p, 'extensions'); see('extensions open')
    go(p, 'chat'); p.evaluate("() => document.querySelector('#new-chat').click()"); ask(p, 'Tell me about a file reader'); idle(p); see('chat answer')
    ask(p, 'Save a note'); expect(p.get_by_role('button', name='Allow once')).to_be_enabled(); see('chat permission'); p.get_by_role('button', name='Allow once').click(); idle(p); p.locator('.work > summary').last.click(); p.locator('.work li summary').last.click(); see('chat tool call')
    p.get_by_role('button', name='Correct', exact=True).last.click(); see('dialog correct'); esc(p)
    p.click('#connection'); see('menu models'); esc(p); p.click('#open-extensions'); see('menu extensions'); esc(p)
    p.click('#open-skills'); see('dialog skills'); p.locator('dialog .pick').first.click()
    p.set_input_files('#attach-file', [{'name': 'a-file-with-a-rather-long-name-from-somebody-else.txt', 'mimeType': 'text/plain', 'buffer': b'Some words in a file. ' * 40}]); expect(p.locator('#file-chips .chip')).to_have_count(1); p.fill('#input', 'A question that is\nlonger than\nthree\nlines'); see('chat full message box')
    p.locator('#file-chips .cross').click(); p.locator('#skill-chip .cross').click(); p.fill('#input', '')
    ask(p, '0x779Ded0c9e1022225f8E0630b35a9b54bE713736'); idle(p); see('chat token failed')
    sidebar(p, True); see('sidebar'); p.locator('.chat-item').first.hover(); p.locator('.chat-more').first.click(); see('menu of a chat'); p.get_by_role('button', name=re.compile('^Rename')).last.click(); see('dialog rename'); esc(p)
    sidebar(p, True); p.locator('.chat-item').first.hover(); p.locator('.chat-more').first.click(); p.get_by_role('button', name='Delete chat').click(); see('dialog delete'); esc(p); sidebar(p, False)
    p.keyboard.press('Control+k'); p.fill('#search-words', 'file'); expect(p.locator('#search-found mark').first).to_be_visible(); see('dialog search'); esc(p)
    go(p, 'projects'); see('projects empty'); p.get_by_role('button', name='New project').click(); see('dialog project'); p.get_by_label('Name', exact=True).fill('A project with a rather long name for a phone'); p.keyboard.press('Enter'); expect(p.locator('#view-projects h1')).to_contain_text('rather long')
    p.set_input_files('#view-projects input[type=file]', [{'name': 'a-file-with-a-rather-long-name-from-somebody-else.txt', 'mimeType': 'text/plain', 'buffer': b'Some words in a file.'}]); expect(p.locator('#project-files li')).to_have_count(1); see('project'); p.get_by_role('button', name='New chat here').click(); see('home in a project'); ask(p, 'What is in the file?'); idle(p); see('chat in a project'); p.locator('.msg-ways').click(); see('menu other ways'); esc(p)
    sidebar(p, True); p.locator('.chat-item').first.hover(); p.locator('.chat-more').first.click(); p.get_by_role('button', name='Move to another project').click(); see('dialog move'); esc(p); sidebar(p, False); go(p, 'projects'); see('projects'); p.locator('.project-row').click(); p.get_by_role('button', name='Delete', exact=True).click(); see('dialog delete project'); esc(p)
    go(p, 'skills'); see('skills'); few(p) or (rows(p, 'skills'), see('skills open')); p.get_by_role('button', name='Write a skill').click(); see('dialog skill'); esc(p)
    p.get_by_role('button', name=re.compile('^Import')).first.click(); see('dialog import'); p.set_input_files('dialog[open] input[type=file]', {'name': 'SKILL.md', 'mimeType': 'text/markdown', 'buffer': b'---\nname: Tea\ndescription: Makes tea.\n---\nBoil water, then wait.'}); expect(p.locator('dialog[open] h3')).to_be_visible(); see('dialog import read'); esc(p)
    go(p, 'library'); expect(p.locator('.drop').first).to_be_visible(); see('library empty'); p.locator('.drop input[type=file]').first.set_input_files([{'name': n, 'mimeType': '', 'buffer': (ROOT / 'tests/library' / n).read_bytes()} for n in ('handbook.md', 'lease-flat-12.txt')] + [{'name': 'x.png', 'mimeType': 'image/png', 'buffer': b'\x89PNG' + bytes(300)}]); expect(p.locator('.job')).to_contain_text('added'); expect(p.locator('.docs li')).to_have_count(2)
    p.get_by_label('Search this collection').fill('battery'); p.keyboard.press('Enter'); expect(p.locator('.hits .pick').first).to_be_visible(); see('library'); p.locator('.hits .pick').first.click(); see('dialog passage'); esc(p); p.get_by_role('button', name='Rename').click(); see('dialog library name'); esc(p); p.get_by_role('button', name=re.compile('^Paste')).first.click(); see('dialog paste'); esc(p)
    p.get_by_role('button', name='Ask in a chat').click(); expect(p.locator('#library-chip')).to_be_visible(); see('home with a library'); ask(p, 'What about the battery?'); idle(p); see('chat library')
    A = p.locator('#view-agent'); go(p, 'agent'); expect(p.locator('#agent-task')).to_be_visible(); p.locator('#view-agent input[type=file]').set_input_files({'name': 'a-file-with-a-rather-long-name-from-somebody-else.txt', 'mimeType': 'text/plain', 'buffer': b'Some words in a file. ' * 40}); expect(p.locator('.agent-file')).to_have_count(1); see('agent'); A.get_by_role('button', name='Limits').click(); see('dialog agent limits'); esc(p)
    p.fill('#agent-task', 'Work out what I have after one, two and three years when I save 100 euros a month, and save it as a note with averyveryveryverylongwordthatdoesnotendbeforetheedge'); p.keyboard.press('Enter'); expect(p.locator('.agent-step-text')).to_have_count(3); see('agent plan'); A.get_by_role('button', name='Start').click(); expect(p.get_by_role('button', name='Allow once')).to_be_enabled(); see('agent permission'); p.get_by_role('button', name='Pause').click(); expect(A).to_contain_text('You paused it'); see('agent paused'); A.get_by_role('button', name='Go on').click(); p.get_by_role('button', name='Deny').click(); expect(A).to_contain_text('What is missing')
    p.evaluate("() => document.querySelectorAll('#view-agent details').forEach((d) => { d.open = true; })"); see('agent finished'); A.get_by_role('button', name='All tasks').click(); expect(p.locator('.agent-open')).to_have_count(1); see('agent tasks')
    go(p, 'web'); p.evaluate("() => { window.open = () => null; }"); p.fill('#web-input', 'example.com/a/long/address/that/goes/on'); p.keyboard.press('Enter'); see('web')
    go(p, 'settings'); see('settings'); p.click('#look-health'); expect(p.locator('#view-settings .facts')).to_contain_text('Browser'); see('settings health'); p.get_by_role('button', name=re.compile('eyboard|hortcuts')).first.click(); see('dialog keys'); esc(p)
    report = {'address': '0x779Ded0c9e1022225f8E0630b35a9b54bE713736', 'chainId': 196, 'block': 12345678, 'name': 'A token with a long name', 'symbol': 'LONG', 'decimals': 6, 'supply': '1,000,000.5', 'summary': 'Two things to look at.', 'readAt': 1767000000000, 'checks': [{'id': f'c{i}', 'title': 'Who can make more of it', 'state': s, 'text': 'Someone can. The limit of this check is said here.'} for i, s in enumerate(('ok', 'flag', 'unknown'))]}
    p.set_input_files('#view-settings input[type=file]', {'name': 'k.json', 'mimeType': 'application/json', 'buffer': json.dumps({'app': 'kabto', 'version': 1, 'chats': [{'id': 'report-chat-1', 'title': 'Token report', 'createdAt': 1767000000000, 'updatedAt': 1967000000000, 'messages': [{'id': 'm1', 'role': 'user', 'content': 'What is this token?', 'ts': 1}, {'id': 'm2', 'role': 'token', 'content': '', 'ts': 2, 'report': report}]}]}).encode()}); expect(p.locator('#toast')).to_contain_text('Loaded: 1 chat')
    sidebar(p, True); p.locator('.chat-open', has_text='Token report').click(); expect(p.locator('.report')).to_be_visible(); see('chat token')
    url, words = 'https://en.wikipedia.org/wiki/Tea', 'In 1662 Catherine of Braganza brought tea to the English court.' # a page kept with a chat, and the panel that shows it
    page = {'url': url, 'title': 'Tea - Wikipedia', 'text': f'# Tea\n\nTea is a drink.\n\n- green\n- black\n\n| Kind | Price |\n| Green | 5 |\n\n## Trade\n{words}\n\n```\nboil(water)\n```\n\n' + 'More about cups and pots. ' * 200, 'links': [{'text': 'A link with some words', 'url': 'https://en.wikipedia.org/wiki/Cup'}], 'at': 1767000000000, 'cut': True, 'by': 'wikipedia'}
    go(p, 'settings'); p.set_input_files('#view-settings input[type=file]', {'name': 'w.json', 'mimeType': 'application/json', 'buffer': json.dumps({'app': 'kabto', 'version': 1, 'chats': [{'id': 'web-chat-1', 'title': 'Tea chat', 'createdAt': 1767000000000, 'updatedAt': 1967000000001, 'pages': [page], 'messages': [{'id': 'w1', 'role': 'user', 'content': 'When did tea come?', 'ts': 1}, {'id': 'w2', 'role': 'assistant', 'content': 'Catherine of Braganza brought tea to the English court in 1662 [1].', 'ts': 2, 'web': True, 'read': {'n': 1, 'all': 1}, 'sources': [{'file': 'Tea - Wikipedia', 'at': 'Trade', 'text': words, 'url': url}]}]}]}).encode()})
    sidebar(p, True); p.locator('.chat-open', has_text='Tea chat').click(); p.locator('.cite').click(); expect(p.locator('#web-panel mark')).to_be_visible(); p.locator('.web-links summary').click(); see('chat web page'); p.get_by_role('button', name='Close the pages').click(); expect(p.locator('#web-panel')).to_be_hidden()
    go(p, 'create'); expect(p.locator('#create-go')).to_be_visible(); see('create'); p.route(re.compile(r'^https://\w+\.(xlayer|okx)'), chain); go(p, 'teach'); expect(p.locator('#teach-text')).to_be_visible(); p.get_by_role('button', name='Try it with small stories').click(); see('teach')
    if few(p): go(p, 'seal'); expect(p.get_by_role('button', name='Make a key')).to_be_visible(); see('seal'); return # the slow ones only at the other sizes
    go(p, 'seal'); expect(p.get_by_role('button', name='Make a key')).to_be_visible(); see('seal'); p.get_by_role('button', name='Make a key').click(); see('dialog key'); p.fill('#pass-1', 'ten letters or more'); p.fill('#pass-2', 'ten letters or more'); p.get_by_role('button', name='Make the key').click()
    p.get_by_role('button', name='Save the file').click(); see('dialog backup'); p.get_by_role('button', name='I have the file').click(); expect(p.locator('.maker-code')).to_be_visible()
    p.set_input_files('#seal-what', {'name': 'a.txt', 'mimeType': 'text/plain', 'buffer': b'mine'}); p.get_by_role('button', name='Seal it').click()
    with p.expect_download() as d: p.get_by_role('button', name='Save the seal').click()
    global SEAL; SEAL = seal = {'name': 'a.txt.seal.json', 'mimeType': 'application/json', 'buffer': Path(d.value.path()).read_bytes()}
    p.set_input_files('#seal-check', [{'name': 'a.txt', 'mimeType': 'text/plain', 'buffer': b'mine'}, seal]); expect(p.locator('#seal-result h3')).to_be_visible(); see('seal checked'); p.set_input_files('#seal-check', [{'name': 'a.txt', 'mimeType': 'text/plain', 'buffer': b'not'}, seal]); expect(p.locator('#seal-result h3')).to_have_text('This is not the file that was sealed'); see('seal other file'); p.get_by_role('button', name=re.compile('stolen|End')).first.click(); see('dialog end key'); esc(p)
    pic, plan = 'data:image/webp;base64,AA', {'name': 'Blue Shale', 'ticker': 'SHALE', 'about': 'A small stone from the hills.'} # a launch that asks for the launchpad, and one on Flap with its tax shared
    p.evaluate("l=>localStorage['kabto.launch']=JSON.stringify(l)", [{'id': 'a', 'plan': plan, 'small': pic, 'asked': 'pad', 'skipped': [], 'talk': [{'who': 'kabto', 'text': 'Where do you want to launch it?'}]}, {'id': 'b', 'plan': {**plan, 'name': 'Flint', 'pad': 'flap', 'tax': '5', 'dex': 'Uniswap', 'split': {'creator': 50, 'burn': 50}}, 'small': pic, 'skipped': ['website', 'x', 'telegram', 'split'], 'talk': [{'who': 'kabto', 'text': 'Everything is there.'}]}])
    p.goto(URL + '#v=launch'); p.reload(); expect(p.locator('#launch-compare .launch-pad')).to_have_count(3); see('launch compare')
    p.get_by_role('button', name='My launches').click(); p.locator('.menu-item', has_text='Flint').click(); expect(p.locator('#launch-flow')).to_be_visible(); see('launch flow'); p.locator('.launch-more summary').click(); expect(p.locator('#launch-compare-form')).to_be_visible(); see('launch flow compare')
    if p.viewport_size['width'] == 391 and '--all' not in sys.argv: return
    go(p, 'scene'); expect(p.locator('#view-scene .scene-ideas button').first).to_be_visible(timeout=20000); see('3d'); p.fill('#scene-input', 'a zebra'); p.keyboard.press('Enter'); see('3d not known'); p.get_by_role('button', name='Save', exact=True).click(); see('menu 3d save'); esc(p)
    go(p, 'game'); expect(p.locator('.play-go')).to_be_visible(timeout=30000); p.fill('#game-input', 'a fox collects gems'); p.keyboard.press('Enter'); expect(p.locator('.game-busy')).to_be_hidden(timeout=20000); see('game'); p.get_by_role('button', name=re.compile('^(Save|Share)')).click(); see('menu game'); esc(p)
    p.click('.play-go'); p.wait_for_timeout(200); see('game playing'); p.keyboard.press('Escape'); expect(p.locator('.play-panel h2')).to_be_visible(); see('game paused')

SEAL = None
PAGES = ['index.html', 'privacy.html', 'docs/index.html', 'docs/models.html', 'docs/roadmap.html', 'docs/works-with.html', 'docs/seal.html', '404.html', 'app/xlayer.html', 'app/prize.html', 'app/market.html', 'app/check.html']
def site_screens(p, see):
    p.route(re.compile(r'^https://\w+\.(xlayer|okx)'), chain)
    for page in PAGES if p.viewport_size['width'] != 768 or '--all' in sys.argv else PAGES[:1] + PAGES[-1:]: p.goto(SITE + page, wait_until='load'); p.wait_for_timeout(150); see(f'site {page}')
    if SEAL: p.set_input_files('#seal-check', [{'name': 'a.txt', 'mimeType': 'text/plain', 'buffer': b'mine'}, SEAL]); expect(p.locator('#seal-result h3')).to_be_visible(); see('site app/check.html answer')

# ---------- the keyboard, and what is said aloud ----------
FOCUS = '''() => { const e = document.activeElement; if (!e || e === document.body) return null;
  const r = e.getBoundingClientRect(), s = getComputedStyle(e), box = e.closest('#composer, .scene-form, .agent-box, .ask, .bar-row, .get-model');
  const ring = (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2) || (box && e.matches('input, textarea, select'));
  return { who: `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}.${e.className} "${(e.getAttribute('aria-label') || e.innerText || '').trim().slice(0, 30)}"`, key: e.id || e.outerHTML.slice(0, 200), ring,
    seen: r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && e.checkVisibility({ visibilityProperty: true }) }; }'''
def tabs(p, where, most=90):
    """Goes through a page with Tab: every stop can be seen and has a ring around it."""
    got = []
    if where == 'drawer': p.focus('#new-chat'); p.keyboard.press('Shift+Tab')
    else: p.focus('.skip')
    for n in range(most):
        if n: p.keyboard.press('Tab')
        at = p.evaluate(FOCUS)
        if not at or (got and at['key'] == got[0]['key']): break
        got.append(at)
        if not at['seen']: found.append((where, f"has the focus and cannot be seen: {at['who']}"))
        elif not at['ring']: found.append((where, f"has the focus and no ring: {at['who']}"))
    return [g['who'] for g in got]
who = lambda p: p.evaluate("() => { const e = document.activeElement; return e?.id || e?.className || e?.tagName; }")
def need(ok, where, what):
    if not ok: found.append((where, what))
def opens(p, where, button, inside='dialog[open]'):
    """The focus goes into what a button opens, stays there, and comes back with Escape."""
    b = p.locator(button).first; b.focus(); p.keyboard.press('Enter'); p.wait_for_selector(inside); p.wait_for_timeout(60)
    within = "(q) => !!document.querySelector(q)?.contains(document.activeElement)"
    need(p.evaluate(within, inside), where, f'{button}: the focus does not go into what opens')
    if 'dialog' in inside:
        for _ in range(12):
            p.keyboard.press('Tab')
            if not (p.evaluate(within, inside) or p.evaluate('document.activeElement === document.body')): found.append((where, f'{button}: Tab leaves the dialog')); break
    p.keyboard.press('Escape'); expect(p.locator(inside)).to_have_count(0); p.wait_for_timeout(30)
    need(b.evaluate('(e) => e === document.activeElement'), where, f'{button}: the focus does not come back, it is on {who(p)}')
def connect(p):
    go(p, 'models'); rows(p, 'models'); p.fill('#custom-url', f'http://localhost:{LLM}/v1'); p.click('#custom-use'); expect(p.locator('#connection')).to_contain_text('test-model'); go(p, 'chat')

def k_order(p):
    stops = tabs(p, 'keyboard home'); need(stops and 'skip' in stops[0], 'keyboard home', f'the first stop is not the skip link: {stops[:1]}')
    order = [next((i for i, s in enumerate(stops) if n in s), -1) for n in ('new-chat', '#private-on', '#search-chats', '#more', '"Settings"', '#menu', 'Make a game', '#input', '#attach')]; need(order == sorted(order) and -1 not in order, 'keyboard home', f'the order of the focus: {order}')
    for part in ('agent', 'models', 'skills', 'library', 'extensions', 'web', 'settings', 'teach', 'seal', 'create', 'scene', 'game'): go(p, part); p.wait_for_timeout(250); need(len(tabs(p, f'keyboard {part}')) > 13, f'keyboard {part}', 'Tab does not reach the page')
    p.evaluate("document.querySelector('.skip').click()"); need(p.evaluate("document.activeElement.tagName") == 'H1', 'keyboard game', 'the skip link does not go to the page')
def k_dialogs(p):
    connect(p); ask(p, 'One'); idle(p); go(p, 'chat')
    for b in ('#open-skills', '#rename', '.msg.assistant .msg-actions button:nth-child(4)'): opens(p, 'dialogs', b)
    for b in ('#connection', '#open-extensions', '.chat-more'): opens(p, 'menus', b, '.menu-box')
    p.focus('#connection'); p.keyboard.press('Enter'); p.wait_for_selector('.menu-box'); p.locator('.menu-box button').last.focus(); p.keyboard.press('Tab'); expect(p.locator('.menu-box')).to_have_count(0); need(who(p) in ('connection', 'open-skills'), 'menus', f'Tab at the end of a menu goes to {who(p)}')
    for part, b in (('settings', '#view-settings .get-row button:text("Show the shortcuts")'), ('extensions', '#view-extensions .get-row .btn-main'), ('skills', '#view-skills .get-row .btn-main'), ('seal', '#seal-make .btn-main')): go(p, part); opens(p, f'dialogs {part}', b)
    # Deleting: the button that opened it is gone, and the focus is not lost.
    go(p, 'chat'); p.focus('.chat-more'); p.keyboard.press('Enter'); p.get_by_role('button', name='Delete chat').click(); p.locator('dialog .btn-danger').click(); expect(p.locator('.chat-item')).to_have_count(0); p.wait_for_timeout(300); need(who(p) != 'BODY', 'dialogs', 'the focus is lost after a deletion')
def k_permission(p):
    p.set_viewport_size({'width': 1280, 'height': 640}); go(p, 'extensions'); p.get_by_role('button', name='Add an extension').click(); f = p.locator('dialog[open] input'); f.nth(0).fill(f'http://localhost:{LLM}/mcp'); f.nth(1).fill('Notes'); p.locator('dialog[open]').get_by_role('button', name='Connect').click(); expect(p.locator('dialog[open]')).to_have_count(0); connect(p)
    ask(p, 'Tell me about a file reader'); idle(p)
    for height in (640, 1100): # too little room for the whole question, then enough
        p.set_viewport_size({'width': 1280, 'height': height}); ask(p, 'Save a note'); expect(p.get_by_role('button', name='Allow once')).to_be_enabled(); at = p.evaluate(FOCUS)
        need(p.evaluate("() => { const t = document.querySelector('#thread').getBoundingClientRect(), r = document.activeElement.getBoundingClientRect(), h = document.querySelector('.call-title').getBoundingClientRect(); return !!document.activeElement.closest('.call') && r.top >= t.top && r.top < t.bottom && h.top >= t.top && h.bottom <= t.bottom && [...document.querySelectorAll('.call .get-row button')].every((b) => b.getBoundingClientRect().bottom <= t.bottom); }"), 'permission', f"the question, or what has the focus, is not on the screen: {at and at['who']}")
        p.keyboard.press('Escape'); idle(p); expect(p.locator('.work').last).to_contain_text('You denied')
def k_said(p):
    connect(p); p.wait_for_timeout(200)
    p.evaluate("() => { window.heard = []; new MutationObserver(() => { const t = document.querySelector('#said').textContent; if (t) heard.push(t); }).observe(document.querySelector('#said'), { childList: true, characterData: true, subtree: true }); }")
    Model.slow = True; ask(p, 'Count'); expect(p.locator('.msg.assistant')).to_contain_text('word5'); need(p.evaluate('document.getAnimations().length') == 0, 'reduced motion', 'something moves while an answer is written')
    idle(p); Model.slow = False; p.wait_for_timeout(250); heard = p.evaluate('heard'); need(len(heard) == 2 and heard[0] == 'Thinking' and heard[1].startswith('word0 word1') and heard[1].endswith('word11'), 'said aloud', f'{heard}')
    live = p.evaluate("[...document.querySelectorAll('#main [aria-live], #main [role=status], #main [role=log], #main [role=alert]')].filter((e) => e.getAttribute('aria-live') !== 'off' && e.closest('#thread')).length"); need(live == 0, 'said aloud', 'the chat itself is read while it is written')
    ask(p, 'Tell me about a file reader'); idle(p); p.wait_for_timeout(250); need(p.evaluate("[...document.querySelectorAll('#thread :is(h1, h2, h3, h4)')].map((h) => h.getAttribute('aria-level') ?? h.tagName[1]).join('')") == '22223', 'headings', 'You and the model are not headings of level 2, with those of the answer under them')
    p.focus('.chat-open'); p.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); p.wait_for_timeout(200); need(who(p) == 'chat-open', 'sidebar', 'the focus is lost when the list of chats is drawn again')
def k_room(p):
    need(p.evaluate("document.querySelector('#chat-list').clientHeight") >= 340, 'sidebar', f"{p.evaluate('''document.querySelector('#chat-list').clientHeight''')} px for the list of chats")
def k_phone(p):
    p.click('#menu'); p.wait_for_timeout(50); need(who(p) == 'new-chat', 'drawer', f'the focus is on {who(p)}'); stops = tabs(p, 'drawer'); need(not [s for s in stops if '#input' in s or '#temporary' in s], 'drawer', 'Tab reaches what lies under it'); p.focus('#new-chat'); p.keyboard.press('Escape'); need(who(p) == 'menu', 'drawer', 'Escape does not go back to the button')
    connect(p); ask(p, 'One'); idle(p)
    # iOS: the page keeps its height, only visualViewport says what the keyboard leaves.
    p.focus('#input'); p.evaluate("() => { Object.defineProperty(visualViewport, 'height', { get: () => window.left ?? innerHeight }); window.left = 420; visualViewport.dispatchEvent(new Event('resize')); }"); p.wait_for_timeout(80)
    need(p.evaluate("document.querySelector('#composer').getBoundingClientRect().bottom <= 420 && document.querySelector('.topbar').getBoundingClientRect().top === 0"), 'keyboard of a phone', 'the message box is under it')
    p.evaluate("() => { window.left = undefined; visualViewport.dispatchEvent(new Event('resize')); }"); p.click('#rename'); p.evaluate("() => { window.left = 420; visualViewport.dispatchEvent(new Event('resize')); }"); p.wait_for_timeout(80); need(p.evaluate("document.querySelector('dialog').getBoundingClientRect().bottom <= 421"), 'keyboard of a phone', 'a dialog is under it'); esc(p)
    p.evaluate("() => { window.left = undefined; document.activeElement.blur(); visualViewport.dispatchEvent(new Event('resize')); }")
    p.click('#connection'); expect(p.locator('.menu-box')).to_be_visible(); p.set_viewport_size({'width': 390, 'height': 600}); p.wait_for_timeout(80); need(p.locator('.menu-box').count() == 1, 'keyboard of a phone', 'a menu closes when the keyboard goes away'); esc(p)
    p.click('#menu'); p.locator('.chat-open').first.click(); p.wait_for_timeout(100); need(who(p) == 'thread', 'keyboard of a phone', 'opening a chat opens the keyboard')
def k_notch(p):
    p.context.new_cdp_session(p).send('Emulation.setSafeAreaInsetsOverride', {'insets': {'top': 47, 'bottom': 34, 'left': 0, 'right': 0}}); p.wait_for_timeout(50)
    need(p.evaluate("document.querySelector('#menu').getBoundingClientRect().top >= 47 && innerHeight - document.querySelector('.composer-note').getBoundingClientRect().bottom + parseFloat(getComputedStyle(document.querySelector('.composer-note')).paddingBottom) >= 34"), 'notch', 'a control lies under it')
def k_colors(p): # Windows high contrast: what is drawn with a background only would be gone
    connect(p); ask(p, 'One'); idle(p); go(p, 'skills'); p.wait_for_selector('.switch:checked')
    gone = p.evaluate("""() => { const ground = getComputedStyle(document.body).backgroundColor, bad = []; document.querySelector('#open-skills').click();
      for (const [q, more] of [['.side-btn[aria-current]', null], ['.switch:checked', null], ['.chat-open[aria-current]', null]]) { const e = document.querySelector(q); if (!e || getComputedStyle(e, more).backgroundColor === ground) bad.push(q); } return bad; }"""); need(not gone, 'high contrast', f'not to be seen: {gone}')
    p.wait_for_selector('dialog .cross'); need(p.evaluate("getComputedStyle(document.querySelector('dialog .cross'), '::before').backgroundColor !== getComputedStyle(document.querySelector('dialog')).backgroundColor"), 'high contrast', 'the cross of a dialog'); p.screenshot(path=str(SHOTS / 'high-contrast-dialog.png')) if shots else None; esc(p); p.screenshot(path=str(SHOTS / 'high-contrast.png')) if shots else None
def k_site(p):
    for page in ('index.html', 'docs/models.html', 'privacy.html'): p.goto(SITE + page); p.wait_for_timeout(200); need(len(tabs(p, f'keyboard site {page}', 40)) > 12, f'keyboard site {page}', 'Tab does not go on')
    p.set_viewport_size({'width': 390, 'height': 844}); p.goto(SITE + 'index.html'); p.wait_for_timeout(200); p.focus('.menu-btn'); p.keyboard.press('Enter'); expect(p.locator('#menu')).to_be_visible(); p.keyboard.press('Tab'); need(p.evaluate("document.querySelector('#menu').contains(document.activeElement)"), 'menu of the site', 'the focus does not go into it')
    esc(p); expect(p.locator('#menu')).to_be_hidden(); need(p.evaluate("document.activeElement.className") == 'menu-btn', 'menu of the site', 'the focus does not come back')
KEYS = [(k_site, 1280, 800, {}), (k_order, 1280, 800, {}), (k_dialogs, 1280, 800, {}), (k_permission, 1280, 640, {}), (k_said, 1280, 800, {}), (k_room, 1280, 800, {}), (k_phone, 390, 844, {'has_touch': True, 'is_mobile': True}), (k_notch, 390, 844, {'has_touch': True, 'is_mobile': True}), (k_colors, 1280, 800, {'forced_colors': 'active'})]

GPU = "Object.defineProperty(navigator,'gpu',{value:{requestAdapter:async()=>({features:{has:()=>true},limits:{maxStorageBufferBindingSize:2e9,maxBufferSize:2e9}})}})" # so that the first question gets its card
began = time.time()
with sync_playwright() as pw:
    b = pw.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    def run(what, walk, url, theme='dark', **more):
        c = b.new_context(service_workers='block', reduced_motion='reduce', **more); c.add_init_script(GPU + f";try{{localStorage.setItem('kabto.theme','{theme}')}}catch{{}}"); p = c.new_page(); p.set_default_timeout(20000); p.route(re.compile('^https://'), lambda r: r.abort())
        try:
            if url: p.goto(url); expect(p.locator('#suggestions button').first).to_be_attached(); p.wait_for_timeout(150)
            walk(p)
        except Exception as e:
            found.append((what, f"STOPPED at line {[f.lineno for f in traceback.extract_tb(e.__traceback__) if 'access_test' in f.filename]}: {str(e)[:400]}")); (ROOT / 'tests/shots').mkdir(exist_ok=True); p.screenshot(path=str(ROOT / 'tests/shots/fail_access.png'))
        c.close(); print(what, f'{time.time() - began:.0f} s', flush=True)
    for size, (w, h, touch) in SIZES.items():
        def see(name):
            if not only or any(o in f'{size} {name}' for o in only): look(p_now[0], f'{size} {name}', touch)
        p_now = [None]
        for walk, url in ((app_screens, URL), (site_screens, None))[:1 if size == 'light' else 2]: # the site has one theme
            def go_on(p, walk=walk): p_now[0] = p; walk(p, see)
            if not only or any(size in o or not o.startswith('k_') for o in only): run(f'{size} {walk.__name__}', go_on, url, 'light' if size == 'light' else 'dark', viewport={'width': w, 'height': h}, has_touch=touch, is_mobile=touch)
    for k, w, h, more in KEYS:
        if not only or any(o in k.__name__ for o in only): run(k.__name__, k, URL, viewport={'width': w, 'height': h}, **more)
    b.close()
groups = {}
for where, what in found: groups.setdefault(what, []).append(where)
for what, where in groups.items(): print(f"{what}\n      {len(where)}: {', '.join(where[:6])}")
print(f'{walked} screens, {len(groups)} problems, {time.time() - began:.0f} s'); sys.exit(bool(found))
