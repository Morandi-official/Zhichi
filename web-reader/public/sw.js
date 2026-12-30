// Only the public shell can be retained on a shared device. No session, book,
// search or account response is intercepted by this worker.
const prefix = 'zhichi-read-shell-';
const version = prefix + '__READER_REVISION__';
const parts = ['./', 'reader.css', 'reader.js', 'river.svg', 'icon.svg', 'icon-180.png',
  'icon-192.png', 'icon-512.png', 'manifest.webmanifest'];
const shell = new Set(parts.map(key => new URL(key, self.registration.scope).href));
self.addEventListener('install', event => event.waitUntil((async () => {
  const store = await caches.open(version);
  await store.addAll(parts.map(part => new Request(new URL(part,self.registration.scope), {cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const id of await caches.keys()) if (id.startsWith(prefix) && id !== version) await caches.delete(id);
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !shell.has(event.request.url)) return;
  event.respondWith((async () => {
    try { return await fetch(event.request); }
    catch { return (await caches.match(event.request,{cacheName:version})) || Response.error(); }
  })());
});
