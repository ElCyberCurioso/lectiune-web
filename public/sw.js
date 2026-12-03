// Service worker: la aplicación funciona sin conexión tras la primera visita.
// HTML: primero la red (para recibir las versiones nuevas); el resto: caché y, si falta, la red.
// Solo se guarda lo del propio sitio; los capítulos de la Biblia ya tienen su caché en IndexedDB.
const CACHE = 'lectiune-v1'
const BASE = new URL('./', self.location).pathname

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll([BASE, `${BASE}manifest.webmanifest`, `${BASE}icono.svg`])))
  self.skipWaiting()
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((claves) => Promise.all(claves.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  )
})

async function primeroRed(peticion) {
  const cache = await caches.open(CACHE)
  try {
    const r = await fetch(peticion)
    if (r.ok) cache.put(peticion, r.clone())
    return r
  } catch {
    return (await cache.match(peticion)) ?? (await cache.match(BASE)) ?? Response.error()
  }
}

async function primeroCache(peticion) {
  const cache = await caches.open(CACHE)
  const guardada = await cache.match(peticion)
  if (guardada) return guardada
  const r = await fetch(peticion)
  if (r.ok) cache.put(peticion, r.clone())
  return r
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) return
  const html = e.request.mode === 'navigate' || url.pathname === BASE || url.pathname.endsWith('.html')
  // Plantillas Word: pueden cambiar, como el HTML
  e.respondWith(html || url.pathname.includes('/plantillas/') ? primeroRed(e.request) : primeroCache(e.request))
})
