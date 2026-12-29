const CACHE_NAME = 'b10-charging-light-v6';
const SHARE_CACHE = 'b10-shared-receipt';
const SHARE_KEY = './__shared_receipt__';

const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png'
];

const STATIC_CDN_HOSTS = new Set([
  'cdn.jsdelivr.net',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'www.gstatic.com',
  'tessdata.projectnaptha.com'
]);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE_NAME && k !== SHARE_CACHE).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Web Share Target: capture shared charging receipt image and redirect into the app
  if (event.request.method === 'POST' && url.origin === self.location.origin && url.pathname.endsWith('/share-receipt')) {
    event.respondWith((async () => {
      try {
        const formData = await event.request.formData();
        const file = formData.get('receipt');
        if (file && typeof file.arrayBuffer === 'function') {
          const buf = await file.arrayBuffer();
          const cache = await caches.open(SHARE_CACHE);
          await cache.put(
            SHARE_KEY,
            new Response(buf, { headers: { 'Content-Type': file.type || 'image/jpeg' } })
          );
        }
      } catch (err) {
        console.warn('Share target handling failed', err);
      }
      return Response.redirect('./?shared=1', 303);
    })());
    return;
  }

  if (event.request.method !== 'GET') return;

  // Same-origin app files: network-first so GitHub Pages updates appear immediately
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() =>
          caches.match(event.request).then((cached) =>
            cached || (event.request.mode === 'navigate' ? caches.match('./index.html') : undefined)
          )
        )
    );
    return;
  }

  // Static CDN assets (Chart.js, Google Fonts, Firebase SDK): stale-while-revalidate for offline boot
  if (STATIC_CDN_HOSTS.has(url.hostname)) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        const fetched = fetch(event.request)
          .then((res) => {
            if (res && (res.ok || res.type === 'opaque')) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
            }
            return res;
          })
          .catch(() => cached);
        return cached || fetched;
      })
    );
  }
});
