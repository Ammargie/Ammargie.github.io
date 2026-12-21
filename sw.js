/* MARO offline shell: core cached on install, the rest cached as used, plus an optional full download. */
var V = 'maro-v24';
var CORE = ['./', 'index.html', 'manifest.webmanifest', 'offline-list.json',
  'deck.js', 'explain2.js', 'explain3.js', 'pharm.js', 'pharm2.js', 'patho.js', 'patho-hl.js',
  'tarek.js', 'years.js', 'exams.js', 'mcq.js', 'i18n.js', 'account.js', 'avatars.js', 'labousa.js',
  'icons/maro-16.png', 'icons/maro-32.png', 'icons/maro-180.png', 'icons/maro-192.png', 'icons/maro-512.png', 'icons/favicon.ico',
  'icons/maro-gold-180.png', 'icons/tarek-360.png'];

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
  var external = /(^|\.)(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net)$/.test(url.hostname);
  if(url.origin !== self.location.origin && !external) return;
  if(external){
    /* the font and the supabase script: cache first, so the type and the account panel survive offline */
    e.respondWith(caches.open(V).then(function(c){
      return c.match(req).then(function(hit){
        if(hit) return hit;
        return fetch(req).then(function(res){ c.put(req, res.clone()).catch(function(){}); return res; });
      });
    }));
    return;
  }
  /* the page itself always tries the network first, so a new version shows up at once;
     everything else is cache first. Offline, both fall back to the cache. */
  if(req.mode === 'navigate'){
    e.respondWith(
      caches.open(V).then(function(c){
        /* no-cache: the page is always revalidated with the server, so a new build is
           never hidden behind the browser's own http cache. Offline it falls back below. */
        return fetch(new Request(req.url, {cache:'no-cache'})).then(function(res){
          if(res && res.ok){ c.put('index.html', res.clone()).catch(function(){}); }
          return res;
        }).catch(function(){
          return c.match(req, {ignoreSearch:true}).then(function(hit){ return hit || c.match('index.html'); });
        });
      })
    );
    return;
  }
  /* the code itself (scripts, styles, the manifest) always tries the network first, so an
     installed app picks up a new build on its next open instead of running an old one forever.
     images, fonts and the rest stay cache first, and everything falls back to the cache offline. */
  /* the build stamp must never come from a cache: it is how the page learns a new build exists */
  if(/\/build\.json$/.test(url.pathname)){
    e.respondWith(fetch(new Request(req.url, {cache:'no-store'})).catch(function(){ return caches.open(V).then(function(c){ return c.match(req); }); }));
    return;
  }
  var isCode = /\.(js|css|webmanifest)$/.test(url.pathname) || url.pathname.slice(-1) === '/';
  e.respondWith(
    caches.open(V).then(function(c){
      if(isCode){
        return fetch(new Request(req.url, {cache:'no-cache'})).then(function(res){
          if(res && res.ok && res.type === 'basic'){ var copy = res.clone(); c.put(req, copy).catch(function(){}); }
          return res;
        }).catch(function(){
          return c.match(req, {ignoreSearch:true}).then(function(hit){
            if(hit) return hit;
            if(req.mode === 'navigate') return c.match('index.html');
            return new Response('', {status: 504, statusText: 'offline'});
          });
        });
      }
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
  if(d.type === 'skip-waiting'){ self.skipWaiting(); return; }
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
