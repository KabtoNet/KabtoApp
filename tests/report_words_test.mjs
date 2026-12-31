// The words of the reports: node tests/report_words_test.mjs. Some thousand made up reports, always the same ones.
// 1. The English text is the one from before the words moved to report-words.js: GOLD was worked out with the code of that time.
//    With the app of then in a folder every report is compared by itself:  git archive cfcd3cc app | tar -x -C /tmp/old && KABTO_OLD=/tmp/old node tests/report_words_test.mjs
//    When an English sentence is changed on purpose, run it with that folder, look at what differs, then write the new number here.
// 2. Every sentence is used by one of them. 3. Every language says all of them and loses no number, name or address.
import { strict as a } from 'node:assert';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { LANGS } from '../app/js/words.js';
import { EN, inEnglish, over, reportIn, reportLanguage, sayer, writing } from '../app/js/report-words.js';
const GOLD = 'e30fff6a6d162ad655aab1e761e13d1e6a9a487141e258da16cfa44418cd70c8';
process.env.TZ = 'UTC'; const NOW = Date.UTC(2026, 11, 31, 15, 49); Date.now = () => NOW;
let n = 0; const ok = async (name, f) => { await f(); n++; console.log('ok   ', name); };

/* ---------- made up data ---------- */
let seed = 1; const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; }; // always the same row of numbers
const upTo = (k) => Math.floor(rnd() * k), one = (...l) => l[upTo(l.length)], maybe = (p) => rnd() < p, big = (digits) => BigInt(Array.from({ length: 1 + upTo(digits) }, () => upTo(10)).join('')), addr = () => `0x${Array.from({ length: 40 }, () => upTo(16).toString(16)).join('')}`;
const hex = (v, w = 64) => (v < 0n ? (1n << 256n) + v : v).toString(16).padStart(w, '0'), pad = (v) => `0x${hex(BigInt(v))}`, say = (s) => { const b = Buffer.from(s).toString('hex'); return `${pad(32)}${hex(BigInt(b.length / 2))}${b.padEnd(Math.ceil(b.length / 64) * 64 || 64, '0')}`; };
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef', APPROVAL = '0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925', ZERO = `0x${'0'.repeat(40)}`, DEAD = '0x000000000000000000000000000000000000dead';
const SLOT = ['0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc', '0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103', '0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50'];
const POWERS = ['40c10f19', 'a0712d68', '6a627842', '1249c58b', '449a52f8', '8456cb59', '3f4ba83a', '02329a29', 'f9f92be4', '404e5129', 'fe575a87', '69fe0e2d', '2e5bb6ff', 'c0324c77', '8cd09d50', '6db79437', '3659cfe6', '2f2ff15d'];
const NAMES = ['Gold', 'Kabto', 'Золото', '<b>x</b>', 'A\u202eB', '', 'A very long name of a token that goes on and on until it is cut somewhere', '金'], BROKEN = { code: -32000, message: 'busy' }, REVERT = { code: 3, message: 'execution reverted' };
function rpc(answer) {
  const f = ({ id, method, params }) => { const r = answer(method, ...params); return r?.error ? { jsonrpc: '2.0', id, error: r.error } : { jsonrpc: '2.0', id, result: r }; };
  globalThis.fetch = async (_, { body }) => { const q = JSON.parse(body); return new Response(JSON.stringify(Array.isArray(q) ? q.map(f) : f(q))); };
}
const code = (all) => `0x60${maybe(all ? 1 : .9) ? '63a9059cbb' : ''}${POWERS.filter(() => maybe(.3)).map((p) => `63${p}`).join('')}00`;
/** A chain with one token on it. Every answer is fixed before it is asked, so that two readers get the same. */
function aToken() {
  const mode = upTo(12); // 1: nothing stands out, 2: no answer about pools, 3: pools that do not say what they hold
  const T = addr(), impl = addr(), beacon = addr(), admin = addr(), owner = mode === 1 ? ZERO : one(addr(), addr(), ZERO), p = mode === 1 ? 0 : one(0, 0, 0, 1, 1, 2, 3, 4), bad = maybe(.35) ? .15 : 0, fails = new Map(), pools = new Map(), dec = mode === 1 ? 18 : one(0, 6, 18, 18, 18, 300, null), quoted = one(6, 18, null), supply = mode === 1 ? 10n ** 40n : one(big(30), big(30), 0n, null), block = 50_000 + upTo(9e6), old = maybe(.1) ? one(700, 9000, 300_000) : 0, moves = one(0, 3, 700), limit = one(100, 2500), held = [one(0n, big(20)), one(0n, big(24), big(33), null)];
  const codes = new Map([[T.toLowerCase(), p === 4 ? `0x363d3d373d3d3d363d73${impl.slice(2)}5af43d82803e903d91602b57fd5bf3` : mode === 1 ? '0x63a9059cbb00' : maybe(.04) ? '0x' : maybe(.03) ? `0xef0100${'5'.repeat(40)}` : code()], [impl, one(code(), code(), '0x')], [owner, one('0x', '0x6001')]]), name = mode === 1 ? 'Calm' : one(...NAMES), symbol = mode === 1 ? 'CLM' : one('GLD', 'KBT', '', 'Z'), cid = maybe(.03) ? '0x1' : '0xc4', rates = [one(big(18), 0n), one(0n, big(18))], noPool = one(1, .9, .6, 0), headTime = Math.floor(NOW / 1000) - old, per = one(1, 40, 4000), role = maybe(.5);
  const broke = (k) => { if (!fails.has(k)) fails.set(k, rnd() < bad); return fails.get(k); };
  return { T, set: () => rpc((m, x, y) => {
    if (m === 'eth_chainId') return cid; if (m === 'eth_blockNumber') return `0x${block.toString(16)}`;
    const d = x?.data ?? '', key = `${m}${JSON.stringify(x)}${y}`;
    if (m !== 'eth_getCode' && m !== 'eth_getLogs' && broke(key)) return { error: BROKEN };
    if (m === 'eth_getBlockByNumber') return { timestamp: `0x${(headTime - (block - Number(x)) * per).toString(16)}` };
    if (m === 'eth_getCode') return x === impl && broke(key) ? { error: BROKEN } : x === owner && broke(key) ? { error: BROKEN } : codes.get(x.toLowerCase()) ?? '0x';
    if (m === 'eth_getStorageAt') return pad(y === SLOT[0] && p === 1 ? impl : y === SLOT[1] && (p === 1 && role || p === 3) ? admin : y === SLOT[2] && p === 2 ? beacon : 0);
    if (m === 'eth_getLogs') { const from = Number(x.fromBlock), to = Number(x.toBlock); return bad && broke('logs') || to - from + 1 > limit ? { error: BROKEN } : Array.from({ length: moves }, (_, i) => ({ address: T, topics: [TRANSFER, pad(i % 5 ? owner : ZERO), pad(impl)], data: pad(5), blockNumber: x.toBlock })); }
    const to = x.to.toLowerCase();
    if (mode === 2 && /^0x(e6a43905|1698ee82)/.test(d) || mode === 3 && (pools.has(to) || to !== T.toLowerCase() && d.startsWith('0x70a08231') || to === T.toLowerCase() && pools.has(`0x${d.slice(34)}`))) return { error: BROKEN };
    if (pools.has(to)) { const q = pools.get(to); return d === '0x0902f1ac' ? (q.r ? `${pad(q.r[0])}${hex(q.r[1])}${hex(1n)}` : { error: REVERT }) : d === '0x18160ddd' ? pad(1000) : d.startsWith('0x70a08231') ? pad(d.endsWith('dead') ? 993 : 0) : d === '0x1a686502' ? pad(q.l) : { error: REVERT }; }
    if (/^0x(e6a43905|1698ee82)/.test(d)) { if (!fails.has(`p${d}`)) { const there = rnd() > noPool, q = there ? addr() : ZERO; fails.set(`p${d}`, q); if (there) pools.set(q, { r: maybe(.9) ? rates : null, l: one(0, 9) }); } return pad(fails.get(`p${d}`)); }
    if (d === '0x5c60da1b') return pad(impl);
    if (to !== T.toLowerCase()) return d === '0x313ce567' ? (quoted === null ? { error: REVERT } : pad(quoted)) : d.startsWith('0x70a08231') ? pad(rates[1]) : { error: REVERT };
    switch (d.slice(0, 10)) {
      case '0x06fdde03': return say(name); case '0x95d89b41': return say(symbol); case '0x313ce567': return dec === null ? { error: REVERT } : pad(dec); case '0x18160ddd': return supply === null ? { error: REVERT } : pad(supply);
      case '0x8da5cb5b': return codes.get(owner) === '0x6001' && role ? { error: REVERT } : pad(owner);
      case '0x70a08231': return d.endsWith('0'.repeat(40)) ? pad(held[0]) : d.endsWith('dead') ? (held[1] === null ? { error: REVERT } : pad(held[1])) : pad(rates[0]);
      default: return { error: REVERT };
    }
  }) };
}
function aTransaction() {
  const [ANN, BOB, T, APP, ODD] = Array.from({ length: 5 }, addr), H = `0x${hex(big(60) + 1n)}`, to = one(BOB, BOB, APP, null, 'seal'), k = one(0, 0, 1, 1, 2, 3, 16), log = (t, f, g, v, at = T) => ({ address: at, topics: [t, pad(f), pad(g)], data: v === null ? '0x' : pad(v) }), dec = one(6, 18, null), name = one('GOLD', 'GOLD', ''), state = upTo(12), okb = one(0n, big(20)), input = maybe(.4) ? '0x' : '0x1234';
  const logs = [...Array.from({ length: k }, () => log(TRANSFER, one(ANN, ANN, ZERO), one(BOB, BOB, DEAD), one(big(22), big(22), null), one(T, T, ODD))), ...Array.from({ length: one(0, 0, 1, 3) }, () => log(APPROVAL, ANN, APP, one(0n, big(20), (1n << 256n) - 1n), one(T, ODD))), ...Array.from({ length: one(0, 0, 1, 2) }, () => log(pad(7), 1, 2, 3))], held = upTo(3), sent = one(0, 1, 4200), made = maybe(.8) ? ODD : null;
  return { H, ANN, set: () => rpc((m, x) => {
    switch (m) {
      case 'eth_chainId': return '0xc4'; case 'eth_blockNumber': return '0x3b9aca'; case 'eth_getBalance': return `0x${okb.toString(16)}`; case 'eth_getTransactionCount': return state === 5 ? { error: BROKEN } : `0x${sent.toString(16)}`;
      case 'eth_getTransactionByHash': return state === 0 ? null : { from: ANN, to: to === 'seal' ? globalThis.SEAL : to, value: `0x${okb.toString(16)}`, input };
      case 'eth_getTransactionReceipt': return state === 1 ? { error: BROKEN } : state === 2 ? null : { status: state === 3 || state === 4 ? '0x0' : '0x1', blockNumber: '0x3b9a00', gasUsed: '0x5208', effectiveGasPrice: '0x3b9aca00', logs, contractAddress: to ? null : made };
      case 'eth_getBlockByNumber': return state === 6 ? { error: BROKEN } : { timestamp: '0x69000000' };
      case 'eth_getCode': return x === APP || x === T ? '0x6001' : x === ANN && state === 7 ? `0xef0100${'5'.repeat(40)}` : '0x';
      default: return x.data === '0x95d89b41' ? (x.to === ODD ? { error: REVERT } : say(name)) : x.data === '0x313ce567' ? (dec === null || x.to === ODD ? { error: REVERT } : pad(dec)) : pad(BigInt(parseInt(x.to.slice(2, 4), 16) % 3 < held ? 5_123_456 : 0));
    }
  }) };
}
const MINT = 'pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn';
const aCoin = () => Array.from({ length: one(0, 1, 1, 2, 5) }, () => ({ baseToken: { address: MINT, name: one('Pump', '', 'Two  words'), symbol: one('PUMP', '') }, dexId: one('pumpfun', 'pumpswap', 'raydium', 'orca', 'odd<i>', 'raydium'), priceUsd: one('0.0000072', '0.0036', '0.0037', '12.5', '4321', null), marketCap: one(7130, 9e8, 123.4, null), liquidity: maybe(.8) ? { usd: one(100, 25_000, 5e6, 0.5) } : undefined, volume: { h1: one(0, 12.34, 99999), h24: one(1, 1e6) },
  txns: maybe(.8) ? { h1: { buys: one(0, 1, 9), sells: one(0, 1, 400) }, h24: { buys: 1234, sells: one(1, 5000) } } : undefined, priceChange: maybe(.8) ? { h1: one(-45.678, 3, 0), h24: one(-2, 1234.56) } : undefined, pairCreatedAt: maybe(.9) ? NOW - one(5, 60_000, 6e6, 9e7, 9e9) : undefined, ...(maybe(.5) ? { info: { websites: [{ url: 'https://a.example' }, { url: 'x' }].slice(upTo(2)), socials: [{ url: 'https://x.com/a' }] } } : {}) }));
