// Change this on every release so phones pick up the new files.
const VERSION = 'v10';
const APP_CACHE = `outfit-app-${VERSION}`;
const LIBRARY_CACHE = 'outfit-library-1.7.0';
const LIBRARY_HOSTS = ['esm.sh', 'staticimgly.com', 'cdn.jsdelivr.net', 'huggingface.co', 'hf.co'];
const isLibraryHost = (hostname) => LIBRARY_HOSTS.some((host) => hostname === host || hostname.endsWith('.' + host));

const PRECACHE = [
  './',
  'styles.css',
  'manifest.webmanifest',
  'icons/icon-180.png',
  'icons/icon-512.png',
  'js/app.js',
  'js/backup.js',
  'js/clothing.js',
  'js/clothing-model.js',
  'js/crash-guard.js',
  'js/gemini.js',
  'js/model-gate.js',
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
  // Requests for part of a file can't be stored, so they go straight to the network.
  if (request.headers.has('range')) return fetch(request);
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) return cached;
  const response = await fetch(request);
  if (response.status === 200) {
    try {
      await cache.put(request, response.clone());
    } catch {
      // Not being able to store a download must never stop it reaching the app.
    }
  }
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
  if (isLibraryHost(url.hostname)) event.respondWith(cacheFirst(event.request, LIBRARY_CACHE));
  else if (url.origin === self.location.origin && !url.pathname.includes('/tests/')) event.respondWith(appFile(event.request));
});
