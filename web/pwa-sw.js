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
