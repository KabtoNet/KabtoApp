#!/usr/bin/env python3
"""Checks every link of the site and its docs in dist/: python3 tests/links.py, after sh build.sh. No network.
Own links only: the page, the picture or the file must be there, and so must the place after the #. Links into the app must name
a part, a skill or a model the app has. Links to other sites are not opened, only looked at: https, and a safe new window.
It also checks the head of each page: title, description, address, picture, and that the sitemap names the same pages."""
import json, pathlib, re, struct, sys
from html.parser import HTMLParser
from urllib.parse import parse_qs, unquote, urljoin, urlsplit

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / 'dist'
DOMAIN = re.search(r"DOMAIN = '(.+?)'", (ROOT / 'site/settings.js').read_text(encoding='utf-8'))[1]
bad, count = [], 0


class Page(HTMLParser):
    def __init__(self, text):
        super().__init__()
        self.ids, self.links, self.meta, self.pictures, self.title, self.data, self.inside = set(), [], {}, [], '', [], ''
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if 'id' in a:
            if a['id'] in self.ids: self.links.append(('id', None, f'two times id="{a["id"]}"'))
            self.ids.add(a['id'])
        for key in ('href', 'src', 'poster', 'action'):
            if a.get(key) is not None: self.links.append((tag, a, a[key]))
        for part in (a.get('srcset') or '').split(','):
            if part.strip(): self.links.append((tag, a, part.split()[0]))
        if tag == 'img': self.pictures.append(a)
        if tag == 'source' and a.get('srcset'): self.pictures.append({'alt': '', **a, 'src': a['srcset'].split()[0]})
        if tag == 'meta': self.meta[a.get('name') or a.get('property')] = a.get('content')
        if tag == 'link' and a.get('rel') == 'canonical': self.meta['canonical'] = a['href']
        self.inside = 'title' if tag == 'title' else 'json' if a.get('type') == 'application/ld+json' else ''

    def handle_endtag(self, tag): self.inside = ''

    def handle_data(self, text):
        if self.inside == 'title': self.title += text
        if self.inside == 'json': self.data.append(text)


def wrong(page, what): bad.append(f'{page}: {what}')


def own(page, address, start):
    """Is this address of ours there? start: the address of the page it stands on."""
    global count
    count += 1
    u = urlsplit(urljoin(start, address))
    path = unquote(u.path).lstrip('/')
    file = DIST / path
    if file.is_dir():
        if path and not path.endswith('/'): wrong(page, f'"{address}" needs a slash at the end')
        path, file = f'{path.rstrip("/")}/index.html'.lstrip('/'), file / 'index.html'
    if not file.is_file(): return wrong(page, f'"{address}" does not exist')
    if not u.fragment: return
    if path == 'app/index.html': return app(page, address, parse_qs(u.fragment))
    if path in pages and unquote(u.fragment) not in pages[path].ids: wrong(page, f'"{address}": nothing has the id "{u.fragment}"')


def app(page, address, asks):
    for key, known in (('v', PARTS), ('s', SKILLS), ('m', MODELS)):
        for value in asks.get(key, []):
            if value not in known: wrong(page, f'"{address}": the app has no {key}={value}')
    if set(asks) - {'v', 's', 'm', 'q', 'say'}: wrong(page, f'"{address}": the app does not know this')


def size(file):
    data = file.read_bytes()
    if data[:4] == b'\x89PNG': return struct.unpack('>II', data[16:24])
    if data[12:16] == b'VP8X': return tuple(int.from_bytes(data[i:i + 3], 'little') + 1 for i in (24, 27))
    if data[12:16] == b'VP8 ': return tuple(v & 0x3fff for v in struct.unpack('<HH', data[26:30]))
    return None


if not DIST.is_dir(): sys.exit('dist/ is missing: run sh build.sh first')
pages = {str(f.relative_to(DIST)): Page(f.read_text(encoding='utf-8')) for f in sorted(DIST.rglob('*.html')) if 'vendor' not in f.parts}
PARTS = set(re.findall(r'data-go="(\w+)"', (DIST / 'app/index.html').read_text(encoding='utf-8')))
SKILLS = {s['id'] for s in json.loads((DIST / 'app/skills.json').read_text(encoding='utf-8'))}
MODELS = set(re.findall(r"^\s*(?:\{ )?id: '([\w.-]+)'", ''.join((DIST / f'app/js/{f}.js').read_text(encoding='utf-8') for f in ('browser', 'providers')), re.M))
site = {name: page for name, page in pages.items() if not name.startswith('app/')}
address = lambda name: f'{DOMAIN}/{re.sub(r"(^|/)index[.]html$", r"\1", name)}'

