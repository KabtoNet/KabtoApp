// skill-seal.js: is a skill the one that was sealed? For a skill that comes with a seal, and for the skills built into Kabto.
// No page and no key in here. `verify(key, message, signature)` answers true or false: the worker of maker.js in the app,
// the signature kit itself in the tests. Nothing leaves the device.
//
// The built-in skills carry one seal of the project, app/skills.seal.json: a list with one line for each skill. Until the
// owner of the project has sealed them, that file says so and nothing else. To seal them: node skills/seal.mjs BACKUP
import * as S from './seal.js';
import { makeList } from './seal-list.js';

/** The maker of the Kabto project, 64 hex digits. Empty until skills/seal.mjs writes it. Only a seal from this maker counts as ours. */
export const PROJECT = '';

/** What the project seals of one built-in skill: its line of skills.json, written in one way only. */
export const builtInText = (s) => JSON.stringify([s.id, s.name, s.group, s.description, s.body, s.example ?? '', s.author ?? '', s.license ?? '']);
/** The name of a built-in skill in the list of the seal. */
export const builtInName = (s) => `${s.id}.skill`;

const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * A SKILL.md and the seal that came with it. raw: the bytes of the file as they came. sealText: '' when there was none.
 * {state, code, seal}: state 'none' | 'good' | 'changed' | 'false' | 'unread'. code: the code of the maker, when the signature is good.
 * A seal of a folder counts too: then its line for SKILL.md must have the fingerprint of this file.
 */
export async function skillSeal(raw, sealText, verify) {
  if (!sealText) return { state: 'none', code: '' };
  let seal;
  try { seal = await S.readSeal(sealText); } catch { return { state: 'unread', code: '' }; }
  if (seal.lost) return { state: 'unread', code: '' };
  let ok;
  try { ok = !seal.badList && await verify(seal.key, seal.message, seal.signature); } catch { return { state: 'unread', code: '' }; }
  if (!ok) return { state: 'false', code: '' };
  const hash = await S.sha256(raw);
  let fits = same(hash, seal.file);
  if (seal.files) {
    const want = S.hex(hash), named = seal.files.filter((f) => /(?:^|\/)SKILL\.md$/i.test(f.path));
    fits = named.length ? named.some((f) => f.hash === want) : seal.files.some((f) => f.hash === want);
  }
  return { state: fits ? 'good' : 'changed', code: S.codeOf(seal.maker), seal };
}

/**
 * The built-in skills against the seal of the project. skills: as in app/skills.json. sealText: app/skills.seal.json.
 * {state, code, each}: state 'none' (not sealed yet) | 'good' | 'other' (a good seal, but not from PROJECT) | 'false' | 'unread'.
 * each: Map id -> 'same' | 'changed' | 'new' (not in the seal), only for 'good'.
 */
export async function builtInSeal(skills, sealText, verify, project = PROJECT) {
  const each = new Map();
  let o;
  try { o = JSON.parse(sealText); } catch { return { state: 'unread', code: '', each }; }
  if (o?.kabto_seal === 0) return { state: 'none', code: '', each };
  let seal;
  try { seal = await S.readSeal(sealText); } catch { return { state: 'unread', code: '', each }; }
  if (!seal.files) return { state: seal.badList ? 'false' : 'unread', code: '', each };
  let ok;
  try { ok = await verify(seal.key, seal.message, seal.signature); } catch { return { state: 'unread', code: '', each }; }
  if (!ok) return { state: 'false', code: '', each };
  const code = S.codeOf(seal.maker);
  if (!/^[0-9a-f]{64}$/.test(project) || S.hex(seal.maker) !== project) return { state: 'other', code, each };
  const want = new Map(seal.files.map((f) => [f.path, f.hash]));
  for (const s of skills) {
    const h = want.get(builtInName(s));
    each.set(s.id, h === undefined ? 'new' : h === S.hex(await S.sha256(S.utf8(builtInText(s)))) ? 'same' : 'changed');
  }
  return { state: 'good', code, each };
}

/** The list that the project signs, for skills/seal.mjs: the same lines that builtInSeal() looks for. */
export async function builtInList(skills) {
  return makeList(await Promise.all(skills.map(async (s) => ({ path: builtInName(s), hash: S.hex(await S.sha256(S.utf8(builtInText(s)))) }))));
}
