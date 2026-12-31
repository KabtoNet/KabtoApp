// updates.js: is there a newer Kabto for this computer? Loaded and asked at a click, never by itself. GitHub sees the IP address, nothing else goes there.
const LATEST = 'https://api.github.com/repos/KabtoNet/KabtoApp/releases/latest';
const parts = (v) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(v))?.slice(1).map(Number) ?? null;

/** Is version a newer than b? Anything that is not a version is not newer. */
export function newer(a, b) {
  const x = parts(a), y = parts(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

/** The newest released version, such as '0.3.0'. Throws when there is no answer. */
export async function latest(get = fetch) {
  const r = await get(LATEST, { headers: { accept: 'application/vnd.github+json' }, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
  const v = parts((await r.json()).tag_name);
  if (!v) throw new Error('no version');
  return v.join('.');
}
