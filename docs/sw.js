// Cache only this app's own files, not other sites on the same GitHub Pages host.
const scope = self.registration.scope;
const prefix = `qs-biochem:${scope}:`;
const revision = 'a69b52d4945391f7';
const cacheName = prefix + revision;
const assets = ["index.html","manifest.webmanifest","icon-192.png","icon-512.png"].map(name => new URL(name, scope).href);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(assets.map(url => new Request(`${url}?v=${revision}`, {cache: 'reload'})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await self.clients.claim();
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
    }
  })());
});
self.addEventListener('message', event => {
  if (event.data !== 'verify' || !event.ports[0]) return;
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    const hits = await Promise.all(assets.map(url => cache.match(url, {ignoreSearch: true})));
    event.ports[0].postMessage(hits.every(Boolean) ? 'ready' : 'missing');
  })());
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = url.hash = '';
  const file = url.href === scope ? new URL('index.html', scope).href : url.href;
  if (!assets.includes(file)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(file, {ignoreSearch: true}) || fetch(event.request);
  })());
});
