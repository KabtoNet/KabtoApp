// flows.js: who bought a token on X Layer and who sold it, in the last hours, worked out here from the pools. It only reads.
// In every transaction that touches a pool, what each address got and gave is added up. Routers pass tokens on, so they come
// out at zero. The money is what the pool itself wrote down about the swap. Events: Uniswap v2 and v3 pairs, ERC-20.
import { CHAIN, ChainError, QUOTES, UNISWAP_V2, UNISWAP_V3, V3_FEES, connect, decodeAddress, decodeUint, endpoints, findAddress, formatUnits, quantity, toHex, word } from './chain.js';

const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const SWAP2 = '0xd78ad95fa46c994b6551d0da85fc275fe613ce37657fb8d5e3d130840159d822', SWAP3 = '0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67';
const SIZES = [2000, 500, 100, 20], ROUND = 10, MOST_MS = 180_000, TOP = 5, DEAD = /^0x0{36}(?:0000|dead)$/;
export const HOURS = [1, 6, 24];

const side = (t) => (/^0x0{24}[0-9a-f]{40}$/i.test(t ?? '') ? `0x${t.slice(26).toLowerCase()}` : null);
const words = (data, n) => (typeof data === 'string' && data.length === 2 + 64 * n && /^0x[0-9a-f]+$/i.test(data) ? Array.from({ length: n }, (_, i) => BigInt(`0x${data.slice(2 + i * 64, 66 + i * 64)}`)) : null);
const signed = (v) => (v >> 255n ? v - (1n << 256n) : v);

/** Adds up logs of the token and its pools. pools: Map of address -> {quote, first: the token is the pool's token0, version}. */
export function sums(logs, token, pools) {
  const txs = new Map(), seen = new Set();
  for (const l of logs) {
    if (!l || l.removed === true || !Array.isArray(l.topics)) continue;
    const id = `${l.transactionHash}:${l.logIndex}`, at = String(l.address).toLowerCase();
    if (seen.has(id)) continue; seen.add(id);
    const tx = txs.get(l.transactionHash) ?? (txs.set(l.transactionHash, { net: new Map(), swaps: [] }), txs.get(l.transactionHash));
    if (at === token && l.topics[0] === TRANSFER && l.topics.length === 3) {
      const from = side(l.topics[1]), to = side(l.topics[2]), [n] = words(l.data, 1) ?? [];
      if (!from || !to || n === undefined) continue;
      tx.net.set(from, (tx.net.get(from) ?? 0n) - n); tx.net.set(to, (tx.net.get(to) ?? 0n) + n);
    } else if (pools.has(at)) {
      const p = pools.get(at); let mine, theirs; // what went into the pool: below zero is what came out
      if (l.topics[0] === SWAP2) { const w = words(l.data, 4); if (!w) continue; const a = w[0] - w[2], b = w[1] - w[3]; [mine, theirs] = p.first ? [a, b] : [b, a]; }
      else if (l.topics[0] === SWAP3) { const w = words(l.data, 5); if (!w) continue; const a = signed(w[0]), b = signed(w[1]); [mine, theirs] = p.first ? [a, b] : [b, a]; } else continue;
      tx.swaps.push({ quote: p.quote, mine, theirs });
    }
  }
  const people = new Map(), money = {}; let buys = 0, sells = 0;
  const of = (a) => people.get(a) ?? (people.set(a, { bought: 0n, sold: 0n, paid: {}, got: {} }), people.get(a));
  for (const { net, swaps } of txs.values()) {
    if (!swaps.length) continue; // a gift, or liquidity
    const into = swaps.reduce((n, s) => n + s.mine, 0n); if (!into) continue;
    const sale = into > 0n; if (sale) sells++; else buys++;
    const ones = [...net].filter(([a, n]) => !pools.has(a) && !DEAD.test(a) && (sale ? n < 0n : n > 0n)), all = ones.reduce((n, [, v]) => n + v, 0n);
    // A launchpad that fills a new pool moves far more tokens than were traded in that transaction. Only the trade counts.
    const moved = all < 0n ? -all : all, traded = into < 0n ? -into : into, cut = (n) => (moved * 2n > traded * 3n ? (n * traded) / moved : n);
    const cash = {}; for (const s of swaps) cash[s.quote] = (cash[s.quote] ?? 0n) + (sale ? -s.theirs : s.theirs);
    for (const [q, v] of Object.entries(cash)) { const m = money[q] ??= { bought: 0n, sold: 0n }; if (v > 0n) m[sale ? 'sold' : 'bought'] += v; }
    for (const [a, n] of ones) { // several in one transaction share the money by what each moved
      const o = of(a); if (sale) o.sold -= cut(n); else o.bought += cut(n);
      for (const [q, v] of Object.entries(cash)) if (v > 0n) { const w = sale ? o.got : o.paid; w[q] = (w[q] ?? 0n) + (v * n) / all; }
    }
  }
  return { people, money, buys, sells };
}

// Two places are enough above one, and none in the thousands.
const short = (v, places) => { const t = formatUnits(v, places), [i, f] = t.split('.'); return !f || i === '0' || /^less/.test(t) ? t : i.length > 4 ? i : `${i}.${f.slice(0, 2)}`; };

