import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { canEnterSite } from '../me.js';
import { createNameEmoji } from './name-emoji.js';
import { prepareRegistration } from '../profile.js';
import { createWebsitePremium } from './site-premium.js';
import { createPremiumExport } from './site-premium-files.js';
import { createSiteFeed } from './site-feed.js';
import { createSitePreferences } from './site-preferences.js';
import { createWebSessions } from './web-session.js';
import { createReferralHandler } from './site-referrals.js';
import { createRamadanHandler } from './ramadan-calendar.js';
import {createPrayerTimesHandler} from './prayer-times.js';
import { createNearbyPlaces,nearbyCities } from './nearby-places.js';
import { createSiteOperations } from './site-operations.js';
import { createSiteAds } from './site-ads.js';
import { createSiteSupport } from './site-support.js';
import { createAdminUsers } from './admin-users.js';
import { createFilms } from './site-films.js';
import {createLatestMusic} from './latest-music.js';
import { createReels } from './site-reels.js';
import { installAdminApp } from './admin-app.js';
import { createSiteModeration } from './site-moderation.js';
import { personalConnectionAvailable } from './personal-connection.js';
import { websiteServices as services,fastRoutes } from '../../web/catalog.js';
import { directoryPreview,nativeDirectoryManifest } from '../../web/directory.js';
import { TELEGRAM_WEBHOOK_DOMAIN } from '../telegram-webhook-owner.js';

