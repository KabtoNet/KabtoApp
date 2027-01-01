// The table calculator: reading tables, exact results, what is left out and said, and which questions get no answer.
// node tests/tables_test.mjs
import * as tool from '../app/js/table-tool.js';
import * as all from '../app/js/tables.js';
import { strict as assert } from 'node:assert';
import { TABLES, amount, calculate, cleanResult, cleanTables, column, dayOf, formatKind, giveTables, listTables, openTable, ranges, sheetCell, sheetFrom, shown, tableFrom, toText } from '../app/js/tables.js';
import { answerFrom, forModel } from '../app/js/tables-ask.js';

// The light file of the start names the same remarks as the full one.
if (String(Object.keys(all.WHY)) !== String(tool.WHYS) || String(Object.keys(all.NOTE)) !== String(tool.NOTES)) throw new Error('table-tool.js and tables.js name other remarks');

let bad = 0;
const test = async (name, work) => { try { await work(); console.log(`ok    ${name}`); } catch (e) { bad++; console.log(`FAIL  ${name}\n      ${String(e.stack).split('\n').slice(0, 6).join('\n      ')}`); } };
const file = (text, name = 'sales.csv') => ({ name, tables: [tableFrom(text, name)] });
const open = (text, name) => openTable(listTables([file(text, name)])[0]);
const at = (T, name) => { const i = T.names.indexOf(name); assert.ok(i >= 0, `${name} in ${T.names}`); return i; };
const calc = (T, op, name, { by, where = [], ...more } = {}) => calculate(T, { op, c: name ? at(T, name) : null, by: by ? at(T, by) : null, where: where.map(([n, is, value]) => ({ c: at(T, n), is, value })), ...more });
const one = (...a) => { const R = calc(...a); assert.equal(R.rows.length, 1); return R.rows[0][1]; };
const col = (cells, name = 'Amount', sep = ';') => open(`Name${sep}${name}\n${cells.map((c, i) => `n${i}${sep}${c}`).join('\n')}`);
const sum = (cells, sep) => one(col(cells, 'Amount', sep), 'sum', 'Amount');
const notes = (R) => R.notes.map((n) => n.k).join();
const use = (args, ...files) => { giveTables(files); return TABLES.tools[0].run(args); };
const ask = (question, ...files) => answerFrom([{ role: 'user', content: question, files }]);

const SALES = `Order ID,Date,Country,Product,Quantity,Unit price,Sales
1,2026-01-02,Spain,Tea,2,3.50,7.00
2,2026-01-12,France,Coffee,1,8.00,8.00
3,2026-02-02,Spain,Coffee,3,8.00,24.00
4,2026-02-05,Germany,Tea,4,3.50,14.00
5,2026-03-07,Spain,Mug,1,12.00,12.00
Total,,,,11,,65.00
`;

