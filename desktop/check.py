#!/usr/bin/env python3
"""Checks what a build would not tell: python3 desktop/check.py [v0.1.0]
Same page policy on the web and in the desktop app, one version everywhere, icons present,
every app file known to the service worker. With a tag, the tag must match the version."""
import json, pathlib, re, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
bad = []
def check(ok, text):
    if not ok: bad.append(text)
def rules(policy): return {d.split()[0]: sorted(d.split()[1:]) for d in policy.split(';') if d.strip()}

conf = json.loads((ROOT / 'desktop/tauri.conf.json').read_text())
web = {h['key']: h['value'] for r in json.loads((ROOT / 'vercel.json').read_text())['headers']
       if r['source'] in ('/(.*)', '/app/(.*)') for h in r['headers']}
want = rules(web['Content-Security-Policy'])
want.pop('frame-ancestors', None)  # no other page can frame a desktop window
have = rules(conf['app']['security']['csp'])
for name in sorted(want.keys() | have.keys()):
    check(want.get(name) == have.get(name), f'{name}: vercel.json /app/ has {want.get(name)}, tauri.conf.json has {have.get(name)}')
check("'wasm-unsafe-eval'" in have.get('script-src', []), 'script-src: the in-browser model needs wasm-unsafe-eval')
for name in ('Cross-Origin-Opener-Policy', 'Cross-Origin-Embedder-Policy', 'Cross-Origin-Resource-Policy'):
    check(web.get(name) == conf['app']['security']['headers'].get(name), f'{name} differs between vercel.json and tauri.conf.json')

# A Vercel project whose root folder is desktop/ reads this second file: only the build command may differ.
one, two = (json.loads((ROOT / f).read_text()) for f in ('vercel.json', 'desktop/vercel.json'))
one.pop('buildCommand'), two.pop('buildCommand')
check(one == two, 'vercel.json and desktop/vercel.json must have the same headers')

version = conf['version']
for file, find in (('Cargo.toml', r'^name = "kabto"\nversion = "(.+?)"'), ('Cargo.lock', r'name = "kabto"\nversion = "(.+?)"')):
    m = re.search(find, (ROOT / 'desktop' / file).read_text(), re.M)
    check(m and m[1] == version, f'{file}: version is not {version}')
# The command and the engine have their version in the workspace, and the app tells its own to extension servers.
for file, find in (('Cargo.toml', r'^\[workspace\.package\]\nversion = "(.+?)"'), ('Cargo.lock', r'name = "kabto-cli"\nversion = "(.+?)"'), ('app/js/extensions.js', r"CLIENT = \{ name: 'Kabto', version: '(.+?)'"), ('.github/workflows/release.yml', r'^ +default: v(\d.*)$')):
    m = re.search(find, (ROOT / file).read_text(), re.M)
    check(m and m[1] == version, f'{file}: version is {m[1] if m else "missing"}, not {version}')
if len(sys.argv) > 1: check(sys.argv[1] == 'v' + version, f'the tag {sys.argv[1]} does not match version {version} in desktop/')
for icon in conf['bundle']['icon']: check((ROOT / 'desktop' / icon).is_file(), f'missing desktop/{icon}')
for cap in (ROOT / 'desktop/capabilities').glob('*.json'):
    check(json.loads(cap.read_text())['permissions'] == [], f'{cap.name}: the page must be allowed nothing in Tauri')

# The names of the files of a release: made by release.yml, asked for by the site, the two installers of the command and the docs.
text = lambda f: (ROOT / f).read_text()
NAME = r'Kabto-(?:windows|macos|linux|command)[\w-]*\.(?:tar\.gz|exe|msi|dmg|deb|AppImage|zip)'
made = set(re.findall(NAME, text('.github/workflows/release.yml')))
for f in ('site/settings.js', 'install.sh', 'install.ps1', 'docs/site/download.md', 'desktop/README.md'):
    unknown = sorted(set(re.findall(NAME, text(f))) - made)
    check(not unknown, f'{f} names {unknown}, which release.yml does not make')
program = conf['mainBinaryName']
started = set(re.findall(r'(?:release|MacOS)/(kabto-[\w]+)', text('.github/workflows/release.yml')))
check(started == {program}, f'release.yml starts {sorted(started)}, tauri.conf.json calls the program {program}')
check(program != 'kabto', 'the window and the kabto command must not have the same name: the one that is found first would hide the other')
# The version that Settings shows comes from here.
check('tauri.conf.json' in text('desktop/prepare.sh') and 'ui/build.json' in text('desktop/prepare.sh'), 'prepare.sh must write the version into ui/build.json')

listed = set(re.findall(r"^\s+'(.+?)',", re.search(r'const FILES = \[(.*?)\];', (ROOT / 'app/sw.js').read_text(), re.S)[1], re.M))
for f in listed - {'./'}: check((ROOT / 'app' / f).is_file(), f'sw.js lists app/{f}, which does not exist: the worker would not install')
for f in (ROOT / 'app/js').glob('*.js'): check(f'js/{f.name}' in listed, f'app/js/{f.name} is not in FILES of sw.js: the app would not open offline')
# index.html names every file the start needs, so that the browser asks for all of them at once.
need = []
def walk(name):
    if name in need: return
    need.append(name)
    for a, b in re.findall(r"^(?:import|export)[^;'\"]*from\s*['\"]\./([\w-]+\.js)['\"]|^import\s*['\"]\./([\w-]+\.js)['\"]", (ROOT / 'app/js' / name).read_text(), re.M): walk(a or b)
walk('main.js')
told = re.findall(r'rel="modulepreload" href="js/(.+?)"', (ROOT / 'app/index.html').read_text())
check(sorted(told) == sorted(need), f'app/index.html: modulepreload is missing {sorted(set(need) - set(told))} or names too much: {sorted(set(told) - set(need))}')
check(not any(f.startswith('vendor/') for f in listed), 'sw.js must not fetch vendor/ in advance')

print('\n'.join('FAIL  ' + b for b in bad) or f'desktop configuration is consistent, version {version}')
sys.exit(bool(bad))
