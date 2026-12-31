// launch-view.js: Launch, as a page and inside a chat (showIn). The person talks, the form beside it fills up, and the finished launch is handed to the site of the
// launchpad, where the own wallet asks. After that the page stays with the token: what the chain says, and the work around it.
// The rules are in launch.js. A wallet is only asked for its address. Text from people, models and the chain enters as text nodes.
import * as store from './store.js';
import { LlmError, converse, wayOf } from './llm.js';
import { ORDER_PADS, PADS, PLANS, NO, blank, findToken, firstWords, fit, flapLike, flow, fromPerson, isSecret, mine, missing, nextAsk, planOf, promises, readAnswer, readPrompt, settle, sheet, splitOf, strangeAddress, tokenPage, troubles, usePlan, workPrompt } from './launch.js';
import { explain, keyMissing, placeOf, ready, setConnection, setStarted } from './models.js';
import { FileError, isPicture } from './files.js';
import { render } from './markdown.js';
import { balanceOf, okb } from './seal.js';
import { solanaAddress, wallet, walletAddress } from './wallet.js';
import { $, app, button, byFinger, catchFocus, confirmIt, copy, download, el, field, isAbort, local, openMenu, say, toast } from './ui.js';
import { LANG, W } from './words.js';

const T = W.launch, KEY = 'kabto.launch', MOST = 8, TALK = 60;
let all = [];          // {id, plan, talk, skipped, asked, token, facts, step, small, at}
let now = null;
let picture = null;    // {blob, url}: 512 x 512 for the launchpad and a small one to show, of the open launch. Only a tiny copy is kept.
let ui = null, busy = null, purse = null, report = null;
let offers = null;      // {id, ideas, plan}: what the model suggested last, as buttons. Nothing of it is in the form until the person presses one.
let seeCompare = null;  // the comparison of the launchpads in the form: null opens it while no launchpad is chosen

/* ---------- what is kept, on this device ---------- */

/** What is kept here, also by another tab. */
function read() { let raw = null; try { raw = JSON.parse(local.get(KEY) ?? ''); } catch { /* nothing yet */ } return sound(raw); }
/** Every line is read again: it may be damaged, from an older version or from a file. */
function sound(raw) {
  const text = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  return (Array.isArray(raw) ? raw : []).slice(0, MOST).filter((x) => x && typeof x === 'object' && typeof x.id === 'string').map((x) => {
    const plan = blank(), p = x.plan ?? {};
    for (const k of ['name', 'ticker', 'about', 'website', 'x', 'telegram', 'pad', 'pair', 'tax', 'opening', 'dex']) { const v = fit(k, p[k], plan.pad); if (v) plan[k] = v; }
    if (p.split && typeof p.split === 'object') plan.split = splitOf(p.split);
    plan.buyback = Math.min(100, Math.max(0, Number(p.buyback) || 0));
    plan.wallets = (Array.isArray(p.wallets) ? p.wallets : []).slice(0, 8).map((w) => ({ label: text(w?.label, 40), address: text(w?.address, 60), part: Math.min(100, Math.max(0, Number(w?.part) || 0)) }));
    const token = findToken(x.token?.address, ['pump', 'flap'].includes(x.token?.pad) ? x.token.pad : 'xeno');
    const small = /^data:image\/(?:webp|png);base64,[A-Za-z0-9+/=]+$/.test(x.small ?? '') ? x.small : '';
    return { id: x.id.slice(0, 60), plan, token, at: Number(x.at) || Date.now(), step: token ? 'live' : x.step === 'hand' && !missing(plan, small).length ? 'hand' : 'plan', asked: text(x.asked, 20), small, facts: (Array.isArray(x.facts) ? x.facts : []).filter((f) => typeof f === 'string').slice(0, 20).map((f) => f.slice(0, 700)),
      skipped: new Set((Array.isArray(x.skipped) ? x.skipped : []).filter((s) => typeof s === 'string')), talk: (Array.isArray(x.talk) ? x.talk : []).slice(-TALK).filter((m) => ['you', 'kabto', 'ai'].includes(m?.who)).map((m) => ({ who: m.who, text: text(m.text, 20_000) })) };
  });
}
const others = () => (local.get(KEY) !== null ? read() : all).filter((x) => x.id !== now.id); // read again: another tab may have written since
function keep() {
  now.at = Date.now();
  const at = all.findIndex((x) => x.id === now.id);
  all = others(); all.splice(Math.max(0, at), 0, now);
  while (all.length > MOST) { const old = all.findLast((x) => x !== now && !x.token) ?? all.findLast((x) => x !== now); all = all.filter((x) => x !== old); } // a plan goes before a token that exists
  write();
}
const asKept = (list) => list.map((x) => ({ ...x, skipped: [...x.skipped], talk: x.talk.slice(-TALK) }));
const write = () => local.set(KEY, all.length ? JSON.stringify(asKept(all)) : '');
/** For "Export everything": the launches that are kept. */
export const exportLaunches = () => asKept(local.get(KEY) !== null ? read() : all);
/** Launches from such a file. What is here stays, the others come behind while there is room: {added, left}. A file can come from
 *  anybody, and the creator fee goes to these wallets: their addresses are left out, and the launch cannot go on before they are typed. */
export function importLaunches(list) {
  const here = (local.get(KEY) !== null ? read() : all).map((x) => (x.id === now?.id ? now : x)), ids = new Set(here.map((x) => x.id)), more = [];
  for (let i = 0; i < list.length; i += MOST) for (const x of sound(list.slice(i, i + MOST))) if (!ids.has(x.id)) { ids.add(x.id); more.push(x); }
  for (const x of more) if (x.plan.wallets.some((w) => w.address)) {
    for (const w of x.plan.wallets) w.address = '';
    if (x.step === 'hand') x.step = 'plan';
    x.talk.push({ who: 'kabto', text: T.fromFile });
  }
  all = [...here, ...more.slice(0, Math.max(0, MOST - here.length))]; write();
  if (now && !all.includes(now)) now = null; // an empty one, never kept
  const kept = new Set(read().map((x) => x.id)), added = more.filter((x) => kept.has(x.id)).length;
  if (added < more.length) all = read().map((x) => (x.id === now?.id ? now : x)); // the browser had no room for all of them
  return { added, left: more.length - added };
}
/** Another launch, or a new one. What the model or the chain still answers belongs to the old one and is dropped. */
function turn(to) { busy?.abort(); busy = null; now = to; picture = null; report = null; offers = null; seeCompare = null; }
const fresh = () => ({ id: store.newId(), plan: blank(), talk: [], skipped: new Set(), asked: '', token: null, facts: [], step: 'plan', small: '', at: Date.now() });

