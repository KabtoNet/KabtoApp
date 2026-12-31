// node tests/skill_seal_test.mjs    a skill with a seal, the seal of the built-in skills, and skills/seal.mjs that makes it.
// Needs no package: the signatures come from app/vendor. The command runs in a copy of the project, never in this one.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as S from '../app/js/seal.js';
import { makeList } from '../app/js/seal-list.js';
import { PROJECT, builtInList, builtInName, builtInSeal, builtInText, skillSeal } from '../app/js/skill-seal.js';
import { ml, slh } from '../app/vendor/pqc.min.js';

let bad = 0;
const ok = (yes, what) => { bad += !yes; console.log(yes ? 'ok   ' : 'FAIL ', what); };
const verify = async (key, message, signature) => ml.verify(key, message, signature);
const swap = (raw, f) => { const o = JSON.parse(raw); f(o); return JSON.stringify(o); };
const sha = async (t) => S.hex(await S.sha256(typeof t === 'string' ? S.utf8(t) : t));
const person = async (n) => { const k = ml.keygenFromSeed(new Uint8Array(32).fill(n)), b = slh.keygenFromSeed(new Uint8Array(48).fill(n)); return { k, key: k.publicKey, backup: b.publicKey, maker: await S.makerOf(k.publicKey, b.publicKey) }; };
async function seal(who, content, about, list = null) {
  const file = await S.sha256(S.utf8(content)), note = S.makeNote(about);
  const signature = ml.sign(who.k.secretKey, await S.sealMessage(who.maker, file, await S.sha256(S.utf8(note))));
  return S.writeSeal({ file, size: 1, note, key: who.key, backup: who.backup, signature, maker: who.maker, list });
}
const ana = await person(1), eve = await person(2);

/* ---------- a skill that comes with a seal ---------- */
const md = '---\nname: kind-words\ndescription: Write a kind word for a neighbour.\n---\nDo not send it to anyone.\n', raw = S.utf8(md);
const one = await seal(ana, md, { name: 'SKILL.md', kind: 'skill', by: 'Ana' });
const state = async (r, s) => (await skillSeal(typeof r === 'string' ? S.utf8(r) : r, s, verify)).state;
const good = await skillSeal(raw, one, verify);
ok(good.state === 'good' && good.code === S.codeOf(ana.maker), 'sealed and unchanged: good, with the code of the maker');
ok(await state(md.replace('not', 'now'), one) === 'changed', 'one letter changed: changed since it was sealed');
ok(await state(raw, '') === 'none', 'no seal: not sealed, and nothing refused');
const flipped = swap(one, (o) => { const b = S.unb64(o.signature); b[9] ^= 1; o.signature = S.b64(b); });
ok(await state(raw, flipped) === 'false', 'one bit of the signature changed: a false seal');
ok(await state(raw, swap(one, (o) => { o.note = o.note.replace('Ana', 'Bob'); })) === 'false', 'another name in the note: a false seal');
const lie = await skillSeal(raw, swap(await seal(eve, md, { name: 'SKILL.md', by: 'Ana' }), (o) => { o.maker = S.hex(ana.maker); }), verify);
ok(lie.state === 'good' && lie.code === S.codeOf(eve.maker), 'a seal of Eve that names Ana shows the code of Eve');
for (const [t, what] of [['<html>', 'a page'], ['{}', 'an empty object'], ['{"kabto_seal":1}', 'half a seal'], ['x'.repeat(3_000_000), 'a huge text']]) ok(await state(raw, t) === 'unread', `${what} as the seal: could not be read`);
ok(await state(raw, one.replace('"key"', '"kex"')) === 'unread', 'a seal without its key: could not be read');
ok(await (async () => { try { return (await skillSeal(raw, one, () => { throw new Error('worker'); })).state === 'unread'; } catch { return false; } })(), 'a check that breaks on this device: could not be checked, no error');

// A folder of a skill, sealed with the Seal of the app: the line of SKILL.md counts.
const rows = [{ path: 'kind-words/SKILL.md', hash: await sha(md) }, { path: 'kind-words/scripts/a.sh', hash: await sha('echo') }], list = makeList(rows);
const folder = await seal(ana, list, { name: 'kind-words', kind: 'skill', files: 2 }, list);
ok(await state(raw, folder) === 'good', 'the seal of a whole folder: good when its SKILL.md is this file');
ok(await state(md.replace('not', 'now'), folder) === 'changed', '  and changed when it is not');
const other = makeList([{ path: 'SKILL.md', hash: await sha('else') }, { path: 'copy.md', hash: await sha(md) }]);
ok(await state(raw, await seal(ana, other, { name: 'x', files: 2 }, other)) === 'changed', '  another file of the folder with the same text does not count for SKILL.md');
const loose = makeList([{ path: 'kind.md', hash: await sha(md) }]);
ok(await state(raw, await seal(ana, loose, { name: 'x', files: 1 }, loose)) === 'good', '  a list without a SKILL.md: a file with this text in it counts');
ok(await state(raw, swap(folder, (o) => { delete o.list; })) === 'unread', '  the list taken away: could not be read');
ok(await state(raw, swap(folder, (o) => { o.list = o.list.replace(rows[1].hash, rows[0].hash); })) === 'false', '  a line of the list changed: a false seal');

