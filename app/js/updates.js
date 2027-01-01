// updates.js: is there a newer Kabto for this computer? Loaded and asked at a click, or when Kabto opens for a person who turned that on.
// GitHub sees the IP address, nothing else goes there.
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

/** Can this window put a new version in place itself? The desktop shell says so, when it has the key that a new version is signed with. */
export const canUpdate = () => globalThis.kabtoUpdates === true;

let going = null;
/** Asks the desktop shell for the newest version. It answers with events. tell(share) hears how much is here, in percent, and 'install'
 * at the end; then Kabto closes and opens again. 'same' when there is nothing newer. Throws when it did not work: nothing changed then. */
export function update(tell = () => {}, ask = () => { location.href = 'kabto-update:now'; }, quiet = 120_000) { // the page does not move: the shell catches the address
  going ??= new Promise((done, fail) => {
    let timer;
    const end = (f, v) => { clearTimeout(timer); removeEventListener('kabto-update', hear); going = null; f(v); };
    const wait = () => { clearTimeout(timer); timer = setTimeout(() => end(fail, new Error('no answer')), quiet); };
    const hear = ({ detail: { how, share } }) => {
      wait();
      if (how === 'part') tell(share);
      else if (how === 'install') { clearTimeout(timer); tell('install'); } // the system may ask for a password first, and a person takes their time
      else if (how === 'same') end(done, 'same');
      else end(fail, new Error('the update did not work'));
    };
    addEventListener('kabto-update', hear);
    wait(); ask();
  });
  return going;
}
