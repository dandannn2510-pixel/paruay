// PARUAY POS Service Worker — Offline-First App Shell Cache
const CACHE_NAME = 'paruay-pos-shell-v5';
const PRECACHE_URLS = ['/', '/index.html', '/manifest.json', '/logo.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async cache => {
      await cache.addAll(PRECACHE_URLS);
      // The first visit is not controlled yet. Include Vite's entry chunks
      // so a reload after installation can still start without a network.
      const shell = await (await cache.match('/index.html')).text();
      const resources = [...shell.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map(m=>m[1]);
      await Promise.allSettled(resources.map(asset=>cache.add(asset)));
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('paruay-pos-shell-') && k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Skip external APIs and Supabase realtime/rest calls so live data is never stale
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) {
    return;
  }

  if (url.pathname.endsWith('.pdf')) {
    event.respondWith(fetch(request).then(res => {
      if (res.ok && res.headers.get('content-type')?.includes('application/pdf')) {
        const copy=res.clone();
        caches.open(CACHE_NAME).then(cache=>cache.put(request,copy)).catch(()=>{});
      }
      return res;
    }).catch(async()=>await caches.match(request) || Response.error()));
    return;
  }

  // Network-first for HTML navigation, fallback to cached shell when offline
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (!res.ok || !res.headers.get('content-type')?.includes('text/html')) return res;
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put('/index.html', clone)).catch(() => {});
          return res;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  // Stale-while-revalidate for static assets
  event.respondWith(
    // Precache requests lack the Origin header sent by crossorigin module tags.
    // Vite serves Vary: Origin, but these hashed same-origin files are immutable.
    caches.match(request, { cacheName: CACHE_NAME, ignoreVary: url.pathname.startsWith('/assets/') }).then((cached) => {
      const networkFetch = fetch(request)
        .then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(request, clone)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
