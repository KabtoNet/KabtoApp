// seal-view.js: check a file, seal a file or a folder, what was sealed here, and the key of the person who seals.
import { CHAIN } from './chain.js';
import * as S from './seal.js';
import { getSettings } from './store.js';
import { W } from './words.js';
import { landed, send, wallet, walletAddress } from './wallet.js';
import { NAME_BURN_WORDS, burnAge, burnCall, burnOf, burnState, burnTo, dropBurn, keepBurn, nameOf, senderOf } from './seal-name.js';
import { answerSteps, answerText, cardOf, checker, dropZone, example, hashAll, kindOf, known, nameMaker, picker, problem, same, when } from './seal-check.js';
import { leftOut, makeList, showText } from './seal-list.js';
import { WORDS_MOST, WORDS_NAME, checkPage, makerLink, postUrl, sealLink, wordsFile } from './seal-link.js';
import { ANSWER_NAME, readAnswer } from './repeat.js';
import { crew } from './seal-work.js';
import * as Book from './sealed.js';
import { $, app, button, catchFocus, confirmIt, copy, download, el, field, local, openMenu, openSheet, say as aloud, toast } from './ui.js';

const T = W.seal, STATE = 'kabto.maker-state', ROWS = 20;
const M = import('./maker.js');
const WAITS = 'kabto.answer'; // in this tab only, so that a reload does not lose it
const waiting = () => { try { const t = sessionStorage.getItem(WAITS) ?? ''; return readAnswer(t) ? t : ''; } catch { return ''; } };
let ui = null, mine = null, given = null, saying = '', answering = waiting(), book = [], every = false;

const urls = () => { const u = getSettings().rpcUrl; return u && !CHAIN.rpcUrls.includes(u) ? [u] : CHAIN.rpcUrls; };
const seen = () => { try { const o = JSON.parse(local.get(STATE) || '{}'); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };
/** What this browser knows about a maker of its own: tried, the backup was opened once. ended, since when X Layer refuses it. */
const stateOf = (id) => seen()[S.hex(id)] ?? {};
const remember = (id, more) => { const o = seen(), k = S.hex(id); o[k] = { ...o[k], ...more }; local.set(STATE, JSON.stringify(o)); };
const html = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fileName = (t) => t.replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 80) || 'files';

/* ---------- what is still to do ---------- */
function drawTodo() {
  const rows = [], add = (text, label, act) => { const b = button(label, () => act(b), 'btn'); rows.push(el('div', { className: 'row learned' }, el('p', { className: 'row-line', textContent: text }), b)); };
  if (mine) {
    const st = stateOf(mine.id), wait = book.filter((o) => o.tx && !o.time);
    if (st.ended) add(T.todoEnded(when(st.ended)), T.keyNew, makeKey);
    else if (!st.tried) add(T.todoBackup, T.tryBackup, tryBackup);
    if (wait.length) add(T.todoWaiting(wait.length), T.lookAgain, (b) => refresh(wait, b));
  }
  ui.todo.hidden = !rows.length;
  ui.todo.replaceChildren(el('h2', { textContent: T.todo }), ...rows);
}

/* ---------- X Layer, through the person's own wallet ---------- */
/** The whole way, with every step said in `note`. The transaction when it is on the chain. */
async function sendAndWait(from, data, note, sent = () => {}) {
  const say = (t, bad = false) => { note.textContent = t; note.classList.toggle('is-error', bad); };
  try {
    if (!await S.contractIsThere(urls())) { say(T.notOpen); return null; }
    const provider = await wallet(from, T.chooseWallet);
    if (!provider) { say(T.noWallet, true); return null; }
    say(T.asking);
    const tx = await send(provider, S.CONTRACT, data, { urls: urls(), tell: (what, d) => {
      if (what === 'other') say(T.switching);
      if (what === 'fee') say(T.feeAsk(d.fee === null ? '' : S.okb(d.fee)));
      if (what === 'sent') sent(d.tx);
    } });
    say(T.waiting);
    const ok = await landed(tx, urls());
    say(ok === null ? T.late : ok ? '' : T.failed, ok === false);
    note.append(' ', el('a', { href: `${CHAIN.explorer}/tx/${tx}`, target: '_blank', rel: 'noopener noreferrer', textContent: T.seeIt }));
    return ok ? tx : null;
  } catch (e) {
    say(e?.code === 4001 ? T.refused : e?.message === 'chain' ? T.wrongChain : e?.message === 'funds' ? T.funds(S.okb(e.fee), S.okb(e.balance)) : e?.kind === 'offline' ? T.chainOfflineNow
      : e?.why === 'off' ? T.checksOff : e?.why === 'ended' ? T.endedNow : e?.kind === 'refused' ? T.failed : problem(e), true);
    return null;
  }
}
/** Brings one seal to X Layer. True only when the contract itself says that it has it: a wallet can say anything. */
async function recordIt(one, from, said) {
  const s = await S.readSeal(one.text), ask = () => S.look(s.maker, s.file, s.noteHash, urls());
  const keep = async (more) => { Object.assign(one, more); await Book.put(one).catch(() => {}); };
  try {
    if (!await S.contractIsThere(urls())) { said.textContent = T.notOpen; return false; }
    const before = await ask();
    if (before.time) { await keep({ time: before.time }); said.textContent = T.already; return true; }
    if (before.ended) { if (mine && same(mine.id, s.maker)) remember(mine.id, { ended: before.ended }); said.textContent = T.endedNow; return false; }
    const tx = await sendAndWait(from, S.recordCall(s), said, (t) => keep({ tx: t }));
    if (!tx) { if (said.textContent.startsWith(T.failed)) await keep({ tx: null }); return false; }
    const r = await ask();
    if (!r.time) { await keep({ tx: null }); said.prepend(T.notThis); said.classList.add('is-error'); return false; }
    await keep({ time: r.time }); said.prepend(T.recorded(when(r.time))); return true;
  } catch (e) { said.textContent = e?.kind ? T.chainOfflineNow : problem(e); return false; }
}

