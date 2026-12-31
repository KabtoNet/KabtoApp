// holders.js: who holds a young token on X Layer, worked out here from every transfer it ever had. It only reads.
// A public RPC has no list of holders. So this walks back from the newest block to the first tokens, adds up what each
// address got and sent, and says so only when the sums match the supply. An older token has too many blocks for that:
// then it says how far it came and gives no list, because half a list would be wrong.
import { CHAIN, ChainError, connect, decodeAddress, endpoints, findAddress, quantity, toHex, word } from './chain.js';

const EVENT = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'; // Transfer(address,address,uint256)
const ZERO = `0x${'0'.repeat(40)}`, DEAD = '0x000000000000000000000000000000000000dead';
const SIZES = [2000, 500, 100, 20]; // blocks in one question: the largest that this RPC accepts
const ROUND = 10; // questions at once
const MOST_BLOCKS = 100_000, MOST_MS = 120_000;
const EARLY = 60; // blocks after the first tokens that count as early
const TOP = 10;

/** Adds transfers up. `add` takes them in any order; `matches` is true when nothing can be missing. */
export function ledger() {
  const all = new Map(), seen = new Set();
  let minted = 0n, burned = 0n, first = null;
  const of = (a) => all.get(a) ?? (all.set(a, { got: 0n, sent: 0n, first: Infinity }), all.get(a));
  return {
    all, get first() { return first; }, get count() { return seen.size; },
    add({ from, to, amount, block, id }) {
      if (seen.has(id)) return; seen.add(id);
      if (from === ZERO) { minted += amount; first = first === null ? block : Math.min(first, block); } else of(from).sent += amount;
      if (to === ZERO) burned += amount; else { const t = of(to); t.got += amount; t.first = Math.min(t.first, block); }
    },
    // zeroKeeps: this token does not lower its supply when tokens go to the zero address. When it does lower it, "minted is the
    // supply" would be chance, and older holders would be missing.
    matches(supply, zeroKeeps = true) {
      if (!minted || (minted - burned !== supply && !(zeroKeeps && minted === supply))) return false;
      for (const { got, sent } of all.values()) if (sent > got) return false;
      return true;
    },
    burned: () => burned,
  };
}

/** What the sums say. `code`: address -> true for a contract, false for a wallet. Shares are hundredths of a percent. */
export function look(book, supply, code = new Map()) {
  const share = (n) => (supply ? Number((n * 10_000n) / supply) : 0), rows = [];
  let holders = 0, gone = 0;
  for (const [address, { got, sent, first }] of book.all) {
    const left = got - sent;
    if (address === DEAD) { if (left) rows.push({ address, left, kind: 'burn', share: share(left), first }); continue; }
    if (left > 0n) { holders++; rows.push({ address, left, kind: code.has(address) ? (code.get(address) ? 'contract' : 'wallet') : 'unknown', share: share(left), first }); } else if (got) gone++;
  }
  rows.sort((a, b) => (b.left > a.left ? 1 : b.left < a.left ? -1 : a.address < b.address ? -1 : 1));
  const early = [...book.all].filter(([a, o]) => a !== DEAD && code.get(a) !== true && o.first - book.first <= EARLY);
  const kept = early.filter(([, o]) => o.got > o.sent);
  return { rows, holders, gone, early: { all: early.length, kept: kept.length, share: share(kept.reduce((n, [, o]) => n + o.got - o.sent, 0n)) } };
}

function transfer(log, token) {
  if (!log || log.removed === true || !Array.isArray(log.topics) || log.topics.length !== 3 || log.topics[0] !== EVENT) return null;
  if (String(log.address).toLowerCase() !== token || !/^0x[0-9a-f]{64}$/i.test(log.data ?? '')) return null;
  const block = quantity(log.blockNumber), side = (t) => (/^0x0{24}[0-9a-f]{40}$/i.test(t) ? `0x${t.slice(26).toLowerCase()}` : null), from = side(log.topics[1]), to = side(log.topics[2]);
  return block === null || !from || !to ? null : { from, to, amount: BigInt(log.data), block: Number(block), id: `${log.transactionHash}:${log.logIndex}` };
}