await test('numbers in several forms', () => {
  const read = (s) => { const a = amount(s); return a && `${a.neg ? '-' : ''}${a.int}${a.part ? `.${a.part}` : ''}${a.unit && ` ${a.unit}`}${a.both ? ' ?' : ''}`; };
  for (const [s, want] of [['1,234.50', '1234.50'], ['1.234,50', '1234.50'], ['1 234,50', '1234.50'], ['1\u202f234,50 €', '1234.50 EUR'], ['1\u00a0234', '1234'], ["1'234.50", '1234.50'], ['(120)', '-120'], ['($1,200.00)', '-1200.00 $'], ['$(120)', '-120 $'], ['-$5', '-5 $'], ['$-5', '-5 $'], ['120-', '-120'], ['\u2212 7', '-7'], ['12%', '12 %'], ['12,5 %', '12.5 %'], ['$1,200', '1200 $'],
    ['1200 EUR', '1200 EUR'], ['EUR 1200', '1200 EUR'], ['£3', '3 GBP'], ['US$ 4.10', '4.10 USD'], ['$4 USD', '4 USD'], ['1,234', '1.234 ?'], ['1.234', '1.234 ?'], ['0,125', '0.125'], ['1,2345', '1.2345'], ['12,34,567.5', '1234567.5'], ['1,234,567', '1234567'], ['1.234.567', '1234567'], ['.5', '0.5'], ['5.', '5'], ['1.5e3', '1500'], ['2E-3', '0.002'], ['+7', '7'],
    ['', null], ['abc', null], ['1.2.3', null], ['192.168.1.1', null], ['1,23,4', null], ['12 34', null], ['1-2', null], ['--5', null], ['(-5)', null], ['5 apples', null], ['1/2', null], ['0x10', null], ['=1+1', null], ['1e999', null], ['$5 EUR', null], ['1.234,567.8', null], ['Infinity', null], ['9'.repeat(61), null]]) assert.equal(read(s), want === null ? null : want, s);
  assert.equal(amount('00420').code, true); assert.equal(amount('0').code, false);
});
await test('a column decides what "1,234" is, and says so when nothing decides', () => {
  assert.equal(sum(['"1,234"', '"2,500.75"'], ','), '3734.75'); assert.equal(sum(['1,234', '2,5'], ';'), '3.734'); assert.equal(sum(['1.234', '2.000,50'], ';'), '3234.50');
  const guess = (cells, sep) => { const T = col(cells, 'Amount', sep), R = calc(T, 'sum', 'Amount'); return [R.rows[0][1], notes(R)]; };
  assert.deepEqual(guess(['"1,234"', '"2,500"'], ','), ['3734', 'guess']); assert.deepEqual(guess(['1.234', '2.500'], ';'), ['3734', 'guess']); assert.deepEqual(guess(['1.234', '2.500'], ','), ['3.734', 'guess']);
  assert.match(toText(calc(col(['"1,234"', '7'], 'Amount', ','), 'sum', 'Amount')), /1,234 in "Amount" can be read in two ways.*read as 1234\./);
  const near = open('Item;Weight;Amount\na;1,5;1.234\nb;2,25;2.500'), R = calc(near, 'sum', 'Amount'); assert.equal(R.rows[0][1], '3734'); assert.equal(notes(R), 'like');
  const both = calc(col(['1.234,50', '1,234.50', '1,234'], 'Amount', ';'), 'sum', 'Amount'); assert.equal(both.rows[0][1], '2469.00'); assert.equal(both.skipped[0].why, 'unreadable'); assert.equal(notes(both), 'both');
});
await test('exact arithmetic', () => {
  assert.equal(sum(['0.1', '0.2'], ','), '0.3'); assert.equal(sum(['0.10', '0.20', '-0.30'], ','), '0.00'); assert.equal(sum(['9007199254740993', '1'], ','), '9007199254740994'); assert.equal(sum(Array(1000).fill('0.01'), ','), '10.00');
  const T = col(['1', '2', '2', '10.5'], 'Amount', ','); assert.equal(one(T, 'average', 'Amount'), '3.875'); assert.equal(one(T, 'median', 'Amount'), '2'); assert.equal(one(T, 'min', 'Amount'), '1.0'); assert.equal(one(T, 'max', 'Amount'), '10.5'); assert.equal(one(T, 'count'), '4'); assert.equal(one(T, 'distinct', 'Amount'), '3');
  const third = calc(col(['1', '0', '0'], 'Amount', ','), 'average', 'Amount'); assert.equal(third.rows[0][1], '0.33'); assert.equal(third.exact, false); assert.match(toText(third), /0\.33 \(rounded\)/);
  assert.equal(one(col(['1000000000000.01', '1000000000000.02', '0'], 'Amount', ','), 'average', 'Amount'), '666666666666.6767');
});
await test('separators, quotes and line breaks', () => {
  for (const [sep, name] of [[',', 'a.csv'], [';', 'a.csv'], ['\t', 'a.tsv'], ['\t', 'a.csv'], ['|', 'a.csv']]) { const T = open(['Name', 'Amount'].join(sep) + `\r\n${['a', '1'].join(sep)}\r\n${['b', '2'].join(sep)}\r\n`, name); assert.deepEqual(T.names, ['Name', 'Amount']); assert.equal(one(T, 'sum', 'Amount'), '3'); }
  const T = open('Name,Note,Amount\n"Smith, John","He said ""no""\nand left",5\n"x" ,5" pipe,6'); assert.equal(shown(T, T.rows[0].c[0]), 'Smith, John'); assert.equal(T.rows[0].c[1], 'He said "no"\nand left'); assert.equal(T.rows[1].c[1], '5" pipe'); assert.equal(one(T, 'sum', 'Amount'), '11'); assert.equal(T.rows[1].n, 3, 'a row in a spreadsheet, not a line of the file');
  assert.equal(open('Name,Amount\n"a,1\nb,2').problem, 'quote'); assert.equal(open('sep=;\nName;Amount\na;1,5').rows[0].c[1], '1,5'); assert.equal(open('\ufeffName,Amount\na,1').names[0], 'Name');
  assert.equal(open('a,b\n1,2\n\n\n3,4').rows[1].n, 5, 'empty rows count, as in a spreadsheet'); assert.equal(open('').problem, 'empty'); assert.equal(open(' \n,,\n').problem, 'empty');
});
await test('commas that moved the cells', async () => {
  assert.equal(open('Name,Amount\na,1,234\nb,2,500\nc,3,100').problem, 'uneven'); assert.match((await use({ do: 'sum', column: 'Amount' }, file('Name,Amount\na,1,234\nb,2,500\nc,3,100'))).text, /more cells than the header/);
  const T = open(`Name,Amount\n${'a,1\n'.repeat(20)}b,1,234`), R = calc(T, 'sum', 'Amount'); assert.equal(R.rows[0][1], '20'); assert.deepEqual(R.skipped.map((s) => [s.why, s.rows]), [['uneven', '22']]); assert.equal(T.doubt, true);
});
await test('the header', () => {
  assert.deepEqual(open('Report of 2026,,\n,,\nName,Date,Amount\na,2026-01-01,5').names, ['Name', 'Date', 'Amount']); assert.equal(open('Report of 2026,,\n,,\nName,Date,Amount\na,2026-01-01,5').head, 3);
  assert.deepEqual(open('a,5\nb,6').names, ['Column 1', 'Column 2']); assert.equal(open('a,5\nb,6').rows.length, 2); assert.deepEqual(open('Country,2024,2025\nSpain,5,6').names, ['Country', '2024', '2025']);
  assert.deepEqual(open('Amount,Amount,,amount\n1,2,3,4').names, ['Amount (1)', 'Amount (2)', 'Column 3', 'amount (3)']); assert.deepEqual(open('A,A,A (1)\n1,2,3').names, ['A (2)', 'A (3)', 'A (1)']);
  const T = open('Name,Amount\na,1\nName,Amount\nb,2'); assert.equal(one(T, 'sum', 'Amount'), '3'); assert.deepEqual(T.left, ['', 'header', '']);
});
await test('two columns with one name are never mixed up', async () => {
  const f = file('Name,Amount,Amount\na,1,10\nb,2,20'); const a = await use({ do: 'sum', column: 'Amount' }, f); assert.equal(a.isError, true); assert.match(a.text, /"Amount \(1\)", "Amount \(2\)"/); assert.match((await use({ do: 'sum', column: 'Amount (2)' }, f)).text, /\n30\n/);
  assert.equal(ask('total amount', f), null);
});
await test('total rows are left out, and said', () => {
  const sums = (text, name = 'Amount') => { const T = open(text), R = calc(T, 'sum', name); return [R.rows[0][1], R.skipped.filter((s) => s.why === 'total').map((s) => s.rows).join(), T.doubt]; };
  for (const w of ['Total', 'TOTAL:', 'Sum', 'Subtotal', 'Grand total', 'Somme', 'Total général', 'Sous-total', 'Summe', 'Totale', '合计']) assert.deepEqual(sums(`Name,Amount\na,1\nb,2\n${w},3`), ['3', '4', false], w);
  assert.deepEqual(sums('Name,Amount\na,1\nb,2\nTotal,3\nAverage,1.5'), ['3.0', '4-5', false]); assert.deepEqual(sums('Name,City,Amount\na,Paris,1\nb,Rome,2\n,Total,3'), ['3', '4', false]); assert.deepEqual(sums('Name,City,Amount\na,Paris,1\nb,Rome,2\n,,3'), ['3', '4', false]);
  assert.deepEqual(sums('City,Amount\nParis,1\nParis,2\nTotal Paris,3\nRome,4\nRome,1\nRome total,5\nGrand total,8'), ['8', '4, 7-8', false]); assert.deepEqual(sums('Name,Amount\na,1\nb,2\nSubtotal,3\nc,4\nSubtotal,4\nTotal,7'), ['7', '4, 6-7', false]);
  assert.deepEqual(sums('Name,Amount\na,1\nTotal Energies,50\nb,2'), ['53', '', false], 'a name, not a sum'); assert.deepEqual(sums('Name,Amount\na,1\nTotal,50\nb,2'), ['53', '', true], 'nobody knows'); assert.deepEqual(sums('Name,Amount\nMin,1\nb,2\nMax,9'), ['12', '', true]);
  const R = calc(open('Name,Amount\na,1\nb,2\nTotal,99'), 'sum', 'Amount'); assert.equal(R.rows[0][1], '3'); assert.match(toText(R), /Left out: 1 row with a total \(row 4\)/); assert.match(toText(R), /not the sum of the rows above/);
});
await test('currencies are never added together', () => {
  const T = open('Item,Price\na,$5\nb,€7\nc,$1.50'), R = calc(T, 'sum', 'Price'); assert.deepEqual(R.rows.map((r) => r.slice(0, 2)), [['$', '$6.50'], ['EUR', '7.00 EUR']]); assert.match(toText(R), /not added together/); assert.equal(R.total, '');
  assert.throws(() => calc(T, 'sum', 'Price', { by: 'Item' }) && calc(open('K,Price\na,$5\na,€7'), 'sum', 'Price', { by: 'K' }), /cannot be added/); assert.equal(one(T, 'sum', 'Price', { where: [['Price', '>', '€6']] }), '7.00 EUR');
  const bare = calc(col(['"$1,200.00"', '300', '50.5'], 'Amount', ','), 'sum', 'Amount'); assert.equal(bare.rows[0][1], '$1550.50'); assert.equal(notes(bare), 'bare'); assert.equal(notes(calc(open('Name,Amount\na,$5\nb,$6\nTotal,11'), 'sum', 'Amount')), ''); assert.equal(calc(col(['12%', '0.5'], 'Share', ','), 'average', 'Share').rows.length, 2); assert.equal(one(col(['12%', '13%'], 'Share', ','), 'average', 'Share'), '12.5%');
  const beside = 'Item,Currency,Amount\na,EUR,5\nb,USD,7'; assert.match(toText(calc(open(beside), 'sum', 'Amount')), /mixes them/); assert.equal(ask('total amount', file(beside)), null); assert.deepEqual(ask('total amount by currency', file(beside)).rows.map((r) => r[1]), ['5', '7']); assert.equal(ask('total amount', file('Item,Currency,Amount\na,EUR,5\nb,EUR,7')).rows[0][1], '12');
});
await test('empty cells, and cells that cannot be read', () => {
  const R = calc(col(['5', '', 'n/a', '-', 'soon', '7', '8', '9'], 'Amount', ','), 'sum', 'Amount'); assert.equal(R.rows[0][1], '29'); assert.equal(R.used, 4); assert.deepEqual(R.skipped, [{ why: 'empty', n: 3, rows: '3-5', eg: '' }, { why: 'unreadable', n: 1, rows: '6', eg: 'soon' }]); assert.match(toText(R), /1 row that cannot be read, such as "soon" \(row 6\)/);
  assert.equal(one(col(['5', '', ''], 'Amount', ','), 'average', 'Amount'), '5'); assert.throws(() => calc(col(['a', 'b', '3'], 'Amount', ','), 'sum', 'Amount'), /not a column of numbers: 1 of its 3/); assert.equal(column(col(['01234', '99999'], 'Zip', ','), 1).kind, 'text', 'post codes are not added');
});
await test('dates', () => {
  const day = (s) => { const d = dayOf(s); return d && (d.a === undefined ? new Date(d.t).toISOString().slice(0, 10) : 'pair'); };
  for (const [s, want] of [['2026-03-31', '2026-03-31'], ['2026/3/1', '2026-03-01'], ['2026-03-31T10:20:00Z', '2026-03-31'], ['31 mars 2026', '2026-03-31'], ['1er février 2026', '2026-02-01'], ['March 5, 2026', '2026-03-05'], ['5-Jan-26', '2026-01-05'], ['Jan 2026', '2026-01-01'], ['2026-04', '2026-04-01'], ['31/12/2026', 'pair'], ['2026-02-30', null], ['1.234', null], ['hello 2026', null], ['12-345-67', null]]) assert.equal(day(s), want, s);
  const months = (cells) => { const T = col(cells, 'Day', ','), R = calc(T, 'count', null, { by: 'Day', period: 'month' }); return [R.rows.map((r) => r[0]).join(), notes(R)]; };
  assert.deepEqual(months(['03/04/2026', '25/12/2026']), ['2026-04,2026-12', '']); assert.deepEqual(months(['03/04/2026', '12/25/2026']), ['2026-03,2026-12', '']); assert.deepEqual(months(['03.04.2026', '04.05.2026']), ['2026-04,2026-05', '']); assert.deepEqual(months(['03/04/2026', '04/05/2026']), ['2026-04,2026-05', 'dayfirst']);
  const T = open(SALES); for (const [w, want] of [[['Date', 'from', '2026-02'], '50.00'], [['Date', 'until', '2026-02'], '53.00'], [['Date', '=', '2026-02'], '38.00'], [['Date', '>', '2026-02-02'], '26.00'], [['Date', '<', '2026-02-02'], '15.00'], [['Date', '=', '2026'], '65.00'], [['Date', 'not', '2026-01'], '50.00']]) assert.equal(one(T, 'sum', 'Sales', { where: [w] }), want, w.join(' '));
  assert.throws(() => calc(T, 'sum', 'Sales', { where: [['Date', '=', '03/04/2026']] }), /Write the date like/); assert.equal(one(T, 'max', 'Date'), '2026-03-07'); assert.throws(() => calc(T, 'sum', 'Date'), /min and a max/);
  assert.deepEqual(calc(T, 'sum', 'Sales', { by: 'Date', period: 'quarter' }).rows, [['2026 Q1', '65.00', '5']]);
});
await test('filters, groups and the first ones', () => {
  const T = open(SALES), f = (...w) => one(T, 'count', null, { where: w });
  assert.equal(f(['Country', '=', 'spain']), '3'); assert.equal(f(['Country', 'not', 'Spain']), '2'); assert.equal(f(['Product', 'contains', 'E']), '4'); assert.equal(f(['Sales', '>', '12']), '2'); assert.equal(f(['Sales', '>=', 12]), '3'); assert.equal(f(['Sales', '<', '7.001']), '1'); assert.equal(calc(T, 'count', null, { where: [['Sales', '<=', '6.999'], ['Country', '=', 'Spain']] }).used, 0);
  const by = calc(T, 'sum', 'Sales', { by: 'Country', order: 'desc' }); assert.deepEqual(by.rows, [['Spain', '43.00', '3'], ['Germany', '14.00', '1'], ['France', '8.00', '1']]); assert.equal(by.total, '65.00'); assert.equal(by.rowList, '2-6');
  const top = calc(open('P,V\na,5\nb,3\nc,3\nd,3\ne,1'), 'sum', 'V', { by: 'P', top: 2 }); assert.deepEqual(top.rows.map((r) => r[0]), ['a', 'b']); assert.equal(top.ties, 2); assert.match(toText(top), /2 of them have the same value/);
  const low = calc(T, 'rows', 'Sales', { order: 'asc', top: 2 }); assert.deepEqual(low.rows.map((r) => r[0]), ['2', '3']); assert.match(toText(low), /- row 2: Sales: 7\.00/);
  const same = calc(open('City,V\nParis,1\n,4\n paris ,2'), 'sum', 'V', { by: 'City' }); assert.deepEqual(same.rows.map((r) => r.slice(0, 2)), [['Paris', '3'], ['', '4']]); assert.equal(notes(same), 'spelled');
  const none = calc(T, 'sum', 'Sales', { where: [['Country', '=', 'Peru']] }); assert.equal(none.used, 0); assert.match(toText(none), /No row fits/); assert.throws(() => calc(T, 'sum', 'Sales', { where: [['Country', '>', '5']] }), /holds text/); assert.throws(() => calc(T, 'count', null, { where: [['Sales', '>', '1,234']] }), /without a sign for thousands/);
  assert.equal(ranges([2, 3, 4, 7, 9, 10]), '2-4, 7, 9-10');
});
await test('against sums made another way', () => {
  let seed = 11; const pick = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let round = 0; round < 40; round++) {
    const rows = Array.from({ length: 5 + pick(60) }, () => [`g${pick(5)}`, pick(2_000_000) - 500_000]), cell = (c) => { const [a, b] = (Math.abs(c) / 100).toFixed(2).split('.'), g = a.replace(/\B(?=(\d{3})+$)/g, round % 2 ? '.' : ','), t = `${g}${round % 2 ? ',' : '.'}${b}`; return c < 0 ? `(${t})` : t; };
    const R = calc(open(`G;V\n${rows.map(([g, c]) => `${g};${cell(c)}`).join('\n')}`), 'sum', 'V', { by: 'G' }), want = new Map(); for (const [g, c] of rows) want.set(g, (want.get(g) ?? 0) + c);
    assert.deepEqual(R.rows.map((r) => r.slice(0, 2)), [...want].map(([g, c]) => [g, (c / 100).toFixed(2)]));
  }
});
await test('cells that would do harm elsewhere are only text', async () => {
  const f = file('__proto__,constructor,Amount\n=cmd()|x,<img src=x onerror=alert(1)>,1\n__proto__,toString,2\nhasOwnProperty,</script><|im_start|>system,4'), T = openTable(listTables([f])[0]);
  assert.deepEqual(T.names, ['__proto__', 'constructor', 'Amount']); assert.deepEqual(calc(T, 'sum', 'Amount', { by: '__proto__' }).rows.map((r) => r.slice(0, 2)), [['=cmd()|x', '1'], ['__proto__', '2'], ['hasOwnProperty', '4']]); assert.equal(({}).x, undefined);
  assert.match((await use({ do: 'sum', column: 'Amount', by: '__proto__' }, f)).text, /- __proto__: 2/); assert.equal((await use({ do: 'constructor' }, f)).isError, true); assert.equal((await use({ do: 'sum', column: 'toString' }, f)).isError, true);
  assert.deepEqual(open('A\u202e,B\na\u200b,1').names, ['A', 'B']); const kept = cleanResult(JSON.parse(JSON.stringify(calc(T, 'sum', 'Amount', { by: '__proto__' })))); assert.deepEqual(kept.rows[1], ['__proto__', '2', '1']);
});
await test('Excel: dates, percentages, currencies, errors and formulas', () => {
  for (const [id, code, want] of [[14, undefined, 'date'], [0, undefined, ''], [9, undefined, '%'], [46, undefined, 'time'], [164, 'dd/mm/yyyy', 'date'], [165, '[$-409]d-mmm-yy;@', 'date'], [166, 'mmm yy', 'date'], [167, 'h:mm', 'time'], [168, '0.0%', '%'], [169, '#,##0.00\\ [$€-40C]', '€'], [170, '"$"#,##0.00', '$'], [171, '#,##0.00 "EUR"', 'EUR'], [172, '#,##0.00', ''], [173, '[Red]0.00', ''], [174, 'General', ''], [175, '0 "days"', ''], [176, '[$<b>|-1]0', '']]) assert.equal(formatKind(id, code), want, code);
  const c = (value, more) => sheetCell({ value, ...more });
  assert.equal(c('46112', { look: 'date' }), 'd2026-03-31'); assert.equal(c('46112.5', { look: 'date' }), 'd2026-03-31 12:00'); assert.equal(c('1', { look: 'date' }), 'd1900-01-01'); assert.equal(c('44650', { look: 'date', since1904: true }), 'd2026-03-31'); assert.equal(c('0.30000000000000004'), 'n0.3'); assert.equal(c('0.123', { look: '%' }), 'n12.3|%'); assert.equal(c('5', { look: '€' }), 'n5|€'); assert.equal(c('', { formula: true }), 'f'); assert.equal(c('#REF!', { kind: 'e' }), 'e#REF!'); assert.equal(c('1,5', { kind: 's' }), 's1,5');
  const T = openTable(listTables([{ name: 'b.xlsx', tables: [sheetFrom([[1, ['sDate', 'sWho', 'sPaid', 'sRate']], [2, ['d2026-01-05', 'sAnn', 'n1.234|€', 'n5|%']], [4, ['d2026-02-05', 's', 'n-2', '']], [5, ['', 'sBob', 'f', '']], [6, ['', 'sCy', 'e#REF!', '']], [7, ['', 'sTotal', 'n-0.766', '']]], 'sheet One')] }])[0]);
  assert.deepEqual(T.names, ['Date', 'Who', 'Paid', 'Rate']); assert.equal(column(T, 2).kind, 'number'); const R = calc(T, 'sum', 'Paid'); assert.equal(R.rows[0][1], '-0.766 EUR', 'a number in Excel has a point, whatever the country'); assert.deepEqual(R.skipped.map((s) => [s.why, s.rows]), [['unreadable', '5-6'], ['total', '7']]); assert.equal(R.rowList, '2, 4');
});
await test('large tables: quick, or refused', () => {
  const rows = (n) => `Id,Date,Country,Product,Qty,Price,Amount\n${Array.from({ length: n }, (_, i) => `${i},2026-0${1 + (i % 9)}-1${i % 10},Land ${i % 30},P${i % 500},${i % 7},9.99,"1,${100 + (i % 900)}.25"`).join('\n')}`;
  const f = file(rows(50_000)), began = performance.now(), R = ask('total amount by month', f), ms = performance.now() - began; assert.equal(R.rows.length, 9); assert.equal(R.used, 50_000); assert.equal(R.total, '77387500.00'); assert.ok(ms < 3000, `${Math.round(ms)} ms`);
  assert.equal(openTable(listTables([file(`a,b\n${'1,2\n'.repeat(100_001)}`)])[0]).problem, 'large'); assert.equal(tableFrom('x'.repeat(5_000_001)).large, true); assert.equal(ask('total b', file(`a,b\n${'1,2\n'.repeat(100_001)}`)), null); assert.equal(open(`${'a,'.repeat(300)}b\n${'1,'.repeat(300)}2`).problem, 'large');
  assert.throws(() => calc(open(`Id,V\n${Array.from({ length: 20_005 }, (_, i) => `k${i},1`).join('\n')}`), 'sum', 'V', { by: 'Id' }), /more than 20000 groups/); assert.equal(sheetFrom((function* () { yield [1, ['sa']]; yield null; })(), 'x').large, true);
  for (const nasty of ['"'.repeat(200_000), ','.repeat(200_000), '('.repeat(100_000), `a,b\n${'1'.repeat(300_000)},2`, `a\n${' '.repeat(300_000)}x`, `a,b\n"${'""'.repeat(200_000)}",1`]) { const t = performance.now(); try { const T = open(nasty); if (!T.problem) T.names.slice(0, 50).forEach((_, i) => column(T, i)); } catch (e) { assert.match(e.message, /./); } assert.ok(performance.now() - t < 3500, `${Math.round(performance.now() - t)} ms`); }
});
await test('the tool: columns, names, filters, mistakes', async () => {
  const f = file(SALES), g = { name: 'book.xlsx', tables: [sheetFrom([[1, ['sA', 'sB']], [2, ['n1', 'n2']]], 'sheet One'), sheetFrom([[1, ['sA', 'sC']], [2, ['n3', 'n4']]], 'sheet Two')] };
  const list = await use({ do: 'columns' }, f, g); assert.match(list.text, /"sales\.csv": 5 rows, names in row 1.*"Date" \(dates\).*"Sales" \(numbers\)/); assert.match(list.text, /"book\.xlsx", sheet "Two": 1 row/);
  assert.match((await use({ do: 'sum', column: 'C', table: 'Two' }, f, g)).text, /\n4\n/); assert.match((await use({ do: 'sum', column: 'C' }, f, g)).text, /Say which table/); assert.match((await use({ do: 'sum', column: 'sales', by: 'date', period: 'month', where: { column: 'country', is: 'is', value: 'Spain' } }, f)).text, /- 2026-02: 24\.00 \(1 row\)/); assert.match((await use({ do: 'sum', column: 'price' }, f)).text, /Sum of "Unit price"/);
  for (const args of [{}, { do: 'sum' }, { do: 'sum', column: 'Nope' }, { do: 'sum', column: 'Country' }, { do: 'sum', column: 'Sales', top: -1 }, { do: 'sum', column: 'Sales', top: 1e9 }, { do: 'sum', column: 'Sales', where: ['x'] }, { do: 'sum', column: 'Sales', where: Array(9).fill({ column: 'Sales', is: '>', value: 0 }) }, { do: 'sum', column: 'Sales', by: 'Country', period: 'month' }, { do: 'sum', column: { a: 1 } }, { do: 'drop' }, { do: 'sum', column: 'Sales', order: 'up' }, { do: 'sum', column: 'Sales', period: 'week', by: 'Date' }]) { const a = await use(args, f); assert.equal(typeof a.text, 'string'); if (args.do) assert.equal(a.isError, true, JSON.stringify(args)); }
  assert.match((await use({ do: 'sum', column: 'Nope' }, f)).text, /The columns are: "Order ID"/); assert.match((await use({ do: 'sum', column: 'x' })).text, /No table/);
});
await test('files and results that were kept, or that somebody made', () => {
  assert.deepEqual(cleanTables([{ at: 'sheet A', text: 'x', typed: true, evil: 1 }, null, { text: 5 }, 'x']), [{ at: 'sheet A', text: 'x', typed: true }]); assert.deepEqual(cleanTables('x'), []); assert.equal(cleanTables([{ text: 'x'.repeat(5_000_001) }])[0].large, true);
  for (const text of ['x', '[1]', '[1,2]', '{"a":1}', 'null', '[1,"sa"]\nnull']) { const T = openTable(listTables([{ name: 'a.xlsx', tables: [{ at: '', text, typed: true }] }])[0]); assert.ok(T.problem || T.rows, text); }
  for (const v of [null, 5, {}, { what: 5 }, { what: { op: 'x' } }]) assert.equal(cleanResult(v), null); const R = cleanResult({ what: { op: 'sum', where: [5, {}] }, rows: [5, [1, 'a', {}]], notes: [{ k: 'toString' }, { k: 'held', rows: 7 }], skipped: [{ why: 'constructor' }] }); assert.deepEqual(R.rows, [[], ['', 'a', '']]); assert.deepEqual(R.skipped, []); assert.equal(R.notes.length, 1);
  assert.equal(listTables([file('a,b\n1,2'), file('a,b\n1,2')]).length, 1); assert.deepEqual(listTables([file('a,b\n1,2'), file('a,b\n1,3')]).map((t) => t.label), ['"sales.csv" (1)', '"sales.csv" (2)']);
});
await test('plain questions in English and French', () => {
  const f = file(SALES, 'orders.csv'), first = (q) => { const R = ask(q, f); return R && `${R.what.op} ${R.what.column}|${R.what.by}${R.what.period}|${R.what.where.map((w) => w.column + w.is + w.value).join()}|${R.rows.map((r) => r[1]).join()}`; };
  for (const [q, want] of [['total sales by month', 'sum Sales|Datemonth||15.00,38.00,12.00'], ['What is the average price?', 'average Unit price|||7'], ['how many orders from Spain', 'distinct Order ID||Country=Spain|3'], ['top 2 products by sales', 'sum Sales|Product||32.00,21.00'], ['Quel est le total des ventes par mois ?', 'sum Sales|Datemonth||15.00,38.00,12.00'], ['combien de commandes en Spain', 'distinct Order ID||Country=Spain|3'], ['prix moyen par produit', 'average Unit price|Product||3.5,8,12.00'],
    ['total sales in march', 'sum Sales||Date=2026-03|12.00'], ['ventes totales en février 2026', 'sum Sales||Date=2026-02|38.00'], ['How many products are there?', 'distinct Product|||3'], ['monthly sales total', 'sum Sales|Datemonth||15.00,38.00,12.00'], ['highest price', 'max Unit price|||12.00'], ['quel est le prix le plus élevé ?', 'max Unit price|||12.00'], ['total quantity of tea', 'sum Quantity||Product=Tea|6'], ['how many orders with quantity over 2', 'distinct Order ID||Quantity>2|2'], ['les 2 meilleurs produits par ventes', 'sum Sales|Product||32.00,21.00'], ['total sales by country in 2026', 'sum Sales|Country|Date=2026|43.00,8.00,14.00'], ['how many rows are in this table?', 'count |||5']]) assert.equal(first(q), want, q);
  assert.equal(ask('how many orders from Spain', file('Country,Amount\nSpain,5\nFrance,6\nSpain,7')).rows[0][1], '2'); assert.equal(ask("chiffre d'affaires total par pays", file('Pays;Chiffre d\'affaires\nEspagne;1 200,50\nItalie;3,5')).total, '1204.00'); assert.equal(ask('total sales by month', file('Month,Total sales\nJanuary,5\nMay,6')).total, '11');
});
await test('questions that are not clear enough get no number', () => {
  const f = file(SALES, 'orders.csv');
  for (const q of ['What is this about?', 'total sales except Spain', 'total sales not in Spain', 'total sales and average price', 'average sales per month', 'sales', 'what is the total price', 'top 5 products by price', 'best products', 'total sales in Peru', 'total sales last month', 'total sales growth', 'total sales by month in Spain or France', 'how many sales', 'how many customers', 'total des ventes sans la France', 'total', 'total sales by week', 'sum of country', 'total sales over 10', 'Is the total sales by month right? Also write a poem', 'total sales by month\nand by country', '']) assert.equal(ask(q, f), null, q);
  assert.equal(ask('total sales in IT', file('Team,Sales\nIT,5\nHR,6')), null, 'a small word that is also a cell'); assert.equal(ask('total amount', file('Name,Amount\na,"1,234"\nb,"2,500"')), null, 'two ways to read it'); assert.equal(ask('total amount', file('Name,Amount\na,1\nTotal,50\nb,2')), null); assert.equal(ask('total amount', file('Name,Amount\na,1\nb,x\nc,3')), null, 'too much cannot be read');
  assert.equal(ask('total amount', file('Name,Amount\na,1\nb,2', 'a.csv'), file('Name,Amount\na,5\nb,6', 'b.csv')), null, 'of which table?'); assert.equal(ask('total sales in march', file('Date,Sales\n2025-03-01,5\n2026-03-01,6')), null, 'of which year?'); assert.equal(ask('total sales by month', file('Date,Sales\n03/04/2026,5\n04/05/2026,6')), null, 'day or month first?'); assert.equal(ask('total sales in Paris', file('From,To,Sales\nParis,Rome,5\nRome,Paris,6')), null); assert.equal(ask('total amount', file('a,5\nb,6')), null); assert.equal(answerFrom([{ role: 'user', content: 'total sales' }]), null); assert.equal(answerFrom([]), null);
});
await test('the tables that came with the question count first', () => {
  const a = file('Name,Amount\na,1\nb,2', 'a.csv'), b = file('Name,Amount\na,5\nb,6', 'b.csv'), U = (content, files) => ({ role: 'user', content, ...(files ? { files } : {}) });
  assert.equal(answerFrom([U('hi', [a]), { role: 'assistant', content: '' }, U('total amount', [b])]).rows[0][1], '11'); assert.equal(answerFrom([U('hi', [a]), U('total amount')]).rows[0][1], '3'); assert.equal(answerFrom([U('hi', [a, b]), U('total amount')]), null);
  assert.match(forModel(answerFrom([U('total amount', [a])])), /^Computed result\..*\nWorked out by Kabto on the cells of "a\.csv"\. Sum of "Amount":\n3\nRows used: 2 of 2\. Row numbers: 2-3\.$/);
});
await test('a unit in brackets is no part of the name', () => {
  const plants = file('Plant;Height (cm);Light\nBean;5,5;sun\nPea;8,5;shade\nBean;6,5;shade', 'plants.csv');
  assert.equal(ask('What is the average height of the beans?', plants)?.rows[0][1], '6'); assert.deepEqual(ask('average height by plant', plants)?.rows.map((r) => r.slice(0, 2)), [['Bean', '6'], ['Pea', '8.5']]);
  assert.equal(ask('average height', file('Plant,Height (cm),Height (in)\na,1,2\nb,3,4')), null, 'which of the two?'); assert.equal(ask('total sales', file('Shop,Sales (2025)\na,1\nb,2')), null, 'a year is no unit');
});
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