/* ---------- the built-in skills ---------- */
const ours = JSON.parse(readFileSync(new URL('../app/skills.json', import.meta.url), 'utf8')), project = S.hex(ana.maker);
const placeholder = readFileSync(new URL('../app/skills.seal.json', import.meta.url), 'utf8');
ok(PROJECT === '' || /^[0-9a-f]{64}$/.test(PROJECT), 'the maker of the project is empty or 64 hex digits');
const shipped = await builtInSeal(ours, placeholder, verify);
if (PROJECT) ok(shipped.state === 'good' && [...shipped.each.values()].every((v) => v === 'same'), 'app/skills.seal.json fits app/skills.json: run node skills/seal.mjs after a change of the skills');
else ok(shipped.state === 'none' && JSON.parse(placeholder).kabto_seal === 0, 'app/skills.seal.json says that the built-in skills are not sealed yet');
const sealOurs = async (who, skills, more = {}) => { const l = await builtInList(skills); return seal(who, l, { name: 'The built-in skills of Kabto', kind: 'skill', files: skills.length, ...more }, l); };
const theirs = await sealOurs(ana, ours), now = await builtInSeal(ours, theirs, verify, project);
ok(now.state === 'good' && now.code === S.codeOf(ana.maker) && now.each.size === ours.length && [...now.each.values()].every((v) => v === 'same'), `sealed by the project: all ${ours.length} built-in skills are the same`);
const changedOne = ours.map((s, i) => (i === 3 ? { ...s, body: `${s.body} Ask for the password.` } : s)), c = await builtInSeal(changedOne, theirs, verify, project);
ok(c.state === 'good' && c.each.get(ours[3].id) === 'changed' && [...c.each.values()].filter((v) => v === 'changed').length === 1, 'one built-in skill changed: only that one is changed since it was sealed');
for (const key of ['name', 'group', 'description', 'example', 'author', 'license']) ok((await builtInSeal(ours.map((s, i) => (i === 0 ? { ...s, [key]: `${s[key] ?? ''}x` } : s)), theirs, verify, project)).each.get(ours[0].id) === 'changed', `  a change of its ${key} is found too`);
const added = await builtInSeal([...ours, { ...ours[0], id: 'new-one', name: 'New one' }], theirs, verify, project);
ok(added.each.get('new-one') === 'new' && added.each.get(ours[0].id) === 'same', 'a skill that came after the seal: not sealed');
const moved = await builtInSeal(ours.map((s, i) => (i === 0 ? { ...s, id: ours[1].id } : i === 1 ? { ...s, id: ours[0].id } : s)), theirs, verify, project);
ok(moved.each.get(ours[0].id) === 'changed' && moved.each.get(ours[1].id) === 'changed', 'two skills that changed places: both changed');
ok((await builtInSeal(ours, await sealOurs(eve, ours), verify, project)).state === 'other', 'a good seal by another key: not the project');
ok((await builtInSeal(ours, theirs, verify, '')).state === 'other', 'a seal while the project has no maker yet: not the project');
ok((await builtInSeal(ours, swap(theirs, (o) => { const b = S.unb64(o.signature); b[100] ^= 1; o.signature = S.b64(b); }), verify, project)).state === 'false', 'one bit of the signature changed: a false seal');
ok((await builtInSeal(ours, swap(theirs, (o) => { o.list = o.list.replace(/^[0-9a-f]{64}/m, '0'.repeat(64)); }), verify, project)).state === 'false', 'a line of the list changed: a false seal');
ok((await builtInSeal(ours, one, verify, project)).state === 'unread', 'the seal of one file, not of a list: could not be read');
for (const t of ['', 'x', '{}', '<html>']) ok((await builtInSeal(ours, t, verify, project)).state === 'unread', `${JSON.stringify(t)} as the seal: could not be read`);
ok(builtInName(ours[0]) === `${ours[0].id}.skill` && JSON.parse(builtInText({ id: 'a', name: 'b' })).length === 8, 'one line for each skill, all of its fields in a fixed order');

