const cacheName = 'hall7-offline-v1'
const offlinePage = '/offline.html'

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName)
    .then((cache) => cache.add(new Request(offlinePage, { cache: 'reload' })))
    .then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key.startsWith('hall7-offline-') && key !== cacheName)
      .map((key) => caches.delete(key))))
    .then(() => self.clients.claim()))
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || request.mode !== 'navigate' || url.origin !== self.location.origin
    || url.pathname.startsWith('/api/') || url.pathname === '/api') return

  // Only the static offline page enters Cache Storage. All live data uses the network.
  event.respondWith(fetch(request).catch(async () => (await caches.match(offlinePage, { cacheName })) || Response.error()))
})
