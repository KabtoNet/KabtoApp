// seal-link.js: a seal inside a link, in the part after #. A browser never sends that part to the server of the page.
//   #s=…  the file's fingerprint, both keys and the signature, 5325 bytes      &n=…  the note      &l=…  the list, for many files
//   #t=…  instead of s: the transaction that recorded the seal. The keys and the signature are read from X Layer. Much shorter.
//   &w=…  words that were sealed, or the record of an answer: the page then needs no file, it makes the file from them and checks it.
//   &b=…  with t: a transaction that burned $KABTO from the wallet that recorded the seal. The page then shows the name of the maker, unchecked.
//   #m=…  only a maker: the page then says whether a seal is from this one.
import { SIZE, b64, hex, join, readSeal, unb64, unhex, utf8, writeSeal } from './seal.js';
import { readList, makeList } from './seal-list.js';

export const HOME = 'https://www.kabto.cloud/app/', LINK_MOST = 16_000, WORDS_MOST = 1000;
/** Sealed words are a file like any other, so that the same check holds for them. */
export const WORDS_NAME = 'words.txt', wordsFile = (text) => new File([text], WORDS_NAME, { type: 'text/plain' });
const url64 = (b) => b64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const un64 = (s, most) => { if (typeof s !== 'string' || s.length > most || !/^[\w-]*$/.test(s) || s.length % 4 === 1) throw new Error('link'); const t = s.replace(/-/g, '+').replace(/_/g, '/'), out = []; for (let i = 0; i < t.length; i += 16_000) out.push(unb64(t.slice(i, i + 16_000).padEnd(Math.ceil(Math.min(16_000, t.length - i) / 4) * 4, '='))); return join(...out); };
const words = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

const packList = (text) => join(...readList(text).flatMap((f) => { const n = utf8(f.path); return [unhex(f.hash, 32), Uint8Array.of(n.length >> 8, n.length & 255), n]; }));
function openList(b) {
  const files = [];
  for (let at = 0; at < b.length;) { const n = at + 34, end = n + (b[at + 32] << 8 | b[at + 33]); if (!(end <= b.length)) throw new Error('link'); files.push({ hash: hex(b.subarray(at, at + 32)), path: words.decode(b.subarray(n, end)) }); at = end; }
  return makeList(files);
}

/** Where the check page is for other people: here, when this is a page on the web, else the public one. */
export const checkPage = (l = globalThis.location) => new URL('check.html', l?.protocol === 'https:' && !/(^|\.)localhost$/.test(l.hostname) ? l.href : HOME).href.split(/[?#]/)[0];
export const makerLink = (maker, page = checkPage()) => `${page}#m=${hex(maker)}`;
/** A link to a seal, or null when it would be too long to be of use. s: what readSeal gives. */
export function sealLink(s, tx = null, page = checkPage(), said = '', burn = null) {
  const main = tx ? `t=${tx.slice(2)}` : `s=${url64(join(s.file, s.key, s.backup, s.signature))}`;
  const link = `${page}#${main}&n=${url64(utf8(s.note))}${s.list ? `&l=${url64(packList(s.list))}` : ''}${said ? `&w=${url64(utf8(said))}` : ''}${tx && burn ? `&b=${burn.slice(2)}` : ''}`;
  return link.length > LINK_MOST ? null : link;
}
/** The page of X with a post ready to send. Half an emoji at the cut would be an error there. */
export const postUrl = (text, link) => `https://x.com/intent/post?text=${encodeURIComponent(text.replace(/\p{Cs}/gu, ''))}&url=${encodeURIComponent(link)}`;
/** What a link holds: null for nothing, {maker}, {seal} or {tx, note, list}, the last two with said when there are words. Throws for a damaged one. */
export async function openLink(hash) {
  const q = new URLSearchParams(String(hash).replace(/^#/, '').replace(/&amp;/g, '&')), get = (k) => q.get(k);
  if (!get('s') && !get('t') && !get('m')) return null;
  if (get('m')) { if (!/^[0-9a-f]{64}$/.test(get('m'))) throw new Error('link'); return { maker: unhex(get('m'), 32) }; }
  const note = words.decode(un64(get('n') ?? '', 12_000)), list = get('l') ? openList(un64(get('l'), LINK_MOST)) : null, said = get('w') ? words.decode(un64(get('w'), LINK_MOST)) : '';
  if (get('t')) { if (!/^[0-9a-f]{64}$/.test(get('t'))) throw new Error('link'); return { tx: `0x${get('t')}`, note, list, said, burn: /^[0-9a-f]{64}$/.test(get('b') ?? '') ? `0x${get('b')}` : null }; }
  const b = un64(get('s'), 8000), a = 32 + SIZE.key, c = a + SIZE.backup;
  if (b.length !== c + SIZE.signature) throw new Error('link');
  return { seal: await fromParts({ file: b.subarray(0, 32), key: b.subarray(32, a), backup: b.subarray(a, c), signature: b.subarray(c), note, list }), said };
}
/** One way in: whatever comes from a link or from X Layer is read as strictly as a seal file. */
export const fromParts = (p) => readSeal(writeSeal({ size: null, maker: new Uint8Array(32), ...p }));
