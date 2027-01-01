"""python3 tests/seal_python_test.py    the examples of Seal, checked by OpenSSL instead of the library that made them. Needs Node, and the Python package cryptography with ML-DSA."""
import json, pathlib, subprocess, sys, tempfile
ROOT = pathlib.Path(__file__).resolve().parent.parent
try: from cryptography.hazmat.primitives.asymmetric.mldsa import MLDSA65PublicKey
except ImportError: print('NOT RUN: pip install cryptography==50.0.1'); sys.exit(0)
X = json.loads(subprocess.run(['node', '--input-type=module', '-e', f"import * as X from {json.dumps((ROOT / 'app/js/seal-example.js').as_uri())};console.log(JSON.stringify(X))"], capture_output=True, text=True, check=True).stdout)
bad = 0; d = pathlib.Path(tempfile.mkdtemp())
def put(name, text): (d / name).write_text(text); return str(d / name)
def is_(want, words, what, seal, file, *more):
    global bad
    r = subprocess.run([sys.executable, str(ROOT / 'docs/examples/seal/check_seal.py'), seal, file, *more], capture_output=True, text=True); good = r.returncode == want and words in r.stdout + r.stderr; bad += not good; print('ok   ' if good else 'FAIL ', what, '' if good else r)
seal, file, other = put('a.seal.json', X['SEAL']), put(X['NAME'], X['TEXT']), put('changed.md', X['CHANGED'])
is_(0, 'H2HX-0FBD-5BJ1-EC84', 'OpenSSL says yes to the example, and gives the same code for its maker as the app', seal, file)
is_(0, 'GOOD', 'with the maker that was asked for', seal, file, '--maker', 'H2HX-0FBD-5BJ1-EC84')
is_(1, 'another maker', 'with another maker', seal, file, '--maker', 'K7QF-29XM-4C8T-H1RB')
is_(1, 'not the file', 'one letter changed in the file', seal, other)
is_(1, 'did not sign', 'another name of the maker in the seal', put('b.seal.json', X['FALSE_SEAL']), file)
o = json.loads(X['SEAL']); s = o['signature']; o['signature'] = ('B' if s[0] != 'B' else 'C') + s[1:]; is_(1, 'did not sign', 'one letter changed in the signature', put('c.seal.json', json.dumps(o)), file)
many = put('d.seal.json', X['FOLDER_SEAL']); name, text = next(iter(X['FILES'].items())); one = put(name, text); is_(0, 'GOOD', 'one file out of a sealed folder', many, one)
o = json.loads(X['FOLDER_SEAL']); o['list'] = o['list'].replace('count.js', 'other.js'); is_(1, 'not the one that was signed', 'the list of the folder changed', put('e.seal.json', json.dumps(o)), one)
is_(1, 'not in the list', 'a file that is not in the list', many, other); is_(2, 'not a Kabto seal', 'something else than a seal', put('f.json', '[1]'), file); is_(2, 'Cannot read', 'no file', seal, str(d / 'none'))
print(f'{bad} FAILED' if bad else 'all passed'); sys.exit(bool(bad))
