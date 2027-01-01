// skills-view.js: the Skills view, the editor, the import and the picker that "/" opens.
import { listSkills, saveSkill, setEnabled, removeSkill, parseSkillMd, toSkillMd, fetchSkill, fetchSeal, SkillError } from './skills.js';
import { look } from './skill-check.js';
import { getSettings } from './store.js';
import { W } from './words.js';
import { $, app, button, confirmIt, download, el, field, isAbort, openSheet, toast, toggle } from './ui.js';

const S = W.skills;
const MAX_FILE = 64 * 1024;
const problem = (e) => {
  if (!(e instanceof SkillError)) { console.error(e); return S.errors.unknown; }
  return S.errors[e.kind] || e.message || S.errors.unknown;
};
const statusLine = () => { const p = el('p', { className: 'get-status' }); p.setAttribute('role', 'status'); return p; };
const line = (className, textContent) => el('p', { className, textContent });
/** Runs once at a time: a second click while it works does nothing. */
const once = (run) => async (e) => { const b = e?.currentTarget; if (b?.disabled) return; if (b) b.disabled = true; try { await run(); } finally { if (b) b.disabled = false; } };

/* ---------- find ---------- */

const plain = (t) => t.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase();
/** Every word must be there. Names and descriptions first; the instructions are searched only when nothing else fits. */
function search(list, text) {
  const words = plain(text).replace(/^\//, '').split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  const having = (of) => list.filter((s) => { const t = plain(of(s)); return words.every((w) => t.includes(w)); });
  const about = having((s) => `${s.name} ${s.id} ${s.description} ${S.groups[s.group] ?? ''}`);
  return about.length ? about : having((s) => `${s.name} ${s.description} ${s.body}`);
}

/* ---------- the view ---------- */

const wanted = { text: '', group: '' }; // stays while the app is open

export async function drawSkills() {
  const page = $('view-skills');
  const list = await listSkills();
  const opened = new Set([...page.querySelectorAll('details[open]')].map((d) => d.dataset.id));
  const mine = list.filter((s) => s.source !== 'built-in'), ours = list.filter((s) => s.source === 'built-in');
  const box = el('input', { type: 'search', id: 'skill-search', autocomplete: 'off', spellcheck: false, value: wanted.text });
  const group = el('select', { id: 'skill-group' }, el('option', { value: '', textContent: S.all }), el('option', { value: 'yours', textContent: S.yours }),
    ...Object.entries(S.groups).map(([value, textContent]) => el('option', { value, textContent })));
  group.value = wanted.group;
  const count = statusLine(), rows = el('div', { id: 'skill-rows' });
  const part = (title, items) => items.length > 0 && el('section', { className: 'part' }, el('h2', {}, title, el('span', { className: 'count', textContent: items.length })), ...items.map((s) => skillRow(s, opened.has(s.id), list)));
  const draw = () => {
    for (const d of rows.querySelectorAll('details')) if (d.open) opened.add(d.dataset.id); else opened.delete(d.dataset.id);
    const hits = new Set(search(list, wanted.text)), any = wanted.text.trim() || wanted.group;
    const own = wanted.group && wanted.group !== 'yours' ? [] : mine.filter((s) => hits.has(s));
    const parts = Object.entries(S.groups).filter(([id]) => !wanted.group || wanted.group === id).map(([id, title]) => [title, ours.filter((s) => s.group === id && hits.has(s))]);
    const n = own.length + parts.reduce((sum, [, items]) => sum + items.length, 0);
    count.textContent = any && n ? S.found(n) : '';
    rows.replaceChildren(...[
      part(S.yours, own), !own.length && !mine.length && (!any || wanted.group === 'yours') && el('section', { className: 'part' }, el('h2', { textContent: S.yours }), line('part-line', S.noneYours)),
      ...parts.map(([title, items]) => part(title, items)),
      !n && any && !(wanted.group === 'yours' && !mine.length) && el('section', { className: 'part' }, el('h2', { textContent: S.empty }), line('part-line', S.emptyHint)),
    ].filter(Boolean));
  };
  box.oninput = () => { wanted.text = box.value.slice(0, 200); draw(); };
  group.onchange = () => { wanted.group = group.value; draw(); };
  draw();
  page.replaceChildren(el('div', { className: 'page' },
    el('h1', { tabIndex: -1, textContent: S.title }), line('page-line', `${S.line} ${W.composer.skillHint}`),
    el('div', { className: 'get-row' }, button(S.create, () => edit(), 'btn btn-main'), button(S.import.title, importSkill, 'btn')),
    el('p', { className: 'help' }, `${S.marketAsk} `, el('a', { href: 'market.html', textContent: S.market })),
    el('div', { className: 'teach-choices skill-find' }, field(S.search, box), field(S.group, group)), count, rows,
    line('help', `${S.auto} ${S.goes}`)));
}

/** What a skill that someone else wrote asks for, and what in it looks like a trick. */
function lookBox(found) {
  const L = S.look;
  return el('div', { className: 'skill-look' },
    el('h4', { textContent: found.warns.length ? L.warnsTitle : L.asksTitle }),
    found.warns.length ? el('div', { className: 'report' }, el('div', {}, ...found.warns.map((w) => {
      const row = el('div', { className: 'check' }, el('p', { className: 'check-title', textContent: L.warns[w.kind] }), w.quote && el('p', { className: 'check-text', textContent: w.quote }));
      row.dataset.state = 'flag';
      return row;
    }))) : null,
    found.warns.length ? line('help', L.warnsSome) : null,
    found.warns.length ? el('h4', { textContent: L.asksTitle }) : null,
    el('ul', { className: 'says' }, ...(found.asks.length ? found.asks.map((a) => L.asks[a.kind](a.more)) : [L.asksNothing]).map((t) => el('li', { textContent: t }))),
    found.warns.length ? null : line('help', L.warnsNone));
}

/** An imported skill with a warning is only switched on after one more question. True when it is on. */
async function turnOn(s) {
  const { warns } = s.source === 'imported' ? look(s) : { warns: [] };
  if (warns.length && !await confirmIt({ title: S.look.turnOn.title, text: warns.slice(0, 3).map((w) => S.look.warns[w.kind]).join(' '), yes: S.look.turnOn.yes })) return false;
  setEnabled(s.id, true);
  s.enabled = true;
  return true;
}

function skillRow(s, open, list) {
  const mine = s.source !== 'built-in', imported = s.source === 'imported', found = imported ? look(s) : null;
  // What the seal says, next to the skill: for an imported one what it said when it came, for a built-in one the seal of the project.
  const R = S.seal.row, flags = [imported && S.imported, found?.warns.length && S.look.flag, imported && R.flags[s.seal]].filter(Boolean);
  const state = el('span', { className: 'row-state', textContent: flags.join(', '), hidden: !flags.length });
  if (imported && (s.seal === 'changed' || s.seal === 'false')) state.dataset.state = 'bad';
  const sealed = imported ? line('help', s.seal === 'good' ? S.seal.by(s.maker) : R[s.seal] ?? R.none) : mine ? null : line('help', '');
  if (!mine) {
    const put = (r) => { const said = ourLine(r, s.id); sealed.textContent = said.text; if (said.flag) { state.textContent = said.flag; state.hidden = false; state.dataset.state = 'bad'; } };
    if (ourSealDone) put(ourSealDone); else projectSeal(list.filter((x) => x.source === 'built-in')).then(put);
  }
  const node = el('details', { className: 'row', open });
  node.dataset.id = s.id;
  const name = `${s.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'skill'}.SKILL.md`;
  const by = S.by(s.author, s.license);
  const written = s.source === 'yours' ? [s.author && `${s.author}.`, S.by('', s.license)].filter(Boolean).join(' ') : imported && by ? S.import.unchecked(by) : by;
  // The switch sits beside the summary, not inside it: not every screen reader reaches a control inside a summary.
  const power = toggle(S.toggle(s.name), s.enabled, async (on, box) => {
    if (on) { if (!await turnOn(s)) { box.checked = false; return; } } else { setEnabled(s.id, false); s.enabled = false; }
    tryIt.textContent = s.enabled ? S.tryIt : S.tryOff;
    app.skillsChanged();
  });
  const tryIt = button(s.enabled ? S.tryIt : S.tryOff, async () => { if (s.enabled || await turnOn(s)) app.useSkill(s.id, s.example); }, 'btn btn-main');
  node.append(
    el('summary', {}, el('span', { className: 'row-name', textContent: s.name }), state,
      el('span', { className: 'row-line', textContent: s.description })),
    el('div', { className: 'row-body' },
      imported && s.from ? line('help', `${S.from(s.from)}.`) : null, sealed,
      imported ? lookBox(found) : null,
      line('label', S.told), el('pre', { className: 'text', tabIndex: 0, textContent: s.body }),
      written ? line('help', written) : null,
      el('div', { className: 'get-row' }, tryIt, button(mine ? S.edit : S.copyToEdit, () => edit(s, !mine, list), 'btn'),
        button(S.export, () => download(name, toSkillMd(s), 'text/markdown'), 'btn'),
        mine ? button(W.seal.fromApp, () => app.seal(new File([toSkillMd(s)], name, { type: 'text/markdown' }), 'skill'), 'btn') : null,
        mine ? button(S.remove, () => drop(s), 'btn btn-danger') : null)));
  return el('div', { className: 'row-pair' }, node, power);
}

async function drop(s) {
  if (!await confirmIt(W.confirm.removeSkill)) return;
  try { await removeSkill(s.id); toast(S.removed); } catch (e) { toast(problem(e), true); }
  app.skillsChanged();
  await drawSkills();
  $('view-skills').querySelector('h1').focus();
}

/** After saving: the skill is on the screen, open, whatever was searched for before. */
async function show(id) {
  Object.assign(wanted, { text: '', group: '' });
  app.skillsChanged();
  await drawSkills();
  const row = [...$('view-skills').querySelectorAll('details')].find((d) => d.dataset.id === id);
  if (row) { row.open = true; row.querySelector('summary').focus({ preventScroll: true }); row.scrollIntoView({ block: 'nearest' }); }
}

/* ---------- write and edit ---------- */

const slug = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-');
function copyName(name, list) {
  const base = name.slice(0, 58).trim();
  for (let n = 2; ; n++) if (!list.some((s) => slug(s.name) === slug(`${base} ${n}`))) return `${base} ${n}`;
}

function edit(skill = null, copy = false, list = []) {
  const name = el('input', { type: 'text', value: copy ? copyName(skill.name, list) : skill?.name || '', maxLength: 80, autocomplete: 'off' });
  const description = el('textarea', { value: skill?.description || '', rows: 2 });
  const body = el('textarea', { value: skill?.body || '', rows: 12, className: 'tall' });
  const status = statusLine();
  const same = skill && !copy;
  return openSheet({
    title: same ? S.edit : S.create,
    focus: () => name,
    body: (box) => {
      const save = button(S.save, once(async () => {
        try {
          if (!name.value.trim()) throw new SkillError('name', S.errors.name);
          if (!body.value.trim()) throw new SkillError('body', S.errors.body);
          const saved = await saveSkill({ ...(same ? { id: skill.id, from: skill.from } : {}), ...(copy ? { author: S.basedOn(skill.author), license: skill.license } : {}),
            source: same ? skill.source : 'yours', name: name.value.trim(), description: description.value.trim(), body: body.value.trim() });
          box.close();
          toast(saved.persisted === false ? S.errors.storage : S.saved, saved.persisted === false);
          await show(saved.id);
        } catch (e) { status.dataset.state = 'error'; status.textContent = problem(e); if (e.kind === 'taken' || e.kind === 'name') name.focus(); else if (e.kind === 'body') body.focus(); }
      }), 'btn btn-main');
      return el('div', {}, field(S.fields.name, name, S.fields.nameHint), field(S.fields.description, description, S.fields.descriptionHint),
        field(S.fields.body, body, `${S.fields.bodyHint} ${W.composer.never}`), el('div', { className: 'get-row' }, save, button(W.confirm.cancel, () => box.close(), 'btn'), status));
    },
  });
}

/* ---------- a seal beside a skill: what js/seal.js and js/maker.js say about it ---------- */

const verifier = async () => { const { work } = await import('./maker.js'); return async (key, message, signature) => (await work('verify', { key, message, signature })).ok; };

/** {state: 'none' | 'good' | 'changed' | 'false' | 'unread', code, you, says, seal}: skillSeal() in skill-seal.js. Nothing leaves the device. */
async function checkSeal(raw, text) {
  try {
    if (!text) return { state: 'none' };
    const [{ skillSeal }, { me }] = await Promise.all([import('./skill-seal.js'), import('./maker.js')]);
    const [r, my] = await Promise.all([skillSeal(raw, text, await verifier()), me()]);
    const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
    return { ...r, you: !!my && !!r.seal && same(my.id, r.seal.maker), says: r.seal?.says.by ?? '' };
  } catch (e) { console.error(e); return { state: 'unread' }; }
}

/** The seal of the project over the built-in skills, read once while the app is open: builtInSeal() in skill-seal.js. */
let ourSeal = null, ourSealDone = null;
const projectSeal = (ours) => (ourSeal ??= (async () => {
  const [{ builtInSeal }, res] = await Promise.all([import('./skill-seal.js'), fetch(new URL('../skills.seal.json', import.meta.url))]);
  if (!res.ok) return { state: 'unread', each: new Map() };
  return (ourSealDone = await builtInSeal(ours, await res.text(), await verifier()));
})().catch((e) => { console.error(e); ourSeal = null; return { state: 'unread', each: new Map() }; }));
/** One line about the seal of a built-in skill, and a word beside its name when it does not fit. */
function ourLine(r, id) {
  const T = S.seal.ours, one = r.each.get(id);
  if (r.state === 'good') return one === 'same' ? { text: T.good(r.code) } : one === 'changed' ? { text: T.changed(r.code), flag: T.flagChanged } : { text: T.notIn };
  if (r.state === 'other') return { text: T.other(r.code), flag: T.flagOther };
  if (r.state === 'false') return { text: T.false, flag: T.flagFalse };
  return { text: r.state === 'none' ? T.none : T.unread };
}

/** X Layer says if it agrees, and if the maker ended this key. {text, bad}. */
async function askChain(seal) {
  const T = W.seal, [{ chainSays, contractIsThere, look: onRecord }, { CHAIN }] = await Promise.all([import('./seal.js'), import('./chain.js')]);
  const own = getSettings().rpcUrl, urls = own && !CHAIN.rpcUrls.includes(own) ? [own] : CHAIN.rpcUrls;
  try {
    if (!await chainSays(seal, urls)) return { text: T.chainBad, bad: true };
    if (!await contractIsThere(urls)) return { text: `${T.chainGood} ${T.timeNone}`, bad: false };
    const r = await onRecord(seal.maker, seal.file, seal.noteHash, urls), late = !!r.since && r.time >= r.since, day = new Date(r.ended * 1000).toLocaleDateString('en-GB', { dateStyle: 'long' });
    return r.ended ? { text: `${T.makerEnded(day)}${late ? ` ${T.stolen}.` : ''}`, bad: !r.time || late } : { text: T.chainGood, bad: false };
  } catch (e) { return { text: e?.kind === 'missing' ? T.chainMissing : T.chainOffline, bad: false }; }
}

/** Fills `dd`. Resolves with the code of the maker, or '' when the seal says nothing good. */
async function sealFact(dd, given, raw, text) {
  const T = S.seal;
  if (!text) { dd.textContent = T.none; given.seal = 'none'; return; }
  dd.textContent = T.checking;
  const r = await checkSeal(raw, text);
  given.seal = r.state;
  if (r.state !== 'good') { dd.textContent = { changed: T.changed, false: T.forged }[r.state] ?? T.unreadable; dd.parentElement.dataset.ok = 'no'; return; }
  given.maker = r.code;
  const chain = el('p', { className: 'help' });
  chain.setAttribute('role', 'status');
  const ask = button(T.ask, once(async () => {
    chain.textContent = W.seal.chainAsking;
    const said = await askChain(r.seal);
    chain.textContent = said.text;
    if (said.bad) { given.maker = ''; given.seal = 'false'; dd.parentElement.dataset.ok = 'no'; }
  }), 'btn');
  dd.replaceChildren(el('p', { textContent: r.you ? T.byYou(r.code) : T.good(r.code) }), r.says && !r.you ? line('help', T.saysName(r.says)) : '', r.you ? '' : line('help', T.compare),
    ask, line('help', T.askLine), chain);
}

/* ---------- import: read it first, then save ---------- */

function importSkill() {
  const I = S.import;
  const ctl = new AbortController();
  return openSheet({
    title: I.title, line: I.line,
    body: (box) => {
      box.addEventListener('close', () => ctl.abort());
      const page = el('div', {});
      const status = statusLine();
      const fail = (e) => { if (isAbort(e)) return; status.dataset.state = 'error'; status.textContent = problem(e); };
      const file = el('input', { type: 'file', multiple: true, accept: '.md,.markdown,.txt,.json,text/markdown,text/plain,application/json' });
      file.onchange = async () => {
        const all = [...file.files], sealed = all.find((f) => /\.json$/i.test(f.name)), f = all.find((x) => x !== sealed);
        if (!all.length) return;
        try {
          if (!f) { status.dataset.state = 'error'; status.textContent = I.noSkill; return; }
          if (f.size > MAX_FILE || sealed?.size > MAX_FILE) throw new SkillError('tooLong', S.errors.tooLong);
          const raw = new Uint8Array(await f.arrayBuffer());
          preview(parseSkillMd(new TextDecoder().decode(raw)), f.name, raw, sealed ? await sealed.text() : '');
        } catch (e) { fail(e); } finally { file.value = ''; }
      };
      const url = el('input', { type: 'url', spellcheck: false, autocomplete: 'off', placeholder: 'https://github.com/' });
      const get = button(I.fetch, once(async () => {
        const from = url.value.trim();
        if (!from) { url.focus(); return; }
        status.dataset.state = '';
        status.textContent = I.fetching;
        try {
          const s = await fetchSkill(from, { signal: ctl.signal }), seal = await fetchSeal(s.from, { signal: ctl.signal });
          preview(s, s.from, s.raw, seal);
        } catch (e) { fail(e); }
      }), 'btn btn-main');
      url.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); get.click(); } };
      page.append(field(I.file, file, I.fileHint), field(I.url, url, I.urlHint), el('div', { className: 'get-row' }, get, status));

      function preview(s, from, raw, sealText) {
        const said = statusLine(), given = { maker: '', seal: 'none' };
        const name = el('input', { type: 'text', value: s.name, maxLength: 64, autocomplete: 'off' });
        const h = el('h3', { tabIndex: -1, textContent: I.review });
        const save = button(I.save, once(async () => {
          try {
            await checked; // the seal first, so that the maker is kept with the skill
            const saved = await saveSkill({ name: name.value.trim(), description: s.description, body: s.body, author: s.author, license: s.license, maker: given.maker, seal: given.seal, source: 'imported', from });
            setEnabled(saved.id, false);
            box.close();
            toast(saved.persisted === false ? S.errors.storage : S.saved, saved.persisted === false);
            await show(saved.id);
          } catch (e) { said.dataset.state = 'error'; said.textContent = problem(e); if (e.kind === 'taken' || e.kind === 'name') name.focus(); }
        }), 'btn btn-main');
        const fact = (k, ...v) => el('div', {}, el('dt', { textContent: k }), el('dd', {}, ...v));
        const sealRow = fact(S.seal.title);
        page.replaceChildren(h, line('where', I.warning), el('div', {}, field(S.fields.name, name)), lookBox(look(s)),
          el('dl', { className: 'facts' }, fact(S.fields.description, s.description), fact(S.imported, S.from(from)), s.author && fact(I.author, I.unchecked(s.author)), s.license && fact(I.license, I.unchecked(s.license)), sealRow),
          line('label', S.told), el('pre', { className: 'text', tabIndex: 0, textContent: s.body }),
          line('help', `${s.note || I.onlyText} ${I.startsOff}`),
          el('div', { className: 'get-row' }, save, button(I.cancel, () => box.close(), 'btn'), said));
        const checked = sealFact(sealRow.querySelector('dd'), given, raw, sealText);
        h.focus();
      }
      return page;
    },
  });
}

