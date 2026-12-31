// report-words.js: every sentence of a report about a token, a transaction, a wallet or a coin. Loaded only with a report.
// The readers (chain.js, xlayer-read.js, coin.js) save codes: ['owner.is', '0x…'] is a sentence with something in it, and what is in it
// can be a code too. EN makes the English text that is kept beside them, for a model, for Seal and for an older Kabto. On the screen the
// codes are said in the language of the person, with the words of lang/reports/. A report without codes is shown as it was saved.
const num = (n) => n.toLocaleString('en-US'), plural = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
const last = (n) => (n === 1 ? 'the last hour' : `the last ${n} hours`), cost = (c) => (c ? ` for about ${c}` : ''), by = (b) => (b ? ` (${b})` : '');

export const EN = {
  // How numbers and dates are written. A language gives only these three, writing() makes n, day and date from them.
  locale: 'en-GB', percent: '%', less: (n) => `less than ${n}`,
  n: (n) => n, day: (ms) => new Date(ms).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }), date: (ms) => new Date(ms).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'medium' }),
  glue: ' ', // between two sentences
  under: (n) => `under ${n}`, about: (time) => `about ${time}`,
  seconds: (n) => plural(n, 'second'), minutes: (n) => plural(n, 'minute'), hours: (n) => plural(n, 'hour'), days: (n) => plural(n, 'day'),
  unit: (n, name) => `${n} ${name}`, usd: (n) => `$${n}`, tokens: (n) => `${n} tokens`, base: (n) => `${n} base units`, baseOf: (n, name) => `${n} base units of ${name}`, quote: (name) => `“${name}”`,
  list: (...all) => all.join(', '), listMore: (n, ...all) => `${all.join(', ')} and ${n} more`, semis: (...all) => all.join('; '), ands: (...all) => all.join(' and '),
  and: (...all) => (all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0]), or: (...all) => `${all.slice(0, -1).join(', ')} or ${all.at(-1)}`,
  names: { tx: 'Transaction', wallet: 'Wallet' },
  titles: {
    network: 'Network', code: 'Contract', label: 'Name and symbol', supply: 'Supply', owner: 'Owner', proxy: 'Upgradeable code', mint: 'Minting', pause: 'Pause or trading switch', blacklist: 'Blacklist', tax: 'Tax or fee changes', burned: 'Burn addresses',
    transfers: 'Recent transfers', holders: 'Holders', liquidity: 'Liquidity', lock: 'Liquidity lock', runs: 'Code', name: 'Name', marks: 'Marks',
    tx: 'Transaction', state: 'State', called: 'What it called', did: 'What it did', burnt: 'Burned', made: 'Made', moved: 'Moved', more: 'More', allow: 'Permission', notes: 'Other notes', wallet: 'Wallet', others: 'Other tokens',
    market: 'Market', stage: 'Pump.fun', age: 'Age', pool: 'Money in the pools', h1: 'Last hour', h24: 'Last 24 hours', links: 'Links', odd: 'Odd prices', people: 'Holders, makers and callouts',
  },
  facts: { from: 'From', to: 'To', sent: 'OKB sent', fee: 'Network fee', when: 'When', block: 'Block', count: 'Transactions sent', price: 'Price', value: 'Market value', pools: 'In the pools', traded: 'Traded in 24 hours' },
  sum: {
    flags: (n, all, list) => `${n} of ${all} checks ${n === 1 ? 'needs' : 'need'} a closer look: ${list}.`,
    clean: (all) => `None of the ${all} checks was flagged, which does not make the token safe.`,
    unknown: (n, list) => `No answer for ${n}: ${list}.`,
  },

  /* a token, chain.js */
  net: {
    other: (is, want) => `This RPC serves chain ${is}, not X Layer (${want}), so nothing else was read.`,
    otherLimit: 'This says nothing about the token. Check the RPC address in Settings.',
    via: (hosts) => `through ${hosts}`, own: 'through the RPC address in Settings',
    old: (chain, block, via, age) => `X Layer, chain ${chain}, block ${block} ${via}. That block is ${age} old: the RPC may be stuck, or the clock of this device is wrong.`,
    ok: (chain, block, via) => `X Layer, chain ${chain}, everything read at block ${block} ${via}.`,
    limit: 'This trusts the RPC: its answers were not compared with an independent source.',
  },
  code: {
    none: 'There is no contract at this address on X Layer.', noneLimit: 'This does not say what it is: it may be a wallet, or a token on another chain.',
    wallet: 'This is a wallet that delegates to a contract (EIP-7702), not a token contract.', walletLimit: 'This does not say who owns the wallet.',
    is: (bytes) => `There is contract code at this address (${num(bytes)} bytes).`, limit: 'This does not say what the code does, or that anyone reviewed it.',
  },
  label: {
    dirty: 'The name or symbol held hidden, control or excess characters. They were removed or cut here. This is sometimes used to imitate another token.',
    unread: 'The RPC did not return the name or the symbol.',
    none: 'The contract does not give a readable name and symbol. It may not be a token.',
    odd: 'The contract chose this name and symbol itself. They use characters outside basic Latin, and some of those look like Latin letters.',
    own: 'The contract chose this name and symbol itself, and other tokens can use the same ones.',
    limit: 'A name does not prove who made the token: compare the address with the project\'s official source.',
  },
  supply: {
    unread: 'The RPC did not return the total supply.',
    odd: 'totalSupply() gives no usable answer, so this does not behave like a standard ERC-20 token.',
    unreadUnits: (n) => `The contract reports ${n} base units, but the RPC did not return the decimals, so the number of whole tokens is not known.`,
    noUnits: (n) => `The contract reports ${n} base units, but the contract gives no usable decimals, so the number of whole tokens is not known.`,
    zero: 'The contract reports a total supply of zero.',
    is: (n, decimals) => `The contract itself reports ${n} tokens, with ${decimals} decimals.`,
    limit: 'This does not say who holds the tokens, or whether the figure can change.',
  },
  owner: {
    is: (address) => `The owner is ${address}.`,
    unsaid: 'The RPC did not say whether it is a wallet or a contract.',
    wallet: 'It is a wallet: whoever holds its key has the owner\'s powers.',
    contract: 'It is a contract. It may be a multisig or a timelock; this was not checked.',
    roles: 'The bytecode also suggests separate roles, which can hold powers of their own.',
    limit: 'This does not show who is behind the address, or everything it can do.',
    zero: 'The contract reports the zero address as owner, so ownership looks given up. Other roles or a proxy admin can still hold powers.',
    unread: 'The RPC did not return the owner.', silent: 'The contract does not answer owner() or getOwner().',
    limitNone: 'This does not prove that nobody controls the token.',
  },
  proxy: {
    unread: 'The RPC did not return the proxy slots, so it is not known whether the code can be replaced.',
    odd: 'No proxy was found, but the usual transfer function was not found in the bytecode either. It may forward to other code in a way not recognised here.',
    none: 'No proxy was found.',
    empty: (address) => `This is a proxy that points to ${address}, where there is no code. It may not work at all.`,
    minimal: (address) => `This is a minimal proxy (EIP-1167). It always runs the code at ${address}, and its own target cannot be changed. That code was not checked for a further proxy.`,
    lost: (admin) => `A proxy admin is set (${admin}), but no implementation was found. The code may be replaceable.`,
    beacon: (beacon, now) => `This is a beacon proxy (EIP-1967). The beacon ${beacon} chooses the code${now ? `, now ${now}` : ''}. Whoever controls the beacon may be able to replace it.`,
    is: (address) => `This is a proxy (EIP-1967) that runs the code at ${address}.`,
    noAdmin: 'No proxy admin is set, and who can upgrade it is not known.',
    admin: (address) => `The proxy admin is ${address}. It can probably replace the code, and with it every rule of the token.`,
    upgrade: 'The code behind it suggests an upgrade function, so the rules of the token may be replaceable.',
    behind: 'The code behind it could not be read.',
    limit: 'This does not show whether an upgrade is planned, or what it would change.',
    limitNone: 'This does not prove that the code is fixed: only EIP-1967 and EIP-1167 proxies are recognised.',
  },
  power: {
    unread: 'Not known: the code behind the proxy could not be read.', elsewhere: 'Not known: the token\'s real code may be somewhere else.',
    behind: 'The code behind the proxy', code: 'The bytecode', // the beginning of the next two
    has: (where, what, names) => `${where} suggests ${what}: ${names}.`,
    none: (where, n) => `${where} shows none of the ${n} usual functions looked for.`,
    mint: 'new tokens can be created', pause: 'transfers or trading can be switched on or off', blacklist: 'chosen addresses can be blocked', tax: 'the fee on transfers can be changed',
    hint: 'This is a hint, not proof. It does not show who can call it, or within what limits.',
    limit: 'This does not prove the power is absent.', named: 'It can exist under another name.',
  },
  burned: {
    unread: 'The balances of the burn addresses could not be read.',
    none: 'No tokens were found at the zero address and 0x…dead.',
    odd: 'The contract reports more tokens at the zero address and 0x…dead than its total supply. Its figures do not add up.',
    is: (much, part) => `${much} at the zero address and 0x…dead${part ? `, ${part} of the reported supply` : ''}.`,
    half: 'Only one of the two addresses gave an answer.',
    limit: 'This does not count tokens burned by lowering the supply, and the balances are the contract\'s own figures.',
  },
  transfers: {
    unread: 'The RPC did not return the transfer events of the latest blocks.',
    none: (blocks, time) => `No transfers seen in the last ${plural(blocks, 'block')}${by(time)}. Older ones were not looked for.`,
    seen: (n, blocks, time) => `${plural(n, 'transfer')} seen in the last ${plural(blocks, 'block')}${by(time)}.`,
    minted: (n) => `${num(n)} of them came from the zero address, which usually means newly created tokens.`,
    limit: 'This is not a number of holders or of people, and a contract can write transfers that never happened.',
  },
  holders: {
    later: 'Not checked yet. A public RPC has no list of holders. Who holds it, under this report, adds up every transfer of a young token.',
    limit: 'Until then, this report cannot say whether a few wallets hold most of the supply.',
  },
  liquidity: {
    silent: 'Uniswap v2 and v3 did not answer, so it is not known whether pools exist.',
    none: (against, n, all) => `No pool against ${against} was found on Uniswap v2 or v3${n ? `, but ${n} of ${all} lookups had no answer` : ''}. The token may trade elsewhere, or nowhere.`,
    unread: (n) => `${plural(n, 'pool')} found on Uniswap v2 and v3, but what they hold could not be read.`,
    holds: (n, what) => `${plural(n, 'pool')} read on Uniswap v2 and v3, holding ${what}.`,
    mine: (much) => `${much} of this token by its own count`,
    idle: 'None has liquidity in use at the current price.',
    used: (n) => `${n} of them ${n === 1 ? 'has' : 'have'} liquidity in use at the current price.`,
    more: (n) => `${n} more were found but not read.`,
    gaps: (n, all) => `${n} of ${all} lookups had no answer.`,
    limit: 'This does not show the price, that you could sell, or that the liquidity will stay. Other exchanges were not checked.',
  },
  lock: {
    none: 'Not checked. No Uniswap v2 pool in use could be read, and v3 positions do not show in a plain RPC read.',
    part: (part, quote) => `${part} of the pool against ${quote}`,
    is: (parts) => `Pool shares sent to burn addresses, which nobody is known to control, on Uniswap v2: ${parts}.`,
    v3: 'The v3 pools were not checked for this.',
    limit: 'This does not prove that liquidity is locked or free: locker contracts are not recognised here. Ask for the lock address and its end date.',
  },

  /* a transaction or a wallet, xlayer-read.js */
  tx: {
    unknown: 'X Layer does not know this transaction.', unknownWhy: 'It may be on another chain, or it was never sent.',
    unsaid: 'The RPC did not say how it ended.', found: 'It was found, but not how it ended.',
    notYet: 'It is not in a block yet.', waits: 'It is waiting for its place in a block.',
    ok: 'It went through.', failed: 'It failed.', failedWhy: 'What it wanted to do did not happen, but the network fee was paid.',
    newOne: 'A new contract', someAmount: 'an unknown amount', much: (n, token) => `${n} of ${token}`,
    seal: 'The contract of Kabto Seal: this puts a seal on record, or ends a key.', sealOnly: 'The contract of Kabto Seal.',
    made: (at) => `It put a new contract on the chain${at ? `, at ${at}` : ''}.`,
    plain: (okb) => `It sent ${okb} from one wallet to another.`, nothing: 'It sent nothing to a wallet.',
    message: 'It sent a message to a wallet. A wallet does nothing with it.',
    contract: (at) => `The contract at ${at}. Its name is not known here.`,
    burnt: (much, from) => `${much}, from ${from}. Nobody can use it again.`, minted: (much, to) => `${much}, new, for ${to}.`, moved: (much, from, to) => `${much}, from ${from} to ${to}.`,
    more: (n) => `${plural(n, 'more transfer')} not shown.`,
    mayNot: (who, token) => `${who} may no longer take ${token} from this wallet.`,
    mayAll: (who, token, from) => `${who} may now take every ${token}, now and later, from ${from}.`, tokenOf: (at) => `token of ${at}`,
    may: (who, much, from) => `${who} may now take ${much} from ${from}.`,
    takeBack: 'Take it back when you do not need it any more.',
    notes: (n) => `${plural(n, 'other note')} from contracts, not read here.`,
    movedOne: (much) => `It moved ${much}.`, movedMany: (n) => `It moved tokens ${n} times.`, sent: (okb) => `It sent ${okb}.`,
    names: 'Names of tokens come from their makers and prove nothing.',
  },
  wallet: {
    is: 'There is no contract at this address, so it is a wallet, or an address nobody has used yet.', helped: 'A wallet that lets a contract act for it (EIP-7702).',
    others: 'Only OKB and the usual money tokens are read here. The wallet may hold others.', owner: 'Nobody can see from the address whose wallet it is.',
    sum: (okb, more) => `A wallet with ${okb}${more ? ` and ${more}` : ''}.`,
  },

  /* a coin on Solana, coin.js */
  coin: {
    unknown: 'unknown', notTold: 'Not told',
    noMarket: 'DEX Screener knows no market for this address on Solana. It may be a wallet, a coin nobody traded yet, or an address on another chain.', noMarketSum: 'No market found for this address.',
    name: (name, symbol) => `It calls itself ${name ?? 'nothing'}${by(symbol)}.`, anyName: 'Anyone can take any name. Compare the address with the one that the project itself shows.',
    curve: 'It is still on the price curve of Pump.fun. Many coins never leave it.',
    swap: 'It trades on PumpSwap, the exchange of Pump.fun. A coin made on Pump.fun goes there when its price curve is full.',
    elsewhere: (places) => `No market on Pump.fun or PumpSwap was found. It trades on ${places}.`,
    noAge: 'The start of its first market is not known.', age: (time) => `Its first market is ${time} old.`,
    young: 'Most new coins lose nearly all of their value in the first days.', older: 'Being older does not make it safe.',
    noPool: 'The service does not tell how much is in the pools. On a price curve that is normal.',
    pool: (much, n, part) => `${much} in ${plural(n, 'pool')}, both sides together${part ? `, ${part} of the market value` : ''}.`,
    thin: 'That is little: a few sales can push the price down hard, and large holders cannot all sell at this price.',
    deep: 'The market value is a price times a number, not money that is there.', taken: 'Whether it can be taken out was not checked.',
    quietH1: 'No trades in the last hour.', quietH24: 'No trades in the last 24 hours.',
    trades: (buys, sells, much) => `${plural(buys, 'buy')} and ${plural(sells, 'sale')}, ${much} traded.`,
    up: (part) => `The price went up ${part}.`, down: (part) => `The price went down ${part}.`,
    bots: 'One person or a bot can make many trades, so this is not a number of people.',
    links: (sites) => `Its page on DEX Screener names ${sites}. The makers of a coin write this themselves.`, noLinks: 'No website and no social account is given.',
    odd: (n) => `${plural(n, 'pool')} showed a price far from the others and ${n === 1 ? 'was' : 'were'} left out.`,
    people: 'Not checked: who made it, who holds most of it, the best traders and the callouts. No free source gives this to a web page, so Kabto does not guess.',
    flags: (n, all, list) => `${n} of ${all} checks need a closer look: ${list}.`, clean: (all) => `${all} checks were read and none stands out. That does not make it safe.`,
    source: 'Read from DEX Screener.',
  },

  /* who holds it, holders.js */
  hold: {
    short: (n, blocks) => `Kabto read ${plural(n, 'transfer')} in the last ${plural(blocks, 'block')} and did not reach the first one. This token is too old or too busy to add up here, so there is no list: half a list would be wrong.`,
    line: (n, block, moves) => `${plural(n, 'address', 'addresses')} hold it at block ${num(block)}, added up from all ${plural(moves, 'transfer')} since the first token.`,
    top: (n, part) => `The ${n === 1 ? 'largest wallet holds' : `${n} largest wallets hold`} ${part} of the supply. Contracts and burned tokens are not in this number.`,
    gone: (n) => `${plural(n, 'address', 'addresses')} had tokens and moved all of them out.`,
    early: (n, blocks, kept, part) => `${plural(n, 'address', 'addresses')} got tokens in the first ${blocks} blocks. ${kept} still hold some, ${part} together.`,
    contract: (part) => `The largest contract that is not a pool holds ${part}. It can be a launchpad, a lock or the smart wallet of one person: that is not known here.`,
    unsure: (n) => `${plural(n, 'large address', 'large addresses')} could not be checked, so the largest wallets can hold more than this.`,
    wrong: (n) => `Careful: for ${n} of the largest, the balance that the contract reports differs from its own transfers. Do not trust the list.`,
    unread: (n) => `${n} balances could not be compared with the contract.`,
    kind: { burn: 'Burned', contract: 'Contract', pool: 'Pool', own: 'The token itself', wallet: 'Wallet', unknown: 'Not checked' },
    foot: 'An address is not a person: one person can have many. A contract can be a launchpad, a lock or a smart wallet; which one was not checked. Routers and launchpads that passed tokens on are counted among those that moved them out. Moving tokens out can be a sale or a gift.',
  },

  /* who buys and who sells, flows.js */
  flow: {
    noPool: 'There is no pool of this token on Uniswap v2 or v3 against the usual money tokens. It may still be on the curve of its launchpad, which is not read here.',
    quiet: (hours, pools) => `Nobody bought or sold it in ${pools === 1 ? 'its pool' : 'its pools'} in ${last(hours)}.`,
    line: (hours, buys, paid, sells, got) => `In ${last(hours)}: ${plural(buys, 'purchase')} for ${paid || 'nothing'}, and ${plural(sells, 'sale')} for ${got || 'nothing'}.`,
    ended: (more, less) => `${plural(more, 'address', 'addresses')} ended with more than before, ${num(less)} with less.`,
    half: (part) => `One wallet made more than half of the selling: the largest made ${part}.`,
    large: (part) => `One wallet made a large part of the selling: the largest made ${part}.`,
    small: (part) => `No single wallet made a large part of the selling: the largest made ${part}.`,
    contract: (part) => `A contract made ${part} of the selling. It can be a smart wallet of one person, a bot or a router for many: that is not known here.`,
    unchecked: (part) => `An address that could not be checked made ${part} of the selling. It can be a wallet or a contract: that is not known here.`,
    loose: (n) => `${plural(n, 'trade')} went together with adding or taking out liquidity, so no address is named for ${n === 1 ? 'it' : 'them'}.`,
    markets: (n) => `${plural(n, 'other pool')} of this token took part and ${n === 1 ? 'is' : 'are'} not read here. Tokens that moved between pools are left out of the lists.`,
    isOwn: 'The token itself, often its tax.', isContract: 'Contract.', isUnknown: 'Not checked.',
    aside: (much) => `Got ${much} out of what others bought, often a tax or a fee.`,
    sold: (much, got) => `Sold ${much}${cost(got)}.`, bought: (much, paid) => `Bought ${much}${cost(paid)}.`,
    none: 'Holds none now.', left: (much) => `Holds ${much} now.`,
    sellers: 'Sold the most', buyers: 'Bought the most',
    foot: 'An address is not a person: one person can have many. A contract can be a router, a bot, a smart wallet or the tax of the token itself. Only Uniswap v2 and v3 are read, and transfers without a trade are left out.',
  },

  /* what is different since the last report, token-changes.js */
  change: {
    up: (part) => `up ${part}`, down: (part) => `down ${part}`, zero: 'the zero address, so given up', // inside the next ones
    supply: (was, is, how) => `It was ${was} and is ${is}${by(how)}.`,
    owner: (was, is) => `It was ${was}. Now it is ${is}.`,
    runs: (is, was) => `It runs other code now: ${is} instead of ${was}. Every rule of the token can be another one.`,
    burned: (was, is, how) => `They held ${was} and hold ${is}${by(how)}.`,
    no: (quote) => `no ${quote}`, pool: (was, is, how) => `${was} before, ${is} now${by(how)}`,
    pools: (all) => `${all}. Trades move this too, so less does not have to mean that somebody took it out.`,
    name: (name, symbol) => `It called itself “${name ?? 'no name'}” (${symbol ?? 'no symbol'}) before.`,
    marked: (list) => `Marked now and not before: ${list}.`, late: (list) => `Marked now, not known before: ${list}.`, unmarked: (list) => `Marked before and not now: ${list}.`, lost: (list) => `No answer this time: ${list}.`,
    holders: (was, block, is) => `${num(was)} addresses held it at block ${num(block)}, ${num(is)} do now.`,
    share: (was, is) => `The largest wallets held ${was} of the supply and hold ${is}. They need not be the same wallets.`,
    line: (day, was, is) => `Your last report was read on ${day}, at block ${num(was)}. This one is from block ${num(is)}.`, nothing: 'Nothing that could be compared is different.',
    same: (list) => `The same: ${list}.`, gaps: (list) => `Not compared, because one of the two reports does not have it: ${list}.`, press: 'Press Who holds it to compare the holders.',
    foot: 'Only these two blocks were compared. Between them something can have changed and changed back. Kabto reads a token when you ask and does not watch it. Not advice.',
  },
};

