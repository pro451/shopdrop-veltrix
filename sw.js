const CACHE='shopdrop-v2';const ASSETS=['./','index.html','styles.css','app.js','data.js','store.js','core.js','clerk.js','logo.svg','icon.svg','manifest.webmanifest','offline.html'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);
 if(u.pathname.includes('/api/'))return; // API: network only, app queues retries with idempotency key
 e.respondWith(fetch(e.request).then(r=>{const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));return r;})
  .catch(()=>caches.match(e.request).then(r=>r||caches.match('offline.html'))));});