/* ---------- open ---------- */

export async function drawLaunch() {
  if (!now) { all = read(); now = all[0] ?? fresh(); }
  build($('view-launch'));
  if (!now.talk.length) { add('kabto', T.hello); ask(); }
  draw();
}

/** From the chat: a new launch that begins with this sentence. Gives its id, for the message that shows it. */
export function begin(text) {
  if (now && all.includes(now)) keep(); else all = read();
  turn(fresh()); purse = null;
  add('kabto', T.hello); add('you', text); Object.assign(now.plan, firstWords(text)); ask(); keep();
  return now.id;
}
/** The same launch inside a chat: the talk, with the form folded below it. What is typed in the message box comes through send(). */
export function showIn(view, id) {
  if (now?.id !== id) {
    if (now && all.includes(now)) keep(); else all = read();
    const x = all.find((o) => o.id === id);
    if (!x) { if (view.contains(ui?.box ?? null)) ui = null; view.replaceChildren(el('p', { className: 'help', textContent: T.gone })); return false; }
    turn(x); purse = null;
  }
  build(view); draw();
  return true;
}
/** Not a launch after all: it leaves the list again. */
export function drop(id) { all = read().filter((x) => x.id !== id); write(); if (now?.id === id) { turn(null); ui?.box.remove(); ui = null; } }
/** Stops what the model writes for a launch. False: nothing was on its way. */
export const stopTalk = () => { const was = !!busy; busy?.abort(); return was; };

function build(view) {
  if (ui?.view === view && view.contains(ui.box)) return;
  const inChat = view.id !== 'view-launch'; ui?.box.remove(); // one at a time: the names of the fields are there once
  const log = el('div', { className: 'launch-log', tabIndex: 0 }); log.setAttribute('role', 'log'); log.setAttribute('aria-live', 'off'); log.setAttribute('aria-label', T.talk);
  const input = el('textarea', { id: 'launch-input', rows: 1, maxLength: 4000, placeholder: T.type, enterKeyHint: 'send' }); input.setAttribute('aria-label', T.type);
  const go = el('button', { type: 'submit', className: 'btn btn-main', id: 'launch-send', textContent: T.send }), stop = button(T.stop, () => busy?.abort(), 'btn'); stop.id = 'launch-stop'; stop.hidden = true;
  const form = inChat ? stop : el('form', { className: 'launch-form' }, input, go, stop), chips = el('div', { className: 'launch-chips', role: 'group' }), side = el('section', { className: 'launch-side', id: 'launch-side' });
  form.onsubmit = (e) => { e.preventDefault(); send(input.value); };
  input.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(input.value); } };
  input.oninput = () => { input.style.height = 'auto'; input.style.height = `${Math.min(input.scrollHeight, 160)}px`; };
  const tools = el('div', { className: 'launch-tools' });
  const fold = inChat && el('details', { className: 'launch-fold' }, el('summary', { textContent: T.form }), side);
  const box = inChat ? el('div', { className: 'launch in-chat' }, log, chips, form, fold, el('p', { className: 'help', id: 'launch-note' })) : el('div', { className: 'page launch' }, el('header', { className: 'launch-head' }, el('div', {}, el('h1', { textContent: T.title, tabIndex: -1 }), el('p', { className: 'page-line', textContent: T.line })), tools),
    el('div', { className: 'launch-cols' }, el('section', { className: 'launch-talk' }, log, chips, form, el('p', { className: 'help', id: 'launch-note' })), side));
  // A field that was changed draws the form again, but not under a finger or a mouse: the button that is being pressed would be gone.
  box.onpointerdown = (e) => { pressed = e.button === 0; };
  side.addEventListener('input', (e) => { typing = e.target; });
  side.addEventListener('change', () => { typing = null; }, true);
  side.addEventListener('focusout', (e) => { if (typing === e.target) e.target.dispatchEvent(new Event('change', { bubbles: true })); }); // typed before the form was drawn again
  view.replaceChildren(box); ui = { view, box, log, input: inChat ? $('input') : input, go, stop, chips, side, tools, fold, step: '' };
}

let pressed = false, waits = false, typing = null;
for (const what of ['pointerup', 'pointercancel']) addEventListener(what, () => { pressed = false; if (waits) { waits = false; later(); } });
/** Draws after the browser has moved the focus, or done the click. */
function later() { if (pressed) waits = true; else setTimeout(draw); }
function draw() {
  ui.tools.replaceChildren(...(all.length ? [button(T.mine, (e) => mineMenu(e.currentTarget), 'btn')] : []), ...(now.talk.length > 2 ? [button(T.fresh, startNew, 'btn')] : []));
  drawTalk(); drawSide(); drawNote();
  if (ui.fold && ui.step !== now.step) { turned = true; ui.step = now.step; ui.fold.open = now.step !== 'plan'; }
}
const drawNote = () => { $('launch-note').textContent = now.token ? T.noteLive : store.getSettings().model && !keyMissing() ? T.note : T.noteNoModel; };
function startNew() { if (all.includes(now)) keep(); turn(fresh()); purse = null; add('kabto', T.hello); ask(); draw(); ui.input.focus(); }
function mineMenu(from) {
  if (all.includes(now)) keep(); // also reads what another tab added
  openMenu(from, T.mine, [{ title: T.mine, items: all.map((x) => ({ name: x.plan.name || x.plan.ticker || T.untitled, line: x.token ? T.states.live : x.step === 'hand' ? T.states.hand : T.states.plan, act: () => { turn(x); draw(); } })) },
    { title: T.open, items: [{ name: T.remove, act: async () => { if (!await confirmIt({ title: T.remove, text: T.removeText, yes: T.removeYes })) return; all = others(); write(); turn(all[0] ?? null); await drawLaunch(); } }] }]);
}

