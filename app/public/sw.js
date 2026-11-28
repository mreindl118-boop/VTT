// mistLAB service worker: cache-first for same-origin GETs so built packs work offline.
// Asset packs by chapter (M2+) are precached via postMessage({ type: 'cache-pack', urls }).
const CACHE = 'mistlab-v2';
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest', './icon.svg']))); self.skipWaiting(); });
// A newer worker drops the older cache and reloads the open pages once, so a page served from the old cache does not
// stay on the old build.
self.addEventListener('activate', (e) => { e.waitUntil((async () => {
  const ks = await caches.keys();
  const stale = ks.filter((k) => k !== CACHE && !k.startsWith('mistlab-books-'));
  await Promise.all(stale.map((k) => caches.delete(k)));
  await self.clients.claim();
  if (stale.length) for (const c of await self.clients.matchAll({ type: 'window' })) { try { await c.navigate(c.url); } catch { /* the page reloads by hand */ } }
})()); });
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // ignoreVary: the page loads its module script with crossorigin and the server may send 'Vary: Origin', while copies
  // saved by cache-pack were fetched without an Origin header; they are the same file.
  // The page itself comes from the network when there is one (so a new build shows on reload), the cache offline.
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || Response.error())));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: req.mode === 'navigate', ignoreVary: true }).then((hit) => {
    const net = fetch(req).then((res) => {
      // Copy before the page reads the body: a clone taken later, after the body is used, throws and nothing is kept.
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}); }
      return res;
    });
    if (hit) { net.catch(() => {}); return hit; }
    return net;
  }));
});
self.addEventListener('message', (e) => {
  if (e.data?.type !== 'cache-pack') return;
  // Optional: a named 'mistlab-books-*' cache (kept across updates) and a reply port that hears when it is done.
  const name = typeof e.data.cache === 'string' && e.data.cache.startsWith('mistlab-books-') ? e.data.cache : CACHE;
  const done = caches.open(name).then((c) => c.addAll(e.data.urls));
  if (e.waitUntil) e.waitUntil(done.catch(() => {}));
  const port = e.ports && e.ports[0];
  if (port) done.then(() => port.postMessage({ ok: true }), (err) => port.postMessage({ ok: false, error: String(err) }));
});
