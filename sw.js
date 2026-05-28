const CACHE = 'contaroja-v2';
const CORE = ['./','./index.html','./styles.css','./app.js','./manifest.json','./icons/icon-192.png','./icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if(e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  // Firebase / Google APIs: no interceptar (Firestore gestiona su propio offline)
  if(/(googleapis|gstatic|firebaseio|firebase|cloudfunctions)\.com/.test(url.hostname)) return;

  // Misma‑origen y CDNs estáticos: cache‑first con actualización en segundo plano
  e.respondWith(
    caches.match(e.request).then(hit => {
      const fetchPromise = fetch(e.request).then(res => {
        if(res && res.status===200 && (url.origin === location.origin)){
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy)).catch(()=>{});
        }
        return res;
      }).catch(()=> hit || caches.match('./index.html'));
      return hit || fetchPromise;
    })
  );
});
