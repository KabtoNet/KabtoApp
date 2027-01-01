#!/usr/bin/env python3
"""Writes latest.json, which the update button of the desktop window reads: python3 desktop/latest.py folder v0.0.0 owner/name
folder holds the files of a release and, beside them, what `tauri bundle` signed: <file>.sig. Only a file with its signature
is named. Every signature has to name this version and come from the key in tauri.conf.json: an installed Kabto refuses any
other one, and the owner has to hear that before anybody else does. The sums themselves are not checked here, an installed
Kabto does that. Without any signature nothing is written. See desktop/UPDATES.md."""
import base64, json, pathlib, sys

# What a window asks for: system, processor and the way it was installed. Kabto-macos-universal is for both kinds of Mac.
FILES = {
    'windows-x86_64-nsis': 'Kabto-windows-x64-setup.exe',
    'windows-x86_64-msi': 'Kabto-windows-x64.msi',
    'linux-x86_64-appimage': 'Kabto-linux-x64.AppImage',
    'linux-x86_64-deb': 'Kabto-linux-x64.deb',
    'darwin-aarch64-app': 'Kabto-macos-universal.app.tar.gz',
    'darwin-x86_64-app': 'Kabto-macos-universal.app.tar.gz',
}

def key_of(text, line=1):
    """The number of the key (8 bytes) in a public key or in a signature, both as Tauri writes them: base64 around a text."""
    raw = base64.b64decode(base64.b64decode(text, validate=True).decode().splitlines()[line], validate=True)
    if raw[:2] not in (b'Ed', b'ED') or len(raw) not in (42, 74): raise ValueError('not a key or a signature')
    return raw[2:10]

def make(folder, tag, repo, pubkey):
    folder, version, platforms = pathlib.Path(folder), tag.removeprefix('v'), {}
    for system, name in FILES.items():
        sig = folder / (name + '.sig')
        if not sig.is_file() or not (folder / name).is_file(): continue
        text = sig.read_text().strip()
        try: number, said = key_of(text), base64.b64decode(text).decode().splitlines()[2]
        except (ValueError, IndexError): raise SystemExit(f'{sig.name} is not a signature')
        if not pubkey: raise SystemExit('There are signatures, and no pubkey in desktop/tauri.conf.json')
        if number != key_of(pubkey): raise SystemExit(f'{sig.name} comes from another key than the pubkey in desktop/tauri.conf.json')
        if f'version:{version}' not in said.removeprefix('trusted comment: ').split('\t'): raise SystemExit(f'{sig.name} is not for version {version}: {said}')
        platforms[system] = {'signature': text, 'url': f'https://github.com/{repo}/releases/download/{tag}/{name}'}
    return {'version': version, 'platforms': platforms} if platforms else None

if __name__ == '__main__':
    folder, tag, repo = sys.argv[1:]
    conf = json.loads((pathlib.Path(__file__).resolve().parent / 'tauri.conf.json').read_text())
    out = pathlib.Path(folder) / 'latest.json'
    out.unlink(missing_ok=True) # one from the run before is never kept
    made = make(folder, tag, repo, conf['plugins']['updater']['pubkey'])
    if made: out.write_text(json.dumps(made, indent=2) + '\n')
    print('latest.json: ' + (', '.join(made['platforms']) if made else 'none, because nothing is signed'))
