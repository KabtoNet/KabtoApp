// worked.js: the one quiet line above an answer. While something works it says what, with a clock. Afterwards it is
// "Worked for 12 s" and opens to the list of steps. The chat and the Agent both use it.
//
// A record is kept with the message, as plain data: {ms, tokens?, about?, stopped?, steps: [{k, ms, name?, n?}]}.
// k: 'start' 'think' 'write' 'library' 'files' 'connect' 'tool' 'ask'. The time of 'ask' belongs to the person: it is not in `ms`.
// The steps 'tool' stand in the order of the tool messages, so nothing about a call is kept twice.
import { callCard } from './extensions-view.js';
import { W } from './words.js';
import { el } from './ui.js';

const S = W.work;
const SHORT = 2000;                                          // an answer without steps has to take this long to be worth a line
const QUIET = { think: 50, write: 50, connect: 300, start: 300 }; // shorter ones are not listed
const REAL = (s) => !['think', 'write', 'start'].includes(s.k);

/** Starts the clock. now(k, more) says what happens from here on; end() stops it and gives the record, or null when there is nothing to tell. */
export function startWork() {
  const steps = [];
  let at = null, from = 0, tokens = 0, about = false, over = false;
  const line = el('span', { className: 'call-line' }), clock = el('span', { className: 'work-time' });
  clock.setAttribute('aria-hidden', 'true');
  const node = el('div', { className: 'call-row work is-live' }, line, clock);
  const close = () => { if (at) at.ms += performance.now() - from; from = performance.now(); };
  const ms = () => steps.reduce((n, s) => n + (s.k === 'ask' ? 0 : s.ms), 0) + (at && at.k !== 'ask' && !over ? performance.now() - from : 0);
  const tick = () => { clock.textContent = S.time(ms(), true); };
  const timer = setInterval(() => { if (node.isConnected) tick(); }, 500);
  return {
    node, ms,
    now(k, { text, ...more } = {}) {
      if (over) return;
      if (at?.k !== k || k === 'tool' || k === 'ask') { close(); at = { k, ms: 0, ...more }; steps.push(at); }
      line.textContent = text ?? S.now[k];
      tick();
    },
    text(t) { if (!over) line.textContent = t; },
    note(more) { if (at) Object.assign(at, more); }, // what is known only when the step is over
    count(n, guessed) { tokens += n; about ||= guessed; },
    end({ stopped = false } = {}) {
      if (over) return null;
      close();
      over = true;
      clearInterval(timer);
      const total = Math.round(ms()), listed = steps.filter((s) => s.ms >= (QUIET[s.k] ?? 0)).map((s) => ({ ...s, ms: Math.round(s.ms) }));
      if (!steps.some(REAL) && total < SHORT) return null;
      return { ms: total, ...(tokens ? { tokens, about } : {}), ...(stopped ? { stopped: true } : {}), steps: listed };
    },
  };
}

/** The folded line. calls: the tool messages of this answer, in their order. */
export function workLine(work, calls = []) {
  let n = 0;
  const rows = work.steps.map((s) => {
    const time = el('span', { className: 'work-time', textContent: s.k === 'ask' ? S.notCounted(S.time(s.ms)) : S.time(s.ms) });
    const m = s.k === 'tool' ? calls[n++] : null;
    return el('li', {}, m ? callCard({ ...m, images: null }, false) : el('span', { className: 'work-step', textContent: stepText(s) }), time);
  });
  return el('details', { className: 'call-row work' }, el('summary', {}, el('span', { className: 'call-line', textContent: (work.stopped ? S.stopped : S.done)(S.total(work.ms)) })),
    el('div', { className: 'work-body' }, rows.length ? el('ol', {}, ...rows) : null, work.tokens ? el('p', { className: 'help', textContent: S.tokens(work.tokens, work.about) }) : null));
}

const stepText = (s) => (s.k === 'library' ? S.library(s.name, s.n) : s.k === 'files' ? S.files(s.n) : s.k === 'tool' ? S.tool(s.name) : S.did[s.k] ?? s.k);

/** The same as text, for a saved chat. */
export function workText(work, calls = []) {
  let n = 0;
  const said = work.steps.filter((s) => REAL(s) && s.k !== 'connect').map((s) => {
    const m = s.k === 'tool' ? calls[n++] : null;
    return m ? S.call(m.call?.builtIn ? m.call.extension : [m.call?.tool || m.name, m.call?.host].filter(Boolean).join(', '), m.state === 'denied' ? 'denied' : m.isError ? 'failed' : '') : stepText(s);
  });
  return [(work.stopped ? S.stopped : S.done)(S.total(work.ms)), said.join('; ')].filter(Boolean).join(': ');
}
