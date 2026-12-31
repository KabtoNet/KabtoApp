// tables.js: works out numbers on the real cells of a table: a CSV file, or a sheet of an Excel file, attached to a chat.
// No page, no network, no storage, no eval. Every cell is text from outside: it is compared and shown, never run.
//
//   tableFrom(text, name) / sheetFrom(rows, name)   what files.js keeps of a table: {at, text, typed?, large?}
//   listTables(files)        the tables of these files, with names that differ: [{label, ...}]
//   openTable(source)        reads one: its header, its rows, and which rows are totals
//   column(table, i)         reads one column: numbers, dates or text, and how its numbers are written
//   calculate(table, query)  the result, as plain data: tables-view.js shows it, toText() writes it for a model
//   TABLES, giveTables()     the built-in tool, see extensions.js
//
// Two rules. What cannot be read for sure is left out and said, never guessed. And nothing here can take long: a table has
// a largest size, a calculation has a longest time.
import { Wrong, decimal, frac, guarded, roundTo, schema, show, text, wrong } from './device-tools.js';

const MOST = { text: 5_000_000, rows: 100_000, columns: 200, cells: 1_500_000, groups: 20_000, filters: 8, shown: 50, ms: 3000 };

/* ---------- small things ---------- */

const HIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
const plain = (v, max = 80) => show(String(v ?? '').replace(HIDDEN, ''), max);
/** Two cells with the same key hold the same words: capitals and spaces do not count. */
export const keyOf = (t) => String(t).normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
/** Without capitals and accents. */
export const fold = (t) => String(t).toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/œ/g, 'oe').replace(/ß/g, 'ss').replace(/\s+/g, ' ').trim();
const TEN = Array.from({ length: 80 }, (_, i) => 10n ** BigInt(i));
const pad = (n, w = 2) => String(n).padStart(w, '0');

let late = Infinity;
const tick = (i) => { if (!(i & 1023) && performance.now() > late) wrong('This took too long, so Kabto stopped. Use a smaller table, or a filter.'); };
/** Runs work() with a longest time. */
export function inTime(work, ms = MOST.ms) {
  const before = late;
  late = Math.min(late, performance.now() + ms);
  try { return work(); } finally { late = before; }
}

/* ---------- what is kept of a file ---------- */

/** The text of a CSV file as it is. A table that was cut would give wrong sums, so one that is too large is not kept. */
export const tableFrom = (t, name = '') => (t.length > MOST.text ? { at: '', text: '', large: true } : { at: '', text: t, ...(/\.(tsv|tab)$/i.test(name) ? { tabs: true } : {}) });

/**
 * rows: [number of the row, [cell, ...]] one after another, cells as sheetCell() makes them. null: there are too many.
 * One row is one line of JSON.
 */
export function sheetFrom(rows, at) {
  const lines = [];
  let size = 0;
  for (const r of rows) {
    const line = r && JSON.stringify([r[0], ...r[1]]);
    if (!r || (size += line.length + 1) > MOST.text) return { at, text: '', typed: true, large: true };
    lines.push(line);
  }
  return { at, text: lines.join('\n'), typed: true };
}

/** For store.js and agent.js: nothing but such tables gets through. */
export function cleanTables(v) {
  let left = MOST.text * 2;
  return (Array.isArray(v) ? v : []).slice(0, 40).filter((t) => t && typeof t === 'object' && typeof t.text === 'string').map((t) => {
    const large = t.large === true || t.text.length > Math.min(left, MOST.text);
    if (!large) left -= t.text.length;
    return { at: String(t.at ?? '').slice(0, 80), text: large ? '' : t.text, ...(t.typed === true ? { typed: true } : {}), ...(t.tabs === true ? { tabs: true } : {}), ...(large ? { large: true } : {}) };
  });
}

/* ---------- a cell of an Excel sheet ---------- */

// Excel keeps a date and a percentage as a bare number, and the look of it elsewhere. A cell is written here with its kind
// in front: s text, n number (n12|% and n12|€ have a unit), d date, e an error, f a formula that has no result in the file.
const BUILT_IN_DATES = new Set([14, 15, 16, 17, 22]), BUILT_IN_TIMES = new Set([18, 19, 20, 21, 45, 46, 47]);
/** What a number format says: 'date', 'time', '%', a currency, or ''. */
export function formatKind(id, code) {
  if (code === undefined) return BUILT_IN_DATES.has(id) ? 'date' : BUILT_IN_TIMES.has(id) ? 'time' : id === 9 || id === 10 ? '%' : '';
  const first = code.split(';')[0], money = /\[\$([^\]-]*)/.exec(first)?.[1] || /US\$|[$€£¥₹₽₩₺₪฿₫₴₦]/.exec(first.replace(/\[[^\]]*\]/g, ''))?.[0] || CODES.find((c) => new RegExp(`(?<![A-Za-z])${c}(?![A-Za-z])`).test(first));
  const bare = first.replace(/"[^"]*"|\\.|_./g, '').replace(/\[(?!h+\]|m+\]|s+\])[^\]]*\]/gi, '');
  if (/[yd]|m{3}/i.test(bare) && !/general|standard/i.test(bare)) return 'date';
  if (/h|s|\[m/i.test(bare) && !/general|standard/i.test(bare)) return 'time';
  return bare.includes('%') ? '%' : money && /^[\p{L}\p{Sc}.]{1,5}$/u.test(money.trim()) ? money.trim() : '';
}
/** kind: the t of the cell. value: its v, or its text. formula: has it one? look: formatKind() of its style. since1904: the other calendar of Excel. */
export function sheetCell({ kind = '', value = '', formula = false, look = '', since1904 = false }) {
  if (kind === 's' || kind === 'str' || kind === 'inlineStr') return value === '' ? '' : `s${value}`;
  if (kind === 'e') return `e${value}`;
  if (kind === 'b') return value === '1' ? 'sTRUE' : 'sFALSE';
  if (kind === 'd') return `s${value}`;
  if (value === '') return formula ? 'f' : '';
  const f = Number(value);
  if (!Number.isFinite(f)) return `s${value}`;
  if (look === 'date' && f >= 0 && f < 2_958_466) {
    const days = Math.floor(f), minutes = Math.round((f - days) * 1440), t = new Date(((since1904 ? 1462 : days < 60 ? 1 : 0) + days - 25_569) * 86_400_000 + minutes * 60_000).toISOString();
    return `d${t.slice(0, 10)}${minutes ? ` ${t.slice(11, 16)}` : ''}`;
  }
  if (look === 'time') { const m = Math.round(f * 1440); return `s${Math.floor(m / 60)}:${pad(m % 60)}`; }
  // Excel shows 15 digits: 0.30000000000000004 in the file is 0.3 on the screen.
  return look === '%' ? `n${Number((f * 100).toPrecision(15))}|%` : `n${Number(f.toPrecision(15))}${look && look !== 'date' ? `|${look}` : ''}`;
}

/* ---------- CSV ---------- */

