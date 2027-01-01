// xlayer.js: the page xlayer.html. It asks X Layer the questions a judge or a careful user would ask, with keys made on the spot,
// and it can put the contract on the chain: anyone may, it has no owner and always gets the same address.
import { CHAIN } from './chain.js';
import * as S from './seal.js';
import { work } from './maker.js';
import { recordList } from './records.js';
import { landed, send, wallet } from './wallet.js';
import { W } from './words.js';
import { $, button, el } from './ui.js';
import { shell } from './shell.js';
shell('seal'); // the sidebar of the app around this page

const T = W.xlayer;
const CHAINS = { 196: CHAIN, 1952: { id: 1952, name: 'X Layer testnet', rpcUrls: ['https://testrpc.xlayer.tech/terigon', 'https://xlayertestrpc.okx.com/terigon'], explorer: 'https://www.okx.com/web3/explorer/xlayer-test' } };
const chain = CHAINS[new URLSearchParams(location.search).get('chain')] ?? CHAIN;
const page = $('xlayer'), list = el('dl', { className: 'seal-facts' });
const row = (label) => { const dd = el('dd', { textContent: T.asking }), i = el('i', { className: 'state wait', ariaHidden: 'true' }); list.append(el('div', { className: 'fact' }, el('dt', { textContent: label }), dd, i)); return (said, state) => { dd.replaceChildren(said); i.className = `state ${state}`; }; };
const why = (e) => (e?.kind === 'missing' ? T.missing : e?.kind === 'offline' ? T.offline : `${T.other} ${e?.detail ?? e?.message ?? ''}`);

const mark = (e) => (e?.kind === 'offline' ? 'none' : 'bad'); // no answer is not a no

const records = recordList(chain), deploy = el('section', { className: 'part', hidden: true });
page.append(el('section', { className: 'part' }, el('h2', { textContent: chain.name }), el('p', { className: 'part-line', textContent: T.kinds }), el('p', { className: 'part-line', textContent: T.line }), list, el('div', { className: 'get-row' }, button(T.again, () => ask(), 'btn'))), deploy, records.box,
  el('section', { className: 'part' }, el('h2', { textContent: T.selfTitle }), el('p', { className: 'part-line', textContent: T.self }), el('pre', { className: 'text code', tabIndex: 0, textContent: T.steps(S.CONTRACT, S.ML_DSA, S.SLH_DSA) })),
  el('section', { className: 'part' }, el('h2', { textContent: T.links }), el('p', { className: 'part-line', textContent: W.seal.why }), el('div', { className: 'get-row' }, el('a', { href: 'check.html', textContent: W.seal.checkTitle }), el('a', { href: './#v=seal', textContent: T.seal }), el('a', { href: '../docs/seal.html', textContent: T.docs }))));

let code = null;
async function ask() {
  list.replaceChildren(); deploy.hidden = true;
  const block = row(T.block), one = row('ML-DSA-65'), oneBad = row(T.bad), two = row('SLH-DSA-SHA2-128s'), there = row(T.contract), count = row(T.address);
  count(el('a', { href: `${chain.explorer}/address/${S.CONTRACT}`, target: '_blank', rel: 'noopener noreferrer', textContent: S.CONTRACT }), 'none'); for (const r of [one, oneBad, two]) r(T.signing, 'wait');
  S.ask('eth_blockNumber', [], chain.rpcUrls).then((n) => block(`${Number(n).toLocaleString('en')}`, 'ok')).catch((e) => block(why(e), mark(e)));
  const message = crypto.getRandomValues(new Uint8Array(32)), k = await work('make');
  const [a, b] = await Promise.all([work('sign', { one: k.one, message }), work('end', { two: k.two, message })]);
  const good = S.join(k.key, a.signature, message), changed = good.slice(); changed[changed.length - 1] ^= 1;
  for (const r of [one, oneBad, two]) r(T.asking, 'wait');
  await Promise.all([
    S.builtIn(S.ML_DSA, good, chain.rpcUrls).then((y) => one(y ? T.yes : T.no, y ? 'ok' : 'bad')).catch((e) => one(why(e), mark(e))),
    S.builtIn(S.ML_DSA, changed, chain.rpcUrls).then((y) => oneBad(y ? T.badTaken : T.badFound, y ? 'bad' : 'ok')).catch((e) => oneBad(why(e), mark(e))),
    S.builtIn(S.SLH_DSA, S.join(k.backup, message, b.signature), chain.rpcUrls).then((y) => two(y ? T.yes : T.no, y ? 'ok' : 'bad')).catch((e) => two(why(e), mark(e))),
    (async () => {
      code ??= await (await fetch('seal-contract.json')).json();
      const now = await S.ask('eth_getCode', [S.CONTRACT, 'latest'], chain.rpcUrls);
      records.ask(now === code.deployed);
      if (now === code.deployed) there(T.same, 'ok'); else if (now === '0x') { there(T.notThere, 'none'); drawDeploy(); } else there(T.different, 'bad');
    })().catch((e) => { there(why(e), mark(e)); records.failed(); }),
  ]);
}

function drawDeploy() {
  const said = el('p', { className: 'where' }), go = button(T.put, async () => {
    go.disabled = true;
    try {
      if (await S.ask('eth_getCode', [S.PROXY, 'latest'], chain.rpcUrls) === '0x') { said.textContent = T.noProxy; return; }
      const provider = await wallet(go, T.which);
      if (!provider) { said.textContent = W.seal.noWallet; return; }
      said.textContent = W.seal.asking;
      const tx = await send(provider, S.PROXY, `0x${'0'.repeat(64)}${code.bytecode.slice(2)}`, { chain, urls: chain.rpcUrls, tell: (what, d) => { if (what === 'other') said.textContent = W.seal.switching; if (what === 'fee') said.textContent = W.seal.feeAsk(d.fee === null ? '' : S.okb(d.fee)); } });
      said.textContent = W.seal.waiting;
      const ok = await landed(tx, chain.rpcUrls);
      if (ok) await ask(); else said.textContent = ok === null ? W.seal.late : W.seal.failed;
      page.querySelector('.part').append(el('p', { className: 'where' }, el('a', { href: `${chain.explorer}/tx/${tx}`, target: '_blank', rel: 'noopener noreferrer', textContent: W.seal.seeIt })));
    } catch (e) { said.textContent = e?.code === 4001 ? W.seal.refused : e?.message === 'chain' ? T.wrongChain : e?.message === 'funds' ? W.seal.funds(S.okb(e.fee), S.okb(e.balance)) : why(e); } finally { go.disabled = false; }
  }, 'btn btn-main');
  said.setAttribute('role', 'status');
  deploy.replaceChildren(el('h2', { textContent: T.putTitle }), el('p', { className: 'part-line', textContent: T.putLine }), el('div', { className: 'get-row' }, go), said);
  deploy.hidden = false;
}
ask().catch((e) => { page.append(el('p', { className: 'is-error', textContent: why(e) })); });
