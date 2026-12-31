// token-log.js: every burn of $KABTO, and what the project wallet did, read from X Layer by the browser of the visitor. It only reads.
// The page holds the rows up to the block START in its HTML. This file reads what came after. It writes no row that it did not find on the chain.
export const START = 79_925_505, START_TIME = Date.UTC(2026, 11, 31, 5, 22, 21); // the block of the newest burn in the HTML
export const DEAD = '0x000000000000000000000000000000000000dead';
const EVENT = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'; // Transfer(address,address,uint256)
const SIZES = [2000, 100], BATCH = 10, AT_ONCE = 5, MOST_BLOCKS = 400_000, AGAIN = 30; // blocks in one question, questions in one message, messages at once, a limit, and blocks read twice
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

/** All moves to the burn address, and to and from the wallet, in the blocks from..to. Throws when a part is missing: a list with a hole would be wrong.
 *  `many` takes a list of questions and gives a list of answers, or undefined for a question that failed. Public servers answer for 100 blocks at a time.
 *  sells: false when the counter of the wallet did not move, so it cannot have sent anything. */
export async function readMoves(many, { token, wallet, from, to, sells = true, told }) {
  if (to - from > MOST_BLOCKS) throw new Error('too many blocks for a page');
  const filters = [[EVENT, null, [topic(DEAD), topic(wallet)]], ...(sells ? [[EVENT, topic(wallet)]] : [])], found = new Map();
  const question = ([topics, a, b]) => ['eth_getLogs', [{ address: token, topics, fromBlock: hex(a), toBlock: hex(b) }]];
  const take = (logs) => { if (!Array.isArray(logs)) return false; for (const l of logs) { const m = move(l, token); if (m && m.amount) found.set(m.id, m); } return true; };
  let size = 0;
  for (const s of SIZES) if (take((await many([question([filters[0], Math.max(from, to - s + 1), to])]))[0])) { size = s; break; }
  if (!size) throw new Error('no logs');
  const jobs = [];
  for (let b = to; b >= from; b -= size) for (const topics of filters) jobs.push([topics, Math.max(from, b - size + 1), b]);
  const all = jobs.length; let done = 0;
  const work = async () => {
    while (jobs.length) {
      let part = jobs.splice(0, BATCH);
      for (let turn = 0; part.length; turn++) {
        if (turn === 4) throw new Error('X Layer stopped answering');
        if (turn) await new Promise((r) => { setTimeout(r, 700 * turn); });
        const got = await many(part.map(question)), left = part.filter((_, k) => !take(got[k])); done += part.length - left.length; part = left; told?.(done / all);
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return [...found.values()].sort((a, b) => b.block - a.block || (a.id < b.id ? 1 : -1));
}

/** The other transactions that the wallet sent after START, found by its counter. Needs a server that remembers old blocks. null: it does not. */
export async function readSent(rpc, { wallet, head, most = 12 }) {
  const known = new Map(), at = async (block) => { if (!known.has(block)) known.set(block, rpc('eth_getTransactionCount', [wallet, hex(block)]).then((n) => { if (!/^0x[0-9a-f]{1,8}$/i.test(n ?? '')) throw new Error('no number'); return Number(n); })); return known.get(block); };
  let first, last;
  try { [first, last] = await Promise.all([at(START), at(head)]); } catch { return null; }
  if (last < first) return null;
  const find = async (n) => { let a = START, b = head; while (b - a > 1) { const m = (a + b) >> 1; if (await at(m) >= n) b = m; else a = m; } return b; };
  try {
    const blocks = [...new Set(await Promise.all(Array.from({ length: Math.min(most, last - first) }, (_, i) => find(last - i))))], out = [];
    for (const b of blocks) {
      const block = await rpc('eth_getBlockByNumber', [hex(b), true]);
      for (const t of block?.transactions ?? []) if (String(t.from).toLowerCase() === wallet.toLowerCase() && isHash(t.hash)) out.push({ tx: t.hash.toLowerCase(), block: b, time: Number(block.timestamp) * 1000, to: isAddress(t.to) ? t.to.toLowerCase() : null, value: BigInt(t.value ?? 0), plain: (t.input ?? t.data ?? '0x') === '0x' });
    }
    return { all: last, list: out.sort((x, y) => y.block - x.block) };
  } catch { return null; }
}

/** Keeps what was read, so that the next visit asks only for what is new. */
const KEY = 'kabto.token.moves';
export function kept(token) {
  try {
    const o = JSON.parse(localStorage.getItem(KEY)); if (o?.token !== token || !Number.isSafeInteger(o.to) || o.to < START || !Array.isArray(o.rows)) return null;
    const rows = o.rows.map(([id, tx, block, from, to, amount, time]) => { if (!isHash(tx) || !Number.isSafeInteger(block) || !isAddress(from) || !isAddress(to) || !/^\d{1,40}$/.test(amount)) throw new Error('damaged'); return { id: String(id), tx, block, from, to, amount: BigInt(amount), time: Number.isFinite(time) ? time : 0 }; });
    return { to: o.to, rows };
  } catch { return null; }
}
export function keep(token, to, rows) { try { localStorage.setItem(KEY, JSON.stringify({ token, to, rows: rows.slice(0, 800).map((m) => [m.id, m.tx, m.block, m.from, m.to, String(m.amount), m.time ?? 0]) })); } catch { /* a private window */ } }

/** What was kept and what is new, without a double. */
export async function upTo(many, head, { token, wallet, old, sells, told }) {
  const from = old ? Math.max(START + 1, old.to - AGAIN) : START + 1; if (head < from) return old ?? { to: head, rows: [] };
  const fresh = await readMoves(many, { token, wallet, from, to: head, sells, told }), ids = new Set(fresh.map((m) => m.id)), times = new Map((old?.rows ?? []).map((m) => [m.id, m.time]));
  for (const m of fresh) m.time ||= times.get(m.id) || 0;
  return { to: head, rows: [...fresh, ...(old?.rows ?? []).filter((m) => m.block < from && !ids.has(m.id))] };
}
