// chain.js: read-only token facts from X Layer. It never signs, never sends a transaction, never asks for a key.
//
// Sources, read 2026-12-29:
//   Chain id 196, both RPC URLs, explorer URL:
//     https://web3.okx.com/onchainos/dev-docs/xlayer/developer/build-on-xlayer/network-information
//   RPC URLs again, 100 requests per second per IP, no eth_getLogs range given:
//     https://web3.okx.com/onchainos/dev-docs/xlayer/developer/rpc-endpoints/rpc-endpoints
//   WOKB and stablecoin addresses:
//     https://web3.okx.com/onchainos/dev-docs/xlayer/developer/build-on-xlayer/contracts
//   Uniswap v3 factory on X Layer, and the same WOKB address:
//     https://developers.uniswap.org/docs/protocols/v3/deployments/v3-xlayer-deployments
//   Uniswap v2 factory on X Layer:
//     https://developers.uniswap.org/docs/protocols/v2/deployments
//   PotatoSwap: no contract address found in its own docs, so it is not read:
//     https://potatoswap.gitbook.io/potatoswap/faq
//   Proxy storage slots:  https://eips.ethereum.org/EIPS/eip-1967
//   Minimal proxy code:   https://eips.ethereum.org/EIPS/eip-1167
// Batches fall back to single requests when an RPC refuses them.

import { CHAIN, findAddress } from './address.js';
export { CHAIN, QUOTES, UNISWAP_V2, UNISWAP_V3, V3_FEES, cleanText, connect, decodeAddress, decodeString, decodeUint, endpoints, findAddress, formatUnits, quantity, toHex, word }; // flows.js, holders.js and xlayer-read.js read with the same rules

const BATCH = 10;
const REQUEST_MS = 8_000;
const TOTAL_MS = 40_000;
const EXTRAS_MS = 9_000; // pools and transfers together; what is not read by then is said to be unknown
const STALE_S = 600;
const LAG_MS = 700;
const MAX_BYTES = 2_000_000;
const MAX_STRING_BYTES = 512;
const LOG_REQUESTS = 8;
const LOG_FIRST = 100; // blocks in the first window; grows when the RPC accepts it, shrinks when it does not
const LOG_MOST = 2_500;
const LOG_ENOUGH = 500; // transfers
const MAX_POOLS = 10;

const UNISWAP_V2 = '0xDf38F24fE153761634Be942F9d859f3DBA857E95';
const UNISWAP_V3 = '0x4B2ab38DBF28D31D467aA8993f6c2585981D6804';
const V3_FEES = [100, 500, 3000, 10000]; // hundredths of a basis point
const QUOTES = [
  ['WOKB', '0xe538905cf8410324e03A5A23C1c177a474D59b2b'],
  ['USDT0', '0x779Ded0c9e1022225f8E0630b35a9b54bE713736'],
  ['USDT', '0x1E4a5963aBFD975d8c9021ce480b42188849D41d'],
  ['USDC', '0x74b7F16337b8972027F6196A17a631aC6dE26d22'],
  ['USDC.e', '0xA8CE8aee21bC2A48a5EF670afCc9274C7bbbC035'],
  ['USDG', '0x4ae46a509F6b1D9056937BA4500cb143933D2dc8'],
];

const SLOT = {
  implementation: '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc',
  admin: '0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103',
  beacon: '0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50',
};
const MINIMAL_PROXY = /^363d3d373d3d3d363d73([0-9a-f]{40})5af43d82803e903d91602b57fd5bf3/;
const BURN = ['0x0000000000000000000000000000000000000000', '0x000000000000000000000000000000000000dead'];

const FN = {
  name: '0x06fdde03',
  symbol: '0x95d89b41',
  decimals: '0x313ce567',
  totalSupply: '0x18160ddd',
  owner: '0x8da5cb5b',
  getOwner: '0x893d20e8',
  balanceOf: '0x70a08231',
  implementation: '0x5c60da1b',
  getPair: '0xe6a43905', // (address,address)
  getPool: '0x1698ee82', // (address,address,uint24)
  getReserves: '0x0902f1ac',
  liquidity: '0x1a686502',
};
const TRANSFER_EVENT = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'; // Transfer(address,address,uint256)
const TRANSFER = 'a9059cbb'; // transfer(address,uint256)
const GRANT_ROLE = '2f2ff15d'; // grantRole(bytes32,address)

