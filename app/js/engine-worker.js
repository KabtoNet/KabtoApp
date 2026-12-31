// engine-worker.js: one instance of Kabto's Rust engine (crates/engine). Several of them train the same model together:
// each works out the gradients of its own lines, they are put together in shared memory, and all take the same step.
let x = null;      // what the engine exports
const say = new TextEncoder();
const hear = new TextDecoder();

const put = (bytes) => { const at = x.room(bytes.length); new Uint8Array(x.memory.buffer, at, bytes.length).set(bytes); };
const got = () => new Uint8Array(x.memory.buffer, x.out(), x.out_len()).slice();
const grads = (n) => new Float32Array(x.memory.buffer, x.grads(), n);
const breathe = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
let stop = false;
let read = '';      // the text it learns from
const readAgain = () => { if (read) { put(say.encode(read)); x.read_text(); } };

const JOBS = {
  start({ text, size: s, seed }) {
    put(say.encode(read = text));
    const weights = x.start(s.tokens, s.dim, s.layers, s.heads, s.hidden, s.ctx, seed);
    return { weights, words: x.vocab(), tokens: x.learn_tokens() };
  },
  open({ file, text }) {
    put(file);
    const weights = x.open();
    read = weights ? text : '';
    readAgain();
    return { weights, words: x.vocab(), tokens: x.learn_tokens() };
  },
  write({ start, count, heat, seed }) { put(say.encode(start)); x.write(count, heat, seed); return { text: hear.decode(got()) }; },
  pack() { x.pack(); return { file: got() }; },
  gguf({ name }) { put(say.encode(name)); x.gguf(); return { file: got() }; },
  async teach({ ask, answer }) {
    const a = say.encode(ask), b = say.encode(answer), all = new Uint8Array(a.length + b.length);
    all.set(a); all.set(b, a.length);
    put(all);
    if (!x.teach(a.length)) return { ok: false };
    stop = false;
    let loss = 9;
    // Until it says it, and not once more: every extra time makes it forget something else.
    // Small steps first: they leave more of the rest as it was. Larger ones only when it does not get there.
    for (let i = 0; i < 120 && !x.knows() && !stop; i++) {
      loss = x.repeat(Math.min(1, (i + 1) / 5) * Math.min(1.5e-3, 3e-4 * (1 + i / 20)), i + 1);
      postMessage({ step: i + 1, loss });
      await breathe();
    }
    return { ok: true, loss, knows: !!x.knows() };
  },
  mesh({ numbers, cells, kind }) { put(new Uint8Array(numbers.buffer, numbers.byteOffset, numbers.byteLength)); const faces = x.mesh(cells, kind); return { faces, file: faces ? got() : null }; },
  /** Learns for a time, not for a number of steps: so the page can say truly how long it still takes.
   *  used and until: milliseconds of learning so far, and where it ends. The rate falls along a half wave between `from` and `until`. */
  async train({ me, team, from, used, until, step: made = 0, lines, rate, weights, shared, best = Infinity, stale = 0, start: begin }) {
    const flags = shared && new Int32Array(shared, 0, 16), losses = shared && new Float32Array(shared, 64, 64);
    const slot = (k) => new Float32Array(shared, 64 + 4 * 64 + k * weights * 4, weights);
    // Everyone waits for the last one. flags: 0 how many are here, 1 the round, 2 stop, 3 go on, 4 the next line nobody has taken.
    // The last of the losses is the rate of this step: the first worker has the clock.
    const RATE = 63;
    const meet = () => {
      if (!shared) return;
      const round = Atomics.load(flags, 1);
      if (Atomics.add(flags, 0, 1) === team - 1) { Atomics.store(flags, 0, 0); Atomics.add(flags, 1, 1); Atomics.notify(flags, 1); } else while (Atomics.load(flags, 1) === round) Atomics.wait(flags, 1, round, 5000);
    };
    const writes = () => { put(say.encode(begin)); x.write(50, 0.7, 5); return hear.decode(got()); }; // always the same beginning and the same chance, so that two samples can be compared
    const pack = () => { x.pack(); return got(); };
    stop = false;
    let i = 0, why = '', good = null, exam = NaN, nextExam = 0, nextSample = 0, nextSave = used + 5000, last = performance.now(), usual = 0, loss = NaN;
    for (;; i++) {
      let step = 0;
      if (!me) {
        const now = performance.now(), took = now - last;
        last = now;
        // A computer that slept has not learned: a gap that is far too long counts as a usual step.
        const real = i > 3 && took > 5000 && took > usual * 10 ? usual : took;
        if (i) { usual = usual ? usual * 0.9 + real * 0.1 : real; used += real; }
        const note = {};
        // The exam comes often at first, when much changes, and then at every twentieth part of the time.
        if (i >= nextExam || used >= until) {
          nextExam = i + Math.max(8, Math.min(Math.ceil(i * 0.15), Math.ceil((until - from) / 20 / (usual || 1))));
          exam = note.exam = x.exam(16);
          if (exam < best) { best = exam; stale = 0; good = pack(); note.file = good.slice(); } else if (Number.isFinite(exam)) stale++;
          if (stale >= 6 && exam > best * 1.02) why = 'heart';
        }
        if (used >= until) why ||= 'time';
        if (shared ? Atomics.load(flags, 2) : stop) why = 'stop';
        if (used >= nextSample && !why) { nextSample = used + Math.max(2000, (until - from) / 12); note.sample = writes(); }
        if (used >= nextSave && !why) { nextSave = used + 30_000; note.last = pack(); }
        const p = Math.min(1, (used - from) / (until - from));
        step = rate * Math.min(1, (i + 1) / 12) * (0.08 + 0.92 * (0.5 + 0.5 * Math.cos(Math.PI * p)));
        if (i || note.exam) postMessage({ step: made + i, used, ms: usual, stale, best, loss, ...note });
        if (shared) { losses[RATE] = step; Atomics.store(flags, 3, why ? 0 : 1); Atomics.store(flags, 4, 0); }
        if (why && !shared) break;
      }
      meet();
      if (shared) { if (!Atomics.load(flags, 3)) break; step = losses[RATE]; }
      if (!shared) loss = x.study(lines, made + i + 1);
      else {
        // Whoever is free takes the next line: a slow core does fewer of them, and nobody waits for it.
        for (let k; (k = Atomics.add(flags, 4, 1)) < lines;) losses[k] = x.study(1, (made + i) * lines + k + 1);
        slot(me).set(grads(weights));
        meet();
        const a = Math.floor((weights * me) / team), b = Math.floor((weights * (me + 1)) / team), mean = slot(0).subarray(a, b);
        for (let k = 1; k < team; k++) { const o = slot(k).subarray(a, b); for (let j = 0; j < mean.length; j++) mean[j] += o[j]; }
        for (let j = 0; j < mean.length; j++) mean[j] /= lines;
        meet();
        grads(weights).set(slot(0));
        loss = losses.subarray(0, lines).reduce((p, v) => p + v, 0) / lines;
      }
      x.step(step);
      if (!shared) await breathe();
      meet();
    }
    if (me) return {};
    // What is kept is the best moment, not the last one. `last` is where it goes on from.
    const end = pack();
    const late = Number.isFinite(exam) && exam > best; // `best` may be from before the tab was closed: then the page has that file
    if (late && good) { put(good); x.open(); readAgain(); }
    return { step: made + i, used, why, best, stale, last: end, sample: writes(), old: late && !good };
  },
};

onmessage = async ({ data }) => {
  if (data.job === 'stop') { stop = true; return; }
  try {
    x ??= (await WebAssembly.instantiate(data.module, {})).exports;
    const out = await JOBS[data.job](data);
    postMessage({ done: data.id, out }, out.file ? [out.file.buffer] : []);
  } catch (e) { postMessage({ done: data.id, error: String(e?.message || e) }); }
};