const KIND = ['burn', 'contract', 'pool', 'own', 'wallet', 'unknown'], many = () => one(0, 1, 2, 5, 21, 1234, 98765);
const someHolders = (complete = maybe(.85)) => (complete ? { complete, blocks: many(), block: 1 + upTo(1e7), transfers: many(), holders: many(), gone: many(), early: { all: many(), kept: many(), share: upTo(9000) * upTo(2) }, wrong: one(0, 0, 3), unread: one(0, 1, 4), unsure: one(0, 1, 7), contract: one(0, 499, 500, 6123), wallets: { n: one(0, 1, 10), share: one(0, 5, 4321) }, top: KIND.slice(upTo(4)).map((kind) => ({ address: addr(), kind, share: one(0, 7, 850) })) } : { complete, blocks: many(), transfers: many(), block: 7 });
const cash = () => one('', '25 WOKB', '1,234 WOKB and 3.5 USDT0', 'less than 0.000001 USDC.e', '0.123456 USDG and 12 WOKB and 9 USDT'), qty = () => one('5', '6,000', '0.004321', 'less than 0.000001');
const someFlows = () => { const row = () => ({ address: addr(), kind: one('wallet', 'contract', 'unknown'), left: one(null, '0', qty()), own: maybe(.2), aside: maybe(.3), amount: qty(), share: one(0, 4, 490, 2000, 5000, 9999), got: cash(), paid: cash() }); return maybe(.04) ? { hours: 1, none: true, block: 5 } : { hours: one(1, 6, 24), block: 9, pools: one(1, 3), buys: maybe(.1) ? 0 : many(), sells: maybe(.1) ? 0 : many(), loose: one(0, 1, 5), markets: one(0, 1, 2), buyers: many(), sellers: many(), in: cash(), out: cash(), top: { buyers: Array.from({ length: upTo(4) }, row), sellers: Array.from({ length: upTo(4) }, row) } }; };