/** `told(blocks, transfers)` is called while it reads. Resolves with a plain object that fits in a saved chat. */
export async function readHolders(address, { rpcUrl, signal = new AbortController().signal, told, most = MOST_BLOCKS } = {}) {
  const token = findAddress(address)?.toLowerCase();
  if (!token) throw new ChainError('address', 'This is not a contract address.');
  const { rpc, chainId, block } = await connect(endpoints(rpcUrl), signal);
  if (chainId !== CHAIN.id) throw new ChainError('bad', 'This RPC does not serve X Layer.');
  const head = Number(block), at = toHex(head), until = Date.now() + MOST_MS;
  const [answer, zero] = await rpc([['eth_call', [{ to: token, data: '0x18160ddd' }, at]], ['eth_call', [{ to: token, data: `0x70a08231${word(ZERO)}` }, at]]]), zeroKeeps = !!zero.error || !/^0x0{64}$/.test(zero.value);
  if (answer.error || !/^0x[0-9a-f]{64}$/.test(answer.value)) throw new ChainError('server', 'The token did not say how many there are.');
  const supply = BigInt(answer.value), book = ledger();
  const ask = (last, size) => ['eth_getLogs', [{ address: token, topics: [EVENT], fromBlock: toHex(Math.max(0, last - size + 1)), toBlock: toHex(last) }]];
  const take = (logs) => { for (const l of logs) { const t = transfer(l, token); if (t) book.add(t); } };

  let next = head, size = 0;
  for (const s of SIZES) { const [a] = await rpc([ask(head, s)], { until, probe: true }); if (!a.error) { size = s; take(a.value); next = head - s; break; } }
  if (!size) throw new ChainError('server', 'The RPC did not return the transfers of this token.');
  let complete = book.matches(supply, zeroKeeps);
  while (!complete && next >= 0 && head - next < most && Date.now() < until) {
    signal.throwIfAborted(); told?.(head - next, book.count);
    let lasts = Array.from({ length: ROUND }, (_, i) => next - i * size).filter((n) => n >= 0);
    next -= size * ROUND;
    for (let again = 0; lasts.length && again < 3; again++) { // a gap would make every sum wrong: ask again, then give up
      const got = await rpc(lasts.map((l) => ask(l, size)), { until });
      got.forEach((a) => { if (!a.error) take(a.value); });
      lasts = lasts.filter((_, i) => got[i].error);
      if (lasts.length && again < 2) await new Promise((r) => { setTimeout(r, 600 * (again + 1)); });
    }
    if (lasts.length) throw new ChainError('limit', 'The RPC stopped answering before all transfers were read.');
    complete = book.matches(supply, zeroKeeps);
  }
  const blocks = Math.min(head + 1, head - next);
  if (!complete) return { complete, blocks, transfers: book.count, block: head };

  const big = look(book, supply).rows.slice(0, 40).map((r) => r.address), code = new Map(), read = await rpc(big.map((a) => ['eth_getCode', [a, at]]), { until: Date.now() + 9000 });
  read.forEach((a, i) => { if (!a.error) code.set(big[i], a.value.length > 2 && !/^0xef0100/.test(a.value)); });
  // Which of the contracts are pools of this token: they answer with the two tokens they trade. A smart wallet does not.
  const call = (to, data) => ['eth_call', [{ to, data }, at]], built = big.filter((a) => code.get(a) && a !== token), sides = built.length ? await rpc(built.flatMap((a) => [call(a, '0x0dfe1681'), call(a, '0xd21220a7')]), { until: Date.now() + 9000 }) : [];
  const pools = new Set(built.filter((a, i) => [0, 1].some((k) => decodeAddress(sides[i * 2 + k].value)?.toLowerCase() === token)));
  // The sums come from events, which a contract writes itself. So the largest ones are compared with the balances it reports.
  const seen = look(book, supply, code), top = seen.rows.slice(0, TOP), said = await rpc(top.map((r) => ['eth_call', [{ to: token, data: `0x70a08231${word(r.address)}` }, at]]), { until: Date.now() + 9000 });
  const wrong = said.filter((a, i) => !a.error && /^0x[0-9a-f]{64}$/.test(a.value) && BigInt(a.value) !== top[i].left).length, unread = said.filter((a) => a.error).length;
  const people = seen.rows.filter((r) => r.kind === 'wallet').slice(0, TOP), others = seen.rows.find((r) => r.kind === 'contract' && r.address !== token && !pools.has(r.address));
  // Not asked, or not answered, and large enough to belong among the largest wallets.
  const unsure = seen.rows.slice(0, 40).filter((r) => r.kind === 'unknown').length;
  return {
    complete, blocks, block: head, transfers: book.count, holders: seen.holders, gone: seen.gone, early: seen.early, wrong, unread, unsure, contract: others?.share ?? 0,
    wallets: { n: people.length, share: people.reduce((n, r) => n + r.share, 0) },
    top: top.map(({ address: a, kind, share }) => ({ address: a, kind: a === token ? 'own' : pools.has(a) ? 'pool' : kind, share })),
  };
}

