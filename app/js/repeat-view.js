// repeat-view.js: ask a model one question so that others can check the answer, and check such an answer by asking the model again.
// repeat.js holds the record, browser.js runs the model. Nothing here is loaded before somebody wants it.
import { BROWSER_MODELS, cached, load, repeat, support } from './browser.js';
import { ASK_MOST, ENGINE, WRITE_MOST, canRepeat, compareRun, modelOf, tidyAsk, writeAnswer } from './repeat.js';
import { answerSteps, answerText } from './seal-check.js';
import { showText } from './seal-list.js';
import { W } from './words.js';
import { button, el, field, isAbort, openSheet, say, toast } from './ui.js';

const T = W.repeat, B = W.connect.browser;
const list = () => BROWSER_MODELS.filter(canRepeat).sort((a, b) => a.sizeMB - b.sizeMB);

/** What happens while a model is fetched and answers: a line, a bar and the words as they come. Only the steps are read aloud, not every number. */
function live() {
  const told = el('p', { className: 'part-line repeat-told' }), bar = el('progress', { hidden: true, max: 1 }), stream = el('p', { className: 'repeat-stream', dir: 'auto' });
  let last = ''; bar.setAttribute('aria-label', T.starting);
  const step = (text, name = text) => { told.textContent = text; if (name !== last) { last = name; say(name); } };
  return { node: el('div', { className: 'repeat-live' }, told, bar, stream), step, bar, stream,
    end(text, bad) { bar.hidden = true; stream.textContent = ''; told.textContent = text; told.classList.toggle('is-error', bad); say(text); } };
}
/** Downloads the model when it is not here, starts it and asks. */
async function runIt(model, ask, most, { step, bar, stream }, signal) {
  let seen = '';
  step(T.starting);
  await load(model.id, { signal, onProgress: ({ phase, loaded, total }) => {
    bar.hidden = phase === 'start' || !total; if (!bar.hidden) bar.value = loaded / total;
    if (bar.hidden) step(T.starting); else if (phase === 'check') step(T.checking); else step(T.getting(B.downloading(loaded, total)), T.getting(''));
  } });
  bar.hidden = true; step(T.answering);
  return repeat(model.id, { ask, most, signal, onText: (t) => { seen += t; stream.textContent = showText(seen); } });
}
const wrong = (e, stopped) => (isAbort(e) ? stopped : e?.message || W.errors.unknown);
const needs = async (model) => (await cached(model.id) ? T.here : T.download(model.name, model.sizeMB));

/** One question to a model. give(record): the person wants to seal it. */
export function askSheet(first = '', give = () => {}) {
  const ctl = new AbortController(); let ctl2 = null;
  return openSheet({ title: T.title, line: T.line, className: 'sheet repeat-sheet', body: (box) => {
    const ask = el('textarea', { id: 'repeat-ask', rows: 3, maxLength: ASK_MOST, value: first.slice(0, ASK_MOST).replace(/\p{Cs}/gu, '') }), which = el('select', { id: 'repeat-model' }, ...list().map((m) => el('option', { value: m.id, textContent: m.name })));
    const size = el('p', { className: 'help', id: 'repeat-size' }), out = el('div', { id: 'repeat-out' }), top = el('div', {}, answerSteps(1));
    const go = el('button', { type: 'submit', className: 'btn btn-main', textContent: T.go }), stop = button(T.stop, () => ctl2?.abort(), 'btn');
    stop.hidden = true;
    let able = true;
    const model = () => BROWSER_MODELS.find((m) => m.id === which.value), tell = async () => { const m = model(), text = await needs(m); if (able && m === model()) size.textContent = text; };
    support().then((s) => { if (!s.ok) { able = false; go.disabled = true; size.textContent = s.reason; } }).catch(() => toast(W.errors.unknown, true));
    let chose = false; which.onchange = () => { chose = true; tell(); }; tell();
    // One that is here already needs no download.
    Promise.all(list().map(async (m) => ((await cached(m.id)) ? m.id : ''))).then((ids) => { const id = ids.find(Boolean); if (id && !chose) { which.value = id; tell(); } });
    const form = el('form', {}, field(T.ask, ask, T.askHint), field(T.model, which), size, el('div', { className: 'get-row' }, go, stop));
    form.onsubmit = async (e) => {
      e.preventDefault(); const question = tidyAsk(ask.value), m = model();
      if (!question) { ask.focus(); return; }
      ctl2 = new AbortController(); chose = true; const signal = AbortSignal.any([ctl.signal, ctl2.signal]), now = live();
      go.disabled = ask.disabled = which.disabled = true; stop.hidden = false; stop.focus(); out.replaceChildren(now.node); now.node.scrollIntoView({ block: 'nearest' });
      let done = false;
      try {
        const run = await runIt(m, question, WRITE_MOST, now, signal), record = writeAnswer({ model: m, ask: question, run }), seal = button(T.seal, () => { box.close(); give(record); }, 'btn btn-main');
        out.replaceChildren(answerText(JSON.parse(record)), el('p', { className: 'part-line', textContent: T.readyLine }), el('div', { className: 'get-row' }, seal, button(T.other, () => { out.replaceChildren(); form.hidden = false; top.replaceChildren(answerSteps(1)); ask.focus(); ask.select(); }, 'btn')));
        done = form.hidden = true; top.replaceChildren(answerSteps(2)); say(`${T.ready}. ${T.readyLine}`); seal.focus();
      } catch (err) { if (!isAbort(err)) console.error(err); now.end(err?.message === 'answer' ? T.odd : wrong(err, T.stopped), !isAbort(err)); }
      go.disabled = ask.disabled = which.disabled = false; stop.hidden = true; if (!done && box.open) go.focus(); tell();
    };
    return el('div', {}, top, form, out);
  }, focus: () => document.getElementById('repeat-ask') }).finally(() => ctl.abort());
}