for name, page in site.items():
    for tag, a, to in page.links:
        if a is None: wrong(name, to); continue
        if to.startswith(DOMAIN + '/') or not re.match(r'[a-z][a-z0-9+.-]*:|//', to): own(name, to, address(name)); continue
        if not to.startswith('https://'): wrong(name, f'"{to}" is not https')
        if tag == 'a' and a.get('target') == '_blank' and 'noopener' not in (a.get('rel') or ''): wrong(name, f'"{to}" needs rel="noopener"')
    for a in page.pictures:
        if a.get('alt') is None: wrong(name, f'{a["src"]} has no alt')
        if not (a.get('width') and a.get('height')): wrong(name, f'{a["src"]} has no size'); continue
        file = DIST / urlsplit(urljoin(address(name), a['src'])).path.lstrip('/')
        real = size(file) if file.is_file() else None
        if real and abs(real[0] / real[1] - int(a['width']) / int(a['height'])) > .02: wrong(name, f'{a["src"]} is {real[0]} x {real[1]}, not {a["width"]} x {a["height"]}')
    for text in page.data:
        for key, value in json.loads(text).items():
            if key in ('url', 'image'): own(name, value, address(name))
    m = page.meta
    if not 10 <= len(page.title) <= 70: wrong(name, f'the title has {len(page.title)} letters')
    if not 40 <= len(m.get('description') or '') <= 170: wrong(name, f'the description has {len(m.get("description") or "")} letters')
    if name == '404.html': continue
    for key in ('canonical', 'og:url'):
        if m.get(key) != address(name): wrong(name, f'{key} is {m.get(key)}, not {address(name)}')
    for key in ('og:title', 'og:description', 'og:image:alt', 'twitter:card', 'twitter:title', 'twitter:description'):
        if not m.get(key): wrong(name, f'{key} is missing')
    for key in ('og:image', 'twitter:image'):
        if not (m.get(key) or '').startswith(DOMAIN + '/'): wrong(name, f'{key} must be a whole address')
        else: own(name, m[key], address(name))
    if size(DIST / 'assets/og.png') != (int(m.get('og:image:width') or 0), int(m.get('og:image:height') or 0)): wrong(name, 'the size of og:image is wrong')

for what, of in (('title', lambda p: p.title), ('description', lambda p: p.meta.get('description'))):
    seen = {}
    for name, page in site.items():
        if of(page) in seen: wrong(name, f'the same {what} as {seen[of(page)]}')
        seen[of(page)] = name

# What the app and the scripts of the site link to
for file in sorted((DIST / 'app/js').glob('*.js')):
    for to in re.findall(r"""['"(](\.\./(?:docs/[^'"\s)]*|privacy[^'"\s)]*|index\.html[^'"\s)]*|#[^'"\s)]+))""", file.read_text(encoding='utf-8')): own(f'app/js/{file.name}', to, f'{DOMAIN}/app/')
for tag, a, to in pages['app/index.html'].links:
    if a is not None and not re.match(r'[a-z][a-z0-9+.-]*:', to) and not to.startswith('#'): own('app/index.html', to, f'{DOMAIN}/app/')
number = len(SKILLS)
for said in re.findall(r'data-skills>(\d+)<', (DIST / 'index.html').read_text(encoding='utf-8')):
    if int(said) != number: wrong('index.html', f'says {said} skills, the app has {number}')
for said in re.findall(r'data-count>([\d,]+)<', (DIST / 'index.html').read_text(encoding='utf-8')):
    projects = len(json.loads((DIST / 'projects.json').read_text(encoding='utf-8'))['projects'])
    if int(said.replace(',', '')) != projects: wrong('index.html', f'says {said} projects, there are {projects}')

listed = re.findall(r'<loc>(.*?)</loc>', (DIST / 'sitemap.xml').read_text(encoding='utf-8'))
wanted = [address(n) for n in site if n != '404.html'] + [f'{DOMAIN}/app/', f'{DOMAIN}/app/check.html']
if sorted(listed) != sorted(wanted): bad.append(f'sitemap.xml: {sorted(set(listed) ^ set(wanted))}')
if f'Sitemap: {DOMAIN}/sitemap.xml' not in (DIST / 'robots.txt').read_text(encoding='utf-8'): bad.append('robots.txt does not name the sitemap')
for name in site:
    if '{{' in (DIST / name).read_text(encoding='utf-8'): wrong(name, 'a {{placeholder}} is left')

# The short address of every page of the app (/app/market) is served only when vercel.json names it.
short = re.search(r'/app/:page\(([^)]*)\)', (ROOT / 'vercel.json').read_text(encoding='utf-8'))[1].split('|')
for f in sorted((DIST / 'app').glob('*.html')):
    if f.stem != 'index' and f.stem not in short: bad.append(f'vercel.json: /app/{f.stem} would say that the page does not exist')

if bad: sys.exit('LINKS\n' + '\n'.join(f'  {b}' for b in bad) + f'\n{len(bad)} wrong, {count} links looked at')
print(f'{count} links in {len(site)} pages, all there')
