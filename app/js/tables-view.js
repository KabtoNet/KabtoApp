// tables-view.js: the card above an answer with what Kabto worked out on a table: the numbers, and the rows they come from.
// The result comes from tables.js. Names and cells are text from a file and only enter as text.
import { W } from './words.js';
import { el } from './ui.js';

const T = W.tables;
// 1234567.50 -> 1,234,567.50. A date, a number of a row and a word stay as they are.
const grouped = (t) => t.replace(/^(-?[$¥]?)(\d{4,})(?=\.|%| |$)/, (_, a, n) => a + n.replace(/\B(?=(\d{3})+$)/g, ','));

function grid(head, rows, numbers = () => false, label = '') {
  const cell = (tag, text, i, more) => el(tag, { textContent: text, className: numbers(i) ? 'is-number' : '', ...more });
  const box = el('div', { className: 'table-scroll', tabIndex: 0 }, el('table', {}, el('thead', {}, el('tr', {}, ...head.map((h, i) => cell('th', h, i, { scope: 'col' })))),
    el('tbody', {}, ...rows.map((r) => el('tr', {}, ...r.map((c, i) => cell('td', c, i)))))));
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', label);
  return box;
}

/** R: the result of calculate() in tables.js, as it is kept with the answer. */
export function tableCard(R) {
  const w = R.what, one = R.rows.length === 1 && !w.by && !R.rows[0][0], dated = w.period || '';
  const title = T.title(T.op[w.op], w.op === 'count' ? '' : w.column, w.by, dated && T.period[dated]);
  const under = [T.from(R.file), w.where.length && T.where(w.where.map((x) => `${x.column} ${T.is[x.is] ?? x.is} ${x.value}`).join(', ')), w.top && T.top(w.top, w.order === 'asc')].filter(Boolean).join(' ');
  const rows = R.rows.map(([l, v, n]) => [l || T.empty, grouped(v), n]);
  const left = R.skipped.map((s) => T.why[s.why](s.n, s.rows, s.eg));
  const used = el('details', { className: 'call-row' }, el('summary', {}, el('span', { className: 'call-line', textContent: T.used(R.used, R.all) })),
    el('div', { className: 'row-body' }, el('p', { className: 'help', textContent: [T.rows(R.rowList), R.out && T.out(R.out)].filter(Boolean).join(' ') }),
      R.sample?.rows.length ? grid([T.row, ...R.sample.head], R.sample.rows, undefined, T.used(R.used, R.all)) : null,
      R.sample && R.sample.rows.length < R.used ? el('p', { className: 'help', textContent: T.first(R.sample.rows.length) }) : null));
  return el('section', { className: 'table-card' }, el('p', { className: 'label', textContent: T.computed }), el('h3', { textContent: title }), el('p', { className: 'help', textContent: under }),
    one ? el('p', { className: 'table-one', textContent: grouped(R.rows[0][1]) }) : grid([w.by || '', T.op[w.op], T.rowCount], rows, (i) => i > 0, title),
    R.groups > R.rows.length ? el('p', { className: 'help', textContent: T.more(R.groups - R.rows.length, R.ties) }) : null,
    R.total && R.groups > 1 ? el('p', { className: 'table-all', textContent: T.all(grouped(R.total)) }) : null,
    ...[!R.exact && T.rounded, ...left, ...R.notes.map((n) => T.note[n.k]?.(n))].filter(Boolean).map((t) => el('p', { className: 'help', textContent: t })), used);
}
