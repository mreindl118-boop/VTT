// This hosted copy keeps no service worker: an older worker's cached page hid new builds. This one clears the old
// caches, removes itself and reloads the open pages.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => { e.waitUntil((async () => {
  for (const k of await caches.keys()) if (/^mistlab-v\d+$/.test(k)) await caches.delete(k);
  await self.clients.claim();
  const cs = await self.clients.matchAll({ type: 'window' });
  await self.registration.unregister();
  for (const c of cs) { try { await c.navigate(c.url); } catch { /* reloads by hand */ } }
})()); });