/* ---------- the talk ---------- */

function add(who, text) { const m = { who, text }; now.talk.push(m); return m; }
function bubble(m) {
  const said = el('div', { className: 'launch-text' });
  if (m.who === 'ai') said.append(render(m.text)); else said.textContent = m.text;
  const node = el('div', { className: `launch-msg is-${m.who}` }, said);
  if (ui.fold && m === now.talk.find((o) => o.who === 'you')) node.hidden = true; // the chat shows it above
  if (m.who === 'ai' && m.text) node.append(button(T.copy, (e) => copy(m.text, e.currentTarget), 'btn-text'));
  return node;
}
let told = { of: null, n: 0 }, turned = false; // turned: another step has begun, so its start is shown and not the end
function drawTalk() {
  const cmp = now.step === 'plan' && now.asked === 'pad' && !busy ? compare(true) : null; // the question of the launchpad comes with the three side by side
  ui.log.replaceChildren(...now.talk.map(bubble)); if (cmp) ui.log.lastChild.append(cmp); // inside the question, which stays the last message
  const news = told.of === now ? now.talk.slice(told.n).filter((m) => m.who !== 'you') : now.talk.slice(-1); told = { of: now, n: now.talk.length };
  if (news.length) say(news.map((m) => m.text).join(' ')); // read once, not the whole talk again
  drawChips(); requestAnimationFrame(() => { if (!ui) return; if (ui.fold) { app.launchSaid(); if (now.step !== 'plan' && turned) ui.fold.scrollIntoView({ block: 'start' }); turned = false; } else ui.log.scrollTop = ui.log.scrollHeight; if (cmp && !ui.fold) ui.log.scrollTop -= Math.max(0, cmp.getBoundingClientRect().bottom - cmp.getBoundingClientRect().top - ui.log.clientHeight + 80); });
}
/** The next question, or the word that everything is there. */
function ask() {
  settle(now.plan);
  const f = now.step === 'plan' ? nextAsk(now.plan, picture || now.small, now.skipped) : '';
  now.asked = f;
  if (now.step === 'plan') add('kabto', f ? askOf(f) : T.complete);
}
/** The question for a field: some are asked another way for Flap. */
const askOf = (f) => (now.plan.pad === 'flap' && T.askFlap[f]) || T.ask[f];
const againOf = (k) => (now.plan.pad === 'flap' && T.againFlap[k]) || T.again[k];
/** A plan for the fee, pressed by the person: in the talk it is also the answer to the question. */
function pickPlan(id) {
  if (!usePlan(now.plan, id)) return;
  now.skipped.add(now.plan.pad === 'flap' ? 'split' : 'wallets'); if (offers) offers.plan = '';
  if (now.step === 'plan' && ['split', 'wallets'].includes(now.asked)) { add('you', T.flow.presets[id]); ask(); }
  keep(); draw();
}
/** A name the model offered, chosen by the person. */
function useIdea(idea) {
  now.plan.name = idea.name; if (idea.ticker) now.plan.ticker = idea.ticker; offers.ideas = [];
  add('you', T.idea(idea.name, idea.ticker)); ask(); keep(); draw();
}
function choosePad(id) {
  if (now.step === 'plan' && now.asked === 'pad') { send(PADS[id].name); return; }
  now.plan.pad = id; settle(now.plan); seeCompare = false; keep(); draw();
}
/** The three launchpads side by side, X Layer first: what traders pay, what the creator can receive and where it can go, what never changes, what it costs. */
function compare(inTalk) {
  const C = T.compare, x = PADS.xeno, top = Math.max(...Object.keys(x.taxes).map(Number));
  const facts = { xeno: { chain: x.chain, pay: C.xeno.pay(top), get: C.xeno.get(x.taxes[top], top), goes: C.xeno.goes(x.wallets, x.buyback), fixed: C.xeno.fixed, cost: C.xeno.cost },
    flap: { chain: PADS.flap.chain, pay: C.flap.pay(PADS.flap.tax), get: C.flap.get(PADS.flap.tax), goes: C.flap.goes, fixed: C.flap.fixed, cost: C.flap.cost }, pump: { chain: PADS.pump.chain, ...C.pump } };
  const cards = ORDER_PADS.map((id) => {
    const on = now.plan.pad === id, pick = button(C.choose(PADS[id].name), () => choosePad(id), on ? 'btn btn-main' : 'btn'); pick.setAttribute('aria-pressed', String(on));
    return el('section', { className: `launch-pad${on ? ' is-on' : ''}` }, el(inTalk ? 'h2' : 'h3', { textContent: PADS[id].name }), ...Object.keys(C.rows).map((k) => el('p', {}, el('span', { className: 'help', textContent: C.rows[k] }), el('span', { textContent: facts[id][k] }))), pick);
  });
  return el('div', { className: 'launch-compare', id: inTalk ? 'launch-compare' : 'launch-compare-form' }, el('p', { className: 'help', textContent: C.line }), el('div', { className: 'launch-pads' }, ...cards));
}
/** Where every 100 of fees goes, as bars. choose: with the plans to press. */
function flowPart(choose) {
  const p = now.plan, F = T.flow, rows = flow(p), at = planOf(p), box = el('section', { className: 'launch-flow' }, el('h3', { textContent: F.title }));
  if (choose) box.id = 'launch-flow';
  if (choose) { const g = el('div', { className: 'get-row', role: 'group' }); g.setAttribute('aria-label', F.plans); g.append(...Object.keys(PLANS[p.pad]).map((id) => { const b = button(F.presets[id], () => pickPlan(id), 'btn'); b.setAttribute('aria-pressed', String(at === id)); return b; })); box.append(g); }
  if (p.tax === '') box.append(el('p', { className: 'where', textContent: F.none }));
  if (rows.length) box.append(el('ul', { className: 'launch-bars' }, ...rows.map((r) => {
    const bar = el('span', {}); bar.style.width = `${r.part}%`;
    const line = F.lines[r.to], track = el('span', { className: 'launch-bar' }, bar); track.setAttribute('aria-hidden', 'true');
    return el('li', {}, el('span', { className: 'launch-bar-name', textContent: r.to === 'wallet' ? F.wallet(r.label) : F.names[r.to] }), el('span', { className: 'launch-bar-part', textContent: F.of(r.part) }), track, ...(line ? [el('span', { className: 'help', textContent: line })] : []));
  })));
  if (rows.length) box.append(el('p', { className: 'help', textContent: `${F[p.pad]} ${F.line}` }));
  return box;
}
function drawChips() {
  const chip = (text, act) => button(text, act, 'btn'), out = [], answer = (text) => chip(text, () => send(text)), f = now.asked;
  if (busy) { ui.chips.replaceChildren(); return; }
  if (now.step === 'live') out.push(...T.work.map(({ name, ask: a }) => chip(name, () => send(a))));
  else if (now.step === 'plan') {
    if (f === 'picture') out.push(chip(T.choose, choosePicture));
    if (offers?.id === now.id) {
      out.push(...offers.ideas.map((i) => chip(T.idea(i.name, i.ticker), () => useIdea(i))));
      if (offers.plan && PLANS[now.plan.pad]?.[offers.plan] !== undefined && now.plan.tax !== '0') out.push(chip(T.usePlan(T.flow.presets[offers.plan]), () => pickPlan(offers.plan)));
    }
    if (f === 'tax') out.push(...(now.plan.pad === 'flap' ? ['5', '3', '1', '0'] : ['3', '2', '1', '0']).map((t) => chip(t === '0' ? T.noTax : `${t}%`, () => send(`${t}%`))));
    if (f === 'dex') out.push(...PADS.flap.dexes.map((d) => answer(d)));
    if (f === 'split') out.push(...Object.keys(PLANS.flap).map((id) => chip(T.flow.presets[id], () => pickPlan(id))), chip(T.split.own, () => { now.skipped.add('split'); if (ui.fold) ui.fold.open = true; ui.side.querySelector('#launch-split-creator')?.focus(); ask(); keep(); draw(); }));
    if (f === 'opening') out.push(...['0', '1', '3', '5'].map((t) => answer(`${t}%`)));
    if (f === 'wallets') out.push(chip(T.keepAll, () => { now.skipped.add('wallets'); add('you', T.keepAll); ask(); keep(); draw(); }), chip(T.flow.presets.buildBurn, () => pickPlan('buildBurn')), chip(T.shareIt, () => { if (ui.fold) ui.fold.open = true; addWallet(); [...ui.side.querySelectorAll('.launch-wallet')].at(-1)?.querySelector('input').focus(); }));
    if (['website', 'x', 'telegram'].includes(f)) out.push(chip(T.skip, () => send('no')));
    if (!f) out.push(chip(T.check, check));
    if (ui.fold && now.talk.length <= 3) out.push(chip(T.inChat, () => app.notLaunch(now.id)));
  }
  ui.chips.replaceChildren(...out);
}

