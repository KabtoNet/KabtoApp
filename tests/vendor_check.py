#!/usr/bin/env python3
"""Is app/vendor/ exactly what we reviewed? Run: python3 tests/vendor_check.py [folder]
Compares every file with app/vendor/SHA256SUMS: changed, missing and extra files all fail.
With a folder, such as dist/app/vendor, it checks that copy against the same list.

On 29 December 2026 the runtime files were compared with these npm packages, whose archives matched the
sha512 published by the registry:
  @huggingface/transformers 4.4.0  QVUBzFXaUDpzPHCCNmSVSEUX/zWByHlJe4R0ci6uQaio0j8DAhHpzLjTESIfL6s5BMyIajmjTpc4YHPndVXOsw==
  onnxruntime-web 1.31.1           5GeH+bWQ+HxM10z7erGlsWqryrwMbSvm/1tkIsKTT48g0fI19VXVVC435t4t7VsPdSQeS7NmuZPXrQ73k82URw==
  pdfjs-dist 6.5.438               vg8Pw1x+AFKy4AMDvhuWl5cOYV8d698UoEANoFFhc79hqXDnZQqnOXoxw3HG907WHOg1JYOvLhP756boddFxpA==
After an update: compare with npm again first, then rewrite SHA256SUMS. Never rewrite it only to make this pass."""
import hashlib, pathlib, re, sys

HOME = pathlib.Path(__file__).resolve().parent.parent / 'app' / 'vendor'
LIST = HOME / 'SHA256SUMS'
NOT_LISTED = {'SHA256SUMS', 'README.md'}


def problems(folder):
    if not folder.is_dir(): return [f'{folder} does not exist']
    want, bad = {}, []
    for line in LIST.read_text().splitlines():
        m = re.fullmatch(r'([0-9a-f]{64})  (\S+)', line)
        if not m: bad.append(f'SHA256SUMS: this line is not readable: {line[:80]}')
        elif m[2] in want: bad.append(f'SHA256SUMS: {m[2]} is listed twice')
        else: want[m[2]] = m[1]
    if not want: bad.append('SHA256SUMS lists nothing')
    links = [p for p in folder.rglob('*') if p.is_symlink()]
    bad += [f'{p.relative_to(folder)} is a link, not a file' for p in links]
    have = {p.relative_to(folder).as_posix(): p for p in folder.rglob('*') if p.is_file() and not p.is_symlink()}
    for name in sorted(want.keys() | have.keys()):
        if name in NOT_LISTED: continue
        if name not in have: bad.append(f'{name} is missing')
        elif name not in want: bad.append(f'{name} is not in SHA256SUMS')
        elif hashlib.sha256(have[name].read_bytes()).hexdigest() != want[name]: bad.append(f'{name} was changed')
    return bad


if __name__ == '__main__':
    target = pathlib.Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else HOME
    found = problems(target)
    print('\n'.join('FAIL  ' + b for b in found) or f'{target}: every file is the one that was reviewed')
    sys.exit(bool(found))
