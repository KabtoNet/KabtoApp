// agent-store.js: the tasks of the Agent, in this browser only, in a database of their own. What is read or imported goes
// through cleanJob() first. A browser that refuses to store keeps them in memory: saveJob() then gives false.
import { cleanJob } from './agent.js';

const DB = 'kabto-agent', STORE = 'jobs';
const memory = new Map(); // what could not be written
let opening = null, queue = Promise.resolve();

const open = () => (opening ??= new Promise((go, no) => {
  const req = indexedDB.open(DB, 1), timer = setTimeout(() => no(new Error('late')), 4000);
  req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
  req.onsuccess = () => { clearTimeout(timer); req.result.onversionchange = () => { req.result.close(); opening = null; }; req.result.onclose = () => { opening = null; }; go(req.result); };
  req.onerror = () => { clearTimeout(timer); no(req.error); };
}).catch((e) => { opening = null; throw e; }));

async function run(mode, work) {
  const db = await open();
  return new Promise((go, no) => {
    const tx = db.transaction(STORE, mode), req = work(tx.objectStore(STORE));
    tx.oncomplete = () => go(req?.result);
    tx.onabort = tx.onerror = () => no(tx.error);
  });
}
// One write after the other, so that a slow one cannot bring back what was deleted.
const inOrder = (job) => { const p = queue.then(job); queue = p.catch(() => {}); return p; };

export function saveJob(job) {
  const copy = structuredClone(job); // the caller goes on changing its own
  return inOrder(async () => {
    try { await run('readwrite', (s) => s.put(copy)); memory.delete(copy.id); return true; } catch (e) { console.warn('KABTO: a task is only kept in memory.', e?.name); memory.set(copy.id, copy); return false; }
  });
}
async function all() {
  await queue;
  const found = new Map();
  try { for (const j of await run('readonly', (s) => s.getAll())) found.set(j.id, j); } catch { /* only what is in memory */ }
  for (const j of memory.values()) found.set(j.id, j);
  return [...found.values()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}
/** The tasks for the list, newest first: {id, task, state, updatedAt}. */
export const listJobs = async () => (await all()).filter((j) => typeof j.task === 'string').map(({ id, task, state, updatedAt }) => ({ id, task, state, updatedAt }));
/** One task, as it can go on. elsewhere: another tab is at work. */
export async function getJob(id, more) {
  await queue;
  let raw = memory.get(id);
  try { raw ??= await run('readonly', (s) => s.get(id)); } catch { /* not there */ }
  return cleanJob(raw, more);
}
export const deleteJob = (id) => inOrder(async () => { memory.delete(id); await run('readwrite', (s) => s.delete(id)); });
export const clearJobs = () => inOrder(async () => { memory.clear(); await run('readwrite', (s) => s.clear()); });

export const exportJobs = async () => (await all()).map((j) => cleanJob(j)).filter(Boolean);
/** From an export. A task that is here already and newer stays. */
export async function importJobs(list) {
  const here = new Map((await all()).map((j) => [j.id, j]));
  for (const raw of list.slice(0, 2000)) {
    let job = null;
    try { job = cleanJob(raw); } catch { /* damaged: the others still come */ }
    if (job && !((here.get(job.id)?.updatedAt ?? 0) >= job.updatedAt && here.has(job.id))) await saveJob(job);
  }
}
