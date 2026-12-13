// Prosty service worker: aplikacja działa offline.
// Strona: najpierw sieć (świeża wersja), bez sieci z pamięci. Pliki z hashem: z pamięci.
const CACHE = 'kawa-v1'
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return
  const isPage = req.mode === 'navigate'
  e.respondWith((async () => {
    const cache = await caches.open(CACHE)
    if (!isPage) {
      const hit = await cache.match(req)
      if (hit) return hit
    }
    try {
      const res = await fetch(req)
      if (res.ok) cache.put(req, res.clone())
      return res
    } catch {
      return (await cache.match(req)) || (isPage ? cache.match('./') : Response.error())
    }
  })())
})
