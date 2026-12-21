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
import { services,fastRoutes } from '../../web/catalog.js';
import { directoryPreview } from '../../web/directory.js';
import { TELEGRAM_WEBHOOK_DOMAIN } from '../telegram-webhook-owner.js';

const root=new URL('../../',import.meta.url);
const read=file=>readFileSync(new URL(file,root),'utf8');
const websiteHost=host=>host==='vibego.uz'||host==='www.vibego.uz';
const ids=new Set([...services.map(s=>s[0]),'policy','admin','profile','feed','premium']);
const assets=new Set(['catalog.js','directory.js','passkey.js','bot.js','bot.css','portal.js','services.js','theme.css','mark.svg','city.svg','symbols.svg','dictionary.js','dictionary.css']);
for(const name of ['feed.js','feed.css','premium.js','premium.css','premium-files.js'])assets.add(name);
for(const name of ['name-emoji.js','preference-model.js','personal.js','personal.css','settings.js','settings.css'])assets.add(name);
for(const name of ['direct.js','direct-keys.js','direct.css','direct-rtc.js','direct-relay.js','direct-audio.js'])assets.add(name);
for(const name of ['registration.js','registration.css','birth-date.js'])assets.add(name);
for(const name of ['chorvoq.js','chorvoq.webp','menu-icons.webp','chorvoq-mobile.webp','menu-icons-mobile.webp'])assets.add(name);
for(const name of ['guide.js','school.js','practice.js','learning.css','learning-ui.js'])assets.add(name);
for(const name of ['life.js','life.css','life-game.js','life-art.js','tv.js','tv.css'])assets.add(name);
for(const name of ['vibego.webmanifest','pwa-192.png','pwa-512.png','pwa-install.js','pwa-install.css','pwa-sw.js'])assets.add(name);
const json=value=>JSON.stringify(value).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026');
function privatePage(res){
  res.set('Cache-Control','private, no-store');
  res.set('Referrer-Policy','same-origin');
  res.set('X-Content-Type-Options','nosniff');
  res.set('X-Frame-Options','DENY');
}
export function installPortal(app,{openPreferences,openFeed,openPremium=openPreferences,openSessions=prepareRegistration}={}){
  const login=createWebSessions({member:canEnterSite,openSessions});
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
  const earlyModules=['personal','registration','passkey','name-emoji','preference-model','birth-date','chorvoq'];
  const earlyPreloads=earlyModules.map(file=>'<link rel="modulepreload" href="/web/'+file+'.js">').join('');
  const preloads=['portal','catalog','services','directory',...earlyModules].map(file=>
    '<link rel="modulepreload" href="/web/'+file+'.js">').join('');
  const original=read('index.html');
  // Keep the original Mini App unchanged. On the website, gather the
  // legacy styles that were placed after the body into the same head.
  const closingHead=original.indexOf('</head>');
  const lateStyles=[];
  const early=original.slice(0,closingHead),tail=original.slice(closingHead).replace(/<style id="(?:viewpay-region-scroll-fix|viewpay-fixed-card-inner-scroll-v2|viewpay-complete-wizard-layout|vibe-serials-design|serials-single-back-fix|fixed-header-and-serial-back-fix)">[\s\S]*?<\/style>/g,css=>{lateStyles.push(css);return ''});
  const siteSource=early+lateStyles.join('\n')+tail;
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
  app.get(['/','/bot'],(req,res)=>{
    res.set('Cache-Control','no-store, no-cache, must-revalidate, max-age=0');
    res.set('Pragma','no-cache');
    res.set('Expires','0');
    // A request already on the website domain goes straight to the site.
    // Keep /bot and the original Telegram launch address independent of DNS.
    if(req.path==='/'&&websiteHost(req.hostname))return res.redirect(302,'/sayt');
    if(req.path==='/bot'&&req.query.section==='school')return sendPage(req,res,school,'school-mini');
    if(req.path==='/bot'&&req.query.section==='life')return sendPage(req,res,life,'life-mini');
    sendPage(req,res,telegram,'bot');
  });
  app.use((req,res,next)=>login.middleware(req,res,next).catch(next));
  const wallets=createWebsitePremium({open:openPremium});
  const nameEmoji=createNameEmoji(openPreferences||prepareRegistration,wallets.membership);
  app.post('/api/site-premium',wallets.handler);
  app.post('/api/site-premium-file',createPremiumExport(wallets.active));
  app.post('/api/site-preferences',createSitePreferences(openPreferences,wallets.membership,nameEmoji));
  const timeline=createSiteFeed({open:openFeed,isPremium:wallets.active,nameEmoji:nameEmoji.get});
  app.post('/api/site-feed',timeline.handler);
  app.get('/api/site-feed/photo/:id',timeline.image);
  app.post('/api/site/:action',(req,res,next)=>login.handle(req,res).catch(next));
  app.get('/api/site/auth-callback',(req,res,next)=>login.authCallback(req,res).catch(next));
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
    res.sendFile(fileURLToPath(new URL('web/code.html',root)));
  });
  app.get(['/sayt','/sayt/:id'],async(req,res,next)=>{
    privatePage(res);
    // Browser authentication and Telegram confirmations share the main server.
    const host=process.env.RAILWAY_PUBLIC_DOMAIN;
    if(host&&host!==TELEGRAM_WEBHOOK_DOMAIN&&!websiteHost(host)&&req.hostname===host)
      return res.redirect(302,'https://'+TELEGRAM_WEBHOOK_DOMAIN+req.path);
    const id=req.params.id||'';
    if(id&&!ids.has(id))return res.status(404).send('<a href="/sayt">Bosh sahifaga qaytish</a>');
    let account;try{account=await login.account(req)}catch{
      return res.status(503).type('html').send('<meta charset="utf-8"><h2>VibeGo.uz · Ulanish vaqtincha ishlamayapti</h2><p>Hisobingizdan chiqilmadi. <a href="">Qayta urinib ko‘ring</a>.</p>');
    }
    const unifiedRoute=!id||fastRoutes.includes(id);
    const code='<script>window.VIBE_WEB='+json({account,id,shell:unifiedRoute,providers:login.providers()})+';</script>';
    // Never share or cache HTML which includes an account or request key.
    const cacheKey=account?null:'site/'+id;
    let html=(unifiedRoute?unified:id==='premium'?premium:id==='feed'?feed:id==='settings'?settings:mini).replace('<!--web:context-->',()=>code);
    if(!id){
      html=html.replace('<title>VibeGo.uz</title>','<title>VibeGo.uz — Hammasi bir joyda!</title>')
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
  return {nameEmoji:nameEmoji.get};
}
