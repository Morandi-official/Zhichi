// Only retire the previous public shell. Private books and API replies always
// travel directly to the authenticated origin, never through a worker cache.
const revision = '__READER_REVISION__'
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const id of await caches.keys()) {
    if (id.startsWith('zhichi-read-shell-')) await caches.delete(id)
  }
  await self.clients.claim()
})()))
