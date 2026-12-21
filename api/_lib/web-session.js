import { randomBytes } from 'node:crypto';
import { verifyTelegramInitData } from '../telegram-auth.js';

// The Telegram launch stays in this process. A browser gets an opaque cookie
// and a separate request token. Neither can authenticate requests on its own.
const cookie = '__Host-vibe_web';
const ttl = 12 * 60 * 60 * 1000;
const allowed = new Set(['me','voice','nearby-members','profile','report','vibe-chat','site-preferences','site-feed','site-premium','site-premium-file',
  'dating','stories','serial-media','youtube','ai','ai-chat','talaba-export','media-promos','school','life']);
const local = host => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
function fromSite(req) {
  const host = req.get('host');
  if(!host || !req.is('application/json'))return false;
  const origin = req.get('origin');
  return (origin === 'https://'+host || (local(host) && origin === 'http://'+host)) &&
    (!req.get('sec-fetch-site') || req.get('sec-fetch-site')==='same-origin');
}
function readCookie(req){
  return (req.get('cookie')||'').match(/(?:^|;\s*)__Host-vibe_web=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
}
function safeUser(u){
  const user={id:u.id};
  for(const key of ['username','first_name','last_name']){
    if(typeof u[key]==='string')user[key]=u[key].slice(0,128);
  }
  return user;
}
export function createWebSessions({member,now=Date.now}){
  const codes = new Map(), sessions = new Map(), limits = new Map(), issued = new Map();
  function prune(){
    const t=now();
    for(const entries of [codes,sessions,limits,issued]){
      for(const [key,v] of entries) if(v.until<=t) entries.delete(key);
    }
  }
  const timer=setInterval(prune,60000);
  timer.unref();
  function limit(key,max,ms=60000){
    let r=limits.get(key);
    if(!r||r.until<=now()){
      if(limits.size>=5000)return false;
      limits.set(key,r={count:0,until:now()+ms});
    }
    return ++r.count<=max;
  }
  function session(req){
    const s=sessions.get(readCookie(req));
    return s && s.until>now()?s:null;
  }
  function account(req){
    const s=session(req);
    return s?{initData:s.key,initDataUnsafe:{user:s.user}}:null;
  }
  function setCookie(res,id,seconds){
    // Chromium also permits Secure cookies on localhost for development.
    res.setHeader('Set-Cookie',cookie+'='+id+'; Path=/; Max-Age='+seconds+
      '; Secure; HttpOnly; SameSite=Strict');
  }
  async function handle(req,res){
    res.set('Cache-Control','private, no-store');
    const fail=(status,error)=>res.status(status).json({error});
    if(!fromSite(req))return fail(403,'Saytni qayta oching.');
    const {action}=req.params;
    const ip=(req.get('x-real-ip')||req.ip||'').slice(0,90);
    if(action==='code'){
      const {initData}=req.body||{};
      if(typeof initData!=='string'||initData.length>12288)return fail(401,'Botdan qayta oching.');
      const user=verifyTelegramInitData(initData);
      const params=new URLSearchParams(initData);
      const auth=Number(params.get('auth_date'))*1000;
      if(!user||Math.abs(now()-auth)>180000)return fail(401,'Botdagi kirish tugmasini qayta bosing.');
      const fingerprint=user.id+'-'+auth;
      if(!limit('issue:'+user.id,5)||!limit('issueIp:'+ip,100)||codes.size>=2000||issued.size>=6000)
        return fail(429,'Bir daqiqadan so‘ng qayta urinib ko‘ring.');
      if(issued.has(fingerprint))return fail(409,'Bu oynada kod olingan. Yangi kod uchun botdagi tugmani qayta bosing.');
      issued.set(fingerprint,{until:now()+250000});
      try{
        if(!await member(user.id)){
          issued.delete(fingerprint);
          return fail(403,'Avval @Vibe_uz9 kanaliga obuna bo‘ling.');
        }
      }catch{
        issued.delete(fingerprint);
        return fail(503,'Obunani tekshirib bo‘lmadi. Qayta urinib ko‘ring.');
      }
      for(const [k,v] of codes)if(v.user.id===user.id)codes.delete(k);
      let code;
      do {code=randomBytes(6).toString('hex').toUpperCase()} while(codes.has(code));
      codes.set(code,{until:now()+120000,user:safeUser(user),initData});
      return res.json({code,seconds:120});
    }
    if(action==='login'){
      if(!limit('login:'+ip,20)||!limit('all',600))return fail(429,'Bir daqiqadan so‘ng qayta urinib ko‘ring.');
      const code=typeof req.body?.code==='string'?req.body.code.replace(/[\s-]/g,'').toUpperCase():'';
      const link=codes.get(code);
      if(!link||link.until<=now())return fail(401,'Kod xato yoki muddati tugagan. Botdan yangi kod oling.');
      if(sessions.size>=5000)return fail(503,'Birozdan so‘ng qayta urinib ko‘ring.');
      codes.delete(code);
      sessions.delete(readCookie(req));
      const id=randomBytes(32).toString('base64url');
      const key='site:'+randomBytes(24).toString('base64url');
      sessions.set(id,{...link,until:now()+ttl,key});
      setCookie(res,id,ttl/1000);
      return res.json({ok:true,account:{initData:key,initDataUnsafe:{user:link.user}}});
    }
    if(action==='logout'){
      const s=session(req);
      if(s&&req.body?.key!==s.key)return fail(403,'Sahifani yangilang.');
      sessions.delete(readCookie(req));
      setCookie(res,'',0);
      return res.json({ok:true});
    }
    return res.sendStatus(404);
  }
  function middleware(req,res,next){
    const marker=req.body?.initData;
    if(typeof marker!=='string'||!marker.startsWith('site:'))return next();
    res.set('Cache-Control','private, no-store');
    if(req.method!=='POST'||!allowed.has(req.path.slice(5))||!fromSite(req))
      return res.status(403).json({error:'Sayt manzilini tekshiring.'});
    const s=session(req);
    if(!s||s.key!==marker)return res.status(401).json({code:'WEB_SESSION_EXPIRED',error:'Saytga qayta kiring.'});
    if(['/api/vibe-chat','/api/site-preferences','/api/site-feed','/api/site-premium','/api/site-premium-file'].includes(req.path)){
      req.siteViewer=s.user;
      const sid=readCookie(req);
      req.siteActive=(cookie=null)=>sessions.get(sid)===s&&s.until>now()&&
        (cookie===null||readCookie({get:()=>cookie})===sid);
      delete req.body.initData;
    }else req.body.initData=s.initData;
    return next();
  }
  return {handle,account,middleware,close:()=>clearInterval(timer)};
}
