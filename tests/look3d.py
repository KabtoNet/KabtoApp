"""Draws sentences with app/js/draw3d.js and puts the pictures side by side.
Use: python3 tests/look3d.py out.png [--rounds 24] [--size 300] [--cols 6] "a cat" "a red car" ...
Without a sentence: every thing Kabto knows. Needs playwright and pillow."""
import sys, io, base64, threading, functools, http.server, pathlib, time
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent / 'app'
def opt(name, default):
    if name in sys.argv:
        i = sys.argv.index(name); v = sys.argv[i + 1]; del sys.argv[i:i + 2]; return int(v)
    return default
rounds, size, cols, tall = opt('--rounds', 24), opt('--size', 300), opt('--cols', 6), opt('--tall', 0)
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path == '/blank': self.send_response(200); self.send_header('Content-Type', 'text/html'); self.end_headers(); self.wfile.write(b'<canvas id=c></canvas>')
        else: super().do_GET()
H.extensions_map['.js'] = 'text/javascript'
srv = http.server.ThreadingHTTPServer(('localhost', 0), functools.partial(H, directory=str(ROOT))); threading.Thread(target=srv.serve_forever, daemon=True).start()
out, lines = sys.argv[1], sys.argv[2:]
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']); pg = b.new_page()
    pg.on('pageerror', lambda e: print('ERR', e)); pg.on('console', lambda m: print('LOG', m.text) if m.type == 'error' else None)
    pg.goto(f'http://localhost:{srv.server_port}/blank')
    names = pg.evaluate("""async()=>{const [d,s]=await Promise.all([import('/js/draw3d.js'),import('/js/scene3d.js')]);
      const g=new d.Drawing(document.getElementById('c'));try{await g.ready()}catch(e){console.error(String(e.message).slice(0,3000));throw e}
      window.pic=async(list,w,h,n)=>{let sc=null,no=[];for(const t of list){const r=s.read(t,sc);sc=r.scene;no.push(...r.unknown)}const L=s.toNumbers(s.layOut(sc));g.scene(L.numbers,s.placeOf(sc));g.resize(w,h);g.fit(L.box,L.look);
        const bl=await g.picture(w,h,n);const f=new FileReader();return new Promise(k=>{f.onload=()=>k([f.result.split(',')[1],no]);f.readAsDataURL(bl)})};return s.NAMES}""")
    lines = lines or names; h = tall or size
    S = Image.new('RGB', (cols * size, -(-len(lines) // cols) * h)); d = ImageDraw.Draw(S); t0 = time.time()
    for i, l in enumerate(lines):
        data, no = pg.evaluate('([l,w,h,n])=>pic(l,w,h,n)', [l.split('|'), size, h, rounds]); x, y = (i % cols) * size, (i // cols) * h
        S.paste(Image.open(io.BytesIO(base64.b64decode(data))).convert('RGB'), (x, y)); d.text((x + 6, y + 4), l + (f'  ?{no}' if no else ''), fill='white', stroke_width=1, stroke_fill='black')
    S.save(out); print(len(lines), 'pictures', round(time.time() - t0, 1), 's'); b.close()
