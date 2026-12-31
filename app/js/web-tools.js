// web-tools.js: the built-in extension "Web": what the model may do on the web, when the person is asked first, and the numbers
// of the passages. The reading itself is in web-read.js, which loads with the first call. The panel is in web-panel.js.
//
// For whoever runs the calls of a question (main.js, an agent):
//   newWebQuestion(newChat)           extensions.js does this in startQuestion()
//   webQuestion(chat, {before, room, numbers, most})   which chat it is, or anything with {id, messages, pages}: the pages are
//                                     kept there. before: the passages of the library, which have the first numbers. most: pages
//   describeCall(call).web            {url, site, why, loaded}, or null when nothing leaves. The answer of runCall() then has
//                                     web: {url, sources}: the page it read, which is in chat.pages, and what the model got of it
//   addWeb(message)                   puts the passages of this question on the answer, so that its numbers open them
//   withoutNumbers(messages)          earlier answers and results without numbers, which belong to other passages
// A page counts once: open_page and find_in_page on a page of this chat ask nobody and send nothing.
import { find } from './passages.js';

const MAX_PAGES = 12;          // read for one question
const MAX_TOTAL = 600_000;     // characters of pages kept with one chat
const MAX_KEPT = 60;           // pages of one chat
export const MAX_PAGE = 120_000; // characters of one page
const LAST = 99;               // the highest number in an answer

/* ---------- the program on the computer that reads for us: kabto web ---------- */

const AT = 'kabto.web.at', TOKEN = 'kabto.web.token';
let memoryToken = '', memoryAt = '';
/** {url, token} or null. The address stays, the token only as long as this tab. */
export function reader() {
  let token = memoryToken;
  try { token = sessionStorage.getItem(TOKEN) || token; } catch { /* blocked */ }
  let url = memoryAt;
  try { url = localStorage.getItem(AT) || url; } catch { /* blocked */ }
  return token && /^http:\/\/(localhost|127\.0\.0\.1):\d{1,5}\/mcp$/.test(url ?? '') ? { url, token } : null;
}
export function setReader(url, token) {
  memoryToken = token ?? '';
  memoryAt = url || memoryAt;
  try { if (url) localStorage.setItem(AT, url); } catch { /* blocked: it lives in memory */ }
  try { if (token) sessionStorage.setItem(TOKEN, token); else sessionStorage.removeItem(TOKEN); } catch { /* blocked: it lives in memory */ }
}

/* ---------- addresses ---------- */

