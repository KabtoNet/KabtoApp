// create-view.js: the page Create. One box, one button. What it costs and who gets the sentence stand above the button, before
// anything is sent. The work is in create.js. What is made stays on this page until the tab is closed: Save keeps it.
import * as store from './store.js';
import { CreateError, MODELS, MOST, PROVIDERS, create, kindOf } from './create.js';
import { provider } from './providers.js';
import { W } from './words.js';
import { $, button, catchFocus, download, el, field, isAbort, say, toast } from './ui.js';

const T = W.create;
const HF = { provider: 'huggingface', baseUrl: provider('huggingface').base };
const KEEP = 6;
const made = []; // {node, url}: the newest first
let ui = null, busy = null;

const link = (textContent, href) => el('a', { href, target: '_blank', rel: 'noopener noreferrer', textContent });
const who = Object.values(PROVIDERS).join(' or ');
const model = () => MODELS.find((m) => m.id === ui.pick.value);

export function drawCreate() {
  if (!ui) build();
  ui.token.hidden = !!store.getKey(HF);
}

function build() {
  const input = el('textarea', { id: 'create-input', rows: 3, maxLength: MOST, placeholder: T.example });
  const pick = el('select', { id: 'create-model' }, ...['picture', 'video'].map((k) => el('optgroup', { label: T.kinds[k] }, ...MODELS.filter((m) => m.kind === k).map((m) => el('option', { value: m.id, textContent: `${m.name}, ${m.by}` })))));
  const key = el('input', { type: 'password', id: 'create-key', autocomplete: 'off', spellcheck: false });
  const token = el('div', {}, field(T.key, key, T.keyHint), el('p', { className: 'help links' }, link(T.keyPage, 'https://huggingface.co/settings/tokens')));
  const facts = el('dl', { className: 'facts', id: 'create-facts' });
  const go = el('button', { type: 'submit', className: 'btn btn-main', id: 'create-go' }), stop = button(T.stop, () => busy?.abort(), 'btn');
  const status = el('p', { className: 'get-status', id: 'create-status' }), more = el('p', { className: 'help links' }), out = el('div', { id: 'create-out' });
  stop.hidden = true;
  status.setAttribute('role', 'status');
  const form = el('form', { className: 'create-form' }, field(T.say, input), field(T.model, pick), token, facts, el('div', { className: 'get-row' }, go, stop, status), more);
  let chosen = false; // by the person: then the words do not change it any more
  const draw = () => {
    const m = model(), fact = (k, ...v) => el('div', {}, el('dt', { textContent: k }), el('dd', {}, ...v));
    go.textContent = T.go[m.kind];
    facts.replaceChildren(fact(T.costs, `${T.costLine(who)} `, link(T.costPage, 'https://huggingface.co/docs/inference-providers/pricing')), fact(T.sees, T.seesLine(who)), fact(T.license, m.license ? `${m.license}. ` : `${T.ownLicense} `, link(T.page, `https://huggingface.co/${m.id}`)));
  };
  input.oninput = () => { if (chosen) return; const first = MODELS.find((m) => m.kind === kindOf(input.value)); if (pick.value !== first.id) { pick.value = first.id; draw(); } };
  pick.onchange = () => { chosen = true; draw(); };
  input.onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.requestSubmit(); } };
  form.onsubmit = (e) => { e.preventDefault(); run(); };
  ui = { input, pick, key, token, go, stop, status, more, out };
  draw();
  $('view-create').replaceChildren(el('div', { className: 'page' }, el('h1', { tabIndex: -1, textContent: T.title }), el('p', { className: 'page-line', textContent: T.line }), form, out, el('p', { className: 'help', textContent: T.note })));
}

function tell(text, bad = false) { ui.status.dataset.state = bad ? 'error' : ''; ui.status.textContent = text; }

async function run() {
  if (busy) return;
  const text = ui.input.value.trim(), m = model(), typed = ui.key.value.trim();
  ui.more.replaceChildren();
  if (!text) { tell(T.empty, true); toast(T.empty, true); ui.input.focus(); return; } // the line under the button can be out of sight
  if (!store.getKey(HF)) {
    if (!/^hf_[\w-]{8,}$/.test(typed)) { const why = typed ? T.badKey : T.noKey; tell(why, true); toast(why, true); ui.key.focus(); return; }
    store.setKey(typed, HF);
    ui.key.value = '';
    ui.token.hidden = true;
  }
  const mine = busy = new AbortController(), at = Date.now();
  let now = { part: 'who' };
  const draw = () => tell(T.parts[now.part](now.by, Math.round((Date.now() - at) / 1000))), tick = setInterval(draw, 1000);
  ui.go.disabled = true;
  ui.stop.hidden = false;
  ui.status.setAttribute('aria-live', 'off'); // a number that counts is not read aloud
  say(T.begun);
  draw();
  try {
    const { blob, by } = await create(m, text, { key: store.getKey(HF), signal: mine.signal, told(p) { now = p; draw(); } });
    await show(blob, m, text, by);
    tell(T.done(m.name, by));
  } catch (e) {
    if (isAbort(e)) tell(now.part === 'who' ? T.stoppedEarly : T.stopped);
    else {
      const known = e instanceof CreateError;
      if (!known) console.error(e);
      tell(`${T.errors[e.kind] ?? T.errors.bad}${known && e.detail ? ` ${T.said(e.detail)}` : ''}`, true);
      if (e.kind === 'auth') { store.setKey('', HF); ui.token.hidden = false; ui.key.focus(); }
      if (e.kind === 'credit') ui.more.append(link(T.billing, 'https://huggingface.co/settings/billing'));
      if (known && e.url) ui.more.append(link(T.open, e.url));
    }
  }
  clearInterval(tick);
  say(ui.status.textContent);
  ui.status.setAttribute('aria-live', 'polite');
  busy = null;
  ui.go.disabled = false;
  ui.stop.hidden = true;
  catchFocus(ui.go);
}

const dataUrl = (blob) => new Promise((yes, no) => { const r = new FileReader(); r.onload = () => yes(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); }); // the rules of the page allow pictures only like this
async function show(blob, m, text, by) {
  const video = blob.type.startsWith('video/'), url = video ? URL.createObjectURL(blob) : '';
  const view = video ? el('video', { src: url, controls: true, loop: true, playsInline: true }) : el('img', { src: await dataUrl(blob), alt: text });
  if (video) view.setAttribute('aria-label', text);
  const name = `${text.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 50) || 'kabto'}.${blob.type.split('/')[1].replace('jpeg', 'jpg')}`;
  const node = el('figure', { className: 'made' }, view, el('figcaption', { textContent: `${text} (${T.madeBy(m.name, by)})` }), el('div', { className: 'get-row' }, button(T.save, () => { download(name, blob, blob.type); toast(T.saved); }, 'btn')));
  ui.out.prepend(node);
  made.unshift({ node, url });
  for (const old of made.splice(KEEP)) { old.node.remove(); if (old.url) URL.revokeObjectURL(old.url); } // a tab does not hold films without end
}