/** Under the check of the seal: the same model gets the same question here. r: from readAnswer(). */
export function checkAgain(r) {
  const box = el('section', { className: 'part', id: 'repeat-check' }, el('h2', { textContent: T.checkTitle })), model = modelOf(r, BROWSER_MODELS);
  box.append(el('p', { className: 'part-line', textContent: model ? T.checkLine : T.unknown }));
  if (!model) return box;
  const size = el('p', { className: 'help' }), out = el('div', { id: 'repeat-result' });
  let ctl = null;
  const stop = button(T.stop, () => ctl?.abort(), 'btn'), go = button(T.again, async () => {
    const now = live(); ctl = new AbortController(); go.disabled = true; stop.hidden = false; stop.focus(); out.replaceChildren(now.node);
    try {
      const run = await runIt(model, r.ask, r.most, now, ctl.signal), c = compareRun(r, run), good = c.state === 'same';
      const card = el('div', { className: 'seal-card', tabIndex: -1 }, el('h3', { textContent: T.result[c.state] }), el('p', { className: 'part-line', textContent: good ? T.sameLine(r.tokens) : c.state === 'words' ? T.wordsLine : T.otherLine(c.at + 1) }), c.state === 'other' ? el('blockquote', { className: 'sealed-words repeat-here', dir: 'auto', textContent: showText(run.answer) }) : null,
        el('details', { className: 'seal-names' }, el('summary', { textContent: T.numbers }), el('p', { className: 'step-hash' }, `${T.inRecord} `, el('code', { textContent: r.numbers })), el('p', { className: 'step-hash' }, `${T.onDevice} `, el('code', { textContent: run.numbers }))));
      card.dataset.state = good ? 'ok' : 'bad'; out.replaceChildren(card); card.focus({ preventScroll: true }); card.scrollIntoView({ block: 'nearest' });
    } catch (e) { if (!isAbort(e)) console.error(e); now.end(wrong(e, T.checkStopped), !isAbort(e)); }
    const lost = document.activeElement === stop; go.disabled = false; stop.hidden = true; if (lost) go.focus(); needs(model).then((t) => { size.textContent = t; });
  }, 'btn btn-main');
  stop.hidden = true;
  box.append(...(r.engine === ENGINE ? [] : [el('p', { className: 'where', textContent: T.engine })]), size, el('div', { className: 'get-row' }, go, stop), out);
  needs(model).then((t) => { size.textContent = t; });
  support().then((s) => { if (!s.ok) { go.disabled = true; size.textContent = s.reason; } }).catch(() => toast(W.errors.unknown, true));
  return box;
}
