// seal-worker.js: everything that touches a secret or takes long, away from the page. Answers one question at a time.
import { ml, slh, sha256 } from '../vendor/pqc.min.js';

const does = {
  /** A new maker: 32 random bytes for the daily key, 48 for the second one. */
  make() {
    const one = crypto.getRandomValues(new Uint8Array(32)), two = crypto.getRandomValues(new Uint8Array(48));
    return { one, two, key: ml.keygenFromSeed(one).publicKey, backup: slh.keygenFromSeed(two).publicKey };
  },
  keys({ one, two }) { return { key: ml.keygenFromSeed(one).publicKey, backup: slh.keygenFromSeed(two).publicKey }; },
  sign({ one, message }) { const k = ml.keygenFromSeed(one), signature = ml.sign(k.secretKey, message); k.secretKey.fill(0); one.fill(0); if (!ml.verify(k.publicKey, message, signature)) throw new Error('sign'); return { signature }; },
  end({ two, message }) { const k = slh.keygenFromSeed(two), signature = slh.sign(k.secretKey, message); k.secretKey.fill(0); two.fill(0); if (!slh.verify(k.publicKey, message, signature)) throw new Error('sign'); return { signature }; },
  verify({ key, message, signature }) { return { ok: ml.verify(key, message, signature) }; },
  /** A file is read piece by piece, so a large model does not have to fit in memory. */
  async hash({ file, id }) {
    const h = sha256.create(), STEP = 8 << 20;
    for (let at = 0; at < file.size; at += STEP) { let part; try { part = await file.slice(at, at + STEP).arrayBuffer(); } catch { throw new Error('read'); } h.update(new Uint8Array(part)); if (file.size > STEP) postMessage({ id, part: Math.min(1, (at + STEP) / file.size) }); }
    return { hash: h.digest() };
  },
};

let last = Promise.resolve();
onmessage = ({ data }) => { last = last.then(async () => { try { postMessage({ id: data.id, done: await does[data.what](data) }); } catch (e) { postMessage({ id: data.id, failed: String(e?.message ?? e).slice(0, 200) }); } }); };
