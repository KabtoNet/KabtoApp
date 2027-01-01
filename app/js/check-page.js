// check-page.js: the page check.html. A file and a seal go in, an answer comes out, without the app and without an account.
// The seal can come in the part of the address after #, which a browser never sends to a server.
import * as S from './seal.js';
import { answerText, checker, dropZone, example, picker } from './seal-check.js';
import { WORDS_NAME, openLink, wordsFile } from './seal-link.js';
import { showText } from './seal-list.js';
import { ANSWER_NAME, readAnswer } from './repeat.js';
import { W, sayPage } from './words.js';
import { $, el } from './ui.js';
import { shell } from './shell.js';
shell('seal'); // the sidebar of the app around this page

sayPage(document.body); document.title = `${W.seal.checkTitle}, Kabto Seal`;
const T = W.sealPage, page = $('check'), about = el('p', { className: 'where', id: 'check-link' }), out = el('div', { id: 'seal-result' }), again = el('div'), means = el('p', { className: 'part-line', textContent: T.means }), goes = el('p', { className: 'part-line', textContent: T.goes }), lead = el('h2', { id: 'repeat-lead', hidden: true, textContent: W.repeat.sealTitle }), head = page.querySelector('h1'), under = page.querySelector('.page-line'), plain = [head.textContent, under.textContent, document.title];
about.setAttribute('role', 'status');
// Is there a key in this browser? Only then is the part of the app that knows it loaded.
const me = async () => { try { if (indexedDB.databases && !(await indexedDB.databases()).some((d) => d.name === 'kabto-maker')) return null; return await (await import('./maker.js')).me(); } catch { return null; } };
const c = checker({ out, me }), slot = el('div'), ours = example(c.take, c.fail), take = (...a) => { ours.clear(); c.take(...a); };
page.append(el('section', { className: 'part', id: 'seal-look' }, el('h2', { className: 'sr-only', textContent: W.seal.choose }), about, slot, ours.node, lead, out, again),
  el('section', { className: 'part' }, el('h2', { textContent: T.meansTitle }), means, goes,
    el('p', { className: 'part-line' }, el('a', { href: '../docs/seal.html', textContent: T.more }), ' ', el('a', { href: 'xlayer.html', textContent: W.seal.whyMore }), ' ', el('a', { href: './#v=seal', textContent: T.own }))));
dropZone(document.body, take, c.fail);

async function start() {
  let link = null, bad = false;
  try { link = await openLink(location.hash); } catch { bad = true; }
  c.pin(link ?? {});
  const s = link?.seal;
  about.classList.toggle('is-error', bad || !!(s?.lost || s?.badList));
  about.textContent = bad ? T.badLink : s?.badList || s?.lost ? T.badLink : link?.maker ? T.maker(S.codeOf(link.maker)) : s ? (s.count ? T.seals(s.count) : (s.says.name ? T.seal(s.says.name.slice(0, 80)) : T.sealOne)) : link?.tx ? T.recorded : '';
  // Words come with the link itself: nothing to choose. They are shown as they came, and the check says whether they are the ones that were sealed.
  const said = !bad && !s?.badList && !s?.lost && link?.said;
  const r = readAnswer(said || '');
  [head.textContent, under.textContent, document.title] = r ? [W.repeat.pageTitle, W.repeat.pageLine, `${W.repeat.pageTitle} Kabto Seal`] : plain; lead.hidden = !r; means.textContent = r ? W.repeat.limit : T.means; goes.textContent = r ? W.repeat.goes : T.goes;
  if (r) { // the answer of a model: the seal says that nobody changed it, and the model itself says whether it is its answer
    about.textContent = W.repeat.page; ours.clear(); ours.node.hidden = true;
    const V = await import('./repeat-view.js');
    slot.replaceChildren(answerText(r)); again.replaceChildren(V.checkAgain(r));
    c.take([{ file: new File([said], ANSWER_NAME), path: ANSWER_NAME }], '', null, 'answer');
    return;
  }
  again.replaceChildren();
  if (said) {
    about.textContent = T.words; ours.clear(); ours.node.hidden = true;
    const seen = showText(said); // letters that hide or turn the text around are written out: people read this, not the bytes
    slot.replaceChildren(el('blockquote', { className: 'sealed-words', dir: 'auto', textContent: seen }), ...(seen === said ? [] : [el('p', { className: 'where', textContent: T.wordsOdd })]));
    c.take([{ file: wordsFile(said), path: WORDS_NAME }], '', null, true);
    return;
  }
  if (bad || s?.badList || s?.lost) c.pin({});
  const ready = s || link?.tx;
  ours.clear(); ours.node.hidden = !!link || bad; // with a link, the person came for another file
  slot.replaceChildren(picker(ready ? T.chooseFile : W.seal.choose, 'seal-check', take, ready ? '' : W.seal.chooseHint));
  if (location.hash === '#example') ours.run(); // the link on the site says that X Layer is asked
}
addEventListener('hashchange', start);
start();
