// read-calls.js: finds tool calls that a model wrote as text. Many open models, and servers that do not know their
// format, do that instead of sending a proper call. Only llm.js uses this. No import, no network, no page.
//
// Two rules keep it safe:
// - Marks that belong to no human text (<tool_call>, [TOOL_CALLS] ...) count anywhere, except in code or behind a backtick.
//   Everything else (plain JSON, name(a=1)) counts only when it is the whole answer and names a tool that exists.
// - A call that may have been cut is not repaired: half of an argument must not be sent.
// A call found here is treated like any other: a tool of an added server still waits for the user's yes.
//
// Shapes, by the models that were trained on them: Hermes and Qwen (JSON in <tool_call>), Qwen Coder (<function=x>), GLM
// (<arg_key>), Llama (plain JSON, or [f(a=1)]), Mistral ([TOOL_CALLS]), Granite and Phi (<|tool_call|>), DeepSeek, Kimi,
// MiniMax (<invoke name="x">), Gemma (```tool_code```, <start_function_call>), LFM (<|tool_call_start|>).

const MARKS = ['<tool_call>', '<tool_calls>', '<function_call>', '<function=', '<invoke name=', '<minimax:tool_call>', '<start_function_call>', '[TOOL_CALLS]',
  '<|tool_call|>', '<|tool_call>', '<|tool_call_start|>', '<|tool_calls_section_begin|>', '<|tool_call_begin|>', '<|python_tag|>', '<｜tool▁calls▁begin｜>', '<｜tool▁call▁begin｜>'];
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/* ---------- JSON, with the mistakes that small models make ---------- */

// Takes 'single quotes', names without quotes, a comma too many, True/None and line breaks inside a text.
// Brackets missing at the end are added only when nothing can be missing: `closed`, or a bracket was the last thing written.
function reader(text, closed) {
  let i = 0, deep = 0;
  const bad = () => { throw new SyntaxError('not JSON'); };
  const space = () => { while (/\s/.test(text[i] ?? '')) i++; };
  const ends = () => { if (i < text.length) return false; if (closed || /[}\]]\s*$/.test(text)) return true; return bad(); };
  const ESC = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f' };
  function string(quote) {
    let out = '';
    for (i++; ; i++) {
      const c = text[i];
      if (c === undefined) bad();
      if (c === quote) { i++; return out; }
      if (c !== '\\') { out += c; continue; }
      const e = text[++i];
      if (e === 'u') { const h = /^[\da-f]{4}/i.exec(text.slice(i + 1, i + 5)) ?? bad(); out += String.fromCharCode(parseInt(h[0], 16)); i += 4; }
      else out += ESC[e] ?? e ?? bad();
    }
  }
  function word() {
    const m = /^[^\s,:=()[\]{}"'<>|]+/.exec(text.slice(i, i + 400)) ?? bad();
    i += m[0].length;
    return m[0];
  }
  function value() {
    space();
    const c = text[i];
    if (c === '"' || c === "'") return string(c);
    if (c === '{' || c === '[') {
      if (++deep > 60) bad();
      const out = c === '{' ? {} : [];
      const last = c === '{' ? '}' : ']';
      i++;
      for (;;) {
        space();
        if (ends()) break;
        if (text[i] === last) { i++; break; }
        if (c === '{') {
          const k = text[i] === '"' || text[i] === "'" ? string(text[i]) : word();
          space();
          if (text[i] !== ':') bad();
          i++;
          const v = value();
          Object.defineProperty(out, k, { value: v, enumerable: true, configurable: true, writable: true }); // "__proto__" is a name like any other
        } else out.push(value());
        space();
        if (text[i] === ',') i++;
        else if (i < text.length && text[i] !== last) bad();
      }
      deep--;
      return out;
    }
    const w = word();
    if (/^(true|false|null)$/i.test(w)) return JSON.parse(w.toLowerCase());
    if (w === 'None') return null;
    if (/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(w) && (closed || i < text.length)) return Number(w);
    return bad();
  }
  return { value, word, space, get at() { return i; }, set at(n) { i = n; }, bad };
}
/** The first value in a text and where it ends. Throws when there is none. */
function loose(text, closed) {
  const r = reader(text, closed);
  const value = r.value();
  return { value, end: r.at };
}
const strict = (text) => { try { return JSON.parse(text); } catch { return undefined; } };

