// Offline support. Network first, so a new version shows up as soon as you're online.

const CACHE = 'rokapls-shell-v29';
const SHELL = [
  './',
  'index.html',
  'styles.css',
  'wrapped.css',
  'manifest.webmanifest',
  'js/app.js',
  'js/auth.js',
  'js/lock.js',
  'js/sync.js',
  'js/gallery-api.js',
  'js/shrink.js',
  'js/photos.js',
  'js/exif.js',
  'js/month.js',
  'js/music.js',
  'js/standin.js',
  'js/voice.js',
  'js/people.js',
  'js/places.js',
  'js/fit.js',
  'js/tag-input.js',
  'js/search.js',
  'js/store.js',
  'js/stats.js',
  'js/dom.js',
  'js/ui.js',
  'js/sheets.js',
  'js/views/home.js',
  'js/views/history.js',
  'js/views/stats.js',
  'js/views/crew.js',
  'js/views/gallery.js',
  'js/views/calendar.js',
  'js/views/wrapped.js',
  'js/views/wrapped-art.js',
  'js/views/wrapped-demo.js',
  'vendor/tabbar.js',
  'vendor/tabbar.css',
  'fonts/condensed-latin.woff2',
  'fonts/condensed-latin-ext.woff2',
  'fonts/condensed-cyrillic.woff2',
  'fonts/condensed-greek.woff2',
  'icons/icon-192.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      // Other sites on the same github.io origin keep their own caches.
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('rokapls-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const network = fetch(request, { cache: 'no-cache' }).then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    });
    event.waitUntil(network.catch(() => {}));
    const slow = new Promise((resolve) => setTimeout(resolve, 2500));
    const first = await Promise.race([network.catch(() => null), slow]);
    if (first?.ok) return first;
    return (await cache.match(request)) ?? network;
  })());
});