/** Is this the token? Not a wallet the person named or connected. While the plan is written, only an address or a link that stands alone. */
function tokenIn(text, pad) {
  const t = findToken(text, pad), same = (a) => a?.trim().toLowerCase() === t.address.toLowerCase();
  return !t || now.plan.wallets.some((w) => same(w.address)) || same(purse?.address) || (now.step === 'plan' && (now.asked === 'wallets' || /\s/.test(text.trim()))) ? null : t;
}
export async function send(raw) {
  const text = String(raw ?? '').trim();
  if (!text || busy) return;
  if (isSecret(text)) { toast(T.seed, true); ui.input.value = ''; return; } // it is not kept, and no model gets it
  ui.input.value = ''; ui.input.style.height = 'auto'; offers = null;
  const token = !now.token && text.length < 300 && tokenIn(text, now.plan.pad);
  if (token) { add('you', text); drawTalk(); return found(token); }
  if (now.token) return work(text);
  add('you', text);
  if (now.step === 'hand') { now.step = 'plan'; }
  keep(); // before the model: the person may leave while it answers
  const f = now.asked, mineNow = now;
  if (f && NO.test(text)) {
    if (['name', 'ticker', 'about', 'picture', 'pad', 'tax', 'dex'].includes(f)) add('kabto', T.needed); else now.skipped.add(f);
  } else if (store.getSettings().model && !keyMissing() && !['tax', 'opening', 'pad', 'dex'].some((k) => k === f && fit(k, text, now.plan.pad) && text.length < 12)) await byModel(text, f);
  else byHand(text, f);
  if (now !== mineNow) return;
  ask(); keep(); draw(); catchFocus(byFinger.matches ? null : ui.input);
}
/** Without a model: the message is the answer to the question. */
function byHand(text, f) {
  if (f === 'picture') { add('kabto', T.pictureHow); return; }
  if (!f || f === 'wallets' || f === 'split') { add('kabto', T.useForm); return; }
  let is = f === 'name' ? text.replace(/^(?:it(?:'s| is)|call it|the name is|name:)\s+/i, '') : text;
  if (f === 'name' && is.length > 40) is = ''; // a sentence, not a name: half of it would be wrong
  if (f === 'ticker' && /\s/.test(is)) is = /\$[\p{L}\p{N}]{2,10}(?![\p{L}\p{N}])/u.exec(is)?.[0] ?? '';
  const v = fit(f, is, now.plan.pad);
  if (v) now.plan[f] = v; else add('kabto', againOf(f) ?? T.useForm);
}
async function byModel(text, f) {
  const mineNow = now, before = { ...now.plan }; let raw = '';
  const failed = await stream([{ role: 'system', content: readPrompt(now.plan, f && askOf(f)) }, ...now.talk.slice(-9).map((m) => ({ role: m.who === 'you' ? 'user' : 'assistant', content: m.text.slice(0, 2000) }))], (t) => { raw += t; });
  if (now !== mineNow) return; // another launch is open
  const got = failed ? null : readAnswer(raw, now.plan.pad);
  if (failed) add('kabto', failed);
  if (failed === T.stopped || now.step !== 'plan') return;
  if (!got || (!Object.keys(got.fields).length && !got.say)) { byHand(text, f); return; }
  const said = fromPerson(got.fields, text, now.talk.filter((m) => m.who === 'you').map((m) => m.text).join('\n'));
  for (const [k, v] of Object.entries(said)) if (now.plan[k] === before[k]) now.plan[k] = v; // what the person changed in the form meanwhile stays
  if (promises(got.say)) add('kabto', T.modelPromise); else if (got.say) add('ai', got.say);
  offers = { id: now.id, ideas: got.ideas, plan: got.plan };
}
/** One answer of the model in use, piece by piece. Returns what went wrong, or ''. */
async function stream(messages, piece) {
  const { provider, baseUrl, model } = store.getSettings(), at = placeOf({ provider, baseUrl });
  const turned = messages.reduce((l, m) => { if (l.length > 1 && l.at(-1).role === m.role) l.at(-1).content += `\n${m.content}`; else if (!(l.length === 1 && m.role === 'assistant')) l.push({ ...m }); return l; }, []);
  const ctl = busy = new AbortController(); ui.stop.hidden = false; ui.go.hidden = true;
  const wait = el('div', { className: 'launch-msg is-ai is-wait', textContent: T.thinking }); ui.log.append(...(now.talk.at(-1).who === 'you' ? [bubble(now.talk.at(-1))] : []).filter(() => ui.log.childElementCount < now.talk.length), wait); ui.chips.replaceChildren(); ui.log.scrollTop = ui.log.scrollHeight;
  try {
    for await (const e of converse({ provider, baseUrl, key: store.getKey({ provider, baseUrl }), model, messages: turned, signal: ctl.signal, sampling: wayOf(store.getSettings()).sampling })) if (e.type === 'text') piece(e.text, wait);
    setConnection('ok'); setStarted(model); return '';
  } catch (e) { return isAbort(e) ? T.stopped : e instanceof LlmError ? explain({ kind: e.kind, where: at, until: e.until, at: e.at }) || e.message : T.failed; } finally { if (!busy || busy === ctl) { busy = null; ui.stop.hidden = true; ui.go.hidden = false; } }
}
async function work(text) {
  if (!ready(() => { ui.input.value = ''; work(text); })) { ui.input.value = text; return; }
  add('you', text); keep(); drawTalk();
  const mineNow = now; let said = '';
  const failed = await stream([{ role: 'system', content: workPrompt(now.plan, now.token, now.facts) }, ...now.talk.slice(-12).map((m) => ({ role: m.who === 'you' ? 'user' : 'assistant', content: m.text.slice(0, 4000) }))],
    (t, box) => { said += t; box.classList.remove('is-wait'); box.replaceChildren(render(said)); ui.log.scrollTop = ui.log.scrollHeight; });
  if (now !== mineNow) return;
  if (said.trim()) add('ai', said.trim()); if (failed) add('kabto', failed);
  if (strangeAddress(said, now.token, [...now.talk.filter((m) => m.who === 'you').map((m) => m.text), ...now.facts, now.plan.website].join('\n'))) add('kabto', T.wrongAddress);
  keep(); drawTalk(); catchFocus(byFinger.matches ? null : ui.input);
}

/* ---------- the picture ---------- */

function choosePicture() { const i = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif' }); i.onchange = () => takePicture(i.files[0]); i.click(); }
export async function takePicture(file) {
  if (!file) return;
  const mineNow = now;
  try {
    if (!isPicture(file) || file.size > 30e6) throw new FileError('picture');
    const from = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new FileError('picture'); });
    const side = Math.min(from.width, from.height), square = (n) => { const c = el('canvas', { width: n, height: n }), pen = c.getContext('2d'); pen.imageSmoothingQuality = 'high'; pen.drawImage(from, (from.width - side) / 2, (from.height - side) / 2, side, side, 0, 0, n, n); return c; };
    const blob = await new Promise((r) => { square(512).toBlob(r, 'image/png'); });
    if (now !== mineNow) return;
    const had = Boolean(picture || now.small);
    picture = { blob, url: square(128).toDataURL('image/png') }; now.small = square(96).toDataURL('image/webp', 0.8); from.close();
    if (!had && now.asked === 'picture') { add('kabto', T.pictureOk); ask(); }
    keep(); draw();
  } catch { toast(T.pictureBad, true); }
}

/* ---------- the form beside the talk ---------- */

/** The part beside the talk, drawn again. The focus stays where it was, and so does what is half typed. */
function drawSide() {
  const at = ui.side.scrollTop, had = ui.side.contains(document.activeElement) ? document.activeElement : null, half = had && typing === had ? [had.value, had.selectionStart, had.selectionEnd] : null; typing = null;
  const nameOf = (o) => o.id || o.getAttribute('aria-label') || o.textContent, name = had && nameOf(had);
  ui.side.replaceChildren(...(now.step === 'live' ? live() : now.step === 'hand' ? hand() : planForm())); ui.side.scrollTop = at;
  if (!had) return;
  const again = [...ui.side.querySelectorAll('input, select, textarea, button, a')].find((o) => o.localName === had.localName && nameOf(o) === name);
  if (again && half) { again.value = half[0]; again.setSelectionRange?.(half[1], half[2]); typing = again; }
  (again ?? ui.side.querySelector('h2')).focus({ preventScroll: true });
}
const face = () => (picture || now.small ? el('img', { className: 'launch-face', src: picture?.url ?? now.small, alt: '' }) : el('span', { className: 'launch-face' }));

function planForm() {
  const p = settle(now.plan), put = (k, input) => { input.id = `launch-${k}`; input.value = p[k]; input.onchange = () => { const v = fit(k, input.value, p.pad); if (isSecret(input.value)) { input.value = p[k]; toast(T.seed, true); return; } if (input.value.trim() && !v) { toast(againOf(k) ?? T.useForm, true); input.value = p[k]; return; } p[k] = v; input.value = v; if (k === 'pad') { settle(p); drawSide(); } if (now.asked === k && v) ask(); keep(); later(); }; return input; };
  const box = (k, most) => field(T.fields[k], put(k, el(k === 'about' ? 'textarea' : 'input', { maxLength: most, ...(k === 'about' ? { rows: 3 } : {}) })));
  const select = (k, options) => field(T.fields[k], put(k, el('select', {}, ...options.map(([value, textContent]) => el('option', { value, textContent })))));
  const out = [el('div', { className: 'launch-top' }, face(), el('div', {}, el('h2', { textContent: p.name || T.yours, tabIndex: -1 }), el('p', { className: 'where', textContent: p.ticker ? `$${p.ticker}` : T.noTicker })), button(picture || now.small ? T.change : T.choose, choosePicture, 'btn')),
    box('name', 32), box('ticker', 11), box('about', 500), select('pad', [['', T.chooseOne], ...ORDER_PADS.map((id) => [id, T.pads[id]])])];
  if (p.pad) out.push(el('p', { className: 'help', textContent: T.padLine[p.pad] }));
  if (!(now.asked === 'pad' && now.step === 'plan')) { // while the talk asks, the comparison stands there
    const more = el('details', { className: 'launch-more', open: seeCompare ?? !p.pad }, el('summary', { textContent: T.compare.title }), compare(false));
    more.firstChild.onclick = () => { seeCompare = !more.open; };
    out.push(more);
  }
  out.push(box('website', 300), box('x', 300), box('telegram', 300));
  if (p.pad === 'xeno') {
    out.push(select('pair', PADS.xeno.pairs.map((x) => [x, x])), select('tax', [['', T.chooseOne], ...Object.keys(PADS.xeno.taxes).map(Number).sort((a, b) => b - a).map((t) => [String(t), t ? T.taxLine(t, PADS.xeno.taxes[t]) : T.noTax])]), select('opening', [['', T.chooseOne], ...[0, 1, 2, 3, 4, 5].map((n) => [String(n), `${n}%`])]));
    if (p.tax !== '0' || p.wallets.length || p.buyback > 0) out.push(receivers(), flowPart(true));
  }
  if (p.pad === 'flap') {
    if (!PADS.flap.pairs.includes(p.pair)) p.pair = 'OKB';
    out.push(select('pair', PADS.flap.pairs.map((x) => [x, x])), select('dex', [['', T.chooseOne], ...PADS.flap.dexes.map((d) => [d, d])]), select('tax', [['', T.chooseOne], ...[10, 5, 3, 2, 1, 0].map((t) => [String(t), t ? T.flapTax(t) : T.noTax])]));
    if (p.tax !== '' && p.tax !== '0') out.push(shares(), flowPart(true));
  }
  const bad = troubles(p), gone = missing(p, picture || now.small);
  out.push(notices(bad), el('div', { className: 'get-row' }, button(T.check, check, 'btn btn-main')), gone.length ? el('p', { className: 'help', textContent: T.missing(gone.map((f) => T.fields[f]).join(', ')) }) : null);
  return out.filter(Boolean);
}
const notices = (list) => (list.length ? el('ul', { className: 'launch-notes' }, ...list.map((t) => el('li', { className: t.stop ? 'is-stop' : '', textContent: T.trouble[t.what](t.about) }))) : null);

/** Where a Flap tax goes: four whole percents that add up to 100. */
function shares() {
  const p = now.plan, sum = () => PADS.flap.split.reduce((n, k) => n + p.split[k], 0), left = el('p', { className: 'where', id: 'launch-split-sum', textContent: T.split.sum(sum()) });
  const cells = PADS.flap.split.map((k) => { const o = el('input', { id: `launch-split-${k}`, inputMode: 'numeric', maxLength: 3, value: String(p.split[k]) });
    o.onchange = () => { p.split = splitOf({ ...p.split, [k]: o.value }); o.value = String(p.split[k]); left.textContent = T.split.sum(sum()); now.skipped.add('split'); keep(); later(); };
    return field(T.split.names[k], o, T.split.lines[k]); });
  return el('fieldset', { className: 'launch-get' }, el('legend', { textContent: T.fields.split }), el('p', { className: 'help', textContent: T.split.line }), ...cells, left);
}
function addWallet() { if (now.plan.wallets.length >= PADS.xeno.wallets) { toast(T.trouble.many(PADS.xeno.wallets), true); return; } now.plan.wallets.push({ label: '', address: '', part: 0 }); now.skipped.add('wallets'); keep(); drawSide(); }
function receivers() {
  const p = now.plan, rows = p.wallets.map((w, i) => {
    const cell = (k, props) => { const o = el('input', { value: k === 'part' ? w.part || '' : w[k], ...props }); o.setAttribute('aria-label', `${T.wallet[k]} ${i + 1}`); o.placeholder = T.wallet[k]; o.onchange = () => { w[k] = k === 'part' ? Math.min(100, Math.max(0, Number(o.value.replace(',', '.')) || 0)) : o.value.trim();
      if (k === 'address' && (w.address.length > 42 || /\s/.test(w.address))) { w.address = ''; toast(T.trouble.address(w.label || i + 1), true); } // a key or a seed phrase, pasted here by mistake, is not kept
      keep(); later(); }; return o; };
    const drop = button('\u00d7', () => { p.wallets.splice(i, 1); keep(); drawSide(); }, 'icon-btn'); drop.setAttribute('aria-label', T.wallet.remove(i + 1));
    return el('div', { className: 'launch-wallet' }, cell('label', { maxLength: 40 }), cell('part', { inputMode: 'decimal', maxLength: 5, className: 'is-part' }), drop, cell('address', { maxLength: 60, spellcheck: false, autocapitalize: 'off', className: 'is-address' }));
  });
  const back = el('input', { id: 'launch-buyback', inputMode: 'numeric', maxLength: 3, value: p.buyback || '' }); back.onchange = () => { p.buyback = Math.min(100, Math.max(0, Math.round(Number(back.value) || 0))); now.skipped.add('wallets'); keep(); later(); };
  return el('fieldset', { className: 'launch-get' }, el('legend', { textContent: T.who }), el('p', { className: 'help', textContent: T.whoLine }), ...rows, el('div', { className: 'get-row' }, button(T.addWallet, addWallet, 'btn')), field(T.fields.buyback, back, T.buybackLine), el('p', { className: 'where', id: 'launch-mine', textContent: T.left(mine(p)) }));
}

function check() {
  const gone = missing(now.plan, picture || now.small), bad = troubles(now.plan).filter((t) => t.stop);
  if (gone.length || bad.length) { toast(gone.length ? T.missing(gone.map((f) => T.fields[f]).join(', ')) : T.trouble[bad[0].what](bad[0].about), true); return; }
  now.step = 'hand'; add('kabto', T.handSay(PADS[now.plan.pad].name)); keep(); draw(); ui.side.scrollIntoView({ block: 'nearest' }); ui.side.querySelector('h2')?.focus();
}

/* ---------- handed to the launchpad ---------- */

function hand() {
  const p = now.plan, pad = PADS[p.pad];
  const rows = sheet(p).map((row) => {
    let [k, value, part, label] = row;
    const name = k === 'wallet' ? T.walletRow(label || T.wallet.label, part) : k === 'split' ? T.split.names[part] : T.fields[k]; if (k === 'tax') value = p.tax === '0' ? T.noTax : p.pad === 'flap' ? T.flapTax(p.tax) : value;
    return el('div', { className: 'launch-row' }, el('div', {}, el('span', { className: 'help', textContent: name }), el('span', { className: 'launch-value', textContent: value })), ...(['pair', 'tax', 'opening', 'buyback', 'dex', 'split'].includes(k) ? [] : [button(T.copy, (e) => copy(value, e.currentTarget), 'btn')]));
  });
  const paste = el('input', { id: 'launch-address', spellcheck: false, autocapitalize: 'off', placeholder: p.pad === 'pump' ? T.pasteSol : '0x' });
  const got = () => { const t = tokenIn(paste.value, p.pad); if (!t) { toast(T.notAddress, true); return; } found(t); };
  paste.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); got(); } };
  const save = button(T.savePicture, () => { download(`${p.ticker.toLowerCase() || 'token'}.png`, picture.blob, 'image/png'); }, 'btn');
  return [el('div', { className: 'launch-top' }, face(), el('div', {}, el('h2', { textContent: T.ready, tabIndex: -1 }), el('p', { className: 'where', textContent: `${p.name}, $${p.ticker}` })), button(T.edit, () => { now.step = 'plan'; now.asked = ''; keep(); draw(); }, 'btn')),
    notices(troubles(p)),
    part(1, T.stepWallet, el('p', { className: 'where', textContent: T.walletLine[p.pad] }), walletBox(p.pad)),
    part(2, T.stepOpen(pad.name), el('p', { className: 'where', textContent: T.openLine(pad.name) }), ...rows, ...(flow(p).length ? [flowPart(false)] : []), el('div', { className: 'get-row' }, ...(picture ? [save] : [button(T.choose, choosePicture, 'btn')]), el('a', { className: 'btn btn-main', id: 'launch-go', href: pad.page, target: '_blank', rel: 'noopener noreferrer', textContent: T.openPad(pad.name) }), el('a', { href: pad.docs, target: '_blank', rel: 'noopener noreferrer', textContent: T.docs(pad.name) }))),
    part(3, T.stepSign, el('p', { className: 'where', textContent: T.signLine[p.pad] }), el('p', { className: 'where', textContent: T.forGood[p.pad] })),
    part(4, T.stepAddress, field(T.pasteLabel, paste, T.pasteHint), el('div', { className: 'get-row' }, button(T.show, got, 'btn btn-main')))].filter(Boolean);
}
const part = (n, title, ...kids) => el('section', { className: 'launch-step' }, el('h3', { textContent: `${n}. ${title}` }), ...kids);

