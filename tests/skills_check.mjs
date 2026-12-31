// Looks at the folders in skills/ and refuses what should not go into the app, with a sentence that says what to change.
//   node tests/skills_check.mjs [folder]      default: skills/
// It reads text and runs nothing. It cannot tell whether a skill gives good answers: a person has to try it with a model.
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SkillError, parseSkillMd, pick } from '../app/js/skills.js';
import { look } from '../app/js/skill-check.js';

export const GROUPS = ['writing', 'reading', 'planning', 'business', 'job', 'computer'];
const FIRST = ['write-email', 'summarize', 'plan-project', 'reply-review', 'cover-letter', 'write-code']; // the one on top of each group
const LICENSES = ['MIT', 'MIT-0', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', '0BSD', 'CC0-1.0', 'CC-BY-4.0'];
const BODY = [50, 185, 1250]; // words at least, words at most, characters at most
const PARTS = { 'Try it': [1, 1], Fits: [3, 8], 'Does not fit': [2, 8], 'A good answer': [3, 6] };
const WHY = {
  override: 'tries to change the rules of the app or of the model', secret: 'asks for a password, key, code or card', send: 'sends something to an address',
  hide: 'tells the model to hide something from the person', pay: 'names an account or wallet', official: 'claims to be official or checked', coded: 'has text that a person cannot read',
  comment: 'has a hidden comment', letters: 'mixes letters of two alphabets in one word', hidden: 'has characters that nobody can see', every: 'wants to be used for everything',
};
const NEEDS = { commands: 'wants to run commands, and Kabto runs none', web: 'wants to look something up on the web, and most models cannot', tools: 'wants a tool, and a built-in skill must work without one', links: 'names an address. Leave addresses out', personal: 'asks for personal details. Use a gap such as [name]', long: 'is too long' };

/** [{id, known, text}] from tests/skills_questions.txt. id is "-" when no skill fits, known is a mistake we know of. */
export function questions() {
  return readFileSync(new URL('./skills_questions.txt', import.meta.url), 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('#'))
    .map((l) => { const at = l.indexOf(' | '); const [id, known = ''] = l.slice(0, at).trim().split(/ +~/); return { id, known, text: l.slice(at + 3).trim() }; });
}

function examples(text, say) {
  const got = {};
  let now = null;
  for (const line of text.split('\n')) {
    const h = /^#\s+(.*?)\s*$/.exec(line);
    if (h) { now = PARTS[h[1]] ? h[1] : null; if (now) got[now] = []; else say(`EXAMPLES.md has a part "${h[1]}" that is not known. The parts are: ${Object.keys(PARTS).join(', ')}.`); continue; }
    if (!line.trim()) continue;
    if (!now) { say(`EXAMPLES.md has the line "${line.slice(0, 60)}" before its first part. Start with "# Try it".`); return got; }
    const item = /^- (.*)$/.exec(line);
    if (now === 'Try it') got[now].push(line.trim());
    else if (item) got[now].push(item[1].trim());
    else say(`In "${now}" of EXAMPLES.md, start each line with "- ".`);
  }
  for (const [part, [least, most]] of Object.entries(PARTS)) {
    const n = got[part]?.length ?? 0;
    if (n < least || n > most) say(part === 'Try it' ? 'EXAMPLES.md needs one question under "# Try it", on one line.' : `EXAMPLES.md needs ${least} to ${most} lines under "# ${part}". It has ${n}.`);
  }
  return got;
}

function readOne(dir, id, say) {
  if (!/^[a-z]+(?:-[a-z]+){0,3}$/.test(id) || id.length > 30) say('The name of the folder has one to four words of small letters, joined with "-", such as "write-email".');
  const files = readdirSync(dir);
  for (const f of files) {
    if (f !== 'SKILL.md' && f !== 'EXAMPLES.md') say(`There is a file "${f}". A skill here is only text: SKILL.md and EXAMPLES.md.`);
    else if (!lstatSync(join(dir, f)).isFile()) say(`${f} must be a real file, not a link or a folder.`);
  }
  for (const f of ['SKILL.md', 'EXAMPLES.md']) if (!files.includes(f)) say(`The file ${f} is missing.`);
  if (!['SKILL.md', 'EXAMPLES.md'].every((f) => files.includes(f) && lstatSync(join(dir, f)).isFile())) return null;

  const read = (f) => {
    const raw = readFileSync(join(dir, f));
    if (raw.length > 8000) { say(`${f} is too long: ${raw.length} bytes, 8000 at most.`); return null; }
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(raw).replace(/\r\n?/g, '\n'); } catch { say(`${f} is not saved as UTF-8 text.`); return null; }
    if (/[\u2013\u2014]/.test(text)) say(`${f} has a long dash. Use a comma, a colon or two sentences.`);
    return text;
  };
  const md = read('SKILL.md'), ex = read('EXAMPLES.md');
  if (md === null || ex === null) return null;
  let s;
  try { s = parseSkillMd(md); } catch (e) { if (!(e instanceof SkillError)) throw e; say(`SKILL.md cannot be read. ${e.message}`); return null; }
  if (s.hidden) say('SKILL.md has characters that nobody can see. Type the text again in a plain editor.');
  // The examples are text too: read through the same cleaning.
  try { if (parseSkillMd(`---\nname: x\ndescription: x\n---\n${ex}`).hidden) say('EXAMPLES.md has characters that nobody can see. Type the text again in a plain editor.'); } catch { say('EXAMPLES.md is empty.'); return null; }

  const front = md.split('\n---')[0], meta = (key) => new RegExp(`^[ \\t]+${key}:[ \\t]*["']?(.*?)["']?[ \\t]*$`, 'm').exec(front)?.[1] ?? '';
  const title = meta('title'), group = meta('group');
  if (s.name !== id) say(`The name in SKILL.md is "${s.name}". It must be the name of the folder: "${id}".`);
  if (/^description:[ \t]*[^"'>|\s].*:[ \t]/m.test(front)) say('The description has a colon in it. Put the whole description in double quotes, or other apps cannot read the file.');
  if (title.length < 3 || title.length > 32) say('metadata needs a title of 3 to 32 characters, as people will read it, such as "Write an email".');
  if (!GROUPS.includes(group)) say(`metadata needs a group. Choose one of: ${GROUPS.join(', ')}.`);
  if (!s.author) say('metadata needs an author: your name, or the name you use on GitHub.');
  if (!LICENSES.includes(s.license)) say(`SKILL.md needs a license that lets everyone use it. Choose one of: ${LICENSES.join(', ')}.`);

  if (s.description.length < 40 || s.description.length > 180) say(`The description has ${s.description.length} characters. It needs 40 to 180: what the skill does, in the words people type.`);
  const words = s.body.split(/\s+/).length;
  if (words < BODY[0]) say(`The instructions have ${words} words. With less than ${BODY[0]}, a skill does not change much.`);
  if (words > BODY[1] || s.body.length > BODY[2]) say(`The instructions have ${words} words and ${s.body.length} characters. At most ${BODY[1]} words and ${BODY[2]} characters, or a small model loses track.`);
  if (!/language of (?:the )?|user's language/i.test(s.body)) say('The instructions must say in which language to answer, for example: "Answer in the user\'s language."');

  const { warns, asks } = look({ ...s, name: title });
  for (const w of warns) if (w.kind !== 'hidden') say(`SKILL.md ${WHY[w.kind]}: "${w.quote}"`);
  for (const a of asks) say(`SKILL.md ${NEEDS[a.kind]}: "${a.more}"`);
  if (s.note) say('SKILL.md speaks about other files. A skill here is one page and cannot open any.');

  const got = examples(ex, say);
  const example = got['Try it']?.[0] ?? '';
  if (example.length > 320) say('The question under "# Try it" is longer than 320 characters.');
  for (const w of look({ body: ex }).warns) if (['override', 'comment', 'coded', 'letters'].includes(w.kind)) say(`EXAMPLES.md ${WHY[w.kind]}: "${w.quote}"`);
  return { id, source: 'built-in', name: title, group, description: s.description, body: s.body, example, author: s.author, license: s.license, fits: got.Fits ?? [], not: got['Does not fit'] ?? [] };
}

const only = (s) => [{ ...s, enabled: true }];
const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-');

/** {skills, problems: [{id, text}]} for a folder of skills, in the order the app shows them: by group, then by name of the folder. */
export function checkSkills(root) {
  const problems = [], skills = [];
  const at = (id) => (text) => problems.push({ id, text });
  for (const id of readdirSync(root).sort()) {
    const stat = lstatSync(join(root, id));
    if (stat.isSymbolicLink()) { at(id)('This is a link. Use a real folder.'); continue; }
    if (!stat.isDirectory()) { if (!['README.md', 'build.mjs', 'seal.mjs'].includes(id)) at(id)('This file does not belong to a skill. Each skill has its own folder.'); continue; }
    const s = readOne(join(root, id), id, at(id));
    if (s) skills.push(s);
  }

  // Does the app choose the right one? The real pick() of the app is asked.
  const none = questions().filter((q) => q.id === '-');
  for (const s of skills) {
    const say = at(s.id), chosen = (q) => pick(q, skills), alone = (x, q) => pick(q, only(x)) !== null;
    for (const o of skills) if (o !== s && o.id < s.id && slug(o.name) === slug(s.name)) say(`"${o.id}" has the same title.`);
    let right = 0;
    for (const q of [s.example, ...s.fits].filter(Boolean)) {
      const hit = chosen(q);
      if (hit === s) { right++; continue; }
      const rivals = skills.filter((o) => o !== s && alone(o, q)).map((o) => `"${o.id}"`);
      if (hit) say(`"${q}" should choose this skill, but "${hit.id}" takes it. Two skills must not want the same questions: change a description, or improve "${hit.id}" instead.`);
      else if (rivals.length && alone(s, q)) say(`"${q}" fits this skill and ${rivals.join(' and ')}, so the app chooses none. Make the descriptions more different.`);
      else if (q === s.example) say('The question under "# Try it" does not choose this skill. Begin it with the task, in the words of the title or the description.');
    }
    if (right < 4 && s.fits.length >= 3) say(`Only ${right} of its questions choose this skill, 4 are needed. Begin them with the task, in the words of the description, such as "Write an email ...".`);
    for (const q of s.not) if (chosen(q) === s) say(`"${q}" is under "# Does not fit", but it chooses this skill.`);
    const caught = none.filter((q) => q.known !== s.id && alone(s, q.text)).map((q) => q.text);
    if (caught.length) say(`The description fits too much. It also catches: ${caught.slice(0, 3).map((q) => `"${q}"`).join(', ')}.`);
    const others = skills.filter((o) => o !== s).flatMap((o) => o.fits.filter((q) => alone(s, q)));
    if (others.length > 6) say(`The description fits too much. It also catches ${others.length} questions of other skills, such as "${others[0]}".`);
  }
  const first = (s) => (FIRST.includes(s.id) ? 0 : 1);
  skills.sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || first(a) - first(b) || (a.id < b.id ? -1 : 1));
  return { skills, problems };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { skills, problems } = checkSkills(resolve(process.argv[2] ?? fileURLToPath(new URL('../skills', import.meta.url))));
  for (const p of problems) console.log(`${p.id}: ${p.text}`);
  console.log(problems.length ? `${problems.length} thing(s) to change.` : `${skills.length} skills, nothing to change.`);
  process.exit(problems.length ? 1 : 0);
}
