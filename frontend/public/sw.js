/*
 * ParkPulse service worker. It keeps the app shell so the site opens offline (in demo mode: the
 * live API needs the network), and shows alerts as system notifications.
 *
 *  - pages: network first (revalidated), falling back to the last index.html seen
 *  - /assets/*: cache first (file names carry a content hash, so they never change)
 *  - other files of the site: cache, refreshed from the network in the background
 *  - anything on another origin (the API, map tiles) is left alone
 */
const SHELL_CACHE = 'parkpulse-shell-v1';
const ASSET_CACHE = 'parkpulse-assets-v1';
const MAX_ASSETS = 80;
const SCOPE = self.registration.scope;
const INDEX = new URL('index.html', SCOPE).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll([INDEX, new URL('manifest.webmanifest', SCOPE).href]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  const keep = [SHELL_CACHE, ASSET_CACHE];
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => !keep.includes(k)).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !request.url.startsWith(SCOPE)) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      // no-cache: always ask the server (a cheap 304 when nothing changed), so a reload never
      // shows the previous release from the browser's HTTP cache.
      fetch(request, { cache: 'no-cache' })
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(SHELL_CACHE).then((cache) => cache.put(INDEX, copy));
          }
          return response;
        })
        .catch(() => caches.match(INDEX).then((cached) => cached || Response.error())),
    );
    return;
  }

  if (url.pathname.includes('/assets/')) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              void caches.open(ASSET_CACHE).then(async (cache) => {
                await cache.put(request, copy);
                // Old releases' files pile up: keep the newest ones.
                const keys = await cache.keys();
                await Promise.all(
                  keys.slice(0, Math.max(0, keys.length - MAX_ASSETS)).map((k) => cache.delete(k)),
                );
              });
            }
            return response;
          }),
      ),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached || Response.error());
      return cached || network;
    }),
  );
});

/** Tapping an alert brings ParkPulse to the front (or opens it). */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => w.url.startsWith(SCOPE));
      return open ? open.focus() : self.clients.openWindow(SCOPE);
    }),
  );
});