/* ---------- seal ---------- */
function drawMake() {
  const box = ui.make;
  if ((!mine && (saying || answering)) || !ui.words.querySelector('form')) ui.words.replaceChildren(...wordsPart()); // a text that somebody is writing stays
  for (const n of ui.words.querySelectorAll('#seal-words-form [data-once]')) n.hidden = !!mine;
  for (const n of ui.words.querySelectorAll('#seal-words-form [data-own]')) n.hidden = !mine;
  ui.words.querySelector('#seal-words-form button[type=submit]')?.classList.toggle('btn-main', !!mine);
  box.replaceChildren(el('h2', { textContent: T.makeTitle }), el('p', { className: 'part-line', textContent: T.makeLine }));
  if (!mine) { box.append(el('p', { className: 'where', textContent: T.keyNone }), el('div', { className: 'get-row' }, button(T.keyMake, makeKey, 'btn btn-main'), button(T.keyRestore, restore, 'btn'))); return; }
  const kind = el('select', { id: 'seal-kind' }, ...S.KINDS.map((k) => el('option', { value: k, textContent: T.kinds[k] }))), title = el('input', { type: 'text', id: 'seal-name', maxLength: 200, autocomplete: 'off' });
  const by = el('input', { type: 'text', id: 'seal-by', maxLength: 80, autocomplete: 'nickname', value: local.get('kabto.maker-name') || '' }), made = el('input', { type: 'text', id: 'seal-made', maxLength: 200, autocomplete: 'off' }), says = el('textarea', { id: 'seal-says', rows: 2, maxLength: 600 });
  const chosen = el('p', { className: 'where' }), go = el('button', { type: 'submit', className: 'btn btn-main', textContent: T.seal }), out = el('div', { id: 'sealed' }), titleField = field(T.listTitle, title, T.listTitleHint);
  let items = [], many = false;
  const take = (list, folder, k, m) => {
    const all = folder ? list.filter((i) => !leftOut(i.path)) : list, left = list.length - all.length;
    items = all; many = !!folder || all.length > 1; titleField.hidden = !many;
    if (many) title.value = folder || T.folderName;
    chosen.textContent = !all.length ? (folder ? T.listEmpty : '') : many ? `${T.chosen(folder, all.length)}${left ? ` ${T.leftOutLine(left)}` : ''}` : all[0].path;
    if (all.length) kind.value = k ?? (many ? 'code' : guess(all[0].path));
    if (m !== undefined) made.value = m;
  };
  titleField.hidden = true;
  const what = picker(T.what, 'seal-what', take);
  const form = el('form', { id: 'seal-form' }, what, chosen, titleField, el('div', { className: 'teach-choices' }, field(T.kind, kind), field(T.by, by)), field(T.made, made, T.madeHint), field(T.saysLabel, says, T.saysHint), el('div', { className: 'get-row' }, go));
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (!items.length) { what.querySelector('input').focus(); toast(T.what, true); return; }
    go.disabled = true; go.textContent = T.sealing; local.set('kabto.maker-name', by.value.trim());
    try { await seal(items, many, { name: many ? title.value.trim() || T.folderName : items[0].path, kind: kind.value, by: by.value, made: made.value, says: says.value }, out); } catch (err) { out.replaceChildren(el('p', { className: 'part-line is-error', textContent: err?.message === 'stopped' ? T.stopped : problem(err) })); aloud(out.textContent); }
    go.disabled = false; go.textContent = T.seal; catchFocus(go);
  };
  dropZone(form, take, (e) => toast(problem(e), true));
  box.append(form, out);
  if (given) { take([{ file: given.file, path: given.file.name }], '', given.kind, given.made); given = null; by.focus({ preventScroll: true }); box.scrollIntoView({ block: 'start' }); }
}
const askAnswer = async () => { try { (await import('./repeat-view.js')).askSheet('', app.sealAnswer); } catch (e) { toast(problem(e), true); } };
/** Words instead of a file: a promise, a forecast, a statement. The link shows them to everybody, with the check. */
function wordsPart() {
  if (answering) return answerPart(answering);
  const offer = [el('p', { className: 'part-line repeat-offer', textContent: W.repeat.offerLine }), el('div', { className: 'get-row' }, button(W.repeat.offer, askAnswer, 'btn'))];
  const head = [el('h2', { textContent: T.wordsTitle }), el('p', { className: 'part-line', textContent: T.wordsLine })];
  if (!mine && saying) return [...head, el('p', { className: 'where', textContent: T.wordsWait }), el('div', { className: 'get-row' }, button(T.keyMake, makeKey, 'btn btn-main')), el('pre', { className: 'text', tabIndex: 0, textContent: saying })];
  const text = el('textarea', { id: 'seal-words', rows: saying ? 10 : 3, maxLength: WORDS_MOST, value: saying }); saying = '';
  const go = el('button', { type: 'submit', className: mine ? 'btn btn-main' : 'btn', textContent: T.wordsSeal }), out = el('div', { id: 'sealed-words' });
  const once = button(T.once, () => sealWords(true), mine ? 'btn' : 'btn btn-main'), onceLine = el('p', { className: 'help', id: 'seal-once', textContent: T.onceLine });
  const by = el('input', { type: 'text', id: 'seal-words-by', maxLength: 40, autocomplete: 'nickname', value: local.get('kabto.maker-name') || '' }), byField = field(T.wordsBy, by, T.wordsByHint); byField.dataset.own = ''; byField.hidden = !mine;
  const form = el('form', { id: 'seal-words-form' }, field(T.wordsLabel, text, T.wordsHint), byField, el('div', { className: 'get-row' }, ...(mine ? [go, once] : [once, go])), onceLine);
  for (const n of [once, onceLine]) { n.dataset.once = ''; n.hidden = !!mine; }
  async function sealWords(one) {
    const said = text.value.trim().replace(/\p{Cs}/gu, '');
    if (!said) { text.focus(); return; }
    if (!one && !mine) { await makeKey(); if (!mine) return; } // the key is made on the way, and the words stay
    if (!one) local.set('kabto.maker-name', by.value.trim());
    go.disabled = once.disabled = true;
    try { await seal([{ file: wordsFile(said), path: WORDS_NAME }], false, { name: WORDS_NAME, kind: 'text', by: one ? '' : local.get('kabto.maker-name') || '', made: '', says: one ? T.onceSays : '' }, out, said, one ? await onceMaker() : null); } catch (err) { out.replaceChildren(el('p', { className: 'part-line is-error', textContent: problem(err) })); }
    go.disabled = once.disabled = false;
  }
  form.onsubmit = (e) => { e.preventDefault(); sealWords(false); };
  return [...head, form, out, ...offer];
}
const forgetAnswer = () => { answering = ''; try { sessionStorage.removeItem(WAITS); } catch { /* blocked */ } };
/** The answer of a model, ready to be sealed. It stays until it is, also while the person makes a key. */
function answerPart(record) {
  const R = W.repeat, r = readAnswer(record), steps = el('div', {}, answerSteps(2)), head = [el('h2', { textContent: R.title }), steps, answerText(r)];
  const leave = button(R.leave, () => { forgetAnswer(); ui.words.replaceChildren(...wordsPart()); catchFocus(ui.words.querySelector('.repeat-offer + .get-row button')); }, 'btn');
  if (!mine) return [...head, el('p', { className: 'where', textContent: R.wait }), el('div', { className: 'get-row' }, button(T.keyMake, makeKey, 'btn btn-main'), button(T.keyRestore, restore, 'btn'), leave)];
  const go = el('button', { type: 'submit', className: 'btn btn-main', textContent: R.seal }), out = el('div', { id: 'sealed-answer' }), form = el('form', { id: 'seal-answer-form' }, el('div', { className: 'get-row' }, go, leave));
  form.onsubmit = async (e) => {
    e.preventDefault(); go.disabled = leave.disabled = true;
    try {
      await seal([{ file: new File([record], ANSWER_NAME, { type: 'application/json' }), path: ANSWER_NAME }], false, { name: ANSWER_NAME, kind: 'text', by: local.get('kabto.maker-name') || '', made: r.model, says: '' }, out, record);
      forgetAnswer(); form.hidden = true; steps.replaceChildren(answerSteps(3)); out.after(el('div', { className: 'get-row' }, button(R.other, askAnswer, 'btn')));
    } catch (err) { out.replaceChildren(el('p', { className: 'part-line is-error', textContent: problem(err) })); }
    go.disabled = leave.disabled = false;
  };
  return [...head, form, out];
}
const guess = (n) => (/\.(gguf|kbt|safetensors|onnx)$/i.test(n) ? 'model' : /skill\.md$/i.test(n) ? 'skill' : /\.(png|jpe?g|webp|gif|svg)$/i.test(n) ? 'picture' : /\.(js|ts|py|rs|go|c|cpp|java|sol|zip|sh)$/i.test(n) ? 'code' : /\.(md|txt|pdf|docx?)$/i.test(n) ? 'text' : 'other');