function walletBox(pad) {
  const said = el('p', { className: 'where', id: 'launch-purse' }); said.setAttribute('role', 'status');
  const tell = () => { said.textContent = purse && purse.pad === pad ? purse.line : ''; };
  const go = button(T.connect, async () => {
    go.disabled = true; said.textContent = T.connecting;
    try {
      const address = pad === 'pump' ? await solanaAddress() : await (async () => { const w = await wallet(go, T.which); return w && walletAddress(w); })();
      if (!address) { said.textContent = pad === 'pump' ? T.noWalletSol : T.noWallet; return; }
      let line = T.connected(`${address.slice(0, 6)}...${address.slice(-4)}`);
      if (PADS[pad].evm) { const have = await balanceOf(address).catch(() => null); line += ` ${have === null ? T.balanceUnknown : have === 0n ? T.noOkb : T.haveOkb(okb(have))}`; }
      purse = { pad, address, line }; tell(); if ($('launch-purse')) $('launch-purse').textContent = said.textContent;
    } catch (e) { said.textContent = e?.code === 4001 ? T.refused : T.walletFailed; } finally { go.disabled = false; }
  }, 'btn');
  go.id = 'launch-connect'; tell();
  return el('div', {}, el('div', { className: 'get-row' }, go, el('a', { href: 'https://web3.okx.com/download', target: '_blank', rel: 'noopener noreferrer', textContent: T.getOkx })), said, el('p', { className: 'help', textContent: T.connectOnly }));
}

