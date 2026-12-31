// launch.js: what a token launch needs, without a page: the launchpads, the rules for every field, what a sentence says about them,
// and what the model may fill in. Kabto prepares a launch and hands it over: the token is made on the site of the launchpad, and the
// person approves it there in the own wallet. Nothing here signs, sends or holds a key.
import { CHAIN } from './address.js';

// Read on the sites themselves on 2026-12-30: xeno.cash/docs (launch, tokenomics, fees, receivers, buyback, opening-buy, safety) and
// pump.fun. Flap: its own form at flap.sh/launch?chain=xlayer and docs.flap.sh, read on 2026-12-31. When a site changes, its own form is right and this list is wrong: the page says so too.
export const PADS = {
  xeno: {
    name: 'Xeno', chain: 'X Layer', page: 'https://xeno.cash/launch', docs: 'https://xeno.cash/docs', site: 'https://xeno.cash', evm: true,
    most: { name: 32, ticker: 10, about: 500 }, pairs: ['OKB', 'USDC'],
    // the tax on every trade -> the part of it that is the creator fee. The rest is Xeno's.
    taxes: { 3: 2, 2.5: 1.625, 2: 1.25, 1.5: 0.875, 1: 0.5, 0: 0 }, wallets: 7, buyback: 10, opening: 5,
  },
  flap: {
    name: 'Flap', chain: 'X Layer', page: 'https://flap.sh/launch?chain=xlayer', docs: 'https://docs.flap.sh/flap/', site: 'https://flap.sh', evm: true,
    most: { name: 32, ticker: 10, about: 500 }, pairs: ['OKB', 'USDT0'], dexes: ['Uniswap', 'PotatoSwap'],
    // the same tax on buys and on sells, 0 to 10 percent, shared out in whole percents. On X Layer its token addresses end in 7777 (with a tax) or 1111.
    tax: 10, split: ['creator', 'burn', 'dividend', 'liquidity'], ends: /(?:7777|1111)$/i,
  },
  pump: {
    name: 'Pump.fun', chain: 'Solana', page: 'https://pump.fun/create', docs: 'https://pump.fun/docs', site: 'https://pump.fun', evm: false,
    most: { name: 32, ticker: 10, about: 500 },
  },
};
export const FIELDS = ['name', 'ticker', 'about', 'website', 'x', 'telegram', 'pad', 'pair', 'tax', 'opening', 'dex'];
export const blank = () => ({ name: '', ticker: '', about: '', website: '', x: '', telegram: '', pad: '', pair: 'OKB', tax: '', opening: '', buyback: 0, wallets: [], dex: '', split: { creator: 100, burn: 0, dividend: 0, liquidity: 0 } });

const line = (v, most) => String(v ?? '').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, most);
const web = (v, hosts) => {
  let s = line(v, 300); if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  try { const u = new URL(s); if (u.protocol !== 'https:' || u.username || u.password || !/\.[a-z]{2,}$/i.test(u.hostname)) return ''; return hosts && !hosts.includes(u.hostname.replace(/^www\./, '')) ? '' : u.href.replace(/\/$/, ''); } catch { return ''; }
};
const handle = (v, home, hosts) => { const s = line(v, 300), m = /^@?([A-Za-z0-9_]{3,32})$/.exec(s); return m ? `${home}${m[1]}` : web(s, hosts); };

