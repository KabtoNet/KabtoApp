// records.js: the public list on xlayer.html, read from the events of the contract: which seals were recorded, newest first.
// A record is a seal and a maker is a key. Neither is a person, and the page says so.
import * as S from './seal.js';
import { codeOf, hex, unhex } from './seal.js';
import { when } from './seal-check.js';
import { crew } from './seal-work.js';
import { W } from './words.js';
import { button, el } from './ui.js';

const T = W.records;
const SEALED = '0xb98cd4d66af8fd85689ad34a0871710394a6ab850a701ea6bea5afe77b3c45fe'; // Sealed(bytes32,bytes32,bytes32,address)
const START = Date.UTC(2026, 11, 31, 3) / 1000; // the contract came on X Layer in the hour after this: there is nothing from before
const ROWS = 10, ASK = 60, SIDE = 6, // questions at once, when the server has said how many blocks it takes
  FIRST = 5000, WORD = /^0x[0-9a-f]{64}$/i;
const number = (h) => `0x${h.toString(16)}`;

/** Goes through the blocks from the newest to the oldest. How many blocks one question may cover is up to the server, so it is found out. */
export function reader(urls) {
  const found = new Map();
  let from = null, floor = 0, size = 0, back = 0, known = false;
  const timeOf = async (n) => { const b = await S.ask('eth_getBlockByNumber', [number(n), false], urls); if (!b?.timestamp) throw new S.SealChainError('missing'); return Number(b.timestamp); };
  async function start() {
    const head = Number(await S.ask('eth_blockNumber', [], urls));
    // About one block a second. When that is not enough to get to the first day, twice as many.
    for (let far = Math.max(1000, Math.floor(Date.now() / 1000) - START); ; far *= 2) { floor = Math.max(0, head - far); if (!floor || await timeOf(floor) <= START) break; }
    from = head + 1; size = Math.min(FIRST, from - floor);
  }
  return {
    /** Reads on for a while: {records, makers, all}. all: everything was read. since: how far back it went, in seconds. */
    async more() {
      if (from === null) await start();
      for (let i = 0; i < ASK && from > floor;) {
        // One question alone until a size was taken, then several side by side. Only when all of them are answered does it go on.
        const parts = [];
        for (let end = from; end > floor && parts.length < (known ? SIDE : 1); end -= size) parts.push([Math.max(floor, end - size), end]);
        i += parts.length;
        let answers;
        try { answers = await Promise.all(parts.map(([a, b]) => S.ask('eth_getLogs', [{ address: S.CONTRACT, topics: [SEALED], fromBlock: number(a), toBlock: number(b - 1) }], urls))); } catch (e) {
          if (e?.kind !== 'refused' || size === 1) throw e;
          size = Math.max(1, Math.floor(Math.min(size, from - floor) / 2)); continue;
        }
        if (!answers.every(Array.isArray)) throw new S.SealChainError('missing');
        known = true;
        const first = parts.at(-1)[0];
        for (const l of answers.flat()) {
          const n = Number(l?.blockNumber);
          if (l?.removed || String(l?.address).toLowerCase() !== S.CONTRACT.toLowerCase() || l.topics?.length !== 4 || l.topics[0] !== SEALED || !l.topics.every((t) => WORD.test(t)) || !WORD.test(l.transactionHash) || !(n >= first && n < from)) continue;
          found.set(l.topics.join(), { maker: unhex(l.topics[1], 32), file: unhex(l.topics[2], 32), note: unhex(l.topics[3], 32), tx: l.transactionHash, block: n, at: Number(l.logIndex) || 0 });
        }
        from = first;
      }
      const records = [...found.values()].sort((a, b) => b.block - a.block || b.at - a.at), all = from <= floor;
      back = all ? START : await timeOf(from);
      return { records, makers: new Set(records.map((r) => hex(r.maker))).size, all, since: back };
    },
  };
}

