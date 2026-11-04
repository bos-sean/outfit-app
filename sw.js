// Change this on every release so phones pick up the new files.
const VERSION = 'v4';
const APP_CACHE = `outfit-app-${VERSION}`;
const LIBRARY_CACHE = 'outfit-library-1.7.0';
const LIBRARY_HOSTS = ['esm.sh', 'staticimgly.com'];

const PRECACHE = [
  './',
  'styles.css',
  'manifest.webmanifest',
  'icons/icon-180.png',
  'icons/icon-512.png',
  'js/app.js',
  'js/backup.js',
  'js/colour.js',
  'js/cutout.js',
  'js/db.js',
  'js/gestures.js',
  'js/mannequin.js',
  'js/outfit-state.js',
  'js/placement-editor.js',
  'js/rules.js',
  'js/shell.js',
  'js/suggest.js',
  'js/ui.js',
  'js/screens/add-item.js',
  'js/screens/outfit.js',
  'js/screens/saved.js',
  'js/screens/wardrobe.js',
];

self.addEventListener('install', (event) => {
  const fresh = PRECACHE.map((file) => new Request(file, { cache: 'reload' }));
  event.waitUntil(caches.open(APP_CACHE).then((cache) => cache.addAll(fresh)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((name) => name !== APP_CACHE && name !== LIBRARY_CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

async function appFile(request) {
  const cache = await caches.open(APP_CACHE);
  const cached = await cache.match(request.mode === 'navigate' ? './' : request);
  return cached ?? fetch(request);
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (LIBRARY_HOSTS.includes(url.hostname)) event.respondWith(cacheFirst(event.request, LIBRARY_CACHE));
  else if (url.origin === self.location.origin && !url.pathname.includes('/tests/')) event.respondWith(appFile(event.request));
});
