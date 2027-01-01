// token-log.js: every burn of $KABTO, and what the project wallet did, read from X Layer by the browser of the visitor. It only reads.
// The page holds the rows up to the block START in its HTML. This file reads what came after. It writes no row that it did not find on the chain.
export const START = 79_925_505, START_TIME = Date.UTC(2026, 11, 31, 5, 22, 21); // the block of the newest burn in the HTML
export const DEAD = '0x000000000000000000000000000000000000dead';
const EVENT = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'; // Transfer(address,address,uint256)
const STEP = 100, AGAIN = 20, PAUSE = 120; // blocks in one question, blocks read twice, and a short rest between two messages, in ms
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
export const hex = (n) => `0x${n.toString(16)}`;
const topic = (a) => `0x${a.slice(2).toLowerCase().padStart(64, '0')}`;
const isAddress = (a) => /^0x[0-9a-f]{40}$/i.test(a ?? ''), isHash = (h) => /^0x[0-9a-f]{64}$/i.test(h ?? '');

/** One Transfer of the token, or null when the answer is not exactly that. */
export function move(log, token) {
  if (!log || log.removed === true || String(log.address).toLowerCase() !== token.toLowerCase() || !Array.isArray(log.topics) || log.topics.length !== 3 || log.topics[0] !== EVENT) return null;
  if (!isHash(log.transactionHash) || !/^0x[0-9a-f]{64}$/i.test(log.data ?? '') || !/^0x[0-9a-f]{1,12}$/i.test(log.blockNumber ?? '')) return null;
  const side = (t) => (/^0x0{24}[0-9a-f]{40}$/i.test(t) ? `0x${t.slice(26).toLowerCase()}` : null), from = side(log.topics[1]), to = side(log.topics[2]);
  return from && to ? { id: `${log.transactionHash}:${Number(log.logIndex)}`, tx: log.transactionHash.toLowerCase(), block: Number(log.blockNumber), from, to, amount: BigInt(log.data) } : null;
}

/** The moves to the burn address and to the wallet in the blocks from..to. Throws when a part is missing: a list with a hole would be wrong.
 *  `many` takes up to ten questions and gives their answers, or undefined for one that failed. The public servers answer for 100 blocks at a time. */
export async function readMoves(many, { token, wallet, from, to }) {
  const topics = [EVENT, null, [topic(DEAD), topic(wallet)]], found = new Map(), take = (logs) => { if (!Array.isArray(logs)) return false; for (const l of logs) { const m = move(l, token); if (m?.amount) found.set(m.id, m); } return true; };
  let left = []; for (let b = to; b >= from; b -= STEP) left.push([Math.max(from, b - STEP + 1), b]);
  if (left.length > 10) throw new Error('too many blocks for one message');
  for (let turn = 0; left.length; turn++) {
    if (turn === 6) throw new Error('X Layer stopped answering');
    if (turn) await wait(900 * turn);
    const got = await many(left.map(([a, b]) => ['eth_getLogs', [{ address: token, topics, fromBlock: hex(a), toBlock: hex(b) }]])); left = left.filter((_, k) => !take(got[k]));
  }
  return [...found.values()];
}

/** Walks through the chain: first what is new since the last time, then back to START. After every step the state is whole: {to, low, rows} says
 *  that all moves in the blocks low..to are in rows. `seen(state)` can draw it and keep it. */
export async function walk(many, head, { token, wallet, state, seen }) {
  const s = state ?? { to: head, low: head + 1, rows: [] }, part = STEP * 10;
  const add = (fresh) => { const ids = new Map(s.rows.map((m) => [m.id, m])); for (const m of fresh) ids.set(m.id, { ...m, time: ids.get(m.id)?.time || 0 }); s.rows = [...ids.values()].sort((a, b) => b.block - a.block || (a.id < b.id ? 1 : -1)); };
  while (s.to < head) { const to = Math.min(head, s.to + part), from = Math.max(s.low, s.to - AGAIN); add(await readMoves(many, { token, wallet, from: Math.max(from, to - part + 1), to })); s.to = to; await seen(s); }
  while (s.low > START + 1) { const from = Math.max(START + 1, s.low - part); add(await readMoves(many, { token, wallet, from, to: s.low - 1 })); s.low = from; await seen(s); await wait(PAUSE); }
  return s;
}

/** The transactions that the wallet sent after START, found by its counter, and what each of them moved. Needs a server that remembers old blocks. null: it does not. */
export async function readSent(rpc, { token, wallet, head, most = 12 }) {
  const known = new Map(), at = async (block) => { if (!known.has(block)) known.set(block, rpc('eth_getTransactionCount', [wallet, hex(block)]).then((n) => { if (!/^0x[0-9a-f]{1,8}$/i.test(n ?? '')) throw new Error('no number'); return Number(n); })); return known.get(block); };
  let first, last;
  try { [first, last] = await Promise.all([at(START), at(head)]); } catch { return null; }
  if (last < first) return null;
  const find = async (n) => { let a = START, b = head; while (b - a > 1) { const m = (a + b) >> 1; if (await at(m) >= n) b = m; else a = m; } return b; };
  try {
    const blocks = [...new Set(await Promise.all(Array.from({ length: Math.min(most, last - first) }, (_, i) => find(last - i))))], out = [];
    for (const b of blocks) {
      const block = await rpc('eth_getBlockByNumber', [hex(b), true]);
      for (const t of block?.transactions ?? []) if (String(t.from).toLowerCase() === wallet.toLowerCase() && isHash(t.hash)) out.push({ tx: t.hash.toLowerCase(), block: b, time: Number(block.timestamp) * 1000, to: isAddress(t.to) ? t.to.toLowerCase() : null, value: BigInt(t.value ?? 0), plain: (t.input ?? t.data ?? '0x') === '0x', moves: [] });
    }
    for (const t of out) if (!t.plain) t.moves = ((await rpc('eth_getTransactionReceipt', [t.tx])).logs ?? []).map((l) => move(l, token)).filter((m) => m?.amount && m.from === wallet.toLowerCase() && m.to !== DEAD);
    return { all: last, list: out.sort((x, y) => y.block - x.block) };
  } catch { return null; }
}

/** Keeps what was read, so that the next visit asks only for what is new. burns.json of the site has the same form: a copy that is as old as the last run of tools/burns.mjs, which checks its sum. */
const KEY = 'kabto.token.moves';
export const pack = (token, { to, low, rows }) => ({ token, to, low, rows: rows.map((m) => [m.tx, Number(m.id.split(':')[1]), m.block, m.from, m.to, String(m.amount), m.time ?? 0]) });
export function unpack(o, token) {
  try {
    if (o?.token !== token || ![o.to, o.low].every(Number.isSafeInteger) || o.low <= START || o.to < o.low || !Array.isArray(o.rows)) return null;
    return { to: o.to, low: o.low, rows: o.rows.map(([tx, at, block, from, to, amount, time]) => { if (!isHash(tx) || ![at, block].every(Number.isSafeInteger) || !isAddress(from) || !isAddress(to) || !/^[0-9]{1,40}$/.test(amount)) throw new Error('damaged'); return { id: `${tx}:${at}`, tx, block, from, to, amount: BigInt(amount), time: Number.isFinite(time) ? time : 0 }; }) };
  } catch { return null; }
}
export function kept(token) { try { return unpack(JSON.parse(localStorage.getItem(KEY)), token); } catch { return null; } }
export function keep(token, state) { try { localStorage.setItem(KEY, JSON.stringify(pack(token, state))); } catch { /* a private window */ } }
