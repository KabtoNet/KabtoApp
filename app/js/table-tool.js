// table-tool.js: what the app needs of tables at the start: the description of the built-in tool, and the two checks of what
// was kept. The work itself is in tables.js, which comes with the first table.
import { schema, text } from './device-tools.js';

export const MOST = { text: 5_000_000, rows: 100_000, columns: 200, cells: 1_500_000, groups: 20_000, filters: 8, shown: 50, ms: 3000 };
export const HIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
export const PERIODS = ['day', 'month', 'quarter', 'year'];
export const OPS = ['sum', 'average', 'median', 'min', 'max', 'count', 'distinct', 'rows'];
export const TESTS = ['=', 'not', 'contains', '>', '<', '>=', '<=', 'from', 'until'];
/** The names of the remarks in tables.js: why a row was left out, and what was noticed. */
export const WHYS = ['total', 'header', 'uneven', 'empty', 'unreadable'];
export const NOTES = ['guess', 'like', 'both', 'dayfirst', 'bare', 'units', 'currency', 'spelled', 'held', 'unsure', 'maybe', 'each'];

/** For store.js and agent.js: nothing but such tables gets through. */
export function cleanTables(v) {
  let left = MOST.text * 2;
  return (Array.isArray(v) ? v : []).slice(0, 40).filter((t) => t && typeof t === 'object' && typeof t.text === 'string').map((t) => {
    const large = t.large === true || t.text.length > Math.min(left, MOST.text);
    if (!large) left -= t.text.length;
    return { at: String(t.at ?? '').slice(0, 80), text: large ? '' : t.text, ...(t.typed === true ? { typed: true } : {}), ...(t.tabs === true ? { tabs: true } : {}), ...(large ? { large: true } : {}) };
  });
}

/** A result that was kept with a message. An imported chat may hold anything. */
export function cleanResult(v) {
  const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x), str = (x, max = 200) => (typeof x === 'string' ? x.replace(HIDDEN, '').slice(0, max) : ''), int = (x) => (Number.isSafeInteger(x) && x > 0 ? x : 0), list = (x, max) => (Array.isArray(x) ? x.slice(0, max) : []);
  const cells = (x) => list(x, 12).map((y) => str(y, 90));
  if (!isObject(v) || !isObject(v.what) || !OPS.includes(v.what.op)) return null;
  return {
    file: str(v.file), what: { op: v.what.op, column: str(v.what.column), by: str(v.what.by), period: PERIODS.includes(v.what.period) ? v.what.period : '', where: list(v.what.where, 8).filter(isObject).map((w) => ({ column: str(w.column), is: TESTS.includes(w.is) ? w.is : '=', value: str(w.value) })), top: int(v.what.top), order: v.what.order === 'asc' ? 'asc' : v.what.order === 'desc' ? 'desc' : '' },
    head: cells(v.head), rows: list(v.rows, MOST.shown).map(cells), groups: int(v.groups), ties: int(v.ties), total: str(v.total), exact: v.exact !== false, used: int(v.used), all: int(v.all), out: int(v.out), rowList: str(v.rowList, 600),
    sample: isObject(v.sample) ? { head: cells(v.sample.head), rows: list(v.sample.rows, 20).map(cells) } : null,
    skipped: list(v.skipped, 8).filter((s) => isObject(s) && WHYS.includes(s.why)).map((s) => ({ why: s.why, n: int(s.n), rows: str(s.rows), eg: str(s.eg) })),
    notes: list(v.notes, 12).filter((n) => isObject(n) && NOTES.includes(n.k)).map((n) => ({ k: n.k, ...Object.fromEntries(['column', 'eg', 'as', 'unit', 'units', 'name', 'rows'].filter((k) => typeof n[k] === 'string').map((k) => [k, str(n[k])])), n: int(n.n), row: int(n.row) })),
  };
}

/* ---------- the tool ---------- */

let now = []; // the files with tables of the question that is being answered
export const giveTables = (files = []) => { now = files.filter((f) => f.tables?.length); };

export const TABLES = {
  id: 'tables', name: 'Table calculator', idle: () => !now.length, // without a table in the chat the model does not hear of it
  tools: [{
    name: 'table_calc',
    description: 'Works out numbers on the real cells of a CSV or Excel table attached to this chat, and says which rows it used. Use it for every sum, average, count or ranking of a table: never add up cells yourself. Start with do = "columns" when you do not know the names of the columns.',
    inputSchema: schema({
      do: text('What to work out. columns: lists the tables and their columns. count: rows. distinct: different values. rows: shows rows, sorted by column.', { enum: ['columns', ...OPS] }),
      column: text('The column to work on, such as Amount.'),
      by: text('One column to group by, such as Country.'),
      period: text('When "by" is a column of dates: group by day, month, quarter or year.', { enum: PERIODS }),
      where: { type: 'array', description: 'Filters. A row must fit all of them.', items: schema({ column: text('Column.'), is: text('from and until are for dates.', { enum: TESTS }), value: text('Such as Spain, 1234.5, 2026-03-31 or 2026-03.') }, ['column', 'is', 'value']) },
      order: text('Sort by the result: desc is the largest first.', { enum: ['desc', 'asc'] }),
      top: { type: 'integer', description: 'Only the first ones, 1 to 50.' },
      table: text('Which table, when there are several.'),
    }, ['do']),
    run: async (args) => (await import('./tables.js')).runTable(now, args),
  }],
};