// First 4 bytes of keccak256(signature). Every line was recomputed from its signature.
const POWERS = {
  mint: [
    ['40c10f19', 'mint(address,uint256)'],
    ['a0712d68', 'mint(uint256)'],
    ['6a627842', 'mint(address)'],
    ['1249c58b', 'mint()'],
    ['449a52f8', 'mintTo(address,uint256)'],
    ['cc872b66', 'issue(uint256)'],
    ['867904b4', 'issue(address,uint256)'],
  ],
  pause: [
    ['8456cb59', 'pause()'],
    ['3f4ba83a', 'unpause()'],
    ['16c38b3c', 'setPaused(bool)'],
    ['02329a29', 'pause(bool)'],
    ['bedb86fb', 'setPause(bool)'],
    ['8a8c523c', 'enableTrading()'],
    ['c9567bf9', 'openTrading()'],
    ['c2e5ec04', 'setTradingEnabled(bool)'],
    ['8f70ccf7', 'setTrading(bool)'],
  ],
  blacklist: [
    ['f9f92be4', 'blacklist(address)'],
    ['404e5129', 'blacklist(address,bool)'],
    ['153b0d1e', 'setBlacklist(address,bool)'],
    ['68092bd9', 'setBlackList(address,bool)'],
    ['0ecb93c0', 'addBlackList(address)'],
    ['9cfe42da', 'addBlacklist(address)'],
    ['44337ea1', 'addToBlacklist(address)'],
    ['455a4396', 'blacklistAddress(address,bool)'],
    ['2d5a5d34', 'blacklistAccount(address,bool)'],
    ['fe575a87', 'isBlacklisted(address)'],
    ['e47d6060', 'isBlackListed(address)'],
    ['8d1fdf2f', 'freeze(address)'],
    ['b515566a', 'setBots(address[])'],
    ['d34628cc', 'addBots(address[])'],
    ['00b8cf2a', 'blockBots(address[])'],
  ],
  tax: [
    ['69fe0e2d', 'setFee(uint256)'],
    ['0b78f9c0', 'setFees(uint256,uint256)'],
    ['2e5bb6ff', 'setTax(uint256)'],
    ['c647b20e', 'setTaxes(uint256,uint256)'],
    ['0cc835a3', 'setBuyFee(uint256)'],
    ['8b4cee08', 'setSellFee(uint256)'],
    ['dc1052e2', 'setBuyTax(uint256)'],
    ['8cd09d50', 'setSellTax(uint256)'],
    ['6db79437', 'updateFees(uint256,uint256)'],
    ['8095d564', 'updateBuyFees(uint256,uint256,uint256)'],
    ['c17b5b8c', 'updateSellFees(uint256,uint256,uint256)'],
    ['061c82d0', 'setTaxFeePercent(uint256)'],
    ['8ee88c53', 'setLiquidityFeePercent(uint256)'],
    ['ec1f3f63', 'reduceFee(uint256)'],
    ['c0324c77', 'setParams(uint256,uint256)'],
  ],
  upgrade: [
    ['3659cfe6', 'upgradeTo(address)'],
    ['4f1ef286', 'upgradeToAndCall(address,bytes)'],
  ],
};

/** kind: 'address' | 'url' | 'offline' | 'limit' | 'server' | 'bad' */
export class ChainError extends Error {
  constructor(kind, message) {
    super(message);
    this.name = 'ChainError';
    this.kind = kind;
  }
}

/**
 * Reads one token at one block. Throws ChainError when the chain cannot be read, and an AbortError when `signal` aborts.
 * `summary` is one line built only from the checks. `supply` is a display string in whole tokens, such as "1,000,000.5", or null.
 * On another chain than X Layer it stops after the first check and returns a report with that chain's id.
 */
