// Website-only worker. Never cache personalized pages, credentials or APIs.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil((async()=>{
  if(self.registration.navigationPreload)await self.registration.navigationPreload.enable().catch(()=>{});
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.mode !== 'navigate') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin ||
      (url.pathname !== '/sayt' && !url.pathname.startsWith('/sayt/'))) return;
  event.respondWith((event.preloadResponse||Promise.resolve()).catch(()=>null).then(response=>response||fetch(request)).catch(() => new Response(
    '<!doctype html><html lang="uz"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VibeGo</title><body style="font:18px system-ui;padding:28px;background:#090e1b;color:white"><h1>Internet ulanmagan</h1><p>VibeGo xizmatlari uchun internet kerak.</p><a style="color:#ffca70" href="/sayt">Qayta urinib ko‘ring</a></body></html>',
    {status:503, headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}}
  )));
});

// Only the approved VibeGo LIVE alert is supported. Never open external URLs.
self.addEventListener('push', event => {
 let payload;try{payload=event.data?.json();}catch{return;}
 if(payload?.url!=='/sayt/live'||payload?.tag!=='vibego-live')return;
 event.waitUntil(self.registration.showNotification('VibeGo LIVE 🔴',{
  body:'Administrator jonli efirni boshladi. Tomosha qilish uchun bosing.',icon:'/web/pwa-192.png',badge:'/web/pwa-192.png',tag:'vibego-live',data:{url:'/sayt/live'},renotify:false
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();if(event.notification.data?.url!=='/sayt/live')return;
 event.waitUntil((async()=>{const url=new URL('/sayt/live',self.location.origin).href;
  const all=await clients.matchAll({type:'window',includeUncontrolled:true});
  for(const client of all)if(client.url===url&&'focus' in client)return client.focus();
  return clients.openWindow(url);
 })());
});
