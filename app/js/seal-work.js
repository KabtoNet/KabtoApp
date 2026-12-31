// seal-work.js: the way to seal-worker.js. Each crew is a worker of its own, so that checking a huge file can be stopped
// without stopping a signature.
export function crew() {
  let worker = null, asked = 0;
  const waiting = new Map();
  const end = (why) => { const all = [...waiting.values()]; waiting.clear(); worker?.terminate(); worker = null; for (const w of all) w.no(new Error(why)); };
  function work(what, data = {}, onPart) {
    if (!worker) {
      worker = new Worker(new URL('./seal-worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data: d }) => { const w = waiting.get(d.id); if (!w) return; if (d.part !== undefined) { w.onPart?.(d.part); return; } waiting.delete(d.id); if (d.failed !== undefined) w.no(new Error(d.failed)); else w.yes(d.done); };
      worker.onerror = () => end('worker');
    }
    return new Promise((yes, no) => { const id = ++asked; waiting.set(id, { yes, no, onPart }); worker.postMessage({ id, what, ...data }); });
  }
  return { work, stop: () => end('stopped') };
}