class Broken extends Error {}
/** The rows of a CSV text. A cell in quotes can hold the separator, line breaks and "" for a quote. */
export function splitRows(src, sep, most = Infinity) {
  const rows = [], end = src.length;
  let row = [], i = 0;
  const stop = (from) => { let k = from; while (k < end && src[k] !== sep && src[k] !== '\n' && src[k] !== '\r') k++; return k; };
  for (;;) {
    let at = i, cell;
    while (src[at] === ' ') at++;
    if (src[at] === '"') {
      cell = '';
      for (let from = at + 1; ;) {
        const q = src.indexOf('"', from);
        if (q < 0) throw new Broken(String(rows.length + 1));
        cell += src.slice(from, q);
        if (src[q + 1] !== '"') { i = q + 1; break; }
        cell += '"';
        from = q + 2;
      }
      const to = stop(i);
      cell += src.slice(i, to);
      i = to;
    } else { const to = stop(i); cell = src.slice(i, to); i = to; }
    row.push(cell);
    if (i < end && src[i] === sep) { i++; continue; }
    rows.push(row);
    tick(rows.length);
    if (src[i] === '\r' && src[i + 1] === '\n') i++;
    i++;
    if (i >= end || rows.length >= most) return rows;
    row = [];
  }
}
function separator(src) { // the one that cuts most rows into the same number of cells
  let best = [0, ','];
  for (const sep of [';', '\t', '|', ',']) {
    let rows;
    try { rows = splitRows(src, sep, 60).filter((r) => r.some((c) => c.trim())); } catch (e) { if (e instanceof Broken) continue; throw e; }
    const by = new Map();
    for (const r of rows) if (r.length > 1) by.set(r.length, (by.get(r.length) ?? 0) + 1);
    const score = Math.max(0, ...by.values()) / (rows.length || 1);
    if (score > best[0] + 1e-9) best = [score, sep];
  }
  return best[1];
}

/* ---------- numbers ---------- */

const CODES = 'USD EUR GBP CHF JPY CNY CAD AUD NZD SEK NOK DKK PLN CZK HUF RON BRL MXN INR RUB TRY ZAR KRW SGD HKD MAD DZD TND XOF XAF ILS AED SAR THB BTC ETH USDT USDC OKB SOL'.split(' ');
const SIGNS = 'US\\$|CA\\$|AU\\$|A\\$|C\\$|R\\$|HK\\$|[$€£¥₹₽₩₺₪฿₫₴₦]|zł|kr\\.?(?![\\p{L}])';
const FRONT = new RegExp(`^(?:(${SIGNS})|(${CODES.join('|')})(?![\\p{L}]))\\s*`, 'iu'), BACK = new RegExp(`\\s*(?:(${SIGNS})|(?<![\\p{L}])(${CODES.join('|')})|(%))$`, 'iu');
const SAME = { '€': 'EUR', '£': 'GBP', US$: 'USD', CA$: 'CAD', C$: 'CAD', AU$: 'AUD', A$: 'AUD', R$: 'BRL', HK$: 'HKD', '₹': 'INR', '₽': 'RUB', '₩': 'KRW', '₺': 'TRY', '₪': 'ILS', '฿': 'THB', 'ZŁ': 'PLN' };
const unitOf = (s) => { const u = s.toUpperCase().replace(/\.$/, ''); return Object.hasOwn(SAME, u) ? SAME[u] : u; };
export const isCurrency = (t) => { const u = unitOf(String(t).trim()); return CODES.includes(u) || /^[$¥]$/.test(u); };

const COMMA = /^([$¥]|USD|GBP|INR|CAD|AUD)$/; // money that is written with a comma for thousands
const by3 = (s, sep) => { const p = s.split(sep); return p.length > 1 && /^\d{1,3}$/.test(p[0]) && p.slice(1).every((x) => /^\d{3}$/.test(x)); };
const byIndia = (s) => /^\d{1,2}(,\d{2})+,\d{3}$/.test(s);
/**
 * Reads one number. null: it is none. {neg, unit, int, part, mark, both, code}. mark: the sign that must be the decimal one.
 * both: "1,234" alone can be one thousand or a little more than one. This holds its sign, and the column decides.
 * code: it starts with a zero, like a post code.
 */