/** The part of the page. ask(there) draws it anew: there is false when the contract is not on this chain. */
export function recordList(chain) {
  const box = el('section', { className: 'part', id: 'records' }), about = el('p', { className: 'where' }), rows = el('div'), foot = el('div', { className: 'get-row' }), again = el('div');
  let turn = 0;
  about.setAttribute('role', 'status');
  box.append(el('h2', { textContent: T.title }), el('p', { className: 'part-line', textContent: T.line }), about, rows, foot, again);
  const say = (t) => { about.textContent = t; };

  function row(r) {
    const said = el('p', { className: 'row-line', textContent: T.reading });
    // The time comes from the contract itself, not from the event.
    S.look(r.maker, r.file, r.note, chain.rpcUrls).then((x) => { said.textContent = x.time ? `${T.at(when(x.time))}${x.ended ? ` ${T.ended(when(x.ended))}` : ''}` : T.notThere; }).catch(() => { said.textContent = T.noTime; });
    const code = codeOf(r.maker), link = (href, text, label, more = {}) => { const a = el('a', { href, textContent: text, ...more }); a.setAttribute('aria-label', label); return a; };
    return el('div', { className: 'row learned' }, el('div', {}, el('p', { className: 'row-name' }, el('code', { textContent: code })), said),
      el('div', { className: 'record-links' }, link(`check.html#m=${hex(r.maker)}`, T.check, T.checkOf(code)), link(`${chain.explorer}/tx/${r.tx}`, T.tx, T.txOf(code), { target: '_blank', rel: 'noopener noreferrer' })));
  }
  /** The device checks what the contract accepted. Asked for with a button: it reads one transaction for each record. */
  function recheck(records, still) {
    const said = el('p', { className: 'where' }), go = button(T.recheck, async () => {
      go.disabled = true; said.classList.remove('is-error');
      const { work, stop } = crew(), got = [];
      try {
        for (let i = 0; i < records.length && still(); i += 5) { said.textContent = T.rechecking(i, records.length); got.push(...await Promise.all(records.slice(i, i + 5).map((r) => S.checkRecord(r, async (s) => (await work('verify', s)).ok, chain.rpcUrls)))); }
        const count = (what) => got.filter((x) => x === what).length, bad = records.filter((_, i) => got[i] === 'bad').map((r) => codeOf(r.maker));
        said.textContent = [T.recheckGood(count('good'), records.length), bad.length && T.recheckBad([...new Set(bad)].join(', ')), count('other') && T.recheckOther(count('other')), count('silent') && T.recheckSilent(count('silent'))].filter(Boolean).join(' ');
        said.classList.toggle('is-error', !!bad.length);
      } catch { said.textContent = W.seal.problem; } finally { stop(); go.disabled = false; }
    }, 'btn');
    said.setAttribute('role', 'status');
    again.replaceChildren(el('p', { className: 'help', textContent: T.recheckLine }), el('div', { className: 'get-row' }, go), said);
  }
  async function ask(there) {
    const now = ++turn, read = reader(chain.rpcUrls);
    let shown = ROWS, checks = 0;
    rows.replaceChildren(); foot.replaceChildren(); again.replaceChildren();
    if (!there) { say(T.noContract); return; }
    const go = async (from) => {
      say(T.reading); if (from) from.disabled = true;
      let r; try { r = await read.more(); } catch { if (now === turn) { say(T.offline); foot.replaceChildren(button(T.again, () => ask(true), 'btn')); } return; }
      if (now === turn) draw(r);
    };
    const draw = (r) => {
      const n = r.records.length; if (n && n !== checks) { checks = n; recheck(r.records, () => now === turn && checks === n); }
      say(!n ? (r.all ? T.none : T.noneSince(when(r.since))) : `${T.count(n, r.makers)} ${r.all ? T.all : T.since(when(r.since))}`);
      rows.replaceChildren(...r.records.slice(0, shown).map(row));
      foot.replaceChildren(...[n > shown && button(T.show, () => { shown += ROWS; draw(r); }, 'btn'), !r.all && button(T.older, (e) => go(e.currentTarget), 'btn')].filter(Boolean));
    };
    await go();
  }
  return { box, ask, failed: () => { turn++; say(T.offline); rows.replaceChildren(); foot.replaceChildren(); again.replaceChildren(); } };
}