/** `told(part)` gets a number from 0 to 1 while it reads. Resolves with a plain object that fits in a saved chat. */
export async function readFlows(address, hours, { rpcUrl, signal = new AbortController().signal, told, now = Date.now() } = {}) {
  const token = findAddress(address)?.toLowerCase();
  if (!token) throw new ChainError('address', 'This is not a contract address.');
  const { rpc, chainId, block } = await connect(endpoints(rpcUrl), signal), head = Number(block), until = now + MOST_MS;
  if (chainId !== CHAIN.id) throw new ChainError('bad', 'This RPC does not serve X Layer.');
  const call = (to, data) => ['eth_call', [{ to, data }, 'latest']], quotes = QUOTES.filter(([, a]) => a.toLowerCase() !== token);
  const asks = quotes.flatMap(([quote, a]) => [{ quote, a, version: 2, c: call(UNISWAP_V2, `0xe6a43905${word(token)}${word(a)}`) }, ...V3_FEES.map((f) => ({ quote, a, version: 3, c: call(UNISWAP_V3, `0x1698ee82${word(token)}${word(a)}${f.toString(16).padStart(64, '0')}`) }))]);
  const [found, [mine, sym, ...units], [t1, t0]] = await Promise.all([rpc(asks.map((x) => x.c)), rpc([call(token, '0x313ce567'), call(token, '0x95d89b41'), ...quotes.map(([, a]) => call(a, '0x313ce567'))]),
    rpc([['eth_getBlockByNumber', [toHex(head), false]], ['eth_getBlockByNumber', [toHex(Math.max(0, head - 2000)), false]]])]);
  const pools = new Map(); found.forEach((r, i) => { const p = decodeAddress(r.value); if (p) pools.set(p.toLowerCase(), { quote: asks[i].quote, first: BigInt(token) < BigInt(asks[i].a) }); });
  if (found.some((r) => r.error === 'rpc')) throw new ChainError('server', 'The RPC did not say which pools there are.');
  if (!pools.size) return { hours, none: true, block: head };
  if (t1.error || t0.error || t1.value <= t0.value) throw new ChainError('server', 'The RPC did not say when its blocks were made.');
  const each = Number(t1.value - t0.value) / Math.min(2000, head), first = Math.max(0, head - Math.round((hours * 3600) / each));

  const filter = { address: [token, ...pools.keys()], topics: [[TRANSFER, SWAP2, SWAP3]] }, logs = [];
  const ask = (last, size) => ['eth_getLogs', [{ ...filter, fromBlock: toHex(Math.max(first, last - size + 1)), toBlock: toHex(last) }]];
  let size = 0, next = head;
  for (const s of SIZES) { const [a] = await rpc([ask(head, s)], { until, probe: true }); if (!a.error) { size = s; logs.push(...a.value); next = head - s; break; } }
  if (!size) throw new ChainError('server', 'The RPC did not return the trades of this token.');
  while (next >= first) {
    signal.throwIfAborted(); told?.((head - next) / Math.max(1, head - first));
    if (Date.now() > until) throw new ChainError('limit', 'Reading took too long.');
    let lasts = Array.from({ length: ROUND }, (_, i) => next - i * size).filter((n) => n >= first); next -= size * ROUND;
    for (let again = 0; lasts.length && again < 3; again++) { // a gap would make every sum wrong: ask again, then give up
      const got = await rpc(lasts.map((l) => ask(l, size)), { until });
      got.forEach((a) => { if (!a.error) logs.push(...a.value); });
      lasts = lasts.filter((_, i) => got[i].error);
      if (lasts.length && again < 2) await new Promise((r) => { setTimeout(r, 600 * (again + 1)); });
    }
    if (lasts.length) throw new ChainError('limit', 'The RPC stopped answering before all trades were read.');
  }
  const { people, money, buys, sells } = sums(logs, token, pools);
  const decimals = decodeUint(mine.value), d = decimals !== null && decimals <= 36n ? Number(decimals) : 18, unit = new Map(quotes.map(([q], i) => [q, Number(decodeUint(units[i].value) ?? 18n)]));
  const net = (o) => o.bought - o.sold, order = (f) => (a, b) => (f(b[1]) > f(a[1]) ? 1 : -1), all = [...people];
  const top = { buyers: all.filter(([, o]) => net(o) > 0n).sort(order(net)).slice(0, TOP + 5), sellers: all.filter(([, o]) => net(o) < 0n).sort(order((o) => -net(o))).slice(0, TOP + 5) };
  const ones = [...new Set([...top.buyers, ...top.sellers].map(([a]) => a))], more = await rpc(ones.flatMap((a) => [['eth_getCode', [a, 'latest']], call(token, `0x70a08231${word(a)}`)]), { until });
  const about = new Map(ones.map((a, i) => { const c = more[i * 2], h = decodeUint(more[i * 2 + 1].value); return [a, { kind: c.error ? 'unknown' : c.value.length > 2 && !/^0xef0100/.test(c.value) ? 'contract' : 'wallet', left: h === null ? null : short(h, d) }]; }));
  const cash = (w) => Object.entries(w).filter(([, v]) => v > 0n).map(([q, v]) => `${short(v, unit.get(q))} ${q}`).join(' and ');
  const sold = all.reduce((n, [, o]) => n + (net(o) < 0n ? -net(o) : 0n), 0n), bought = all.reduce((n, [, o]) => n + (net(o) > 0n ? net(o) : 0n), 0n);
  const row = (whole) => ([a, o]) => { const n = net(o) < 0n ? -net(o) : net(o); return { address: a, ...about.get(a), own: a === token, amount: short(n, d), share: whole ? Number((n * 10_000n) / whole) : 0, got: cash(o.got), paid: cash(o.paid) }; };
  return {
    hours, block: head, pools: pools.size, buys, sells, buyers: all.filter(([, o]) => net(o) > 0n).length, sellers: all.filter(([, o]) => net(o) < 0n).length,
    in: cash(Object.fromEntries(Object.entries(money).map(([q, m]) => [q, m.bought]))), out: cash(Object.fromEntries(Object.entries(money).map(([q, m]) => [q, m.sold]))),
    top: { buyers: top.buyers.map(row(bought)).slice(0, TOP), sellers: top.sellers.map(row(sold)).slice(0, TOP) },
  };
}

