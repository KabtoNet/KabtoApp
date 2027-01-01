// seal-check.js: a file, or a folder, and a seal go in, an answer comes out. Used by Seal in the app and by check.html.
import { CHAIN } from './chain.js';
import { NAME_BURN_WORDS, burned, nameOf, senderOf } from './seal-name.js';
import * as S from './seal.js';
import { compare, leftOut, showName, showText, FILES_MOST, SEAL_NAME } from './seal-list.js';
import { fromParts } from './seal-link.js';
import { unseen } from './repeat.js';
import { crew } from './seal-work.js';
import { W } from './words.js';
import { button, el, field, local, say as aloud } from './ui.js';

const T = W.seal, KNOWN = 'kabto.makers', NAMES = 100;
/** With the time zone: a maker and the person who checks can be in different ones, and the time is what a record is for. */
export const when = (s) => new Date(s * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });
export const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
export const kindOf = (k) => (Object.hasOwn(T.kinds, k ?? '') ? T.kinds[k] : '');
export const problem = (e) => {
  const known = { backup: T.badBackup, password: T.badPass, storage: T.noStorage, seal: T.badSeal, read: T.notRead, 'list-empty': T.listEmpty, 'list-many': T.listMany(FILES_MOST), 'list-name': T.listName(showName(e?.file ?? '')), 'list-twice': T.listTwice(showName(e?.file ?? '')) };
  if (Object.hasOwn(known, e?.message ?? '')) return known[e.message];
  console.error(e); return T.problem;
};

/* ---------- the answer of a model that others can check: see repeat.js ---------- */
/** The question and the answer of a record, as anybody can read them. Letters that hide are written out. The whole name of the model: anybody can call theirs "SmolLM2". */
export const answerText = (r) => el('div', { className: 'repeat-text' },
  el('div', { className: 'repeat-ask' }, el('p', { className: 'label', textContent: W.repeat.asked }), el('p', { dir: 'auto', textContent: showText(r.ask) }), unseen(r.ask) ? el('p', { className: 'where', textContent: W.repeat.hidden(unseen(r.ask)) }) : null),
  el('div', {}, el('p', { className: 'label', textContent: W.repeat.said(r.model) }), el('p', { className: 'repeat-said', dir: 'auto', textContent: showText(r.answer) }), r.end === 'length' ? el('p', { className: 'where', textContent: W.repeat.cut }) : null));
/** Ask, seal, send: now is the step that comes next, 1 to 3. */
export const answerSteps = (now) => el('ol', { className: 'repeat-steps' }, ...W.repeat.steps.map((text, i) => { const li = el('li', { textContent: text }); if (i + 1 === now) li.setAttribute('aria-current', 'step'); if (i + 1 < now) li.className = 'is-done'; return li; }));

/* ---------- makers this person has named ---------- */
export const known = () => { try { const o = JSON.parse(local.get(KNOWN) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).filter(([k, v]) => /^[0-9a-f]{64}$/.test(k) && typeof v === 'string').slice(0, 500)) : {}; } catch { return {}; } };
export const nameMaker = (id, as) => { const o = known(); if (as) o[id] = as.slice(0, 80); else delete o[id]; local.set(KNOWN, JSON.stringify(o)); };

