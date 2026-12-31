#!/usr/bin/env python3
"""latest.json for the update button, with made-up signatures: python3 tests/latest_test.py
They have the form of real ones and sign nothing. That an installed Kabto takes a real one is not tested here."""
import base64, json, pathlib, sys, tempfile
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / 'desktop'))
import latest

b64 = lambda b: base64.b64encode(b).decode()
KEY, OTHER = b'12345678', b'87654321'
pub = lambda n: b64(f'untrusted comment: minisign public key\n{b64(b"Ed" + n + bytes(32))}\n'.encode())
def sig(n=KEY, version='1.2.3', file='x'):
    return b64(f'untrusted comment: signature from tauri secret key\n{b64(b"ED" + n + bytes(64))}\ntrusted comment: timestamp:1\tfile:{file}\tversion:{version}\n{b64(bytes(64))}\n'.encode())
def run(files, pubkey=pub(KEY)):
    with tempfile.TemporaryDirectory() as d:
        for name, text in files.items(): (pathlib.Path(d) / name).write_text(text)
        return latest.make(d, 'v1.2.3', 'KabtoNet/KabtoApp', pubkey)
def refused(files, why, pubkey=pub(KEY)):
    try: run(files, pubkey)
    except SystemExit as e: assert why in str(e), e
    else: raise AssertionError(f'taken, and should not be: {why}')

names = sorted(set(latest.FILES.values()))
whole = run({f: '' for f in names} | {f + '.sig': sig() for f in names})
assert whole['version'] == '1.2.3' and set(whole['platforms']) == set(latest.FILES)
assert whole['platforms']['linux-x86_64-deb'] == {'signature': sig(), 'url': 'https://github.com/KabtoNet/KabtoApp/releases/download/v1.2.3/Kabto-linux-x64.deb'}
assert whole['platforms']['darwin-aarch64-app'] == whole['platforms']['darwin-x86_64-app']
print('ok    six systems, each with its file of this very tag')
deb = 'Kabto-linux-x64.deb'
assert set(run({deb: '', deb + '.sig': sig(), 'Kabto-windows-x64.msi': '', 'Kabto-linux-x64.AppImage.sig': sig()})['platforms']) == {'linux-x86_64-deb'}
assert run({deb: ''}) is None and run({deb: ''}, '') is None
print('ok    a file without a signature is not offered, and without any there is nothing')
refused({deb: '', deb + '.sig': sig(OTHER)}, 'another key')
refused({deb: '', deb + '.sig': sig(version='1.2.2')}, 'not for version 1.2.3')
refused({deb: '', deb + '.sig': sig(version='1.2.3-old')}, 'not for version 1.2.3')
refused({deb: '', deb + '.sig': sig()}, 'no pubkey', '')
refused({deb: '', deb + '.sig': 'hello'}, 'not a signature')
print('ok    another key, another version and what is no signature stop the release')
