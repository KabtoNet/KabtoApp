#!/usr/bin/env python3
"""The three examples in the built app, with clicks, the way their pages tell it. Run, after sh build.sh:
python3 docs/examples/check_app.py       needs Playwright and Node. --shots saves pictures in tests/shots/"""
import re, subprocess, sys, threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
HERE = Path(__file__).resolve().parent; ROOT = HERE.parent.parent; SHOTS = ROOT / 'tests/shots'

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
site = ThreadingHTTPServer(('localhost', 0), partial(Quiet, directory=str(ROOT / 'dist'))); threading.Thread(target=site.serve_forever, daemon=True).start()
running = []
def start(file):
    p = subprocess.Popen(['node', str(HERE / file), '0'], stdout=subprocess.PIPE, text=True); running.append(p)
    return re.search(r'http:\S+', p.stdout.readline())[0]
def shot(page, name):
    if '--shots' in sys.argv: SHOTS.mkdir(exist_ok=True); page.screenshot(path=str(SHOTS / f'example-{name}.png'))

try:
    model, tools = start('provider/server.mjs'), start('mcp-extension/server.mjs')
    with sync_playwright() as pw:
        browser = pw.chromium.launch(); p = browser.new_page(viewport={'width': 1200, 'height': 800}); p.set_default_timeout(8000)
        wrong = []; p.on('pageerror', lambda e: wrong.append(str(e)))
        p.goto(f'http://localhost:{site.server_port}/app/'); answer = p.locator('.msg.assistant').last
        def ask(text): p.fill('#input', text); p.keyboard.press('Enter')

        # provider/README.md: the stand-in as "Other service"
        p.click('#more') # Models, Skills and Extensions are behind More in the sidebar
        p.click('[data-go=models]'); p.locator('#model-custom summary').click(); p.fill('#custom-url', model); p.click('#custom-use')
        expect(p.locator('#connection')).to_contain_text('example-model'); p.click('[data-go=chat]')
        ask('Hello there'); expect(answer).to_contain_text('You said: Hello there'); shot(p, 'provider'); print('ok    provider')

        # skill/README.md: import the file, turn it on, use it by its name
        p.click('[data-go=skills]'); p.get_by_role('button', name='Import a skill').click(); p.locator('dialog input[type=file]').set_input_files(str(HERE / 'skill/SKILL.md'))
        expect(p.locator('dialog')).to_contain_text('Read it before you save it'); expect(p.locator('dialog pre')).to_contain_text('not said'); shot(p, 'skill')
        p.get_by_role('button', name='Save this skill').click(); on = p.get_by_label('Use meeting-notes'); expect(on).not_to_be_checked(); on.click(); expect(on).to_be_checked()
        p.click('[data-go=chat]'); ask('/meeting-notes Ana calls the printer on Friday'); expect(answer).to_contain_text('I was told to use the skill meeting-notes'); print('ok    skill')

        # mcp-extension/README.md: add the address, ask, allow
        p.click('[data-go=extensions]'); p.get_by_role('button', name='Add an extension').click(); box = p.locator('dialog[open]')
        box.get_by_label('Server address').fill(tools); box.get_by_label('Name', exact=True).fill('Notes'); box.get_by_role('button', name='Connect', exact=True).click()
        expect(p.locator('#view-extensions')).to_contain_text('Notes'); p.click('[data-go=chat]')
        ask('note: buy milk'); expect(p.locator('#thread')).to_contain_text('What leaves this device'); expect(p.locator('#thread')).to_contain_text('buy milk'); shot(p, 'extension')
        p.get_by_role('button', name='Allow once').click(); expect(answer).to_contain_text('Kept as note 1.'); print('ok    extension')
        assert not wrong, wrong; browser.close()
finally:
    for r in running: r.terminate()
