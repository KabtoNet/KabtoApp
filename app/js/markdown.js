// markdown.js: turns untrusted model text into DOM nodes.
//
// Rules this file keeps:
// - Nodes come only from createElement and text nodes. Text is never parsed as HTML.
// - Links are https only, carry no user:password part, and show where they really go.
// - Nothing is loaded by rendering: an image becomes a link.
// - Every scan moves forward, so time grows in line with the length of the text.
// - Nesting is capped, so hostile text cannot build a DOM deep enough to break layout.
// - What is shown is what is copied: control characters are removed everywhere, invisible ones from code.
//
// - A formula is drawn when math.js knows all of it. Otherwise its source is shown as it was written.
//
// Classes for app.css: .md-code, .md-code-head, .md-lang, .md-copy, .md-table, .md-table-box, .md-host, .md-math

import { math } from './math.js';

const MAX_BLOCK_DEPTH = 6;   // lists and quotes inside each other
const MAX_INLINE_OPEN = 8;   // bold and italic markers open at once
const MAX_URL = 2048;

// Characters that reorder the text around them: they can make an address or a command read differently.
const BIDI = /[\u202A-\u202E\u2066-\u2069]/g;
// Control characters, except tab and the line breaks. Pasted into a terminal, "ESC [201~" ends the paste early
// and the next line runs at once.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
// Characters nobody can see. In running text some are honest (emoji, Arabic, Hebrew); in code they only hide something.
const INVISIBLE = /[\u00AD\u061C\u180E\u200B\u200E\u200F\u2060-\u2064\uFEFF\u{E0000}-\u{E007F}]/gu;
const ESCAPABLE = '\\`*_{}[]()#+-.!|~<>"\':;,/?@&=%$^';
const SPACE = /\s/;
const WORD = /[\p{L}\p{N}_]/u;

/** The text without characters that act instead of being read. Use it for anything that goes to the clipboard. */
export const clean = (text) => String(text ?? '').replace(BIDI, '').replace(CONTROL, '');

/**
 * @param {string} text  Markdown, possibly cut off in the middle.
 * @param {{copyLabel?: string, copiedLabel?: string}} [options]
 * @returns {DocumentFragment}
 */
export function render(text, { copyLabel = 'Copy', copiedLabel = 'Copied', tableLabel = 'Copy table' } = {}) {
  const out = document.createDocumentFragment();
  const lines = clean(text).split(/\r\n|\r|\n/);
  blocks(lines, out, 0, false, { copyLabel, copiedLabel, tableLabel });
  return out;
}