/* ---------- choosing files ---------- */
// Everywhere below: items = [{file, path}], folder = the name of the folder they came from, or ''.
const fromInput = (files) => {
  const all = [...files], folder = all[0]?.webkitRelativePath?.split('/')[0] ?? '';
  return [all.map((file) => ({ file, path: folder ? file.webkitRelativePath.slice(folder.length + 1) : file.name })), folder];
};
async function fromDrop(data) {
  const entries = [...data.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean), files = [...data.files];
  if (!entries.some((e) => e.isDirectory)) return [files.map((file) => ({ file, path: file.name })), ''];
  const items = [], dirs = entries.filter((e) => e.isDirectory), one = dirs.length === 1;
  const walk = async (e, path) => {
    if (items.length > FILES_MOST * 2) return;
    if (e.isFile) { items.push({ file: await new Promise((y, n) => { e.file(y, () => n(new Error('read'))); }), path }); return; }
    const r = e.createReader();
    for (;;) { const part = await new Promise((y, n) => { r.readEntries(y, () => n(new Error('read'))); }); if (!part.length) break; for (const k of part) await walk(k, path ? `${path}/${k.name}` : k.name); }
  };
  for (const d of dirs) await walk(d, one ? '' : d.name);
  for (const e of entries) if (e.isFile) await walk(e, e.name);
  return [items, one ? dirs[0].name : T.folderName];
}
/** A field for files and a button for a folder. take(items, folder) */
export function picker(label, id, take, hint = '') {
  const pick = el('input', { type: 'file', id, multiple: true }), dir = el('input', { type: 'file', id: `${id}-folder`, hidden: true });
  const f = field(label, pick, hint);
  pick.onchange = () => { const now = fromInput(pick.files); pick.value = ''; if (now[0].length) take(...now); }; // empty again: the same file is then a new question
  if (!('webkitdirectory' in dir)) return el('div', { className: 'seal-pick' }, f);
  dir.webkitdirectory = true;
  dir.onchange = () => { const now = fromInput(dir.files); dir.value = ''; if (now[0].length) take(...now); };
  return el('div', { className: 'seal-pick' }, f, el('div', { className: 'get-row' }, button(T.folder, () => dir.click(), 'btn')), dir);
}
export function dropZone(node, take, failed) {
  node.ondragover = (e) => { e.preventDefault(); node.classList.add('is-over'); };
  node.ondragleave = (e) => { if (!node.contains(e.relatedTarget)) node.classList.remove('is-over'); };
  node.ondrop = (e) => { e.preventDefault(); e.stopPropagation(); node.classList.remove('is-over'); if (e.dataTransfer.items.length) fromDrop(e.dataTransfer).then(([items, folder]) => take(items, folder)).catch(failed); };
}

/** Files and seals of ours, for somebody who wants to see a check and has nothing to check: as they were sealed, or tampered with.
 *  What differs is said, and the buttons stay in sight above the answer: the next one is pressed next. */
export function example(take, fail) {
  const said = el('p', { className: 'where' }), row = el('div', { className: 'get-row' }), own = el('div', { className: 'seal-own', hidden: true });
  const node = el('div', { className: 'seal-example' }, el('p', { className: 'where', textContent: T.exampleLine }), row, own, said);
  const text = el('textarea', { rows: 3, maxLength: 1000, id: 'seal-own' });
  const one = (X, body, seal = X.SEAL) => { const name = `${X.NAME}.seal.json`; take([{ file: new File([body], X.NAME), path: X.NAME }, { file: new File([seal], name), path: name }], '', node); };
  const load = (act) => () => import('./seal-example.js').then(act).catch(fail);
  const show = (changed) => load((X) => {
    const body = changed ? X.CHANGED : X.TEXT, line = T.exampleSays(body.trim().replace(/\s+/g, ' ')), word = changed ? 'now' : 'not', at = line.indexOf(`${word} send`);
    said.replaceChildren(line.slice(0, at), el('strong', { textContent: word }), line.slice(at + word.length));
    text.value = body; own.hidden = false; one(X, body);
  })();
  const lied = load((X) => { said.textContent = T.exampleLied; own.hidden = true; one(X, X.TEXT, X.FALSE_SEAL); });
  const folder = (bad) => load((X) => { const name = `${X.FOLDER}.seal.json`; own.hidden = true; said.textContent = bad ? T.exampleFolderBad : T.exampleFolder; take([...Object.entries(bad ? X.TAMPERED : X.FILES).map(([path, t]) => ({ file: new File([t], path), path })), { file: new File([X.FOLDER_SEAL], name), path: name }], X.FOLDER, node); });
  own.append(field(T.exampleOwn, text), el('div', { className: 'get-row' }, button(T.exampleOwnCheck, load((X) => { said.textContent = text.value === X.TEXT ? T.exampleOwnSame : T.exampleOwnOther; one(X, text.value); }), 'btn')));
  row.append(button(T.exampleGood, () => show(false), 'btn'), button(T.exampleBad, () => show(true), 'btn'), button(T.exampleLie, lied, 'btn'), button(T.exampleMany, folder(false), 'btn'), button(T.exampleManyBad, folder(true), 'btn'));
  return { node, run: () => show(false), clear: () => { said.textContent = ''; own.hidden = true; } };
}