const percent = (share) => (share ? `${(share / 100).toFixed(2)}%` : 'under 0.01%');
const plural = (n, noun) => `${n.toLocaleString('en-US')} ${noun}${n === 1 ? '' : 's'}`;
const KIND = { burn: 'Burned', contract: 'Contract', pool: 'Pool', own: 'The token itself', wallet: 'Wallet', unknown: 'Not checked' };

/** The words, in the same English as the report above it. Rows are [address, kind, share]. */
export function tell(h) {
  if (!h.complete) return { line: `Kabto read ${plural(h.transfers, 'transfer')} in the last ${plural(h.blocks, 'block')} and did not reach the first one. This token is too old or too busy to add up here, so there is no list: half a list would be wrong.`, facts: [], rows: [] };
  const facts = [
    `The ${h.wallets.n === 1 ? 'largest wallet holds' : `${h.wallets.n} largest wallets hold`} ${percent(h.wallets.share)} of the supply. Contracts and burned tokens are not in this number.`,
    `${plural(h.gone, 'address').replace(/addresss$/, 'addresses')} had tokens and moved all of them out.`,
    `${plural(h.early.all, 'address').replace(/addresss$/, 'addresses')} got tokens in the first ${EARLY} blocks. ${h.early.kept} still hold some, ${percent(h.early.share)} together.`,
  ];
  if (h.contract >= 500) facts.push(`The largest contract that is not a pool holds ${percent(h.contract)}. It can be a launchpad, a lock or the smart wallet of one person: that is not known here.`);
  if (h.unsure) facts.push(`${plural(h.unsure, 'large address').replace(/addresss$/, 'addresses')} could not be checked, so the largest wallets can hold more than this.`);
  if (h.wrong) facts.unshift(`Careful: for ${h.wrong} of the largest, the balance that the contract reports differs from its own transfers. Do not trust the list.`);
  else if (h.unread) facts.push(`${h.unread} balances could not be compared with the contract.`);
  return {
    line: `${plural(h.holders, 'address').replace(/addresss$/, 'addresses')} hold it at block ${h.block.toLocaleString('en-US')}, added up from all ${plural(h.transfers, 'transfer')} since the first token.`,
    facts, rows: h.top.map((r) => [r.address, KIND[r.kind], percent(r.share)]),
    foot: 'An address is not a person: one person can have many. A contract can be a launchpad, a lock or a smart wallet; which one was not checked. Routers and launchpads that passed tokens on are counted among those that moved them out. Moving tokens out can be a sale or a gift.',
  };
}