/* ---------- one call ---------- */

const call = (name, args) => ({ function: { name: String(name ?? '').trim().replace(/^functions?\.(?=.)/, '').replace(/:\d+$/, ''), arguments: args } });

// {"name": ..., "arguments": ...} and its cousins. Null when it is not a call.
function fromObject(o) {
  if (!isObject(o)) return null;
  const f = isObject(o.function) ? o.function : isObject(o.function_call) ? o.function_call : o;
  const name = [f.name, o.function, o.tool, o.tool_name, o.action].find((n) => typeof n === 'string' && n);
  if (!name) return null;
  return call(name, f.arguments ?? f.parameters ?? f.args ?? f.input ?? o.tool_input ?? o.action_input ?? {});
}
function fromJson(text, closed) {
  let v = strict(text.trim());
  if (v === undefined) {
    const out = [];
    let rest = text;
    while (/^[\s,;]*[[{]/.test(rest)) { // one after the other: {...} {...}
      rest = rest.replace(/^[\s,;]+/, '');
      const one = loose(rest, closed);
      out.push(...(Array.isArray(one.value) ? one.value : [one.value]));
      rest = rest.slice(one.end);
    }
    if (rest.trim() && !/^\s*(<|\}+\s*$)/.test(rest)) throw new SyntaxError('more than a call');
    v = out;
  }
  if (isObject(v) && Array.isArray(v.tool_calls)) v = v.tool_calls;
  return (Array.isArray(v) ? v : [v]).map(fromObject);
}

// The value of a parameter written between tags: a text stays as it is, the rest is read as JSON when the tool wants that.
function typed(raw, name, tool, tools) {
  const type = tools.find((t) => t?.function?.name === tool)?.function?.parameters?.properties?.[name]?.type;
  if (!type || type === 'string') return raw;
  const v = strict(raw.trim());
  if (v !== undefined) return v;
  return /^(True|False|None)$/.test(raw.trim()) ? { True: true, False: false, None: null }[raw.trim()] : raw; // else the tool says what is wrong
}
const put = (o, k, v) => Object.defineProperty(o, k, { value: v, enumerable: true, configurable: true, writable: true });

function fromTags(body, name, tools, re) {
  const args = {};
  for (const [, k, raw] of body.matchAll(re)) put(args, k.trim(), typed(raw, k.trim(), name, tools));
  return call(name, args);
}
const PARAMETER = /<parameter=([^>\s]+)\s*>\n?([\s\S]*?)\n?(?:<\/parameter>|(?=<parameter=)|(?=<\/function>)|$)/g;
const NAMED = /<parameter name="([^"]+)"[^>]*>\n?([\s\S]*?)\n?(?:<\/parameter>|(?=<parameter name=)|(?=<\/invoke>)|$)/g;
const PAIR = /<arg_key>([\s\S]*?)<\/arg_key>\s*<arg_value>([\s\S]*?)(?:<\/arg_value>|$)/g;

// name(a="x", b=2), alone or in a list. Never run, only read.
function fromPython(text, closed) {
  const r = reader(text.trim(), closed), s = text.trim(), out = [];
  const list = s[0] === '[';
  if (list) r.at = 1;
  for (;;) {
    r.space();
    if (r.at >= s.length) { if (list && !closed) r.bad(); break; }
    if (list && s[r.at] === ']') { r.at++; break; }
    const name = r.word(), args = {};
    if (s[r.at] !== '(') r.bad();
    r.at++;
    for (;;) {
      r.space();
      if (s[r.at] === ')') { r.at++; break; }
      const k = r.word();
      r.space();
      if (s[r.at] !== '=') r.bad();
      r.at++;
      put(args, k, r.value());
      r.space();
      if (s[r.at] === ',') r.at++;
      else if (s[r.at] !== ')') r.bad();
    }
    out.push(call(name, args));
    r.space();
    if (s[r.at] === ',' || s[r.at] === ';') r.at++;
  }
  if (s.slice(r.at).trim()) r.bad();
  return out;
}

