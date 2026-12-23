/* MARO offline shell — cache the app, keep it light. */
var V = 'maro-crunch-v11';
var CORE = ['./', 'index.html', 'styles.css', 'app.js', 'data/crunch-data.js',
  'manifest.webmanifest', 'avatars.js', 'friends.js', 'icons/maro-180.png', 'icons/maro-192.png', 'icons/maro-512.png',
  'icons/maro-32.png', 'icons/favicon.ico'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(V).then(function (c) { return c.addAll(CORE); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== V; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;
  var isDoc = req.mode === 'navigate' || /\.(html|js|css|json|webmanifest)$/.test(url.pathname);
  if (isDoc) {
    e.respondWith(fetch(req).then(function (r) {
      var copy = r.clone();
      caches.open(V).then(function (c) { c.put(req, copy); });
      return r;
    }).catch(function () { return caches.match(req).then(function (m) { return m || caches.match('index.html'); }); }));
  } else {
    e.respondWith(caches.match(req).then(function (m) {
      return m || fetch(req).then(function (r) {
        var copy = r.clone();
        caches.open(V).then(function (c) { c.put(req, copy); });
        return r;
      });
    }));
  }
});
