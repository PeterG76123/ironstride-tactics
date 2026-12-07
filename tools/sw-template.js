// Offline cache for IRONSTRIDE TACTICS. Generated at build time (see vite.config.js).
const VERSION = '__VERSION__';
const FILES = __FILES__;
const CACHE = 'ironstride-tactics-' + VERSION;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('ironstride-tactics-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// The page itself: network first (so updates show immediately), cache when offline.
// Everything else: cache first, network fallback (and fill the cache).
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const url = new URL(e.request.url);
  if (e.request.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('index.html')) {
    // bypass the browser's HTTP cache: GitHub Pages lets it keep the page for 10 minutes
    e.respondWith(fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('./', copy)); }
      return res;
    }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || caches.match('./')));
    return;
  }
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(e.request);
      if (res.ok) c.put(e.request, res.clone());
      return res;
    } catch {
      if (e.request.mode === 'navigate') return (await c.match('./')) || (await c.match('index.html'));
      throw new Error('offline');
    }
  }));
});