/** The fingerprints of many files, one after the other. onPart(0…1) */
export async function hashAll(work, items, onPart) {
  const total = items.reduce((n, i) => n + i.file.size, 0) || 1, out = [];
  let done = 0;
  for (const [n, { file, path }] of items.entries()) {
    const { hash } = await work('hash', { file }, (part) => onPart((done + part * file.size) / total));
    done += file.size; out.push({ path, hash: S.hex(hash) });
    if (n % 50 === 49) onPart(done / total);
  }
  return out;
}

/* ---------- the check ---------- */
/** The answer in a frame that gets the focus: its title is read first. */
export const cardOf = (head, ...kids) => { head.id = `card-${++cards}`; const card = el('div', { className: 'seal-card', tabIndex: -1 }, head, ...kids); card.setAttribute('role', 'group'); card.setAttribute('aria-labelledby', head.id); return card; };
let cards = 0;
const fact = (label, text, state = '') => el('div', { className: 'fact' }, el('dt', { textContent: label }), el('dd', { textContent: text }), state && el('i', { className: `state ${state}`, ariaHidden: 'true' }));
/** What the maker says, always with a label in front and in quotation marks: a note that says "verified" is only a note. */
export const saying = (says) => [[T.noteName, says.name], [T.noteKind, kindOf(says.kind)], [T.noteBy, says.by], [T.made, says.made], [T.noteSays, says.says], [T.noteDate, says.date]].filter(([, v]) => v).map(([label, v]) => el('li', {}, el('span', { textContent: `${label}: ` }), `“${v}”`));
const names = (title, list) => (list.length ? el('details', { className: 'seal-names', open: list.length <= 20 }, el('summary', { textContent: `${title}: ${list.length}` }), el('ul', { className: 'says' }, ...list.slice(0, NAMES).map((n) => el('li', { textContent: showName(n) })), list.length > NAMES && el('li', { textContent: T.andMore(list.length - NAMES) }))) : null);

/** What was done to come to the answer, one step after the other, with the numbers, so that somebody can do it again without us. */
function stepsOf(s, hashes, ok, fits, open) {
  const result = (text) => el('strong', { textContent: text }), hash = (label, h) => el('span', { className: 'step-hash' }, `${label} `, el('code', { textContent: h })), li = (text, ...more) => el('li', {}, el('p', { textContent: text }), ...more);
  const chain = result(T.chainAsking), time = result(T.chainAsking), sealed = S.hex(s.file), hit = hashes.find((h) => h.hash === sealed) ?? hashes[0], N = T.steps;
  const first = s.files ? li(N.list(hashes.length), result(fits ? N.listSame : N.listOther), hash(N.ofList, sealed)) : li(N.print, hash(N.here, hit?.hash ?? ''), hash(N.sealed, sealed), result(fits ? N.printSame : N.printOther));
  return { chain, time, node: el('details', { className: 'seal-names seal-steps', open }, el('summary', { textContent: N.title }), el('ol', {}, first, li(N.maker, hash(N.key, S.hex(s.maker))), li(N.sign, result(s.badList ? T.badList : ok ? N.signGood : N.signBad)), li(N.chain(S.ML_DSA), chain), li(N.time(S.CONTRACT), time)), el('p', { className: 'help', textContent: N.quantum })) };
}