/** say(code) -> the sentence. Anything that is not a list is said as it is: a name, an address, a number inside a sentence. */
export function sayer(all) {
  const say = (code) => {
    if (!Array.isArray(code)) return code;
    const [key, ...more] = code, found = String(key).split('.').reduce((o, k) => (o && typeof o === 'object' && Object.hasOwn(o, k) ? o[k] : undefined), all);
    const text = typeof found === 'function' ? found(...more.map(say)) : found;
    if (typeof text !== 'string') throw new TypeError(`no words for ${key}`); // a report from a newer Kabto, or a damaged one
    return text;
  };
  return say;
}
export const inEnglish = sayer(EN);
/** Several sentences after each other. */
export const together = (say, codes) => codes.map((c) => { const t = say(c); if (typeof t !== 'string') throw new TypeError('no sentence'); return t; }).join(say(['glue']));

/** Puts the English words beside the codes of a report that was just read. */
export function written(r) {
  r.summary = together(inEnglish, r.say);
  r.checks = r.checks.map(({ id, state, say: [title, ...text] }) => ({ id, title: inEnglish([title]), state, text: together(inEnglish, text), say: [title, ...text] }));
  if (r.facts) r.facts = r.facts.map(([name, value, say]) => (say ? [name ?? inEnglish(say[0]), value ?? (say[1] ? inEnglish(say[1]) : null), say] : [name, value]));
  return r;
}

