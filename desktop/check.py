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

# The update button, see UPDATES.md. The page can ask for an update, and only the shell decides what is one.
updater, release, shell = conf['plugins']['updater'], text('.github/workflows/release.yml'), text('desktop/src/main.rs')
check(updater.get('requireSignedVersion') is True, 'updater: requireSignedVersion must be true, or an old release could be passed off as a new one')
check(updater.get('endpoints') == ['https://github.com/KabtoNet/KabtoApp/releases/latest/download/latest.json'], 'updater: the one address is latest.json of our own releases')
check(not [k for k in updater if k.startswith('dangerous') or k == 'allowDowngrades'], 'updater: no dangerous option, and never an older version')
check('version_comparator' not in shell and '.endpoints(' not in shell and '.pubkey(' not in shell, 'main.rs must take the address, the key and the order of versions from tauri.conf.json')
quiet, patient = re.search(r'const QUIET: Duration = Duration::from_secs\((\d+)\)', shell), re.search(r'quiet = ([\d_]+)', text('app/js/updates.js'))
check(quiet and patient and int(quiet[1]) * 2000 < int(patient[1].replace('_', '')), 'updates.js must wait longer than main.rs: else it says that nothing changed while the update goes on')
sys.path.insert(0, str(ROOT / 'desktop'))
from latest import FILES, key_of
if updater['pubkey']:
    try: key_of(updater['pubkey'])
    except Exception: check(False, 'updater: pubkey is not the content of the .key.pub file that `tauri signer generate` writes')
check(set(FILES) == {'windows-x86_64-nsis', 'windows-x86_64-msi', 'linux-x86_64-appimage', 'linux-x86_64-deb', 'darwin-aarch64-app', 'darwin-x86_64-app'}, 'latest.py: the six systems that a window asks for')
taken = set(re.findall(r"^ +take '.+?' (\S+)$", release, re.M))
for f in sorted(set(FILES.values())): check({f, f + '.sig'} <= taken, f'release.yml does not collect {f} and its signature')
check(json.loads(text('desktop/tauri.updates.json')) == {'bundle': {'createUpdaterArtifacts': True}} and 'createUpdaterArtifacts' not in conf['bundle'], 'tauri.updates.json turns the signatures on and changes nothing else; tauri.conf.json builds without a key')

# The workflows: who sees a secret, and whose code runs. Read as text: there is no YAML in Python itself.
flows = {f.name: '\n'.join(l for l in f.read_text().splitlines() if not l.lstrip().startswith('#')) for f in sorted((ROOT / '.github/workflows').glob('*.y*ml'))}
steps = lambda t: re.split(r'\n(?=      - )', t)
for name, t in flows.items():
    check(not re.search(r'\b(pull_request_target|workflow_run|issue_comment)\b', t), f'{name}: a stranger must not start a workflow that has rights')
    check(name == 'release.yml' or not re.search(r'\bsecrets\b', t), f'{name}: only release.yml may use a secret')
    check(re.search(r'^permissions:\n  contents: read\n(?! )', t, re.M), f'{name}: the default must be to read only')
    loose = [u for u in re.findall(r'uses: *(\S+)', t) if not re.search(r'@[0-9a-f]{40}$', u)]
    check(not loose, f'{name}: {loose} must be named by commit')
    check(all('persist-credentials: false' in s for s in steps(t) if 'actions/checkout@' in s), f'{name}: checkout must not leave its token behind')
    check(not re.search(r'^ +(?:- )?run: (?!\|).*\$\{\{ *(?:inputs|github\.(?:event|head_ref|ref_name))', t, re.M), f'{name}: text from outside must come through env, never into a script')
R = flows['release.yml']
check(re.search(r'^on:\n  workflow_dispatch:\n(?:    .*\n)+\n', R, re.M), 'release.yml starts by hand and in no other way')
sees = [s for s in steps(R) if re.search(r'secrets\.\w+(?! *!= *\'\')', re.sub(r'secrets\.\w+ != \'\'', '', s))]
check(len(sees) == 1 and 'name: Sign for the update button' in sees[0] and "if: ${{ needs.plan.outputs.signed == 'true' }}" in sees[0], 'release.yml: exactly one step may see the key, and only when there is one')
check(set(re.findall(r'secrets\.(\w+)', R)) == {'TAURI_SIGNING_PRIVATE_KEY', 'TAURI_SIGNING_PRIVATE_KEY_PASSWORD'} and not re.search(r'secrets(?!\.TAURI_)|secrets: *inherit', R), 'release.yml uses the two secrets of the update key and no other')
check(sees and 'cargo ' not in sees[0] and 'TAURI build' not in sees[0] and '--config tauri.updates.json' in sees[0], 'release.yml: nothing is compiled beside the key')
check(R.count('contents: write') == 1 and 'draft=false' not in R and '--draft=false' not in R and 'python3 desktop/latest.py files' in R, 'release.yml fills a draft and never publishes it')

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
