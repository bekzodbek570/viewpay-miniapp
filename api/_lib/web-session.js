import { randomBytes,createHash,createCipheriv,createDecipheriv } from 'node:crypto';
import { verifyTelegramInitData } from '../telegram-auth.js';
import {createPasskeys,passkeyOrigin} from './web-identity.js';
import {createProviders} from './web-providers.js';
import {createFirebaseAuth} from './web-firebase.js';
import {createDiditSandbox} from './didit-sandbox.js';
import {createIdentityGate,ensureNativeRegistration} from './native-identity-gate.js';
import {prepareRegistration} from '../profile.js';
import {createNativeUpdateChannel,createVerifiedGoogleOwnerGate} from './native-update-channel.mjs';
import {createRenewtestUpdateChannel} from './renewtest-update-channel.mjs';
import {legacyNativeTranslation} from '../site-translate.js';

// Browser login survives deployment. The opaque cookie is never stored, and
// the private record is encrypted with a key derived from the cookie itself.
// A separate request key still protects same-origin API requests.
const cookie = '__Host-vibe_web';
const flowCookie='__Host-vibe_passkey';
const oauthCookie='__Host-vibe_oauth';
const readOAuth=req=>(req.get('cookie')||'').match(/(?:^|;\s*)__Host-vibe_oauth=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
const readFlow=req=>(req.get('cookie')||'').match(/(?:^|;\s*)__Host-vibe_passkey=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
const siteOnly=new Set(['site-translate','serial-media','site-reels','voice','vibe-chat','site-preferences','site-feed','site-live','site-live-push','stories','site-premium','site-premium-file','site-referrals','site-moderation','site-support']);
const independent=new Set(['profile','me','school','life','dating']);
// Android bearer sessions are separate from browser cookies. No admin or
// destructive account-management endpoints are exposed to the native client.
const nativeAllowed=new Set(['site-translate','site-live','site-reels','voice','dating','me','profile','site-preferences','site-feed','stories','site-premium','vibe-chat','site-support','site-referrals','school','ai','ai-chat','serial-media','life']);
const nativeToken=req=>(req.get('authorization')||'').match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
function fromNative(req){
  const host=req.get('host')||'';
  return req.method==='POST'&&req.is('application/json')&&
    (host==='vibego.uz'||host==='www.vibego.uz'||local(host))&&
    !req.get('origin')&&!req.get('cookie');
}

export const sessionTTL = 30 * 24 * 60 * 60 * 1000;
const sessionPath=id=>'website/sessions/'+createHash('sha256').update('vibe-session-id:'+id).digest('hex');
const sessionKey=id=>createHash('sha256').update('vibe-session-encryption:'+id).digest();
function seal(id,record){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',sessionKey(id),iv);
  cipher.setAAD(Buffer.from(sessionPath(id)));
  const data=Buffer.concat([cipher.update(JSON.stringify(record),'utf8'),cipher.final()]);
  return {until:record.until,iv:iv.toString('base64url'),tag:cipher.getAuthTag().toString('base64url'),data:data.toString('base64url')};
}
function unseal(id,record){
  const decipher=createDecipheriv('aes-256-gcm',sessionKey(id),Buffer.from(record.iv,'base64url'));
  decipher.setAAD(Buffer.from(sessionPath(id)));decipher.setAuthTag(Buffer.from(record.tag,'base64url'));
  const session=JSON.parse(Buffer.concat([decipher.update(Buffer.from(record.data,'base64url')),decipher.final()]).toString('utf8'));
  if(session.until!==record.until||!session.user?.id||!/^site:[A-Za-z0-9_-]{32}$/.test(session.key))throw Error('Invalid session');
  return session;
}
const telegramValid=(session,now)=>session.initData&&Number(new URLSearchParams(session.initData).get('auth_date'))*1000+86400000>now&&verifyTelegramInitData(session.initData)?.id===session.user.id;
const allowed = new Set(['site-translate','site-reels','me','voice','nearby-members','profile','report','vibe-chat','site-preferences','site-feed','site-premium','site-premium-file','site-live','site-live-push',
  'dating','stories','serial-media','youtube','ai','ai-chat','talaba-export','media-promos','school','life','site-referrals','site-moderation','site-support']);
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
export function createWebSessions({member,now=Date.now,passkeys=createPasskeys({now}),providers=createProviders({now}),openSessions=prepareRegistration,firebase=createFirebaseAuth({now,open:openSessions}),moderation=null,sharedRate=null}){
  const identityGate=createIdentityGate({open:openSessions,now});
  const nativeUpdate=createNativeUpdateChannel({identityGate,ownerGate:createVerifiedGoogleOwnerGate({open:openSessions})});
  const renewtestUpdate=createRenewtestUpdateChannel({identityGate,ownerGate:createVerifiedGoogleOwnerGate({open:openSessions})});
  const diditSandbox=createDiditSandbox({open:openSessions,now});
  const pairs=new Map(),nativeFlows=new Map();
  const codes = new Map(), sessions = new Map(), limits = new Map(), issued = new Map(), revoked = new Map(), lookups = new Map();
  const blockedMessage='Hisobingiz administrator tomonidan bloklangan.';
  const blocked=(req,id,fresh=false)=>moderation?Promise.all([moderation.isBlocked(String(id),{fresh}),moderation.isIpBlocked?.(req,String(id),{fresh})||false]).then(values=>values.some(Boolean)):Promise.resolve(false);
  function seen(req,user,provider,res=null,surface='website'){
    if(!moderation)return;
    try{Promise.resolve(moderation.observe(req,user,provider,{surface})).catch(()=>{})}catch{}
    if(res&&!req.vibeRateWatch&&typeof res.once==='function'){
      req.vibeRateWatch=true;
      res.once('finish',()=>{if(res.statusCode===429)try{Promise.resolve(moderation.observe(req,user,provider,{rateLimited:true,surface})).catch(()=>{})}catch{}});
    }
  }
  moderation?.setOnBlock?.(id=>{for(const [key,value] of sessions){if(String(value.user?.id)===String(id))sessions.delete(key)}});
  let cleanedAt=0;
  function cleanExpired(store){
    const t=now();
    if(!store.cleanSessions||t-cleanedAt<3600000)return;
    cleanedAt=t;
    // Records are immutable and expire 30 days after creation. Remove expired
    // credentials even when their browser never returns.
    Promise.resolve(store.cleanSessions(t-sessionTTL)).catch(()=>{cleanedAt=0});
  }
  function prune(){
    const t=now();passkeys.prune?.();providers.prune?.();
    for(const entries of [codes,pairs,nativeFlows,sessions,limits,issued,revoked]){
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
  async function lookup(id){
    if(!id||revoked.has(id))return null;
    // Coalesce overlapping profile/preference/API reads only while the
    // authoritative storage read is in flight. No time-based session cache.
    let pending=lookups.get(id);
    if(!pending){
      pending=readSession(id);lookups.set(id,pending);
      try{return await pending}finally{if(lookups.get(id)===pending)lookups.delete(id)}
    }
    const value=await pending;return revoked.has(id)?null:value;
  }
  async function readSession(id){
    const {store}=await openSessions();
    cleanExpired(store);
    const saved=await store.get(sessionPath(id));
    if(revoked.has(id))return null;
    if(!saved||saved.until<=now()){
      sessions.delete(id);
      if(saved)await store.remove(sessionPath(id));
      return null;
    }
    const value=unseal(id,saved),cached=sessions.get(id);
    // Keep an established socket bound to exactly the same active session.
    if(cached?.key===value.key&&cached.until===value.until)return cached;
    if(sessions.size>=5000)sessions.delete(sessions.keys().next().value);
    sessions.set(id,value);return value;
  }
  const session=async req=>{const s=await lookup(readCookie(req));return s?.native?null:s};
  function publicAccount(s){
    return s?{initData:s.key,initDataUnsafe:{user:s.user},...(telegramValid(s,now())?{}:{standalone:true})}:null;
  }
  async function account(req){
    const s=await session(req);if(!s)return null;
    if(await blocked(req,s.user.id)){req.vibeBlocked=true;return null}
    seen(req,s.user,s.provider||'website');return publicAccount(s);
  }
  function setCookie(res,id,seconds){
    res.setHeader('Set-Cookie',cookie+'='+id+'; Path=/; Max-Age='+seconds+
      '; Secure; HttpOnly; SameSite=Lax');
  }
  async function revoke(id){
    if(!id)return;
    const {store}=await openSessions();
    await store.remove(sessionPath(id));
    sessions.delete(id);revoked.set(id,{until:now()+sessionTTL});
  }
  async function establish(req,res,link,destination=null,binding=null){
    if(await blocked(req,link.user.id,true)){
      if(destination)return res.status(403).type('html').send('<meta charset="utf-8"><h2>Hisob bloklangan</h2><p>Administrator bilan bog‘laning.</p>');
      return res.status(403).json({code:'ACCOUNT_BLOCKED',error:blockedMessage});
    }
    const id=randomBytes(32).toString('base64url'),key='site:'+randomBytes(24).toString('base64url');
    const value={user:link.user,provider:link.provider||(link.initData?'telegram':'passkey'),initData:link.initData||null,until:now()+sessionTTL,key};
    const {store}=await openSessions();
    cleanExpired(store);
    if(!await store.put(sessionPath(id),seal(id,value),false))throw Error('Session conflict');
    try{
      const previous=new Set([binding,readCookie(req)].filter(Boolean));
      for(const old of previous)await revoke(old);
    }catch(error){await store.remove(sessionPath(id));throw error}
    if(sessions.size>=5000)sessions.delete(sessions.keys().next().value);
    sessions.set(id,value);setCookie(res,id,sessionTTL/1000);seen(req,value.user,value.provider);
    return destination?res.redirect(303,destination):res.json({ok:true,account:publicAccount(value)});
  }
  async function handle(req,res){
    res.set('Cache-Control','private, no-store');
    const fail=(status,error)=>res.status(status).json({error});
    if(!fromSite(req))return fail(403,'Saytni qayta oching.');
    const {action}=req.params;
    if(moderation&&action!=='logout'&&readCookie(req)){
      try{const active=await session(req);if(active&&await blocked(req,active.user.id))return fail(403,blockedMessage);}
      catch{return fail(503,'Kirish xizmati vaqtincha ishlamayapti.')}
    }
    const ip=(req.get('x-real-ip')||req.ip||'').slice(0,90);
    if(action==='native-authorize'){
      if(!passkeyOrigin(req)||req.get('host')!=='vibego.uz'||!firebase.config())return fail(403,'VibeGo.uz manzilidan kiring.');
      const flow=typeof req.body?.flow==='string'?req.body.flow:'',row=nativeFlows.get(flow);
      if(!row||row.native||row.until<=now()||row.authorized||row.busy)return fail(409,'Kirish oynasi eskirgan. Ilovadan qayta boshlang.');
      if(!limit('native-google-auth:'+ip,8,600000)||!limit('native-google-auth:all',120))return fail(429,'Birozdan keyin qayta urinib ko‘ring.');
      row.busy=true;
      try{
        const verified=await firebase.identity(req.body?.idToken);
        const sandboxOwnerEmail=String(process.env.VIBE_DIDIT_SANDBOX_ALLOWED_EMAIL||'').trim().toLowerCase();
        if(process.env.VIBE_DIDIT_SANDBOX_ENABLED==='true'&&process.env.VIBE_MYID_LIVE_ENABLED!=='true'&&(!sandboxOwnerEmail||String(verified.email||'').toLowerCase()!==sandboxOwnerEmail))return fail(403,'Bu yopiq Android sinovi faqat egasining hisobiga ruxsat etilgan.');
        const user=await firebase.resolve(verified,null);
        if(nativeFlows.get(flow)!==row||row.until<=now())return fail(409,'Kirish muddati tugadi.');
        if(await blocked(req,user.id,true))return fail(403,blockedMessage);
        if(nativeFlows.get(flow)!==row||row.until<=now())return fail(409,'Kirish muddati tugadi.');
        row.authorized={user,email:typeof verified.email==='string'?verified.email.slice(0,128):''};return res.json({ok:true});
      }catch{return fail(401,'Google orqali kirish tasdiqlanmadi.');}finally{row.busy=false;}
    }
    if(action==='auth-firebase'){
      if(!passkeyOrigin(req)||req.get('host')!=='vibego.uz')return fail(403,'VibeGo.uz manzilidan kiring.');
      if(!firebase.config())return fail(503,'Google orqali kirish yoqilmagan.');
      if(!limit('firebase:'+ip,8,600000)||!limit('firebase:all',120))return fail(429,'Birozdan keyin qayta urinib ko‘ring.');
      let verified;try{verified=await firebase.identity(req.body?.idToken)}catch{return fail(401,'Google orqali kirish tasdiqlanmadi.');}
      try{
        const active=await session(req),link=req.body?.link===true;
        if(link&&(!active||req.body?.key!==active.key))return fail(403,'Avval profildan kiring.');
        if(active&&!link)return fail(409,'Avval profildan chiqing.');
        let user;
        try{user=await firebase.resolve(verified,link?active.user:null)}catch{return fail(409,'Google hisobini bog‘lab bo‘lmadi yoki u boshqa profilga ulangan.');}
        if(link)return res.json({ok:true,linked:true,account:publicAccount(active)});
        return await establish(req,res,{user,provider:'google'});
      }catch{return fail(503,'Kirishni saqlab bo‘lmadi. Qayta urinib ko‘ring.');}
    }
    if(['auth-email','auth-google'].includes(action)){
      const site=passkeyOrigin(req),active=await session(req),binding=active?readCookie(req):'';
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
      const site=passkeyOrigin(req),active=await session(req),binding=active?readCookie(req):'';
      if(!site)return fail(403,'VibeGo.uz manzilidan kiring.');
      if(!limit('passkey:'+ip,30)||!limit('passkey:all',700))return fail(429,'Bir daqiqadan so‘ng qayta urinib ko‘ring.');
      if(action==='passkey-finish'){
        const flow=readFlow(req);
        if(!flow||flow!==req.body?.flow)return fail(401,'Kirish oynasini qayta oching.');
        try{
          const user=await passkeys.finish({flow,response:req.body.response,binding,site});
          // Linking a passkey keeps the existing Telegram session and account unchanged.
          if(active&&String(active.user.id)===String(user.id))return res.json({ok:true,linked:true,account:publicAccount(active)});
          return await establish(req,res,{user,initData:null});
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
    if(action==='native-pair'){
      const sid=readCookie(req),active=await session(req);
      if(!active||active.key!==req.body?.key)return fail(403,'Avval sayt profilingizga kiring.');
      if(await blocked(req,active.user.id,true))return fail(403,blockedMessage);
      if(sharedRate){
        const quota=await sharedRate.authIssue(active.user.id,'native-pair');
        if(!quota.allowed){if(quota.retryAfter)res.set('Retry-After',String(quota.retryAfter));return fail(quota.unavailable?503:429,'Birozdan keyin qayta urinib ko‘ring.');}
      }
      if(!limit('native-pair:'+active.user.id,5,300000)||pairs.size>=2000)return fail(429,'Birozdan keyin qayta urinib ko‘ring.');
      for(const [code,row] of pairs)if(row.owner===String(active.user.id))pairs.delete(code);
      const code=randomBytes(8).toString('hex').toUpperCase();
      pairs.set(code,{sid,owner:String(active.user.id),until:now()+120000});
      return res.json({code,seconds:120});
    }
    if(action==='code'){
      const {initData}=req.body||{};
      if(typeof initData!=='string'||initData.length>12288)return fail(401,'Botdan qayta oching.');
      const user=verifyTelegramInitData(initData);
      const params=new URLSearchParams(initData);
      const auth=Number(params.get('auth_date'))*1000;
      if(!user||Math.abs(now()-auth)>180000)return fail(401,'Botdagi kirish tugmasini qayta bosing.');
      try{if(await blocked(req,user.id))return fail(403,blockedMessage)}catch{return fail(503,'Kirish xizmati vaqtincha ishlamayapti.')}
      if(sharedRate){
        const quota=await sharedRate.authIssue(user.id,'telegram-code');
        if(!quota.allowed){if(quota.retryAfter)res.set('Retry-After',String(quota.retryAfter));return fail(quota.unavailable?503:429,'Birozdan keyin qayta urinib ko‘ring.');}
      }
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
      codes.delete(code);
      try{return await establish(req,res,link)}catch{return fail(503,'Kirishni saqlab bo‘lmadi. Qayta urinib ko‘ring.')}
    }
    if(action==='logout'){
      const s=await session(req);
      if(s&&req.body?.key!==s.key)return fail(403,'Sahifani yangilang.');
      await revoke(readCookie(req));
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
      const result=await providers.finish({flow:readOAuth(req),code:req.query?.code,origin,linkedSession:async(id,owner)=>{
        const s=await lookup(id);return !!s&&String(s.user.id)===String(owner?.id);
      }});
      const old=result.binding?await lookup(result.binding):null;
      if(result.binding&&(!old||String(old.user.id)!==String(result.user.id)))throw Error('Session changed');
      return await establish(req,res,{user:result.user,provider:old?.provider||result.provider||'google',initData:old?.initData||null},result.destination,result.binding);
    }catch{return res.redirect(303,'/sayt?vibe_auth=failed')}
  }
  async function nativeHandle(req,res){
    res.set('Cache-Control','private, no-store');
    const fail=(status,error)=>res.status(status).json({error});
    if(!fromNative(req))return fail(403,'Ilova manzilini tekshiring.');
    const {action}=req.params;
    const ip=(req.get('x-real-ip')||req.ip||'').slice(0,90);
    if(action==='google-start'||action==='google-native-start'){
      if(!firebase.config())return fail(503,'Google orqali kirish yoqilmagan.');
      const nativeClient=action==='google-native-start'?firebase.nativeClientId?.():null;
      if(action==='google-native-start'&&!nativeClient)return fail(503,'Android Google kirishi hali sozlanmagan.');
      const challenge=req.body?.challenge;
      if(typeof challenge!=='string'||!/^[a-f0-9]{64}$/.test(challenge))return fail(400,'Kirish kodi noto‘g‘ri.');
      if(!limit('native-google-start:'+ip,8,600000)||!limit('native-google-start:all',120))return fail(429,'Birozdan keyin qayta urinib ko‘ring.');
      for(const [key,row] of nativeFlows)if(row.until<=now())nativeFlows.delete(key);
      if(nativeFlows.size>=2000)return fail(503,'Kirish xizmati hozir band.');
      const flow=randomBytes(24).toString('base64url');nativeFlows.set(flow,{challenge,until:now()+300000,authorized:null,busy:false,native:!!nativeClient});
      if(nativeClient)return res.json({ok:true,flow,seconds:300,clientId:nativeClient});
      return res.json({ok:true,flow,seconds:300,url:'https://vibego.uz/sayt/android-login?flow='+flow});
    }
    if(['google-status','google-complete','google-cancel','google-native-authorize'].includes(action)){
      const flow=req.body?.flow,verifier=req.body?.verifier,row=typeof flow==='string'&&/^[A-Za-z0-9_-]{32}$/.test(flow)?nativeFlows.get(flow):null;
      if(!row||row.until<=now()||typeof verifier!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(verifier)||createHash('sha256').update(verifier).digest('hex')!==row.challenge)return fail(401,'Kirish muddati tugagan yoki kod xato.');
      if(action==='google-cancel'){nativeFlows.delete(flow);return res.json({ok:true});}
      if(!limit('native-google-status:'+flow,90,300000))return fail(429,'Biroz kutib qayta tekshiring.');
      if(action==='google-native-authorize'){
        if(!row.native||row.busy||row.authorized)return fail(409,'Android tasdiqlovi qayta ishlatilmaydi.');
        row.busy=true;try{
          const verified=await firebase.nativeIdentity(req.body?.idToken,row.challenge);
          const ownerEmail=String(process.env.VIBE_DIDIT_SANDBOX_ALLOWED_EMAIL||'').trim().toLowerCase();
          if(process.env.VIBE_DIDIT_SANDBOX_ENABLED==='true'&&process.env.VIBE_MYID_LIVE_ENABLED!=='true'&&(!ownerEmail||String(verified.email||'').toLowerCase()!==ownerEmail))return fail(403,'Bu yopiq Android sinovi faqat egasining hisobiga ruxsat etilgan.');
          const user=await firebase.resolve(verified,null);if(nativeFlows.get(flow)!==row||row.until<=now())return fail(409,'Kirish muddati tugadi.');
          if(await blocked(req,user.id,true))return fail(403,blockedMessage);
          if(nativeFlows.get(flow)!==row||row.until<=now())return fail(409,'Kirish muddati tugadi.');
          row.authorized={user,email:verified.email};return res.json({ok:true,user:safeUser(user)});
        }catch{return fail(401,'Google orqali kirish tasdiqlanmadi.');}finally{row.busy=false;}
      }
      if(!row.authorized)return res.json({ok:true,pending:true});
      const {user,email}=row.authorized;
      if(action==='google-status')return res.json({ok:true,pending:false,user:safeUser(user),email});
      if(req.body?.confirm!==true)return fail(400,'Google hisobini tasdiqlang.');
      nativeFlows.delete(flow);
      if(await blocked(req,user.id,true))return fail(403,blockedMessage);
      const id=randomBytes(32).toString('base64url'),key='site:'+randomBytes(24).toString('base64url');
      const sandboxEmail=String(process.env.VIBE_DIDIT_SANDBOX_ALLOWED_EMAIL||'').trim().toLowerCase();
      const value={user,provider:'google',initData:null,until:now()+sessionTTL,key,native:true,identityRequired:true,diditSandboxOwner:!!sandboxEmail&&String(email||'').toLowerCase()===sandboxEmail};
      const {store}=await openSessions();cleanExpired(store);
      if(!await store.put(sessionPath(id),seal(id,value),false))throw Error('Native session conflict');
      if(sessions.size>=5000)sessions.delete(sessions.keys().next().value);
      sessions.set(id,value);seen(req,value.user,'google',res,'website');
      return res.json({ok:true,token:id,user:safeUser(user),googleVerified:true,identityRequired:true});
    }
    if(action==='login'){
      const ip=(req.get('x-real-ip')||req.ip||'').slice(0,90);
      if(!limit('native-login:'+ip,15)||!limit('native-login-all',300))return fail(429,'Birozdan keyin qayta urinib ko‘ring.');
      const code=typeof req.body?.code==='string'?req.body.code.replace(/[\\s-]/g,'').toUpperCase():'';
      if(!/^[A-F0-9]{16}$/.test(code))return fail(401,'Ulash kodi xato yoki muddati tugagan.');
      const pair=pairs.get(code);
      if(!pair||pair.until<=now())return fail(401,'Ulash kodi xato yoki muddati tugagan.');
      // Consume before the first asynchronous operation to prevent replay.
      pairs.delete(code);
      const active=await lookup(pair.sid);
      if(!active||active.native||String(active.user.id)!==pair.owner||await blocked(req,active.user.id,true))
        return fail(401,'Ulash kodi xato yoki muddati tugagan.');
      const id=randomBytes(32).toString('base64url'),key='site:'+randomBytes(24).toString('base64url');
      const value={user:active.user,provider:active.provider,initData:active.initData||null,until:now()+sessionTTL,key,native:true};
      const {store}=await openSessions();cleanExpired(store);
      if(!await store.put(sessionPath(id),seal(id,value),false))throw Error('Native session conflict');
      if(sessions.size>=5000)sessions.delete(sessions.keys().next().value);
      sessions.set(id,value);seen(req,value.user,value.provider||'website',res,'website');
      return res.json({ok:true,token:id,user:value.user});
    }
    const token=nativeToken(req),active=await lookup(token);
    if(!active?.native||await blocked(req,active.user.id))return fail(401,'Ilovani qayta ulang.');
    if(action==='update'||action==='update-download'){
      if(!limit('native-update:'+action+':'+active.user.id,action==='update-download'?3:20,60_000))return fail(429,'Biroz kutib qayta urinib ko‘ring.');
      return nativeUpdate(req,res,active,action,async()=>{const again=await lookup(token);return again?.native===true&&String(again.user?.id)===String(active.user.id)&&!await blocked(req,active.user.id);});
    }
    if(action==='renewtest-update'||action==='renewtest-update-download'){
      return renewtestUpdate(req,res,active,action,async()=>{const again=await lookup(token);return again?.native===true&&again.provider==='google'&&String(again.user?.id)===String(active.user.id)&&!await blocked(req,active.user.id);});
    }
    if(action==='logout'){await revoke(token);return res.json({ok:true});}
    if(action==='didit-test-start'||action==='didit-test-status'){
      if(active.provider!=='google'||!diditSandbox.enabled(active.user.id,active.diditSandboxOwner===true))return fail(403,'Didit sinovi faqat tasdiqlangan sinov hisobida mavjud.');
      if(!limit('didit-test:'+active.user.id,action==='didit-test-start'?5:15,60000))return fail(429,'Biroz kutib qayta urinib ko‘ring.');
      if(action==='didit-test-start'&&req.body?.consent!==true)return fail(400,'Sinovga rozilik bering.');
      const country=req.body?.country??null;
      if(action==='didit-test-start'&&country!==null&&(typeof country!=='string'||!/^[A-Z]{3}$/.test(country)))return fail(400,'Davlat kodi noto‘g‘ri.');
      const result=action==='didit-test-start'?await diditSandbox.start(active.user.id,true,active.diditSandboxOwner===true,country):await diditSandbox.status(active.user.id,active.diditSandboxOwner===true);
      return res.json({ok:true,sandbox:true,...result});
    }
    if(action==='identity-status'){
      if(active.provider!=='google')return fail(403,'Avval Google hisob orqali kiring.');
      const result=await identityGate(active.user.id);
      if(result.verified&&!await ensureNativeRegistration(openSessions,active.user.id,result.identity,now()).catch(()=>false))return fail(503,'Tasdiqlangan profilni saqlab bo‘lmadi.');
      return res.json({ok:true,...result,diditSandbox:diditSandbox.enabled(active.user.id,active.diditSandboxOwner===true)});
    }
    if(action==='account')return res.json({ok:true,user:safeUser(active.user),googleVerified:active.provider==='google',identityRequired:active.identityRequired===true});
    return res.sendStatus(404);
  }
  async function middleware(req,res,next){
    // Native endpoints authenticate themselves; no browser-cookie fallback.
    if(req.path.startsWith('/api/native/'))return next();
    const token=nativeToken(req);
    if(token){
      res.set('Cache-Control','private, no-store');
      const endpoint=req.path.slice(5);
      if(!fromNative(req)||!nativeAllowed.has(endpoint)||!req.body||typeof req.body!=='object'||Array.isArray(req.body))
        return res.status(403).json({error:'Bu amal Android ilovasida ruxsat etilmagan.'});
      const s=await lookup(token);
      if(!s?.native)return res.status(401).json({code:'NATIVE_SESSION_EXPIRED',error:'Ilovani qayta ulang.'});
      if(await blocked(req,s.user.id)){sessions.delete(token);return res.status(403).json({code:'ACCOUNT_BLOCKED',error:blockedMessage});}
      if(s.identityRequired){
        const check=await identityGate(s.user.id);
        if(!check.verified)return res.status(403).json({code:'IDENTITY_REQUIRED',error:'Shaxsni rasmiy tasdiqlash talab qilinadi.'});
      }
      seen(req,s.user,s.provider||'website',res,'website');
      req.siteAuthProvider=s.provider||(s.initData?'telegram':'website');
      const linked=telegramValid(s,now());
      const legacyTranslation=endpoint==='ai'?legacyNativeTranslation(req.body):null;
      if(!linked&&!siteOnly.has(endpoint)&&!independent.has(endpoint)&&!legacyTranslation)return res.status(403).json({code:'TELEGRAM_REQUIRED',error:'Bu xizmat uchun Telegram hisobidan kirish kerak.'});
      // Profile removal and wallet/admin actions are not part of this preview.
      if(endpoint==='site-live'&&req.body.action!=='connect')return res.status(403).json({error:'Android jonli efir amali ruxsat etilmagan.'});
      if(endpoint==='site-reels'&&!['list','publish','play','remove','like','save','comment','comments','remove-comment','report'].includes(req.body.action))return res.status(403).json({error:'Reels amali ruxsat etilmagan.'});
      if(endpoint==='dating'&&(Object.hasOwn(req.body,'admin_action')||!['own_profile','profile','discover','intro','intro_list','intro_accept','like','matches','chat','read_match','visibility','bookmark','block','preferences','heartbeat'].includes(req.body.action)))return res.status(403).json({error:'Tanishuv amali ruxsat etilmagan.'});
      if(endpoint==='voice'&&!['list','join','create','leave','sync','reaction','hand','avatar','stage-leave'].includes(req.body.action))return res.status(403).json({error:'Ovozli xona amali ruxsat etilmagan.'});
      if(endpoint==='vibe-chat'&&!['connect','file-start','file-part','file-finish','file-abort','file-read'].includes(req.body.action))return res.status(403).json({error:'Android chat amali ruxsat etilmagan.'});
      if(endpoint==='profile'&&req.body.action!=='get')return res.status(403).json({error:'Bu profil amali hozircha mavjud emas.'});
      if(endpoint==='life'&&!['load','move','city','story'].includes(req.body.action))return res.status(403).json({error:'Android o‘yin amali ruxsat etilmagan.'});
      if(endpoint==='serial-media'&&!['list','play','latest'].includes(req.body.action))return res.status(403).json({error:'Faqat serialni ko‘rish mumkin.'});
      if(endpoint==='school'&&!['questions','submit','board','explain'].includes(req.body.action))return res.status(403).json({error:'Android maktab amali ruxsat etilmagan.'});
      if(endpoint==='site-support'&&!['list','get','read','reply','create'].includes(req.body.action))return res.status(403).json({error:'Android murojaat amali ruxsat etilmagan.'});
      if(endpoint==='site-referrals'&&req.body.action!=='invite')return res.status(403).json({error:'Android ilovasida faqat shaxsiy taklif havolasi mavjud.'});
      if(endpoint==='site-premium'&&!['account','plans','quiz','submit','buy'].includes(req.body.action))return res.status(403).json({error:'Hamyonning bu amali Android uchun ruxsat etilmagan.'});
      if(endpoint==='stories'&&!['list','publish','view','like','comment'].includes(req.body.action))return res.status(403).json({error:'Bu hikoya amali hozircha mavjud emas.'});
      if(endpoint==='site-feed'&&(!['list','one','publish','like','comment','edit','remove','removeComment','report'].includes(req.body.action)||(req.body.action==='list'&&req.body.tab!=null&&!['latest','mine'].includes(req.body.tab))))return res.status(403).json({error:'Bu lenta amali hozircha mavjud emas.'});
      req.siteViewer=s.user;
      req.siteSessionRef=sessionPath(token);req.siteSessionRevoke=()=>revoke(token);
      req.siteSessionFresh=async()=>{try{const value=await lookup(token);return value===s&&value.until>now()&&!await blocked(req,s.user.id,true)}catch{return false}};
      req.siteActive=(cookie=null)=>cookie===null&&sessions.get(token)===s&&s.until>now()&&!moderation?.isBlockedCached?.(String(s.user.id))&&!moderation?.isIpBlockedCached?.(req,String(s.user.id));
      req.siteNative=true;req.siteSocketActive=headers=>!headers.cookie&&!headers.origin&&headers.authorization==='Bearer '+token&&req.siteActive();
      if(legacyTranslation){req.vibeLegacyTranslation=legacyTranslation;delete req.body.initData;}else if(siteOnly.has(endpoint)||independent.has(endpoint)){delete req.body.initData;}else {delete req.siteViewer;req.body.initData=s.initData;}
      return next();
    }

    const marker=req.body?.initData;
    if(typeof marker!=='string'||!marker.startsWith('site:')){
      if(moderation&&req.method==='POST'&&allowed.has(req.path.slice(5))&&typeof marker==='string'&&marker.length<=12288){
        const user=verifyTelegramInitData(marker);
        if(user){
          try{if(await blocked(req,user.id))return res.status(403).json({code:'ACCOUNT_BLOCKED',error:blockedMessage});}
          catch{return res.status(503).json({error:'Kirish xizmati vaqtincha ishlamayapti.'})}
          seen(req,user,'telegram',res,'telegram');
        }
      }
      return next();
    }
    res.set('Cache-Control','private, no-store');
    if(req.method!=='POST'||!allowed.has(req.path.slice(5))||!fromSite(req))
      return res.status(403).json({error:'Sayt manzilini tekshiring.'});
    let s;try{s=await session(req)}catch{return res.status(503).json({error:'Kirish xizmati vaqtincha ishlamayapti. Qayta urinib ko‘ring.'})}
    if(!s||s.key!==marker)return res.status(401).json({code:'WEB_SESSION_EXPIRED',error:'Saytga qayta kiring.'});
    try{if(await blocked(req,s.user.id)){sessions.delete(readCookie(req));return res.status(403).json({code:'ACCOUNT_BLOCKED',error:blockedMessage})}}
    catch{return res.status(503).json({error:'Kirish xizmati vaqtincha ishlamayapti.'})}
    seen(req,s.user,s.provider||'website',res);
    const endpoint=req.path.slice(5);
    req.siteAuthProvider=s.provider||(s.initData?'telegram':'website');
    const linked=telegramValid(s,now());
    if(!linked&&!siteOnly.has(endpoint)&&!independent.has(endpoint))return res.status(403).json({code:'TELEGRAM_REQUIRED',error:'Bu xizmat uchun Telegram hisobidan kirish kerak. Vibe Qo‘ng‘iroq va sayt profili mustaqil ishlaydi.'});
    if(siteOnly.has(endpoint)||(!linked&&independent.has(endpoint))){
      req.siteViewer=s.user;
      const sid=readCookie(req);
      req.siteSessionRef=sessionPath(sid);
      req.siteSessionRevoke=()=>revoke(sid);
      req.siteSessionFresh=async()=>{try{const value=await lookup(sid);return value===s&&value.until>now()&&!await blocked(req,s.user.id,true)}catch{return false}};
      req.siteActive=(cookie=null)=>sessions.get(sid)===s&&s.until>now()&&!moderation?.isBlockedCached?.(String(s.user.id))&&!moderation?.isIpBlockedCached?.(req,String(s.user.id))&&
        (cookie===null||readCookie({get:()=>cookie})===sid);
      delete req.body.initData;
    }else req.body.initData=s.initData;
    return next();
  }
  return {handle,nativeHandle,account,middleware,authCallback,providers:()=>{const options=providers.options(),f=firebase.config();return f?{...options,google:true,firebase:f}:options},close:()=>clearInterval(timer)};
}