/** out: where the answer goes. urls(): the addresses of X Layer. me(): the maker of this browser. named(): called when a maker got a name. */
export function checker({ out, urls = () => CHAIN.rpcUrls, me = async () => null, named = () => {} }) {
  const { work, stop } = crew();
  let turn = 0, seal = null, held = null, link = null, expected = null;
  const say = (...kids) => { out.replaceChildren(...kids.map((k) => (typeof k === 'string' ? el('p', { className: 'part-line', textContent: k }) : k))); aloud(out.textContent); };
  const fail = (e) => { if (e?.message !== 'stopped') say(el('p', { className: 'part-line is-error', textContent: problem(e) })); };

  /** Which of the chosen files is the seal? In a folder only one at the top can be it, and with several the one that has a list. */
  async function split(items, folder) {
    let maybe = items.filter((i) => SEAL_NAME.test(i.path) && !(folder && i.path.includes('/')));
    if (!maybe.length && !folder) maybe = items.filter((i) => /\.json$/i.test(i.path));
    else if (maybe.length === 1) return [maybe[0], items.filter((i) => i !== maybe[0])];
    const found = [];
    for (const i of maybe.slice(0, 50)) {
      const t = i.file.size < S.MOST_LIST ? await i.file.text().catch(() => '') : '';
      if (/"kabto_seal"/.test(t) && (!folder || /"list"/.test(t))) found.push(i);
    }
    if (found.length > 1 || (folder && maybe.length && !found.length)) throw new Error('many-seals');
    return [found[0] ?? null, items.filter((i) => i !== found[0])];
  }
  /** The file of this very seal, lying in the folder that is checked: it is not something extra. */
  async function without(items, s) {
    for (const i of items) if (!i.path.includes('/') && SEAL_NAME.test(i.path) && i.file.size < S.MOST_LIST) { const x = await i.file.text().then(S.readSeal).catch(() => null); if (x && same(x.message, s.message)) return items.filter((y) => y !== i); }
    return items;
  }

  /** sample: the part of the page with our example, when the file is ours. words: true for words of a person, 'answer' for the answer of a model. */
  async function take(items, folder = '', sample = null, words = false) {
    const now = ++turn; stop();
    try {
      if (!items.length) return;
      if (items.length > FILES_MOST * 2) throw new Error('list-many');
      let s = null, rest = items;
      // With a seal already here, a folder is only a folder: a seal inside it changes nothing.
      if (!(folder && (seal || link))) [s, rest] = await split(items, folder);
      if (now !== turn) return;
      if (s) { if (s.file.size > S.MOST_LIST) throw new Error('seal'); const read = await S.readSeal(await s.file.text()); if (now !== turn) return; seal = read; seal.from = s.path; }
      if (rest.length) held = { items: rest, folder };
      if (!seal && !link) { say(folder ? T.noSealFolder : T.noSeal); return; }
      if (!held) { say(seal?.count ? T.noFiles(seal.count) : T.noFile); return; }
      const mine = seal ?? link, files = held; held = seal = null;
      await check(mine, files, now, sample, words);
    } catch (e) { if (now === turn) { if (e?.message === 'many-seals') say(T.manySeals); else fail(e); } }
  }

  async function check(given, { items, folder }, now, sample, words) {
    const said = el('p', { className: 'part-line', textContent: T.reading }), row = el('div', { className: 'get-row' }, button(T.stop, () => { turn++; stop(); say(T.stopped); }, 'btn'));
    say(said); if (items.reduce((n, i) => n + i.file.size, 0) > 64 << 20) out.append(row);
    let s = given;
    if (given.tx && !given.key) { // a short link: the keys and the signature are on X Layer
      said.textContent = T.fetching;
      const r = await S.recordedIn(given.tx, urls()).catch(() => undefined);
      if (now !== turn) return;
      if (!r) { say(el('p', { className: 'part-line is-error', textContent: r === null ? T.linkNothing : T.linkOffline })); return; }
      s = await fromParts({ ...r, note: given.note, list: given.list }); s.tx = given.tx; s.burn = given.burn ?? null;
      said.textContent = T.reading;
    }
    if (s.lost) { say(el('p', { className: 'part-line is-error', textContent: T.listLost(s.count) })); return; }
    if (s.files && folder) items = await without(items, s);
    const left = s.files && folder ? items.filter((i) => leftOut(i.path)) : [], look = left.length ? items.filter((i) => !leftOut(i.path)) : items;
    const [hashes, { ok }, my] = await Promise.all([hashAll(work, look, (n) => { said.textContent = T.readingPart(Math.min(100, Math.round(n * 100))); }), work('verify', { key: s.key, message: s.message, signature: s.signature }), me()]);
    if (now !== turn) return;
    draw(s, hashes, folder, ok && !s.badList, my, now, left.map((i) => i.path), sample, words);
  }

  function draw(s, hashes, folder, ok, my, now, left, sample, words) {
    const id = S.hex(s.maker), code = S.codeOf(s.maker), you = my && same(my.id, s.maker), called = known()[id];
    const head = el('h3'), card = cardOf(head), rows = el('dl', { className: 'seal-facts' }), after = [];
    const wrongMaker = expected && !same(expected, s.maker);
    let fits;
    if (s.files) {
      const c = compare(s.files, hashes, folder); fits = !c.changed.length && !c.missing.length && !c.extra.length && c.same.length > 0;
      const text = fits ? (folder ? T.allSame(s.files.length) : hashes.length === 1 ? (c.renamed.length ? T.oneRenamed(showName(c.same[0])) : T.oneSame(showName(c.same[0]), s.files.length)) : T.someSame(c.same.length, s.files.length))
        : hashes.length === 1 && !folder ? (c.changed.length ? T.oneChanged : T.oneExtra) : T.different(c.changed.length, c.missing.length, c.extra.length);
      rows.append(fact(T.files, text, fits ? 'ok' : 'bad'));
      after.push(names(T.namesChanged, c.changed), names(T.namesMissing, c.missing), names(T.namesExtra, c.extra), names(T.namesMoved, c.moved.map(([a, b]) => T.moved(showName(a), showName(b)))), hashes.length > 1 && names(T.namesRest, c.rest), fits && hashes.length > 1 && names(T.namesRenamed, c.renamed.map(([a, b]) => T.renamed(showName(a), showName(b)))), left.length && names(T.leftOut, left));
      head.textContent = !ok ? T.forged : !fits ? (folder ? T.changedFolder : T.changedList) : wrongMaker ? T.otherMaker : T.good;
    } else {
      const want = S.hex(s.file), hit = hashes.find((h) => h.hash === want); fits = !!hit;
      const other = hit && s.says.name && S.line(hit.path.split('/').pop(), 200).normalize('NFC') !== s.says.name.normalize('NFC'); // a Mac writes ü as two signs
      rows.append(words ? fact(T.words, fits ? T.wordsSame : T.wordsOther, fits ? 'ok' : 'bad') : fact(T.file, !fits ? (hashes.length > 1 ? T.noneFits : T.fileOther) : other ? T.fileRenamed(s.says.name) : T.fileSame, fits ? 'ok' : 'bad'));
      if (fits && hashes.length > 1) after.push(names(T.notCovered, hashes.filter((h) => h.hash !== want).map((h) => h.path)));
      head.textContent = !ok ? T.forged : !fits ? (words === 'answer' ? W.repeat.sealBad : words ? T.wordsChanged : T.changed) : wrongMaker ? T.otherMaker : words === 'answer' ? W.repeat.sealGood : T.good;
    }
    const good = ok && fits && !wrongMaker;
    card.dataset.state = good ? 'ok' : 'bad';
    const chain = fact(T.chain, T.chainAsking, 'wait'), time = fact(T.time, T.chainAsking, 'wait');
    const who = !ok ? '' : wrongMaker ? T.makerNotLinked(S.codeOf(expected)) : sample ? T.makerDemo : you ? T.makerYou : called ? T.makerKnown(called) : expected ? T.makerLinked : T.makerNew;
    const maker = el('div', { className: 'fact' }, el('dt', { textContent: T.maker }), el('dd', {}, el('code', { textContent: code }), el('span', { textContent: ` ${who}` })), wrongMaker && el('i', { className: 'state bad', ariaHidden: 'true' }));
    rows.append(fact(T.signature, s.badList ? T.badList : ok ? T.signatureGood : T.signatureBad, ok ? 'ok' : 'bad'), chain, time, maker);
    card.append(rows, ...after.filter(Boolean));
    const lines = saying(s.says);
    if (ok && lines.length) card.append(el('h4', { textContent: T.says }), el('ul', { className: 'says' }, ...lines));
    if (good && !you && !called && !sample) { // nobody meets the maker of our example again
      const input = el('input', { type: 'text', maxLength: 80, autocomplete: 'off' }), form = el('form', {}, field(T.call, input, T.callHint), el('div', { className: 'get-row' }, el('button', { type: 'submit', className: 'btn', textContent: T.keep })));
      form.onsubmit = (e) => { e.preventDefault(); const as = input.value.trim(); if (!as) return; nameMaker(id, as); named(); maker.querySelector('span').textContent = ` ${T.makerKnown(as)}`; form.remove(); };
      card.append(form);
    }
    const steps = stepsOf(s, hashes, ok, fits, !!sample); card.append(steps.node, el('p', { className: 'help', textContent: T.limit }));
    // Somebody who came for an answer reads one sentence. The rest is behind it, and open when something is wrong.
    if (words === 'answer') { const rest = [...card.children].slice(1), more = el('details', { className: 'seal-names seal-more', open: !good }, el('summary', { textContent: W.repeat.sealMore }), ...rest); card.append(...(good || !fits ? [el('p', { className: 'part-line', textContent: good ? W.repeat.sealLine(code) : W.repeat.sealBadLine })] : []), more); }
    out.replaceChildren(card); card.focus({ preventScroll: true }); if (sample) sample.scrollIntoView({ block: 'start' }); else card.scrollIntoView({ block: 'nearest' });
    askChain(s, { card, head, chain, time, maker, good, fits, steps }, () => now === turn);
    if (good) askName(s, maker, () => now === turn);
  }

  /** "Sealed by": the name in the signed note, shown only when the wallet that recorded the seal burned $KABTO, and never as checked. */
  async function askName(s, maker, still) {
    const name = s.tx && s.burn ? nameOf(s.says.by) : '';
    if (!name) return;
    try {
      const from = await senderOf(s.tx, urls());
      if (!from || !await burned(s.burn, from, urls()) || !still()) return;
      const see = el('a', { href: `${CHAIN.explorer}/tx/${s.burn}`, target: '_blank', rel: 'noopener noreferrer', textContent: T.nameBurnt(NAME_BURN_WORDS) });
      maker.before(el('div', { className: 'fact seal-by' }, el('dt', { textContent: T.sealedBy }), el('dd', {}, el('strong', { textContent: name }), el('span', { textContent: ` ${T.nameNotChecked} ` }), see)));
    } catch { /* no name: the seal is the same without it */ }
  }

  /** X Layer comes last: the answer of this device does not wait for a server. */
  async function askChain(s, { card, head, chain, time, maker, good, fits, steps }, still) {
    const put = (row, text, state) => { if (!still()) return; row.querySelector('dd').textContent = text; row.querySelector('i').className = `state ${state}`; steps[row === chain ? 'chain' : 'time'].textContent = text; };
    const spoil = (text) => { if (still() && good) { card.dataset.state = 'bad'; head.textContent = text; aloud(text); const more = card.querySelector('.seal-more'); if (more) more.open = true; } };
    S.chainSays(s, urls()).then((yes) => { put(chain, yes ? (fits ? T.chainGood : T.chainGoodSeal) : T.chainBad, yes ? 'ok' : 'bad'); if (!yes) spoil(T.forged); }).catch((e) => put(chain, e.kind === 'missing' ? T.chainMissing : T.chainOffline, 'none'));
    try {
      if (!await S.contractIsThere(urls())) { put(time, T.timeNone, 'none'); return; }
      const r = await S.look(s.maker, s.file, s.noteHash, urls()), late = r.since && r.time >= r.since;
      if (!r.time) put(time, T.timeNone, 'none'); else put(time, late ? T.timeLate(when(r.time)) : when(r.time), late ? 'bad' : 'ok');
      if (r.ended && still()) {
        maker.querySelector('dd').append(` ${T.makerEnded(when(r.ended))}${r.since ? ` ${T.makerStolen(when(r.since))}` : ''}${r.next ? ` ${T.makerNext(S.codeOf(r.next))}` : ''}`);
        if (!r.time || late) spoil(late ? T.stolen : T.ended); // nothing shows that it is from before the end
      }
    } catch { put(time, T.timeUnknown, 'none'); }
  }

  return {
    take, fail,
    /** From a link: a seal that stays, or a maker to compare with. */
    pin({ seal: s = null, tx = null, note = '', list = null, maker = null, burn = null }) { turn++; stop(); held = null; expected = maker; seal = link = s ?? (tx ? { tx, note, list, burn } : null); out.replaceChildren(); },
  };
}
