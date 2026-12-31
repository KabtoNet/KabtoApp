// xlayer-read.js: one transaction on X Layer, or what a wallet holds there. It only reads, with the same rules as chain.js.
// The report has the shape of the one in chain.js, so the page shows all of them the same way.
// Events, from the token standard ERC-20 (https://eips.ethereum.org/EIPS/eip-20): the first 32 bytes are keccak256 of the names.
import { CHAIN, findAddress, findTx } from './address.js';
import { CONTRACT as SEAL } from './seal.js';
import { ChainError, QUOTES, cleanText, connect, decodeString, decodeUint, endpoints, formatUnits, toHex, word } from './chain.js';

const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', APPROVAL = '0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925';
const WAIT_MS = 25_000, MOST = 12, DEAD = /^0x0{36}(?:0000|dead)$/;
const whole = (hex) => (typeof hex === 'string' && /^0x[0-9a-f]{1,64}$/i.test(hex) ? BigInt(hex) : null);
const okb = (v) => `${formatUnits(v, 18)} OKB`, plural = (n, noun) => `${n.toLocaleString('en-US')} ${noun}${n === 1 ? '' : 's'}`;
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
const empty = (address, more) => ({ address, chainId: CHAIN.id, block: null, name: null, symbol: null, decimals: null, supply: null, summary: '', checks: [], facts: [], readAt: Date.now(), ...more });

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
    const r = empty(hash, { kind: 'tx', name: 'Transaction' }), add = (id, title, state, words) => r.checks.push({ id, title, state, text: words });
    const [t, got] = await rpc([['eth_getTransactionByHash', [hash]], ['eth_getTransactionReceipt', [hash]]]);
    if (t.error) throw new ChainError('server', 'The RPC answered, but could not return this transaction.');
    if (!t.value) {
      add('found', 'Transaction', 'flag', 'X Layer does not know this transaction. It may be on another chain, or it was never sent.');
      r.summary = 'X Layer does not know this transaction.'; return r;
    }
    const tx = t.value, to = isAddress(tx.to) ? tx.to.toLowerCase() : null, value = whole(tx.value) ?? 0n, input = typeof tx.input === 'string' ? tx.input.toLowerCase() : '0x';
    r.facts.push(['From', isAddress(tx.from) ? tx.from.toLowerCase() : null], ['To', to ?? 'A new contract'], ['OKB sent', okb(value)]);
    const receipt = got.value;
    if (!receipt) {
      add('state', 'State', got.error ? 'unknown' : 'note', got.error ? 'The RPC did not say how it ended.' : 'It is not in a block yet.');
      r.summary = got.error ? 'It was found, but not how it ended.' : 'It is waiting for its place in a block.'; return r;
    }
    const good = whole(receipt.status) === 1n, block = whole(receipt.blockNumber), logs = (Array.isArray(receipt.logs) ? receipt.logs : []).filter((l) => isAddress(l?.address) && Array.isArray(l.topics)).map((l) => ({ ...l, address: l.address.toLowerCase() }));
    const fee = (whole(receipt.gasUsed) ?? 0n) * (whole(receipt.effectiveGasPrice) ?? 0n);
    r.block = block === null ? null : Number(block);
    const moves = logs.filter((l) => l.topics[0] === TRANSFER && l.topics.length === 3), allows = logs.filter((l) => l.topics[0] === APPROVAL && l.topics.length === 3), others = logs.length - moves.length - allows.length;
    const list = [...new Set([...moves, ...allows].slice(0, MOST * 2).map((l) => l.address))].slice(0, 6);
    const [names, [time, code]] = await Promise.all([list.length ? tokens(rpc, list) : new Map(), rpc([['eth_getBlockByNumber', [toHex(block ?? 0n), false]], ['eth_getCode', [to ?? `0x${'0'.repeat(40)}`, 'latest']]])]);
    const much = (l) => { const n = whole(l.data), [name, d] = names.get(l.address) ?? []; return n === null ? 'an unknown amount' : `${d === null || d === undefined ? `${n.toLocaleString('en-US')} base units` : formatUnits(n, d)} of ${name ? `“${name}”` : l.address}`; };
    r.facts.push(['Network fee', okb(fee)], ['When', time.value ? new Date(Number(time.value) * 1000).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'medium' }) : null], ['Block', r.block?.toLocaleString('en-US') ?? null]);

    add('state', 'State', good ? 'note' : 'flag', good ? 'It went through.' : 'It failed. What it wanted to do did not happen, but the network fee was paid.');
    const plain = code.value === '0x' && input === '0x';
    if (to === SEAL.toLowerCase()) add('what', 'What it called', 'note', good ? 'The contract of Kabto Seal: this puts a seal on record, or ends a key.' : 'The contract of Kabto Seal.');
    else if (!to) add('what', 'What it did', 'note', `It put a new contract on the chain${isAddress(receipt.contractAddress) ? `, at ${receipt.contractAddress.toLowerCase()}` : ''}.`);
    else if (plain) add('what', 'What it did', 'note', value ? `It sent ${okb(value)} from one wallet to another.` : 'It sent nothing to a wallet.');
    else if (code.value === '0x') add('what', 'What it did', 'note', 'It sent a message to a wallet. A wallet does nothing with it.');
    else if (!code.error) add('what', 'What it called', 'note', `The contract at ${to}. Its name is not known here.`);
    moves.slice(0, MOST).forEach((l, i) => { const a = who(l.topics[1]), b = who(l.topics[2]), made = a && /^0x0{40}$/.test(a), burnt = b && DEAD.test(b); add(`move-${i}`, burnt ? 'Burned' : made ? 'Made' : 'Moved', 'note', `${much(l)}${burnt ? `, from ${a}. Nobody can use it again.` : made ? `, new, for ${b}.` : `, from ${a} to ${b}.`}`); });
    if (moves.length > MOST) add('more', 'More', 'note', `${plural(moves.length - MOST, 'more transfer')} not shown.`);
    allows.slice(0, 4).forEach((l, i) => {
      const n = whole(l.data), all = n !== null && n >= 1n << 200n, by = who(l.topics[2]);
      add(`allow-${i}`, 'Permission', all ? 'flag' : 'note', n === 0n ? `${by} may no longer take ${names.get(l.address)?.[0] ? `“${names.get(l.address)[0]}”` : l.address} from this wallet.` : `${by} may now take ${all ? `every ${names.get(l.address)?.[0] ? `“${names.get(l.address)[0]}”` : `token of ${l.address}`}, now and later,` : much(l)} from ${who(l.topics[1])}.${all ? ' Take it back when you do not need it any more.' : ''}`);
    });
    if (others) add('others', 'Other notes', 'note', `${plural(others, 'other note')} from contracts, not read here.`);
    const sum = moves.length === 1 ? ` It moved ${much(moves[0])}.` : moves.length ? ` It moved tokens ${moves.length} times.` : plain && value ? ` It sent ${okb(value)}.` : '';
    r.summary = `${good ? 'It went through.' : 'It failed.'}${good ? sum : ''}${names.size ? ' Names of tokens come from their makers and prove nothing.' : ''}`;
    return r;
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
    const has = QUOTES.flatMap(([name, a], i) => { const v = decodeUint(held[i].value), d = names.get(a.toLowerCase())?.[1] ?? null; return v && d !== null ? [[name, formatUnits(v, d)]] : []; });
    r.facts.push(['OKB', formatUnits(whole(coins.value) ?? 0n, 18)], ...has, ['Transactions sent', n === null ? null : n.toLocaleString('en-US')], ['Block', r.block.toLocaleString('en-US')]);
    r.checks.push({ id: 'wallet', title: 'Wallet', state: 'note', text: code.value === '0x' ? 'There is no contract at this address, so it is a wallet, or an address nobody has used yet.' : 'A wallet that lets a contract act for it (EIP-7702).' });
    r.checks.push({ id: 'others', title: 'Other tokens', state: 'unknown', text: 'Only OKB and the usual money tokens are read here. The wallet may hold others.' });
    r.checks.push({ id: 'owner', title: 'Owner', state: 'unknown', text: 'Nobody can see from the address whose wallet it is.' });
    r.summary = `A wallet with ${formatUnits(whole(coins.value) ?? 0n, 18)} OKB${has.length ? ` and ${has.map(([name, v]) => `${v} ${name}`).join(', ')}` : ''}.`;
    return r;
  });
}