/** A maker for one seal: nothing of its secret is kept, here or in a file. */
async function onceMaker() {
  const { work } = await M, k = await work('make'); k.two.fill(0);
  return { id: await S.makerOf(k.key, k.backup), key: k.key, backup: k.backup, sign: async (message) => { const { signature } = await work('sign', { one: k.one, message }); k.one.fill(0); return signature; } };
}
async function seal(items, many, about, out, said = '', once = null) {
  const { sign } = once ?? await M, { work, stop } = crew(), reading = el('p', { className: 'part-line', textContent: T.reading }), me = once ?? mine, sealFile = `${fileName(about.name)}.seal.json`;
  // The seal of the last time lies in the folder: it is not a part of what is sealed.
  const list = many ? items.filter((i) => i.path !== sealFile) : items, size = list.reduce((n, i) => n + i.file.size, 0);
  out.replaceChildren(reading); if (size > 64 << 20) out.append(el('div', { className: 'get-row' }, button(T.stop, stop, 'btn')));
  let hashes; try { hashes = await hashAll(work, list, (n) => { reading.textContent = T.readingPart(Math.min(100, Math.round(n * 100))); }); } finally { stop(); }
  const text = many ? makeList(hashes) : null, file = many ? await S.sha256(S.utf8(text)) : S.unhex(hashes[0].hash, 32);
  const note = S.makeNote({ ...about, files: many ? hashes.length : 0 }), noteHash = await S.sha256(S.utf8(note)), signature = await sign(await S.sealMessage(me.id, file, noteHash));
  const raw = S.writeSeal({ file, size: many ? S.utf8(text).length : size, note, key: me.key, backup: me.backup, signature, maker: me.id, list: text }), s = await S.readSeal(raw), one = Book.lineOf(s, raw, said ? { said } : {});
  await Book.put(one).then(() => { book = [one, ...book.filter((o) => o.id !== one.id)]; drawBook(); }).catch(() => toast(T.bookFull, true));
  const told = el('p', { className: 'where' }), isAnswer = !!readAnswer(said); told.setAttribute('role', 'status');
  const save = button(T.save, () => saveSeal(one, many ? '' : list[0].path), said ? 'btn' : 'btn btn-main'), link = button(T.link, () => linkMenu(one, link), isAnswer ? 'btn btn-main' : 'btn');
  const record = button(T.record, async () => {
    record.disabled = true;
    const ok = await recordIt(one, record, told);
    if (ok) record.hidden = help.hidden = true;
    record.disabled = false; drawBook(); drawTodo(); catchFocus(record.hidden ? save : record);
  }, said && !isAnswer && !once ? 'btn btn-main' : 'btn'), help = el('p', { className: 'help', textContent: isAnswer ? W.repeat.recordLine : T.recordLine });
  const card = cardOf(el('h3', { textContent: isAnswer ? W.repeat.sealed : once ? T.onceDone : said ? T.wordsDone : many ? T.doneMany(s.says.name, hashes.length) : T.done(s.says.name) }), el('p', { className: 'part-line', textContent: isAnswer ? W.repeat.sealedLine : once ? T.onceDoneLine : said ? T.wordsDoneLine : many ? T.doneManyLine : T.doneLine }), el('div', { className: 'get-row' }, ...(once ? [el('a', { className: 'btn btn-main', href: sealLink(s, null, checkPage(), said), target: '_blank', rel: 'noopener', textContent: T.onceSee }), link, record] : isAnswer ? [link, record, save] : said ? [record, link, save] : [save, record, link])), told, help);
  card.dataset.state = 'ok';
  out.replaceChildren(card); card.focus({ preventScroll: true }); card.scrollIntoView({ block: 'nearest' });
}
function saveSeal(one, name = '') { download(name ? `${name}.seal.json` : `${fileName(one.name)}.seal.json`, Book.sealText(one), 'application/json'); toast(T.saved); }

