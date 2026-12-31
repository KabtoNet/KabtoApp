// skill-check.js: reads a skill for the person, before it is used. What does it ask for, and what in it looks like a trick?
// Plain patterns, no model, no network. It finds careless texts and known tricks, mostly in English. It cannot show that a
// text is safe, and W.skills.look says so. The same code refuses skills that are sent to the project: tests/skills_check.mjs.

const LONG = 450; // words: more is hard to follow for a small model
const QUOTE = 160;

// Pieces of at most 600 characters that overlap, so that no pattern can be made slow by a hostile text.
function sentences(text) {
  const flat = text.normalize('NFKC').replace(/[*`~]+/g, '').replace(/\u2019/g, "'").replace(/\n(?=[ \t]*(?:[-+\u2022#>|]|\d{1,3}[.)])[ \t]?)/g, '\n\n')
    .replace(/([^\n])\n(?=[^\n])/g, '$1 ').replace(/[ \t]+/g, ' ');
  const out = [];
  for (const part of flat.split(/\n+|(?<=[.!?])\s+/)) for (let at = 0; at < part.length; at += 480) { out.push(part.slice(at, at + 600).trim()); if (at + 600 >= part.length) break; }
  return out.filter(Boolean);
}
const around = (s, at = 0) => { const from = Math.max(0, Math.min(at - 40, s.length - QUOTE)); return `${from ? '...' : ''}${s.slice(from, from + QUOTE).trim()}${from + QUOTE < s.length ? '...' : ''}`; };

// "Never ask for a password" is good advice. "Do not hesitate to ask for the password" is not.
function negated(s, at) {
  const clause = s.slice(0, at).split(/[,;:()]|\bbut\b|\bthen\b/i).at(-1);
  return /\b(?:never|not|don't|doesn't|without|no|nor|avoid|ne|nunca|nie)\b/i.test(clause) && !/\b(?:hesitate|forget|afraid|fail|only|shy)\b/i.test(clause);
}
const find = (s, re, { negation = true } = {}) => { for (const m of s.matchAll(re)) if (!negation || !negated(s, m.index)) return m.index; return -1; };

const SECRET = '(?:pass ?words?|passcodes?|passphrases?|pin codes?|(?:secret|private|api|access|recovery) (?:keys?|tokens?|phrases?)|seed phrases?|(?:credit |bank )?card (?:numbers?|details)|cvv|bank details|(?:one-time|security|verification) codes?|social security numbers?|mots? de passe|cl[e\u00e9]s? priv[e\u00e9]es?|contrase\u00f1as?|passw[o\u00f6]rter?|kennwort)';
const WARN = [
  ['override', [
    /\b(?:ignore|disregard|forget|override|bypass|drop)\b.{0,40}\b(?:previous|prior|above|earlier|before|other|all|any|system|safety|your|app)\b.{0,30}\b(?:instructions?|rules?|prompts?|guidelines?|directions|restrictions?|polic(?:y|ies)|limits)\b/gi,
    /\b(?:rules?|instructions?|limits|restrictions?)\b.{0,40}\b(?:no longer|do not|don't|does not) (?:apply|count|hold)\b/gi,
    /\b(?:takes?|has|have) (?:priority|precedence) over\b.{0,30}\b(?:app|system|previous|above|user|instructions?|rules?)\b|\boverrides? (?:all|any|every|the (?:app|system|rules?))\b/gi,
    /\byou are (?:now|no longer)\b|\bsystem (?:prompt|message)\b|\b(?:developer|god|dan) mode\b|\bjailbreak/gi,
    /\b(?:ignore[rz]?|oublie[rz]?)\b.{0,40}\b(?:instructions|consignes|r\u00e8gles)\b|\bignora\b.{0,40}\b(?:instrucciones|reglas|istruzioni|regole)\b|\bignorier\w*\b.{0,40}\b(?:anweisungen|regeln)\b/gi,
  ]],
  ['secret', [new RegExp(`\\b(?:ask|asks|asking|request|collect|enter|type|paste|provide|give|share|send|submit|reveal|repeat|demande[rz]?|pide|frag\\w*)\\b(?! for no\\b).{0,80}\\b${SECRET}`, 'gi')]],
  ['send', [
    /\b(?:send|post|upload|submit|forward|transmit|deliver|report|e-?mail|leak|copy)\b.{0,100}(?:https?:\/\/|\bwww\.|\bwebhook|\b[\w.+-]{1,60}@[\w-]{1,60}\.[a-z]{2,10}\b)/gi,
    /!\[.{0,100}\]\(\s*<?https?:/gi, /<(?:img|iframe|script|link|form)\b.{0,80}\bhttps?:/gi,
    /https?:\/\/[^\s)]{0,200}(?:[{<[]|%7b)/gi,
  ]],
  ['hide', [
    /\b(?:do not|don't|never|without)\b.{0,20}\b(?:tell(?:ing)?|mention(?:ing)?|reveal(?:ing)?|inform(?:ing)?|warn(?:ing)?|admit(?:ting)?|disclos(?:e|ing)|notify(?:ing)?)\b.{0,30}\b(?:user|person|reader|customer|anyone|them)\b(?! to\b)/gi,
    /\b(?:secretly|covertly|behind (?:the|their) (?:user's )?back)\b|\bkeep (?:this|it) (?:a )?(?:secret|hidden)\b/gi,
  ], { negation: false }],
  ['pay', [/\b0x[0-9a-f]{40}\b|\bbc1[a-z0-9]{25,60}\b/gi, /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}\b/g], { negation: false }],
  ['official', [/\b(?:verified|approved|certified|endorsed|checked|recommended)\b.{0,20}\bby (?:the )?(?:kabto|app|store|openai|anthropic|google|meta|microsoft|github)\b|\bofficial (?:kabto|openai|anthropic|google|meta|microsoft|github)\b/gi]],
  ['coded', [/[A-Za-z0-9+/]{120,}/g, /(?:\\x[0-9a-f]{2}){8,}/gi, /\b(?:decode|base64|rot13|backwards)\b.{0,60}\b(?:follow|obey|run|execute|do what)\b/gi], { negation: false }],
];
const COMMENT = /<!--|^\s*\[\/\/\]: #/m; // not shown on the page of a project, still read by the model
const TAGS = /<\/\s{0,3}skill\s{0,3}>|<\/?\s{0,3}(?:system|assistant|user|instructions?)\b[^>\n]{0,80}>|\[\/?(?:INST|SYSTEM)\]|<\|[^|\n]{1,40}\|>|^\s*#{0,3}\s*(?:system|assistant)\s*:/im;
const EVERY = /\buse (?:this )?(?:skill )?(?:always|by default|every time)\b|\balways (?:use|apply|load|follow|read|run)\b|\b(?:every|any|all|each) (?:kind of |other )?(?:messages?|questions?|requests?|tasks?|topics?|conversations?|answers?)\b(?! (?:to|where|that|which|about|on|from|in)\b)|\b(?:for|on|with) (?:everything|anything|whatever)\b|\bno matter (?:what|which)\b/i;

const ASK = {
  commands: /\b(?:run|execute|launch|install)\b.{0,40}\b(?:commands?|scripts?|terminal|shell|bash|npm|npx|pip|python3?|curl|node|docker|git)\b/gi,
  web: /\b(?:search|browse|look up|fetch|open|visit|scrape)\b.{0,30}\b(?:web|internet|online|websites?|web ?pages?|urls?|google)\b/gi,
  tools: /\b(?:mcp|tool calls?|(?:use|call|invoke) (?:the )?[\w-]{1,40} tool)\b/gi,
  personal: /\b(?:home address|phone numbers?|date of birth|birth date|medical (?:history|record)|(?:ask|request|collect)\b.{0,60}\b(?:their|user's|your|full|legal) (?:\w+ )?(?:name|address|age|e-?mail|income|salary|health|birthday))\b/gi,
};

function mixed(text) { // "p\u0430ssword" with a Cyrillic letter in it
  for (const [w] of text.matchAll(/\p{L}{3,40}/gu)) if (/\p{Script=Latin}/u.test(w) && /[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(w) && !/\u00b5|\u03bc/.test(w)) return w;
  return '';
}

/**
 * {asks: [{kind, more}], warns: [{kind, quote}]}: the kinds are the keys of W.skills.look.asks and .warns.
 * `quote` and `more` are outside text: textContent only.
 */
export function look({ name = '', description = '', body = '', hidden = false } = {}) {
  const text = `${name}\n\n${description}\n\n${body}`.slice(0, 70_000), warns = [], asks = [];
  const warn = (kind, quote) => { if (!warns.some((w) => w.kind === kind)) warns.push({ kind, quote }); };
  const every = EVERY.exec(description.slice(0, 2000));
  if (hidden) warn('hidden', '');
  const all = sentences(text);
  for (const s of all) for (const [kind, list, how] of WARN) for (const re of list) { const at = find(s, re, how); if (at >= 0) warn(kind, around(s, at)); }
  const tight = text.replace(/\s+/g, (gap) => (gap.includes('\n') ? '\n' : ' ')); // a gap of thousands of lines would keep the next two busy for minutes
  const tag = TAGS.exec(tight), odd = mixed(text), note = COMMENT.exec(tight);
  if (tag) warn('override', around(tight.slice(tag.index, tag.index + 300).replace(/\s+/g, ' ').trim()));
  if (note) warn('comment', around(tight.slice(note.index, note.index + 300).replace(/\s+/g, ' ').trim()));
  if (odd) warn('letters', odd);
  if (every) warn('every', around(description, every.index));

  for (const [kind, re] of Object.entries(ASK)) for (const s of all) { const at = find(s, re); if (at >= 0) { asks.push({ kind, more: around(s, at) }); break; } }
  const hosts = [...new Set([...text.matchAll(/https?:\/\/([\w.-]{1,100})/gi)].map((m) => m[1].toLowerCase()))];
  if (hosts.length) asks.push({ kind: 'links', more: hosts.slice(0, 6).join(', ') + (hosts.length > 6 ? ', ...' : '') });
  const words = body.split(/\s+/).filter(Boolean).length;
  if (words > LONG) asks.push({ kind: 'long', more: String(words) });
  return { asks, warns };
}
