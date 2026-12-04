/* Bills Checklist v10. Network-first for pages so the Home Screen app picks up new HTML. */
var CACHE_NAME = 'bills-checklist-v10';
self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;
  var accept = request.headers.get('accept') || '';
  var isPage = request.mode === 'navigate' || accept.indexOf('text/html') !== -1;
  if (!isPage) return;
  event.respondWith(
    fetch(request, { cache: 'no-store' }).catch(function () {
      return caches.match(request);
    })
  );
});