export async function readToken(address, { rpcUrl, signal } = {}) {
  const token = findAddress(address);
  if (!token) throw new ChainError('address', 'This is not a contract address: 0x and 40 characters are expected.');
  signal?.throwIfAborted();

  const total = new AbortController();
  const stop = () => total.abort(signal.reason);
  signal?.addEventListener('abort', stop, { once: true });
  const timer = setTimeout(() => total.abort(new ChainError('offline', 'The chain took too long to answer.')), TOTAL_MS);
  try {
    return await read(token, endpoints(rpcUrl), total.signal);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

async function read(token, urls, signal) {
  const report = {
    address: token, chainId: null, block: null, name: null, symbol: null, decimals: null, supply: null, summary: '', checks: [], readAt: Date.now(),
  };
  // Every check is kept as codes: its title, then its sentences. The last one says what it does not prove.
  const add = (id, state, texts, limit) => report.checks.push({ id, state, say: [`titles.${id}`, ...texts, limit] });
  const done = async () => {
    report.say = summarise(report.checks);
    return (await import('./report-words.js')).written(report); // here, because Seal needs this file and no report
  };

  // 1. The right chain, and the one block that every later read uses.
  const { rpc, chainId, block, used } = await connect(urls, signal);
  report.chainId = chainId;
  if (chainId !== CHAIN.id) {
    add('network', 'flag', [['net.other', chainId, CHAIN.id]], ['net.otherLimit']);
    return done();
  }
  const at = toHex(block);
  report.block = Number(block);
  const call = (to, data) => ['eth_call', [{ to, data }, at]];
  const codeOf = (a) => ['eth_getCode', [a, at]];
  const slot = (s) => ['eth_getStorageAt', [token, s, at]];

  // 2. Code first: without it nothing else means anything.
  let [codeRead] = await rpc([codeOf(token)]);
  if (codeRead.error) {
    // Public RPCs are often several nodes; one may be a block behind.
    await sleep(LAG_MS, signal);
    [codeRead] = await rpc([codeOf(token)]);
  }
  if (codeRead.error) throw new ChainError('server', 'The RPC answered, but could not return the code at this address.');
  const network = (time) => networkCheck(add, report, time, used());

  const code = codeRead.value.slice(2);
  if (!code || isDelegatedWallet(code)) {
    network(null);
    if (!code) add('code', 'flag', [['code.none']], ['code.noneLimit']);
    else add('code', 'flag', [['code.wallet']], ['code.walletLimit']);
    return done();
  }

  // 3. What the token says about itself.
  const [name, symbol, decimals, supply, owner, getOwner, sImpl, sAdmin, sBeacon, burn0, burn1, time] = await rpc([
    call(token, FN.name), call(token, FN.symbol), call(token, FN.decimals), call(token, FN.totalSupply),
    call(token, FN.owner), call(token, FN.getOwner),
    slot(SLOT.implementation), slot(SLOT.admin), slot(SLOT.beacon),
    ...BURN.map((a) => call(token, FN.balanceOf + word(a))),
    ['eth_getBlockByNumber', [at, false]],
  ]);

  const nameText = cleanText(decodeString(name.value), 64);
  const symbolText = cleanText(decodeString(symbol.value), 24);
  report.name = nameText.text;
  report.symbol = symbolText.text;
  const rawDecimals = decodeUint(decimals.value);
  report.decimals = rawDecimals !== null && rawDecimals <= 255n ? Number(rawDecimals) : null;
  const rawSupply = decodeUint(supply.value);
  if (rawSupply !== null && report.decimals !== null) report.supply = formatUnits(rawSupply, report.decimals);

  // 4. Where the logic really lives, and who the owner is.
  const minimal = MINIMAL_PROXY.exec(code);
  const beacon = decodeAddress(sBeacon.value);
  const admin = decodeAddress(sAdmin.value);
  let impl = minimal ? '0x' + minimal[1] : decodeAddress(sImpl.value);
  if (!impl && beacon) {
    const [answer] = await rpc([call(beacon, FN.implementation)]);
    impl = decodeAddress(answer.value);
  }
  const ownerRead = decodeAddress(owner.value, true) !== null ? owner : getOwner;
  const ownerAddress = decodeAddress(ownerRead.value, true);
  const ownerSet = ownerAddress !== null && BigInt(ownerAddress) !== 0n;

  const wanted = [...(impl ? [codeOf(impl)] : []), ...(ownerSet ? [codeOf(ownerAddress)] : [])];
  const extra = wanted.length ? await rpc(wanted) : [];
  const implRead = impl ? extra.shift() : null;
  const ownerCode = ownerSet ? extra.shift() : null;
  const implCode = implRead && !implRead.error ? implRead.value.slice(2) : '';

  const slotsRead = !sImpl.error && !sBeacon.error && !sAdmin.error;
  const isProxy = Boolean(impl || beacon || admin);
  const logic = isProxy ? implCode : code;

  // 5. Slower reads, side by side, with a time limit of their own.
  const until = Date.now() + EXTRAS_MS;
  const [transfers, pools] = await Promise.all([
    readTransfers(rpc, token, report.block, time.error ? null : time.value, until),
    readPools(rpc, call, token, until),
  ]);

  network(time.error ? null : time.value);
  add('code', 'ok', [['code.is', code.length / 2]], ['code.limit']);
  labelCheck(add, nameText, symbolText, name, symbol);
  supplyCheck(add, report, rawSupply, supply, decimals);
  ownerCheck(add, { owner, getOwner, ownerAddress, ownerSet, ownerCode, logic });
  proxyCheck(add, { minimal, impl, implRead, implCode, beacon, admin, slotsRead, code, isProxy });
  for (const id of ['mint', 'pause', 'blacklist', 'tax']) powerCheck(add, id, logic, { isProxy, slotsRead });
  burnCheck(add, [burn0, burn1], rawSupply, report.decimals);
  transferCheck(add, transfers);
  add('holders', 'unknown', [['holders.later']], ['holders.limit']);
  poolCheck(add, pools, report.decimals);
  lockCheck(add, pools);
  keepNumbers(report, { rawSupply, ownerAddress, impl, burned: [burn0, burn1].map((b) => decodeUint(b.value)), pools });
  return done();
}

/** The bare numbers behind the sentences, for token-changes.js: they are compared with those of the next report. null: not known. */
function keepNumbers(report, { rawSupply, ownerAddress, impl, burned, pools: { pools, total, unanswered } }) {
  report.rawSupply = rawSupply === null ? null : String(rawSupply);
  report.owner = ownerAddress === null ? null : ownerAddress.toLowerCase();
  report.runs = impl ? impl.toLowerCase() : null; // the code behind a proxy
  report.rawBurned = burned.includes(null) ? null : String(burned[0] + burned[1]);
  const held = new Map(), sure = !unanswered && total === pools.length && pools.every((p) => p.theirs !== null && p.decimals !== null && p.decimals <= 36n);
  if (sure) for (const p of pools) held.set(p.quote, { d: p.decimals, sum: (held.get(p.quote)?.sum ?? 0n) + p.theirs });
  report.pooled = sure ? [...held].map(([q, h]) => `${q}:${h.d}:${h.sum}`).join(' ') : null; // '' when there is no pool
}

/* ---------- slower reads ---------- */

/** Counts Transfer events in windows that go back from `head` without a gap. Returns null when no window could be read. */
async function readTransfers(rpc, token, head, headTime, until) {
  let size = LOG_FIRST;
  let accepted = 0;
  let growing = true;
  let from = head + 1; // everything from here to head has been read
  let count = 0;
  let minted = 0;
  for (let i = 0; i < LOG_REQUESTS && from > 0 && count < LOG_ENOUGH && Date.now() < until; i++) {
    const last = from - 1;
    const first = Math.max(0, last - size + 1);
    const filter = { address: token, topics: [TRANSFER_EVENT], fromBlock: toHex(first), toBlock: toHex(last) };
    const [answer] = await rpc([['eth_getLogs', [filter]]], { until, probe: true });
    if (answer.error) {
      if (size === 1) break;
      growing = false;
      size = accepted && accepted < size ? accepted : Math.max(1, Math.floor(size / 10));
      continue;
    }
    for (const log of answer.value) {
      if (!isTransfer(log, token, first, last)) continue;
      count++;
      if (/^0x0{64}$/.test(log.topics[1])) minted++;
    }
    from = first;
    accepted = size;
    if (growing) size = Math.min(size * 5, LOG_MOST);
  }
  const blocks = head + 1 - from;
  if (!blocks) return null;
  let seconds = null;
  if (headTime !== null && Date.now() < until) {
    const [start] = await rpc([['eth_getBlockByNumber', [toHex(from), false]]], { until });
    if (!start.error && start.value <= headTime) seconds = Number(headTime - start.value);
  }
  return { count, minted, blocks, seconds };
}

function isTransfer(log, token, first, last) {
  if (!log || log.removed === true || !Array.isArray(log.topics) || log.topics.length !== 3) return false;
  if (String(log.address).toLowerCase() !== token.toLowerCase() || log.topics[0] !== TRANSFER_EVENT) return false;
  const block = quantity(log.blockNumber);
  return block !== null && block >= BigInt(first) && block <= BigInt(last);
}

/** Asks both Uniswap factories for pools of this token against WOKB and the main stablecoins, then what each pool holds. */
async function readPools(rpc, call, token, until) {
  const quotes = QUOTES.filter(([, address]) => address.toLowerCase() !== token.toLowerCase());
  const lookups = quotes.flatMap(([quote, address]) => [
    { quote, address, version: 2, call: call(UNISWAP_V2, FN.getPair + word(token) + word(address)) },
    ...V3_FEES.map((fee) => ({
      quote, address, version: 3, call: call(UNISWAP_V3, FN.getPool + word(token) + word(address) + fee.toString(16).padStart(64, '0')),
    })),
  ]);
  const answers = await rpc(lookups.map((l) => l.call), { until });
  const all = [];
  let unanswered = 0;
  lookups.forEach((l, i) => {
    const pool = decodeAddress(answers[i].value, true);
    if (pool === null) unanswered++;
    else if (BigInt(pool) !== 0n) all.push({ ...l, pool });
  });
  const pools = all.slice(0, MAX_POOLS);
  const used = [...new Set(pools.map((p) => p.address))];

  const calls = [
    ...used.map((a) => call(a, FN.decimals)),
    ...pools.flatMap((p) => (p.version === 2
      ? [call(p.pool, FN.getReserves), call(p.pool, FN.totalSupply), ...BURN.map((a) => call(p.pool, FN.balanceOf + word(a)))]
      : [call(token, FN.balanceOf + word(p.pool)), call(p.address, FN.balanceOf + word(p.pool)), call(p.pool, FN.liquidity)])),
  ];
  const values = calls.length ? (await rpc(calls, { until })).map((r) => r.value) : [];
  const decimals = new Map(used.map((a) => [a, decodeUint(values.shift())]));
  for (const p of pools) {
    p.decimals = decimals.get(p.address);
    if (p.version === 2) {
      const reserves = values.shift();
      const pair = reserves?.length === 194 ? [BigInt(reserves.slice(0, 66)), BigInt('0x' + reserves.slice(66, 130))] : [null, null];
      // A pair sorts its two tokens by address.
      const [mine, theirs] = BigInt(token) < BigInt(p.address) ? pair : pair.reverse();
      p.mine = mine;
      p.theirs = theirs;
      p.active = mine === null ? null : mine > 0n && theirs > 0n;
      p.shares = decodeUint(values.shift());
      const burned = [decodeUint(values.shift()), decodeUint(values.shift())];
      p.burnedShares = burned.includes(null) ? null : burned[0] + burned[1];
    } else {
      p.mine = decodeUint(values.shift());
      p.theirs = decodeUint(values.shift());
      const inRange = decodeUint(values.shift());
      p.active = inRange === null ? null : inRange > 0n;
    }
  }
  return { pools, total: all.length, unanswered, asked: lookups.length, quotes: quotes.map(([q]) => q) };
}

/* ---------- checks ---------- */

/** One line, made only from the checks: which ones to look at, and which ones have no answer. As codes, like every sentence here. */
function summarise(checks) {
  const last = checks[checks.length - 1];
  if (checks.length <= 2 && last.state === 'flag') return last.say.slice(1);
  const titles = (state, most) => {
    const t = checks.filter((c) => c.state === state).map((c) => [c.say[0]]);
    return { n: t.length, list: t.length > most ? ['listMore', t.length - most, ...t.slice(0, most)] : ['list', ...t] };
  };
  const flag = titles('flag', 6);
  const unknown = titles('unknown', 6);
  return [flag.n ? ['sum.flags', flag.n, checks.length, flag.list] : ['sum.clean', checks.length], ...(unknown.n ? [['sum.unknown', unknown.n, unknown.list]] : [])];
}

function networkCheck(add, report, time, hosts) {
  const via = hosts.length ? ['net.via', ['ands', ...hosts]] : ['net.own'];
  const age = time === null ? 0 : Math.round(report.readAt / 1000) - Number(time);
  if (age > STALE_S) add('network', 'flag', [['net.old', CHAIN.id, report.block, via, duration(age)]], ['net.limit']);
  else add('network', 'ok', [['net.ok', CHAIN.id, report.block, via]], ['net.limit']);
}

function labelCheck(add, name, symbol, nameRead, symbolRead) {
  const out = (state, text) => add('label', state, [[`label.${text}`]], ['label.limit']);
  if (name.dirty || symbol.dirty) return out('flag', 'dirty');
  if (!name.text || !symbol.text) {
    const failed = (!name.text && nameRead.error === 'rpc') || (!symbol.text && symbolRead.error === 'rpc');
    return failed ? out('unknown', 'unread') : out('flag', 'none');
  }
  return out('note', /[^\x20-\x7e]/.test(name.text + symbol.text) ? 'odd' : 'own');
}

function supplyCheck(add, report, raw, supplyRead, decimalsRead) {
  const out = (state, ...text) => add('supply', state, [text], ['supply.limit']);
  if (raw === null) return supplyRead.error === 'rpc' ? out('unknown', 'supply.unread') : out('flag', 'supply.odd');
  if (report.decimals === null) return out('unknown', decimalsRead.error === 'rpc' ? 'supply.unreadUnits' : 'supply.noUnits', ['n', thousands(raw.toString())]);
  if (raw === 0n) return out('flag', 'supply.zero');
  return out('note', 'supply.is', ['n', report.supply], report.decimals);
}

function ownerCheck(add, { owner, getOwner, ownerAddress, ownerSet, ownerCode, logic }) {
  const roles = has(logic, GRANT_ROLE) ? [['owner.roles']] : [];
  const out = (state, texts, limit) => add('owner', state, [...texts, ...roles], [limit]);
  if (ownerSet) {
    let kind = 'owner.unsaid';
    if (ownerCode && !ownerCode.error) {
      const c = ownerCode.value.slice(2);
      kind = !c || isDelegatedWallet(c) ? 'owner.wallet' : 'owner.contract';
    }
    return out('flag', [['owner.is', ownerAddress], [kind]], 'owner.limit');
  }
  if (ownerAddress !== null) return out('note', [['owner.zero']], 'owner.limitNone');
  return out('unknown', [[owner.error === 'rpc' || getOwner.error === 'rpc' ? 'owner.unread' : 'owner.silent']], 'owner.limitNone');
}

function proxyCheck(add, { minimal, impl, implRead, implCode, beacon, admin, slotsRead, code, isProxy }) {
  const out = (state, ...texts) => add('proxy', state, texts, [isProxy ? 'proxy.limit' : 'proxy.limitNone']);
  if (!isProxy) {
    if (!slotsRead) return out('unknown', ['proxy.unread']);
    return has(code, TRANSFER) ? out('note', ['proxy.none']) : out('unknown', ['proxy.odd']);
  }
  if (impl && implRead && !implRead.error && !implCode) return out('flag', ['proxy.empty', impl]);
  const unread = impl && implCode ? [] : [['proxy.behind']];
  if (minimal) return out('note', ['proxy.minimal', impl], ...unread);
  if (!impl && !beacon) return out('flag', ['proxy.lost', admin], ...unread);
  if (beacon) return out('flag', ['proxy.beacon', beacon, impl], ...unread);
  const who = admin ? ['proxy.admin', admin] : [found('upgrade', implCode).length ? 'proxy.upgrade' : 'proxy.noAdmin'];
  return out('flag', ['proxy.is', impl], who, ...unread);
}

function powerCheck(add, id, logic, { isProxy, slotsRead }) {
  if (!logic) return add(id, 'unknown', [['power.unread']], ['power.limit']);
  const where = [isProxy ? 'power.behind' : 'power.code'];
  const hits = found(id, logic);
  if (hits.length) return add(id, 'flag', [['power.has', where, [`power.${id}`], hits.length > 3 ? ['listMore', hits.length - 3, ...hits.slice(0, 3)] : ['list', ...hits]]], ['power.hint']);
  if (!isProxy && (!slotsRead || !has(logic, TRANSFER))) return add(id, 'unknown', [['power.elsewhere']], ['power.limit']);
  return add(id, 'note', [['power.none', where, POWERS[id].length], ['power.limit']], ['power.named']);
}

function burnCheck(add, reads, supply, decimals) {
  const values = reads.map((r) => decodeUint(r.value));
  // Some tokens refuse balanceOf(0x0) on purpose, so one answer is still worth showing.
  const known = values.filter((v) => v !== null);
  const out = (state, ...text) => add('burned', state, [text, ...(known.length && known.length < values.length ? [['burned.half']] : [])], ['burned.limit']);
  if (!known.length) return out('unknown', 'burned.unread');
  const sum = known.reduce((a, b) => a + b, 0n);
  if (sum === 0n) return out('note', 'burned.none');
  if (supply !== null && sum > supply) return out('flag', 'burned.odd');
  const much = amount(sum, decimals);
  return out('note', 'burned.is', decimals === null ? much : ['tokens', much], supply ? percent(sum, supply) : null);
}

function transferCheck(add, seen) {
  const out = (state, ...texts) => add('transfers', state, texts, ['transfers.limit']);
  if (!seen) return out('unknown', ['transfers.unread']);
  const span = [seen.blocks, seen.seconds === null ? null : duration(seen.seconds)];
  if (!seen.count) return out('note', ['transfers.none', ...span]);
  return out('note', ['transfers.seen', seen.count, ...span], ...(seen.minted ? [['transfers.minted', seen.minted]] : []));
}

function poolCheck(add, { pools, total, unanswered, asked, quotes }, decimals) {
  const out = (state, ...texts) => add('liquidity', state, texts, ['liquidity.limit']);
  if (!total) return out('unknown', unanswered === asked ? ['liquidity.silent'] : ['liquidity.none', ['or', ...quotes], unanswered, asked]);
  const held = new Map();
  for (const p of pools) {
    if (p.theirs === null) continue;
    const h = held.get(p.quote) ?? { sum: 0n, decimals: p.decimals };
    h.sum += p.theirs;
    held.set(p.quote, h);
  }
  const mine = pools.every((p) => p.mine !== null) ? pools.reduce((a, p) => a + p.mine, 0n) : null;
  const parts = [...held].map(([q, h]) => amount(h.sum, h.decimals === null ? null : Number(h.decimals), q));
  if (mine !== null) parts.push(['liquidity.mine', amount(mine, decimals)]);
  const gaps = [...(total > pools.length ? [['liquidity.more', total - pools.length]] : []), ...(unanswered ? [['liquidity.gaps', unanswered, asked]] : [])];
  if (!parts.length) return out('unknown', ['liquidity.unread', total], ...gaps);
  const contents = ['liquidity.holds', pools.length, ['and', ...parts]];
  if (total === pools.length && !unanswered && pools.every((p) => p.active === false)) return out('flag', contents, ['liquidity.idle']);
  return out('note', contents, ['liquidity.used', pools.filter((p) => p.active).length], ...gaps);
}

function lockCheck(add, { pools }) {
  const read = pools.filter((p) => p.version === 2 && p.active && p.shares && p.burnedShares !== null && p.burnedShares <= p.shares);
  if (!read.length) return add('lock', 'unknown', [['lock.none']], ['lock.limit']);
  const shares = ['list', ...read.map((p) => ['lock.part', percent(p.burnedShares, p.shares), p.quote])];
  return add('lock', 'note', [['lock.is', shares], ...(pools.some((p) => p.version === 3) ? [['lock.v3']] : [])], ['lock.limit']);
}

/* ---------- bytecode ---------- */

function has(code, selector) {
  // Compilers push a selector as a constant, without its leading zero bytes: PUSH4 is 0x63, PUSH3 is 0x62.
  const bare = selector.replace(/^(00)+/, '');
  const needle = (0x5f + bare.length / 2).toString(16) + bare;
  for (let i = code.indexOf(needle); i !== -1; i = code.indexOf(needle, i + 1)) if (i % 2 === 0) return true;
  return false;
}

const found = (id, code) => POWERS[id].filter(([selector]) => has(code, selector)).map(([, signature]) => signature);

const isDelegatedWallet = (code) => code.length === 46 && code.startsWith('ef0100');

/* ---------- decoding: everything the chain returns is untrusted ---------- */

const word = (address) => address.slice(2).toLowerCase().padStart(64, '0');

function decodeUint(hex) {
  return hex && hex.length >= 66 ? BigInt(hex.slice(0, 66)) : null;
}

function decodeAddress(hex, allowZero = false) {
  if (!hex || hex.length !== 66 || !/^0x0{24}/.test(hex)) return null;
  const address = '0x' + hex.slice(26);
  return !allowZero && BigInt(address) === 0n ? null : address;
}

function decodeString(hex) {
  if (!hex) return null;
  const body = hex.slice(2);
  let data;
  let cut = false;
  if (body.length === 64) {
    data = body.replace(/(00)+$/, ''); // bytes32, as in some early tokens
    if (data.length % 2) data += '0';
  } else {
    if (body.length < 128) return null;
    const offset = BigInt('0x' + body.slice(0, 64));
    if (offset > BigInt(body.length / 2 - 32)) return null;
    const start = Number(offset) * 2;
    const length = BigInt('0x' + body.slice(start, start + 64));
    if (length > BigInt((body.length - start - 64) / 2)) return null;
    cut = length > BigInt(MAX_STRING_BYTES);
    data = body.slice(start + 64, start + 64 + (cut ? MAX_STRING_BYTES : Number(length)) * 2);
  }
  const bytes = Uint8Array.from(data.match(/../g) ?? [], (b) => parseInt(b, 16));
  return { text: new TextDecoder().decode(bytes), cut };
}

/** Removes control, bidi, invisible and stacked characters, then limits the length. `dirty` says something was removed. */
function cleanText(decoded, max) {
  if (!decoded) return { text: null, dirty: false };
  const raw = decoded.text;
  // \p{C}: control, format (bidi, zero-width), surrogate, private, unassigned. The rest are blanks that look like nothing.
  const visible = raw
    .replace(/[\p{C}\p{Zl}\p{Zp}\u034f\u115f\u1160\u17b4\u17b5\u180b-\u180f\u2800\u3164\uffa0\ufffd]/gu, '')
    .replace(/(\p{M}{2})\p{M}+/gu, '$1');
  const tidy = visible.replace(/\s+/gu, ' ').trim();
  const points = Array.from(tidy);
  const long = decoded.cut || points.length > max;
  const text = long ? points.slice(0, max - 1).join('').trimEnd() + '…' : tidy;
  return { text: tidy ? text : null, dirty: visible !== raw || long };
}

/* ---------- numbers: BigInt until they are text ---------- */

const thousands = (digits) => digits.replace(/\B(?=(\d{3})+$)/g, ',');

function formatUnits(value, decimals) {
  const digits = value.toString().padStart(decimals + 1, '0');
  const whole = thousands(digits.slice(0, digits.length - decimals));
  const fraction = digits.slice(digits.length - decimals).slice(0, 6).replace(/0+$/, '');
  if (decimals === 0) return whole;
  if (value > 0n && whole === '0' && !fraction) return 'less than 0.000001';
  return fraction ? `${whole}.${fraction}` : whole;
}

/* The next ones are codes too, see report-words.js. */

function percent(part, all) {
  const hundredths = (part * 10_000n) / all;
  return ['n', part === 0n ? '0%' : hundredths === 0n ? 'less than 0.01%' : `${hundredths / 100n}.${String(hundredths % 100n).padStart(2, '0')}%`];
}

function amount(value, decimals, unit = '') {
  const bare = decimals === null || decimals > 255, n = ['n', bare ? thousands(value.toString()) : formatUnits(value, decimals)];
  return bare ? (unit ? ['baseOf', n, unit] : ['base', n]) : unit ? ['unit', n, unit] : n;
}

function duration(seconds) {
  if (seconds < 120) return ['seconds', seconds];
  if (seconds < 7_200) return ['about', ['minutes', Math.round(seconds / 60)]];
  if (seconds < 172_800) return ['about', ['hours', Math.round(seconds / 3_600)]];
  return ['about', ['days', Math.round(seconds / 86_400)]];
}

const toHex = (n) => '0x' + n.toString(16);

/* ---------- JSON-RPC ---------- */

function endpoints(rpcUrl) {
  const given = String(rpcUrl ?? '').trim();
  if (!given) return [...CHAIN.rpcUrls];
  let url;
  try {
    url = new URL(given);
  } catch {
    throw new ChainError('url', 'The RPC address in Settings is not a valid URL.');
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new ChainError('url', 'The RPC address must start with https://, or be on this computer.');
  }
  if (url.username || url.password) throw new ChainError('url', 'The RPC address must not contain a user name or password.');
  // The second official address backs up the first. An address the user chose is never replaced by another one.
  const same = CHAIN.rpcUrls.find((u) => new URL(u).href === url.href);
  return same ? [same, ...CHAIN.rpcUrls.filter((u) => u !== same)] : [url.href];
}

const quantity = (hex) => (typeof hex === 'string' && /^0x[0-9a-f]{1,13}$/i.test(hex) ? BigInt(hex) : null);

/**
 * Finds an RPC that answers and returns {chainId, block, used, rpc}.
 * rpc(calls, {until, probe}) -> [{value} | {error:'revert'|'rpc'}] in the order asked. 'revert' is the contract's answer; 'rpc' means we do not know.
 * What one RPC cannot answer is asked once to the other, at the same block, after checking that it serves the same chain.
 * probe: a refusal is expected (log windows), so the other RPC is not tried and this one is not counted as down.
 */
async function connect(urls, signal) {
  const nodes = urls.map((url) => ({ url, batches: true, down: false, chain: null, used: false }));
  let current = null;
  let nextId = 1;

  async function send(node, calls, until = Infinity) {
    const body = calls.map(([method, params]) => ({ jsonrpc: '2.0', id: nextId++, method, params }));
    if (node.batches && body.length > 1) {
      let answer = null;
      try {
        answer = await post(node.url, body, signal, until);
      } catch (error) {
        if (signal.aborted || !['server', 'bad'].includes(error.kind)) throw error;
      }
      if (Array.isArray(answer)) {
        node.used = true;
        const byId = new Map(answer.map((a) => [a?.id, a]));
        return body.map((b) => outcome(byId.get(b.id), b.method));
      }
      node.batches = false; // this RPC takes one request at a time
    }
    const results = [];
    for (const one of body) {
      const answer = await post(node.url, one, signal, until);
      results.push(outcome(answer?.id === one.id || answer?.error ? answer : null, one.method));
    }
    node.used = true;
    return results;
  }

  async function spare(until) {
    for (const node of nodes) {
      if (node === current || node.down) continue;
      try {
        if (node.chain === null) {
          const [id] = await send(node, [['eth_chainId', []]], until);
          node.used = false; // it has not served any data yet
          node.chain = quantity(id.value);
        }
        if (node.chain === BigInt(CHAIN.id)) return node;
      } catch {
        if (signal.aborted) throw signal.reason;
      }
      node.down = true;
    }
    return null;
  }

  async function group(calls, until, probe) {
    let results = calls.map(() => ({ error: 'rpc' }));
    let lost = false;
    const asked = current;
    try {
      results = await send(asked, calls, until);
    } catch {
      if (signal.aborted) throw signal.reason;
      lost = true;
    }
    const missed = results.flatMap((r, i) => (r.error === 'rpc' ? [i] : []));
    if (probe || !missed.length || Date.now() >= until) return { results, lost };
    const other = await spare(until);
    if (!other) return { results, lost };
    try {
      const again = await send(other, missed.map((i) => calls[i]), until);
      missed.forEach((i, k) => { results[i] = again[k]; });
      if (lost) {
        asked.down = true;
        current = other;
        lost = false;
      }
    } catch {
      if (signal.aborted) throw signal.reason;
      other.down = true;
    }
    return { results, lost };
  }

  async function rpc(calls, { until = Infinity, probe = false } = {}) {
    const results = [];
    for (let i = 0; i < calls.length && Date.now() < until; i += BATCH) {
      const answer = await group(calls.slice(i, i + BATCH), until, probe);
      results.push(...answer.results);
      if (answer.lost) break;
    }
    // Keep what was read; the rest is said to be unknown.
    while (results.length < calls.length) results.push({ error: 'rpc' });
    return results;
  }

  // Only the hosts of the official RPCs are named: an address from Settings can hold a private host or key.
  const used = () => nodes.filter((n) => n.used && CHAIN.rpcUrls.includes(n.url)).map((n) => new URL(n.url).host);

  let failure;
  for (const node of nodes) {
    try {
      const [id, head] = await send(node, [['eth_chainId', []], ['eth_blockNumber', []]]);
      node.chain = quantity(id.value);
      const block = quantity(head.value);
      if (node.chain === null) throw new ChainError('bad', 'The RPC did not say which chain it serves.');
      if (block === null && node.chain === BigInt(CHAIN.id)) throw new ChainError('bad', 'The RPC did not give a block number.');
      current = node;
      return { rpc, chainId: Number(node.chain), block, used };
    } catch (error) {
      if (signal.aborted) throw signal.reason;
      node.down = true;
      node.used = false;
      failure = error;
    }
  }
  throw failure;
}

function outcome(answer, method) {
  if (answer?.error) {
    const said = String(answer.error.message ?? '').slice(0, 300);
    const reverted = answer.error.code === 3 || /revert|invalid opcode|out of gas|stack underflow|invalid jump/i.test(said);
    return { error: reverted ? 'revert' : 'rpc' };
  }
  const value = answer?.result;
  if (method === 'eth_getLogs') return Array.isArray(value) ? { value } : { error: 'rpc' };
  if (method === 'eth_getBlockByNumber') {
    const time = quantity(value?.timestamp);
    return time === null ? { error: 'rpc' } : { value: time };
  }
  if (method === 'eth_getTransactionByHash' || method === 'eth_getTransactionReceipt') return value === null || (typeof value === 'object' && !Array.isArray(value)) ? { value } : { error: 'rpc' };
  if (typeof value !== 'string' || !/^0x[0-9a-f]*$/i.test(value)) return { error: 'rpc' };
  return { value: value.toLowerCase() };
}

async function post(url, body, signal, until = Infinity) {
  const own = new AbortController();
  const stop = () => own.abort();
  signal.addEventListener('abort', stop, { once: true });
  if (signal.aborted) own.abort();
  const timer = setTimeout(stop, Math.max(0, Math.min(REQUEST_MS, until - Date.now())));
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      redirect: 'error',
      signal: own.signal,
    });
    if (response.status === 429) throw new ChainError('limit', 'The RPC is limiting requests. Wait a moment and retry.');
    if (!response.ok) throw new ChainError('server', `The RPC answered with an error (HTTP ${response.status}).`);
    const text = await readLimited(response);
    try {
      return JSON.parse(text);
    } catch {
      throw new ChainError('bad', 'The RPC address did not answer like an RPC.');
    }
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    if (error instanceof ChainError) throw error;
    throw new ChainError('offline', 'The RPC cannot be reached. It may be down, blocked by the network, or closed to browsers.');
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
}

async function readLimited(response) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new ChainError('bad', 'The RPC sent far more data than expected.');
    }
    text += decoder.decode(value, { stream: true });
  }
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, ms);
    signal.addEventListener('abort', stop, { once: true });
  });
}
