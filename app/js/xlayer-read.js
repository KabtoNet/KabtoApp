// xlayer-read.js: one transaction on X Layer, or what a wallet holds there. It only reads, with the same rules as chain.js.
// The report has the shape of the one in chain.js, so the page shows all of them the same way.
// Events, from the token standard ERC-20 (https://eips.ethereum.org/EIPS/eip-20): the first 32 bytes are keccak256 of the names.
import { CHAIN, findAddress, findTx } from './address.js';
import { CONTRACT as SEAL } from './seal.js';
import { ChainError, QUOTES, cleanText, connect, decodeString, decodeUint, endpoints, formatUnits, toHex, word } from './chain.js';
import { written } from './report-words.js';

const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', APPROVAL = '0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925';
const WAIT_MS = 25_000, MOST = 12, DEAD = /^0x0{36}(?:0000|dead)$/;
const whole = (hex) => (typeof hex === 'string' && /^0x[0-9a-f]{1,64}$/i.test(hex) ? BigInt(hex) : null);
const okb = (v) => ['unit', ['n', formatUnits(v, 18)], 'OKB'], fact = (name, value) => (Array.isArray(value) ? [null, null, [[`facts.${name}`], value]] : [null, value, [[`facts.${name}`], null]]); // codes, see report-words.js
const who = (topic) => (/^0x0{24}[0-9a-f]{40}$/i.test(topic ?? '') ? `0x${topic.slice(26).toLowerCase()}` : null);
const isAddress = (v) => typeof v === 'string' && /^0x[0-9a-f]{40}$/i.test(v);