// How far a text that still grows is finished: the start of its last block that follows an empty line, outside of code and
// formulas. `from`: what this said before, for the same text.
function settled(text, from) {
  let at = from, fence = null, empty = false, listed = false; // listed: a list may be open since `at`
  for (let i = from, end; (end = text.indexOf('\n', i)) >= 0; i = end + 1) {
    const line = text.slice(i, end).trimEnd(), begin = line.trimStart();
    if (line.includes('\r')) return from;
    if (fence) {
      if (line && indentOf(line) < fence.indent) return at; // code in a list, and a line that may end the list
      if (closesFence(line, fence)) fence = null;
      empty = false;
      continue;
    }
    fence = fenceOf(line);
    // A list begins a new part too, when no list is open: after an empty line, or where it ends a paragraph.
    const item = fence ? null : itemOf(line), begins = item && !listed && !item.indent && !line.includes('|') && item.rest.trim() && (empty || !item.ordered || item.start === 1);
    if (begins || (empty && /^[\p{L}#`~|]/u.test(line)) || fence?.indent === 0) { at = i; listed = false; }
    listed ||= !!item;
    const close = begin.startsWith('$$') ? '$$' : begin.startsWith('\\[') ? '\\]' : '';
    if (close && !begin.slice(2).includes(close)) {
      const after = formulaEnd(text, i, close);
      if (after < 0) return at; // its end may still come
      if (after) { end = after - 1; empty = false; continue; }
    }
    empty = !line;
  }
  return at;
}

// Where the formula that begins on the line at `i` ends, by the rule of mathAt(): the start of the line after it. 0: these lines
// are no formula, and are read as any others. -1: not known yet, the text is still growing.
function formulaEnd(text, i, close) {
  for (let n = 0, from = i, end; n < MAX_MATH_LINES; n++, from = end + 1) {
    end = text.indexOf('\n', from);
    if (end < 0) return -1;
    const part = n ? text.slice(from, end).trim() : text.slice(from, end).trim().slice(2);
    if (part.includes('\r')) return -1;
    const stop = part.indexOf(close);
    if (stop >= 0) return /^[.,;:]?$/.test(part.slice(stop + 2).trim()) ? end + 1 : 0;
  }
  return 0;
}

// The last block of a text that still grows can be long: a whole program, a list of a hundred steps, a table. Then only its last
// line, item or row is drawn again. grower() looks at a block that was just drawn and gives a function that takes the longer text of the
// same block and shows it, or gives false when the block has to be drawn as a whole. What it shows is what render() would show.
function grower(tail, box, blocks, make) {
  const node = box.childNodes[blocks], first = tail.indexOf('\n') + 1, line = tail.slice(0, Math.max(0, first - 1));
  if (!first || !node || tail.includes('\r')) return null;
  const fence = fenceOf(line);
  if (fence) return fence.indent || node.className !== 'md-code' || node.nextSibling ? null : codeGrower(node.querySelector('code'), fence, first);
  if (line.includes('|')) {
    const rule = tail.indexOf('\n', first) + 1, body = node.querySelector?.(':scope > .md-table > table > tbody');
    if (!rule || !body || !tableAt([line, tail.slice(first, rule - 1)], 0)) return null;
    return partGrower(tail, box, blocks, body, rule, tail.slice(0, rule), (l) => (l.includes('|') && !fenceOf(l) ? 'part' : 'end'), (part) => part.firstChild?.querySelector?.(':scope > .md-table > table > tbody'), make);
  }
  const item = isRule(line) ? null : itemOf(line), kind = item?.ordered ? 'OL' : 'UL';
  if (!item || node.nodeName !== kind) return null;
  let inner = Math.min(item.content, item.indent + 2);
  return partGrower(tail, box, blocks, node, 0, '', (l) => {
    if (!l.trim() || indentOf(l) >= inner) return 'more';
    const next = isRule(l) ? null : itemOf(l);
    if (next?.ordered !== item.ordered) return 'end';
    inner = Math.min(next.content, next.indent + 2);
    return 'part';
  }, (part) => (part.firstChild?.nodeName === kind ? part.firstChild : null), make);
}

function codeGrower(code, fence, from) {
  let at = from, kept = 0; // the lines before `at` are finished: `kept` letters on the page
  return (tail) => {
    const end = tail.lastIndexOf('\n') + 1, fresh = tail.slice(at);
    if (fresh.includes('\r') || fresh.split('\n').some((l) => closesFence(l, fence))) return false;
    if (!code.firstChild) code.append('');
    const whole = tail.slice(at, end).replace(INVISIBLE, ''), now = whole + tail.slice(end).replace(INVISIBLE, ''), text = code.firstChild;
    if (text.data.slice(kept) !== now) { // only what is new, so that a selection stays
      const old = text.data.slice(kept);
      if (now.startsWith(old)) text.appendData(now.slice(old.length)); else text.replaceData(kept, old.length, now);
    }
    at = end; kept += whole.length;
    return true;
  };
}

// now: the text that is on the page. lead: what has to stand before a part to read it alone. kindOf(line): it begins a 'part', belongs to it ('more') or ends the block.
function partGrower(now, box, blocks, into, from, lead, kindOf, partsOf, make) {
  let at = from, last = from, n = -1; // looked at up to `at`; the last part begins at `last` and is number `n`
  const look = (tail) => { // false: the block has ended
    for (let end; (end = tail.indexOf('\n', at)) >= 0; at = end + 1) {
      const line = tail.slice(at, end), kind = line.includes('\r') ? 'end' : kindOf(line);
      if (kind === 'end') return false;
      if (kind === 'part') { last = at; n++; }
    }
    return true;
  };
  if (!look(now)) return null;
  return (tail) => {
    const start = last, first = n; // this part was the last one on the page: it can have become longer
    if (!look(tail) || first < 1) return false;
    const part = make(lead + tail.slice(start)), fresh = partsOf(part);
    if (!fresh) return false;
    const list = document.createDocumentFragment();
    list.append(...fresh.childNodes);
    part.firstChild.remove();
    patch(into, list, first);
    patch(box, part, blocks + 1);
    return true;
  };
}

const drawn = new WeakMap(); // box -> {head, blocks, tail, grow}: the finished part of its text, in how many nodes it is drawn, the rest, and how that grows
/** Shows a text in `box`. While it grows, only its end is drawn again. options.ready(part): may change a part before it is shown. */
export function write(box, raw, options) {
  const text = clean(raw), make = (t) => { const part = render(t, options); options.ready?.(part); return part; };
  let { head, blocks, tail, grow } = drawn.get(box) ?? { head: '', blocks: 0, tail: '', grow: null };
  if (!text.startsWith(head) || box.childNodes.length < blocks) { head = ''; blocks = 0; grow = null; }
  const rest = text.slice(head.length);
  if (grow && box.childNodes.length > blocks && rest.startsWith(tail) && grow(rest)) { drawn.set(box, { head, blocks, tail: rest, grow }); return; }
  const to = settled(text, head.length);
  if (to > head.length) {
    patch(box, make(text.slice(head.length, to)), blocks);
    head = text.slice(0, to);
    blocks = box.childNodes.length;
  }
  tail = text.slice(to);
  patch(box, make(tail), blocks);
  drawn.set(box, { head, blocks, tail, grow: grower(tail, box, blocks, make) });
}

/** Shows `next` in `box`, and leaves the blocks at the start that did not change: a selection or a scrolled table stays. `from`: how many are not looked at. */
export function patch(box, next, from = 0) {
  let old = from ? box.childNodes[from] ?? null : box.firstChild;
  while (old && next.firstChild && old.isEqualNode(next.firstChild)) { next.firstChild.remove(); old = old.nextSibling; }
  while (old) { const after = old.nextSibling; old.remove(); old = after; }
  box.append(next);
}

function el(tag, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

// ---------- blocks ----------

function indentOf(line) {
  let n = 0;
  while (n < line.length && (line[n] === ' ' || line[n] === '\t')) n++;
  return n;
}

function fenceOf(line) {
  const indent = indentOf(line);
  const mark = line[indent];
  if (mark !== '`' && mark !== '~') return null;
  let end = indent;
  while (line[end] === mark) end++;
  if (end - indent < 3) return null;
  const info = line.slice(end).trim();
  if (mark === '`' && info.includes('`')) return null;
  return { indent, mark, size: end - indent, info };
}

function closesFence(line, fence) {
  const other = fenceOf(line);
  return other !== null && other.mark === fence.mark && other.size >= fence.size && other.info === '';
}

function headingOf(line) {
  const indent = indentOf(line);
  if (indent > 3) return null;
  let end = indent;
  while (line[end] === '#') end++;
  const level = end - indent;
  if (level < 1 || level > 6) return null;
  if (end < line.length && !SPACE.test(line[end])) return null;
  let title = line.slice(end).trim();
  let cut = title.length;
  while (cut > 0 && title[cut - 1] === '#') cut--;
  if (cut < title.length && (cut === 0 || SPACE.test(title[cut - 1]))) title = title.slice(0, cut).trimEnd();
  return { level, title };
}

function isRule(line) {
  const start = indentOf(line);
  const mark = line[start];
  if (start > 3 || (mark !== '-' && mark !== '*' && mark !== '_')) return false;
  let count = 0;
  for (let i = start; i < line.length; i++) {
    if (line[i] === mark) count++;
    else if (line[i] !== ' ' && line[i] !== '\t') return false;
  }
  return count >= 3;
}

function isQuote(line) {
  return line[indentOf(line)] === '>';
}

function itemOf(line) {
  const indent = indentOf(line);
  let end = indent;
  let ordered = false;
  let start = 1;
  if (line[end] === '-' || line[end] === '*' || line[end] === '+') {
    end++;
  } else {
    while (end - indent < 9 && line[end] >= '0' && line[end] <= '9') end++;
    if (end === indent || (line[end] !== '.' && line[end] !== ')')) return null;
    start = Number(line.slice(indent, end));
    ordered = true;
    end++;
  }
  if (end < line.length && line[end] !== ' ' && line[end] !== '\t') return null;
  return { indent, ordered, start, content: end + 1, rest: line.slice(end + 1) };
}

function cellsOf(line) {
  const row = line.trim();
  const cells = [];
  let from = row[0] === '|' ? 1 : 0;
  for (let i = from; i < row.length; i++) {
    if (row[i] === '\\') i++;
    else if (row[i] === '|') {
      cells.push(row.slice(from, i).trim());
      from = i + 1;
    }
  }
  if (from < row.length) cells.push(row.slice(from).trim());
  return cells;
}

// The column alignments when lines[i] and lines[i + 1] start a table, otherwise null.
function tableAt(lines, i) {
  const rule = lines[i + 1];
  if (rule === undefined || !lines[i].includes('|') || !rule.includes('-') || /[^\s|:-]/.test(rule)) return null;
  const marks = cellsOf(rule);
  if (!marks.length || !marks.every((mark) => /^:?-+:?$/.test(mark))) return null;
  if (cellsOf(lines[i]).length !== marks.length) return null;
  return marks.map((mark) => {
    const left = mark.startsWith(':');
    const right = mark.endsWith(':');
    return left && right ? 'center' : right ? 'right' : '';
  });
}

const MAX_MATH_LINES = 60;
// A formula that begins on lines[i] and stands alone: $$ ... $$ or \[ ... \]. Null while its end is not there.
function mathAt(lines, i) {
  const first = lines[i].trim();
  const close = first.startsWith('$$') ? '$$' : first.startsWith('\\[') ? '\\]' : '';
  if (!close) return null;
  const source = [];
  for (let n = i; n < lines.length && n < i + MAX_MATH_LINES; n++) {
    const part = n === i ? first.slice(2) : lines[n].trim();
    const end = part.indexOf(close);
    if (end < 0) { source.push(part); continue; }
    if (!/^[.,;:]?$/.test(part.slice(end + 2).trim())) return null; // the line goes on: a formula in a sentence
    source.push(part.slice(0, end));
    return { source: source.join('\n').trim(), end: n + 1 };
  }
  return null;
}

function mathNode(source, display, written) {
  const formula = math(source, display);
  if (!formula) {
    const code = el('code');
    code.textContent = written.replace(INVISIBLE, '');
    return code;
  }
  if (!display) return formula;
  const box = el('div', 'md-math');
  box.tabIndex = 0; // a wide formula can be scrolled by keyboard
  box.append(formula);
  return box;
}

function endsParagraph(lines, i) {
  const line = lines[i];
  if (line.trim() === '') return true;
  if (mathAt(lines, i)) return true;
  if (fenceOf(line) || headingOf(line) || isRule(line) || isQuote(line)) return true;
  const item = itemOf(line);
  if (item && item.rest.trim() !== '' && (!item.ordered || item.start === 1)) return true;
  return tableAt(lines, i) !== null;
}

function blocks(lines, parent, depth, tight, labels) {
  const nest = depth < MAX_BLOCK_DEPTH;
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '') { i++; continue; }

    const fence = fenceOf(line);
    if (fence) {
      const code = [];
      i++;
      // No closing fence: still streaming, or never closed. The rest is code.
      while (i < lines.length && !closesFence(lines[i], fence)) {
        code.push(lines[i].slice(Math.min(fence.indent, indentOf(lines[i]))));
        i++;
      }
      i++;
      parent.append(codeBlock(code.join('\n'), fence.info, labels));
      continue;
    }

    const heading = headingOf(line);
    if (heading) {
      const node = el('h' + heading.level);
      inline(heading.title, node);
      parent.append(node);
      i++;
      continue;
    }

    if (isRule(line)) { parent.append(el('hr')); i++; continue; }

    if (nest && isQuote(line)) {
      const inner = [];
      while (i < lines.length && isQuote(lines[i])) {
        const rest = lines[i].slice(indentOf(lines[i]) + 1);
        inner.push(rest[0] === ' ' ? rest.slice(1) : rest);
        i++;
      }
      const quote = el('blockquote');
      blocks(inner, quote, depth + 1, false, labels);
      parent.append(quote);
      continue;
    }

    const formula = mathAt(lines, i);
    if (formula) {
      const node = mathNode(formula.source, true, `$$${formula.source}$$`);
      if (node.localName === 'code') { const p = el('p'); p.append(node); parent.append(p); } else parent.append(node);
      i = formula.end;
      continue;
    }

    const align = tableAt(lines, i);
    if (align) { i = table(lines, i, align, parent, labels); continue; }

    const item = nest ? itemOf(line) : null;
    if (item) { i = list(lines, i, item, parent, depth, labels); continue; }

    const words = [line.trim()];
    i++;
    while (i < lines.length && !endsParagraph(lines, i)) words.push(lines[i++].trim());
    if (tight) {
      inline(words.join('\n'), parent);
    } else {
      const p = el('p');
      inline(words.join('\n'), p);
      parent.append(p);
    }
  }
}

function list(lines, i, first, parent, depth, labels) {
  const node = el(first.ordered ? 'ol' : 'ul');
  if (first.ordered && first.start !== 1) node.setAttribute('start', String(first.start));
  let item = first;
  while (item) {
    const inner = [item.rest];
    // Models often indent by two under "1.", so accept that as well as the exact column.
    const childIndent = Math.min(item.content, item.indent + 2);
    let blanks = 0;
    let loose = false;
    let next = null;
    i++;
    for (; i < lines.length; i++) {
      const line = lines[i];
      if (line.trim() === '') { blanks++; continue; }
      const indent = indentOf(line);
      if (indent < childIndent) {
        const sibling = isRule(line) ? null : itemOf(line);
        if (sibling && sibling.ordered === first.ordered) { next = sibling; break; }
        if (blanks || sibling || endsParagraph(lines, i)) break;
      }
      if (blanks) loose = true;
      for (; blanks > 0; blanks--) inner.push('');
      inner.push(line.slice(Math.min(indent, item.content)));
    }
    const li = el('li');
    blocks(inner, li, depth + 1, !loose, labels);
    node.append(li);
    item = next;
  }
  parent.append(node);
  return i;
}

function table(lines, i, align, parent, labels) {
  const row = (line, tag) => {
    const tr = el('tr');
    cellsOf(line).forEach((text, column) => {
      const cell = el(tag);
      if (tag === 'th') cell.scope = 'col';
      if (align[column]) cell.style.textAlign = align[column];
      inline(text, cell);
      tr.append(cell);
    });
    return tr;
  };
  const head = el('thead');
  head.append(row(lines[i], 'th'));
  const body = el('tbody');
  i += 2;
  while (i < lines.length && lines[i].includes('|') && !fenceOf(lines[i])) body.append(row(lines[i++], 'td'));
  const node = el('table');
  node.append(head, body);
  const box = el('div', 'md-table');
  box.tabIndex = 0; // so a wide table can be scrolled by keyboard
  box.append(node);
  const outer = el('div', 'md-table-box');
  outer.append(box, copyButton(labels.tableLabel, labels.copiedLabel, () => tableText(node), node));
  parent.append(outer);
  return i;
}

function codeBlock(raw, info, labels) {
  const source = raw.replace(INVISIBLE, '');
  const box = el('div', 'md-code');
  const head = el('div', 'md-code-head');
  const lang = el('span', 'md-lang');
  lang.textContent = (/^[\w+#.-]{1,24}/.exec(info) || [''])[0];

  const pre = el('pre');
  pre.tabIndex = 0;
  const code = el('code');
  code.textContent = source;
  pre.append(code);

  head.append(lang, copyButton(labels.copyLabel, labels.copiedLabel, () => code.textContent, code));
  box.append(head, pre);
  return box;
}

function copyButton(label, done, text, node) {
  const button = el('button', 'md-copy');
  button.type = 'button';
  button.textContent = label;
  let timer = 0;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text());
      button.textContent = done;
      clearTimeout(timer);
      timer = setTimeout(() => { button.textContent = label; }, 1500);
    } catch {
      // Clipboard refused: select it so the user can copy it by hand.
      getSelection()?.selectAllChildren(node);
    }
  });
  return button;
}