/** The same report in another language, to be shown. What has no codes, or one that is not known here, stays as it was saved. */
export function reportIn(say, r) {
  const or = (f, old) => { try { return f(); } catch { return old; } }, coded = Array.isArray(r.say) && r.say.length > 0;
  return {
    ...r, name: coded && r.kind ? or(() => say([`names.${r.kind}`]), r.name) : r.name, summary: coded ? or(() => together(say, r.say), r.summary) : r.summary,
    checks: r.checks.map((c) => (Array.isArray(c.say) ? or(() => ({ ...c, title: say([c.say[0]]), text: together(say, c.say.slice(1)) }), c) : c)),
    ...(r.facts ? { facts: r.facts.map(([name, value, code]) => (Array.isArray(code) ? or(() => [code[0] ? say(code[0]) : name, code[1] ? say(code[1]) : value], [name, value]) : [name, value])) } : {}),
  };
}

/** The words of EN with those of a language over them. What is missing there, or breaks, stays English. */
export function over(all, more) {
  return Object.fromEntries(Object.entries(all).map(([k, old]) => {
    const v = more?.[k];
    if (typeof v !== typeof old) return [k, old];
    if (typeof old === 'object') return [k, over(old, v)];
    return [k, typeof old === 'function' ? (...a) => { try { return v(...a) ?? old(...a); } catch { return old(...a); } } : v];
  }));
}
/** How a language writes the numbers that EN writes as 1,234.5 or 12.34% or "less than 0.01%", and dates. */
export function writing({ locale, less = EN.less, percent = '%' }) {
  const part = (type) => new Intl.NumberFormat(locale).formatToParts(-1234567.5).find((p) => p.type === type)?.value, group = part('group') ?? '', point = part('decimal') ?? '.';
  const one = (t) => t.replace(/[.,%]/g, (c) => (c === ',' ? group : c === '.' ? point : percent));
  const when = (how) => (ms) => new Date(ms).toLocaleString(locale, how);
  return { n: (n) => (/^less than /.test(n) ? less(one(n.slice(10))) : one(n)), day: when({ dateStyle: 'medium', timeStyle: 'short' }), date: when({ dateStyle: 'long', timeStyle: 'medium' }) };
}
/** say() in one of the languages of LANGS. */
export async function reportLanguage(id) {
  if (id === 'en') return inEnglish;
  const more = (await import(`./lang/reports/${id}.js`)).default;
  return sayer(over(EN, { ...more, ...writing(more) }));
}