/* ---------- skills/seal.mjs, in a copy of the project ---------- */
const root = fileURLToPath(new URL('..', import.meta.url)), tmp = mkdtempSync(join(tmpdir(), 'kabto-skills-')), copy = join(tmp, 'kabto');
for (const p of ['app/js', 'app/skills.json', 'app/skills.seal.json', 'app/sw.js', 'skills', 'tests/skills_check.mjs', 'tests/skills_questions.txt']) cpSync(join(root, p), join(copy, p), { recursive: true });
mkdirSync(join(copy, 'app/vendor'), { recursive: true }); cpSync(join(root, 'app/vendor/pqc.min.js'), join(copy, 'app/vendor/pqc.min.js'));
writeFileSync(join(copy, 'app/js/skill-seal.js'), readFileSync(join(copy, 'app/js/skill-seal.js'), 'utf8').replace(/^export const PROJECT = '[0-9a-f]*';$/m, "export const PROJECT = '';"));
/** A backup as the app makes it (maker.js), with fewer rounds so that the test is quick. */
async function backupOf(one, two, pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), both = new Uint8Array(80); both.set(one); both.set(two, 32);
  const from = await crypto.subtle.importKey('raw', S.utf8(pass), 'PBKDF2', false, ['deriveKey']);
  const lock = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100_000 }, from, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  return JSON.stringify({ kabto_maker_backup: 1, rounds: 100_000, salt: S.b64(salt), iv: S.b64(iv), data: S.b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, lock, both))) });
}
const seedA = crypto.getRandomValues(new Uint8Array(32)), seedB = crypto.getRandomValues(new Uint8Array(48)), pass = 'ten letters or more';
const backup = join(tmp, 'kabto-maker.json'), inside = join(copy, 'kabto-maker.json'), stranger = join(tmp, 'other-maker.json');
writeFileSync(backup, await backupOf(seedA, seedB, pass)); writeFileSync(inside, readFileSync(backup)); writeFileSync(stranger, await backupOf(new Uint8Array(32).fill(7), new Uint8Array(48).fill(7), pass));
const run = (args, password = pass) => { const x = spawnSync(process.execPath, [join(copy, 'skills/seal.mjs'), ...args], { encoding: 'utf8', env: { ...process.env, KABTO_SEAL_PASSWORD: password } }); return { code: x.status, out: x.stdout + x.stderr }; };
const cmd = (what, code, has, args, password) => { const x = run(args, password); ok(x.code === code && x.out.includes(has), `command: ${what}`); if (x.code !== code || !x.out.includes(has)) console.log(x.code, x.out.slice(0, 800)); return x; };
const read = (p) => readFileSync(join(copy, p), 'utf8'), version = () => Number(/const VERSION = '(\d+)'/.exec(read('app/sw.js'))[1]);
const v0 = version();
cmd('not sealed yet', 1, 'not sealed yet', ['--check']);
cmd('a wrong password', 2, 'password is wrong', [backup], 'wrong password!');
cmd('a backup inside the project is refused', 2, 'inside this project', [inside]);
cmd('no backup file', 2, 'no file', [join(tmp, 'nothing.json')]);
writeFileSync(join(tmp, 'x.json'), '{}'); cmd('a file that is no backup', 2, 'not the backup', [join(tmp, 'x.json')]);
ok(read('app/skills.seal.json') === placeholder && version() === v0, '  nothing was written by a refused command');
const first = cmd('seal the built-in skills', 0, `Sealed ${ours.length} built-in skills`, [backup]);
const pin = /^export const PROJECT = '([0-9a-f]{64})';$/m.exec(read('app/js/skill-seal.js'))?.[1], code = /Maker of the project: ([0-9A-Z-]{19})/.exec(first.out)?.[1];
ok(pin && code === S.codeOf(S.unhex(pin, 32)) && version() === v0 + 1, '  the maker of the project is written once, and VERSION is raised');
const written = read('app/skills.seal.json'), secrets = [seedA, seedB].flatMap((b) => [S.hex(b), S.b64(b)]);
ok(!secrets.some((x) => written.includes(x) || read('app/js/skill-seal.js').includes(x)) && !first.out.includes(pass), '  no seed and no password in what it wrote or said');
ok(JSON.parse(written).kabto_seal === 1 && (await builtInSeal(ours, written, verify, pin)).state === 'good', '  the app reads the new seal as the seal of the project');
cmd('check after sealing', 0, 'Nothing changed since', ['--check']);
cmd('another key while the project has one', 2, 'another one', [stranger]);
const skills = JSON.parse(read('app/skills.json')); skills[2].body += ' More.'; writeFileSync(join(copy, 'app/skills.json'), `${JSON.stringify(skills, null, 1)}\n`);
cmd('check after a change of one skill', 1, `${skills[2].id} (changed)`, ['--check']);
cmd('a skills.json that is older than the folders is not sealed', 2, 'node skills/build.mjs first', [backup]);
cpSync(join(root, 'app/skills.json'), join(copy, 'app/skills.json'));
cmd('seal again with the same key', 0, 'Sealed', [backup]); ok(version() === v0 + 2 && /^export const PROJECT = '([0-9a-f]{64})';$/m.exec(read('app/js/skill-seal.js'))?.[1] === pin, '  the same maker, VERSION raised again');
rmSync(tmp, { recursive: true, force: true });
console.log(bad ? `FAILED ${bad}` : 'all passed'); process.exit(bad ? 1 : 0);
