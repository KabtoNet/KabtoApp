"""The cards of README.md: python3 site/cards.py. Needs Playwright and Pillow. The pictures inside them are of the real app."""
import base64, io, pathlib
from PIL import Image
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent; IMG = ROOT / 'docs/images'; OUT = IMG / 'cards'; OUT.mkdir(exist_ok=True)
uri = lambda p, kind: f'data:{kind};base64,' + base64.b64encode(p.read_bytes()).decode()
font = next(ROOT.glob('app/**/*eist*.woff2')); logo = uri(ROOT / 'app/logo.webp', 'image/webp')
CSS = f"""@font-face{{font-family:G;src:url({uri(font, 'font/woff2')});font-weight:100 900}}*{{box-sizing:border-box;margin:0}}body{{width:max-content;background:transparent;font-family:G,system-ui;color:#f3f0ec}}
.c{{position:relative;overflow:hidden;background:#151311;border:2px solid #35302c;border-radius:28px}}.dots{{position:absolute;inset:0;background-image:radial-gradient(#f3f0ec 1.3px,transparent 1.6px);background-size:16px 16px;-webkit-mask-image:linear-gradient(200deg,#000,transparent 55%);opacity:.5}}
.d{{width:460px;height:300px;padding:34px 36px;display:flex;flex-direction:column}}.d>*{{position:relative}}.d h2{{font-size:52px;font-weight:650;letter-spacing:-.04em;line-height:1.05}}.d p{{font-size:23px;color:#b7b1a4;margin-top:8px}}.d .go{{margin-top:auto;align-self:flex-start;background:#f3f0ec;color:#110f0e;border-radius:14px;padding:13px 24px;font-size:25px;font-weight:600}}
.f{{width:940px;height:600px}}.f .pic{{position:absolute;left:0;right:0;top:0;height:402px;background-size:cover;border-bottom:2px solid #35302c}}.f .t{{position:absolute;left:38px;right:38px;top:430px}}.f h2{{font-size:46px;font-weight:650;letter-spacing:-.035em}}.f p{{font-size:27px;color:#b7b1a4;margin-top:8px;line-height:1.35}}
.s{{width:1900px;height:520px;padding:60px 70px}}.s h2{{position:relative;font-size:84px;font-weight:680;letter-spacing:-.045em;line-height:1.03}}.s .r{{position:absolute;right:70px;top:60px;width:760px;font:500 25px/1.55 ui-monospace,Menlo,monospace}}.s p{{position:relative;font-size:31px;color:#b7b1a4;margin-top:24px;width:900px;line-height:1.4}}.ok{{color:#9fd8a4}}.no{{color:#ff9b8a}}.k{{color:#8b857a}}.b{{background:#0c0b0a;border:2px solid #35302c;border-radius:18px;padding:24px 28px;margin-bottom:20px;overflow-wrap:anywhere}}"""
DOWN = [('browser', 'Browser', 'Nothing to install', 'Open the app'), ('windows', 'Windows', 'Windows 10 and 11, .exe', 'Download'), ('macos', 'macOS', 'Apple silicon and Intel, .dmg', 'Download'), ('linux', 'Linux', 'Most systems, x64, .AppImage', 'Download')]
FEAT = [('games', 'game-karts', 'center', 'Say a game. Play it.', 'One sentence, about a second, no model needed.'), ('3d', '3d-samurai', 'center', 'Say a scene. Walk around it.', 'Save a film, a GLB, or an STL for a 3D printer.'),
        ('files', 'app', '62% 45%', 'Ask your own files', 'Read on your device. The answer opens the passage.'), ('xlayer', 'flows', 'left 88%', 'Read X Layer in plain words', 'Tokens, transactions, wallets, who buys and sells.'),
        ('teach', 'teach', 'center 20%', 'Train a small AI in a tab', 'Your text, our Rust engine, one file for Ollama.'), ('launch', 'launch', 'center 30%', 'Prepare a token by talking', 'The launchpad makes it. Your own wallet signs.')]
def down(o): return f"<div class='c d'><div class=dots></div><h2>{o[1]}</h2><p>{o[2]}</p><span class=go>{o[3]}</span></div>"
def feat(o): return f"<div class='c f'><div class=pic style=\"background-image:url({uri(IMG / (o[1] + '.webp'), 'image/webp')});background-position:{o[2]}\"></div><div class=t><h2>{o[3]}</h2><p>{o[4]}</p></div></div>"
SEAL = "<div class='c s'><div class=dots></div><h2>We changed one bit.<br>X Layer said no.</h2><p>Kabto Seal signs what you make with post-quantum signatures. Change one letter, and the check fails, on your device and on the chain.</p><div class=r><div class=b><span class=k>signature, 26,472 bits</span><br>as it was made<br><span class=ok>X Layer: yes</span></div><div class=b><span class=k>the same, 1 bit changed</span><br>nobody would see it<br><span class=no>X Layer: no</span></div></div></div>"
# The words and the fingerprint of a real run: the first line that site/repeat_shot.py prints.
ANSWER = "<div class='c s'><div class=dots></div><h2>Did the AI<br>really say this?</h2><p>Do not trust a picture of an answer. Ask the same model again, on your own device: the same words, and the same numbers behind them.</p><div class=r><div class=b><span class=k>somebody sends you</span><br>The capital of France is Paris.<br><span class=k>numbers b3c5a021…6b9c04</span></div><div class=b><span class=k>you ask the model again</span><br>The capital of France is Paris.<br><span class=k>numbers b3c5a021…6b9c04</span> <span class=ok>the same</span></div></div></div>"
with sync_playwright() as p:
    b = p.chromium.launch(); g = b.new_page(viewport={'width': 2000, 'height': 700}, device_scale_factor=1)
    for name, body in [('get-' + o[0], down(o)) for o in DOWN] + [('see-' + o[0], feat(o)) for o in FEAT] + [('seal', SEAL), ('answer', ANSWER)]:
        g.set_content(f'<style>{CSS}</style>{body}'); g.evaluate('document.fonts.ready'); g.wait_for_timeout(120)
        Image.open(io.BytesIO(g.locator('.c').screenshot(omit_background=True))).save(OUT / f'{name}.webp', quality=88, method=6)
    b.close()
print(sorted((f.name, f.stat().st_size) for f in OUT.iterdir()))