export function amount(cell) {
  let t = String(cell).replace(/[\u00a0\u202f\u2009\u2007]/g, ' ').replace(/[−–]/g, '-').trim(), neg = false, signed = false, unit = '';
  if (/^\d{1,15}$/.test(t)) return { neg, unit, int: t, part: '', mark: '', both: '', code: t.length > 1 && t[0] === '0' };
  let m = /^(\d{1,15})([.,])(\d\d?)$/.exec(t);
  if (m) return { neg, unit, int: m[1], part: m[3], mark: m[2], both: '', code: false };
  if (!t || t.length > 60 || !/\d/.test(t)) return null;
  for (let k = 0; k < 6; k++) {
    if (/^\(.*\)$/.test(t)) { if (signed) return null; neg = signed = true; t = t.slice(1, -1); }
    else if (/^[-+]/.test(t)) { if (signed) return null; signed = true; neg = t[0] === '-'; t = t.slice(1); }
    else if ((m = FRONT.exec(t) ?? BACK.exec(t))) {
      const u = unitOf(m[1] ?? m[2] ?? m[3]);
      if (unit && unit !== u && !(unit === '$' && /^(USD|CAD|AUD|NZD|HKD|SGD|MXN)$/.test(u)) && !(u === '$' && CODES.includes(unit))) return null;
      if (!unit || unit === '$') unit = u;
      t = m.index ? t.slice(0, m.index) : t.slice(m[0].length);
    } else if (/^[\d., ]*\d-$/.test(t)) { if (signed) return null; neg = signed = true; t = t.slice(0, -1); }
    else break;
    t = t.trim();
  }
  const is = (int, part = '', mark = '', both = '') => ({ neg, unit, int: int || '0', part, mark, both, code: false });
  if (/^\d{1,40}$/.test(t)) return { ...is(t), code: !unit && !signed && t.length > 1 && t[0] === '0' };
  if ((m = /^(\d{1,20})(?:[.,](\d{1,20}))?e([+-]?\d{1,2})$/i.exec(t))) {
    const e = Number(m[3]), all = m[1] + (m[2] ?? ''), at = m[1].length + e;
    return at <= 0 ? is('0', '0'.repeat(-at) + all) : is(all.slice(0, at).padEnd(at, '0'), all.slice(at));
  }
  if ((m = /^(\d{1,3}(?:([ '’])\d{3})(?:\2\d{3})*)(?:([.,])(\d{1,20}))?$/.exec(t))) return is(m[1].replace(/\D/g, ''), m[4], m[3] ?? '');
  if (!/^[\d.,]{1,50}$/.test(t)) return null;
  const dots = t.split('.').length - 1, commas = t.split(',').length - 1;
  if (dots && commas) {
    const dec = t.lastIndexOf('.') > t.lastIndexOf(',') ? '.' : ',', at = t.lastIndexOf(dec), int = t.slice(0, at), part = t.slice(at + 1), group = dec === '.' ? ',' : '.';
    return !part.includes(group) && !int.includes(dec) && (by3(int, group) || (dec === '.' && byIndia(int))) ? is(int.replace(/\D/g, ''), part, dec) : null;
  }
  const sep = dots ? '.' : ',';
  if (dots + commas > 1) return by3(t, sep) || (sep === ',' && byIndia(t)) ? is(t.replace(/\D/g, ''), '', sep === ',' ? '.' : ',') : null;
  const [a, b] = t.split(sep);
  if (!a && !b) return null;
  if (b.length !== 3 || !/^[1-9]\d{0,2}$/.test(a)) return is(a, b, sep);
  return sep === ',' && COMMA.test(unit) ? is(a + b, '', '.') : is(a, b, '', sep); // "$1,200" is no $1.20
}

/* ---------- dates ---------- */

const MONTHS = new Map('jan january janv janvier|feb february fev fevr fevrier|mar march mars|apr april avr avril|may mai|jun june juin|jul july juil juillet|aug august aout|sep sept september septembre|oct october octobre|nov november novembre|dec december decembre'
  .split('|').flatMap((l, i) => l.split(' ').map((w) => [w, i + 1])));
export const monthOf = (word) => MONTHS.get(word) ?? 0;
const DAY = 86_400_000;
function utc(y, m, d) { const t = new Date(0); t.setUTCFullYear(y, m - 1, d); return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.getTime() : NaN; }
const year = (y) => (y.length === 2 ? Number(y) + (Number(y) < 70 ? 2000 : 1900) : Number(y));
const TIME = '(?:[T ,]+\\d{1,2}:\\d{2}(?::\\d{2}(?:\\.\\d+)?)?(?: ?[ap]m)?(?: ?(?:Z|UTC|[+-]\\d{2}:?\\d{2}))?)?$';
const ISO = new RegExp(`^(\\d{4})([-/.])(\\d{1,2})\\2(\\d{1,2})${TIME}`, 'i'), PAIR = new RegExp(`^(\\d{1,2})([-/.])(\\d{1,2})\\2(\\d{4}|\\d{2})${TIME}`, 'i');
/** Reads one date. null: it is none. {t} or, for 03/04/2026, {a, b, y, dot}: the column says which one is the month. span: 'month' when it names no day. */
export function dayOf(cell) {
  const s = String(cell).trim();
  if (s.length < 6 || s.length > 40 || !/\d/.test(s)) return null;
  let m;
  const at = (y, mo, d, more) => { const t = utc(y, mo, d); return Number.isNaN(t) ? null : { t, ...more }; };
  if ((m = ISO.exec(s))) return at(+m[1], +m[3], +m[4]);
  if ((m = PAIR.exec(s))) return { a: +m[1], b: +m[3], y: year(m[4]), dot: m[2] === '.' };
  if ((m = /^(\d{4})-(\d{2})$/.exec(s))) return at(+m[1], +m[2], 1, { span: 'month' });
  if ((m = /^(\d{1,2})\/(\d{4})$/.exec(s))) return at(+m[2], +m[1], 1, { span: 'month' });
  if (!/\p{L}{3}/u.test(s)) return null;
  const f = fold(s);
  if ((m = /^(\d{1,2})(?:er|st|nd|rd|th)?[ .-]+([a-z]+)\.?[ ,-]+(\d{4}|\d{2})$/.exec(f)) && monthOf(m[2])) return at(year(m[3]), monthOf(m[2]), +m[1]);
  if ((m = /^([a-z]+)\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/.exec(f)) && monthOf(m[1])) return at(+m[3], monthOf(m[1]), +m[2]);
  if ((m = /^([a-z]+)\.?[ -](\d{4})$/.exec(f)) && monthOf(m[1])) return at(+m[2], monthOf(m[1]), 1, { span: 'month' });
  return null;
}
const iso = (t) => { const d = new Date(t); return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
export const PERIODS = ['day', 'month', 'quarter', 'year'];
const periodOf = (t, p) => { const s = iso(t); return p === 'year' ? s.slice(0, 4) : p === 'month' ? s.slice(0, 7) : p === 'quarter' ? `${s.slice(0, 4)} Q${Math.ceil(+s.slice(5, 7) / 3)}` : s; };

/* ---------- opening a table ---------- */

// The words of a cell, as a person sees them.
export const shown = (T, raw) => {
  if (!T.typed || !raw) return raw ?? '';
  if (raw[0] === 'f') return '';
  if (raw[0] !== 'n') return raw.slice(1);
  const [n, u] = raw.slice(1).split('|');
  return !u ? n : u === '%' ? `${n}%` : `${n} ${u}`;
};
const opened = new WeakMap();
/** source: one of listTables(). Gives {label, problem, names, rows: [{n, c}], given: is there a header?, notes, doubt}. */
export function openTable(source) {
  if (!opened.has(source.kept)) opened.set(source.kept, inTime(() => read(source)));
  return { ...opened.get(source.kept), label: source.label };
}

function read({ kept }) {
  const T = { typed: !!kept.typed, problem: '', names: [], rows: [], given: false, head: 0, notes: [], doubt: false, columns: [], left: [] };
  if (kept.large) return { ...T, problem: 'large' };
  let rows = [];
  if (T.typed) {
    for (const line of kept.text ? kept.text.split('\n') : []) {
      tick(rows.length);
      let v; try { v = JSON.parse(line); } catch { return { ...T, problem: 'broken' }; }
      if (!Array.isArray(v) || !Number.isSafeInteger(v[0]) || v.some((x, i) => i && typeof x !== 'string')) return { ...T, problem: 'broken' };
      rows.push({ n: v[0], c: v.slice(1).map((x) => (x === 's' || (x[0] === 's' && !x.slice(1).trim()) ? '' : x)) });
    }
  } else {
    let src = kept.text.replace(/^\ufeff/, '');
    const said = /^sep=(.)\r?\n/i.exec(src); // a line for Excel, which does not count it
    if (said) src = src.slice(said[0].length);
    T.sep = said?.[1] ?? (kept.tabs ? '\t' : separator(src));
    try { rows = splitRows(src, T.sep).map((c, i) => ({ n: i + 1, c: c.map((x) => x.trim()) })); } catch (e) { if (e instanceof Broken) return { ...T, problem: 'quote', where: e.message }; throw e; }
  }
  const last = (c) => { let k = c.length; while (k && !c[k - 1]) k--; return k; };
  rows = rows.filter((r) => { const k = last(r.c); r.c.length = k; return k; });
  if (!rows.length) return { ...T, problem: 'empty' };
  if (rows.length > MOST.rows || rows.reduce((n, r) => n + r.c.length, 0) > MOST.cells) return { ...T, problem: 'large' };

  // The header is the first full row that holds words only. Titles above it hold fewer cells.
  const by = new Map();
  for (const r of rows.slice(0, 50)) by.set(r.c.length, (by.get(r.c.length) ?? 0) + 1);
  const wide = [...by].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0], full = (r) => r.c.filter(Boolean).length;
  const first = Math.max(0, rows.slice(0, 20).findIndex((r) => full(r) >= Math.max(1, Math.ceil(wide * 0.6))));
  const cells = rows[first].c.filter(Boolean).map((x) => ({ t: shown(T, x), x })), words = cells.filter(({ t, x }) => !(T.typed && 'dfe'.includes(x[0])) && !amount(t) && !dayOf(t)).length;
  T.given = rows.length > first + 1 && words > 0 && cells.every(({ t, x }) => !(T.typed && 'dfe'.includes(x[0])) && !dayOf(t) && (!amount(t) || /^(19|20)\d\d$/.test(t)));
  const head = T.given ? rows[first].c : [], body = rows.slice(T.given ? first + 1 : first);
  T.head = T.given ? rows[first].n : 0;
  const width = T.given ? head.length : wide;
  // More cells than the header has: a comma without quotes moved them, so nobody knows what stands under which name.
  const uneven = body.filter((r) => r.c.length > width).length;
  if (uneven > 1 && uneven > body.length * 0.2) return { ...T, problem: 'uneven' };
  if (width > MOST.columns) return { ...T, problem: 'large' };

  const given = Array.from({ length: width }, (_, i) => plain(shown(T, head[i] ?? '')) || `Column ${i + 1}`), times = new Map(), taken = new Set();
  for (const g of given) times.set(keyOf(g), (times.get(keyOf(g)) ?? 0) + 1);
  T.names = given.map((g) => { // two columns with one name get numbers, so that nobody takes one for the other
    if (times.get(keyOf(g)) === 1) return g;
    let k = 1; while (taken.has(`${keyOf(g)} (${k})`) || times.has(`${keyOf(g)} (${k})`)) k++;
    taken.add(`${keyOf(g)} (${k})`);
    return `${g} (${k})`;
  });
  T.rows = body;
  T.left = Array(body.length).fill('');
  const same = T.given ? JSON.stringify(head) : '';
  body.forEach((r, i) => { tick(i); if (r.c.length > width) T.left[i] = 'uneven'; else if (T.given && r.c.length === width && r.c[0] === head[0] && JSON.stringify(r.c) === same) T.left[i] = 'header'; });
  if (T.left.includes('uneven')) T.doubt = true;
  leaveTotals(T);
  return T;
}

/* ---------- rows with totals ---------- */

const TOTAL = /^(grand |overall |sub|sub |sub-|sous |sous-|net |general )?(totals?|totaux|sum|somme|summe|gesamt|gesamtsumme|zwischensumme|suma|somma|totale|totaal|итого|всего|合计|总计|小计|合計|小計)( general| generale?| ht| ttc| eur| usd| gbp| chf)? ?[:=]?$/;
const MEAN = /^(average|avg|mean|moyenne|median|mediane|minimum|maximum|count|durchschnitt|mittelwert|promedio|media)\.? ?[:=]?$/, SHORT = /^(min|max|nombre)\.? ?[:=]?$/;
const LOOSE = /(^|[ (-])(sub|sous-)?totals?([ :)-]|$)/;

// Marks rows that sum up others: T.left[i] = 'total'. One that is named like a total and does not add up raises a doubt.
function leaveTotals(T) {
  const { rows } = T, filled = (r) => r.c.filter(Boolean).length;
  const label = (r) => { const c = r.c.find((x) => x && (T.typed ? x[0] === 's' : !amount(x) && !dayOf(x))); return c === undefined ? '' : fold(shown(T, c)); };
  const some = rows.map((r, i) => { tick(i); const l = label(r); return !l ? '' : TOTAL.test(l) ? 'strict' : MEAN.test(l) ? 'mean' : SHORT.test(l) ? 'short' : LOOSE.test(l) ? 'loose' : ''; });
  const usual = [...rows.slice(0, 30)].map(filled).sort((a, b) => a - b)[Math.min(rows.length, 30) >> 1] ?? 0;
  const end = rows.length - 1;
  // A last row without any words, under rows that have them.
  if (rows.length > 2 && !some[end] && !label(rows[end]) && filled(rows[end]) < usual && label(rows[end - 1])) some[end] = 'bare';
  if (!some.some(Boolean)) return;
  let tail = rows.length;
  while (tail > 0 && some[tail - 1] && some[tail - 1] !== 'loose') tail--;
  const list = T.names.map((_, i) => column(T, i)).filter((c) => c.kind === 'number'), all = list.map(() => 0n), since = list.map(() => 0n);
  let n = 0, near = 0;
  rows.forEach((r, i) => {
    tick(i);
    if (T.left[i]) return;
    const kind = some[i], sparse = filled(r) < usual || r.c.length < usual;
    const least = kind === 'strict' ? 0 : 1; // one row above with the same number says little
    const adds = kind && list.some((c, k) => c.values[i] && ((n > least && c.values[i] === all[k]) || (near > least && c.values[i] === since[k])));
    const out = kind === 'strict' ? i >= tail || adds || sparse : kind === 'mean' ? i >= tail : kind === 'short' ? i >= tail && (sparse || some[i - 1] === 'mean' || T.left[i - 1] === 'total') : kind && adds;
    if (out) {
      T.left[i] = 'total';
      if (kind === 'strict' && !adds && list.some((c) => c.values[i])) { T.notes.push({ k: 'unsure', row: r.n, name: plain(shown(T, r.c.find(Boolean)), 40) }); if (!sparse) T.doubt = true; }
      near = 0; since.fill(0n);
      return;
    }
    if (kind === 'strict' || (kind && i === end)) { T.notes.push({ k: 'maybe', row: r.n, name: plain(shown(T, r.c.find(Boolean)), 40) }); T.doubt = true; }
    n++; near++;
    list.forEach((c, k) => { const v = c.values[i]; if (v) { all[k] += v; since[k] += v; } });
  });
}

/* ---------- a column ---------- */

const BLANK = /^(|-+|—|–|n\/?a|null|none|nan)$/i;
/**
 * {kind: 'number' | 'date' | 'text', values, state, ...}. state[i]: 0 empty, 1 read, 2 cannot be read. Numbers are whole numbers
 * of 1/10^scale, so that sums are exact. units[i]: a currency, '%' or ''. guess: two readings are possible, and nothing decides.
 */
export function column(T, i) {
  return T.columns[i] ??= readColumn(T, i);
}
function readColumn(T, i) {
  const n = T.rows.length, nums = Array(n), days = Array(n), blank = Array(n), notes = [];
  let filled = 0, numbers = 0, dates = 0, codes = 0;
  for (let r = 0; r < n; r++) {
    tick(r);
    const raw = T.rows[r].c[i] ?? '', t = T.typed ? raw[0] : 's';
    if (!raw) { blank[r] = true; continue; }
    if (T.typed && t !== 's') {
      filled++;
      if (t === 'd') { days[r] = dayOf(raw.slice(1)); if (days[r]) dates++; }
      else if (t === 'n') { const [v, u = ''] = raw.slice(1).split('|'), a = amount(v); if (a) { if (a.both) { a.both = ''; a.mark = ''; } a.typed = true; nums[r] = { ...a, code: false, unit: u && unitOf(u) }; numbers++; } }
      continue;
    }
    const s = T.typed ? raw.slice(1) : raw;
    if (BLANK.test(s)) { blank[r] = true; continue; }
    filled++;
    const d = dayOf(s), a = d ? null : amount(s);
    if (d) { days[r] = d; dates++; } else if (a) { nums[r] = a; numbers++; if (a.code) codes++; }
  }
  const kind = !filled || codes ? 'text' : dates >= filled * 0.6 ? 'date' : numbers >= filled * 0.6 ? 'number' : 'text';
  const C = { kind, filled, numbers, name: T.names[i], values: Array(n).fill(null), state: new Uint8Array(n), units: null, scale: 0, guess: false, notes };
  if (kind === 'text') { for (let r = 0; r < n; r++) C.state[r] = T.rows[r].c[i] ? (T.typed && 'ef'.includes(T.rows[r].c[i][0]) ? 2 : 1) : 0; return C; }

  if (kind === 'date') {
    let dm = 0, md = 0, open = 0, dot = 0, eg = '';
    for (const d of days) if (d?.a) { if (d.a > 12) dm++; else if (d.b > 12) md++; else if (d.dot) dot++; else if (d.a !== d.b) { open++; eg ||= `${pad(d.a)}/${pad(d.b)}/${d.y}`; } }
    const order = dm && md ? '' : md ? 'md' : 'dm';
    if ((dm && md) || (md && dot)) C.guess = true; // both orders in one column: then 03/04 says nothing
    else if (open && !dm && !md && !dot) { C.guess = true; notes.push({ k: 'dayfirst', column: C.name, eg }); }
    for (let r = 0; r < n; r++) {
      const d = days[r];
      if (blank[r]) continue;
      const t = !d ? NaN : !d.a ? d.t : d.a > 12 || d.dot ? utc(d.y, d.b, d.a) : d.b > 12 ? utc(d.y, d.a, d.b) : order === 'md' ? utc(d.y, d.a, d.b) : order ? utc(d.y, d.b, d.a) : NaN;
      if (Number.isNaN(t)) C.state[r] = 2; else { C.values[r] = t; C.state[r] = 1; }
    }
    return C;
  }

  const marks = new Set(), open = new Set();
  let eg = '';
  for (const a of nums) if (a) { if (a.mark && !a.typed) marks.add(a.mark); if (a.both) { open.add(a.both); eg ||= a.int + a.both + a.part; } }
  let dec = marks.size === 1 ? [...marks][0] : '';
  if (open.size && !dec) {
    const other = marks.size ? '' : usualMark(T, i);
    dec = other || (marks.size || open.size > 1 ? '' : T.sep === ';' ? ',' : '.');
    if (!other) C.guess = true;
    if (dec) notes.push({ k: other ? 'like' : 'guess', column: C.name, eg, as: open.has(dec) ? eg.replace(',', '.') : eg.replace(/[.,]/, '') });
    else notes.push({ k: 'both', column: C.name, eg });
  }
  let scale = 0;
  for (let r = 0; r < n; r++) {
    const a = nums[r];
    if (!a) continue;
    if (a.both) { if (!dec) { nums[r] = null; continue; } if (a.both !== dec) { a.int += a.part; a.part = ''; } }
    if (a.part.length > 20 || a.int.length > 45) { nums[r] = null; continue; }
    scale = Math.max(scale, a.part.length);
  }
  C.scale = scale;
  const units = new Map();
  C.units = Array(n).fill('');
  for (let r = 0; r < n; r++) {
    tick(r);
    if (blank[r]) continue;
    const a = nums[r];
    if (!a) { C.state[r] = 2; continue; }
    const v = BigInt(a.int + a.part) * TEN[scale - a.part.length];
    C.values[r] = a.neg ? -v : v;
    C.state[r] = 1;
    C.units[r] = a.unit;
    units.set(a.unit, (units.get(a.unit) ?? 0) + 1);
  }
  // "$1,200" in the first row and bare numbers below it is one currency. "12%" and "0.5" are two kinds of number.
  if (units.size === 2 && units.has('') && !units.has('%')) {
    const u = [...units.keys()].find(Boolean);
    C.bare = C.units.map((x, r) => C.state[r] === 1 && !x);
    notes.push({ k: 'bare', column: C.name, unit: u, n: units.get('') });
    for (let r = 0; r < n; r++) if (C.state[r] === 1) C.units[r] = u;
    units.delete('');
  }
  C.unitList = [...units.keys()];
  return C;
}
// How the other columns write their decimals: '.' or ',', or '' when they do not say.
function usualMark(T, not) {
  const marks = new Set();
  for (const r of T.rows.slice(0, 300)) r.c.forEach((x, i) => { if (i === not || !x || (T.typed && x[0] !== 's')) return; const a = amount(T.typed ? x.slice(1) : x); if (a?.mark && !dayOf(x)) marks.add(a.mark); });
  return marks.size === 1 ? [...marks][0] : '';
}

/* ---------- the calculation ---------- */

export const OPS = ['sum', 'average', 'median', 'min', 'max', 'count', 'distinct', 'rows'];
export const TESTS = ['=', 'not', 'contains', '>', '<', '>=', '<=', 'from', 'until'];

/** rows 2, 3, 4 and 7 as "2-4, 7". Not more than `most` pieces. */
export function ranges(list, most = 24) {
  const out = [];
  for (let i = 0; i < list.length;) {
    let k = i;
    while (list[k + 1] === list[k] + 1) k++;
    if (out.length === most) return `${out.join(', ')}...`;
    out.push(k === i ? `${list[i]}` : `${list[i]}-${list[k]}`);
    i = k + 1;
  }
  return out.join(', ');
}

function number(v, d, scale, unit, places) { // v / (d * 10^scale) as text, and whether that is all of it
  const x = frac(v, d * TEN[scale]), y = d === 1n ? x : roundTo(x, frac(BigInt(places))), exact = x.n === y.n && x.d === y.d;
  let t = decimal(y).text;
  if (d === 1n && scale && scale <= 2) t = `${t}${t.includes('.') ? '' : '.'}`.padEnd((t.includes('.') ? t.indexOf('.') : t.length) + 1 + scale, '0');
  return { text: !unit ? t : unit === '%' ? `${t}%` : /^[$¥]$/.test(unit) ? t.replace(/^-?/, (m) => m + unit) : `${t} ${unit}`, exact };
}

// One filter as a function of the row: true, false, or null when the cell cannot be read.
function test(T, { c, is, value }) {
  const C = column(T, c), name = `"${T.names[c]}"`, op = is === 'from' ? '>=' : is === 'until' ? '<=' : is, raw = String(value ?? '').trim();
  if (is === 'contains') { const want = keyOf(raw); if (!want) wrong('Say what the cells should contain.'); return (r) => keyOf(shown(T, T.rows[r].c[c])).includes(want); }
  if (C.kind === 'text' || ((op === '=' || op === 'not') && !raw)) {
    if (op !== '=' && op !== 'not') wrong(`${name} holds text, so "${is}" does not work there. Use =, not or contains.`);
    const want = keyOf(raw);
    return (r) => (keyOf(shown(T, T.rows[r].c[c])) === want) === (op === '=');
  }
  let lo, hi; // the value stands for everything from lo up to, but not including, hi
  if (C.kind === 'date') {
    const y = /^(\d{4})$/.exec(raw), d = y ? { t: utc(+y[1], 1, 1) } : dayOf(raw);
    if (!d || d.a !== undefined || Number.isNaN(d.t)) wrong(`${name} holds dates. Write the date like 2026-03-31, 2026-03 or 2026.`);
    const next = new Date(d.t);
    lo = d.t;
    hi = y ? utc(+y[1] + 1, 1, 1) : d.span ? next.setUTCMonth(next.getUTCMonth() + 1) : lo + DAY;
  } else {
    if (is === 'from' || is === 'until') wrong(`${name} holds numbers, not dates.`);
    const a = amount(raw);
    if (!a || a.both === ',') wrong(`${name} holds numbers. Write the number like 1234.5, without a sign for thousands.`);
    if (a.unit && !C.unitList.includes(a.unit)) wrong(`${name} does not hold ${a.unit}.`);
    if (C.unitList.length > 1 && op !== '=' && op !== 'not' && !a.unit) wrong(`${name} holds ${C.unitList.map((u) => u || 'numbers without a unit').join(' and ')}. Give the number with its unit.`);
    const v = BigInt(a.int + a.part) * (a.neg ? -1n : 1n), more = Math.max(0, a.part.length - C.scale);
    lo = hi = more ? null : v * TEN[C.scale - a.part.length];
    if (more) { const k = TEN[more]; return (r) => (C.state[r] === 1 ? pass(op, C.values[r] * k, v, v, true) && (!a.unit || C.units[r] === a.unit) : C.state[r] ? null : op === 'not'); }
    if (a.unit) return (r) => (C.state[r] === 1 ? C.units[r] === a.unit && pass(op, C.values[r], lo, hi, true) : C.state[r] ? null : op === 'not');
  }
  return (r) => (C.state[r] === 1 ? pass(op, C.values[r], lo, hi, lo === hi) : C.state[r] ? null : op === 'not');
}
const pass = (op, v, lo, hi, point) => { const inside = point ? v === lo : v >= lo && v < hi; return op === '=' ? inside : op === 'not' ? !inside : op === '<' ? v < lo : op === '>=' ? v >= lo : op === '>' ? (point ? v > lo : v >= hi) : (point ? v <= lo : v < hi); };

/**
 * query: {op, c, by, period, where: [{c, is, value}], order: 'desc' | 'asc' | '', top}. c and by are places of columns, or null.
 * Gives plain data: {file, what, head, rows, total, groups, ties, exact, used, all, rowList, sample, skipped, out, notes}.
 */
export const calculate = (T, query) => inTime(() => work(T, query));
function work(T, { op, c = null, by = null, period = '', where = [], order = '', top = 0 }) {
  const { rows } = T, C = c === null ? null : column(T, c), G = by === null ? null : column(T, by), name = C && `"${T.names[c]}"`;
  if (T.problem) wrong(PROBLEMS[T.problem](T));
  if (!OPS.includes(op)) wrong(`do must be one of ${OPS.join(', ')}.`);
  if (c === null && op !== 'count' && op !== 'rows') wrong(`Say which column. ${told(T)}`);
  if (where.length > MOST.filters) wrong(`At most ${MOST.filters} filters.`);
  const math = ['sum', 'average', 'median', 'min', 'max'].includes(op), dated = C?.kind === 'date' && (op === 'min' || op === 'max');
  if (math && C.kind !== 'number' && !dated) wrong(C.kind === 'date' ? `${name} holds dates. Dates have a min and a max, no ${op}.` : `${name} is not a column of numbers: ${C.numbers} of its ${C.filled} filled cells can be read as numbers. ${told(T)}`);
  if (period && G?.kind !== 'date') wrong(`Kabto can group by ${period} only in a column of dates.${G ? ` "${T.names[by]}" holds ${G.kind === 'text' ? 'text' : 'numbers'}.` : ''} ${told(T)}`);

  const tests = where.map((w) => test(T, w)), skipped = new Map(), used = [];
  const skip = (why, r, i = null) => { const s = skipped.get(why) ?? { why, n: 0, list: [], eg: '' }; s.n++; if (s.list.length < 200) s.list.push(rows[r].n); if (i !== null) s.eg ||= plain(shown(T, rows[r].c[i]), 40); skipped.set(why, s); };
  let all = 0, out = 0;
  const groups = new Map(), split = math && !dated && C.unitList.length > 1;
  for (let r = 0; r < rows.length; r++) {
    tick(r);
    if (T.left[r]) { skip(T.left[r], r); continue; }
    all++;
    let fits = true;
    for (let k = 0; k < tests.length && fits; k++) { const y = tests[k](r); if (y === null) { skip('unreadable', r, where[k].c); fits = null; } else if (!y) fits = false; }
    if (fits === null) continue;
    if (!fits) { out++; continue; }
    if (C && C.state[r] !== 1 && op !== 'rows') { skip(C.state[r] ? 'unreadable' : 'empty', r, C.state[r] ? c : null); continue; }
    let key = '', label = '';
    if (G) {
      if (G.state[r] === 2 && G.kind !== 'text') { skip('unreadable', r, by); continue; }
      if (G.state[r] === 1) { label = G.kind === 'date' ? periodOf(G.values[r], period || 'day') : plain(shown(T, rows[r].c[by]), 80); key = G.kind === 'number' ? `${G.values[r]} ${G.units[r]}` : G.kind === 'date' ? label : keyOf(shown(T, rows[r].c[by])); }
    } else if (split) key = label = C.units[r] || '(no unit)';
    used.push(r);
    let g = groups.get(key);
    if (!g) { if (groups.size >= MOST.groups) wrong(`There are more than ${MOST.groups} groups. Choose another column to group by.`); groups.set(key, g = { label, at: G && G.state[r] === 1 && G.kind !== 'text' ? G.values[r] : null, unit: math && !dated ? C.units[r] : '', list: [], spell: null }); }
    else if (G && G.kind === 'text' && g.label !== label && !g.spell) g.spell = label;
    if (split && G && g.unit !== C.units[r]) wrong(`${name} holds ${C.unitList.map((u) => u || 'numbers without a unit').join(' and ')}. They cannot be added. Ask without a group, or filter ${name} for one of them.`);
    g.list.push(r);
  }
  const what = { op, column: c === null ? '' : T.names[c], by: by === null ? '' : T.names[by], period: G?.kind === 'date' ? period || 'day' : '', where: where.map((w) => ({ column: T.names[w.c], is: w.is, value: plain(w.value, 60) })), top: top || 0, order };
  const base = { file: T.label, what, used: used.length, all, out, rowList: ranges(used.map((r) => rows[r].n)), skipped: [...skipped.values()].map((s) => ({ why: s.why, n: s.n, rows: ranges(s.list, 8), eg: s.eg })) };
  const notes = [...T.notes, ...new Set([C, G, ...where.map((w) => column(T, w.c))].filter(Boolean).flatMap((x) => x.notes.map((m) => (m.k === 'bare' ? { ...m, n: used.filter((r) => x.bare[r]).length } : m)).filter((m) => m.k !== 'bare' || m.n)))];
  if (split) notes.push({ k: 'units', column: T.names[c], units: C.unitList.map((u) => u || '(no unit)').join(', ') });
  const money = math && !dated && currencies(T, used, [c, by, ...where.map((w) => w.c)]);
  if (money) notes.push({ k: 'currency', column: money.name, units: money.list.join(', ') });
  const looks = [...new Set([by, c, ...where.map((w) => w.c), ...T.names.keys()].filter((x) => x !== null))].slice(0, op === 'rows' ? 8 : Math.max(4, 2 + where.length));
  const cells = (r) => [String(rows[r].n), ...looks.map((i) => plain(shown(T, rows[r].c[i]), 60))];
  const sampleOf = (list) => ({ head: looks.map((i) => T.names[i]), rows: list.slice(0, 20).map(cells) });

  if (op === 'rows') {
    const list = [...used];
    if (C) { const v = (r) => (C.kind === 'text' ? keyOf(shown(T, rows[r].c[c])) : C.values[r]), way = order === 'asc' ? 1 : -1; const there = list.filter((r) => C.state[r] === 1); list.splice(0, list.length, ...there.sort((a, b) => { const x = v(a), y = v(b); return x < y ? -way : x > y ? way : a - b; })); for (const r of used) if (C.state[r] !== 1) skip(C.state[r] ? 'unreadable' : 'empty', r, C.state[r] ? c : null); if (split) wrong(`${name} holds ${C.unitList.map((u) => u || 'numbers without a unit').join(' and ')}. They cannot be put in one order.`); }
    const n = Math.min(top || 10, MOST.shown), most = sampleOf(list);
    return { ...base, skipped: [...skipped.values()].map((s) => ({ why: s.why, n: s.n, rows: ranges(s.list, 8), eg: s.eg })), used: list.length, head: ['', ...most.head], rows: list.slice(0, n).map(cells), groups: list.length, ties: 0, total: '', exact: true, sample: null, notes };
  }

  let exact = true;
  const places = (C?.scale ?? 0) + 2;
  const value = (list, unit) => {
    if (op === 'count') return { v: BigInt(list.length), text: String(list.length) };
    if (op === 'distinct') { const n = new Set(list.map((r) => (C.kind === 'number' ? `${C.values[r]} ${C.units[r]}` : C.kind === 'date' ? C.values[r] : keyOf(shown(T, rows[r].c[c]))))).size; return { v: BigInt(n), text: String(n) }; }
    if (op === 'min' || op === 'max') {
      let best = C.values[list[0]];
      for (const r of list) if (op === 'min' ? C.values[r] < best : C.values[r] > best) best = C.values[r];
      return { v: best, text: dated ? iso(best) : number(best, 1n, C.scale, unit).text };
    }
    let v, d = 1n;
    if (op === 'median') {
      const s = list.map((r) => C.values[r]).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)), m = s.length >> 1;
      [v, d] = s.length % 2 ? [s[m], 1n] : [s[m - 1] + s[m], 2n];
    } else { v = 0n; for (const r of list) v += C.values[r]; if (op === 'average') d = BigInt(list.length); }
    const t = number(v, d, C.scale, unit, places);
    exact &&= t.exact;
    return { v, d, text: t.text };
  };
  if (!used.length) return { ...base, head: [], rows: [], groups: 0, ties: 0, total: '', exact: true, sample: null, notes };
  let list = [...groups.values()].map((g) => ({ ...g, ...value(g.list, g.unit) }));
  const less = (a, b) => { const x = a.d === undefined || typeof a.v === 'number' ? a.v : a.v * (b.d ?? 1n), y = b.d === undefined || typeof b.v === 'number' ? b.v : b.v * (a.d ?? 1n); return x < y ? -1 : x > y ? 1 : 0; };
  const way = order || (top ? 'desc' : '');
  if (way) list.sort((a, b) => (way === 'desc' ? less(b, a) : less(a, b))); // rows that are equal stay in the order of the table
  else if (G && G.kind !== 'text') list.sort((a, b) => (a.at === null ? 1 : b.at === null ? -1 : a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  if (split && (way || top)) wrong(`${name} holds ${C.unitList.map((u) => u || 'numbers without a unit').join(' and ')}. They cannot be put in one order.`);
  const spelled = list.filter((g) => g.spell);
  if (spelled.length) notes.push({ k: 'spelled', column: T.names[by], eg: `${spelled[0].label}, ${spelled[0].spell}`, n: spelled.length });
  const many = list.length, most = Math.min(top || MOST.shown, MOST.shown), cutAt = list[most - 1];
  const ties = top && many > most ? list.slice(most).filter((g) => !less(g, cutAt)).length : 0;
  const total = G && ['sum', 'count'].includes(op) ? value(used, split ? '' : list[0].unit).text : '';
  const held = !G && !split && (op === 'min' || op === 'max') ? used.filter((r) => C.values[r] === list[0].v) : [];
  if (held.length) notes.push({ k: 'held', rows: ranges(held.map((r) => rows[r].n), 5), n: held.length });
  return {
    ...base, head: [what.by, op === 'count' ? '' : what.column, ''], rows: list.slice(0, most).map((g) => [G && !g.label ? '' : g.label, g.text, String(g.list.length)]),
    groups: many, ties, total, exact, sample: sampleOf(held.length ? held : used), notes,
  };
}

// A column beside this one that names several currencies: then a sum of the numbers alone may mix them.
function currencies(T, used, not) {
  for (let i = 0; i < T.names.length; i++) {
    if (not.includes(i)) continue;
    const seen = new Set();
    let sure = true;
    for (const r of used) { const t = shown(T, T.rows[r].c[i]); if (!t) continue; if (!isCurrency(t)) { sure = false; break; } seen.add(unitOf(t.trim())); }
    if (sure && seen.size > 1) return { i, name: T.names[i], list: [...seen].slice(0, 6) };
  }
  return null;
}

/* ---------- in words, for a model ---------- */

const PROBLEMS = {
  large: () => `This table is too large to work out here: at most ${MOST.rows.toLocaleString('en-US')} rows, ${MOST.columns} columns and ${MOST.text / 1e6} million characters.`,
  broken: () => 'The rows of this table cannot be read.',
  empty: () => 'This table has no rows.',
  quote: (T) => `A quotation mark that opens near row ${T.where} is never closed, so nobody can say where the cells end. Nothing was worked out.`,
  uneven: () => 'Many rows have more cells than the header has names. The cells may have moved, for example because of commas inside numbers without quotes. Nothing was worked out.',
};
const KIND = { number: 'numbers', date: 'dates', text: 'text' };
const told = (T) => `The columns are: ${T.names.slice(0, 40).map((n, i) => `"${n}" (${KIND[column(T, i).kind]})`).join(', ')}${T.names.length > 40 ? '...' : ''}.`;
const rowsOf = (n) => `${n} row${Number(n) === 1 ? '' : 's'}`;
const OP = { sum: 'Sum', average: 'Average', median: 'Median', min: 'Smallest value', max: 'Largest value', count: 'Number of rows', distinct: 'Number of different values', rows: 'Rows' };
const IS = { '=': 'is', not: 'is not', from: 'from', until: 'until' };
function title({ op, column: c, by, period, where, top, order }) {
  return [`${OP[op]}${!c ? '' : op === 'rows' ? `, sorted by "${c}"` : op === 'count' ? ` with a value in "${c}"` : ` of "${c}"`}`, by && `for each ${period ? `${period} of "${by}"` : `"${by}"`}`, where.length && `where ${where.map((w) => `"${w.column}" ${IS[w.is] ?? w.is} "${w.value}"`).join(' and ')}`, top && op !== 'rows' && `the ${top} ${order === 'asc' ? 'smallest' : 'largest'}`].filter(Boolean).join(', ');
}
const NOTE = {
  guess: (n) => `Numbers like ${n.eg} in "${n.column}" can be read in two ways, and nothing in the table decides. They were read as ${n.as}. Say so in the answer.`,
  like: (n) => `Numbers like ${n.eg} in "${n.column}" were read as ${n.as}, because other columns write their decimals that way.`,
  both: (n) => `"${n.column}" writes numbers in two ways, so numbers like ${n.eg} were left out.`,
  dayfirst: (n) => `Dates like ${n.eg} in "${n.column}" were read with the day first. Nothing in the column decides that. Say so in the answer.`,
  bare: (n) => `${n.n} of the numbers in "${n.column}" name no currency. They were counted as ${n.unit}.`,
  units: (n) => `"${n.column}" holds several units (${n.units}). They were not added together.`,
  currency: (n) => `The column "${n.column}" names several currencies (${n.units}). If these numbers are money, this result mixes them: group or filter by "${n.column}".`,
  spelled: (n) => `Capitals and spaces do not count in "${n.column}": ${n.eg} are one group.`,
  held: (n) => `It stands in row ${n.rows}.`,
  unsure: (n) => `Row ${n.row} ("${n.name}") was left out as a total, but its numbers are not the sum of the rows above.`,
  maybe: (n) => `Row ${n.row} ("${n.name}") may be a total. It was counted as an ordinary row.`,
  each: () => 'Each row was counted as one.',
};
const WHY = { total: (s) => `${rowsOf(s.n)} with a total`, header: (s) => `${rowsOf(s.n)} that repeat the header`, uneven: (s) => `${rowsOf(s.n)} with more cells than the header`, empty: (s) => `${rowsOf(s.n)} without a value`, unreadable: (s) => `${rowsOf(s.n)} that cannot be read${s.eg ? `, such as "${s.eg}"` : ''}` };

/** The result for a model: what was worked out, the rows it comes from, and what was left out. */
export function toText(R) {
  const out = [`Worked out by Kabto on the cells of ${R.file}. ${title(R.what)}:`], { op } = R.what;
  if (!R.used) out.push('No row fits, so there is no result.');
  else if (op === 'rows') { out.push(...R.rows.map(([n, ...c]) => `- row ${n}: ${R.head.slice(1).map((h, i) => `${h}: ${c[i] || '(empty)'}`).join(', ')}`)); if (R.groups > R.rows.length) out.push(`... and ${R.groups - R.rows.length} more.`); }
  else if (R.rows.length === 1 && !R.what.by && !R.rows[0][0]) out.push(`${R.rows[0][1]}${R.exact ? '' : ' (rounded)'}`);
  else {
    out.push(...R.rows.map(([l, v, n]) => `- ${l || '(empty)'}: ${v}${op === 'count' ? '' : ` (${rowsOf(n)})`}`));
    if (R.groups > R.rows.length) out.push(`... and ${R.groups - R.rows.length} more groups.${R.ties ? ` ${R.ties} of them have the same value as the last one here.` : ''}`);
    if (R.total) out.push(`All groups together: ${R.total}`);
    if (!R.exact) out.push('Some values are rounded.');
  }
  out.push(`Rows used: ${R.used} of ${R.all}${R.out ? `, ${R.out} did not fit the filter` : ''}.${R.rowList ? ` Row numbers: ${R.rowList}.` : ''}`);
  if (R.skipped.length) out.push(`Left out: ${R.skipped.map((s) => `${WHY[s.why](s)} (row ${s.rows})`).join('; ')}.`);
  out.push(...R.notes.map((n) => NOTE[n.k](n)));
  return out.join('\n');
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
    skipped: list(v.skipped, 8).filter((s) => isObject(s) && Object.hasOwn(WHY, s.why)).map((s) => ({ why: s.why, n: int(s.n), rows: str(s.rows), eg: str(s.eg) })),
    notes: list(v.notes, 12).filter((n) => isObject(n) && Object.hasOwn(NOTE, n.k)).map((n) => ({ k: n.k, ...Object.fromEntries(['column', 'eg', 'as', 'unit', 'units', 'name', 'rows'].filter((k) => typeof n[k] === 'string').map((k) => [k, str(n[k])])), n: int(n.n), row: int(n.row) })),
  };
}

/* ---------- the tables of a chat ---------- */

/** files: [{name, tables}]. The same table twice counts once, and two with one name get numbers. */
export function listTables(files) {
  const out = [], seen = new Set();
  for (const f of files) for (const kept of f.tables ?? []) {
    const at = kept.at.replace(/^sheet /, ''), file = plain(f.name, 100), id = `${file}\n${at}\n${kept.text.length}\n${kept.text}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ file, at: plain(at, 60), kept, label: (f.tables.length > 1 && at) ? `"${file}", sheet "${plain(at, 60)}"` : `"${file}"` });
  }
  return out.map((t, i) => { const same = out.filter((o) => o.label === t.label); return same.length > 1 ? { ...t, label: `${t.label} (${same.indexOf(out[i]) + 1})` } : t; });
}

let now = []; // the tables of the question that is being answered
export const giveTables = (files = []) => { now = files.some((f) => f.tables?.length) ? listTables(files) : []; };

function find(list, name, what, all) { // a name as a model writes it: whole, without its accents, or a part that only one has
  const want = keyOf(name).replace(/^"|"$/g, ''), low = fold(want);
  for (const fits of [(n) => keyOf(n) === want, (n) => fold(n) === low, (n) => fold(n).includes(low)]) {
    const hit = list.map((n, i) => (fits(n) ? i : -1)).filter((i) => i >= 0);
    if (hit.length === 1) return hit[0];
    if (hit.length > 1) wrong(`Several ${what}s fit "${show(name, 40)}": ${hit.slice(0, 8).map((i) => `"${list[i]}"`).join(', ')}. Write the whole name.`);
  }
  return wrong(`There is no ${what} "${show(name, 40)}". ${all()}`);
}

function describe(T) {
  if (T.problem) return `${T.label}: ${PROBLEMS[T.problem](T)}`;
  const n = T.left.filter((x) => !x).length, first = T.rows.find((_, i) => !T.left[i]);
  return `${T.label}: ${rowsOf(n)}${T.given ? `, names in row ${T.head}` : ', without a row of names'}. ${told(T)}${first ? ` Row ${first.n}: ${T.names.slice(0, 40).map((_, i) => plain(shown(T, first.c[i]), 40) || '(empty)').join(' | ')}` : ''}`;
}

const say = (v) => (v === undefined || v === null ? '' : typeof v === 'object' ? wrong('Write names and values as text or numbers.') : String(v).trim());
const run = guarded((args) => inTime(() => {
  if (!now.length) wrong('No table is attached to this chat.');
  const op = keyOf(say(args.do) || 'columns').replace(/^(total|add)$/, 'sum').replace(/^(avg|mean)$/, 'average').replace(/^(list|sort)$/, 'rows');
  const names = () => `The tables are: ${now.map((t) => t.label).join(', ')}.`;
  if (op === 'columns' && !say(args.table)) return now.slice(0, 8).map((t) => describe(openTable(t))).join('\n\n');
  const T = openTable(now[say(args.table) ? find(now.map((t) => t.label.replace(/"/g, '')), say(args.table), 'table', names) : now.length > 1 ? wrong(`Say which table. ${names()}`) : 0]);
  if (op === 'columns') return describe(T);
  if (T.problem) wrong(PROBLEMS[T.problem](T));
  const at = (v) => (say(v) ? find(T.names, say(v), 'column', () => told(T)) : null);
  const where = (Array.isArray(args.where) ? args.where : args.where ? [args.where] : []).map((w) => {
    if (w === null || typeof w !== 'object') wrong('A filter looks like {"column": "Country", "is": "=", "value": "Spain"}.');
    const is = keyOf(say(w.is) || '=').replace(/^(==|is|equals)$/, '=').replace(/^(!=|<>|is not)$/, 'not').replace(/^(to|to date)$/, 'until');
    if (!TESTS.includes(is)) wrong(`is must be one of ${TESTS.join(' ')}.`);
    return { c: at(w.column) ?? wrong('A filter needs a column.'), is, value: say(w.value) };
  });
  const period = keyOf(say(args.period)), top = say(args.top) ? Number(args.top) : 0, order = keyOf(say(args.order)).replace(/^(largest|descending).*/, 'desc').replace(/^(smallest|ascending).*/, 'asc');
  if (period && !PERIODS.includes(period)) wrong(`period must be one of ${PERIODS.join(', ')}.`);
  if (!Number.isInteger(top) || top < 0 || top > MOST.shown) wrong(`top must be a whole number from 1 to ${MOST.shown}.`);
  if (order && order !== 'desc' && order !== 'asc') wrong('order must be desc or asc.');
  return toText(calculate(T, { op, c: at(args.column), by: at(args.by), period, where, order, top }));
}));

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
    run,
  }],
};
export { Wrong };
