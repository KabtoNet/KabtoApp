// KABTO service worker: keeps the app shell so the app opens without a network.
// It handles GET requests for the exact files listed below and for vendor/, on this origin, and nothing else.
// Other origins (model files, model servers, localhost ports, chain RPC), POST and unknown paths are never touched or cached.
//
// Network first for every file, cache only when the network fails: a new deploy is never
// hidden behind an old copy. One exception: when the page itself has not come after SLOW_MS, the whole visit uses the
// copy, so that a very slow line does not leave an empty window. The whole visit, not one file: line and copy are not mixed. Change VERSION when the list changes; old caches are then deleted.
// The other exception hides nothing either: when build.json says that the site is the very build that the copy was made from,
// the visit uses the copy, and forty files need not be asked for one by one.
// desktop/check.py fails when a file in js/ is missing from the list.
const VERSION = '85';
const PREFIX = 'kabto-shell-';
const CACHE = PREFIX + VERSION;

const FILES = [
  './',
  'index.html',
  'tokens.css',
  'app.css',
  'motion.css',
  'make.css',
  'game.css',
  'logo.webp',
  'helmet.webp',
  'skills.json',
  'skills.seal.json',
  'manifest.webmanifest',
  'fonts/geist-latin-wght-normal.woff2',
  'icons/icon-192.png',
  'icons/favicon-16.png',
  'icons/favicon-32.png',
  'icons/makers.svg',
  'js/look.js',
  'js/start.js',
  'js/main.js',
  'js/health.js',
  'js/store.js',
  'js/llm.js',
  'js/answers.js',
  'js/read-calls.js',
  'js/device-tools.js',
  'js/table-tool.js',
  'js/tables.js',
  'js/tables-ask.js',
  'js/tables-view.js',
  'js/extension-list.js',
  'js/markdown.js',
  'js/address.js',
  'js/math.js',
  'js/import-chats.js',
  'js/import-view.js',
  'js/copy.js',
  'js/read-parts.js',
  'js/scans.js',
  'js/search-words.js',
  'js/chain.js',
  'js/report-words.js',
  'js/holders.js',
  'js/token-changes.js',
  'js/xlayer-read.js',
  'js/flows.js',
  'js/qr.js',
  'js/words-card.js',
  'js/aloud.js',
  'js/tuning.js',
  'js/tuning-view.js',
  'js/updates.js',
  'js/voice.js',
  'js/voice-view.js',
  'js/coin.js',
  'js/create.js',
  'js/create-view.js',
  'js/words.js',
  'js/ui.js',
  'js/models.js',
  'js/nearby.js',
  'js/settings-view.js',
  'js/providers.js',
  'js/skills.js',
  'js/skills-view.js',
  'js/skill-seal.js',
  'js/skill-check.js',
  'js/extensions.js',
  'js/extensions-view.js',
  'js/worked.js',
  'js/agent.js',
  'js/agent-store.js',
  'js/agent-view.js',
  'js/agent-chain.js',
  'js/agent-check.js',
  'js/openrouter.js',
  'js/browser.js',
  'js/open-models.js',
  'js/marks.js',
  'js/catalogue.js',
  'js/catalogue-view.js',
  'js/hub.js',
  'js/hub-view.js',
  'js/downloads-view.js',
  'js/browser-worker.js',
  'js/games-view.js',
  'js/games.js',
  'js/game-words.js',
  'js/game-rules.js',
  'js/game-run.js',
  'js/scene-view.js',
  'js/scene3d.js',
  'js/things3d.js',
  'js/draw3d.js',
  'js/teach-view.js',
  'js/teach-text.js',
  'js/web-view.js',
  'js/web-tools.js',
  'js/web-read.js',
  'js/web-panel.js',
  'js/seal.js',
  'js/wallet.js',
  'js/xlayer.js',
  'js/market.js',
  'js/market-call.js',
  'js/market-find.js',
  'js/market-pay.js',
  'js/market-sell.js',
  'js/prize.js',
  'js/prize-call.js',
  'js/records.js',
  'xlayer.html',
  'market.html',
  'market.css',
  'market-contract.json',
  'market-first.json',
  'prize.html',
  'prize.css',
  'seal-contract.json',
  'prize-contract.json',
  'js/launch.js',
  'js/launch-view.js',
  'js/seal-view.js',
  'js/seal-worker.js',
  'js/maker.js',
  'js/seal-check.js',
  'js/repeat.js',
  'js/repeat-view.js',
  'js/seal-link.js',
  'js/seal-name.js',
  'js/seal-list.js',
  'js/seal-example.js',
  'js/seal-work.js',
  'js/sealed.js',
  'js/check-page.js',
  'js/shell.js',
  'check.html',
  'js/learned.js',
  'js/memory.js',
  'js/files.js',
  'js/read-files.js',
  'js/passages.js',
  'js/library.js',
  'js/library-worker.js',
  'js/library-chat.js',
  'js/library-view.js',
  'js/projects.js',
  'js/projects-view.js',
  'js/chat-search.js',
  'js/stories.js',
  'js/engine.js',
  'js/engine-worker.js',
  'engine/kabto.wasm',
];

