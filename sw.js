// Offline app shell. Bump VERSION here AND in app.js on every change: the phone then fetches
// the new files in the background and uses them the next time the app is opened.
const VERSION = 'v6';
const SHELL = ['./', 'index.html', 'app.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/wordmark.png'];

self.addEventListener('install', e => {
  // cache: 'reload' skips the browser's HTTP cache so a new VERSION really gets new files.
  e.waitUntil(caches.open(VERSION)
    .then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Cache first, so a weak show-floor signal never makes the app wait.
// A fresh copy is fetched in the background and used on the next launch.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const fresh = fetch(e.request)
    .then(r => { if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); } return r; });
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fresh));
  e.waitUntil(fresh.catch(() => {}));
});