export const siteOf = (url) => { try { return new URL(url).host; } catch { return ''; } };
const PRIVATE = /^(localhost|.*\.(localhost|local|internal|intranet|lan|home|corp|home\.arpa)|[^.]+|0\..*|10\..*|127\..*|169\.254\..*|192\.168\..*|172\.(1[6-9]|2\d|3[01])\..*|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\..*|\[(::|f[c-f]|64:ff9b:|2002:).*)$/i;

/**
 * Where a page is read. {url: what is asked for, page: the address of the page, site, by}, or {problem: 'address' | 'private'}.
 * by: 'wikipedia' and 'github' let any web page read them. 'reader': kabto web. 'page': this page tries it by itself.
 */
export function aim(text) {
  let u;
  try { u = new URL(String(text ?? '').trim()); } catch { return { problem: 'address' }; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.href.length > 4000) return { problem: 'address' };
  u.hash = '';
  u.hostname = u.hostname.replace(/\.$/, '');
  if (PRIVATE.test(u.hostname)) return { problem: 'private' };
  const as = (url, by, page = url) => ({ url, page, by, site: siteOf(url) });
  const wiki = /^((?!www\.)[a-z]{2,3}(?:-[a-z]{2,12})?|simple)\.(?:m\.)?wikipedia\.org$/.exec(u.hostname), title = /^\/wiki\/([^/].*)$/.exec(u.pathname)?.[1];
  if (wiki && title && !u.search && !u.port && !/^[^:/]{2,20}:\S/.test(title)) return as(`https://${wiki[1]}.wikipedia.org/wiki/${title}`, 'wikipedia');
  const git = u.host === 'github.com' && !u.search && /^\/([\w.-]+)\/([\w.-]+)(?:\/?|\/blob\/([^/]+)\/(.+))$/.exec(u.pathname);
  if (git) return as(`https://raw.githubusercontent.com/${git[1]}/${git[2]}/${git[3] ? `${git[3]}/${git[4]}` : 'HEAD/README.md'}`, 'github', u.href);
  if (reader()) return as(u.href, 'reader');
  if (u.protocol === 'http:') u.protocol = 'https:'; // a page from https cannot read one from http
  return as(u.href, 'page');
}

// Words that say which language a question is in, and signs that do.
const TONGUES = { fr: 'le la les des est une que qui dans pour quel quelle comment pourquoi avec sur', de: 'der die das und ist nicht wie was wer warum eine mit für auf wo', es: 'el los las es una qué que cómo por para con cuál quién dónde', it: 'il gli è una che come perché con per chi quale dove di della', pt: 'os as é uma que como por para com qual quem onde não do da', nl: 'het een van is wat wie waar hoe waarom met voor niet de' };
const SIGNS = [['ja', /[\p{Script=Hiragana}\p{Script=Katakana}]/u], ['ko', /\p{Script=Hangul}/u], ['zh', /\p{Script=Han}/u], ['uk', /[іїєґ]/i], ['ru', /\p{Script=Cyrillic}/u], ['ar', /\p{Script=Arabic}/u], ['he', /\p{Script=Hebrew}/u], ['el', /\p{Script=Greek}/u], ['hi', /\p{Script=Devanagari}/u], ['th', /\p{Script=Thai}/u]];
export function languageOf(text) {
  const sign = SIGNS.find(([, s]) => s.test(text));
  if (sign) return sign[0];
  const words = text.toLowerCase().split(/[^\p{L}]+/u);
  const [best, n] = Object.entries(TONGUES).map(([l, list]) => [l, words.filter((w) => list.split(' ').includes(w)).length]).sort((a, b) => b[1] - a[1])[0];
  return n > 1 ? best : 'en';
}
const tongue = (v) => (/^[a-z]{2,3}(-[a-z]{2,12})?$/.test(String(v ?? '').toLowerCase()) ? String(v).toLowerCase() : languageOf(now.ask));

/* ---------- the question that is being answered ---------- */

const sites = new Set(); // sites the person allowed in this chat
let now = null, opened = 0, number = 0, sources = [];
const fresh = () => ({ chat: { pages: [] }, before: [], numbers: true, most: MAX_PAGES, ask: '', said: '', room: 5000, typed: new Set() });
now = fresh();

export function newWebQuestion(newChat) {
  if (newChat) { sites.clear(); now = fresh(); }
  opened = 0; number = 0; sources = [];
}
const LINK = /\bhttps?:\/\/[^\s<>"'`]+/gi;
/** The addresses in a text, without the full stop or the bracket behind them. */
export const linksIn = (text) => [...new Set((String(text).match(LINK) ?? []).map((l) => { let t = l.replace(/[.,;:!?*_]+$/, ''); while (/[)\]]$/.test(t) && !/[([]/.test(t)) t = t.slice(0, -1); return t; }))];
const plain = (url) => { const a = aim(url); return a.problem ? '' : a.page; };

export function webQuestion(chat, { before = [], room = 14_000, numbers = true, most = MAX_PAGES } = {}) {
  const said = chat.messages.filter((m) => m.role === 'user').map((m) => m.content);
  now = { chat, before, numbers, most, ask: said.at(-1) ?? '', said: fold(said.join('\n')), room: Math.max(1500, Math.min(6000, Math.floor(room * 0.35))), typed: new Set(said.flatMap(linksIn).map(plain)) };
  number = before.length;
}
const pages = () => now.chat.pages ?? [];
/** A page of this chat, with its text. from: the address that led to it. */
export const held = (url) => pages().find((p) => (p.url === url || p.from === url) && p.text) ?? null;
/** An address that Kabto itself told the model: it carries nothing of the person. */
export const addKnown = (url) => now.typed.add(url);
export const keepNow = (page) => keepPage(now.chat, page);

/** Keeps a page with the chat. The text of the oldest goes when there is too much. */
export function keepPage(chat, page) {
  const list = [...(chat.pages ?? []).filter((p) => p.url !== page.url), page].slice(-MAX_KEPT);
  let size = 0;
  chat.pages = list.toReversed().map((p) => { size += p.text.length + p.links.length * 100; return p === page || size <= MAX_TOTAL ? p : { ...p, text: '', links: [] }; }).toReversed();
}

const fold = (t) => ` ${t.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').split(/[^\p{L}\p{N}@]+/u).filter(Boolean).join(' ')} `;
const read = (t) => { try { return decodeURIComponent(t.replace(/\+/g, ' ')); } catch { return t; } };

/**
 * Could this address carry something out? It is long, holds a string nobody can read, or words the person wrote. Wikipedia and
 * the weather are always asked with words of the question, so there only the length and strange strings count.
 */
export function loaded(url, service = false) {
  const u = new URL(url), rest = read(u.pathname + u.search);
  if (u.search.length > (service ? 260 : 100) || rest.length > (service ? 300 : 200)) return true;
  if (rest.split(/[^\p{L}\p{N}+=]+/u).some((w) => w.length > 30 || (w.length > 15 && /\d/.test(w) && /[a-z]/i.test(w)))) return true;
  const labels = u.hostname.split('.');
  if (labels.length > 5 || labels.some((l) => l.length > 30)) return true;
  if (service) return false;
  const words = fold(`${labels.slice(0, -2).join(' ')} ${rest}`).trim().split(' ');
  return words.some((w, i) => (/^\d{5,}$/.test(w) || w.includes('@') || (words[i + 2] && words.slice(i, i + 3).join('').length >= 10)) && now.said.includes(` ${/^\d{5,}$/.test(w) || w.includes('@') ? w : words.slice(i, i + 3).join(' ')} `));
}

// why: '' nothing to ask, 'new' a site that was not allowed yet, 'text' the address itself has to be looked at, every time.
// heard: a file, the library or another extension is in play. Then an address that the model wrote itself is always shown.
function ask({ url, site, page = url }, heard, service) {
  const known = now.typed.has(page) || pages().some((p) => p.url === page || p.links.some((l) => l.url === page));
  const carries = !known && (heard || loaded(url, service));
  return { url, site, why: carries ? 'text' : sites.has(site) ? '' : 'new', loaded: carries };
}
export const allowSite = (site) => sites.add(site);

/** Counts a page. False: this question has read enough of them. */
export const countPage = () => ++opened <= now.most;
export const MOST_PAGES = MAX_PAGES;

/* ---------- what the model gets ---------- */

/** Does an answer name its sources by number? Not in the Agent: its result is written from its steps, so it names addresses. */
export const withNumbers = () => now.numbers;
/** The passages of a page that fit the words, each with its number. Gives {text, found, web}. */
export function give(page, words = '') {
  const got = find([{ name: page.title, parts: [{ at: '', text: page.text }] }], words || now.ask, now.room);
  const list = got.passages.slice(0, now.numbers ? LAST - number : undefined).map((p) => ({ file: page.title.slice(0, 120), at: p.at, text: p.text, url: page.url }));
  const text = list.map((s) => `${[++number && now.numbers && `[${number}]`, s.at].filter(Boolean).join(' ').replace(/$/, now.numbers || s.at ? '\n' : '')}${s.text.replace(/\[(\d{1,3})\]/g, '($1)')}`).join('\n\n');
  sources.push(...list);
  return { text, found: got.found && got.fits, whole: got.whole, all: got.all, web: { url: page.url, sources: list } };
}
/** What the question has of a page so far: [{n, ...source}]. For the panel, before there is an answer. */
export const taken = (chat, url) => (chat === now.chat ? sources.map((s, i) => ({ ...s, n: number - sources.length + i + 1 })).filter((s) => s.url === url) : []);

export function addWeb(m) {
  if (!sources.length) return;
  const { before } = now, files = m.library ? [] : m.sources ?? [];
  Object.assign(m, { web: true, sources: [...before, ...sources, ...files], read: { n: before.length + sources.length, all: before.length + sources.length, found: true } });
}
const MARKS = /(?<!\s)\s*\[\d{1,2}(?:[,;]\s*\d{1,2})*\](?!\()/g;
/** The messages before the last question, without the numbers of their passages. */
export function withoutNumbers(messages) {
  const last = messages.findLastIndex((m) => m.role === 'user');
  return messages.map((m, i) => (i < last && m.web ? { ...m, content: m.content.replace(MARKS, '') } : i < last && m.page ? { ...m, content: m.content.replace(/^\[\d{1,2}\] ?/gm, '') } : m));
}

/* ---------- the extension ---------- */

const text = (description, more) => ({ type: 'string', description, ...more });
const schema = (properties, required) => ({ type: 'object', properties, required, additionalProperties: false });
const run = (what) => async (args, signal) => (await import('./web-read.js'))[what](args, signal);
const LANGUAGE = text('The language of the question as two letters, such as en, fr or es.');

export const searchAddress = ({ query, language }) => `https://${tongue(language)}.wikipedia.org/w/index.php?search=${encodeURIComponent(String(query ?? '').trim().slice(0, 300))}`;
export const placeAddress = ({ place, language }) => `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(String(place ?? '').trim().slice(0, 100))}&count=1&language=${tongue(language).slice(0, 2)}&format=json`;
const openAsk = ({ url }, heard) => { const a = aim(url); return a.problem ? a : held(a.page) ? null : { ...ask(a, heard, a.by === 'wikipedia'), by: a.by }; };

export const WEB = {
  id: 'web', name: 'Web', asked: true, // off until the person turns it on
  tools: [{
    name: 'wikipedia_search',
    description: 'Searches Wikipedia and gives the beginning of the best articles, with their addresses. Use it for facts about people, places, things and events. Search for a name or a few key words, not for a whole question.',
    inputSchema: schema({ query: text('A name or a few words, in the language of the question.'), language: LANGUAGE }, ['query']),
    web: (args, heard) => (String(args.query ?? '').trim() ? { ...ask({ url: searchAddress(args), site: siteOf(searchAddress(args)) }, heard, true), by: 'wikipedia' } : { problem: 'words' }),
    run: run('searchTool'),
  }, {
    name: 'open_page',
    get description() {
      return `Reads one web page and gives the passages that fit, each with a number, and links. Use it for an address the user gave, or one you found. ${reader() ? 'It runs no scripts and cannot search the web.' : 'It cannot search the web. Here it can read Wikipedia, GitHub and the few sites that let any web page read them.'}`;
    },
    inputSchema: schema({ url: text('The whole address, starting with https://'), look_for: text('What you want to know from the page, in the language of the page. A few words.') }, ['url']),
    web: openAsk,
    run: run('openTool'),
  }, {
    name: 'find_in_page',
    description: 'Looks for other words in a page that was opened before in this chat, and gives the passages that fit.',
    inputSchema: schema({ url: text('The address of the page.'), words: text('The words to look for, in the language of the page.') }, ['url', 'words']),
    web: openAsk,
    run: run('findTool'),
  }, {
    name: 'weather',
    description: 'The weather now and for the next days in one place.',
    inputSchema: schema({ place: text('A town, such as Lyon or Boston.'), language: LANGUAGE }, ['place']),
    web: (args, heard) => (String(args.place ?? '').trim() ? { ...ask({ url: placeAddress(args), site: 'open-meteo.com' }, heard, true), by: 'weather' } : { problem: 'words' }),
    run: run('weatherTool'),
  }],
};