/* ---------- the token is there ---------- */

async function found(token) {
  now.token = token; now.step = 'live'; now.asked = ''; now.facts = [];
  add('kabto', T.foundSay); keep(); draw();
  if (PADS[token.pad].evm) await readChain();
}
async function readChain() {
  const mineNow = now, { address } = now.token;
  const mark = report = { state: 'reading' }; drawSide();
  try {
    const r = await (await import('./chain.js')).readToken(address, { rpcUrl: store.getSettings().rpcUrl });
    if (report !== mark) return; // another launch is open, or it is read again
    const same = !mineNow.plan.ticker || !r.symbol || r.symbol.toUpperCase() === mineNow.plan.ticker;
    let shown = r; // the facts for the model stay English
    if (LANG !== 'en') try { const x = await import('./report-words.js'); shown = x.reportIn(await x.reportLanguage(LANG), r); } catch (e) { console.error(e); }
    if (report !== mark) return;
    report = { state: 'read', r: shown, same };
    if (!mineNow.plan.name && r.name) mineNow.plan.name = fit('name', r.name);
    if (!mineNow.plan.ticker && r.symbol) mineNow.plan.ticker = fit('ticker', r.symbol);
    mineNow.facts = [r.supply ? `Supply: ${r.supply}` : '', ...r.checks.map((c) => `${c.title}: ${c.text}`)].filter(Boolean).slice(0, 14).map((f) => f.slice(0, 500));
    keep();
  } catch (e) { if (report !== mark) return; report = { state: 'bad', text: e?.name !== 'ChainError' ? T.chainFailed : LANG === 'en' ? e.message : W.token.rpcFailed }; }
  drawSide();
}
/** Who bought and who sold it in the last 24 hours, read on X Layer. Kept until another launch is opened. */
let trades = null;
async function readTrades() {
  const mineNow = now, mark = trades = { id: now.id, state: 'reading' }; drawSide();
  try {
    const { readFlows, tellFlows } = await import('./flows.js');
    const f = await readFlows(mineNow.token.address, 24, { rpcUrl: store.getSettings().rpcUrl });
    if (trades !== mark) return;
    const t = tellFlows(f); trades = { id: mineNow.id, state: 'read', t };
    mineNow.facts = [...mineNow.facts.filter((x) => !x.startsWith('Last 24 hours: ')), `Last 24 hours: ${[t.line, ...t.facts].join(' ')}`.slice(0, 700)]; keep();
  } catch (e) { if (trades !== mark) return; trades = { id: mineNow.id, state: 'bad', text: e?.name === 'ChainError' ? e.message : T.chainFailed }; }
  drawSide();
}
function tradesPart() {
  const r = trades, box = el('section', { className: 'launch-trades', id: 'launch-trades' }, el('h3', { textContent: T.flows.title }));
  box.setAttribute('aria-live', 'polite');
  if (r.state === 'reading') box.append(el('p', { className: 'where', textContent: T.flows.reading }));
  else if (r.state === 'bad') box.append(el('p', { className: 'where is-stop', textContent: r.text }));
  else box.append(el('p', { className: 'where', textContent: r.t.line }), ...r.t.facts.map((f) => el('p', { className: 'where', textContent: f })), ...(r.t.foot ? [el('p', { className: 'help', textContent: r.t.foot })] : []));
  return box;
}
function live() {
  const p = now.plan, t = now.token, r = report;
  const out = [el('div', { className: 'launch-top' }, face(), el('div', {}, el('h2', { textContent: p.name || T.yours, tabIndex: -1 }), el('p', { className: 'where', textContent: `${p.ticker ? `$${p.ticker}, ` : ''}${PADS[t.pad].chain}` })),
      button(T.edit, () => { now.token = null; now.facts = []; report = null; now.asked = ''; now.step = missing(p, picture || now.small).length ? 'plan' : 'hand'; if (now.step === 'plan') ask(); keep(); draw(); }, 'btn')),
    el('div', { className: 'launch-row' }, el('div', {}, el('span', { className: 'help', textContent: T.address }), el('code', { className: 'launch-value', textContent: t.address })), button(T.copy, (e) => copy(t.address, e.currentTarget), 'btn')),
    el('div', { className: 'get-row' }, el('a', { className: 'btn', href: tokenPage(t.pad, t.address), target: '_blank', rel: 'noopener noreferrer', textContent: t.pad === 'pump' ? T.onPump : T.onExplorer }), ...(PADS[t.pad].evm ? [button(T.readAgain, readChain, 'btn'), button(T.flows.ask, readTrades, 'btn')] : []))];
  if (t.pad === 'flap' && !flapLike(t.address)) out.push(notices([{ stop: false, what: 'flapEnd' }]));
  if (trades?.id === now.id) out.push(tradesPart());
  if (t.pad === 'pump') out.push(el('p', { className: 'where', textContent: T.solanaOnly }));
  else if (!r) out.push(el('p', { className: 'where', textContent: T.notRead }));
  else if (r.state === 'reading') out.push(el('p', { className: 'where', textContent: T.reading }));
  else if (r.state === 'bad') out.push(el('p', { className: 'where is-stop', textContent: r.text }));
  else {
    if (!r.same) out.push(notices([{ stop: true, what: 'other', about: r.r.symbol }]));
    out.push(el('h3', { textContent: T.chainSays }), el('dl', { className: 'launch-facts' }, ...r.r.checks.map((c) => el('div', { className: `is-${c.state}` }, el('dt', { textContent: c.title }), el('dd', { textContent: c.text })))), el('p', { className: 'help', textContent: T.notAudit }));
  }
  out.push(el('h3', { textContent: T.tell }), el('p', { className: 'where', textContent: T.tellLine }), el('div', { className: 'get-row' }, button(T.sealIt, () => app.seal(new File([`${p.name} ($${p.ticker})\n${PADS[t.pad].chain}\n${t.address}\n`], `${(p.ticker || 'token').toLowerCase()}-address.txt`, { type: 'text/plain' }), 'text', ''), 'btn')));
  return out;
}