// Cells with tabs between them: a spreadsheet puts each one in its own cell. A cell that would run as a formula there
// (the text comes from a model) gets a quote mark in front, which a spreadsheet reads as "this is text". One that begins
// with " is written as such cells are, or the spreadsheet would take the " away and run what is behind it.
const tableText = (node) => [...node.rows].map((r) => [...r.cells].map((c) => {
  const text = c.textContent.replace(INVISIBLE, '').replace(/\s+/g, ' ').trim();
  if (text[0] === '"') return `"${text.replaceAll('"', '""')}"`;
  return /^[=@＝＠]|^[+＋－-](?![\d.,]+\s*%?$)/.test(text) && text.length > 1 ? `'${text}` : text;
}).join('\t')).join('\n');

// ---------- inline ----------

// A URL object for a link we accept, otherwise null.
function safeUrl(raw) {
  if (raw.length > MAX_URL || !/^https:\/\//i.test(raw)) return null;
  try {
    const url = new URL(raw);
    // https://bank.com@evil.com goes to evil.com. No honest link needs this form.
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

// Reads "(url)" or "(url "title")" at `at`. Stops at any square bracket, so scans never overlap.
function targetAt(s, at) {
  let i = at + 1;
  while (s[i] === ' ') i++;
  const angled = s[i] === '<';
  if (angled) i++;
  const from = i;
  let open = 0;
  for (; i < s.length; i++) {
    const c = s[i];
    if (c === '[' || c === ']' || c === '<' || c === '>' || SPACE.test(c)) break;
    if (c === '(') open++;
    else if (c === ')' && open-- === 0) break;
  }
  const raw = s.slice(from, i);
  if (angled) {
    if (s[i] !== '>') return null;
    i++;
  }
  while (s[i] === ' ') i++;
  if (s[i] === '"') {
    i++;
    while (i < s.length && s[i] !== '"' && s[i] !== '[' && s[i] !== ']') i++;
    if (s[i] !== '"') return null;
    i++;
    while (s[i] === ' ') i++;
  }
  if (s[i] !== ')') return null;
  const url = safeUrl(raw);
  return url && { url, end: i + 1 };
}

// The end of a bare link that starts at `from`, without the punctuation that follows it in a sentence.
function bareEnd(s, from) {
  let end = from;
  let open = 0;
  let close = 0;
  while (end < s.length && !SPACE.test(s[end]) && !'<>"`[]|'.includes(s[end])) {
    if (s[end] === '(') open++;
    else if (s[end] === ')') close++;
    end++;
  }
  for (; end > from; end--) {
    const c = s[end - 1];
    if (c === ')' && close > open) close--;
    else if (!'.,;:!?\'*_~'.includes(c)) break;
  }
  return end;
}

// For each run of backticks, where the next run of the same length starts.
function backtickPairs(s) {
  const runs = [];
  for (let i = s.indexOf('`'); i !== -1; i = s.indexOf('`', i)) {
    const start = i;
    while (s[i] === '`') i++;
    runs.push([start, i - start]);
  }
  const pairs = new Map();
  const later = new Map();
  for (let r = runs.length - 1; r >= 0; r--) {
    const [start, size] = runs[r];
    if (later.has(size)) pairs.set(start, later.get(size));
    later.set(size, start);
  }
  return pairs;
}

const MAX_MATH = 1000;
// A formula inside a sentence that starts at `i`: \( ... \), \[ ... \], $$ ... $$ or $ ... $. "$5 to $10" is not one: the
// second $ has a space before it or a digit after it.
function mathIn(s, i) {
  const open = s[i] === '$' ? (s[i + 1] === '$' ? '$$' : '$') : s.slice(i, i + 2);
  const close = { '\\(': '\\)', '\\[': '\\]' }[open] ?? open;
  const from = i + open.length;
  if (open === '$' && (SPACE.test(s[from] ?? ' ') || (i && WORD.test(s[i - 1])))) return null;
  const near = s.slice(from, from + MAX_MATH);
  let end = -1;
  do { end = near.indexOf(close, end + 1); } while (end > 0 && open[0] === '$' && near[end - 1] === '\\');
  if (end < 1) return null;
  const source = near.slice(0, end);
  if (open === '$' && (SPACE.test(source.at(-1)) || /\d/.test(near[end + 1] ?? '') || /\n\s*\n|`/.test(source))) return null;
  // "\\[not a link\\]" and "$HOME/$PATH" are words, not formulas.
  if (open[0] === '\\' ? !/[\\^_=+<>/|\d-]|^\s*\p{L}'?\s*$/u.test(source) : /(?<![\\\p{L}])\p{L}{4}/u.test(source.replace(/\{[^{}]*\}/g, ''))) return null;
  return { source, display: open === '$$' || open === '\\[', end: from + end + close.length };
}

// Pass 1: text to a flat list of tokens. Token kinds: text, code, br, auto, open, close, mark, math.
function tokens(s) {
  const list = [];
  const pairs = backtickPairs(s);
  let brackets = []; // places in `list` of "[" that may still become a link
  let from = 0;
  let i = 0;
  const flush = () => { if (i > from) list.push({ t: 'text', v: s.slice(from, i) }); };

  while (i < s.length) {
    const c = s[i];
    const formula = c === '$' || (c === '\\' && (s[i + 1] === '(' || s[i + 1] === '[')) ? mathIn(s, i) : null;
    if (formula) {
      flush();
      list.push({ t: 'math', ...formula, v: s.slice(i, formula.end) });
      from = i = formula.end;
    } else if (c === '\\' && i + 1 < s.length && ESCAPABLE.includes(s[i + 1])) {
      flush();
      from = i + 1;
      i += 2;
    } else if (c === '\n') {
      flush();
      list.push({ t: 'br' });
      from = ++i;
    } else if (c === '`') {
      let size = 0;
      while (s[i + size] === '`') size++;
      const end = pairs.get(i);
      if (end === undefined) { i += size; continue; }
      flush();
      let v = s.slice(i + size, end).replace(/\n/g, ' ');
      if (v.length > 2 && v[0] === ' ' && v.endsWith(' ') && v.trim()) v = v.slice(1, -1);
      list.push({ t: 'code', v });
      from = i = end + size;
    } else if (c === '[' || (c === '!' && s[i + 1] === '[')) {
      flush();
      const v = c === '!' ? '![' : '[';
      brackets.push(list.length);
      list.push({ t: 'text', v });
      from = i += v.length;
    } else if (c === ']') {
      const opener = brackets.pop();
      const target = opener !== undefined && s[i + 1] === '(' ? targetAt(s, i + 1) : null;
      if (!target) { i++; continue; }
      flush();
      list[opener] = { t: 'open', url: target.url };
      list.push({ t: 'close' });
      brackets = []; // no link inside a link
      from = i = target.end;
    } else if ((c === 'h' || c === 'H') && /^https:\/\/$/i.test(s.slice(i, i + 8)) && !(i && WORD.test(s[i - 1]))) {
      const end = bareEnd(s, i);
      const raw = s.slice(i, end);
      const url = safeUrl(raw);
      if (!url) { i = Math.max(end, i + 1); continue; }
      flush();
      // Look-alike letters, or a host written in a disguised way (https://evil.com\@bank.com): show the real address.
      const honest = !/[^\x20-\x7e]|\\/.test(raw) && raw.slice(8).toLowerCase().startsWith(url.host);
      list.push({ t: 'auto', url, v: honest ? raw : url.href });
      from = i = end;
    } else if (c === '*' || c === '_' || c === '~') {
      let end = i;
      while (s[end] === c) end++;
      const size = end - i;
      const before = i === 0 ? ' ' : s[i - 1];
      const after = end === s.length ? ' ' : s[end];
      let opens = !SPACE.test(after);
      let closes = !SPACE.test(before);
      if (c === '_') { // snake_case stays as it is
        if (WORD.test(before)) opens = false;
        if (WORD.test(after)) closes = false;
      }
      if (size > 3 || (c === '~' && size !== 2) || (!opens && !closes)) { i = end; continue; }
      flush();
      list.push({ t: 'mark', c, size, opens, closes, before: [], after: [], left: size });
      from = i = end;
    } else {
      i++;
    }
  }
  flush();
  return list;
}

const TAGS = { '*1': 'em', '_1': 'em', '*2': 'strong', '_2': 'strong', '~2': 'del' };

// Pass 2: pair up bold, italic and strike markers. A link is its own scope.
function pair(list) {
  let stack = [];
  let count = {};
  let outer = null;

  const close = (mark, size) => {
    const kind = mark.c + size;
    if (!count[kind]) return false;
    for (;;) {
      const top = stack.pop();
      count[top.kind]--;
      if (top.kind !== kind) continue; // never closed: stays as plain characters
      top.mark.after.push(TAGS[kind]);
      top.mark.left -= size;
      mark.before.push(TAGS[kind]);
      mark.left -= size;
      return true;
    }
  };
  const open = (mark, size) => {
    const kind = mark.c + size;
    if (stack.length === MAX_INLINE_OPEN) count[stack.shift().kind]--;
    stack.push({ mark, kind });
    count[kind] = (count[kind] || 0) + 1;
  };

  for (const token of list) {
    if (token.t === 'open') {
      outer = { stack, count };
      stack = [];
      count = {};
    } else if (token.t === 'close') {
      ({ stack, count } = outer);
    } else if (token.t === 'mark') {
      const { size } = token;
      let parts = size === 3 ? [2, 1] : [size];
      if (token.closes) {
        const top = stack[stack.length - 1];
        if (size === 3 && top && top.kind === token.c + 1) parts = [1, 2];
        parts = parts.filter((part) => !close(token, part));
      }
      // A run that closed something does not also open something.
      if (token.opens && token.left === size) for (const part of parts) open(token, part);
    }
  }
}

// Pass 3: tokens to nodes.
function inline(s, parent) {
  const list = tokens(s);
  pair(list);
  let here = parent;
  let link = null;
  let text = ''; // neighbouring text becomes one node, which keeps layout fast
  const flush = () => { if (text) here.append(text); text = ''; };
  for (const token of list) {
    const plain = token.t === 'text' || (token.t === 'auto' && link) ? token.v
      : token.t === 'mark' && token.left === token.size ? token.c.repeat(token.size) : null;
    if (plain !== null) { text += plain; continue; }
    flush();
    if (token.t === 'br') {
      here.append(el('br'));
    } else if (token.t === 'code') {
      const code = el('code');
      code.textContent = token.v.replace(INVISIBLE, '');
      here.append(code);
    } else if (token.t === 'math') {
      here.append(mathNode(token.source, false, token.v));
    } else if (token.t === 'auto') {
      const a = anchor(token.url);
      a.textContent = token.v;
      here.append(a);
    } else if (token.t === 'open') {
      link = { node: anchor(token.url), parent: here, url: token.url };
      here = link.node;
    } else if (token.t === 'close') {
      const { node, url } = link;
      here = link.parent;
      link = null;
      const label = node.textContent.trim();
      if (!label) node.textContent = url.href;
      here.append(node);
      // The label is the model's word. The host is the truth.
      if (label && label !== url.host && label !== url.href) {
        const host = el('span', 'md-host');
        host.textContent = ` (${url.host})`;
        here.append(host);
      }
    } else {
      for (let n = token.before.length; n > 0; n--) here = here.parentNode;
      if (token.left) here.append(token.c.repeat(token.left));
      // The marker opened last closes first, so it goes innermost.
      for (let n = token.after.length - 1; n >= 0; n--) {
        const node = el(token.after[n]);
        here.append(node);
        here = node;
      }
    }
  }
  flush();
}

function anchor(url) {
  const a = el('a');
  a.href = url.href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.title = url.href;
  return a;
}
