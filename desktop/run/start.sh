#!/bin/sh
# Mac and Linux: serves the folder kabto beside this file to this computer only, then opens it. Nothing is installed.
# With the kabto command it is one line. Without it, Python does the same, with the same rules as vercel.json
# (tests/run_test.py compares them).
cd "$(dirname "$0")" || exit 1
[ -f kabto/app/index.html ] || { echo "The folder kabto is missing beside this file."; exit 1; }
if [ -z "${KABTO_PYTHON:-}" ] && command -v kabto > /dev/null; then exec kabto open --folder kabto; fi
command -v python3 > /dev/null || { echo "Python 3 or the kabto command is needed."; exit 1; }
exec python3 - <<'PYTHON'
import functools, http.server, os, sys, threading, webbrowser
EVERY = {"X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer", "Permissions-Policy": "accelerometer=(), camera=(), display-capture=(), geolocation=(), gyroscope=(), hid=(), magnetometer=(), microphone=(self), midi=(), payment=(), publickey-credentials-get=(), serial=(), usb=()", "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Resource-Policy": "same-origin"}
APP = {"Content-Security-Policy": "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; font-src 'self'; img-src 'self' data:; media-src blob:; manifest-src 'self'; worker-src 'self'; connect-src 'self' https: http://localhost:* http://127.0.0.1:*; base-uri 'none'; form-action 'none'; frame-ancestors 'none'", "Cross-Origin-Embedder-Policy": "require-corp"}
SITE = {"Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:; media-src 'self'; manifest-src 'self'; connect-src 'self' https://api.github.com https://rpc.xlayer.tech https://xlayerrpc.okx.com; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"}
class Kabto(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.webp': 'image/webp'}
    def log_message(self, *a): pass
    def list_directory(self, path): self.send_error(404)
    def end_headers(self):
        for k, v in {**EVERY, **(APP if self.path.startswith('/app/') else SITE), 'Cache-Control': 'no-cache'}.items(): self.send_header(k, v)
        super().end_headers()
http.server.ThreadingHTTPServer.handle_error = lambda *a: None  # a page that was closed
port = int(os.environ.get('KABTO_PORT', 4680))
try: s = http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(Kabto, directory='kabto'))
except OSError: sys.exit(f'Port {port} is in use. Is Kabto open already? Look at http://localhost:{port}/app/')
url = f'http://localhost:{port}/app/'
print(f'Kabto is running at {url}\nKeep this window open while you use it. Close it to stop.', flush=True)
if not os.environ.get('KABTO_NO_OPEN'): threading.Thread(target=webbrowser.open, args=(url,), daemon=True).start()
try: s.serve_forever()
except KeyboardInterrupt: pass
PYTHON
