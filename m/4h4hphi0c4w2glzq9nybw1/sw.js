var C='exp-shell-v1';
var SHELL=['./','./manifest.webmanifest'];
self.addEventListener('install',function(e){
  e.waitUntil(caches.open(C).then(function(c){ return c.addAll(SHELL); }).then(function(){ return self.skipWaiting(); }));
});
self.addEventListener('activate',function(e){
  e.waitUntil(self.clients.claim());
});
self.addEventListener('fetch',function(e){
  var u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin) return;
  e.respondWith(
    fetch(e.request).then(function(r){
      var cp=r.clone();
      caches.open(C).then(function(c){ c.put(e.request,cp).catch(function(){}); });
      return r;
    }).catch(function(){
      return caches.match(e.request).then(function(m){ return m||caches.match('./'); });
    })
  );
});
