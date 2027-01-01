// KABTO service worker: keeps the app shell so the app opens without a network.
// It handles GET requests for the exact files listed below and for vendor/, on this origin, and nothing else.
// Other origins (model files, model servers, localhost ports, chain RPC), POST and unknown paths are never touched or cached.
//
// Network first for every file, cache only when the network fails: a new deploy is never
// hidden behind an old copy. One exception: when the page itself has not come after SLOW_MS, the whole visit uses the
// copy, so that a very slow line does not leave an empty window. The whole visit, not one file: line and copy are not mixed. Change VERSION when the list changes; old caches are then deleted.
// desktop/check.py fails when a file in js/ is missing from the list.
const VERSION = '81';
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
  'js/prize.js',
  'js/prize-call.js',
  'js/records.js',
  'xlayer.html',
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
  'js/seal-list.js',
  'js/seal-example.js',
  'js/seal-work.js',
  'js/sealed.js',
  'js/check-page.js',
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

// All or nothing: if one file is missing, this worker does not install and the previous one stays.
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll([...SHELL].map((url) => new Request(url, { cache: 'no-cache' })));
    await self.skipWaiting();
  })());
});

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
async function networkFirst(event, key) {
  if (slow.has(event.clientId)) {
    const cached = await (await caches.open(CACHE)).match(key);
    if (cached) return cached;
  }
  if (event.request.mode === 'navigate') return page(event, key);
  return fromNetwork(event, key);
}

async function page(event, key) {
  const net = fromNetwork(event, key);
  const cached = await (await caches.open(CACHE)).match(key);
  if (!cached) return net;
  let timer;
  const copy = new Promise((resolve) => { timer = setTimeout(() => { if (slow.size > 50) slow.clear(); slow.add(event.resultingClientId); resolve(cached); }, SLOW_MS); });
  net.catch(() => {});
  try { return await Promise.race([net, copy]); } finally { clearTimeout(timer); }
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
  if (etag && (await cache.match(key))?.headers.get('ETag') === etag) return copy.body?.cancel();
  await cache.put(key, copy);
}
