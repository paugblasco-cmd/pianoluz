/* Service worker: la app funciona sin conexión y guarda el sonido de piano descargado */
const CACHE = 'pianoluz-v1';
const SHELL = ['./', 'index.html', 'css/style.css', 'js/util.js', 'js/midi.js', 'js/songs.js', 'js/audio.js', 'js/input.js', 'js/player.js', 'js/app.js', 'manifest.webmanifest', 'icons/icon.svg'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const isSample = /salamander\/.+\.mp3$/.test(url.pathname);
  if (url.origin === location.origin) {
    // Red primero para tener siempre la última versión; caché si no hay conexión
    e.respondWith(fetch(e.request).then((r) => { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request)));
  } else if (isSample) {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); return r; })));
  }
});
