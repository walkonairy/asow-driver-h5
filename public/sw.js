const APP_CACHE = 'asow-driver-app-v2';
const OFFLINE_CACHE = 'asow-driver-offline';
const DRIVER_PREFIX = '/driver/';
const DRIVER_HOME = '/driver/';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(cacheNames
      .filter((name) => name.startsWith('asow-driver-app-') && name !== APP_CACHE)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(DRIVER_PREFIX)) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(APP_CACHE);
          await cache.put(DRIVER_HOME, response.clone());
        }
        return response;
      } catch {
        return (await caches.match(DRIVER_HOME)) || Response.error();
      }
    })());
    return;
  }

  if (url.pathname.includes('/audio/')) {
    event.respondWith((async () => {
      const offlineCache = await caches.open(OFFLINE_CACHE);
      return (await offlineCache.match(request)) || fetch(request);
    })());
    return;
  }

  if (url.pathname.startsWith('/driver/_next/') || url.pathname.startsWith('/driver/garage/') || url.pathname === '/driver/favicon.svg' || url.pathname === '/driver/og.png') {
    event.respondWith((async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(APP_CACHE);
        await cache.put(request, response.clone());
      }
      return response;
    })());
  }
});
