// The other languages: the same tree as W, nothing unknown, nothing that breaks a sentence. node tests/lang_test.mjs
import { strict as assert } from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import { W, LANGS, speak } from '../app/js/words.js';
import { EN } from '../app/js/report-words.js';
const FREE = new Set(['name']); let bad = 0;
const no = (where, what) => { bad++; if (bad < 60) console.log(`FAIL  ${where}: ${what}`); };
const count = (o) => Object.values(o).reduce((n, v) => n + (v && typeof v === 'object' ? count(v) : ['string', 'function'].includes(typeof v) ? 1 : 0), 0);
// What a sentence holds and must keep: addresses, code, names between { } and numbers with a unit
const kept = (s) => [...s.matchAll(/https?:\/\/[^\s"',)]+|\b[\w-]+\.(?:vercel\.app|cloud)\b|`[^`]+`|\bAlt\+\w\b/g)].map((m) => m[0].replace(/[.:]$/, '')).sort();
const samples = [[3, 5, 7, 2], ['Alpha', 'Beta', 'Gamma', 'Delta'], [1, 1, 1, 1], [0, 0, 0, 0], ['Alpha', 3, 'Gamma', 4], [3, 'Beta', 5, 'Delta']];
function walk(mine, all, at) {
  for (const [k, v] of Object.entries(mine)) {
    const where = `${at}.${k}`, old = all[k];
    if (!Object.hasOwn(all, k)) { no(where, 'is not in the English one'); continue; }
    if (typeof v !== typeof old || Array.isArray(v) !== Array.isArray(old)) { no(where, `is a ${typeof v}, the English one a ${typeof old}`); continue; }
    if (v && typeof v === 'object') { if (Array.isArray(v) && v.length !== old.length) no(where, `has ${v.length} entries, the English one ${old.length}`); else walk(v, old, where); continue; }
    if (typeof v === 'string') { if (!v.trim() && old.trim()) no(where, 'is empty'); if (kept(v).join() !== kept(old).join()) no(where, `changed ${kept(old)} to ${kept(v)}`); if (/[<>]/.test(v) && !/[<>]/.test(old)) no(where, 'holds < or >'); }
    if (typeof v === 'function') for (const a of samples) {
      let one; try { one = old(...a); } catch { continue; }
      if (typeof one !== 'string') continue;
      let two; try { two = v(...a); } catch (e) { no(where, `breaks with ${a}: ${e.message}`); break; }
      if (typeof two !== 'string' || /undefined|NaN|\[object/.test(two) && !/undefined|NaN|\[object/.test(one)) { no(where, `says "${two}" for "${one}"`); break; }
      const lost = a.filter((x) => typeof x === 'string' && one.includes(x) && !two.includes(x)); if (lost.length) { no(where, `lost ${lost} of "${one}"`); break; }
    }
  }
}
const total = count(W), GIVEN = ['n', 'day', 'date'], inReports = count(EN) - GIVEN.length; // these three are made from the locale
const dash = (id, f) => { if (/\u2014|\u2013/.test(readFileSync(new URL(`../app/js/lang/${f}.js`, import.meta.url), 'utf8')) && !['zh', 'ja', 'ru'].includes(id)) no(f, 'holds a long dash'); };
for (const [id, name] of LANGS.slice(1)) {
  const more = (await import(`../app/js/lang/${id}.js`)).default;
  walk(more, W, id);
  const reports = (await import(`../app/js/lang/reports/${id}.js`)).default; // the sentences of reports, see report-words.js
  walk(reports, EN, `reports/${id}`); for (const k of GIVEN) if (k in reports) no(`reports/${id}.${k}`, 'is made from the locale');
  dash(id, id); dash(id, `reports/${id}`);
  console.log(`${id}  ${name}: ${count(more)} of ${total} sentences, ${count(reports)} of ${inReports} in reports`);
}
for (const f of ['', 'reports/']) assert.deepEqual(readdirSync(new URL(`../app/js/lang/${f}`, import.meta.url)).filter((x) => x.endsWith('.js')).sort(), LANGS.slice(1).map(([id]) => `${id}.js`).sort());
const t = { a: 'x', b: { c: (n) => `${n}` , d: ['p', 'q'] } };
assert.equal(speak(t, { a: 'y', b: { c: () => { throw 1; }, d: ['only one'] }, z: 'new' }), 2); assert.deepEqual([t.a, t.b.c(4), t.b.d.join()], ['y', '4', 'p,q']);
if (bad) { console.log(`${bad} failed`); process.exit(1); } console.log('all passed');
