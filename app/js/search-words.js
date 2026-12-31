// search-words.js: other words for a question, when the search of the library finds little. The search compares words, so a
// question in English finds little in a German contract. The chosen model is asked for a few search words in the language of the
// documents. It gets the question and the names of the languages, nothing of the documents. What it writes is only searched for.
//
//   needsWords(got, question)             is it worth asking? got: what the plain search gave, with langs
//   prompt(question, langs)               the messages for the model
//   readWords(said, question)             its answer -> at most 8 words, or [] when it is no list of words
//   searchMore(docs, question, words)     like search() in passages.js, with these words
// tests/library_test.mjs measures it with words that a person wrote in the place of a model.
import { languageOf } from './answers.js';
import { alike, keyWords, search } from './passages.js';

const MOST = 8;

/** 'nothing': the plain search found too little. 'language': the question is in a language that no document has. ''. */
export function needsWords({ found, langs = [] }, question) {
  if (!keyWords(question).length) return '';
  const own = langs.length ? languageOf(question) : '';
  return own && !langs.includes(own) ? 'language' : found ? '' : 'nothing';
}

export const prompt = (question, langs = []) => [
  { role: 'system', content: 'You find search words for a search that compares words. You never answer the question.' },
  { role: 'user', content: `Question: ${JSON.stringify(question.slice(0, 1000))}\n\nWrite 4 to ${MOST} words that a document with the answer would use: the main things of the question and other words for the same things.${langs.length ? ` The documents are in ${langs.join(' and ')}: write the words in ${langs.length > 1 ? 'each of these languages' : 'this language'}.` : ' Write them in the language of the question.'} Keep names and numbers. Only the words, separated by commas, nothing else.` },
];

export function readWords(said, question = '') {
  const text = String(said ?? '').slice(0, 4000).replace(/<think>[\s\S]*?(<\/think>|$)/g, '').replace(/[*_`"“”«»„#[\]{}]/g, ''), out = [], known = new Set(), asked = keyWords(question);
  for (const raw of text.split(/\n+/)) {
    const line = raw.replace(/^\s*(?:[-•–]|\d{1,2}[.)])\s*/, '').replace(/^[^,;:：]{0,40}[:：]\s*/, '');
    if (/[.!?。？]\s*[^\s.!?。？]/.test(line.replace(/\p{N}[.,]\p{N}/gu, ''))) continue; // sentences are not words: the model did not do what it was asked
    for (const bit of line.split(/[,;、，；|]/)) {
      const t = bit.replace(/[.。!！?？\s]+$/, '').replace(/\s+/g, ' ').trim(), own = keyWords(t);
      if (!t || t.length > 40 || t.split(' ').length > 4 || !own.length || known.has(own.join())) continue;
      known.add(own.join());
      out.push(t);
      if (out.length === MOST) break;
    }
    if (out.length === MOST) break;
  }
  return out.some((t) => keyWords(t).some((w) => !asked.some((a) => alike(a, w) >= 0.9))) ? out : []; // nothing but the words of the question
}

/** The passages that hold these words. Words of a model are guesses, and most of them stand nowhere: two of them in one passage are a find, one alone is not. */
export function searchMore(docs, question, words) {
  const numbers = keyWords(question).filter((w) => /\p{N}/u.test(w)), got = search(docs, [...words, ...numbers].join(', '), { inner: true });
  const own = [...new Set(words.flatMap(keyWords))], text = (h) => { const x = docs[h.d].index, has = new Set(); x.terms.forEach((t, i) => { for (let j = x.start[i]; j < x.start[i + 1]; j++) if (x.post[j] === h.p) for (const w of own) if (alike(w, t) >= 0.5) has.add(w); }); return has.size; };
  return { ...got, found: got.hits.slice(0, 3).some((h) => text(h) >= 2), wide: false };
}