/* ---------- the picker ---------- */

// Resolves with a skill id, '' for "no skill", or undefined when it was closed.
export async function pickSkill({ current = '', search: first = '' } = {}) {
  const on = (await listSkills()).filter((s) => s.enabled), all = [...on.filter((s) => s.source !== 'built-in'), ...on.filter((s) => s.source === 'built-in')];
  let answer;
  const box = el('input', { type: 'text', value: first, placeholder: S.search, autocomplete: 'off', spellcheck: false });
  box.setAttribute('aria-label', S.search);
  await openSheet({
    title: S.choose, line: S.goes, focus: () => box,
    body: (sheet) => {
      const list = el('div', { className: 'pick-list' });
      const row = (id, name, about) => {
        const b = el('button', { type: 'button', className: 'pick' }, el('span', { className: 'row-name', textContent: name }), el('span', { className: 'row-line', textContent: about }));
        if (id === current) b.setAttribute('aria-current', 'true');
        b.onclick = () => { answer = id; sheet.close(); };
        return b;
      };
      const titled = (title, items) => (items.length ? [el('p', { className: 'label pick-group', textContent: title }), ...items.map((s) => row(s.id, s.name, s.description))] : []);
      const draw = () => {
        const text = box.value.slice(0, 200), hits = search(all, text);
        list.replaceChildren(...(current && !text.trim() ? [row('', S.without, S.auto)] : []),
          ...titled(S.yours, hits.filter((s) => s.source !== 'built-in')), ...Object.entries(S.groups).flatMap(([id, title]) => titled(title, hits.filter((s) => s.group === id))),
          ...(hits.length ? [] : [line('part-line', S.empty)]));
      };
      box.oninput = draw;
      sheet.addEventListener('keydown', (e) => {
        const rows = [...list.querySelectorAll('button')];
        const at = rows.indexOf(document.activeElement);
        if (e.key === 'ArrowDown') { e.preventDefault(); rows[Math.min(at + 1, rows.length - 1)]?.focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); (at > 0 ? rows[at - 1] : box).focus(); }
        else if (e.key === 'Enter' && document.activeElement === box) { e.preventDefault(); rows[0]?.click(); }
      });
      draw();
      return el('div', { className: 'picker' }, el('div', { className: 'field' }, box), list, el('div', { className: 'get-row' }, button(S.title, () => { sheet.close(); app.go('skills'); }, 'btn-text')));
    },
  });
  return answer;
}