const percent = (s) => (s ? `${(s / 100).toFixed(1)}%` : 'under 0.1%'), many = (n, one) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : /s$/.test(one) ? 'es' : 's'}`;
/** The words. Rows are [address, share, what it did]. */
export function tellFlows(f) {
  const time = f.hours === 1 ? 'the last hour' : `the last ${f.hours} hours`;
  if (f.none) return { line: 'There is no pool of this token on Uniswap v2 or v3 against the usual money tokens. It may still be on the curve of its launchpad, which is not read here.', facts: [], groups: [] };
  if (!f.buys && !f.sells) return { line: `Nobody bought or sold it in ${f.pools === 1 ? 'its pool' : 'its pools'} in ${time}.`, facts: [], groups: [] };
  const big = f.top.sellers.find((r) => r.kind !== 'contract'), facts = [`${many(f.buyers, 'address')} ended with more than before, ${f.sellers.toLocaleString('en-US')} with less.`];
  if (big) facts.push(`${big.share >= 5000 ? 'One wallet made more than half of the selling' : big.share >= 2000 ? 'One wallet made a large part of the selling' : 'No single wallet made a large part of the selling'}: the largest made ${percent(big.share)}.`);
  const row = (sale) => (r) => [r.address, percent(r.share), `${r.own ? 'The token itself, often its tax. ' : r.kind === 'contract' ? 'Contract. ' : r.kind === 'unknown' ? 'Not checked. ' : ''}${sale ? 'Sold' : 'Bought'} ${r.amount}${(sale ? r.got : r.paid) ? ` for about ${sale ? r.got : r.paid}` : ''}. ${r.left === null ? '' : r.left === '0' ? 'Holds none now.' : `Holds ${r.left} now.`}`.trim()];
  return {
    line: `In ${time}: ${many(f.buys, 'purchase')} for ${f.in || 'nothing'}, and ${many(f.sells, 'sale')} for ${f.out || 'nothing'}.`, facts,
    groups: [['Sold the most', f.top.sellers.map(row(true))], ['Bought the most', f.top.buyers.map(row(false))]].filter(([, r]) => r.length),
    foot: 'An address is not a person: one person can have many. A contract can be a router, a bot, a smart wallet or the tax of the token itself. Only Uniswap v2 and v3 are read, and transfers without a trade are left out.',
  };
}

/** A report as words to seal: only what was read, with the block, short enough for Seal. */
export function reportWords(r, { holders, flows, tellHolders } = {}, most = 1000) {
  const when = new Date(r.readAt).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' }), first = (id) => /^.*?\.(?=\s|$)/.exec(r.checks.find((c) => c.id === id)?.text ?? '')?.[0];
  const lines = [r.kind ? `X Layer ${r.kind === 'tx' ? 'transaction' : 'wallet'}, read by Kabto` : `Token report by Kabto: ${r.name || 'no name'}${r.symbol ? ` (${r.symbol})` : ''}`, r.address, `${r.block ? `Block ${r.block.toLocaleString('en-US')}, read` : 'Read'} ${when} UTC`, r.summary];
  if (!r.kind) lines.push(r.supply ? `Supply: ${r.supply}.` : null, first('burned'), first('liquidity'), /^Not checked/.test(first('lock') ?? '') ? null : first('lock'));
  if (holders?.complete && tellHolders) { const t = tellHolders(holders); lines.push(t.line, t.facts[0]); }
  if (flows) { const t = tellFlows(flows); lines.push(t.line, t.facts[1]); }
  const end = 'Read by a program. Not advice.'; let out = '';
  for (const l of lines.filter(Boolean)) { if (out.length + l.length + end.length + 2 > most) break; out += `${l}\n`; }
  return out + end;
}
