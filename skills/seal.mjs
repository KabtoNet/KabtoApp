// Seals the built-in skills with the maker key of the Kabto project.     node skills/seal.mjs BACKUP-FILE
//   BACKUP-FILE: the backup of a maker key, made in the app (Seal, Make a key). Keep it outside this folder: it is never committed.
//   The password is asked in the terminal, or read from KABTO_SEAL_PASSWORD.
// It writes app/skills.seal.json (one list: a line for each skill, see app/js/skill-seal.js), the maker of the project in
// app/js/skill-seal.js the first time, and a new VERSION in app/sw.js. Run it again after every change of the skills.
//   node skills/seal.mjs --check       says whether app/skills.seal.json fits app/skills.json. No key is needed.
// No package is needed. The secret keys stay in this process and are never written anywhere.
import { existsSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as S from '../app/js/seal.js';
import { PROJECT, builtInList, builtInSeal } from '../app/js/skill-seal.js';
import { ml, slh } from '../app/vendor/pqc.min.js';
import { checkSkills } from '../tests/skills_check.mjs';
import { asJson } from './build.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), at = (f) => fileURLToPath(new URL(`../${f}`, import.meta.url));
class Stop extends Error {}
const write = (f, text) => { writeFileSync(`${at(f)}.new`, text); renameSync(`${at(f)}.new`, at(f)); };

async function check() {
  const skills = JSON.parse(readFileSync(at('app/skills.json'), 'utf8'));
  const r = await builtInSeal(skills, readFileSync(at('app/skills.seal.json'), 'utf8'), async (key, message, signature) => ml.verify(key, message, signature));
  const changed = [...r.each].filter(([, v]) => v !== 'same').map(([id, v]) => `${id} (${v})`);
  if (r.state === 'good' && !changed.length) { console.log(`The ${skills.length} built-in skills are sealed by the Kabto project, maker ${r.code}. Nothing changed since.`); return 0; }
  console.log(r.state === 'good' ? `Not sealed as they are now: ${changed.join(', ')}.` : r.state === 'none' ? 'The built-in skills are not sealed yet.' : r.state === 'other' ? `Sealed by ${r.code}, which is not the maker of the project in app/js/skill-seal.js.` : 'The seal of the built-in skills is damaged or false.');
  return 1;
}

/** The password, without showing it. */
async function password() {
  if (process.env.KABTO_SEAL_PASSWORD) return process.env.KABTO_SEAL_PASSWORD;
  const input = process.stdin;
  if (!input.isTTY) throw new Stop('Run this in a terminal, or give the password in KABTO_SEAL_PASSWORD.');
  process.stdout.write('Password of the backup: ');
  return new Promise((yes) => {
    let said = '';
    input.setRawMode(true); input.setEncoding('utf8'); input.resume();
    input.on('data', function on(text) {
      for (const c of text) {
        if (c === '\u0003') { input.setRawMode(false); process.stdout.write('\n'); process.exit(130); }
        if (c === '\r' || c === '\n') { input.setRawMode(false); input.pause(); input.off('data', on); process.stdout.write('\n'); yes(said); return; }
        said = c === '\u007f' || c === '\b' ? said.slice(0, -1) : said + c;
      }
    });
  });
}

/** The two seeds in a backup of the app (maker.js): {one, two}. The same rules as openBackup() there. */
async function openBackup(path, pass) {
  let o, salt, iv, data;
  try {
    o = JSON.parse(readFileSync(path, 'utf8'));
    if (o.kabto_maker_backup !== 1 || !Number.isInteger(o.rounds) || o.rounds < 100_000 || o.rounds > 5_000_000) throw new Error('no');
    salt = S.unb64(o.salt, 16); iv = S.unb64(o.iv, 12); data = S.unb64(o.data, 96);
  } catch { throw new Stop('This is not the backup of a maker key.'); }
  const from = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  const lock = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: o.rounds }, from, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  let both; try { both = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, lock, data)); } catch { throw new Stop('The password is wrong.'); }
  return { one: both.slice(0, 32), two: both.slice(32) };
}

async function seal(path) {
  if (!existsSync(path)) throw new Stop(`There is no file at ${path}.`);
  const inside = relative(realpathSync(root), realpathSync(path));
  if (!inside.startsWith('..') && !isAbsolute(inside)) throw new Stop('The backup lies inside this project, where it could be committed. Move it out first.');
  const { skills, problems } = checkSkills(at('skills'));
  if (problems.length) throw new Stop(`The skills have ${problems.length} problem(s). Run node skills/build.mjs to see them.`);
  const text = readFileSync(at('app/skills.json'), 'utf8');
  if (asJson(skills) !== text) throw new Stop('app/skills.json is older than the folders in skills/. Run node skills/build.mjs first.');
  const ours = JSON.parse(text), { one, two } = await openBackup(path, await password());
  const k = ml.keygenFromSeed(one), backup = slh.keygenFromSeed(two).publicKey;
  one.fill(0); two.fill(0);
  const maker = await S.makerOf(k.publicKey, backup), id = S.hex(maker), code = S.codeOf(maker);
  if (PROJECT && PROJECT !== id) { k.secretKey.fill(0); throw new Stop(`This is the key ${code}. The project seals with another one, in app/js/skill-seal.js. To change the key of the project, empty PROJECT there first.`); }
  const list = await builtInList(ours), file = await S.sha256(S.utf8(list));
  const note = S.makeNote({ name: 'The built-in skills of Kabto', kind: 'skill', by: 'Kabto', files: ours.length }), noteHash = await S.sha256(S.utf8(note));
  const message = await S.sealMessage(maker, file, noteHash), signature = ml.sign(k.secretKey, message);
  k.secretKey.fill(0);
  if (!ml.verify(k.publicKey, message, signature)) throw new Stop('The signature did not work. Nothing was written.');
  const raw = S.writeSeal({ file, size: S.utf8(list).length, note, key: k.publicKey, backup, signature, maker, list });
  const r = await builtInSeal(ours, raw, async (a, b, c) => ml.verify(a, b, c), id);
  if (r.state !== 'good' || [...r.each.values()].some((v) => v !== 'same')) throw new Stop('The new seal does not fit. Nothing was written.');

  write('app/skills.seal.json', raw);
  if (!PROJECT) {
    const js = readFileSync(at('app/js/skill-seal.js'), 'utf8'), now = js.replace(/^export const PROJECT = '';$/m, `export const PROJECT = '${id}';`);
    if (now === js) throw new Stop('app/js/skill-seal.js has no empty line for PROJECT. The seal was written, the maker not.');
    write('app/js/skill-seal.js', now);
  }
  const sw = readFileSync(at('app/sw.js'), 'utf8');
  write('app/sw.js', sw.replace(/^const VERSION = '(\d+)';$/m, (_, n) => `const VERSION = '${Number(n) + 1}';`));
  console.log(`Sealed ${ours.length} built-in skills. Maker of the project: ${code}.`);
  console.log(`Changed: app/skills.seal.json${PROJECT ? '' : ', app/js/skill-seal.js'}, app/sw.js. Commit them. Never commit the backup.`);
  if (!PROJECT) console.log('Show this code on the site and in docs/site/seal.md, so that people can compare it.');
}

const [first] = process.argv.slice(2);
try {
  if (first === '--check') process.exit(await check());
  if (!first || first.startsWith('-')) throw new Stop('node skills/seal.mjs BACKUP-FILE   or   node skills/seal.mjs --check');
  await seal(first);
} catch (e) {
  if (!(e instanceof Stop)) throw e;
  console.error(e.message); process.exit(2);
}
