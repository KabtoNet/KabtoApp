"""QR codes of app/js/qr.js, read back by OpenCV: python3 tests/qr_test.py. Needs node, numpy and opencv-python."""
import json, pathlib, subprocess, sys
try: import cv2, numpy as np
except ImportError: print('left out: opencv-python is not here'); sys.exit(0)
ROOT = pathlib.Path(__file__).resolve().parent.parent
texts = ['https://www.kabto.cloud', 'A', 'Zürich, 東京, 🙂'] + ['https://www.kabto.cloud/app/check.html#t=' + ('aB3-_9xZ' * 100)[:n] for n in range(0, 620, 13)]
code = "import {qr} from './app/js/qr.js'; let s='';for await(const c of process.stdin)s+=c; console.log(JSON.stringify([...JSON.parse(s),'x'.repeat(667)].map(t=>qr(t)?.map(r=>r.map(Number).join('')))))"
rows = json.loads(subprocess.run(['node', '--input-type=module', '-e', code], input=json.dumps(texts), capture_output=True, text=True, check=True, cwd=ROOT).stdout)
assert rows.pop() is None, 'too long must give nothing'
sizes, bad = set(), []
for text, r in zip(texts, rows):
    m = np.pad(np.array([[0 if c == '1' else 255 for c in row] for row in r], np.uint8), 4, constant_values=255); sizes.add((len(r) - 17) // 4)
    got = ''
    for one in (8, 6, 10, 5):
        big = cv2.resize(m, None, fx=one, fy=one, interpolation=cv2.INTER_NEAREST); got = next((g for g in (cv2.QRCodeDetector().detectAndDecode(big)[0], cv2.QRCodeDetectorAruco().detectAndDecode(big)[0]) if g == text), '')
        if got: break
    if got != text: bad.append((sizes and (len(r) - 17) // 4, len(text)))
print(f'{len(texts) - len(bad)} of {len(texts)} read back, versions {sorted(sizes)}'); assert not bad, bad
