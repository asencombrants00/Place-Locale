const version='pl-public-brand-tester1';
const safe=['/assets/frigo-conseils.svg','/assets/saisons.css','/hors-ligne.html','/assets/place-locale-192.png','/assets/place-local-512.png','/assets/place-local.css','/assets/parcours.css'];
self.addEventListener('install',e=>e.waitUntil(caches.open(version).then(c=>c.addAll(safe))));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith('pl-public-')&&key!==version)await caches.delete(key);
 await self.clients.claim()
})()));
self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url);
 if(r.method!=='GET'||u.origin!==location.origin||r.headers.has('authorization'))return;
 if(r.mode==='navigate'){
  e.respondWith(fetch(r).catch(()=>caches.open(version).then(c=>c.match('/hors-ligne.html'))));return
 }
 if(!safe.includes(u.pathname)||u.search)return;
 e.respondWith(caches.open(version).then(async c=>(await c.match(r))||fetch(r)))
});
self.addEventListener('push',e=>{
 if(self.Notification?.permission!=='granted')return;
 e.waitUntil(self.registration.showNotification('Place Local',{body:'Consultez vos nouveautés dans vos notifications.',tag:'pl-activity',icon:'/assets/place-locale-192.png'}))
});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(self.clients.openWindow('/notifications.html'))});
