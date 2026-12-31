// Keeps the last version that loaded, so the calculator opens without a connection.
const CACHE = 'dcalc'
const LIMIT = 60
addEventListener('install', () => skipWaiting())
addEventListener('activate', (e) => e.waitUntil(clients.claim()))
addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return
  // Built files carry a hash in their name, so a cached one is never stale.
  e.respondWith(url.pathname.includes('/assets/') ? cached(e) : fresh(e))
})
async function store(request, response) {
  const cache = await caches.open(CACHE)
  await cache.put(request, response)
  const keys = await cache.keys()
  await Promise.all(keys.slice(0, Math.max(0, keys.length - LIMIT)).map((k) => cache.delete(k)))
}
async function fresh(e) {
  try {
    const response = await fetch(e.request)
    if (response.ok) e.waitUntil(store(e.request, response.clone()))
    return response
  } catch (error) {
    const old = await caches.match(e.request)
    if (old) return old
    throw error
  }
}
async function cached(e) {
  return (await caches.match(e.request)) ?? fresh(e)
}
