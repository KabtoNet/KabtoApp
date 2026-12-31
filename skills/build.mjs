// Makes app/skills.json from the folders in skills/.   node skills/build.mjs
// It stops when a skill has a problem, and then changes nothing. No package is needed.
import { renameSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkSkills } from '../tests/skills_check.mjs';

export function asJson(skills) {
  return `${JSON.stringify(skills.map(({ id, name, group, description, body, example, author, license }) => ({ id, name, group, description, body, example, author, license })), null, 1)}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { skills, problems } = checkSkills(fileURLToPath(new URL('.', import.meta.url)));
  for (const p of problems) console.error(`${p.id}: ${p.text}`);
  if (problems.length) { console.error(`${problems.length} thing(s) to change. app/skills.json was not touched.`); process.exit(1); }
  const to = fileURLToPath(new URL('../app/skills.json', import.meta.url));
  writeFileSync(`${to}.new`, asJson(skills));
  renameSync(`${to}.new`, to);
  console.log(`app/skills.json: ${skills.length} skills.`);
}
