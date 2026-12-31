// repeat-view.js: ask a model one question so that others can check the answer, and check such an answer by asking the model again.
// repeat.js holds the record, browser.js runs the model. Nothing here is loaded before somebody wants it.
import { BROWSER_MODELS, cached, load, repeat, support } from './browser.js';
import { ASK_MOST, ENGINE, WRITE_MOST, canRepeat, compareRun, modelOf, tidyAsk, unseen, writeAnswer } from './repeat.js';
import { showText } from './seal-list.js';
import { W } from './words.js';
import { button, el, field, isAbort, openSheet, say, toast } from './ui.js';

const T = W.repeat, B = W.connect.browser;
const list = () => BROWSER_MODELS.filter(canRepeat).sort((a, b) => a.sizeMB - b.sizeMB);

/** Downloads the model when it is not here, starts it and asks. told: a line of text. stream: the answer while it comes. */
async function runIt(model, ask, most, { told, stream, signal }) {
  let seen = '';
  told.textContent = T.starting;
  await load(model.id, { signal, onProgress: ({ phase, loaded, total }) => { told.textContent = phase === 'start' || !total ? T.starting : B.downloading(loaded, total); } });
  told.textContent = T.answering;
  return repeat(model.id, { ask, most, signal, onText: (t) => { seen += t; stream.textContent = showText(seen); } });
}
const wrong = (e) => (isAbort(e) ? T.stopped : e?.message || W.errors.unknown);
const needs = async (model) => (await cached(model.id) ? T.here : T.download(model.name, model.sizeMB));

/** The question and the answer of a record, as anybody can read them. Letters that hide are written out. The whole name of the model: anybody can call theirs "SmolLM2". */
export const answerText = (r) => el('div', { className: 'repeat-text' },
  el('p', { className: 'label', textContent: T.asked }), el('p', { dir: 'auto', textContent: showText(r.ask) }), unseen(r.ask) ? el('p', { className: 'where', textContent: T.hidden(unseen(r.ask)) }) : null,
  el('p', { className: 'label', textContent: T.said(r.model) }), el('p', { dir: 'auto', textContent: showText(r.answer) }),
  r.end === 'length' ? el('p', { className: 'where', textContent: T.cut }) : null);

/** One question to a model. give(record): the person wants to seal it. */
export function askSheet(first = '', give = () => {}) {
  const ctl = new AbortController(); let ctl2 = null;
  return openSheet({ title: T.title, line: T.line, body: (box) => {
    const ask = el('textarea', { id: 'repeat-ask', rows: 3, maxLength: ASK_MOST, value: first.slice(0, ASK_MOST).replace(/\p{Cs}/gu, '') }), which = el('select', { id: 'repeat-model' }, ...list().map((m) => el('option', { value: m.id, textContent: m.name })));
    const size = el('p', { className: 'help', id: 'repeat-size' }), told = el('p', { className: 'part-line' }), stream = el('p', { className: 'repeat-stream', dir: 'auto' }), out = el('div', { id: 'repeat-out' });
    const go = el('button', { type: 'submit', className: 'btn btn-main', textContent: T.go }), stop = button(T.stop, () => ctl2?.abort(), 'btn');
    told.setAttribute('role', 'status'); stop.hidden = true;
    const model = () => BROWSER_MODELS.find((m) => m.id === which.value), tell = async () => { const m = model(), text = await needs(m); if (m === model()) size.textContent = text; };
    let chose = false; which.onchange = () => { chose = true; tell(); }; tell();
    // One that is here already needs no download.
    Promise.all(list().map(async (m) => ((await cached(m.id)) ? m.id : ''))).then((ids) => { const id = ids.find(Boolean); if (id && !chose) { which.value = id; tell(); } });
    const form = el('form', {}, field(T.ask, ask, T.askHint), field(T.model, which), size, el('div', { className: 'get-row' }, go, stop));
    form.onsubmit = async (e) => {
      e.preventDefault(); const question = tidyAsk(ask.value), m = model();
      if (!question) { ask.focus(); return; }
      ctl2 = new AbortController(); const signal = AbortSignal.any([ctl.signal, ctl2.signal]);
      go.disabled = ask.disabled = which.disabled = true; stop.hidden = false; stream.textContent = ''; out.replaceChildren(told, stream);
      try {
        const run = await runIt(m, question, WRITE_MOST, { told, stream, signal }), record = writeAnswer({ model: m, ask: question, run });
        out.replaceChildren(answerText(JSON.parse(record)), el('p', { className: 'part-line', textContent: T.readyLine }), el('div', { className: 'get-row' }, button(T.seal, () => { box.close(); give(record); }, 'btn btn-main')));
        say(T.readyLine); out.querySelector('button').focus();
      } catch (err) { if (!isAbort(err)) console.error(err); told.textContent = err?.message === 'answer' ? T.odd : wrong(err); told.classList.toggle('is-error', !isAbort(err)); }
      go.disabled = ask.disabled = which.disabled = false; stop.hidden = true; tell();
    };
    return el('div', {}, form, out);
  }, focus: () => document.getElementById('repeat-ask') }).finally(() => ctl.abort());
}