/* ---------- all of it, told by one version of the app ---------- */
const plain = (r) => { if (!r) return r; const { say: _, ...x } = r; return { ...x, checks: x.checks.map(({ id, title, state, text }) => ({ id, title, state, text })), ...(x.facts ? { facts: x.facts.map((f) => f.slice(0, 2)) } : {}) }; };
async function tellAll(app, seen = () => {}) {
  const at = (f) => import(`${app}/js/${f}.js`), [C, X, S, H, F, T, { CONTRACT }] = await Promise.all(['chain', 'xlayer-read', 'coin', 'holders', 'flows', 'token-changes', 'seal'].map(at)); globalThis.SEAL = CONTRACT;
  const out = [], put = (what, v, ...more) => { out.push(JSON.stringify([what, v])); seen(what, v, ...more); }, get = async (what, f) => { try { const r = await f(); put(what, plain(r), r); return r; } catch (e) { if (e.name !== 'ChainError') throw e; put(what, `${e.kind}: ${e.message}`); return null; } };
  seed = 7; let before = null;
  for (let i = 0; i < 900; i++) {
    const t = aToken(); t.set(); const r = await get('token', () => C.readToken(t.T, i % 9 ? {} : { rpcUrl: 'https://rpc.example/key' })), h = one(null, someHolders()), f = one(null, someFlows());
    if (r) put('seal', F.reportWords(r, { holders: h, flows: f, tellHolders: H.tell }));
    if (r?.supply) { // the same token, some blocks before
      const o = JSON.parse(JSON.stringify(before?.supply && maybe(.8) ? before : r)); Object.assign(o, { address: r.address, block: r.block - 1 - upTo(3000), readAt: NOW - upTo(9e9) }); if (maybe(.15)) for (const k of ['rawSupply', 'rawBurned', 'owner', 'runs', 'pooled']) delete o[k]; if (maybe(.2)) o.decimals = r.decimals;
      const was = T.lastBefore([{ report: o, ...(maybe(.6) ? { holders: someHolders(true) } : {}) }], r), now = one(null, someHolders()); put('changes', T.tellChanges(was, r, now), was, r, now);
    }
    before = r ?? before;
  }
  for (let i = 0; i < 700; i++) { const t = aTransaction(); t.set(); const r = await get(i % 4 ? 'transaction' : 'wallet', () => (i % 4 ? X.readTransaction(t.H) : X.readWallet(t.ANN))); if (r) put('seal', F.reportWords(r)); }
  for (let i = 0; i < 700; i++) { const c = aCoin(); await get('coin', async () => S.coinReport(MINT, c, NOW)); }
  for (let i = 0; i < 700; i++) { const h = someHolders(), f = someFlows(); put('holders', H.tell(h), h); put('flows', F.tellFlows(f), f); }
  return out;
}
const HERE = new URL('../app', import.meta.url).href, dates = Date.prototype.toLocaleString;
const sameDates = async (f) => { Date.prototype.toLocaleString = function (l, how) { return `${this.toISOString()} ${l} ${JSON.stringify(how)}`; }; try { return await f(); } finally { Date.prototype.toLocaleString = dates; } }; // the words around a date depend on the version of Node