const SCOPE = self.registration.scope;
const address = (f) => new URL(f, SCOPE).href;
const SHELL = new Set(FILES.map(address));
// The engine of the in-browser model, up to 44 MB: never fetched in advance, kept once the user has started a model.
const VENDOR = address('vendor/');
// The other languages: only the one in use is fetched, and then kept.
const LANGS = address('js/lang/');
// The build that the whole copy belongs to. It is no address of the site: only this file reads and writes it.
const MADE = address('copy-of-build');
const BUILD = address('build.json');
async function buildNow() {
  try {
    const r = await fetch(BUILD, { cache: 'no-store' });
    const id = r.ok && !r.redirected ? (await r.json()).id : '';
    return typeof id === 'string' ? id : '';
  } catch { return ''; }
}

// All or nothing: if one file is missing, this worker does not install and the previous one stays.
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.delete(MADE);
    for (const { url } of await cache.keys()) if (url.startsWith(LANGS)) await cache.delete(url); // it may be of an older build: it comes again with the next visit
    const before = await buildNow();
    await cache.addAll([...SHELL].map((url) => new Request(url, { cache: 'no-cache' })));
    // The same before and after: no new version came in between, so all files are of one build.
    if (before && before === await buildNow()) await cache.put(MADE, new Response(before));
    await carry(cache).catch(() => {});
    await self.skipWaiting();
  })());
});

// The engine of a model and a language were kept because the person used them. A new version keeps them too, or a model
// downloaded before the update would not start without a network. Each copy is asked about once: unchanged, it is moved;
// changed, the new file is kept; no answer, the old copy is moved, as it is better than none.
const extra = (url) => (url.startsWith(VENDOR) || url.startsWith(LANGS)) && !new URL(url).search;
async function carry(cache) {
  for (const name of await caches.keys()) {
    if (!name.startsWith(PREFIX) || name === CACHE) continue;
    const old = await caches.open(name);
    for (const request of await old.keys()) {
      if (!extra(request.url) || request.url.startsWith(LANGS) || await cache.match(request.url)) continue;
      const copy = await old.match(request);
      const ask = {};
      if (copy?.headers.get('ETag')) ask['If-None-Match'] = copy.headers.get('ETag');
      else if (copy?.headers.get('Last-Modified')) ask['If-Modified-Since'] = copy.headers.get('Last-Modified');
      let fresh = null;
      try { fresh = await fetch(request.url, { cache: 'no-cache', headers: ask }); } catch { /* no line: the copy */ }
      if (fresh?.status === 200 && fresh.type === 'basic' && !fresh.redirected && !/^text\/html/i.test(fresh.headers.get('Content-Type') ?? '')) await cache.put(request.url, fresh);
      else { await fresh?.body?.cancel(); if (copy && (!fresh || fresh.status === 304)) await cache.put(request.url, copy); }
    }
  }
}

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // A page address may carry a query. It is dropped, so it never reaches the cache.
  const key = request.mode === 'navigate' ? url.origin + url.pathname : url.origin + url.pathname + url.search;
  if (!SHELL.has(key) && !((key.startsWith(VENDOR) || key.startsWith(LANGS)) && !url.search)) return;
  event.respondWith(networkFirst(event, key));
});

const SLOW_MS = 4000;
const slow = new Set(); // the visits that use the copy
const same = new Set(); // the visits that use it because the site has nothing newer
const useCopy = (visits, id) => { if (visits.size > 50) visits.clear(); visits.add(id); };
async function networkFirst(event, key) {
  if (event.request.mode === 'navigate') return page(event, key); // first: a reload comes with the name of the visit before it
  if (slow.has(event.clientId) || (same.has(event.clientId) && !key.startsWith(VENDOR))) {
    const cached = await (await caches.open(CACHE)).match(key);
    if (cached) return cached;
  }
  return fromNetwork(event, key);
}

async function page(event, key) {
  const cache = await caches.open(CACHE), [cached, made] = await Promise.all([cache.match(key), cache.match(MADE)]);
  if (!cached) return fromNetwork(event, key);
  let timer;
  const copy = (visits) => { useCopy(visits, event.resultingClientId); return cached; };
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve(copy(slow)), SLOW_MS); });
  const net = (async () => {
    const id = made ? await made.text() : '';
    return id && id === await buildNow() ? copy(same) : fromNetwork(event, key);
  })();
  net.catch(() => {});
  try { return await Promise.race([net, late]); } finally { clearTimeout(timer); }
}

async function fromNetwork(event, key) {
  try {
    const response = await fetch(event.request);
    // A page instead of a script is not ours: on localhost another program can answer at this address.
    const wrong = /^text\/html/i.test(response.headers.get('Content-Type') ?? '') && !/(\/|\.html)$/.test(key);
    if (response.status === 200 && response.type === 'basic' && !response.redirected && !wrong) {
      event.waitUntil(keep(key, response.clone()).catch(() => {}));
    }
    return response;
  } catch (error) {
    const cached = await (await caches.open(CACHE)).match(key);
    if (cached) return cached;
    throw error;
  }
}

// The same ETag means the same file: do not write 29 MB again at every start.
async function keep(key, copy) {
  const cache = await caches.open(CACHE);
  const etag = copy.headers.get('ETag');
  const old = await cache.match(key);
  if (etag && old?.headers.get('ETag') === etag) return copy.body?.cancel();
  if (old) await cache.delete(MADE); // from now on the copy may hold files of two builds
  await cache.put(key, copy);
}