// What stands inside one pair of tags, whatever the model.
function inside(body, closed, tools) {
  const text = body.trim();
  let m;
  if (/<function=/.test(text)) {
    return [...text.matchAll(/<function=([^>\s]+)\s*>([\s\S]*?)(?=<\/function>|<function=|$)/g)].map(([, name, b]) => {
      const args = fromTags(b, name, tools, PARAMETER);
      const json = Object.keys(args.function.arguments).length ? undefined : strict(b.trim()); // Llama: <function=x>{...}</function>
      return isObject(json) ? call(name, json) : args;
    });
  }
  if (/<invoke name=/.test(text)) return [...text.matchAll(/<invoke name="([^"]+)"[^>]*>([\s\S]*?)(?=<\/invoke>|<invoke name=|$)/g)].map(([, name, b]) => fromTags(b, name, tools, NAMED));
  if ((m = /^([^\s<{[("]+)\s*(<arg_key>[\s\S]*)?$/.exec(text)) && (m[2] || closed)) return [fromTags(m[2] ?? '', m[1], tools, PAIR)];
  if ((m = /^call:([^\s{]+)\s*(\{[\s\S]*)$/.exec(text))) return [call(m[1], json(m[2].replace(/<escape>([\s\S]*?)<escape>/g, (_, s) => JSON.stringify(s)), closed))];
  try {
    const list = fromJson(text, closed);
    if (list.length && list.every(Boolean)) return list;
  } catch { /* perhaps the other way of writing */ }
  try { return fromPython(text, closed); } catch { /* told below */ }
  // It wanted to call something. The answer to the model says what was wrong with it.
  return [call(/"name"\s*:\s*"([^"]+)"/.exec(text)?.[1] ?? /^[\w.-]+/.exec(text)?.[0] ?? '', text || '{')];
}

/* ---------- a whole answer ---------- */

// Pairs of tags: [opening, closing]. A closing one that never comes means that the answer may have been cut.
const PAIRS = [
  [/<tool_call>/g, /<\/tool_call>|(?=<tool_call>)/g], [/<function_call>/g, /<\/function_call>/g], [/<start_function_call>/g, /<end_function_call>/g],
  [/<\|tool_call_start\|>/g, /<\|tool_call_end\|>/g], [/<\|tool_call\|?>/g, /<\|?\/?tool_call\|>|<\|end_of_text\|>/g], [/<tool_calls>|<minimax:tool_call>/g, /<\/tool_calls>|<\/minimax:tool_call>/g],
];

/** Calls written as text: [{function: {name, arguments}}]. `text` starts with a mark, or is the whole answer. */
export function findCalls(text, tools = []) {
  const names = new Set(tools.map((t) => t?.function?.name).filter(Boolean));
  const s = String(text ?? '').trim();
  let m;
  // Kimi and DeepSeek: a name, a separator, then JSON.
  if (/<\|tool_call_begin\|>/.test(s)) return [...s.matchAll(/<\|tool_call_begin\|>\s*([^\s<]+)\s*<\|tool_call_argument_begin\|>([\s\S]*?)(<\|tool_call_end\|>|$)/g)].map(([, n, a, end]) => call(n, json(a, !!end)));
  if (/<｜tool▁call▁begin｜>/.test(s)) {
    return [...s.matchAll(/<｜tool▁call▁begin｜>([\s\S]*?)(<｜tool▁call▁end｜>|$)/g)].map(([, b, end]) => {
      const [first, ...rest] = b.split('<｜tool▁sep｜>'), more = rest.join('');
      const old = /^\s*([^\s`{]+)\s*```(?:json)?\s*([\s\S]*?)\s*(?:```|$)/.exec(more); // function<sep>name ```json {...}```
      return old ? call(old[1], json(old[2], !!end)) : call(first, json(more, !!end));
    });
  }
  if ((m = /^\[TOOL_CALLS\]/.exec(s))) {
    const parts = s.split('[TOOL_CALLS]').slice(1);
    return parts.flatMap((p) => {
      const n = /^\s*([^\s[{(]+)\s*(?:\[CALL_ID\][^[{]*)?(?:\[ARGS\])?\s*(\{[\s\S]*)$/.exec(p);
      return n ? [call(n[1], json(n[2], false))] : inside(p.replace(/<\/s>\s*$/, ''), false, tools);
    });
  }
  for (const [open, close] of PAIRS) {
    if (s.search(open) !== 0) continue;
    const out = [];
    for (let at = 0; ;) {
      open.lastIndex = at;
      const a = open.exec(s);
      if (!a) break;
      close.lastIndex = open.lastIndex;
      const b = close.exec(s);
      out.push(...inside(s.slice(open.lastIndex, b ? b.index : s.length), Boolean(b?.[0]), tools));
      if (!b) break;
      at = b.index + b[0].length;
    }
    open.lastIndex = 0;
    return out;
  }
  if (/^<(function=|invoke name=)/.test(s)) return inside(s, false, tools);

  // No mark: only a whole answer that names tools which exist.
  let body = s.replace(/^<\|python_tag\|>\s*/, '').replace(/^functools\s*(?=\[)/, '').replace(/<\|(eom_id|eot_id|im_end)\|>\s*$/, '').trim();
  const fence = /^```(\w*)[ \t]*\n([\s\S]*?)\n?```$/.exec(body);
  if (fence && /^(json|tool_code|tool_call|python|xml)?$/.test(fence[1])) body = fence[2].trim();
  if (/^<tool_call>/.test(body) && fence) return []; // an example in a code block
  if (body.length > 60_000) return [];
  let list = [];
  try { list = fromJson(body, false); } catch { /* perhaps the other way */ }
  if (!list.length || !list.every(Boolean)) try { list = /^\[?\s*[\w.-]+\(/.test(body) ? fromPython(body.replace(/^print\(([\s\S]*)\)$/, '$1'), false) : []; } catch { list = []; }
  return list.length && list.every((c) => c && names.has(c.function.name)) ? list : [];
}
const json = (text, closed) => { try { return loose(text, closed).value; } catch { return text.trim() || '{'; } };

/**
 * For the Agent only, where nobody asks for an example of a call: one that stands at the very end, after some words, without a
 * mark. "I add them up:" and then JSON, a block of code, name(a=1), or Action and Action Input. What comes after a made-up
 * "Observation:" is thrown away. The names have to be those of tools that exist.
 */
export function lastCall(text, tools = []) {
  const s = String(text ?? '').trim().slice(-20_000), names = tools.map((t) => t?.function?.name).filter(Boolean);
  const act = /(?:^|\n)[*_\s]*Action[*_]*\s*:[*_\s]*([\w.-]+)[^\S\n]*\n+[*_\s]*Action Input[*_]*\s*:[*_]*[^\S\n]*([\s\S]+?)(?=\n[*_\s]*(?:Observation|Thought|Final Answer)[*_]*\s*:|$)/i.exec(s);
  if (act && names.includes(act[1])) return [call(act[1], act[2].replace(/^```\w*\s*|\s*```$/g, '').trim())];
  const fence = /```\w*[ \t]*\n([\s\S]*?)\n?```$/.exec(s), body = fence ? fence[1].trim() : s, lines = body.split('\n');
  let at = body.length;
  for (let i = lines.length - 1; i >= 0; i--) {
    at -= lines[i].length + (i < lines.length - 1 ? 1 : 0);
    const from = body.slice(at).trim(), one = /^`?([\w.-]+)\(\s*(["'])([\s\S]*)\2\s*\)`?$/.exec(from);
    if (one && names.includes(one[1]) && !one[3].includes(one[2])) return [call(one[1], one[3])]; // calculate("3*9")
    if (!/^[[{`\w]/.test(from)) continue;
    const got = findCalls(from.replace(/^`|`$/g, ''), tools);
    if (got.length) return got;
  }
  return [];
}

/* ---------- a call that is nearly right ---------- */

/** Arguments that are not quite JSON, or undefined. Not for a call that may have been cut. */
export function looseArgs(text) {
  const s = String(text ?? '').replace(/^\s*```\w*\s*|\s*```\s*$/g, '');
  try { const { value, end } = loose(s, false); return /^[\s;}]*$/.test(s.slice(end)) ? value : undefined; } catch { return undefined; }
}
const bare = (v) => String(v).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const typesOf = (p) => (Array.isArray(p?.type) ? p.type : p?.type ? [p.type] : []);
const kind = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
const suits = (v, p) => { const t = typesOf(p), k = kind(v); return !t.length || t.includes(k) || (k === 'integer' && t.includes('number')); };

// The same value in the form the tool wants: "5" for a number, 5 for a text. Nothing that changes what it says.
function shaped(v, p) {
  if (isObject(p) && Array.isArray(p.enum) && typeof v === 'string' && !p.enum.includes(v)) { const same = p.enum.filter((e) => bare(e) === bare(v)); return same.length === 1 ? same[0] : v; }
  if (suits(v, p)) return v;
  const t = typesOf(p), wants = (k) => t.includes(k);
  if (typeof v === 'string') {
    const s = v.trim();
    if ((wants('number') || wants('integer')) && /^[+-]?\d{1,15}(\.\d+)?$/.test(s) && (wants('number') || !s.includes('.'))) return Number(s);
    if (wants('boolean') && /^(true|false)$/i.test(s)) return s.toLowerCase() === 'true';
    if (wants('array') || wants('object')) { const o = /^[[{]/.test(s) ? strict(s) : undefined; if (o !== undefined && suits(o, p)) return o; }
  }
  if (wants('string') && ['number', 'boolean'].includes(typeof v)) return String(v);
  if (wants('array') && v !== null && !Array.isArray(v) && (!p.items || suits(v, p.items))) return [v];
  return v;
}

/**
 * Puts a call right where only one meaning is possible, by the description of the tool: another way to write a name, a value
 * as text, all of it one level too deep. For the tools of Kabto also the only field there is under another name ({"expr": ...}
 * for expression). For a tool of an added server nothing is guessed: it may change something, and its data is shown to the person as it is after this.
 * Gives {name, args, fixed} and `error`, the sentence for the model, when something is still missing.
 */
export function mend(name, args, tools) {
  const all = tools.map((t) => t?.function).filter((f) => f?.name);
  let f = all.find((x) => x.name === name), fixed = false;
  if (!f && bare(name)) {
    let near = all.filter((x) => bare(x.name) === bare(name));
    if (!near.length) near = all.filter((x) => !x.name.startsWith('ext_') && bare(name).length >= 5 && (bare(x.name).startsWith(bare(name).slice(0, 7)) && Math.abs(bare(x.name).length - bare(name).length) <= 4)); // calculator, calculation
    if (near.length === 1) { [f] = near; fixed = true; }
  }
  if (!f) return { name, args, fixed: false };
  const own = !f.name.startsWith('ext_'), p = isObject(f.parameters) ? f.parameters : {}, props = isObject(p.properties) ? p.properties : {}, keys = Object.keys(props), must = (Array.isArray(p.required) ? p.required : []).filter((k) => Object.hasOwn(props, k));
  const only = must.length === 1 ? must[0] : must.length === 0 && keys.length === 1 ? keys[0] : '';
  if (!isObject(args)) {
    if (own && only && ['string', 'number'].includes(typeof args) && String(args).trim() && suits('', props[only])) { args = { [only]: String(args).trim() }; fixed = true; } else return { name: f.name, args, fixed };
  }
  const outer = Object.keys(args);
  if (outer.length && outer.every((k) => !Object.hasOwn(props, k) && ['arguments', 'parameters', 'args', 'input', 'name', 'tool'].includes(k)) && keys.length) { // the whole call once more inside
    const within = outer.map((k) => args[k]).filter(isObject);
    if (within.length === 1) { [args] = within; fixed = true; }
  }
  const out = {};
  for (const [k, v] of Object.entries(args)) {
    const near = Object.hasOwn(props, k) ? [] : keys.filter((x) => bare(x) === bare(k) && !Object.hasOwn(args, x)), to = near.length === 1 ? near[0] : k;
    if (v === null && Object.hasOwn(props, to) && !must.includes(to) && !suits(null, props[to])) { fixed = true; continue; } // null for "left out"
    const good = Object.hasOwn(props, to) ? shaped(v, props[to]) : v;
    if (to !== k || good !== v) fixed = true;
    put(out, to, good);
  }
  let missing = must.filter((k) => !Object.hasOwn(out, k));
  const extra = Object.keys(out).filter((k) => !Object.hasOwn(props, k));
  if (own && missing.length === 1 && only && extra.length === 1 && suits(shaped(out[extra[0]], props[only]), props[only])) {
    const v = shaped(out[extra[0]], props[only]);
    delete out[extra[0]];
    put(out, only, v);
    fixed = true; missing = [];
  }
  if (!missing.length) return { name: f.name, args: out, fixed };
  const example = JSON.stringify(Object.fromEntries(must.map((k) => [k, out[k] ?? `<${typesOf(props[k])[0] ?? 'value'}>`])));
  return { name: f.name, args: out, fixed, error: `The call was not run: ${missing.map((k) => `"${k}"`).join(' and ')} ${missing.length === 1 ? 'is' : 'are'} missing. Call ${f.name} again with arguments like ${example.length > 600 ? missing.join(', ') : example}.` };
}

/* ---------- while the answer comes in ---------- */

// Shows an answer piece by piece and holds back what may be a call. push(text) and end() return what can be shown now;
// after end(), `held` is the text to give to findCalls(). When that finds nothing, the text was an ordinary answer: show it.
export function callFilter(tools = []) {
  const names = tools.map((t) => t?.function?.name).filter(Boolean);
  let buf = '', shown = '', holding = false, first = true;
  // Can an answer that starts like this still become a call without a mark?
  const perhaps = (s) => {
    const t = s.trimStart();
    if (!t) return true;
    if ('functools['.startsWith(t.slice(0, 10))) return true;
    const code = /^(?:`{1,2}$|```(\w*)$|```(json|tool_code|tool_call|python|xml)?[ \t]*\n)/.exec(t);
    if (t[0] === '`') { if (!code) return false; const rest = t.replace(/^`+\w*[ \t]*\n?/, ''); return !rest.trim() || begins(rest.trimStart()); }
    return begins(t);
  };
  const begins = (t) => {
    if (/^\[?\s*\{/.test(t)) { const k = t.replace(/^\[?\s*\{\s*/, ''); return !k || /^["']?(name|function|function_call|tool|tool_name|tool_calls|type|id|action|arguments|parameters)?["']?(\s*:|$)/.test(k) || (k.length < 14 && /^["']?[a-z_]*$/.test(k)); }
    const word = t.replace(/^\[\s*/, '').replace(/^print\(/, '');
    if (!word || 'print('.startsWith(word)) return true;
    return names.some((n) => n.startsWith(word) || word.startsWith(`${n}(`));
  };
  const inCode = (before) => (before.match(/```/g)?.length ?? 0) % 2 === 1 || before.endsWith('`');
  return {
    get held() { return buf; },
    push(text, end = false) {
      buf += text;
      if (!names.length) { const out = buf; buf = ''; return out; }
      if (holding) return '';
      let from = 0;
      for (;;) {
        const hit = MARKS.map((m) => buf.indexOf(m, from)).filter((i) => i >= 0).sort((a, b) => a - b)[0];
        if (hit === undefined) break;
        if (inCode(shown + buf.slice(0, hit))) { from = hit + 1; first = false; continue; }
        const out = buf.slice(0, hit).trimEnd();
        buf = buf.slice(hit); shown += out; holding = true;
        return out;
      }
      if (first && !end && perhaps(buf)) return '';
      if (first && end && perhaps(buf)) { holding = true; return ''; }
      first = false;
      let cut = buf.length;
      if (!end) for (const m of MARKS) for (let n = Math.min(m.length - 1, buf.length); n > 0; n--) if (m.startsWith(buf.slice(-n))) { cut = Math.min(cut, buf.length - n); break; }
      const out = buf.slice(0, cut);
      buf = buf.slice(cut); shown += out;
      return out;
    },
    end() { return this.push('', true); },
  };
}
