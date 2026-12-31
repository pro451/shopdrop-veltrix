const CACHE='shopdrop-v5';const ASSETS=['./','index.html','styles.css','app.js','data.js','store.js','core.js','logo.svg','icon.svg','manifest.webmanifest','offline.html','premium-effects.css','premium-effects.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);
 if(u.pathname.includes('/api/')||e.request.method!=='GET')return; // API: network only, app queues retries with idempotency key
 e.respondWith(fetch(e.request).then(r=>{const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));return r;})
  .catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||caches.match('offline.html'))));});
/* banner notification tap: focus existing tab + tell app to resume/retry */
self.addEventListener('notificationclick',e=>{e.notification.close();
 const url=(e.notification.data&&e.notification.data.url)||'./#/orders';
 e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(cs=>{
  for(const c of cs){c.postMessage({type:'shopdrop-resume'});if('focus' in c)return c.focus();}
  return clients.openWindow(url);}));});
self.addEventListener('push',e=>{let d={};try{d=e.data?e.data.json():{};}catch(_){}
 e.waitUntil(self.registration.showNotification(d.title||'Shop Drop',
  {body:d.body||'Order update',icon:'icon.svg',data:{url:d.url||'./#/orders'}}));});
/* background sync after call/airplane-mode: wake app to retry order+uploads */
self.addEventListener('sync',e=>{if(e.tag==='shopdrop-retry')
 e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true})
  .then(cs=>cs.forEach(c=>c.postMessage({type:'shopdrop-resume'}))));});