const made = [];
await ok('the English text is the one it was before', async () => {
  const now = await sameDates(() => tellAll(HERE, (...x) => made.push(x)));
  if (process.env.KABTO_OLD) { const old = await sameDates(() => tellAll(pathToFileURL(`${process.env.KABTO_OLD}/app`).href)); a.equal(now.length, old.length); now.forEach((t, i) => a.equal(t, old[i], `report ${i}`)); console.log(`      ${now.length} texts, each the same as in ${process.env.KABTO_OLD}, ${new Set(now).size} different ones`); }
  const sum = createHash('sha256').update(now.join('\n')).digest('hex'); a.equal(sum, GOLD, `the English text changed: ${sum}`);
});

const { tell } = await import('../app/js/holders.js'), { reportWords, tellFlows } = await import('../app/js/flows.js'), { tellChanges } = await import('../app/js/token-changes.js');
/** Every made up report, said by `say`: a list of texts, in the same order for each language. */
const saidBy = (say) => made.flatMap(([what, v, ...x]) => {
  if (typeof v === 'string' || !v) return [];
  if (what === 'holders') { const t = tell(x[0], say); return [t.line, ...t.facts, ...t.rows.flat(), t.foot ?? '']; }
  if (what === 'flows') { const t = tellFlows(x[0], say); return [t.line, ...t.facts, ...t.groups.flat(3), t.foot ?? '']; }
  if (what === 'changes') { const t = tellChanges(x[0], x[1], x[2], say); return [t.line, ...t.rows.flat(), ...t.facts, t.foot]; }
  const r = reportIn(say, x[0]); return [r.name ?? '', r.summary, ...r.checks.flatMap((c) => [c.title, c.text]), ...(r.facts ?? []).flat().map((y) => y ?? '')];
});
await ok('every sentence is in one of these reports', () => {
  const used = new Set(), all = (o, at = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? all(v, `${at}${k}.`) : [`${at}${k}`])); // sayer() asks for each way in the tree
  const watch = (o, at = '') => new Proxy(o, { get: (t, k) => { const v = t[k]; if (v && typeof v === 'object') return watch(v, `${at}${k}.`); used.add(`${at}${k}`); return v; } }); saidBy(sayer(watch(EN)));
  a.deepEqual(all(EN).filter((k) => !used.has(k) && !['locale', 'less', 'percent'].includes(k)), []);
});
await ok('the codes said in English are the text beside them', () => sameDates(() => { for (const [what, v, r] of made) if (r?.checks && what !== 'changes') { const t = reportIn(inEnglish, JSON.parse(JSON.stringify(r))); a.deepEqual(plain(t), JSON.parse(JSON.stringify(plain(r)))); } }));

