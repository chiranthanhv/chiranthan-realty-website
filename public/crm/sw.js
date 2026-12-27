const CACHE='cr-slv-crm-v10';
const BASE=new URL('./',self.location.href).pathname;
const SHELL=['','index.html','manifest.webmanifest','/.netlify/functions/crm-icon?name=icon-192.png','/.netlify/functions/crm-icon?name=icon-512.png','/.netlify/functions/crm-icon?name=apple-touch-icon.png'].map(p=>p.startsWith('/')?p:BASE+p);
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url);
  if(e.request.method!=='GET'||url.origin!==location.origin) return;
  if(url.pathname.startsWith('/api/')||url.pathname.startsWith('/.netlify/functions/')) return; // never cache CRM API
  if(e.request.mode==='navigate'){
    e.respondWith(fetch(e.request).then(r=>{const copy=r.clone();caches.open(CACHE).then(c=>c.put(BASE+'index.html',copy));return r}).catch(()=>caches.match(BASE+'index.html')));
    return;
  }
  e.respondWith(caches.match(e.request).then(hit=>hit||fetch(e.request).then(r=>{if(r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy))}return r})));
});