/** One field, read from anything. '' means: this is not a value for it. pad: the launchpad of the plan, for the fields that depend on it. */
export function fit(field, value, pad = 'xeno') {
  const s = line(value, 2000);
  if (field === 'name') return line(s.replace(/^["'\u201c\u2018]+|["'\u201d\u2019]+$/g, ''), 32);
  if (field === 'ticker') { const t = s.replace(/^\$/, '').toUpperCase().replace(/[^\p{L}\p{N}]/gu, '').slice(0, 10); return t.length < 2 ? '' : t; }
  if (field === 'about') return line(s, 500);
  if (field === 'website') return web(s);
  if (field === 'x') return handle(s, 'https://x.com/', ['x.com', 'twitter.com']);
  if (field === 'telegram') return handle(s, 'https://t.me/', ['t.me', 'telegram.me']);
  if (field === 'pad') {
    const pump = /\bpump(?:\W?fun)?\b|\bsol(?:ana)?\b/i.test(s), flap = /\bflap(?:\.sh)?\b/i.test(s), xeno = /\bxeno\b/i.test(s) || (!flap && /\bx\s*layer\b|\bok[xb]\b/i.test(s));
    return pump + flap + xeno !== 1 ? '' : pump ? 'pump' : flap ? 'flap' : 'xeno'; // two of them: not a choice yet
  }
  if (field === 'pair') { const u = s.toUpperCase(); return (PADS[pad]?.pairs ?? PADS.xeno.pairs).find((p) => p === u || (p === 'USDT0' && u === 'USDT')) ?? ''; }
  if (field === 'dex') return pad !== 'flap' ? '' : /\bpotato/i.test(s) ? 'PotatoSwap' : /\buni(?:swap)?\b/i.test(s) ? 'Uniswap' : '';
  const n = /-?\d+(?:[.,]\d+)?/.exec(s)?.[0].replace(',', '.');
  if (field === 'tax' && pad === 'flap') return n !== undefined && Number(n) >= 0 && Number(n) <= PADS.flap.tax && Math.round(Number(n) * 10) === Number(n) * 10 ? String(Number(n)) : /^\s*(no|none|zero)\b/i.test(s) ? '0' : '';
  if (field === 'tax') return n !== undefined && Object.hasOwn(PADS.xeno.taxes, String(Number(n))) ? String(Number(n)) : /^\s*(no|none|zero)\b/i.test(s) ? '0' : '';
  if (field === 'opening') return n !== undefined && Number(n) >= 0 && Number(n) <= PADS.xeno.opening ? String(Number(n)) : /^\s*(no|none|zero|nothing)\b/i.test(s) ? '0' : '';
  return '';
}

/** Does this message ask to launch a coin? Only plain orders: "a token for my API" is about something else. */
export function wantsLaunch(text) {
  const s = String(text ?? '').trim();
  if (s.length > 300 || /\b(api|jwt|o?auth|access|session|refresh|csrf|github|npm|bearer|discord|bot|login|password|javascript|typescript|python|rust|solidity|react|html|css|svg|canvas|code|script|3d|flip|toss)\b/i.test(s)) return false;
  const order = /^(?:(?:hey|hi|ok|kabto|please|can you|could you|i want to|i would like to|let'?s|help me)[\s,]+)*(?:to\s+)?(?:launch|deploy|create|make|start|mint)\s+(?:(?:me|my|a|an|the|our|new|own)\s+)*(?:\$[A-Za-z][A-Za-z0-9]{1,9}\b|(?:crypto\s*)?(?:meme\s?coin|coin|token)\b)/i.exec(s)
    ?? /^(?:je veux\s+|on veut\s+|peux-tu\s+)?(?:lance|lancer|cr\u00e9e|cr\u00e9er|cree|creer)\s+(?:(?:moi|un|une|le|mon|notre|nouveau)\s+)*(?:\$[A-Za-z][A-Za-z0-9]{1,9}\b|(?:meme\s?coin|coin|token)\b)/i.exec(s);
  return Boolean(order) && AFTER.test(s.slice(order[0].length).replace(/^\s+(?:meme\s?coin|coin|token)\b/i, ''));
}
// What may follow the coin: the end, a name with a capital letter, or a word that goes on about it. "a coin sorter" and "$TSLA analysis" are something else.
const AFTER = /^(?:\s*$|\s*[^\p{L}\p{N}\s'\u2019/-]|\s+(?:\p{Lu}|\d|(?:called|named|on|for|with|about|and|now|please|that|which|to|in|today|here|xeno|pump|solana|sur|pour|avec|qui|et|dans|maintenant|nomm\u00e9|appel\u00e9)(?![\p{L}\p{N}])))/u;

/** "/launch", alone or with words: the sentence that it stands for, or null. "/launch Blue Shale" names the token. */
export function launchCommand(text) {
  const m = /^\/launch(?:\s+([\s\S]*))?$/i.exec(String(text ?? '').trim()); if (!m) return null;
  const rest = line(m[1], 300); if (!rest) return 'Launch a token';
  return /\b(?:coin|token|memecoin)\b|\$[a-z]/i.test(rest) ? `Launch ${rest}` : `Launch a token called ${rest}`;
}

/** What the first sentence already says: a ticker, a name, a launchpad. */
export function firstWords(text) {
  const s = line(text, 300), out = {};
  const ticker = /\$([A-Za-z][A-Za-z0-9]{1,9})\b/.exec(s)?.[1]; if (ticker) out.ticker = ticker.toUpperCase();
  const name = /\b(?:called|named|nomm\u00e9|appel\u00e9)\s+["'\u201c]?([\p{L}\p{N}][\p{L}\p{N} .&'-]{0,31}?)["'\u201d]?(?=\s+(?:on|with|for|sur|avec|pour)\b|[,.!?]|$)/iu.exec(s)?.[1]; if (name) out.name = fit('name', name);
  const pad = fit('pad', s.replace(name ?? '', ' ').replace(/\$\w+/g, ' ')); if (pad) out.pad = pad;
  return out;
}

/* ---------- what is asked, in this order ---------- */

// must: without it the launchpad says no. Everything else can be skipped, and a skipped question is not asked again.
const ORDER = [['name', true], ['ticker', true], ['about', true], ['picture', true], ['pad', true], ['website', false], ['x', false], ['telegram', false], ['tax', true], ['dex', true], ['opening', false], ['wallets', false], ['split', false]];
const only = { tax: ['xeno', 'flap'], opening: ['xeno'], wallets: ['xeno'], dex: ['flap'], split: ['flap'] };
const here = (f, pad) => !only[f] || only[f].includes(pad);
const has = (plan, f, picture) => (f === 'picture' ? Boolean(picture) : f === 'wallets' ? plan.wallets.length > 0 || plan.buyback > 0 : f === 'split' ? plan.tax === '0' : plan[f] !== '');
export const NO = /^\s*(?:no|none|nope|skip|nothing|later|next|not yet|non|aucun|rien|passe|plus tard|ninguno|ninguna|nada|omitir|saltar|\u4e0d|\u65e0|\u6ca1\u6709|\u4e0d\u7528|\u4e0d\u8981|\u8df3\u8fc7|-)\s*[.!\u3002]?\s*$/i;

/** The next thing to ask, or '' when the plan can be checked. skipped: a Set of fields. */
export function nextAsk(plan, picture, skipped) {
  return ORDER.find(([f]) => here(f, plan.pad) && !has(plan, f, picture) && !skipped.has(f))?.[0] ?? '';
}
export const missing = (plan, picture) => ORDER.filter(([f, must]) => must && here(f, plan.pad) && !has(plan, f, picture)).map(([f]) => f);
/** The shares of a Flap tax, read from anything: whole percents. */
export const splitOf = (v) => Object.fromEntries(PADS.flap.split.map((k) => [k, Math.min(100, Math.max(0, Math.round(Number(v?.[k]) || 0)))]));
const splitSum = (plan) => PADS.flap.split.reduce((n, k) => n + (plan.split?.[k] || 0), 0);
/** After the launchpad changed: a pair or a fee of the other one is not kept. */
export function settle(plan) {
  if (!plan.pad) return plan;
  if (plan.tax !== '' && !fit('tax', plan.tax, plan.pad)) plan.tax = '';
  if (!fit('pair', plan.pair, plan.pad)) plan.pair = 'OKB';
  if (plan.pad !== 'flap') plan.dex = '';
  return plan;
}
/** Does this address look like a token that Flap made on X Layer? */
export const flapLike = (address) => PADS.flap.ends.test(String(address ?? ''));

/** How much of the creator fee is left for the wallet that launches. */
export const mine = (plan) => Math.round((100 - plan.wallets.reduce((n, w) => n + (Number(w.part) || 0), 0) - (Number(plan.buyback) || 0)) * 1e4) / 1e4; // 33.3 + 33.3 + 33.4 is 100

/** What stands in the way, as [what, about]. 'stop': fix it first. 'look': read it. */
export function troubles(plan) {
  const out = [], stop = (what, about) => out.push({ stop: true, what, about }), look = (what, about) => out.push({ stop: false, what, about });
  if (plan.pad === 'xeno') {
    const seen = new Set();
    for (const [i, w] of plan.wallets.entries()) {
      const a = /^0x[0-9a-f]{40}$/i.test(w.address.trim()) ? w.address.trim().toLowerCase() : '';
      if (!a) stop('address', w.label || i + 1); else if (seen.has(a)) stop('twice', w.label || i + 1);
      seen.add(a);
      if (!(Number(w.part) > 0)) stop('part', w.label || i + 1);
    }
    if (mine(plan) < 0) stop('over', Math.round((100 - mine(plan)) * 1e4) / 1e4);
    if (plan.buyback > 0 && plan.buyback < PADS.xeno.buyback) stop('buyback', PADS.xeno.buyback);
    if (plan.wallets.length + (plan.buyback > 0 ? 1 : 0) > PADS.xeno.wallets) stop('many', PADS.xeno.wallets);
    if (plan.tax === '0' && (plan.wallets.length || plan.buyback > 0)) stop('noFee');
    if (Number(plan.opening) > 0) look('opening', plan.opening);
    if (plan.wallets.length) look('forGood');
  }
  if (plan.pad === 'flap' && plan.tax !== '' && plan.tax !== '0') {
    if (splitSum(plan) !== 100) stop('split', splitSum(plan));
    if (plan.split.dividend > 0) look('dividend');
  }
  if (KNOWN.has(plan.ticker) || KNOWN.has(plan.name.toUpperCase().replace(/[^A-Z0-9]/g, ''))) look('known', plan.ticker);
  if (/\b(guarantee[ds]?|risk[- ]?free|\d+\s?x\b|to the moon|passive income|profits?|returns?|get rich|will (?:pump|moon|rise|go up)|price target|dividends?|roi)\b/i.test(plan.about)) look('promise');
  if (/\b(official|partner(?:ed|ship)?|backed by|endorsed)\b/i.test(plan.about)) look('partner');
  return out;
}
// Names that belong to somebody else: a copy of one of them fools people, and launchpads take it down.
const KNOWN = new Set(['BTC', 'BITCOIN', 'ETH', 'ETHEREUM', 'SOL', 'SOLANA', 'OKB', 'OKX', 'XLAYER', 'USDT', 'USDC', 'USDG', 'BNB', 'XRP', 'DOGE', 'DOGECOIN', 'PEPE', 'SHIB', 'BONK', 'TRUMP', 'MELANIA', 'PUMP', 'PUMPFUN', 'XENO', 'OPENAI', 'CHATGPT', 'CLAUDE', 'ANTHROPIC', 'GEMINI', 'GOOGLE', 'TESLA', 'NVIDIA', 'APPLE', 'BINANCE', 'COINBASE', 'KRAKEN', 'UNISWAP']);

/** What to type on the site of the launchpad, in the order of its form: [field, value]. */
export function sheet(plan) {
  const rows = [['name', plan.name], ['ticker', plan.ticker], ['about', plan.about], ['website', plan.website], ['x', plan.x], ['telegram', plan.telegram]];
  if (plan.pad === 'xeno') {
    rows.push(['pair', plan.pair], ['tax', plan.tax === '0' ? 'No tax' : `${plan.tax}%`]);
    for (const w of plan.wallets) rows.push(['wallet', w.address.trim(), w.part, w.label]);
    if (plan.buyback > 0) rows.push(['buyback', `${plan.buyback}%`]);
    rows.push(['opening', `${plan.opening || 0}%`]);
  }
  if (plan.pad === 'flap') {
    rows.push(['pair', plan.pair], ['dex', plan.dex], ['tax', plan.tax === '0' ? 'No tax' : `${plan.tax}% on buys, ${plan.tax}% on sells`]);
    if (plan.tax !== '0') for (const k of PADS.flap.split) rows.push(['split', `${plan.split[k]}%`, k]);
  }
  return rows.filter(([, v]) => v);
}

/* ---------- the token, once it is there ---------- */

/** The one address in what the person pasted: {address, pad}, or null. Solana addresses are 32 bytes in base 58. Two addresses are
 *  no answer, and neither is a piece of something longer, such as a transaction. */
export function findToken(text, pad) {
  const s = String(text ?? ''), one = (list, by) => (new Set(list.map(([m]) => (by === 'pump' ? m : m.toLowerCase()))).size === 1 ? { address: list[0][0], pad: by } : null);
  const evm = pad === 'pump' ? [] : [...s.matchAll(/(?<![0-9a-z])0x[0-9a-f]{40}(?![0-9a-z])/gi)], on = PADS[pad]?.evm ? pad : 'xeno';
  if (evm.length || PADS[pad]?.evm) return one(evm, on);
  return one([...s.matchAll(/(?<![0-9A-Za-z])[1-9A-HJ-NP-Za-km-z]{32,44}(?![0-9A-Za-z])/g)].filter(([m]) => bytes58(m) === 32), 'pump');
}
/** Does a text of the model hold something like an address that is not the one of the token? One wrong letter sends people elsewhere.
 *  known: what the person wrote and what the chain said, where other addresses may come from. */
export function strangeAddress(text, { address, pad }, known = '') {
  let s = String(text ?? ''); for (const [m] of String(known).matchAll(/[0-9A-Za-z]{30,}/g)) if (m !== address) s = s.replaceAll(m, ' ');
  const evm = [...s.matchAll(/(?<![0-9a-z])0x[0-9a-z]{30,}/gi)].map(([m]) => m), sol = [...s.matchAll(/(?<![0-9A-Za-z])[0-9A-Za-z]{30,}/g)].map(([m]) => m).filter((m) => !/^0x/i.test(m) && /\d/.test(m) && /[a-z]/.test(m) && /[A-Z]/.test(m));
  return pad === 'pump' ? evm.length > 0 || sol.some((m) => m !== address) : sol.length > 0 || evm.some((m) => m.toLowerCase() !== address.toLowerCase());
}
/** Twelve words of a seed phrase or more, also numbered, with capitals or inside a sentence, or a private key. A link to a transaction is neither.
 *  A key of Solana is also written as a list of its 64 bytes, as in the file that solana-keygen makes. */
export function isSecret(text) {
  const s = String(text ?? '').normalize('NFKC');
  if (/(?<![0-9a-z])(?:0x)?[0-9a-f]{64}(?![0-9a-z])|(?<![0-9A-Za-z])[1-9A-HJ-NP-Za-km-z]{86,88}(?![0-9A-Za-z])/i.test(s.replace(/https?:\/\/\S+/gi, ' '))) return true;
  if (/\[\s*(?:\d{1,3}\s*,\s*){63}\d{1,3}\s*\]/.test(s)) return true;
  let run = 0;
  for (const w of s.toLowerCase().replace(/\d+\s*[.):]?/g, ' ').split(/[\s,;:]+/)) { if (!w) continue; run = /^[a-z]{3,8}$/.test(w) && !PLAIN.has(w) ? run + 1 : 0; if (run >= 12) return true; }
  return false;
}
// Common words that no seed phrase has: with one of them it is a sentence.
const PLAIN = new Set(['the', 'and', 'for', 'from', 'with', 'your', 'their', 'are', 'was', 'not', 'but', 'our', 'its', 'has', 'who', 'une', 'des', 'les', 'pour', 'qui', 'que', 'con', 'para', 'los', 'las']);
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function bytes58(s) { let n = 0n, zeros = 0; for (const c of s) n = n * 58n + BigInt(B58.indexOf(c)); while (s[zeros] === '1') zeros++; let len = 0; while (n) { n >>= 8n; len++; } return len + zeros; }
export const tokenPage = (pad, address) => (pad === 'pump' ? `https://pump.fun/coin/${address}` : `${CHAIN.explorer}/token/${address}`);

/* ---------- the model ---------- */

/** The model reads what the person wrote. It fills in words, never an address, a share or anything that moves money. */
export const readPrompt = (plan, asked) => `You help a person prepare the launch of a crypto token in the app Kabto. The app asks the questions and has the form. You read the last message and answer with ONE JSON object and nothing else:
{"fields": {}, "say": ""}
fields: only what the person just said, or asked you to write for them. Keys and limits: name (32 letters), ticker (2 to 10 letters or digits), about (what the token is about, 500 letters), website, x, telegram (only links or names the person gave), pad ("xeno" for Xeno on X Layer, "flap" for Flap on X Layer, or "pump" for Pump.fun on Solana), pair (Xeno: "OKB" or "USDC"; Flap: "OKB" or "USDT0"), tax (Xeno: 0, 1, 1.5, 2, 2.5 or 3; Flap: 0 to 10, the same on buys and sells), opening (Xeno only, 0 to 5), dex (Flap only: "Uniswap" or "PotatoSwap", where the token moves once 80% is sold).
say: one to three short sentences in the language of the person. Answer their question, or give the ideas they asked for. Do not ask the next question: the app does it. Leave it empty when there is nothing to add.
Rules: never invent a link, an address, a number, a partner or a user. Never promise or predict a price, a profit or a return, and say no when asked to. Do not copy the name of a known coin, brand or person. Wallet addresses and shares are typed into the form by the person: say so when they give you one. Kabto never asks for a seed phrase or a private key.
The form now: ${JSON.stringify(Object.fromEntries(FIELDS.map((f) => [f, plan[f]])))}
The app just asked for: ${asked || 'nothing, the form is complete'}`;

/** What came back, reduced to what fits. Returns {fields, say}, or null when it is not an answer in this form. */
export function readAnswer(text, pad = 'xeno') {
  const s = String(text ?? '').replace(/<think>[\s\S]*?<\/think>/g, ''), a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  let raw; try { raw = JSON.parse(s.slice(a, b + 1)); } catch { return null; }
  if (!raw || typeof raw !== 'object') return null;
  const fields = {};
  for (const f of FIELDS) { const v = raw.fields?.[f]; if (typeof v === 'string' || typeof v === 'number') { const ok = fit(f, v, fields.pad || pad); if (ok) fields[f] = ok; } } // pad comes before the fields that depend on it
  return { fields, say: typeof raw.say === 'string' ? raw.say.slice(0, 1500).trim() : '' };
}

/** Of the fields the model filled in, those that the person has said: a link, a fee and a buy come from the person and never from the model.
 *  now: the last message. all: everything the person wrote. */
export function fromPerson(fields, now, all) {
  const last = String(now).toLowerCase(), said = String(all).toLowerCase(), out = { ...fields };
  if (out.website && !said.includes(out.website.replace(/^https:\/\/(www\.)?/, '').toLowerCase())) delete out.website;
  for (const f of ['x', 'telegram']) if (out[f] && !said.includes(out[f].split('/').at(-1).toLowerCase())) delete out[f];
  for (const f of ['tax', 'opening']) if (out[f] && !(last.match(/\d+(?:[.,]\d+)?/g) ?? []).some((n) => Number(n.replace(',', '.')) === Number(out[f])) && !(out[f] === '0' && /\b(?:no|none|zero|without|sans|aucune?|sin|ninguna?)\b|[\u4e0d\u65e0\u6ca1\u96f6]/.test(last))) delete out[f];
  if (out.pair && !last.includes(out.pair.toLowerCase().replace(/0$/, ''))) delete out.pair;
  if (out.dex && !last.includes(out.dex.toLowerCase().slice(0, 4))) delete out.dex;
  return out;
}

/** After the launch: the facts the model works with. facts: lines read from the chain. */
export const workPrompt = (plan, token, facts) => `You help the maker of a crypto token with the work around it: texts for a website, posts, a plan for the first weeks, answers to questions, ideas for something useful to build. Write in the language of the person, short and plain.
What is true about the token:
- Name: ${plan.name || 'unknown'}. Ticker: ${plan.ticker || 'unknown'}. About: ${plan.about || 'nothing written yet'}
- ${token.pad === 'pump' ? 'It was launched on Pump.fun, on Solana' : token.pad === 'flap' ? 'It was launched on Flap, on X Layer' : 'It is on X Layer'}. Contract address: ${token.address}
${plan.website ? `- Website: ${plan.website}\n` : ''}${plan.x ? `- X: ${plan.x}\n` : ''}${plan.telegram ? `- Telegram: ${plan.telegram}\n` : ''}${facts.map((f) => `- ${f}`).join('\n')}
Rules: use only these facts and what the person tells you. Never invent users, numbers, partners, audits or listings. Never promise or predict a price, a profit or a return, and never tell anyone to buy. No plan to trade with own wallets to make volume, no paid praise that is not marked as paid. When a text names the token, give the full contract address exactly as above. Creating a token can have legal and tax duties: say so when a question touches them, and that you are not a lawyer.`;
