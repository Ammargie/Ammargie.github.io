/* StudyDeck service worker: offline shell, cards included (app.js carries the deck). */
var C = 'studydeck-v33';
var SHELL = ['./', './index.html', './app.js', './imn311.js', './styles.css', './micro-quiz.html', './micro-quiz-133.html', './manifest.json', './icon-192.png', './icon-512.png', './icon-180.png'];

/* the page asks for app.js?v=NN to bust the CDN; offline we key on the bare path */
function keyFor(req) {
  var u = new URL(req.url);
  if (/\/(app\.js|styles\.css)$/.test(u.pathname)) return u.origin + u.pathname;
  return req;
}

self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open(C).then(function (c) {
    return Promise.all(SHELL.map(function (u) { return c.add(u).catch(function () {}); }));
  }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== C; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var u = new URL(req.url);
  if (u.origin !== self.location.origin) return;   // Supabase and anything else stays live

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(C).then(function (c) { c.put('./index.html', copy); });
        return res;
      }).catch(function () {
        return caches.match('./index.html').then(function (m) { return m || caches.match('./'); });
      })
    );
    return;
  }

  var key = keyFor(req);
  e.respondWith(caches.match(key).then(function (hit) {
    var net = fetch(req).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        caches.open(C).then(function (c) { c.put(key, copy); });
      }
      return res;
    }).catch(function () { return hit; });
    return hit || net;
  }));
});
