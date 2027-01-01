#!/usr/bin/env python3
"""Turns docs/site/*.md into site/docs/*.html with the shell site/docs/.shell.html. Run: python3 site/build_docs.py
Plain Python, no package. Everything is escaped, raw HTML in a page is shown as text. Any broken link, missing page or
unknown Markdown stops the build and leaves the old pages alone. The header and the footer of the shell also go into the four pages in ALSO."""
import html, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SOURCE, OUT = ROOT / 'docs' / 'site', ROOT / 'site' / 'docs'
ORDER = ['index', 'chat', 'agent', 'models', 'skills', 'extensions', 'web', 'seal', 'check-answers', 'post-quantum', 'launch', 'create', 'works-with', 'command', 'files', 'tables', 'library', 'games', '3d', 'teach', 'the-index', 'check', 'download', 'faq', 'roadmap', 'token']
ALSO = {'index.html': './', 'privacy.html': './', 'token.html': './', 'download.html': './', '404.html': '/'} # and what stands for ../ in each: 404.html is shown at any address
DOMAIN = re.search(r"DOMAIN = '(.+?)'", (ROOT / 'site' / 'settings.js').read_text(encoding='utf-8'))[1]
errors = []


def slug(text):
    return re.sub(r'[^a-z0-9]+', '-', re.sub(r'[`*]|\]\([^)]*\)|\[', '', text).lower()).strip('-')


def inline(text, page, links):
    kept = []
    def keep(markup):
        kept.append(markup)
        return f'\0{len(kept) - 1}\0'
    def link(m):
        label, to = m[1], m[2]
        links.append(to)
        if to.startswith(DOMAIN):
            errors.append(f'{page}: "{to}" is our own address, use a relative path')
        if to.startswith('https://'):
            return keep(f'<a href="{html.escape(to)}" target="_blank" rel="noopener noreferrer">') + label + keep('</a>')
        if re.match(r'[a-z][a-z0-9+.-]*:|/', to):
            errors.append(f'{page}: "{to}" must be https:// or a relative path')
        return keep(f'<a href="{html.escape(re.sub(r"[.]md(?=#|$)", ".html", to))}">') + label + keep('</a>')
    text = re.sub(r'`([^`]+)`', lambda m: keep(f'<code>{html.escape(m[1])}</code>'), text)
    text = re.sub(r'\[([^\]]+)\]\(([^)\s]+)\)', link, text)
    text = html.escape(text, quote=False)
    text = re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', text)
    text = re.sub(r'(?<![\w*])\*([^*\s][^*]*)\*(?![\w*])', r'<em>\1</em>', text)
    if '**' in text or '](' in text:
        errors.append(f'{page}: bold or link not closed: {text[:60]}')
    while '\0' in text:
        text = re.sub(r'\0(\d+)\0', lambda m: kept[int(m[1])], text)
    return text


ITEM = re.compile(r'( *)([-*]|\d+\.) +(.*)')


def blocks(lines, page, links, ids):
    out, i = [], 0
    text = lambda s: inline(s, page, links)
    while i < len(lines):
        line = lines[i]
        if not line.strip():
            i += 1
        elif line.startswith('```'):
            code = []
            i += 1
            while i < len(lines) and not lines[i].startswith('```'):
                code.append(lines[i])
                i += 1
            if i == len(lines):
                errors.append(f'{page}: a code block is not closed')
            i += 1
            out.append(f'<pre tabindex="0"><code>{html.escape(chr(10).join(code))}</code></pre>')
        elif m := re.match(r'(#{1,3}) +(.+)', line):
            level, name = len(m[1]), slug(m[2])
            if level > 1 and name in ids:
                errors.append(f'{page}: two headings give the id "{name}"')
            ids.add(name)
            out.append(f'<h{level}{f""" id="{name}" """.rstrip() if level > 1 else ""}>{text(m[2])}</h{level}>')
            i += 1
        elif line.startswith('|') and i + 1 < len(lines) and re.fullmatch(r'\|( *:?-+:? *\|)+', lines[i + 1].strip()):
            rows = []
            while i < len(lines) and lines[i].startswith('|'):
                rows.append([c.strip() for c in lines[i].strip().strip('|').split('|')])
                i += 1
            del rows[1]
            if any(len(r) != len(rows[0]) for r in rows):
                errors.append(f'{page}: a table row has the wrong number of cells, near "{rows[0][0]}"')
            head = ''.join(f'<th scope="col">{text(c)}</th>' for c in rows[0])
            body = ''.join('<tr>' + ''.join(f'<td>{text(c)}</td>' for c in r) + '</tr>\n' for r in rows[1:])
            out.append(f'<div class="table" tabindex="0"><table>\n<thead><tr>{head}</tr></thead>\n<tbody>\n{body}</tbody></table></div>')
        elif line.startswith('>'):
            inner = []
            while i < len(lines) and lines[i].startswith('>'):
                inner.append(re.sub(r'^> ?', '', lines[i]))
                i += 1
            out.append('<blockquote>' + blocks(inner, page, links, ids) + '</blockquote>')
        elif m := ITEM.fullmatch(line):
            tag, depth = ('ol' if m[2][0].isdigit() else 'ul'), len(m[1])
            items = []
            while i < len(lines) and lines[i].strip():
                m = ITEM.fullmatch(lines[i])
                if m and len(m[1]) <= depth:
                    items.append((m[3], []))
                elif lines[i].startswith(' '):
                    items[-1][1].append(lines[i])
                else:
                    break
                i += 1
            def li(first, rest):
                nested = next((k for k, r in enumerate(rest) if ITEM.fullmatch(r)), len(rest))
                own = ' '.join([first, *(r.strip() for r in rest[:nested])])
                return f'<li>{text(own)}{blocks(rest[nested:], page, links, ids)}</li>'
            out.append(f'<{tag}>\n' + '\n'.join(li(*it) for it in items) + f'\n</{tag}>')
        else:
            words = []
            while i < len(lines) and lines[i].strip() and not re.match(r'#{1,3} |```|\||>|( *)([-*]|\d+\.) ', lines[i]):
                words.append(lines[i].strip())
                i += 1
            if not words:
                errors.append(f'{page}: cannot read this line: {line[:60]}')
                i += 1
                continue
            out.append(f'<p>{text(" ".join(words))}</p>')
    return '\n'.join(out)