/** Under the check of the seal: the same model gets the same question here. r: from readAnswer(). */
export function checkAgain(r) {
  const box = el('section', { className: 'part', id: 'repeat-check' }, el('h2', { textContent: T.checkTitle }), el('p', { className: 'part-line', textContent: T.checkLine })), model = modelOf(r, BROWSER_MODELS);
  if (!model) { box.append(el('p', { className: 'where', textContent: T.unknown })); return box; }
  const size = el('p', { className: 'help' }), told = el('p', { className: 'part-line' }), stream = el('p', { className: 'repeat-stream', dir: 'auto' }), out = el('div', { id: 'repeat-result' });
  let ctl = null;
  told.setAttribute('role', 'status');
  const stop = button(T.stop, () => ctl?.abort(), 'btn'), go = button(T.again, async () => {
    ctl = new AbortController(); go.disabled = true; stop.hidden = false; stream.textContent = ''; told.classList.remove('is-error'); out.replaceChildren(told, stream);
    try {
      const run = await runIt(model, r.ask, r.most, { told, stream, signal: ctl.signal }), c = compareRun(r, run), good = c.state === 'same';
      const card = el('div', { className: 'seal-card', tabIndex: -1 }, el('h3', { textContent: T.result[c.state] }), el('p', { className: 'part-line', textContent: good ? T.sameLine(r.tokens) : c.state === 'words' ? T.wordsLine : T.otherLine(c.at + 1) }), c.state === 'other' ? el('blockquote', { className: 'sealed-words', dir: 'auto', textContent: showText(run.answer) }) : null,
        el('details', { className: 'seal-names' }, el('summary', { textContent: T.numbers }), el('p', { className: 'step-hash' }, `${T.inRecord} `, el('code', { textContent: r.numbers })), el('p', { className: 'step-hash' }, `${T.onDevice} `, el('code', { textContent: run.numbers }))), el('p', { className: 'help', textContent: T.limit }));
      card.dataset.state = good ? 'ok' : 'bad'; out.replaceChildren(card); card.focus({ preventScroll: true }); card.scrollIntoView({ block: 'nearest' });
    } catch (e) { if (!isAbort(e)) console.error(e); told.textContent = wrong(e); told.classList.toggle('is-error', !isAbort(e)); }
    go.disabled = false; stop.hidden = true; needs(model).then((t) => { size.textContent = t; });
  }, 'btn btn-main');
  stop.hidden = true;
  box.append(...(r.engine === ENGINE ? [] : [el('p', { className: 'where', textContent: T.engine })]), el('div', { className: 'get-row' }, go, stop), size, out);
  needs(model).then((t) => { size.textContent = t; });
  support().then((s) => { if (!s.ok) { go.disabled = true; size.textContent = s.reason; } }).catch(() => toast(W.errors.unknown, true));
  return box;
}
