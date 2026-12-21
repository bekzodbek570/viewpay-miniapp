import { randomBytes,createHash } from 'node:crypto';
import { verifyTelegramInitData } from '../telegram-auth.js';
import {createPasskeys,passkeyOrigin} from './web-identity.js';
import {createProviders} from './web-providers.js';

// The Telegram launch stays in this process. A browser gets an opaque cookie
// and a separate request token. Neither can authenticate requests on its own.
const cookie = '__Host-vibe_web';
const flowCookie='__Host-vibe_passkey';
const oauthCookie='__Host-vibe_oauth';
const readOAuth=req=>(req.get('cookie')||'').match(/(?:^|;\s*)__Host-vibe_oauth=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
const readFlow=req=>(req.get('cookie')||'').match(/(?:^|;\s*)__Host-vibe_passkey=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
const siteOnly=new Set(['vibe-chat','site-preferences','site-feed','site-premium','site-premium-file']);
const independent=new Set(['profile','me','school','life']);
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
export function createWebSessions({member,now=Date.now,passkeys=createPasskeys({now}),providers=createProviders({now})}){
  const codes = new Map(), sessions = new Map(), limits = new Map(), issued = new Map();
  function prune(){
    const t=now();passkeys.prune?.();providers.prune?.();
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
    return s?{initData:s.key,initDataUnsafe:{user:s.user},...(s.initData?{}:{standalone:true})}:null;
  }
  function setCookie(res,id,seconds){
    // Chromium also permits Secure cookies on localhost for development.
    res.setHeader('Set-Cookie',cookie+'='+id+'; Path=/; Max-Age='+seconds+
      '; Secure; HttpOnly; SameSite=Strict');
  }
  function establish(req,res,link){
    if(sessions.size>=5000)return res.status(503).json({error:'Birozdan so‘ng qayta urinib ko‘ring.'});
    sessions.delete(readCookie(req));
    const id=randomBytes(32).toString('base64url'),key='site:'+randomBytes(24).toString('base64url');
    sessions.set(id,{...link,until:now()+ttl,key});setCookie(res,id,ttl/1000);
    return res.json({ok:true,account:{initData:key,initDataUnsafe:{user:link.user},...(link.initData?{}:{standalone:true})}});
  }
  async function handle(req,res){
    res.set('Cache-Control','private, no-store');
    const fail=(status,error)=>res.status(status).json({error});
    if(!fromSite(req))return fail(403,'Saytni qayta oching.');
    const {action}=req.params;
    const ip=(req.get('x-real-ip')||req.ip||'').slice(0,90);
    if(['auth-email','auth-google'].includes(action)){
      const site=passkeyOrigin(req),active=session(req),binding=active?readCookie(req):'';
      if(!site||active&&active.key!==req.body?.key)return fail(403,'Saytni qayta oching.');
      if(!limit('external-auth:'+ip,6,600000)||!limit('external-auth-all',120))return fail(429,'Birozdan keyin qayta urinib ko‘ring.');
      if(action==='auth-email'&&typeof req.body?.email==='string'&&!limit('external-email:'+createHash('sha256').update(req.body.email.trim().toLowerCase()).digest('hex'),3,3600000))return fail(429,'Birozdan keyin qayta urinib ko‘ring.');
      try{
        const result=await providers.begin({provider:action.slice(5),email:req.body?.email,origin:site.origin,binding,owner:active?.user,destination:req.body?.destination});
        res.setHeader('Set-Cookie',oauthCookie+'='+result.flow+'; Path=/; Max-Age=600; Secure; HttpOnly; SameSite=Lax');
        return res.json({sent:result.sent,url:result.url});
      }catch{return fail(503,'Google yoki elektron pochta orqali kirish sozlanmagan yoki vaqtincha ishlamayapti.')}
    }
    if(['passkey-register','passkey-login','passkey-finish'].includes(action)){
      const site=passkeyOrigin(req),active=session(req),binding=active?readCookie(req):'';
      if(!site)return fail(403,'VibeGo.uz manzilidan kiring.');
      if(!limit('passkey:'+ip,30)||!limit('passkey:all',700))return fail(429,'Bir daqiqadan so‘ng qayta urinib ko‘ring.');
      if(action==='passkey-finish'){
        const flow=readFlow(req);
        if(!flow||flow!==req.body?.flow)return fail(401,'Kirish oynasini qayta oching.');
        try{
          const user=await passkeys.finish({flow,response:req.body.response,binding,site});
          // Linking a passkey keeps the existing Telegram session and account unchanged.
          if(active&&String(active.user.id)===String(user.id))return res.json({ok:true,linked:true,account:account(req)});
          return establish(req,res,{user,initData:null});
        }catch{return fail(401,'Kirish kaliti tasdiqlanmadi. Qayta urinib ko‘ring.')}
      }
      if(active&&action==='passkey-login')return fail(409,'Avval profildan chiqing.');
      if(active&&req.body?.key!==active.key)return fail(403,'Sahifani yangilang.');
      try{
        const data=await passkeys.begin({register:action==='passkey-register',user:active?.user,binding,site});
        res.setHeader('Set-Cookie',flowCookie+'='+data.flow+'; Path=/; Max-Age=180; Secure; HttpOnly; SameSite=Strict');
        return res.json(data);
      }catch{return fail(503,'Kirish kalitini ochib bo‘lmadi. Qayta urinib ko‘ring.')}
    }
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
      return establish(req,res,link);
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
  async function authCallback(req,res){
    res.set('Cache-Control','private, no-store');res.set('Referrer-Policy','no-referrer');
    const host=req.get('host'),origin=['vibego.uz','www.vibego.uz'].includes(host)?'https://'+host:/^localhost(?::\d+)?$/.test(host)?'http://'+host:null;
    try{
      if(!origin)throw Error('Host');
      const result=await providers.finish({flow:readOAuth(req),code:req.query?.code,origin,linkedSession:(id,owner)=>{
        const s=sessions.get(id);return !!s&&s.until>now()&&String(s.user.id)===String(owner?.id);
      }});
      const old=result.binding?sessions.get(result.binding):null;
      if(result.binding&&(!old||String(old.user.id)!==String(result.user.id)))throw Error('Session changed');
      if(sessions.size>=5000)throw Error('Busy');
      if(result.binding)sessions.delete(result.binding);sessions.delete(readCookie(req));
      const id=randomBytes(32).toString('base64url');
      sessions.set(id,{user:result.user,initData:old?.initData||null,key:'site:'+randomBytes(24).toString('base64url'),until:now()+ttl});
      setCookie(res,id,ttl/1000);return res.redirect(303,result.destination);
    }catch{return res.redirect(303,'/sayt?vibe_auth=failed')}
  }
  function middleware(req,res,next){
    const marker=req.body?.initData;
    if(typeof marker!=='string'||!marker.startsWith('site:'))return next();
    res.set('Cache-Control','private, no-store');
    if(req.method!=='POST'||!allowed.has(req.path.slice(5))||!fromSite(req))
      return res.status(403).json({error:'Sayt manzilini tekshiring.'});
    const s=session(req);
    if(!s||s.key!==marker)return res.status(401).json({code:'WEB_SESSION_EXPIRED',error:'Saytga qayta kiring.'});
    const endpoint=req.path.slice(5);
    if(!s.initData&&!siteOnly.has(endpoint)&&!independent.has(endpoint))return res.status(403).json({code:'TELEGRAM_REQUIRED',error:'Bu xizmat uchun Telegram hisobidan kirish kerak. Vibe Qo‘ng‘iroq va sayt profili mustaqil ishlaydi.'});
    if(siteOnly.has(endpoint)||(!s.initData&&independent.has(endpoint))){
      req.siteViewer=s.user;
      const sid=readCookie(req);
      req.siteActive=(cookie=null)=>sessions.get(sid)===s&&s.until>now()&&
        (cookie===null||readCookie({get:()=>cookie})===sid);
      delete req.body.initData;
    }else req.body.initData=s.initData;
    return next();
  }
  return {handle,account,middleware,authCallback,providers:providers.options,close:()=>clearInterval(timer)};
}
