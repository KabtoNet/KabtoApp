// node tests/seal_test.mjs    lists, links, notes and the command line check of Seal, and what somebody with bad intentions would try.
// Needs no package: the signatures come from app/vendor. The app and the contract together are in contracts/app_test.py.
import { spawnSync } from 'node:child_process';
import { closeSync, ftruncateSync, mkdirSync, mkdtempSync, openSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as S from '../app/js/seal.js';
import * as L from '../app/js/seal-list.js';
import { fromParts, makerLink, openLink, postUrl, sealLink } from '../app/js/seal-link.js';
import { ml, slh } from '../app/vendor/pqc.min.js';

let bad = 0;
const ok = (yes, what) => { bad += !yes; console.log(yes ? 'ok   ' : 'FAIL ', what); };
const no = async (f, what) => { let threw = false; try { const r = await f(); threw = r === null; } catch { threw = true; } ok(threw, what); };
const sha = async (t) => S.hex(await S.sha256(typeof t === 'string' ? S.utf8(t) : t));

/* ---------- the example that the app shows ---------- */
{
  const X = await import('../app/js/seal-example.js'), s = await S.readSeal(X.SEAL), diff = [...X.TEXT].filter((c, i) => c !== X.CHANGED[i]).length;
  ok(ml.verify(s.key, s.message, s.signature) && S.hex(s.file) === await sha(X.TEXT), 'the example of the app has a good seal');
  ok(diff === 1 && X.TEXT.length === X.CHANGED.length && S.hex(s.file) !== await sha(X.CHANGED), 'and the other one is one letter away');
}

/* ---------- people ---------- */
const person = async (n) => { const k = ml.keygenFromSeed(new Uint8Array(32).fill(n)), b = slh.keygenFromSeed(new Uint8Array(48).fill(n)); return { k, key: k.publicKey, backup: b.publicKey, maker: await S.makerOf(k.publicKey, b.publicKey) }; };
const ana = await person(1), eve = await person(2);
async function seal(who, content, about, list = null) {
  const file = await S.sha256(typeof content === 'string' ? S.utf8(content) : content), note = typeof about === 'string' ? about : S.makeNote(about);
  const signature = ml.sign(who.k.secretKey, await S.sealMessage(who.maker, file, await S.sha256(S.utf8(note))));
  return S.writeSeal({ file, size: 1, note, key: who.key, backup: who.backup, signature, maker: who.maker, list });
}
const good = (s) => ml.verify(s.key, s.message, s.signature) && !s.badList && !s.lost;

/* ---------- a record of the contract, checked once more on the device ---------- */
{
  const s = await S.readSeal(await seal(ana, 'a game', { name: 'a', kind: 'game' })), x = await S.readSeal(await seal(eve, 'a game', { name: 'a', kind: 'game' })), r = { maker: s.maker, file: s.file, note: s.noteHash, tx: `0x${'1'.repeat(64)}` }, was = globalThis.fetch, yes = async (q) => ml.verify(q.key, q.message, q.signature);
  let t; globalThis.fetch = async () => { if (t === 'down') throw new Error('down'); return { json: async () => ({ result: t }) }; };
  const says = async (to, input) => { t = { to, input }; return S.checkRecord(r, yes); };
  ok(await says(S.CONTRACT, S.recordCall(s)) === 'good', 'a record: the device reads the signature from its transaction and finds it good');
  const signature = s.signature.slice(); signature[9] ^= 1;
  ok(await says(S.CONTRACT, S.recordCall({ ...s, signature })) === 'bad', '  one bit of it changed: not good, whatever the contract says');
  ok(await says(S.CONTRACT, S.recordCall(x)) === 'bad', '  the good seal of somebody else in its place: not good');
  ok(await says(`0x${'9'.repeat(40)}`, S.recordCall(s)) === 'other', '  through another contract: said to be not checked');
  t = 'down'; ok(await S.checkRecord(r, yes) === 'silent', '  no answer: said, and not counted as good'); globalThis.fetch = was;
}

/* ---------- lists ---------- */
const files = { 'readme.md': 'hello', 'lib/a.js': 'aaa', 'lib/b.js': 'bbb', 'lib/ünï çode.txt': 'ccc' };
const rows = await Promise.all(Object.entries(files).map(async ([path, t]) => ({ path, hash: await sha(t) })));
const list = L.makeList(rows);
ok(L.makeList([...rows].reverse()) === list && L.readList(list).length === 4, 'the same files give the same list, in any order');
ok(L.makeList([{ path: 'u\u0308.txt', hash: rows[0].hash }]).includes('\u00fc.txt'), 'a name is written in one way only');
const h = rows[0].hash;
for (const [path, what] of [['../up.txt', 'a way up'], ['a/../../b', 'a way up in the middle'], ['/etc/passwd', 'a start at the root'], ['C:/x', 'a drive'], ['a\\..\\b', 'a way up for Windows'], ['./a', 'a dot'], ['a//b', 'an empty part'], ['', 'no name'], ['a\nb', 'a line break'], ['exe.\u202Etxt', 'text that turns around'], ['a\u200bb', 'something invisible'], ['\x1b[2Jx', 'a control character']]) {
  await no(() => L.makeList([{ path, hash: h }]), `a name with ${what}: refused when a list is made`);
  await no(() => L.readList(`# Kabto list 1\n${h}  ${path}\n`), '  and when one is read');
}
await no(() => L.makeList([{ path: 'a', hash: h }, { path: 'a', hash: rows[1].hash }]), 'two equal names: refused');
await no(() => L.makeList([{ path: '\u00fc', hash: h }, { path: 'u\u0308', hash: rows[1].hash }]), 'two names that only look equal: refused');
await no(() => L.readList(`# Kabto list 1\n${h}  a\n${rows[1].hash}  a\n`), 'two equal names in a finished list: refused');
await no(() => L.readList(list.replace('  lib', ' *lib')), 'a list with another character: refused');
await no(() => L.readList(list.trimEnd()), 'a list without its end: refused');
await no(() => L.makeList(Array.from({ length: 5001 }, (_, i) => ({ path: `f${i}`, hash: h }))), 'more than 5000 files: refused');
await no(() => L.makeList([]), 'no file: refused');

const all = rows.map((r) => ({ ...r })), c = (items, folder = true) => { const r = L.compare(L.readList(list), items, folder); return [r.same.length, r.changed.length, r.missing.length, r.extra.length, r.renamed.length].join(); };
ok(c(all) === '4,0,0,0,0', 'the whole folder fits');
ok(c(all.slice(1)) === '3,0,1,0,0', 'a missing file is found');
ok(c([...all, { path: 'evil.js', hash: h }]) === '4,0,0,1,0', 'an extra file is found, also with a content that is in the list');
ok(c(all.map((f) => (f.path === 'lib/a.js' ? { ...f, hash: h } : f))) === '3,1,0,0,0', 'a changed file is found');
ok(c(all.map((f) => (f.path === 'lib/a.js' ? { ...f, path: 'lib/b.js' } : f.path === 'lib/b.js' ? { ...f, path: 'lib/a.js' } : f))) === '2,2,0,0,0', 'two files that changed places are found');
ok(c([...all, { path: 'lib/u\u0308nï çode.txt', hash: h }]) === '4,0,0,1,0', 'a twin with a name that looks equal is extra');
ok(c([{ path: 'a.js', hash: rows[1].hash }], false) === '1,0,0,0,0' && c([{ path: 'a.js', hash: rows[2].hash }], false) === '0,1,0,0,0', 'one file alone: right, and another file of the list under its name is not right');
ok(c([{ path: 'x.js', hash: rows[1].hash }], false) === '1,0,0,0,1' && c([{ path: 'x.js', hash: '0'.repeat(64) }], false) === '0,0,0,1,0', 'one file alone: another name is said, an unknown file is not in the list');
ok(L.leftOut('.git/hooks/x') && L.leftOut('a/.DS_Store') && !L.leftOut('.github/x') && !L.leftOut('.git') && !L.leftOut('desktop.ini/x'), 'only what a system or git made is left out');

/* ---------- a seal with a list ---------- */
const about = { name: 'my-tool-1.2', kind: 'code', by: 'Ana', files: 4, date: '2026-12-30' }, release = await seal(ana, list, about, list), r = await S.readSeal(release);
ok(good(r) && r.files.length === 4, 'a list goes with its seal');
const swap = (raw, f) => { const o = JSON.parse(raw); f(o); return JSON.stringify(o); };
ok((await S.readSeal(swap(release, (o) => { o.list = o.list.replace(rows[0].hash, rows[1].hash); }))).badList, 'one fingerprint in the list changed: false');
ok((await S.readSeal(swap(release, (o) => { o.list = L.makeList(rows.slice(1)); }))).badList, 'a line taken out: false');
ok((await S.readSeal(swap(release, (o) => { delete o.list; }))).lost, 'the list taken away: said');
const text = await S.readSeal(swap(await seal(ana, list, { name: 'their-list.txt', kind: 'text', date: '2026-12-30' }), (o) => { o.list = list; }));
ok(!text.files, 'a sealed text that looks like a list does not become one');
ok((await S.readSeal(await seal(ana, list, { ...about, files: 3 }, list))).badList, 'a note with another number of files: false');
await no(async () => S.readSeal(swap(await seal(ana, 'x', { name: 'x' }), (o) => { o.more = 'x'.repeat(50_000); })), 'a huge seal without a list: refused');

/* ---------- false seals ---------- */
const one = await seal(ana, 'mine', { name: 'mine.txt', kind: 'text', by: 'Ana', date: '2026-12-30' }), s = await S.readSeal(one);
ok(good(s), 'a good seal');
for (const [f, what] of [[(o) => { o.note = o.note.replace('Ana', 'Bob'); }, 'a changed note'], [(o) => { o.key = S.b64(eve.key); }, 'the first key exchanged'], [(o) => { o.backup = S.b64(eve.backup); }, 'the second key exchanged'], [(o) => { o.file.sha256 = 'a'.repeat(64); }, 'another file']]) ok(!good(await S.readSeal(swap(one, f))), `${what}: false`);
const lie = await S.readSeal(swap(await seal(eve, 'mine', { name: 'mine.txt', by: 'Ana' }), (o) => { o.maker = S.hex(ana.maker); }));
ok(good(lie) && S.hex(lie.maker) === S.hex(eve.maker), 'a seal of Eve that names Ana as the maker shows the code of Eve');
for (const [f, what] of [[(o) => { o.key = o.key.slice(4); }, 'a short key'], [(o) => { o.signature = {}; }, 'no signature'], [(o) => { o.scheme = 'none'; }, 'another method'], [(o) => { o.file = null; }, 'no file']]) await no(() => S.readSeal(swap(one, f)), `${what}: refused`);

/* ---------- notes ---------- */
const odd = await S.readSeal(await seal(eve, 'x', JSON.stringify({ name: '\u202Egnp.exe\u0000\n\nX Layer: verified', by: `Ana\u200b${'\u0301'.repeat(60)}`, kind: 'constructor', says: ['x'], date: { toString: 1 }, files: -1 })));
ok(good(odd) && odd.says.name === 'gnp.exe X Layer: verified' && !/[\p{Cc}\p{Cf}]/u.test(JSON.stringify(odd.says)), 'control characters and line breaks in a note become one line');
ok([...odd.says.by].length <= 9 && odd.says.says === undefined && odd.says.date === undefined && odd.count === 0, 'a tower of accents is cut, and what is not text is left out');
ok(good(await S.readSeal(await seal(eve, 'x', 'not json at all'))) && good(await S.readSeal(await seal(eve, 'x', 'null'))), 'a note that is not ours does no harm');
ok(L.showName('a\u202Eb\x1b') === 'a\\u{202e}b\\u{1b}', 'a name from a disk shows what is invisible in it');

const smile = `a${'😀'.repeat(700)}`, full = S.makeNote({ name: smile, by: smile, says: smile, made: 'a\ud83d b' }); ok(full.isWellFormed() && !/\\ud/i.test(full) && /^a +b$/.test(JSON.parse(full).made_with) && good(await S.readSeal(await seal(ana, 'x', full))), 'a note full of emoji is cut between them, never in the middle of one');
ok(good(await S.readSeal(await seal(ana, 'x', { name: '"'.repeat(300), by: '\\'.repeat(99), made: '"'.repeat(300), says: '"'.repeat(900) }))), 'the longest note, full of quotation marks, can be read again');
ok(L.showText('a\u202eb\r\n\tü 👩\u200d🚀 \u2066c') === 'a\\u{202e}b\\u{d}\n\tü 👩\u200d🚀 \\u{2066}c', 'words with something hidden in them show it, and emoji and line breaks stay');
const loose = L.compare(L.readList(list), [{ path: 'a.js', hash: rows[1].hash }], false), gone = L.compare(L.readList(list), [...rows.slice(1), { path: 'read.me', hash: h }], true); ok(loose.rest.length === 3 && !loose.rest.includes('lib/a.js') && gone.moved.join() === 'readme.md,read.me' && gone.missing.length === 1 && gone.extra.length === 1, 'files that were not chosen are named, and a file under a new name is found');
ok(['x.seal.json', 'x.seal (1).json', 'x.SEAL(12).json'].every((x) => L.SEAL_NAME.test(x)) && !['x.json', 'seal.json', 'x.seal (a).json'].some((x) => L.SEAL_NAME.test(x)), 'the second download of a seal is still a seal');
{ const X = await import('../app/js/seal-example.js'), x = await S.readSeal(X.FOLDER_SEAL), f = await S.readSeal(X.FALSE_SEAL), at = async (o) => L.compare(x.files, await Promise.all(Object.entries(o).map(async ([path, t]) => ({ path, hash: await sha(t) }))), true), t = await at(X.TAMPERED), g = await at(X.FILES);
  ok(good(x) && g.same.length === 3 && !g.missing.length && [t.changed, t.missing, t.extra].map(String).join(' ') === 'count.js license.txt install.sh', 'the example folder is good, and its other version has one of each fault'); ok(!good(f) && S.hex(f.file) === await sha(X.TEXT) && f.says.by === 'Somebody else' && /demo key/.test(x.says.says), 'the false example fails by its signature alone'); }

/* ---------- links ---------- */
const page = 'https://www.kabto.cloud/app/check.html', link = sealLink(s, null, page), back = await openLink(new URL(link).hash);
ok(good(back.seal) && back.seal.note === s.note && S.hex(back.seal.message) === S.hex(s.message), `a seal goes into a link and comes back, ${link.length} letters`);
const rl = sealLink(r, null, page), rb = await openLink(new URL(rl).hash); ok(good(rb.seal) && rb.seal.list === list, `a seal with a list too, ${rl.length} letters`);
const short = sealLink(s, `0x${'ab'.repeat(32)}`, page); ok(short.length < 400 && (await openLink(new URL(short).hash)).tx === `0x${'ab'.repeat(32)}`, `a recorded one is short, ${short.length} letters`);
const told = 'I will ship it in March. Écrit à 100 %.', wl = sealLink(s, null, page, told), ws = sealLink(s, `0x${'ab'.repeat(32)}`, page, told); ok((await openLink(new URL(wl).hash)).said === told && (await openLink(new URL(ws).hash)).said === told && ws.length < 500, `sealed words travel in the link, ${ws.length} letters when recorded`);
ok(S.hex((await openLink(new URL(makerLink(ana.maker, page)).hash)).maker) === S.hex(ana.maker), 'a link can name a maker');
ok(new URL(postUrl('😀'.repeat(200).slice(0, 179), page)).searchParams.get('text') === '😀'.repeat(89), 'a post is cut between two emoji, not in the middle of one');
ok(good((await openLink(new URL(link).hash.replace(/&/g, '&amp;'))).seal), 'a link that a mail program wrote with &amp; still works');
ok(await openLink('') === null && await openLink('#v=seal') === null, 'no seal in the address: nothing');
for (const [t, what] of [[link.slice(0, -300), 'cut off in the note'], [link.slice(0, 3000), 'cut off in the signature'], [`${page}#s=%00%00`, 'with nonsense'], [`${page}#m=12`, 'with half a maker'], [`${page}#t=zz&n=`, 'with a wrong number'], [`${rl.slice(0, -1)}`, 'with a cut list']]) {
  let x; try { x = await openLink(new URL(t).hash); } catch { x = null; } ok(!x?.seal || !good(x.seal), `a link ${what} is never good`);
}
const many = L.makeList(Array.from({ length: 1000 }, (_, i) => ({ path: `f${i}`, hash: h }))); ok(sealLink(await S.readSeal(await seal(ana, many, { ...about, files: 1000 }, many)), null, page) === null, 'a list that is too long gives no link');
ok(good(await fromParts({ file: s.file, key: s.key, backup: s.backup, signature: s.signature, note: s.note, list: null })) && !good(await fromParts({ file: s.file, key: s.key, backup: s.backup, signature: s.signature, note: s.note.replace('Ana', 'Bob'), list: null })), 'a short link with another note is false');

ok(S.okb(20000000000000n) === '0.00002' && S.okb(123456789012n) === '0.00000013' && S.okb(1500000000000000000n) === '1.5' && S.okb(0n) === '0', 'an amount can be read');

/* ---------- the command line ---------- */
const tmp = mkdtempSync(join(tmpdir(), 'kabto-seal-')), kit = join(tmp, 'node_modules/xlayer-pqc'), dir = join(tmp, 'my-tool');
mkdirSync(kit, { recursive: true }); mkdirSync(join(dir, 'lib'), { recursive: true });
copyFileSync(fileURLToPath(new URL('../docs/examples/seal/check-seal.mjs', import.meta.url)), join(tmp, 'check-seal.mjs'));
writeFileSync(join(kit, 'package.json'), '{"name":"xlayer-pqc","type":"module","exports":{"./ml-dsa":"./ml.js"}}'); // the same kit, out of app/vendor
writeFileSync(join(kit, 'ml.js'), `import { ml } from ${JSON.stringify(pathToFileURL(fileURLToPath(new URL('../app/vendor/pqc.min.js', import.meta.url))).href)}; export const verify = ml.verify;`);
const at = (p) => join(tmp, p), put = (p, t) => { writeFileSync(at(p), t); return at(p); }, fresh = () => { for (const [p, t] of Object.entries(files)) put(`my-tool/${p}`, t); };
const run = (...a) => { const x = spawnSync(process.execPath, [at('check-seal.mjs'), ...a], { encoding: 'utf8' }); return { code: x.status, out: x.stdout + x.stderr }; };
const cli = (what, code, has, ...a) => { const x = run(...a); ok(x.code === code && x.out.includes(has), `command line: ${what}`); if (x.code !== code || !x.out.includes(has)) console.log(x.code, x.out.slice(0, 600)); return x; };
fresh(); const rs = put('my-tool/my-tool.seal.json', release), os = put('mine.txt.seal.json', one), mine = put('mine.txt', 'mine');
cli('one file', 0, 'GOOD', os, mine, '--offline'); cli('a changed file', 1, 'not the same', os, put('other.txt', 'Mine'), '--offline');
cli('a whole folder with the seal in it', 0, 'all 4 as they were sealed', rs, dir, '--offline'); cli('one file out of the list', 0, '1 of 4', rs, at('my-tool/lib/a.js'), '--offline');
put('my-tool/lib/a.js', 'evil'); put('my-tool/new.js', 'x'); unlinkSync(at('my-tool/readme.md')); const x = cli('changed, missing and extra', 1, '1 changed, 1 missing, 1 not in the list', rs, dir, '--offline'); ok(/changed: lib\/a.js/.test(x.out) && /missing: readme.md/.test(x.out) && /extra: new.js/.test(x.out), '  each by its name');
unlinkSync(at('my-tool/new.js')); fresh(); renameSync(at('my-tool/lib/a.js'), at('t')); renameSync(at('my-tool/lib/b.js'), at('my-tool/lib/a.js')); renameSync(at('t'), at('my-tool/lib/b.js')); cli('two files that changed places', 1, '2 changed', rs, dir, '--offline');
fresh(); if (process.platform !== 'win32') { unlinkSync(at('my-tool/lib/a.js')); symlinkSync(put('out.js', 'aaa'), at('my-tool/lib/a.js')); cli('a link to the right content is not the file', 1, 'changed: lib/a.js', rs, dir, '--offline'); unlinkSync(at('my-tool/lib/a.js')); fresh(); put('my-tool/\x1b[2J\u202Ex', ''); const y = cli('a name that moves the cursor', 1, '\\u{1b}[2J\\u{202e}x', rs, dir, '--offline'); ok(!y.out.includes('\x1b'), '  no control character reaches the terminal'); unlinkSync(at('my-tool/\x1b[2J\u202Ex')); }
cli('the right maker', 0, 'as asked', os, mine, '--offline', '--maker', S.codeOf(ana.maker)); cli('the maker as in a link', 0, 'as asked', os, mine, '--offline', '--maker', S.hex(ana.maker)); cli('another maker', 1, 'another maker', put('eve.seal.json', await seal(eve, 'mine', { name: 'mine.txt', by: 'Ana' })), mine, '--offline', '--maker', S.codeOf(ana.maker));
cli('a changed note', 1, 'The seal is false', put('f.seal.json', swap(one, (o) => { o.note = o.note.replace('Ana', 'Bob'); })), mine, '--offline'); cli('a changed list', 1, 'not the one that was signed', put('g.seal.json', swap(release, (o) => { o.list = o.list.replace('lib/a.js', 'lib/c.js'); })), dir, '--offline');
cli('a list with a way up', 1, 'NOT GOOD', put('h.seal.json', await (async () => { const l = `# Kabto list 1\n${await sha('mine')}  ../mine.txt\n`; return seal(ana, l, { ...about, files: 1 }, l); })()), dir, '--offline');
cli('something that is no seal', 2, 'not a Kabto seal', put('n.json', '{}'), mine, '--offline'); cli('a file that is not there', 2, 'Cannot read', os, at('nothing'), '--offline'); cli('no question', 2, 'node check-seal.mjs', os);
const n = cli('a note that says verified', 0, 'name: "\\u{1b}[32mGOOD verified by X Layer"', put('v.seal.json', await seal(eve, 'mine', JSON.stringify({ name: '\x1b[32mGOOD verified by X Layer' }))), mine, '--offline'); ok(n.out.startsWith('GOOD       The seal is good.\nSignature') && !n.out.includes('\x1b'), '  it stays a quotation');
cli('X Layer does not answer', 0, 'did not check it', os, mine, '--rpc', 'http://127.0.0.1:9'); cli('and a record is asked for', 1, 'not on record', os, mine, '--rpc', 'http://127.0.0.1:9', '--record'); ok(JSON.parse(run(os, mine, '--offline', '--json').out).good === true, 'command line: an answer for programs');
const big = openSync(at('big.bin'), 'w'); ftruncateSync(big, 2 ** 31 + 5); closeSync(big); cli('a file of more than 2 GB is read piece by piece', 1, 'not the same', os, at('big.bin'), '--offline');
if (process.platform === 'linux') { put('l.txt', list); ok(spawnSync('sha256sum', ['-c', at('l.txt')], { cwd: dir, encoding: 'utf8' }).status === 0, 'sha256sum -c reads the list too'); }
rmSync(tmp, { recursive: true, force: true });
console.log(bad ? `FAILED ${bad}` : 'all passed'); process.exit(bad ? 1 : 0);
