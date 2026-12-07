const cacheName='daily-hertzwu-v2.1-yellow-cat';
const files=['./index.html','./cloud.js','./supabase.js','./manifest.webmanifest','./yellow-cat-180.png','./yellow-cat-192.png','./yellow-cat-512.png'];
self.oninstall=e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll(files)));
self.onactivate=e=>e.waitUntil(Promise.all(['daily-v1','daily-hertzwu-v2.1','daily-hertzwu-v2.1-icon2'].map(k=>caches.delete(k))).then(()=>self.clients.claim()));
self.onfetch=e=>{
 if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return;
 const path=e.request.mode==='navigate'?'./index.html':e.request;
 e.respondWith(caches.open(cacheName).then(async c=>(await c.match(path))||fetch(e.request)));
};
self.onpush=e=>e.waitUntil(self.registration.showNotification('每日待办',{body:'到提醒时间了，打开待办查看。',tag:e.data?.text(),icon:'./yellow-cat-192.png'}));
self.onnotificationclick=e=>{e.notification.close();e.waitUntil(clients.openWindow(self.registration.scope))};
