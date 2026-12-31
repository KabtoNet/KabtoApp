// seal-list.js: many files under one seal. The list is plain text, one fingerprint and one name in a line, sorted, so that the
// same files always give the same list. `sha256sum -c` reads it too. The seal signs the SHA-256 of this text, and the signed note
// says how many files are in it: so nobody can take a sealed text that looks like a list and pass it off as one.
export const FILES_MOST = 5000, LIST_MOST = 1_200_000;
const FIRST = '# Kabto list 1', LEAVE = new Set(['.ds_store', 'thumbs.db', 'desktop.ini']);

export class ListError extends Error { constructor(kind, file = '') { super(kind); this.file = file; } }

/** What a system puts in a folder by itself, and the history of git: not part of what somebody made. */
export const leftOut = (path) => path.split('/').some((p, i, all) => (p === '.git' && i < all.length - 1) || (i === all.length - 1 && LEAVE.has(p.toLowerCase())));

/** A name that means the same place on every computer: no way up, no start at the root, nothing invisible. */
export function goodName(path) {
  if (typeof path !== 'string' || !path || path.length > 1000 || /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\\]/u.test(path) || /^[a-z]:/i.test(path) || path !== path.normalize('NFC')) return false;
  return path.split('/').every((p) => p && p !== '.' && p !== '..');
}
/** A name from a disk, with everything invisible in it made visible. */
export const showName = (path) => String(path).replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu, (c) => `\\u{${c.codePointAt(0).toString(16)}}`).slice(0, 300);

/** The words of a stranger, over several lines: what cannot be seen, or turns the text around, is written out. What languages and emoji need stays. */
export const showText = (text) => String(text).replace(/(?![\n\t\u200c-\u200f])[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu, (c) => `\\u{${c.codePointAt(0).toString(16)}}`);
/** The name of a seal file. A browser that saves a second one calls it "x.seal (1).json". */
export const SEAL_NAME = /\.seal(?: ?\(\d{1,3}\))?\.json$/i;

/** files: [{path, hash}], hash in hex. The text that is signed. */
export function makeList(files) {
  if (!files.length) throw new ListError('list-empty');
  if (files.length > FILES_MOST) throw new ListError('list-many');
  const seen = new Set(), rows = files.map((f) => ({ path: f.path.normalize('NFC'), hash: f.hash }));
  for (const { path, hash } of rows) {
    if (!goodName(path)) throw new ListError('list-name', path);
    if (seen.has(path)) throw new ListError('list-twice', path);
    if (!/^[0-9a-f]{64}$/.test(hash)) throw new ListError('list-name', path);
    seen.add(path);
  }
  rows.sort((a, b) => (a.path < b.path ? -1 : 1));
  const text = `${FIRST}\n${rows.map((r) => `${r.hash}  ${r.path}\n`).join('')}`;
  if (text.length > LIST_MOST) throw new ListError('list-many');
  return text;
}
/** The files of a list, or null when a single character is not as makeList writes it. */
export function readList(text) {
  if (typeof text !== 'string' || text.length > LIST_MOST || !text.startsWith(`${FIRST}\n`) || !text.endsWith('\n')) return null;
  const files = text.slice(FIRST.length + 1, -1).split('\n').map((l) => ({ hash: l.slice(0, 64), path: l.slice(66) }));
  try { return makeList(files) === text ? files : null; } catch { return null; }
}

/** What is on the disk against the list. items: [{path, hash}]. With `folder` the names count and missing files are named;
 *  without it each file is looked up alone, and `rest` holds what was not chosen. renamed: right content under a name that is not in the list.
 *  moved: a missing file that lies there under a new name. */
export function compare(list, items, folder) {
  const out = { same: [], changed: [], missing: [], extra: [], renamed: [], moved: [], rest: [] };
  if (folder) {
    const want = new Map(list.map((f) => [f.path, f.hash])), seen = new Set();
    for (const { path, hash } of items) {
      const p = path.normalize('NFC'), h = want.get(p);
      if (h === undefined || seen.has(p)) out.extra.push(path); else { seen.add(p); out[h === hash ? 'same' : 'changed'].push(path); }
    }
    for (const f of list) if (!seen.has(f.path)) out.missing.push(f.path);
    const lies = new Map(items.filter((i) => out.extra.includes(i.path)).map((i) => [i.hash, i.path]));
    for (const p of out.missing) if (lies.has(want.get(p))) out.moved.push([p, lies.get(want.get(p))]);
    return out;
  }
  const last = (p) => p.split('/').pop(), byName = new Map(), byHash = new Map();
  for (const f of list) { const n = last(f.path); if (!byName.has(n)) byName.set(n, []); byName.get(n).push(f); if (!byHash.has(f.hash)) byHash.set(f.hash, f); }
  for (const { path, hash } of items) {
    const named = byName.get(last(path.normalize('NFC'))), hit = named?.find((f) => f.hash === hash), other = byHash.get(hash);
    if (hit) out.same.push(hit.path);
    else if (named) out.changed.push(path); // also when it is another file of the list under this name
    else if (other) { out.same.push(other.path); out.renamed.push([path, other.path]); } else out.extra.push(path);
  }
  const asked = new Set([...out.same, ...out.changed.flatMap((p) => byName.get(last(p.normalize('NFC')))?.map((f) => f.path) ?? [])]);
  out.rest = list.filter((f) => !asked.has(f.path)).map((f) => f.path);
  return out;
}