/** A link for one seal: short when it is on record, long when not, none when the list in it is too long. */
async function linkMenu(one, from) {
  const s = await S.readSeal(one.text);
  let tx = null; // short only when the transaction really holds this seal: some wallets wrap theirs
  if (one.time && one.tx) { const r = await S.recordedIn(one.tx, urls()).catch(() => null); if (r && same(r.signature, s.signature) && same(r.key, s.key)) tx = one.tx; }
  let burn = null; if (tx) { const from = await senderOf(tx, urls()).catch(() => null); burn = burnOf(from); }
  const link = sealLink(s, tx, checkPage(), one.said || '', burn), r = readAnswer(one.said);
  if (!link) { toast(T.linkLong, true); return; }
  openMenu(from, T.link, [{ title: T.link, items: [
    { name: T.linkCopy, line: tx ? T.linkShort : T.linkIsLong(Math.round(link.length / 1000)), act: () => copy(link, from) },
    ...(one.said && tx ? [{ name: T.linkPost, line: T.linkPostLine, act: () => window.open(postUrl(r ? W.repeat.post(r.ask) : T.postText(one.said), link), '_blank', 'noopener,noreferrer') }] : []),
    ...(one.said && tx ? [{ name: T.cardSave, line: T.cardLine, act: async () => {
      try {
        const c = await (await import('./words-card.js')).wordsCard({ said: showText(r ? `${r.ask}\n\n${r.answer}` : one.said), code: S.codeOf(s.maker), when: new Date(one.time * 1000).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' }), link });
        c.toBlob((b) => (b ? download('kabto-sealed-words.png', b, 'image/png') : toast(T.cardFailed, true)), 'image/png');
      } catch (e) { console.error(e); toast(T.cardFailed, true); }
    } }] : []),
    { name: T.linkHtml, line: T.linkHtmlLine, act: () => copy(`<a href="${html(link)}">${html(T.checkThis)}</a>`, from) }] }]);
}

/* ---------- what was sealed here ---------- */
async function refresh(list, from) {
  from.disabled = true; const before = from.textContent; from.textContent = T.chainAsking;
  try {
    if (!await S.contractIsThere(urls())) { toast(T.notOpen); return; }
    for (let i = 0; i < list.length; i += 5) {
      await Promise.all(list.slice(i, i + 5).map(async (one) => {
        const s = await S.readSeal(one.text), r = await S.look(s.maker, s.file, s.noteHash, urls());
        if (mine && same(mine.id, s.maker) && r.ended) remember(mine.id, { ended: r.ended });
        if (r.time) one.time = r.time;
        else { one.time = 0; if (one.tx && (await S.ask('eth_getTransactionReceipt', [one.tx], urls()).catch(() => null))) one.tx = null; } // it is on the chain, but it did not record this
        await Book.put(one).catch(() => {});
      }));
    }
    toast(list.some((o) => o.tx && !o.time) ? T.stillWaiting : T.looked);
  } catch { toast(T.chainOfflineNow, true); } finally { from.disabled = false; from.textContent = before; drawBook(); drawTodo(); }
}
function drawBook() {
  ui.book.hidden = !book.length && !mine;
  const show = every ? book : book.slice(0, ROWS), pick = el('input', { type: 'file', accept: '.json', hidden: true, id: 'book-file' });
  pick.onchange = async () => {
    const f = pick.files[0]; if (!f) return;
    try {
      if (f.size > Book.BOOK_MOST) throw new Error('book');
      const r = await Book.read(await f.text(), (await M).work); book = await Book.all(); drawBook(); drawTodo(); toast(T.bookRead(r.added, r.had, r.bad), !!r.bad);
    } catch (e) { toast(e?.message === 'book' ? T.badBook : problem(e), true); }
  };
  const rows = show.map((one) => {
    const r = readAnswer(one.said), text = r?.ask ?? one.said, name = text ? `“${S.line(text, 60)}${text.length > 60 ? '…' : ''}”` : one.name, said = el('p', { className: 'row-line' }), code = mine && one.maker === S.hex(mine.id) ? '' : ` ${T.withKey(S.codeOf(S.unhex(one.maker, 32)))}`; said.setAttribute('role', 'status');
    said.textContent = `${r ? W.repeat.book : kindOf(one.kind)}${one.count ? `, ${T.filesCount(one.count)}` : ''}${one.date ? `, ${one.date}` : ''}. ${one.time ? T.onRecord(when(one.time)) : one.tx ? T.waitingShort : T.notRecorded}${code}`;
    const more = button(T.more, () => openMenu(more, name, [{ title: name, items: [
      { name: T.save, act: () => saveSeal(one) }, { name: T.link, act: () => linkMenu(one, more) },
      ...(one.time && one.tx ? [{ name: T.nameMenu, line: T.nameMenuLine, act: () => nameSheet(one, more) }] : []),
      ...(one.time ? [] : [{ name: T.record, act: async () => { more.disabled = true; const ok = await recordIt(one, more, said); more.disabled = false; drawTodo(); if (ok) { toast(T.onRecord(when(one.time))); drawBook(); } } }]),
      { name: T.drop, line: T.dropLine, act: async () => { await Book.drop(one.id); book = book.filter((o) => o !== one); drawBook(); drawTodo(); } }] }]), 'btn');
    more.setAttribute('aria-label', T.moreFor(name));
    return el('div', { className: 'row learned' }, el('div', {}, el('p', { className: 'row-name', textContent: name || T.noName }), said), more);
  });
  const ask = button(T.askChain, () => refresh(book, ask), 'btn');
  ui.book.replaceChildren(...[el('h2', { textContent: T.bookTitle }), el('p', { className: 'part-line', textContent: book.length ? T.bookLine : T.bookNone }), ...rows,
    el('div', { className: 'get-row' }, !every && book.length > ROWS && button(T.showAll(book.length), () => { every = true; drawBook(); }, 'btn'), book.length > 0 && ask, book.length > 0 && button(T.bookSave, () => download('kabto-sealed.json', Book.write(book), 'application/json'), 'btn'), button(T.bookLoad, () => pick.click(), 'btn')), pick]);
}

/* ---------- "Sealed by": a name, unchecked, for the seals of one wallet ---------- */
async function nameSheet(one) {
  const s = await S.readSeal(one.text), name = nameOf(s.says.by);
  await openSheet({ title: T.nameTitle, line: T.nameAbout(NAME_BURN_WORDS), body: (box) => {
    const said = el('p', { className: 'where' }), go = el('button', { type: 'button', className: 'btn btn-main', textContent: T.nameBurn(NAME_BURN_WORDS) });
    said.setAttribute('role', 'status');
    const say = (t, bad = false) => { said.textContent = t; said.classList.toggle('is-error', bad); };
    if (!s.says.by) say(T.nameNone, true); else if (!name) say(T.nameOdd, true); else if (!one.tx) say(T.nameNotRecorded, true);
    go.disabled = !name || !one.tx;
    const see = (tx) => said.append(' ', el('a', { href: `${CHAIN.explorer}/tx/${tx}`, target: '_blank', rel: 'noopener noreferrer', textContent: T.seeIt }));
    /** True when this wallet may burn now: no burn of it is done, on its way, or in doubt. */
    const free = async (from) => {
      const tx = burnOf(from); if (!tx) return true;
      const is = await burnState(tx, from, urls());
      if (is === 'refused' || (is === 'unknown' && burnAge(from) > 15 * 60_000)) { dropBurn(from); return true; }
      say(is === 'good' ? T.nameHad : is === 'other' ? T.nameOther : T.nameLate, is === 'other'); see(tx); return false;
    };
    go.onclick = async () => {
      go.disabled = true; let sent = null;
      try {
        const from = await senderOf(one.tx, urls());
        if (!from) { say(T.chainOfflineNow, true); return; }
        if (!await free(from)) return;
        const provider = await wallet(go, T.chooseWallet);
        if (!provider) { say(T.noWallet, true); return; }
        if (String(await walletAddress(provider) ?? '').toLowerCase() !== from) { say(T.nameWallet(from), true); return; }
        say(T.asking);
        sent = await send(provider, burnTo, burnCall(), { urls: urls(), tell: (what, d) => { if (what === 'fee') say(T.feeAsk(d.fee === null ? '' : S.okb(d.fee))); if (what === 'sent') keepBurn(from, d.tx); } });
        say(T.waiting); await landed(sent, urls());
        const is = await burnState(sent, from, urls());
        if (is === 'refused') dropBurn(from);
        say(is === 'good' ? T.nameDone : is === 'refused' ? T.nameFailed(NAME_BURN_WORDS) : is === 'other' ? T.nameOther : T.nameLate, is === 'refused' || is === 'other'); see(sent);
      } catch (e) {
        if (sent) { say(T.nameLate); see(sent); return; } // sent, and X Layer stopped answering: it is not lost, and not to be sent again
        say(e?.code === 4001 ? T.nameNo : e?.message === 'chain' ? T.wrongChain : e?.message === 'funds' ? T.funds(S.okb(e.fee), S.okb(e.balance)) : e?.kind === 'offline' ? T.chainOfflineNow : e?.kind === 'refused' ? T.nameFailed(NAME_BURN_WORDS) : problem(e), true);
      } finally { go.disabled = false; }
    };
    return el('div', {}, el('p', { className: 'part-line' }, el('strong', { textContent: name || s.says.by || '' })), said, el('div', { className: 'get-row' }, go));
  } });
}

/* ---------- the key ---------- */
async function redraw() { mine = await (await M).me(); book = await Book.all(); drawMake(); drawBook(); drawKey(); drawTodo(); }
function drawKey() {
  ui.key.hidden = !mine;
  if (!mine) return;
  const code = el('code', { className: 'maker-code', textContent: mine.code }), c = button(T.copyCode, () => copy(mine.code, c), 'btn'), link = makerLink(mine.id);
  const block = `<p>${html(T.siteLine)} <strong>${mine.code}</strong>. <a href="${html(link)}">${html(T.siteCheck)}</a></p>`, asHtml = button(T.siteHtml, () => copy(block, asHtml), 'btn'), asText = button(T.siteText, () => copy(`${T.siteLine} ${mine.code}. ${T.siteCheck}: ${link}`, asText), 'btn');
  const pageOf = () => `<!doctype html>\n<html lang="en">\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${html(T.siteTitle)}</title>\n${block}\n</html>\n`;
  ui.key.replaceChildren(el('h2', { textContent: T.keyTitle }), el('p', { className: 'part-line', textContent: T.keyLine }), code,
    el('div', { className: 'get-row' }, c, button(T.keyRestore, restore, 'btn'), button(T.keyEnd, endKey, 'btn'), button(T.keyForget, async () => { if (await confirmIt(T.forget)) { await (await M).forgetMe(); redraw(); } }, 'btn btn-danger')),
    el('p', { className: 'help', textContent: T.keySafe }),
    el('h3', { className: 'seal-sub', textContent: T.siteTitle }), el('p', { className: 'part-line', textContent: T.siteAbout }), el('pre', { className: 'text', id: 'site-block', tabIndex: 0, textContent: block }), el('div', { className: 'get-row' }, asHtml, asText, button(T.sitePage, () => download('maker.html', pageOf(), 'text/html'), 'btn')));
}
const secret = (id, auto) => el('input', { type: 'password', id, autocomplete: auto, maxLength: 200 });
/** A sheet with a form: `act` gets a function to say something, and closes the sheet by answering true. */
function formSheet(title, line, kids, yes, act) {
  return openSheet({ title, line, focus: () => kids[0].querySelector('input'), body: (box) => {
    const said = el('p', { className: 'where' }), go = el('button', { type: 'submit', className: 'btn btn-main', textContent: yes }), form = el('form', {}, ...kids, said, el('div', { className: 'get-row' }, go));
    said.setAttribute('role', 'status');
    form.onsubmit = async (e) => { e.preventDefault(); go.disabled = true; try { if (await act((t, bad) => { said.textContent = t; said.classList.toggle('is-error', !!bad); }, go, said)) box.close(); } catch (err) { said.textContent = problem(err); said.classList.add('is-error'); } go.disabled = false; };
    return form;
  } });
}
async function makeKey() {
  const a = secret('pass-1', 'new-password'), b = secret('pass-2', 'new-password'), { LEAST, makeMe } = await M;
  await formSheet(T.passTitle, mine ? `${T.passLine} ${T.restoreReplace}` : T.passLine, [field(T.pass, a, T.passHint), field(T.passAgain, b)], T.passMake, async (say) => {
    if (a.value.length < LEAST) { say(T.passShort, true); a.focus(); return false; }
    if (a.value !== b.value) { say(T.passOther, true); b.focus(); return false; }
    say(T.making);
    if (!await makeMe(a.value, saveBackup)) { say(''); return false; }
    toast(T.made1); await redraw(); return true;
  });
}
/** The key is kept only when the person says that the file is there. */
function saveBackup(text, code) {
  return openSheet({ title: T.backupTitle, line: T.backupLine, body: (box) => {
    const have = button(T.backupHave, () => box.close('yes'), 'btn'); have.disabled = true;
    return el('div', {}, el('div', { className: 'get-row' }, button(T.backupSave, () => { download(`kabto-maker-${code}.json`, text, 'application/json'); have.disabled = false; }, 'btn btn-main'), have));
  } }).then((v) => v === 'yes');
}
const backupFields = () => { const f = el('input', { type: 'file', id: 'backup-file', accept: '.json' }), p = secret('backup-pass', 'current-password'); return { f, p, kids: [field(T.restoreFile, f), field(T.pass, p)] }; };
async function restore() {
  const { f, p, kids } = backupFields(), { restoreMe } = await M;
  await formSheet(T.restoreTitle, mine ? `${T.restoreLine} ${T.restoreReplace}` : T.restoreLine, kids, T.restoreDo, async () => {
    if (!f.files[0] || f.files[0].size > 20_000) throw new Error('backup');
    await restoreMe(await f.files[0].text(), p.value); remember((await (await M).me()).id, { tried: true }); toast(T.restored); await redraw(); return true;
  });
}
/** Opens the backup once and forgets it again: the person then knows that the file and the password are right. */
async function tryBackup() {
  const { f, p, kids } = backupFields(), { openBackup } = await M;
  await formSheet(T.tryBackup, T.tryLine, kids, T.tryDo, async (say) => {
    if (!f.files[0] || f.files[0].size > 20_000) throw new Error('backup');
    const b = await openBackup(await f.files[0].text(), p.value); b.one.fill(0); b.two.fill(0);
    if (!same(b.id, mine.id)) { say(T.endOther, true); return false; }
    remember(mine.id, { tried: true }); toast(T.tryGood); drawTodo(); return true;
  });
}
async function endKey() {
  let agreed = ''; // an older key of the same person: a second yes, because its end names the key of today as the next
  const { f, p, kids } = backupFields(), { openBackup, work } = await M, day = el('input', { type: 'datetime-local', id: 'end-since', max: new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16) });
  kids.push(field(T.endSince, day, T.endSinceHint));
  await formSheet(T.endTitle, T.endLine, kids, T.endDo, async (say, go, said) => {
    if (!f.files[0] || f.files[0].size > 20_000) throw new Error('backup');
    const b = await openBackup(await f.files[0].text(), p.value); b.one.fill(0);
    const older = !same(b.id, mine.id);
    if (older && agreed !== S.hex(b.id)) { agreed = S.hex(b.id); b.two.fill(0); say(T.endOlder(S.codeOf(b.id), mine.code)); return false; }
    if (!await S.contractIsThere(urls())) { say(T.notOpen, true); return false; }
    const none = new Uint8Array(32), was = await S.look(b.id, none, none, urls());
    if (was.ended) { remember(b.id, { ended: was.ended }); drawTodo(); say(T.endAlready, true); return false; }
    say(T.ending);
    const at = day.value ? Math.floor(new Date(day.value).getTime() / 1000) : 0, since = Number.isFinite(at) && at > 0 ? Math.min(at, Math.floor(Date.now() / 1000) - 120) : 0;
    const next = older ? mine.id : none, { signature } = await work('end', { two: b.two, message: await S.endMessage(b.id, next, since) });
    if (!await sendAndWait(go, await S.endCall(b.key, b.backup, next, since, signature), said)) return false;
    const now = await S.look(b.id, none, none, urls());
    if (!now.ended) { say(T.notThis, true); return false; } // the wallet sent something else
    remember(b.id, { ended: now.ended }); drawTodo(); toast(T.endDone); return true;
  });
}


/* ---------- the first visit: three steps, once ---------- */
const TOUR = 'kabto.seal-tour';
function tourPart() {
  const box = el('section', { className: 'part seal-tour', id: 'seal-tour' }), again = button(T.tourAgain, () => { box.hidden = false; again.hidden = true; box.querySelector('button')?.focus(); }, 'btn seal-tour-again');
  const close = () => { local.set(TOUR, 'seen'); box.hidden = true; again.hidden = false; };
  box.append(el('h2', { textContent: T.tourTitle }), el('ol', { className: 'seal-tour-steps' }, ...T.tourSteps.map((t) => el('li', { textContent: t }))),
    el('div', { className: 'get-row' }, button(T.tourTry, () => { close(); const t = $('seal-words'); t?.scrollIntoView({ block: 'center' }); t?.focus({ preventScroll: true }); }, 'btn btn-main'), button(T.tourOk, () => { close(); catchFocus(again); }, 'btn')));
  const seen = local.get(TOUR) === 'seen'; box.hidden = seen; again.hidden = !seen;
  return [box, again];
}
/* ---------- the view ---------- */
function drawMakers() {
  const list = Object.entries(known());
  ui.makers.hidden = !list.length;
  ui.makers.replaceChildren(el('h2', { textContent: T.makersTitle }), ...list.map(([id, as]) => { const b = button(T.drop, () => { nameMaker(id); drawMakers(); }, 'btn'); b.setAttribute('aria-label', T.makersForget(as)); return el('div', { className: 'row learned' }, el('div', {}, el('p', { textContent: as }), el('code', { textContent: S.codeOf(S.unhex(id, 32)) })), b); }));
}
export async function drawSeal() {
  if (!ui) {
    const part = (id) => el('section', { className: 'part', id, hidden: true });
    ui = { todo: part('seal-todo'), result: el('div', { id: 'seal-result' }), make: el('section', { className: 'part', id: 'seal-make' }), words: el('section', { className: 'part', id: 'seal-words-part' }), book: part('seal-book'), key: part('seal-key'), makers: part('seal-makers') };
    const c = checker({ out: ui.result, urls, me: async () => (await M).me(), named: drawMakers });
    const ours = example(c.take, c.fail), take = (...a) => { ours.clear(); c.take(...a); };
    const first = el('section', { className: 'part', id: 'seal-look' }, el('h2', { textContent: T.checkTitle }), el('p', { className: 'part-line', textContent: T.checkLine }), picker(T.choose, 'seal-check', take, T.chooseHint), ours.node, ui.result, el('p', { className: 'help' }, `${T.checkGoes} `, el('a', { href: 'check.html', target: '_blank', rel: 'noopener', textContent: T.checkAlone })));
    dropZone(first, take, c.fail);
    $('view-seal').replaceChildren(el('div', { className: 'page' }, el('h1', { tabIndex: -1, textContent: T.title }), el('p', { className: 'page-line', textContent: T.line }), el('p', { className: 'part-line seal-why' }, `${T.why} `, el('a', { href: 'xlayer.html', target: '_blank', rel: 'noopener', textContent: T.whyMore })), ...tourPart(), ui.todo, ui.words, first, ui.make, ui.book, ui.key, ui.makers));
    drawMakers();
  }
  if (saying || answering || ui.words.querySelector('#sealed-answer .seal-card')) ui.words.replaceChildren(); // a sealed answer is in the list: the words come back
  const wait = !!saying || !!answering; await redraw();
  if (wait) { ui.words.scrollIntoView({ block: 'start' }); ui.words.querySelector('textarea, .btn-main')?.focus({ preventScroll: true }); }
}
/** From another part of the app: this file, ready to be sealed. */
export function giveSeal(file, kind, made = '') { given = { file, kind, made }; }
/** The same for words. They wait until there is a key. */
export function giveAnswer(record) { answering = readAnswer(record) ? record : ''; try { sessionStorage.setItem(WAITS, answering); } catch { /* blocked: it waits as long as the page is open */ } }
export function giveWords(text) { saying = S.cut(text, WORDS_MOST); }
