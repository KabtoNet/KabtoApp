#!/usr/bin/env python3
"""Checks a Kabto seal with none of our code: the signature is checked by OpenSSL, through the Python package "cryptography".
The app, the page and check-seal.mjs use another library, @noble/post-quantum. Two libraries by different people have to agree.

    pip install cryptography==50.0.1
    python3 check_seal.py SEAL FILE [--maker CODE]

FILE is the file that was sealed, or one file out of a sealed list. Nobody is asked, X Layer neither: so this does not say since
when a seal is on record, or whether the key was ended or stolen. Exit code: 0 good, 1 not good, 2 could not check."""
import base64, hashlib, json, os, sys, unicodedata

def stop(text): print(text, file=sys.stderr); sys.exit(2)
def sha(*parts): return hashlib.sha256(b''.join(parts)).digest()
def safe(text): return ''.join(c if unicodedata.category(c)[0] != 'C' and unicodedata.category(c) not in ('Zl', 'Zp') else '\\u{%x}' % ord(c) for c in text[:700]) # words of strangers

try: from cryptography.hazmat.primitives.asymmetric.mldsa import MLDSA65PublicKey; from cryptography.exceptions import InvalidSignature
except ImportError: stop('This needs the package cryptography with ML-DSA: pip install cryptography==50.0.1')

args = sys.argv[1:]; want = ''
if '--maker' in args[:-1]: at = args.index('--maker'); want = args[at + 1].upper().replace('-', ''); del args[at:at + 2]
if len(args) != 2: stop('python3 check_seal.py SEAL FILE [--maker CODE]')
try:
    with open(args[0], encoding='utf-8') as f: seal = json.loads(f.read(2_000_000))
    key, backup, signature = (base64.b64decode(seal[k], validate=True) for k in ('key', 'backup', 'signature')); sealed, note = bytes.fromhex(seal['file']['sha256']), seal['note'].encode()
    if (seal['kabto_seal'], seal['scheme'], len(key), len(backup), len(signature), len(sealed)) != (1, 'ML-DSA-65', 1952, 32, 3309, 32): raise ValueError
except (KeyError, TypeError, AttributeError, ValueError): stop('This is not a Kabto seal, or it is damaged.')
except OSError as e: stop(f'Cannot read the seal: {e.strerror}')

# The three things that are hashed, as in contracts/KabtoSeal.sol. The name of the maker in the file is not believed.
maker = sha(b'Kabto Seal v1 maker\n', sha(key), backup); message = sha(b'Kabto Seal v1 seal\n', maker, sealed, sha(note))
bits = int.from_bytes(maker[:10], 'big'); code = ''.join('0123456789ABCDEFGHJKMNPQRSTVWXYZ'[bits >> (75 - i * 5) & 31] for i in range(16))

problems = []
try: MLDSA65PublicKey.from_public_bytes(key).verify(signature, message)
except (InvalidSignature, ValueError): problems.append('The seal is false: this key did not sign it.')

h = hashlib.sha256()
try:
    with open(args[1], 'rb') as f:
        while part := f.read(1 << 20): h.update(part)
except OSError as e: stop(f'Cannot read the file: {e.strerror}')
try: says = json.loads(note)
except ValueError: says = {}
if not isinstance(says, dict): says = {}
if isinstance(says.get('files'), int) and says['files'] > 0: # the signed note says that a list was sealed
    text = seal.get('list'); lines = text.split('\n')[1:-1] if isinstance(text, str) else []
    if not lines or sha(text.encode()) != sealed or len(lines) != says['files']: problems.append('The list of files is missing, or it is not the one that was signed.')
    elif f'{h.hexdigest()}  {unicodedata.normalize("NFC", os.path.basename(args[1]))}' not in [f'{l[:64]}  {l[66:].split("/")[-1]}' for l in lines]: problems.append('This file, with this name, is not in the list.')
elif h.digest() != sealed: problems.append('This is not the file that was sealed.')
if want and want != code: problems.append('This is from another maker.')

print('NOT GOOD   ' + ' '.join(problems) if problems else 'GOOD       The seal is good, says OpenSSL.')
print('Maker      ' + '-'.join(code[i:i + 4] for i in range(0, 16, 4)) + ('' if want else '   compare this with the code on a page of the maker'))
if not problems and isinstance(says.get('by'), str): print(f'It says    by: "{safe(says["by"])}"')
sys.exit(1 if problems else 0)
