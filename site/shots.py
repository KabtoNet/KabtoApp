#!/usr/bin/env python3
"""Makes the pictures of the app for the site: site/assets/shots/*.webp. Run after sh build.sh: python3 site/shots.py
The app is the real one from dist/. The model is the stand-in from docs/examples/provider/server.mjs. The answers in the pictures are
written below, by us, so the site says "example answer" beside them. Needs Playwright, Pillow and Node. build.sh leaves this file out."""
import functools, io, json, pathlib, subprocess, sys, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from PIL import Image
from playwright.sync_api import expect, sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT, DOCS = ROOT / 'site/assets/shots', ROOT / 'tests/library'
MODEL = 8098
ANSWERS = { # the beginning of the question: its answers, one after another
    'How much is the deposit': ['The security deposit is 1,880 euros. The owner gives it back within two months after the keys are returned. Damage that goes beyond normal wear is taken out of it, with a bill as proof.'],
    'Plan a weekend': ['**Saturday**\n\n- Morning: walk through the old town\n- Afternoon: one museum, not three\n- Evening: dinner by the harbour\n\n**Sunday**\n\n- Morning: the market\n- Afternoon: train home',
                       '**Saturday, if it rains**\n\n- Morning: the covered market\n- Afternoon: the maritime museum\n- Evening: a small cinema\n\n**Sunday**\n\n- Morning: a long breakfast\n- Afternoon: train home'],
    'Turn my notes': ['1. Order the pump by Friday.\n2. Ask two people for a price.\n3. Tell the others on Monday.'],
}
used = {}


def model(route):
    """Our answer for a question from the list. Everything else goes on to the stand-in."""
    words = json.loads(route.request.post_data)['messages'][-1]['content']
    key = next((k for k in ANSWERS if k in words), None)
    if not key:
        return route.continue_()
    n = used[key] = used.get(key, -1) + 1
    parts = [{'choices': [{'index': 0, 'delta': {'content': ANSWERS[key][n % len(ANSWERS[key])]}, 'finish_reason': None}]}]
    route.fulfill(content_type='text/event-stream', headers={'Access-Control-Allow-Origin': '*'}, body=''.join(f'data: {json.dumps(p)}\n\n' for p in parts) + 'data: [DONE]\n\n')


def save(png, name, widths):
    picture = Image.open(io.BytesIO(png)).convert('RGB')
    for w in widths:
        small = picture.resize((w, round(picture.height * w / picture.width)), Image.LANCZOS) if w != picture.width else picture
        file = OUT / f'{name}-{w}.webp'
        small.save(file, quality=74, method=6)
        print(f'{file.name}: {small.width} x {small.height}, {file.stat().st_size / 1000:.0f} KB')


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    handler = functools.partial(SimpleHTTPRequestHandler, directory=str(ROOT / 'dist'))
    handler.func.log_message = lambda *a: None
    site = ThreadingHTTPServer(('localhost', 0), handler)
    threading.Thread(target=site.serve_forever, daemon=True).start()
    stand_in = subprocess.Popen(['node', str(ROOT / 'docs/examples/provider/server.mjs'), str(MODEL)], stdout=subprocess.PIPE)
    stand_in.stdout.readline() # it says when it is ready
    try:
        with sync_playwright() as pw:
            shoot(pw.chromium.launch(), f'http://localhost:{site.server_port}/app/')
    finally:
        stand_in.terminate()


def shoot(browser, url):
    c = browser.new_context(viewport={'width': 1200, 'height': 750}, device_scale_factor=2, service_workers='block', reduced_motion='reduce')
    p = c.new_page()
    p.set_default_timeout(15000)
    p.route('**/v1/chat/completions', model)
    done = lambda: (expect(p.locator('body[data-busy]')).to_have_count(0), p.wait_for_timeout(300))
    ask = lambda text: (p.fill('#input', text), p.keyboard.press('Enter'), done())
    calm = lambda: (p.mouse.move(2, 748), p.evaluate('document.activeElement.blur()'), p.wait_for_timeout(300))

    p.goto(url)
    p.click('#connection')
    p.get_by_role('button', name='Other service').first.click()
    p.fill('#custom-url', f'http://localhost:{MODEL}/v1')
    p.click('#custom-use')
    expect(p.locator('#connection')).to_contain_text('example-model')

    # a chat with versions
    p.add_style_tag(content='.msg-took, .work-time { display: none }') # the time of a stand-in says nothing about a model
    p.click('[data-go=chat]')
    ask('Turn my notes into tasks')
    p.click('#new-chat')
    ask('Plan a weekend by the sea')
    p.get_by_role('button', name='Try again').click()
    done()
    expect(p.locator('.msg.assistant').last).to_contain_text('2 of 2')
    calm()
    def answer(side):
        top, end = p.locator('.msg.user').last.bounding_box(), p.locator('.msg.assistant').last.bounding_box()
        return p.screenshot(clip={'x': end['x'] - side, 'y': top['y'] - 20, 'width': end['width'] + 2 * side, 'height': end['y'] + end['height'] - top['y'] + 36})
    save(answer(24), 'chat', (1100,))
    p.set_viewport_size({'width': 350, 'height': 1000})
    calm()
    save(answer(12), 'chat-phone', (700,))
    p.set_viewport_size({'width': 1200, 'height': 750})

    # the library
    p.click('[data-go=library]')
    p.locator('.drop input[type=file]').first.set_input_files([str(DOCS / f) for f in ('lease-flat-12.txt', 'fridge-manual.txt', 'garden-minutes.md')])
    expect(p.locator('.job')).to_contain_text('3 documents added')
    p.get_by_role('button', name='Rename').click()
    p.get_by_label('Name', exact=True).fill('Home')
    p.keyboard.press('Enter')
    p.get_by_role('button', name='Ask in a chat').click()
    ask('How much is the deposit, and when do I get it back?')
    expect(p.locator('.msg.assistant').last.locator('.cite').first).to_be_visible()
    calm()
    save(p.screenshot(), 'app', (1800, 1200))
    p.set_viewport_size({'width': 390, 'height': 620})
    p.wait_for_timeout(400)
    p.locator('.msg.user').last.evaluate('(n) => n.scrollIntoView({ block: "start" })')
    calm()
    save(p.screenshot(), 'app-phone', (780,))
    p.set_viewport_size({'width': 1200, 'height': 750})
    p.locator('.msg.assistant').last.locator('.cite').first.click()
    expect(p.locator('dialog .passage')).to_contain_text('1,880 euros')
    calm()
    save(p.locator('dialog[open]').screenshot(), 'passage', (1100,))
    p.set_viewport_size({'width': 350, 'height': 900})
    calm()
    save(p.locator('dialog[open]').screenshot(), 'passage-phone', (700,))


main()