// What must be in a sentence of any language: addresses, names in quotes, links, and the digits of every number.
const kept = (t) => { const s = String(t), names = s.match(/0x[0-9a-f]{40,64}|https?:\/\/[^\s,。、]+|[a-zA-Z]+\([a-z0-9,[\]]*\)|EIP-\d+|“[^”]*”/g) ?? []; return names.map((x) => (/^http/.test(x) ? x.replace(/\.$/, '') : x)); };
const digits = (t) => String(t).replace(/0x[0-9a-f]{40,64}|https?:\/\/\S+|\w+\([a-z0-9,[\]]*\)|EIP-\d+|ERC-20|v[23]\b|USDT0/g, ' ').replace(/(?<=\d)[.,\s\u00a0\u202f](?=\d)/g, '').match(/\d+/g)?.sort().join(' ') ?? '';
const english = saidBy(inEnglish);
for (const [id, name] of LANGS.slice(1)) await ok(`${name}: says every report, with every number and address`, async () => {
  const more = (await import(`../app/js/lang/reports/${id}.js`)).default, mine = saidBy(sayer({ ...more, ...writing(more) })); // without English below it: a missing sentence stops here
  a.equal(mine.length, english.length); const wrong = [];
  mine.forEach((t, i) => {
    const e = english[i], no = (why) => { wrong.push(`${why}: "${t}" for "${e}"`); };
    if (typeof t !== 'string' || /undefined|NaN|\[object|\bnull\b/.test(t) && !/undefined|NaN|\[object|\bnull\b/.test(e)) no('broken');
    for (const x of kept(e)) if (x !== '“no name”' && !t.includes(x) && !(x.startsWith('“') && t.includes(x.slice(1, -1)))) no(`lost ${x}`);
    if (!/202[56]/.test(e) && digits(t) !== digits(e)) no('other numbers'); // a date is written with other digits
    if (t === e && !/^A very long/.test(e) && /[a-z]{3,} [a-z]{3,} [a-z]{3,}/.test(e)) no('still English');
  });
  const few = new Map(wrong.map((x) => [x.replace(/0x[0-9a-f]+|\d/g, '').slice(0, 60), x])); a.equal(wrong.length, 0, `${wrong.length} wrong, such as\n${[...few.values()].slice(0, 12).join('\n')}`);
});

await ok('an old report has only text, and is shown as it was saved', async () => {
  const say = await reportLanguage('fr'), old = { address: ZERO, summary: 'A summary of then.', name: 'Wallet', kind: 'wallet', facts: [['OKB', '3'], ['Block', null]], checks: [{ id: 'mint', title: 'Minting', state: 'note', text: 'A sentence of then.' }] };
  a.deepEqual(reportIn(say, old), old);
});
await ok('a code that is not known, or a damaged one, gives the text that was saved', async () => {
  const say = await reportLanguage('fr'), c = (say_) => ({ id: 'mint', title: 'Minting', state: 'note', text: 'Saved.', say: say_ });
  for (const x of [['titles.mint', ['power.from2030', 1]], ['titles.nothing', ['power.limit']], ['constructor', ['toString']], ['titles.mint', ['__proto__.x']], ['titles.mint', ['power']], ['titles.mint', null], ['titles.mint', ['coin.unknown'], [[[]]]], [null], [], [7]]) { const [r] = reportIn(say, { summary: 'S', say: [x], checks: [c(x)] }).checks; a.deepEqual([typeof r.title, r.text], ['string', 'Saved.'], JSON.stringify(x)); }
  a.equal(reportIn(say, { summary: 'S', say: 'x', checks: [] }).summary, 'S');
});
await ok('a language that lacks a sentence, or breaks in one, says it in English', () => {
  const t = over(EN, { glue: ' ', tx: { ok: 'Oui.', much: () => { throw 1; }, more: 'no function' }, titles: null }), s = sayer(t); a.equal(s(['tx.ok']), 'Oui.'); a.equal(s(['tx.failed']), 'It failed.'); a.equal(s(['tx.much', '1', 'X']), '1 of X'); a.equal(s(['tx.more', 1]), '1 more transfer not shown.'); a.equal(s(['titles.mint']), 'Minting');
});
await ok('what is sealed is English and has no codes in it', () => { const r = made.find(([w, v]) => w === 'token' && v.supply)[2], t = reportWords(r); a.ok(t.includes(r.summary)); a.equal(t, reportWords(plain(r))); });
console.log(`${n} tests passed`);