def main():
    files = {f.stem: f for f in sorted(SOURCE.glob('*.md'))}
    if 'index' not in files:
        sys.exit('docs/site/index.md is missing: it is the first page')
    names = [n for n in ORDER if n in files] + [n for n in files if n not in ORDER]
    pages = {}
    for name in names:
        lines, links, ids = files[name].read_text(encoding='utf-8').splitlines(), [], set()
        titles = [l[2:].strip() for l in lines if l.startswith('# ')]
        if len(titles) != 1:
            errors.append(f'{name}.md: needs exactly one "# title"')
        body = blocks(lines, f'{name}.md', links, ids)
        first = re.search(r'<p>(.*?)</p>', body, re.S)
        lead = html.unescape(re.sub(r'<[^>]+>', '', first[1])) if first else titles[0]
        pages[name] = dict(title=titles[0] if titles else name, body=body, links=links, ids=ids, lead=lead if len(lead) <= 160 else lead[:157].rsplit(' ', 1)[0] + '...')

    for name, page in pages.items():
        for to in page['links']:
            if to.startswith('https://') or re.match(r'[a-z][a-z0-9+.-]*:', to):
                continue
            path, _, anchor = to.partition('#')
            if path.endswith('.md') or not path:
                other = pages.get(path[:-3] if path else name)
                if not other or (anchor and anchor not in other['ids']):
                    errors.append(f'{name}.md: "{to}" does not exist')
            elif path.startswith('../app/'):
                if not (ROOT / 'app' / path[7:] / ('index.html' if path[7:] in ('', '/') else '')).exists():
                    errors.append(f'{name}.md: "{to}" does not exist')
            else:
                target = OUT / path
                target = target / 'index.html' if target.is_dir() else target
                if not target.is_file() or (anchor and f'id="{anchor}"' not in target.read_text(encoding='utf-8')):
                    errors.append(f'{name}.md: "{to}" does not exist')
    if errors:
        sys.exit('DOCS NOT BUILT\n' + '\n'.join(f'  {e}' for e in errors))

    shell = re.sub(r'^\s*<!--.*?-->\s*', '', (OUT / '.shell.html').read_text(encoding='utf-8'), flags=re.S)
    for k, name in enumerate(names):
        page, after = pages[name], names[k + 1] if k + 1 < len(names) else ''
        fill = {
            'title': html.escape(page['title']), 'description': html.escape(page['lead']), 'content': page['body'],
            'file': '' if name == 'index' else f'{name}.html', 'domain': '{{domain}}',
            'nav': '\n    '.join(f'<a href="{n}.html"{" aria-current=" + chr(34) + "page" + chr(34) if n == name else ""}>{html.escape(pages[n]["title"])}</a>' for n in names),
            'next': f'<a href="{after}.html">Next: {html.escape(pages[after]["title"])}</a>' if after else '',
        }
        text = re.sub(r'\{\{(\w+)\}\}', lambda m: fill[m[1]], shell)
        (OUT / f'{name}.html').write_text(text, encoding='utf-8')
    for old in OUT.glob('*.html'):
        if old.stem not in pages and not old.name.startswith('.'):
            old.unlink() # its source is gone
    for name, root in ALSO.items():
        text = page = (ROOT / 'site' / name).read_text(encoding='utf-8')
        for part in (r'<header class="top">.*?</header>', r'<footer class="foot">.*?</footer>'):
            new = re.search(part, shell, re.S)[0].replace('"../index.html#', '"#' if name == 'index.html' else f'"{root}#')
            new = new.replace('"../"', f'"{root}"').replace('"../', f'"{root}'.replace('./', ''))
            text = re.sub(part, lambda _: new, text, count=1, flags=re.S)
        if text != page:
            (ROOT / 'site' / name).write_text(text, encoding='utf-8')
    print(f'{len(names)} pages in site/docs/')


main()