async function on(rpcUrl, signal, work) {
  signal?.throwIfAborted();
  const total = new AbortController(), stop = () => total.abort(signal.reason);
  signal?.addEventListener('abort', stop, { once: true });
  const timer = setTimeout(() => total.abort(new ChainError('offline', 'The chain took too long to answer.')), WAIT_MS);
  try {
    const c = await connect(endpoints(rpcUrl), total.signal);
    if (c.chainId !== CHAIN.id) throw new ChainError('url', `The RPC in Settings serves chain ${c.chainId}, not X Layer (${CHAIN.id}).`);
    return await work(c);
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', stop); }
}
const empty = (address, more) => ({ address, chainId: CHAIN.id, block: null, name: null, symbol: null, decimals: null, supply: null, summary: '', say: [], checks: [], facts: [], readAt: Date.now(), ...more });

/** The names and decimals of some tokens: a Map from the address to [symbol, decimals]. They come from the tokens themselves. */
async function tokens(rpc, list) {
  const read = await rpc(list.flatMap((a) => [['eth_call', [{ to: a, data: '0x95d89b41' }, 'latest']], ['eth_call', [{ to: a, data: '0x313ce567' }, 'latest']]]));
  return new Map(list.map((a, i) => { const d = decodeUint(read[i * 2 + 1].value); return [a, [cleanText(decodeString(read[i * 2].value), 24).text, d !== null && d <= 36n ? Number(d) : null]]; }));
}

/** What one transaction did. Throws ChainError when the chain cannot be read. */
export async function readTransaction(text, { rpcUrl, signal } = {}) {
  const hash = findTx(text);
  if (!hash) throw new ChainError('address', 'This is not a transaction: 0x and 64 characters are expected.');
  return on(rpcUrl, signal, async ({ rpc }) => {
    const r = empty(hash, { kind: 'tx', name: 'Transaction' }), add = (id, title, state, ...say) => r.checks.push({ id, state, say: [`titles.${title}`, ...say] }), done = (...say) => { r.say = say; return written(r); };
    const [t, got] = await rpc([['eth_getTransactionByHash', [hash]], ['eth_getTransactionReceipt', [hash]]]);
    if (t.error) throw new ChainError('server', 'The RPC answered, but could not return this transaction.');
    if (!t.value) {
      add('found', 'tx', 'flag', ['tx.unknown'], ['tx.unknownWhy']);
      return done(['tx.unknown']);
    }
    const tx = t.value, to = isAddress(tx.to) ? tx.to.toLowerCase() : null, value = whole(tx.value) ?? 0n, input = typeof tx.input === 'string' ? tx.input.toLowerCase() : '0x';
    r.facts.push(fact('from', isAddress(tx.from) ? tx.from.toLowerCase() : null), fact('to', to ?? ['tx.newOne']), fact('sent', okb(value)));
    const receipt = got.value;
    if (!receipt) {
      add('state', 'state', got.error ? 'unknown' : 'note', [got.error ? 'tx.unsaid' : 'tx.notYet']);
      return done([got.error ? 'tx.found' : 'tx.waits']);
    }
    const good = whole(receipt.status) === 1n, block = whole(receipt.blockNumber), logs = (Array.isArray(receipt.logs) ? receipt.logs : []).filter((l) => isAddress(l?.address) && Array.isArray(l.topics)).map((l) => ({ ...l, address: l.address.toLowerCase() }));
    const fee = (whole(receipt.gasUsed) ?? 0n) * (whole(receipt.effectiveGasPrice) ?? 0n);
    r.block = block === null ? null : Number(block);
    const moves = logs.filter((l) => l.topics[0] === TRANSFER && l.topics.length === 3), allows = logs.filter((l) => l.topics[0] === APPROVAL && l.topics.length === 3), others = logs.length - moves.length - allows.length;
    const list = [...new Set([...moves, ...allows].slice(0, MOST * 2).map((l) => l.address))].slice(0, 6);
    const [names, [time, code]] = await Promise.all([list.length ? tokens(rpc, list) : new Map(), rpc([['eth_getBlockByNumber', [toHex(block ?? 0n), false]], ['eth_getCode', [to ?? `0x${'0'.repeat(40)}`, 'latest']]])]);
    const token = (l) => { const name = names.get(l.address)?.[0]; return name ? ['quote', name] : null; };
    const much = (l) => { const n = whole(l.data), d = names.get(l.address)?.[1] ?? null; return n === null ? ['tx.someAmount'] : ['tx.much', d === null ? ['base', ['n', n.toLocaleString('en-US')]] : ['n', formatUnits(n, d)], token(l) ?? l.address]; };
    r.facts.push(fact('fee', okb(fee)), fact('when', time.value ? ['date', Number(time.value) * 1000] : null), fact('block', r.block === null ? null : ['n', r.block.toLocaleString('en-US')]));

    if (good) add('state', 'state', 'note', ['tx.ok']); else add('state', 'state', 'flag', ['tx.failed'], ['tx.failedWhy']);
    const plain = code.value === '0x' && input === '0x';
    if (to === SEAL.toLowerCase()) add('what', 'called', 'note', [good ? 'tx.seal' : 'tx.sealOnly']);
    else if (!to) add('what', 'did', 'note', ['tx.made', isAddress(receipt.contractAddress) ? receipt.contractAddress.toLowerCase() : null]);
    else if (plain) add('what', 'did', 'note', value ? ['tx.plain', okb(value)] : ['tx.nothing']);
    else if (code.value === '0x') add('what', 'did', 'note', ['tx.message']);
    else if (!code.error) add('what', 'called', 'note', ['tx.contract', to]);
    moves.slice(0, MOST).forEach((l, i) => { const a = who(l.topics[1]), b = who(l.topics[2]), made = a && /^0x0{40}$/.test(a), burnt = b && DEAD.test(b); add(`move-${i}`, burnt ? 'burnt' : made ? 'made' : 'moved', 'note', burnt ? ['tx.burnt', much(l), a] : made ? ['tx.minted', much(l), b] : ['tx.moved', much(l), a, b]); });
    if (moves.length > MOST) add('more', 'more', 'note', ['tx.more', moves.length - MOST]);
    allows.slice(0, 4).forEach((l, i) => {
      const n = whole(l.data), all = n !== null && n >= 1n << 200n, by = who(l.topics[2]), from = who(l.topics[1]);
      if (n === 0n) add(`allow-${i}`, 'allow', 'note', ['tx.mayNot', by, token(l) ?? l.address]);
      else if (all) add(`allow-${i}`, 'allow', 'flag', ['tx.mayAll', by, token(l) ?? ['tx.tokenOf', l.address], from], ['tx.takeBack']);
      else add(`allow-${i}`, 'allow', 'note', ['tx.may', by, much(l), from]);
    });
    if (others) add('others', 'notes', 'note', ['tx.notes', others]);
    const sum = moves.length === 1 ? [['tx.movedOne', much(moves[0])]] : moves.length ? [['tx.movedMany', moves.length]] : plain && value ? [['tx.sent', okb(value)]] : [];
    return done([good ? 'tx.ok' : 'tx.failed'], ...(good ? sum : []), ...(names.size ? [['tx.names']] : []));
  });
}

/** What a wallet holds: OKB and the usual money tokens. Null when there is a contract at the address. */
export async function readWallet(text, { rpcUrl, signal } = {}) {
  const address = findAddress(text)?.toLowerCase();
  if (!address) throw new ChainError('address', 'This is not an address: 0x and 40 characters are expected.');
  return on(rpcUrl, signal, async ({ rpc, block }) => {
    const [code, coins, sent, ...held] = await rpc([['eth_getCode', [address, 'latest']], ['eth_getBalance', [address, 'latest']], ['eth_getTransactionCount', [address, 'latest']], ...QUOTES.map(([, a]) => ['eth_call', [{ to: a, data: `0x70a08231${word(address)}` }, 'latest']])]);
    if (code.error || coins.error) throw new ChainError('server', 'The RPC answered, but could not read this address.');
    if (code.value !== '0x' && !(code.value.length === 48 && code.value.startsWith('0xef0100'))) return null;
    const r = empty(address, { kind: 'wallet', name: 'Wallet', block: Number(block) }), n = whole(sent.value), names = await tokens(rpc, QUOTES.map(([, a]) => a.toLowerCase()));
    const has = QUOTES.flatMap(([name, a], i) => { const v = decodeUint(held[i].value), d = names.get(a.toLowerCase())?.[1] ?? null; return v && d !== null ? [[name, ['n', formatUnits(v, d)]]] : []; });
    const own = ['n', formatUnits(whole(coins.value) ?? 0n, 18)], add = (id, state, ...say) => r.checks.push({ id, state, say: [`titles.${id}`, ...say] });
    r.facts.push(...[['OKB', own], ...has].map(([name, v]) => [name, null, [null, v]]), fact('count', n === null ? null : ['n', n.toLocaleString('en-US')]), fact('block', ['n', r.block.toLocaleString('en-US')]));
    add('wallet', 'note', [code.value === '0x' ? 'wallet.is' : 'wallet.helped']); add('others', 'unknown', ['wallet.others']); add('owner', 'unknown', ['wallet.owner']);
    r.say = [['wallet.sum', ['unit', own, 'OKB'], has.length ? ['list', ...has.map(([name, v]) => ['unit', v, name])] : null]];
    return written(r);
  });
}
