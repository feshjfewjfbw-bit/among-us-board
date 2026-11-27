/* =======================================================
   Service worker: офлайн-режим.
   Стратегия «stale-while-revalidate»: отдаём из кэша мгновенно,
   в фоне обновляем кэш из сети. При смене VERSION старые
   кэши удаляются.
   ======================================================= */
const VERSION = 'board-v3.0.0';
const ASSETS = [
  './',
  'index.html',
  'css/app.css',
  'js/main.js', 'js/app.js', 'js/data.js', 'js/store.js', 'js/render.js', 'js/dnd.js',
  'js/modals.js', 'js/timer.js',
  'js/voice/ui.js', 'js/voice/parser.js', 'js/voice/recognizer.js',
  'js/vendor/html-to-image.js',
  'fonts/rubik-cyrillic.woff2', 'fonts/rubik-latin.woff2',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(VERSION).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req)
        .then(res => { if (res.ok) cache.put(req, res.clone()); return res; })
        .catch(() => null);
      if (cached) { e.waitUntil(network); return cached; }
      return (await network) || (req.mode === 'navigate' ? cache.match('index.html') : Response.error());
    }),
  );
});
