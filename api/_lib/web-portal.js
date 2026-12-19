import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { canEnterSite } from '../me.js';
import { createWebSessions } from './web-session.js';
import { services } from '../../web/catalog.js';
import { TELEGRAM_WEBHOOK_DOMAIN } from '../telegram-webhook-owner.js';

const root=new URL('../../',import.meta.url);
const read=file=>readFileSync(new URL(file,root),'utf8');
const ids=new Set([...services.map(s=>s[0]),'policy','admin','profile']);
const assets=new Set(['catalog.js','portal.js','services.js','theme.css','mark.svg','city.svg','symbols.svg']);
const json=value=>JSON.stringify(value).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026');
function privatePage(res){
  res.set('Cache-Control','private, no-store');
  res.set('Referrer-Policy','same-origin');
  res.set('X-Content-Type-Options','nosniff');
  res.set('X-Frame-Options','DENY');
}
export function installPortal(app){
  const login=createWebSessions({member:canEnterSite});
  const header=read('web/header.html');
  const home=read('web/home.html').replace('<!--web:header-->',()=>header);
  const mini=read('index.html')
    .replace('<script src="https://telegram.org/js/telegram-web-app.js"></script>','<!--web:context-->')
    .replace('<body>',()=>'<body class="w-service">'+header+
      '<div id="wSub"><button type="button" id="wBack">← Orqaga</button><span id="wSection"></span></div>')
    .replace('<audio id="winterMusic" src="winter.mp3" loop preload="auto"></audio>','')
    .replace('initial-scale=1,maximum-scale=1','initial-scale=1')
    .replace('</body>', '<link rel="stylesheet" href="/web/theme.css"><script type="module" src="/web/portal.js"></script></body>');
  app.use(login.middleware);
  app.post('/api/site/:action',(req,res,next)=>login.handle(req,res).catch(next));
  app.get('/web/:asset',(req,res,next)=>{
    if(!assets.has(req.params.asset))return next();
    res.set('Cache-Control','no-cache');
    res.set('X-Content-Type-Options','nosniff');
    res.sendFile(fileURLToPath(new URL('web/'+req.params.asset,root)));
  });
  app.get('/sayt-kod',(_req,res)=>{
    res.set('Cache-Control','no-store');
    res.set('Referrer-Policy','no-referrer');
    res.sendFile(fileURLToPath(new URL('web/code.html',root)));
  });
  app.get(['/sayt','/sayt/:id'],(req,res)=>{
    privatePage(res);
    // Browser authentication and Telegram confirmations share the main server.
    const host=process.env.RAILWAY_PUBLIC_DOMAIN;
    if(host&&host!==TELEGRAM_WEBHOOK_DOMAIN&&req.hostname===host)
      return res.redirect(302,'https://'+TELEGRAM_WEBHOOK_DOMAIN+req.path);
    const id=req.params.id||'';
    if(id&&!ids.has(id))return res.status(404).send('<a href="/sayt">Bosh sahifaga qaytish</a>');
    const account=login.account(req);
    const code='<script>window.VIBE_WEB='+json({account,id})+';</script>';
    const html=(id?mini:home).replace('<!--web:context-->',()=>code);
    res.type('html').send(html);
  });
}
