/* MARO offline shell: core cached on install, the rest cached as used, plus an optional full download. */
var V = 'maro-v3';
var CORE = ['./', 'index.html', 'manifest.webmanifest', 'offline-list.json',
  'deck.js', 'explain2.js', 'explain3.js', 'pharm.js', 'pharm2.js', 'patho.js', 'patho-hl.js',
  'tarek.js', 'i18n.js', 'account.js', 'avatars.js',
  'icons/maro-16.png', 'icons/maro-32.png', 'icons/maro-180.png', 'icons/maro-192.png', 'icons/maro-512.png', 'icons/favicon.ico'];

self.addEventListener('install', function(e){
  e.waitUntil(caches.open(V).then(function(c){
    return Promise.all(CORE.map(function(u){
      return c.add(new Request(u, {cache:'reload'})).catch(function(){ return null; });
    }));
  }).then(function(){ return self.skipWaiting(); }));
});

self.addEventListener('activate', function(e){
  e.waitUntil(caches.keys().then(function(ks){
    return Promise.all(ks.filter(function(k){ return k !== V; }).map(function(k){ return caches.delete(k); }));
  }).then(function(){ return self.clients.claim(); }));
});

self.addEventListener('fetch', function(e){
  var req = e.request;
  if(req.method !== 'GET') return;
  var url = new URL(req.url);
  if(url.origin !== self.location.origin) return;
  e.respondWith(
    caches.open(V).then(function(c){
      return c.match(req, {ignoreSearch: req.mode === 'navigate'}).then(function(hit){
        if(hit) return hit;
        return fetch(req).then(function(res){
          if(res && res.ok && res.type === 'basic'){ var copy = res.clone(); c.put(req, copy).catch(function(){}); }
          return res;
        }).catch(function(){
          if(req.mode === 'navigate') return c.match('index.html');
          return new Response('', {status: 504, statusText: 'offline'});
        });
      });
    })
  );
});

self.addEventListener('message', function(e){
  var d = e.data || {};
  if(d.type === 'prefetch-all'){ e.waitUntil(fill(d.urls || [], e.source)); }
});

function fill(urls, client){
  var done = 0, failed = 0;
  function post(msg){ if(client && client.postMessage) client.postMessage(msg); }
  return caches.open(V).then(function(c){
    return urls.reduce(function(chain, u){
      return chain.then(function(){
        return c.match(u).then(function(hit){
          if(hit){ done++; return; }
          return fetch(u).then(function(res){
            if(res && res.ok) return c.put(u, res.clone()).then(function(){ done++; }).catch(function(){ failed++; });
            failed++;
          }).catch(function(){ failed++; });
        });
      }).then(function(){
        if((done + failed) % 25 === 0) post({type:'prefetch-progress', done: done, failed: failed, total: urls.length});
      });
    }, Promise.resolve()).then(function(){
      post({type:'prefetch-progress', done: done, failed: failed, total: urls.length, finished: true});
    });
  });
}