const root=new URL('../../',import.meta.url);
const read=file=>readFileSync(new URL(file,root),'utf8');
const websiteHost=host=>host==='vibego.uz'||host==='www.vibego.uz';
const ids=new Set([...services.map(s=>s[0]),'policy','admin','profile','feed','premium','invite','registrations']);
const assets=new Set(['catalog.js','directory.js','passkey.js','bot.js','bot.css','portal.js','services.js','theme.css','mark.svg','city.svg','symbols.svg','dictionary.js','dictionary.css','referrals.js','moderation.js','firebase-google.js','firebase-sdk.js','films.js','support.js','nearby-places.js','ads.js','ramadan.js','ramadan-cities.js','ramadan.css','live.js','live.css','live-alert.js','live-alert.css','live-push.js']);
for(const name of ['feed.js','feed.css','premium.js','premium.css','premium-files.js','dating-next.js','dating-next.css'])assets.add(name);
for(const name of ['name-emoji.js','preference-model.js','personal.js','personal.css','settings.js','settings.css','personal-connection.js','home-stories.js'])assets.add(name);
for(const name of ['direct.js','direct-keys.js','direct.css','direct-rtc.js','direct-relay.js','direct-audio.js','direct-ring.js','direct-transfer.js'])assets.add(name);
for(const name of ['registration.js','registration.css','birth-date.js'])assets.add(name);
for(const name of ['chorvoq.js','chorvoq.webp','menu-icons.webp','chorvoq-mobile.webp','menu-icons-mobile.webp','samarqand.webp','buxoro.webp'])assets.add(name);
for(const name of ['guide.js','school.js','practice.js','learning.css','learning-ui.js'])assets.add(name);
for(const name of ['life.js','life.css','life-game.js','life-art.js','tv.js','tv.css'])assets.add(name);
for(const name of ['vibego.webmanifest','pwa-192.png','pwa-512.png','pwa-install.js','pwa-install.css','pwa-sw.js'])assets.add(name);
const json=value=>JSON.stringify(value).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026');
function privatePage(res){
  res.set('Cache-Control','private, no-store');
  res.set('Referrer-Policy','same-origin');
  res.set('X-Content-Type-Options','nosniff');
  res.set('X-Frame-Options','DENY');
  res.set('Content-Security-Policy',"object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
}
export function installPortal(app,{openPreferences,openFeed,openPremium=openPreferences,openSessions=prepareRegistration,sharedRate=null}={}){
  const moderation=createSiteModeration({open:openSessions});
  const login=createWebSessions({member:canEnterSite,openSessions,moderation,sharedRate});
  // Start loading the website during HTML transfer, not after parsing the
  // service UI. Static representations are bounded by the route allowlist.
  const compressed=new Map();
  // Version only public image assets. A fresh build's CSS references the
  // new content hash, so repeat visits reuse the images without a round trip.
  const imageHashes=new Map([...assets].filter(name=>name.endsWith('.webp')).map(name=>[
    name,createHash('sha256').update(readFileSync(new URL('web/'+name,root))).digest('hex').slice(0,20)
  ]));
  const versionImages=css=>css.replace(/\/web\/([a-z0-9-]+\.webp)(?=['"])/g,(url,name)=>imageHashes.has(name)?url+'?v='+imageHashes.get(name):url);
  const cssFiles=new Map([...assets].filter(name=>name.endsWith('.css')).map(name=>[name,versionImages(read('web/'+name))]));
  const cities=Object.entries(nearbyCities), options=rows=>rows.map(([id,c])=>'<option value="'+c.label+'" data-city="'+id+'">'+c.label+'</option>').join('');
  const cityOptions='<option value="" selected>Shaharni tanlang</option><optgroup label="Rossiya">'+options(cities.slice(0,5))+'</optgroup><optgroup label="O‘zbekiston">'+options(cities.slice(5))+'</optgroup>';
  const placeCategories=[
    ['food','🍲','O‘zbek oshxonalari'],['hair','💈','O‘zbek sartaroshlari'],['mosque','🕌','Masjid va namozxonalar'],
    ['halal','🛒','Halol do‘konlar'],['doctor','🩺','O‘zbek tilida gaplashadigan shifokorlar'],['car','🔧','Avtoservislar']
  ];
  const nearbyMarkup='<label for="nearPlace">Shahar</label><div class="nearControls"><select id="nearPlace" onchange="nearReset()">'+cityOptions+'</select><button id="nearGPS" type="button" onclick="nearLocate()">◎ Yaqinimda</button></div>'+
    '<p id="nearNote" role="status">Shahar va xizmatni tanlang. Joylar manzil va koordinatalar bilan chiqadi.</p>'+
    placeCategories.map(([id,icon,label])=>'<button type="button" class="nearRow" data-category="'+id+'" onclick="nearSearch(this)" aria-expanded="false"><i>'+icon+'</i>'+label+'<b>⌄</b></button>').join('')+
    '<div id="nearMap" hidden><div class="nearHead"><strong id="nearTitle"></strong><button type="button" aria-label="Ro‘yxatni yopish" onclick="nearCloseMap(true)">✕</button></div><div id="nearFrame"></div><div id="nearMapFoot"><span id="nearStatus" role="status"></span><button type="button" onclick="nearSearch(nearActive)">Yangilash</button></div></div>';
  const nearbyLogic=`
function nearLocate(){
 nearCloseMap();
 const seq=++nearRequest;
 const fail=()=>{if(seq===nearRequest){nearCoords='';nearEl('Note').textContent='Joylashuv olinmadi. Shaharni tanlab davom eting.'}};
 if(!navigator.geolocation)return fail();
 if(!confirm('Yaqin joylarni izlash uchun taxminiy joylashuv (taxminan 2 km katak) qidiruvga yuboriladi. Aniq GPS va joylashuv tarixi yuborilmaydi. Davom etasizmi?'))return;
 nearEl('Note').textContent='Joylashuv aniqlanmoqda…';
 navigator.geolocation.getCurrentPosition(({coords})=>{
   if(seq!==nearRequest)return;
   nearCoords={lat:Math.round(coords.latitude*50)/50,lon:Math.round(coords.longitude*50)/50};
   nearEl('Place').value='';
   nearEl('Note').textContent='Taxminiy joy tayyor. Qidirish uchun xizmatni tanlang.';
 },fail,{enableHighAccuracy:false,timeout:10000,maximumAge:60000});
}
function nearSearch(button){
 if(!button||!button.dataset.category)return;
 nearCloseMap();nearEl('Panel').hidden=true;nearActive=button;
 const seq=++nearRequest, map=nearEl('Map'), status=nearEl('Status');
 button.setAttribute('aria-expanded','true');
 nearEl('Title').textContent=button.textContent.replace('⌄','').trim();
 status.textContent='Joylar qidirilmoqda…';map.hidden=false;map.scrollIntoView({block:'start'});
 const city=nearEl('Place').selectedOptions[0]?.dataset.city;
 import('/web/nearby-places.js').then(m=>m.loadNearby({city,category:button.dataset.category,grid:nearCoords||null,frame:nearEl('Frame'),status,isCurrent:()=>seq===nearRequest&&nearActive===button})).catch(()=>{
   if(seq===nearRequest&&nearActive===button)status.textContent='Joylar yuklanmadi. Yangilashni bosing.';
 });
}
`;
  const original=read('index.html')
    .replace('</head>','<link rel="stylesheet" href="/web/dating-next.css"></head>')
    .replace('</body>','<script src="/web/dating-next.js"></script></body>')
    .replace(/(<section class="page" id="nearby">\s*<h2>Vibe Yaqinim<\/h2>)[\s\S]*?(?=<button class="nearRow" onclick="nearPeople\(\)">)/,(_,head)=>head+nearbyMarkup)
    .replace(/function nearLocate\(\)\{[\s\S]*?(?=function nearPeople\(\)\{)/,nearbyLogic)
    .replace("if(match)nearEl('City').value=match.value;", "if(match)nearEl('City').value=match.value;else if(!nearEl('Place').value){nearEl('City').selectedIndex=-1;nearEl('List').textContent='Shaharni tanlang.';return;}")
    .replace('Xizmatni tanlang. Xarita shu yerda ochiladi.','Shahar va xizmatni tanlang. Joylar manzil va koordinatalar bilan chiqadi.');
  // Website-only public code. The exact build URL lets installed PWAs and
  // browsers keep the runtime between launches. Never include request data.
  const staticCode=new Map([...assets].filter(name=>name.endsWith('.js')&&name!=='pwa-sw.js').map(name=>[name,read('web/'+name)]));
  const largeScripts=[...original.matchAll(/<script>([\s\S]*?)<\/script>/g)].filter(m=>m[1].length>5000);
  largeScripts.forEach((m,i)=>staticCode.set('runtime-'+i+'.js',m[1]));
  const build=createHash('sha256').update(JSON.stringify([...staticCode])).update(JSON.stringify([...cssFiles])).update(original).update(read('talaba/style.css')).update(read('api/_lib/web-portal.js')).digest('hex').slice(0,20);
  const staticUrl=name=>'/web/v/'+build+'/'+name;
  for(const [name,source] of staticCode){
    staticCode.set(name,source.replace(/import\((['"])(?:\/web\/)([a-z0-9-]+\.js)\1\)/g,(m,q,file)=>staticCode.has(file)?'import('+q+staticUrl(file)+q+')':m));
  }
  const staticGzip=new Map([...staticCode].map(([name,source])=>[name,gzipSync(source,{level:6})]));
  const staticStyles=new Map(),styleGzip=new Map();
  const earlyModules=['personal','registration','passkey','name-emoji','preference-model','birth-date','chorvoq'];
  const earlyPreloads=earlyModules.map(file=>'<link rel="modulepreload" href="'+staticUrl(file+'.js')+'">').join('');
  const preloads=['portal','catalog','services','directory',...earlyModules].map(file=>
    '<link rel="modulepreload" href="'+staticUrl(file+'.js')+'">').join('')+
    largeScripts.map((_,i)=>'<link rel="preload" href="'+staticUrl('runtime-'+i+'.js')+'" as="script">').join('');
  const versionWebsite=html=>html.replace(/((?:src|href)=")\/web\/([a-z0-9-]+\.js)"/g,(m,prefix,name)=>staticCode.has(name)?prefix+staticUrl(name)+'"':m)
    // All styles here are public and have explicit same-origin absolute asset URLs.
    .replace(/<link rel="stylesheet" href="\/web\/([a-z0-9-]+\.css)">/g,(m,name)=>cssFiles.has(name)?'<style data-site-css="'+name+'">'+cssFiles.get(name)+'</style>':m);
  // Keep the original Mini App unchanged. On the website, gather the
  // legacy styles that were placed after the body into the same head.
  const closingHead=original.indexOf('</head>');
  const lateStyles=[];
  const early=original.slice(0,closingHead),tail=original.slice(closingHead).replace(/<style id="(?:viewpay-region-scroll-fix|viewpay-fixed-card-inner-scroll-v2|viewpay-complete-wizard-layout|vibe-serials-design|serials-single-back-fix|fixed-header-and-serial-back-fix)">[\s\S]*?<\/style>/g,css=>{lateStyles.push(css);return ''});
  let siteSource=early+lateStyles.join('\n')+tail;
  largeScripts.forEach((m,i)=>{siteSource=siteSource.replace(m[0],()=>'<script src="'+staticUrl('runtime-'+i+'.js')+'"></script>')});
  siteSource=siteSource.replace('<link rel="stylesheet" href="/talaba/style.css">',()=>'<style data-site-css="student">'+read('talaba/style.css')+'</style>');
  const siteStyles=['theme.css','personal.css'].map(name=>'<style id="site-'+name+'">'+cssFiles.get(name)+'</style>').join('');
  function sendPage(req,res,html,publicKey){
    res.type('html').vary('Accept-Encoding');
    if(req.acceptsEncodings('gzip','identity')!=='gzip')return res.send(html);
    if(!publicKey){
      // Signed pages include a unique request token, never store the
      // compressed representation or place it in a shared response cache.
      // Only a fixed allowlisted page ID is used, not reflected query input.
      const bytes=gzipSync(html,{level:4});
      res.set('Content-Encoding','gzip').set('Content-Length',String(bytes.length));
      return res.end(bytes);
    }
    if(!compressed.has(publicKey))compressed.set(publicKey,gzipSync(html,{level:5}));
    res.set('Content-Encoding','gzip').send(compressed.get(publicKey));
  }
  const brand=read('web/brand.html').trim();
  // The direct school launch contains no social, dating or adult sections.
  const school=read('web/school-mini.html').replace('<!--web:brand-->',()=>brand);
  const life=read('web/life-mini.html').replace('<!--web:brand-->',()=>brand);
  const directory=read('web/directory.html');
  const header=read('web/header.html').replace('<!--web:brand-->',()=>brand);
  const shell=read('web/home.html').replace('<!--web:header-->',()=>header).replace('</head>',earlyPreloads+'</head>');
  const feed=shell.replace('<!--web:directory-->',()=>read('web/feed.html'))
    .replace('<title>VibeGo.uz — Hammasi bir joyda!</title>','<title>Lenta — VibeGo.uz</title>')
    .replace(/<meta name="description"[^>]*>/,'<meta name="description" content="VibeGo.uz lentasida yangi postlar, rasmlar va izohlarni ko‘ring.">')
    .replace('</head>','<link rel="stylesheet" href="/web/feed.css"></head>')
    .replace('class="w-home"','class="w-home w-feed"');
  const premium=shell.replace('<!--web:directory-->',()=>read('web/premium.html'))
    .replace('<title>VibeGo.uz — Hammasi bir joyda!</title>','<title>VibeGo Premium · V Coin</title>')
    .replace(/<meta name="description"[^>]*>/,'<meta name="description" content="VibeGo Premium tariflari, V Coin hamyoni va obuna muddati.">')
    .replace('</head>','<link rel="stylesheet" href="/web/premium.css"></head>')
    .replace('class="w-home"','class="w-home w-premium"');
  const settings=shell.replace('<!--web:directory-->',()=>read('web/settings.html'))
    .replace('<title>VibeGo.uz — Hammasi bir joyda!</title>','<title>Sozlamalar — VibeGo.uz</title>')
    .replace('</head>','<link rel="stylesheet" href="/web/settings.css"></head>')
    .replace('class="w-home"','class="w-home w-customize"');
  // Only the Telegram entry includes the native toolbar and button adapter.
  const botDirectory=read('web/bot.html').replace('<!--web:brand-->',()=>brand)
    .replace('<!--web:directory-->',()=>directory);
  const telegram=original
    .replace('<!--telegram:assets-->', ['bot','directory','catalog'].map(file=>
      '<link rel="modulepreload" href="/web/'+file+'.js">').join('')+
      '<link rel="preload" href="/web/theme.css" as="style"><link rel="preload" href="/web/bot.css" as="style">')
    .replace('<!--telegram:directory-->',()=>botDirectory)
    .replace('<!--telegram:theme-->','<link rel="stylesheet" href="/web/theme.css"><link rel="stylesheet" href="/web/bot.css"><script type="module" src="/web/bot.js"></script>');
  const mini=siteSource
    .replace('function isAdmin(){return String','function isAdmin(){if(window.VIBE_WEB)return false;return String')
    .replace('(admin||d.admin)?"block":"none"','(admin||(!window.VIBE_WEB&&d.admin))?"block":"none"')
    .replace('const VP_PREMIUM_BADGE=true;', 'const VP_PREMIUM_BADGE=false;')
    .replace('<meta charset="utf-8">','<meta charset="utf-8">'+preloads)
    .replace('<link rel="manifest" href="manifest.json">','<link rel="manifest" href="/web/vibego.webmanifest"><link rel="apple-touch-icon" href="/web/pwa-192.png"><meta name="apple-mobile-web-app-capable" content="yes"><link rel="stylesheet" href="/web/pwa-install.css"><script defer src="/web/pwa-install.js"></script>')
    .replaceAll('href="icon-192.png"','href="/web/mark.svg"')
    .replace('<script src="https://telegram.org/js/telegram-web-app.js"></script>','<!--web:context-->')
    .replace('<body>',()=>'<body class="w-service">'+header+
      '<div id="wSub"><button type="button" id="wBack">← Orqaga</button><span id="wSection"></span></div>')
    .replace('<audio id="winterMusic" src="winter.mp3" loop preload="auto"></audio>','')
    .replace('initial-scale=1,maximum-scale=1','initial-scale=1')
    .replace('</head>',siteStyles+'</head>')
    .replace('</body>', '<script type="module" src="/web/portal.js"></script></body>');
  // All these routes use one document, just as the bot does. The directory
  // is kept mounted when a service is opened and restored on return.
  const homeMarkup=read('web/home.html').split('<!--web:directory-->')[1].split('<script type="module" src="/web/portal.js">')[0];
  const unified=mini.replace('<div id="wSub">','<section id="wHomeSurface" class="page" hidden>'+directoryPreview(directory)+homeMarkup+'</section><div id="wSub">');
  // Concatenate the complete, ordered website cascade into a single
  // render-blocking public file per document family. It must load in the
  // head (never after the body), so a slow network cannot flash raw icons.
  function bundleStyles(template,name){
    const html=versionWebsite(template),end=html.indexOf('</head>'),parts=[];
    const head=html.slice(0,end).replace(/<style(?:\s[^>]*)?>([\s\S]*?)<\/style>/g,(_,css)=>{parts.push(css);return ''});
    const css=parts.join('\n');
    if(staticStyles.has(name)&&staticStyles.get(name)!==css)throw Error('Website stylesheet mismatch');
    staticStyles.set(name,css);styleGzip.set(name,gzipSync(css,{level:6}));
    return head+'<link rel="stylesheet" href="'+staticUrl(name)+'" data-vibe-style>'+html.slice(end);
  }
  const websiteTemplates={
    unified:bundleStyles(unified,'app.css'),mini:bundleStyles(mini,'app.css'),
    premium:bundleStyles(premium,'premium-bundle.css'),feed:bundleStyles(feed,'feed-bundle.css'),
    settings:bundleStyles(settings,'settings-bundle.css')
  };
  // Public SEO endpoints; no sessions, private routes or account data.
  const canonicalHome='https://vibego.uz/sayt';
  app.get('/robots.txt',(_req,res)=>res.type('text/plain').set('Cache-Control','public, max-age=3600')
    .send('User-agent: *\nDisallow: /api/\nSitemap: https://vibego.uz/sitemap.xml\n'));
  app.get('/sitemap.xml',(_req,res)=>res.type('application/xml').set('Cache-Control','public, max-age=3600')
    .send('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>'+canonicalHome+'</loc></url></urlset>\n'));
  app.get(['/','/bot'],(req,res)=>{
    res.set('Cache-Control','no-store, no-cache, must-revalidate, max-age=0');
    res.set('Pragma','no-cache');
    res.set('Expires','0');
    // A request already on the website domain goes straight to the site.
    // Keep /bot and the original Telegram launch address independent of DNS.
    if(req.path==='/'&&websiteHost(req.hostname))return res.redirect(302,'/sayt');
    res.set('X-Robots-Tag','noindex');
    if(req.path==='/bot'&&req.query.section==='school')return sendPage(req,res,school,'school-mini');
    if(req.path==='/bot'&&req.query.section==='life')return sendPage(req,res,life,'life-mini');
    sendPage(req,res,telegram,'bot');
  });
  const operations=createSiteOperations({open:openSessions}), support=createSiteSupport({open:openSessions});
  app.use((req,res,next)=>login.middleware(req,res,next).catch(next));
  if(sharedRate)app.use((req,res,next)=>sharedRate.authenticated(req,res,next).catch(next));
  app.use(operations.routeGuard);
  app.post('/api/nearby-places',createNearbyPlaces());
  app.get('/api/ramadan',createRamadanHandler());
  app.get('/api/prayer-times',createPrayerTimesHandler({open:openSessions}));
  app.post('/api/site-service-open',(req,res,next)=>operations.openEvent(req,res,login).catch(next));
  app.post('/api/site-support',support.site);
  const ads=createSiteAds({open:openSessions,disabled:operations.disabled});
  app.post('/api/site-ads',ads.site);
  app.get('/api/site-ads-public',ads.publicList);
  const wallets=createWebsitePremium({open:openPremium});
  const nameEmoji=createNameEmoji(openPreferences||prepareRegistration,wallets.membership);
  app.post('/api/site-premium',wallets.handler);
  app.post('/api/site-premium-file',createPremiumExport(wallets.active));
  const referrals=createReferralHandler(openPreferences||prepareRegistration);
  app.post('/api/site-referrals',referrals);
  app.post('/api/site-moderation',moderation.handler);
  const films=createFilms({open:openSessions}),reels=createReels({open:openSessions});
  app.post('/api/site-reels',reels.handler);
  app.get(['/api/site-films','/api/site-films/:id'],films.openPublic);
  const latestMusic=createLatestMusic({open:openSessions});
  app.get('/api/music/latest',latestMusic.handler);
  latestMusic.start();
  installAdminApp(app,{login,open:openSessions,legacy:{moderation:moderation.handler,referrals,premium:wallets.handler,films:films.manage,reels:reels.admin,users:createAdminUsers({open:openSessions}),serviceControls:operations.manager,stats:operations.stats,support:support.admin,ads:ads.admin}});
  app.post('/api/site-preferences',createSitePreferences(openPreferences,wallets.membership,nameEmoji));
  const timeline=createSiteFeed({open:openFeed,isPremium:wallets.active,nameEmoji:nameEmoji.get});
  app.get('/api/native-ui',(_req,res)=>{
    const icon='menu-icons-mobile.webp',hero='chorvoq-mobile.webp';
    const asset=name=>'/web/'+name+'?v='+(imageHashes.get(name)||build);
    res.set('Cache-Control','public, max-age=60').json({...nativeDirectoryManifest(),revision:build,
      icons:asset(icon),hero:asset(hero),sprite:{width:1024,height:1536,crop:234},phase:{day:6,dusk:18,night:21}});
  });
  app.post('/api/site-feed',timeline.handler);
  app.get('/api/site-feed/photo/:id',timeline.image);
  app.post('/api/site/:action',(req,res,next)=>login.handle(req,res).catch(next));
  app.post('/api/native/:action',(req,res,next)=>login.nativeHandle(req,res).catch(next));
  app.get('/api/site-connection-region',async(req,res)=>{
    privatePage(res);
    let account;
    try{account=await login.account(req)}catch{}
    res.json({allowed:await personalConnectionAvailable(req,account)});
  });
  app.get('/api/site/auth-callback',(req,res,next)=>login.authCallback(req,res).catch(next));
  app.get('/web/v/:version/:asset',(req,res)=>{
    const {version,asset}=req.params;
    if(version!==build||!staticCode.has(asset)&&!staticStyles.has(asset))return res.status(404).end();
    const css=staticStyles.has(asset),source=css?staticStyles.get(asset):staticCode.get(asset),zip=css?styleGzip.get(asset):staticGzip.get(asset);
    res.type(css?'css':'application/javascript').set('Cache-Control','public, max-age=31536000, immutable')
      .set('X-Content-Type-Options','nosniff').vary('Accept-Encoding');
    if(req.acceptsEncodings('gzip','identity')==='gzip')res.set('Content-Encoding','gzip').send(zip);
    else res.send(source);
  });
  app.get('/web/:asset',(req,res,next)=>{
    if(!assets.has(req.params.asset))return next();
    const asset=req.params.asset,version=imageHashes.get(asset);
    res.set('Cache-Control',version&&req.query.v===version?'public, max-age=31536000, immutable':'no-cache');
    res.set('X-Content-Type-Options','nosniff');
    if(cssFiles.has(asset))return res.type('css').send(cssFiles.get(asset));
    if(req.params.asset==='pwa-sw.js')res.set('Service-Worker-Allowed','/sayt');
    if(req.params.asset==='vibego.webmanifest')res.type('application/manifest+json');
    res.sendFile(fileURLToPath(new URL('web/'+req.params.asset,root)));
  });
  app.get('/sayt-kod',(_req,res)=>{
    res.set('Cache-Control','no-store');
    res.set('Referrer-Policy','no-referrer');
    res.set('X-Robots-Tag','noindex, nofollow');
    res.sendFile(fileURLToPath(new URL('web/code.html',root)));
  });
  app.get('/sayt/android-login',(req,res)=>{
    privatePage(res);res.set('Referrer-Policy','no-referrer');res.set('X-Robots-Tag','noindex, nofollow');
    const flow=typeof req.query.flow==='string'&&/^[A-Za-z0-9_-]{32}$/.test(req.query.flow)?req.query.flow:null,config=login.providers().firebase;
    if(req.hostname!=='vibego.uz'||!flow||!config)return res.status(403).type('html').send('<meta charset="utf-8"><h2>VibeGo · Google kirishi mavjud emas</h2><p>Ilovaga qaytib, qayta urinib ko‘ring.</p>');
    return res.type('html').send(`<!doctype html><html lang="uz"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>VibeGo — Google kirish</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:linear-gradient(140deg,#e9e9f4,#f6ead9,#c4dbe8);font:16px system-ui;color:#162a45}.box{width:min(88vw,400px);background:#ffffffde;padding:26px;border-radius:22px;text-align:center;box-sizing:border-box}img{width:64px}button{width:100%;padding:14px;border:1px solid #d5d9de;border-radius:12px;background:white;font-size:16px;font-weight:650}p{line-height:1.55}small{color:#51617b}</style></head><body><main class="box"><img src="/web/mark.svg" alt="VibeGo"><h1>VibeGo hisobiga kirish</h1><p>Google hisobingizni tanlang. Tasdiqlangandan so‘ng Android ilovasiga qaytasiz.</p><button id="google">Google orqali kirish</button><p id="status" role="status"></p><small>Parolingiz faqat Google oynasida kiritiladi.</small></main><script type="module">import{initGoogleSignIn}from'/web/firebase-google.js';const cfg=${json(config)},flow=${json(flow)};const button=document.getElementById('google'),stat=document.getElementById('status');let verify;try{verify=initGoogleSignIn(cfg);}catch{stat.textContent='Google kirishi sozlanmagan.';button.disabled=true;}button.onclick=async()=>{button.disabled=true;stat.textContent='Google hisobini tasdiqlang…';try{const idToken=await verify();const response=await fetch('/api/site/native-authorize',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({flow,idToken})});const data=await response.json();if(!response.ok)throw Error(data.error||'Tasdiqlanmadi.');stat.textContent='Google hisobingiz tasdiqlandi. Endi VibeGo ilovasiga qayting va «Davom etish»ni bosing.';button.hidden=true;}catch(e){stat.textContent=e.message||'Kirish amalga oshmadi.';button.disabled=false;}};</script></body></html>`);
  });
  app.get(['/sayt','/sayt/:id'],async(req,res,next)=>{
    privatePage(res);
    // Browser authentication and Telegram confirmations share the main server.
    const host=process.env.RAILWAY_PUBLIC_DOMAIN;
    if(host&&host!==TELEGRAM_WEBHOOK_DOMAIN&&!websiteHost(host)&&req.hostname===host)
      return res.redirect(302,'https://'+TELEGRAM_WEBHOOK_DOMAIN+req.path);
    const id=req.params.id||'';
    // Only the canonical public directory is submitted: secondary routes share
    // the same application shell and may require authentication.
    if(id||!websiteHost(req.hostname))res.set('X-Robots-Tag','noindex');
    if(id&&!ids.has(id))return res.status(404).send('<a href="/sayt">Bosh sahifaga qaytish</a>');
    if(id&&await operations.disabled(id))return res.status(503).type('html').send('<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><h2>Bu xizmat vaqtincha o‘chirilgan.</h2><a href="/sayt">Bosh sahifaga qaytish</a>');
    let account;try{account=await login.account(req)}catch{
      return res.status(503).type('html').send('<meta charset="utf-8"><h2>VibeGo.uz · Ulanish vaqtincha ishlamayapti</h2><p>Hisobingizdan chiqilmadi. <a href="">Qayta urinib ko‘ring</a>.</p>');
    }
    if(req.vibeBlocked)return res.status(403).type('html').send('<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><h2>VibeGo · Hisob bloklangan</h2><p>Administrator bilan bog‘laning.</p>');
    const isOwner=String(account?.initDataUnsafe?.user?.id)==='8728511614';
    if(!id&&req.query.admin_app==='1'&&isOwner)return res.redirect(303,'/admin-app/');
    if(id==='registrations'||id==='admin'){
      res.set('X-Robots-Tag','noindex');
      if(!isOwner)return res.status(403).type('html').send('<meta charset="utf-8"><p>Bu sahifa faqat administrator uchun.</p><a href="/sayt">Bosh sahifa</a>');
      return res.redirect(303,'/admin-app/'+(id==='registrations'?'#referrals':''));
    }
    const unifiedRoute=!id||fastRoutes.includes(id);
    const code='<script>window.VIBE_WEB='+json({account,id,shell:unifiedRoute,providers:login.providers()})+';</script>';
    // Never share or cache HTML which includes an account or request key.
    const cacheKey=account?null:'site/'+id;
    let html=websiteTemplates[unifiedRoute?'unified':['premium','feed','settings'].includes(id)?id:'mini'].replace('<!--web:context-->',()=>code);

    // Parallel module fetch for direct Life launches: the old chain waited
    // to discover three more dependencies after the first module arrived.
    if(id==='life')html=html.replace('</head>', ['life.js','life-game.js','life-art.js'].map(file=>
      '<link rel="modulepreload" href="'+staticUrl(file)+'">').join('')+'</head>');
    if(!id){
      const description='VibeGo.uz — o‘zbek tilidagi xizmatlar, ta’lim, Vibe Life o‘yini, muloqot va yaqin joylarni qidirish. VibeGo ilovasini telefoningizga o‘rnating.';
      const seo='<meta name="google-site-verification" content="My0wIuL0yWAAlDtn-rOBg1zAQKZcIm8VFLSpAOU4boM"><link rel="canonical" href="'+canonicalHome+'"><meta name="description" content="'+description+'">'+
        '<meta property="og:type" content="website"><meta property="og:site_name" content="VibeGo">'+
        '<meta property="og:title" content="VibeGo.uz — Hammasi bir joyda!"><meta property="og:description" content="'+description+'">'+
        '<meta property="og:url" content="'+canonicalHome+'"><meta property="og:image" content="https://vibego.uz/web/pwa-512.png">'+
        '<script type="application/ld+json">'+json({'@context':'https://schema.org','@type':'WebSite',name:'VibeGo',alternateName:'VibeGo.uz',url:'https://vibego.uz/'})+'</script>';
      html=html.replace('<title>VibeGo.uz</title>','<title>VibeGo.uz — Hammasi bir joyda!</title>'+seo)
        .replace('class="w-service"','class="w-service w-home"')
        .replace('class="page active" id="home"','class="page" id="home"')
        .replace('id="wHomeSurface" class="page" hidden','id="wHomeSurface" class="page active"');
    }
    if(['ai','games','music','dictionary','school','guide','life','tv'].includes(id)&&!account){
      html=html.replace('class="page active" id="home"','class="page" id="home"')
        .replace('class="page" id="'+id+'"','class="page active" id="'+id+'"');
    }
    if(account&&fastRoutes.includes(id)){
      // The public form/catalog is inert until the browser's real profile
      // request succeeds. Do not expose private data or activate handlers.
      html=html.replace('class="page active" id="home"','class="page" id="home"')
        .replace('class="page" id="'+id+'"','class="page active" id="'+id+'" inert');
    }
    sendPage(req,res,html,cacheKey);
  });
  return {nameEmoji:nameEmoji.get,sendLiveGift:wallets.sendLiveGift};
}




