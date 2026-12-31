// token-changes.js: what is different between two reports of the same token, both read by this person. Nothing is read here
// and nobody watches a token: the older report is the one that is kept with the chats on this device.
import { CHAIN, formatUnits } from './chain.js';
import { EN, inEnglish, together } from './report-words.js';

const big = (v) => (typeof v === 'string' && /^\d{1,78}$/.test(v) ? BigInt(v) : null);
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
const usable = (r, address) => r && !r.kind && r.chainId === CHAIN.id && Number.isSafeInteger(r.block) && Number.isFinite(r.readAt) && same(r.address, address) && Array.isArray(r.checks);

/** What is kept of an older report beside the new one: no sentences, only what is compared. Null when there is none before this block. */
export function lastBefore(messages, now) {
  if (!usable(now, now?.address)) return null;
  const old = messages.filter((m) => usable(m?.report, now.address) && m.report !== now && m.report.block < now.block).sort((a, b) => b.report.block - a.report.block || b.report.readAt - a.report.readAt);
  if (!old.length) return null;
  const { report: r } = old[0], pick = Object.fromEntries(['address', 'chainId', 'block', 'readAt', 'name', 'symbol', 'decimals', 'supply', 'rawSupply', 'rawBurned', 'owner', 'runs', 'pooled'].filter((k) => r[k] !== undefined).map((k) => [k, r[k]]));
  if (pick.owner === undefined) { // a report from before 0.8 has the owner only in its sentence
    const t = r.checks.find((c) => c.id === 'owner')?.text ?? '', a = /^The owner is (0x[0-9a-f]{40})\./i.exec(t)?.[1];
    pick.owner = a ? a.toLowerCase() : /zero address as owner/.test(t) ? `0x${'0'.repeat(40)}` : null;
  }
  // The holders may have been counted under an older report than the last one: then with the block they were counted at.
  const h = old.map((m) => m.holders).find((x) => x?.complete === true && Number.isSafeInteger(x.block));
  return { ...pick, checks: r.checks.map(({ id, title, state }) => ({ id, title, state })), ...(h ? { holders: { block: h.block, holders: h.holders, share: h.wallets?.share, n: h.wallets?.n, wrong: h.wrong } } : {}) };
}

/** By how much, as a person says it: a code, see report-words.js. Null when it came from zero. */
function by(a, b) {
  if (!a || a === b) return null;
  const up = b > a, bp = ((up ? b - a : a - b) * 10_000n) / a;
  return [up ? 'change.up' : 'change.down', ['n', bp ? `${bp / 100n}.${String(bp % 100n).padStart(2, '0')}%` : 'less than 0.01%']];
}
const pools = (t) => (typeof t === 'string' ? new Map(t.split(' ').filter(Boolean).map((x) => x.split(':')).filter(([q, d, v]) => q && /^\d{1,2}$/.test(d) && big(v) !== null).map(([q, d, v]) => [q, { d: Number(d), v: big(v) }])) : null);
const who = (a) => (/^0x0{40}$/.test(a) ? ['change.zero'] : a);
const share = (s) => ['n', `${(s / 100).toFixed(2)}%`];

/** The words: {line, rows: [[title, sentence]], facts: [what is the same, what was not compared], foot}. `then` comes from lastBefore. */
export function tellChanges(then, now, holders = null, say = inEnglish) {
  const rows = [], still = [], gaps = [], put = (title, a, b, words) => { if (a === null || b === null || a === undefined || b === undefined) gaps.push(title); else if (a === b) still.push(title); else rows.push([title, words()]); };
  const d = now.decimals, one = Number.isInteger(d) && d <= 36 && then.decimals === d, num = (v) => (one ? ['tokens', ['n', formatUnits(v, d)]] : ['base', ['n', v.toLocaleString('en-US')]]);
  const s0 = big(then.rawSupply), s1 = big(now.rawSupply);
  if (then.rawSupply === undefined) put('supply', then.supply ?? null, now.supply ?? null, () => [['change.supply', ['n', then.supply], ['n', now.supply], null]]);
  else put('supply', s0, s1, () => [['change.supply', num(s0), num(s1), by(s0, s1)]]);
  put('owner', then.owner, now.owner, () => [['change.owner', who(then.owner), who(now.owner)]]);
  if (then.runs && now.runs && then.runs !== now.runs) rows.push(['runs', [['change.runs', now.runs, then.runs]]]);
  const b0 = big(then.rawBurned), b1 = big(now.rawBurned); put('burned', b0, b1, () => [['change.burned', num(b0), num(b1), by(b0, b1)]]);
  const p0 = pools(then.pooled), p1 = pools(now.pooled);
  if (!p0 || !p1) gaps.push('liquidity');
  else {
    const all = [...new Set([...p0.keys(), ...p1.keys()])], moved = all.filter((q) => (p0.get(q)?.v ?? 0n) !== (p1.get(q)?.v ?? 0n)), held = (p, q) => (p.has(q) ? ['unit', ['n', formatUnits(p.get(q).v, p.get(q).d)], q] : ['change.no', q]);
    if (!moved.length) still.push('liquidity');
    else rows.push(['liquidity', [['change.pools', ['semis', ...moved.map((q) => ['change.pool', held(p0, q), held(p1, q), p0.has(q) && p1.has(q) ? by(p0.get(q).v, p1.get(q).v) : null])]]]]);
  }
  if (then.name !== now.name || then.symbol !== now.symbol) rows.push(['name', [['change.name', then.name, then.symbol]]]);
  const was = new Map(then.checks.map((c) => [c.id, c.state])), of = (want) => now.checks.filter((c) => was.has(c.id) && want(was.get(c.id), c.state)).map((c) => (Object.hasOwn(EN.titles, c.id) ? [`titles.${c.id}`] : c.title));
  const up = of((a, b) => b === 'flag' && a !== 'flag' && a !== 'unknown'), down = of((a, b) => a === 'flag' && b !== 'flag' && b !== 'unknown'), lost = of((a, b) => b === 'unknown' && a !== 'unknown'), late = of((a, b) => a === 'unknown' && b === 'flag');
  const flags = [['change.marked', up], ['change.late', late], ['change.unmarked', down], ['change.lost', lost]].filter(([, l]) => l.length).map(([key, l]) => [key, ['list', ...l]]);
  if (flags.length) rows.push(['marks', flags]); else still.push('marks');
  const h = then.holders;
  if (holders?.complete && h) {
    if (holders.wrong || h.wrong) gaps.push('holders');
    else if (holders.holders === h.holders && holders.wallets.share === h.share) still.push('holders');
    else rows.push(['holders', [['change.holders', h.holders, h.block, holders.holders], ...(Number.isFinite(h.share) ? [['change.share', share(h.share), share(holders.wallets.share)]] : [])]]);
  } else if (h) gaps.push('holders');
  const titles = (l) => ['list', ...l.map((t) => [`titles.${t}`])];
  return {
    line: together(say, [['change.line', ['day', then.readAt], then.block, now.block], ...(rows.length ? [] : [['change.nothing']])]),
    rows: rows.map(([title, text]) => [say([`titles.${title}`]), together(say, text)]),
    facts: [still.length && say(['change.same', titles(still)]), gaps.length && together(say, [['change.gaps', titles(gaps)], ...(h && !holders?.complete ? [['change.press']] : [])])].filter(Boolean),
    foot: say(['change.foot']),
  };
}
