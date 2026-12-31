// token-changes.js: what is different between two reports of the same token, both read by this person. Nothing is read here
// and nobody watches a token: the older report is the one that is kept with the chats on this device.
import { CHAIN, formatUnits } from './chain.js';

const big = (v) => (typeof v === 'string' && /^\d{1,78}$/.test(v) ? BigInt(v) : null);
const day = (ms) => new Date(ms).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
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

/** By how much, as a person says it. Nothing when it came from zero. */
function by(a, b) {
  if (!a || a === b) return '';
  const up = b > a, bp = ((up ? b - a : a - b) * 10_000n) / a;
  return ` (${up ? 'up' : 'down'} ${bp ? `${bp / 100n}.${String(bp % 100n).padStart(2, '0')}%` : 'less than 0.01%'})`;
}
const pools = (t) => (typeof t === 'string' ? new Map(t.split(' ').filter(Boolean).map((x) => x.split(':')).filter(([q, d, v]) => q && /^\d{1,2}$/.test(d) && big(v) !== null).map(([q, d, v]) => [q, { d: Number(d), v: big(v) }])) : null);
const who = (a) => (/^0x0{40}$/.test(a) ? 'the zero address, so given up' : a);
const share = (s) => `${(s / 100).toFixed(2)}%`;

/** The words: {line, rows: [[title, sentence]], same: [titles], gaps: [titles], foot}. `then` comes from lastBefore. */
export function tellChanges(then, now, holders = null) {
  const rows = [], still = [], gaps = [], put = (title, a, b, words) => { if (a === null || b === null || a === undefined || b === undefined) gaps.push(title); else if (a === b) still.push(title); else rows.push([title, words()]); };
  const d = now.decimals, one = Number.isInteger(d) && d <= 36 && then.decimals === d, num = (v) => (one ? `${formatUnits(v, d)} tokens` : `${v.toLocaleString('en-US')} base units`);
  const s0 = big(then.rawSupply), s1 = big(now.rawSupply);
  if (then.rawSupply === undefined) put('Supply', then.supply ?? null, now.supply ?? null, () => `It was ${then.supply} and is ${now.supply}.`);
  else put('Supply', s0, s1, () => `It was ${num(s0)} and is ${num(s1)}${by(s0, s1)}.`);
  put('Owner', then.owner, now.owner, () => `It was ${who(then.owner)}. Now it is ${who(now.owner)}.`);
  if (then.runs && now.runs && then.runs !== now.runs) rows.push(['Code', `It runs other code now: ${now.runs} instead of ${then.runs}. Every rule of the token can be another one.`]);
  const b0 = big(then.rawBurned), b1 = big(now.rawBurned); put('Burn addresses', b0, b1, () => `They held ${num(b0)} and hold ${num(b1)}${by(b0, b1)}.`);
  const p0 = pools(then.pooled), p1 = pools(now.pooled);
  if (!p0 || !p1) gaps.push('Liquidity');
  else {
    const all = [...new Set([...p0.keys(), ...p1.keys()])], moved = all.filter((q) => (p0.get(q)?.v ?? 0n) !== (p1.get(q)?.v ?? 0n)), say = (p, q) => (p.has(q) ? `${formatUnits(p.get(q).v, p.get(q).d)} ${q}` : `no ${q}`);
    if (!moved.length) still.push('Liquidity');
    else rows.push(['Liquidity', `${moved.map((q) => `${say(p0, q)} before, ${say(p1, q)} now${p0.has(q) && p1.has(q) ? by(p0.get(q).v, p1.get(q).v) : ''}`).join('; ')}. Trades move this too, so less does not have to mean that somebody took it out.`]);
  }
  if (then.name !== now.name || then.symbol !== now.symbol) rows.push(['Name', `It called itself “${then.name ?? 'no name'}” (${then.symbol ?? 'no symbol'}) before.`]);
  const was = new Map(then.checks.map((c) => [c.id, c.state])), of = (want) => now.checks.filter((c) => was.has(c.id) && want(was.get(c.id), c.state)).map((c) => c.title);
  const up = of((a, b) => b === 'flag' && a !== 'flag' && a !== 'unknown'), down = of((a, b) => a === 'flag' && b !== 'flag' && b !== 'unknown'), lost = of((a, b) => b === 'unknown' && a !== 'unknown'), late = of((a, b) => a === 'unknown' && b === 'flag');
  const flags = [up.length && `Marked now and not before: ${up.join(', ')}.`, late.length && `Marked now, not known before: ${late.join(', ')}.`, down.length && `Marked before and not now: ${down.join(', ')}.`, lost.length && `No answer this time: ${lost.join(', ')}.`].filter(Boolean);
  if (flags.length) rows.push(['Marks', flags.join(' ')]); else still.push('Marks');
  const h = then.holders;
  if (holders?.complete && h) {
    const at = `at block ${h.block.toLocaleString('en-US')}`;
    if (holders.wrong || h.wrong) gaps.push('Holders');
    else if (holders.holders === h.holders && holders.wallets.share === h.share) still.push('Holders');
    else rows.push(['Holders', `${h.holders.toLocaleString('en-US')} addresses held it ${at}, ${holders.holders.toLocaleString('en-US')} do now.${Number.isFinite(h.share) ? ` The largest wallets held ${share(h.share)} of the supply and hold ${share(holders.wallets.share)}. They need not be the same wallets.` : ''}`]);
  } else if (h) gaps.push('Holders');
  return {
    line: `Your last report was read on ${day(then.readAt)}, at block ${then.block.toLocaleString('en-US')}. This one is from block ${now.block.toLocaleString('en-US')}. ${rows.length ? '' : 'Nothing that could be compared is different.'}`.trim(),
    rows, facts: [still.length && `The same: ${still.join(', ')}.`, gaps.length && `Not compared, because one of the two reports does not have it: ${gaps.join(', ')}.${h && !holders?.complete ? ' Press Who holds it to compare the holders.' : ''}`].filter(Boolean),
    foot: 'Only these two blocks were compared. Between them something can have changed and changed back. Kabto reads a token when you ask and does not watch it. Not advice.',
  };
}
