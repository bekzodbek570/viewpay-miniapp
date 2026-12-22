import {BlockList,isIP} from 'node:net';
import {createHash} from 'node:crypto';
import {isMemberId} from './site-referrals.js';
export const moderationAdmin='8728511614';
const day=86400000, ttl=30*day, hour=3600000, prefix='moderation/activity/';
const networkPrefix='moderation/ip-blocks/';
const networkKey=ip=>networkPrefix+createHash('sha256').update(ip).digest('hex');
const regionPath=id=>'moderation/russia-exempt/'+id;
const autoRussia=(a,t)=>Boolean(a&&(a.country==='RU'&&Date.parse(a.lastSeen)>t-ttl||Number(a.russiaSeenAt)>t-ttl));
const banPath=id=>'moderation/blocked/'+id, memberPath=id=>'members/'+id;
const excluded=new BlockList();
for(const [ip,bits] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',3]])excluded.addSubnet(ip,bits,'ipv4');
for(const [ip,bits] of [['::',96],['fc00::',7],['fe80::',10],['ff00::',8],['2001:db8::',32]])excluded.addSubnet(ip,bits,'ipv6');
function validIp(x){
  if(typeof x!=='string')return null;
  let v=x.trim().toLowerCase();
  if(v.startsWith('::ffff:')&&isIP(v.slice(7))===4)v=v.slice(7);
  const family=isIP(v);
  return family&&!excluded.check(v,'ipv'+family)?v:null;
}
export function observedIp(req,railway=Boolean(process.env.RAILWAY_ENVIRONMENT_ID)){
  if(railway){
    // Railway's Internet edge supplies X-Real-IP. Do not accept forwarded chains or CF claims.
    if(!/^[a-z]{3}\d{1,3}$/i.test(req.get?.('x-railway-edge')||''))return null;
    return validIp(req.get?.('x-real-ip'));
  }
  return validIp(req.socket?.remoteAddress);
}
let geo;
async function localCountry(ip){
  geo??=import('geoip-country').then(m=>m.default||m);
  return (await geo).lookup(ip)?.country||null;
}
const tidy=(s,n)=>typeof s==='string'?s.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,n):'';
const name=(obj,a,b)=>[tidy(obj?.[a],64),tidy(obj?.[b],64)].filter(Boolean).join(' ');
const allowedProvider=new Set(['telegram','google','passkey','email','website']);
const idOf=x=>String(x??''), iso=t=>new Date(t).toISOString();
const validFile=x=>typeof x==='string'&&x.endsWith('.json')&&isMemberId(x.slice(0,-5));
export function createSiteModeration({open,now=Date.now,edgeIp=observedIp,lookupCountry=localCountry}){
  let onBlock=()=>{},cleaning=false,nextClean=0;
  const activityWrites=new Map(), blockReads=new Map(), blockWrites=new Map(), cached=new Map(), sampled=new Map(), networkCache=new Map(), recentIps=new Map(), regionCache=new Map();
  function limit(map,key,value,max=5000){
    if(!map.has(key)&&map.size>=max)map.delete(map.keys().next().value);
    map.set(key,value);
  }
  function queue(map,id,work){
    const current=(map.get(id)||Promise.resolve()).catch(()=>{}).then(work);
    map.set(id,current);
    const clear=()=>{if(map.get(id)===current)map.delete(id)};
    current.then(clear,clear);
    return current;
  }
  async function cleanup(){
    if(cleaning||now()<nextClean)return;
    cleaning=true;nextClean=now()+hour;
    for(const [ip,ids] of recentIps){for(const [id,t] of ids)if(now()-t>hour)ids.delete(id);if(!ids.size)recentIps.delete(ip)}
    try{
      const {store}=await open();
      if(!store.moderationList)return;
      const cutoff=now()-ttl;
      for(let page=0;page<10;page++){
        const entries=await store.moderationList(0,100,true);
        const expired=entries.filter(x=>validFile(x.name)&&Date.parse(x.updatedAt)<cutoff);
        for(let i=0;i<expired.length;i+=8)await Promise.all(expired.slice(i,i+8).map(x=>{
          const id=x.name.slice(0,-5);
          return queue(activityWrites,id,async()=>{
            const a=await store.get(prefix+id);
            if(a&&Date.parse(a.lastSeen)<cutoff)await store.remove(prefix+id);
          });
        }));
        if(expired.length<100)break;
      }
      if(store.moderationNetworkList){for(const x of await store.moderationNetworkList(0,100,true)){if(!/^[a-f0-9]{64}\.json$/.test(x.name))continue;const path=networkPrefix+x.name.slice(0,-5),record=await store.get(path);if(record&&Date.parse(record.until)<=now())await store.remove(path)}}
    }catch{nextClean=now()+60000}
    finally{cleaning=false}
  }
  const timer=setInterval(()=>void cleanup(),hour);timer.unref?.();
  function observe(req,user,provider,{rateLimited=false,surface=null}={}){
    const id=idOf(user?.id),t=now();
    if(!isMemberId(id)||activityWrites.size>=500)return;
    const ip=edgeIp(req),slot=sampled.get(id+':'+(surface||'other'))||{};
    const windowStart=Number.isFinite(slot.windowStart)&&t-slot.windowStart<60000?slot.windowStart:t;
    const requests=windowStart===slot.windowStart?(slot.requests||0)+(rateLimited?0:1):(rateLimited?0:1);
    const burst=!rateLimited&&requests===120;
    let shared=0;
    if(ip){
      const ids=recentIps.get(ip)||new Map();
      for(const [member,seenAt] of ids)if(t-seenAt>hour)ids.delete(member);
      if(ids.size>=50&&!ids.has(id))ids.delete(ids.keys().next().value);
      ids.set(id,t);shared=ids.size;limit(recentIps,ip,ids);
    }
    const key=rateLimited?'rate':burst?'burst':'normal';
    const due=!Number.isFinite(slot[key])||t-slot[key]>=(rateLimited?15000:burst?60000:300000)||(shared>=3&&!(slot.shared>=3))||(!!ip&&ip!==slot.ip);
    limit(sampled,id+':'+(surface||'other'),{...slot,windowStart,requests,shared,ip,[key]:due?t:slot[key]});
    if(!due)return;
    void queue(activityWrites,id,async()=>{
      const {store}=await open(),prior=await store.get(prefix+id);
      let country=ip&&ip===prior?.ip?prior.country:null;
      if(ip&&!country)try{const code=await lookupCountry(ip);if(/^[A-Z]{2}$/.test(code||''))country=code}catch{}
      const recent=Array.isArray(prior?.limited)?prior.limited.filter(v=>Number.isFinite(v)&&v>t-hour).slice(-9):[];
      if(rateLimited)recent.push(t);
      const previous=Date.parse(prior?.lastSeen)>t-ttl?prior?.lastKnownCountry||prior?.country:null;
      const isChange=Boolean(previous&&country&&previous!==country);
      const russiaSeenAt=country==='RU'?t:Math.max(Number(prior?.russiaSeenAt)||0,prior?.country==='RU'?Date.parse(prior.lastSeen)||0:0);
      if(russiaSeenAt>t-ttl)limit(regionCache,id,{checkedUntil:t+30000,exemptUntil:russiaSeenAt+ttl});
      const fullName=name(user,'first_name','last_name');
      const websiteObservation=surface==='website'?{ip,country,name:fullName,lastSeen:iso(t)}:(Date.parse(prior?.websiteObservation?.lastSeen)>t-ttl?prior.websiteObservation:null);
      await store.put(prefix+id,{ip,country,surface,websiteObservation,lastKnownCountry:country||previous||null,russiaSeenAt:russiaSeenAt>t-ttl?russiaSeenAt:null,
        changeAt:isChange?t:prior?.changeAt>t-hour?prior.changeAt:null,
        changeFrom:isChange?previous:prior?.changeAt>t-hour?prior.changeFrom:null,
        changeTo:isChange?country:prior?.changeAt>t-hour?prior.changeTo:null,
        lastSeen:iso(t),name:name(user,'first_name','last_name'),provider:allowedProvider.has(provider)?provider:'website',limited:recent,burstAt:burst?t:prior?.burstAt||null,shared:shared>=3?shared:(prior?.ip===ip&&prior?.sharedAt>t-hour?prior.shared||0:0),sharedAt:shared>=3?t:prior?.ip===ip?prior?.sharedAt||null:null},true);
    }).catch(()=>{});
    void cleanup();
  }
  function isBlockedCached(id){return cached.get(idOf(id))?.blocked===true;}
  async function isBlocked(id,{fresh=false}={}){
    id=idOf(id);if(!isMemberId(id)||id===moderationAdmin)return false;
    const writing=blockWrites.get(id);if(writing)await writing.catch(()=>{});
    const local=cached.get(id);
    if(!fresh&&local&&local.until>now())return local.blocked;
    if(blockReads.has(id))return blockReads.get(id);
    const run=(async()=>{
      const {store}=await open();
      const blocked=!!(await store.get(banPath(id)))?.blockedAt;
      if(!blockWrites.has(id))limit(cached,id,{blocked,until:now()+(blocked?10000:3000)});
      return blocked;
    })();
    blockReads.set(id,run);
    try{return await run}finally{if(blockReads.get(id)===run)blockReads.delete(id)}
  }
  // A Russian exit IP or previously observed Russian connection is a network-only exception.
  // Never bypass an account ban or an actual abuse signal.
  async function russiaException(store,id,ip){
    const t=now(),key=idOf(id),cache=regionCache.get(key);
    if(cache?.checkedUntil>t&&cache.exemptUntil>t)return true;
    const [activity,manual]=await Promise.all([store.get(prefix+key),store.get(regionPath(key))]);
    let country=null;
    try{if(ip)country=await lookupCountry(ip);}catch{}
    const exempt=Boolean(manual?.enabledAt||country==='RU'||autoRussia(activity,t));
    const lastRussia=Math.max(Number(activity?.russiaSeenAt)||0,activity?.country==='RU'?Date.parse(activity.lastSeen)||0:0);
    limit(regionCache,key,{checkedUntil:t+30000,exemptUntil:manual?.enabledAt?Number.MAX_SAFE_INTEGER:country==='RU'?t+300000:lastRussia+ttl});
    return exempt;
  }
  function isIpBlockedCached(req,id){
    if(idOf(id)===moderationAdmin)return false;
    const ip=edgeIp(req),hit=ip&&networkCache.get(ip);
    return !!(hit&&hit.blockedUntil>now()&&!(regionCache.get(idOf(id))?.exemptUntil>now()));
  }
  async function isIpBlocked(req,id,{fresh=false}={}){
    if(idOf(id)===moderationAdmin)return false;
    const ip=edgeIp(req);if(!ip)return false;
    const c=networkCache.get(ip);
    if(!fresh&&c&&c.until>now()){
      if(c.blockedUntil<=now())return false;
      const {store}=await open();return !(await russiaException(store,id,ip));
    }
    const {store}=await open(),val=await store.get(networkKey(ip)),blockedUntil=Date.parse(val?.until)||0;
    limit(networkCache,ip,{until:now()+(blockedUntil>now()?10000:3000),blockedUntil});
    return blockedUntil>now()&&!(await russiaException(store,id,ip));
  }
  async function info(store,id){
    const [saved,p,ban,manual]=await Promise.all([store.get(prefix+id),store.get(memberPath(id)),store.get(banPath(id)),store.get(regionPath(id))]);
    if(!saved&&!p&&!ban)return null;
    const a=Date.parse(saved?.lastSeen)>now()-ttl?saved:null;
    const count=(a?.limited||[]).filter(v=>v>now()-hour).length;
    const vpnExempt=Boolean(manual?.enabledAt||autoRussia(a,now()));
    const signals=[];
    if(count>=3)signals.push('So‘nggi soatda so‘rov chegarasiga '+count+' marta yetgan');
    if(a?.burstAt>now()-hour)signals.push('Bir daqiqada kamida 120 ta so‘rov yuborgan');
    if(!vpnExempt&&a?.country&&a?.shared>=3&&a?.sharedAt>now()-hour)signals.push('Bir IP orqali '+a.shared+' ta hisob ko‘ringan (VPN yoki umumiy internet bo‘lishi mumkin)');
    if(!vpnExempt&&a?.changeAt>now()-hour&&a?.changeFrom&&a?.changeTo)signals.push('IP mamlakati '+a.changeFrom+' dan '+a.changeTo+' ga o‘zgargan (VPN yoki safar bo‘lishi mumkin)');
    const network=a?.ip?await store.get(networkKey(a.ip)):null;
    return {id,name:name(p,'first','last')||tidy(a?.name,130)||'Vibe foydalanuvchisi',provider:a?.provider||p?.source||null,
      ip:a?.ip||null,country:a?.country||null,lastSeen:a?.lastSeen||null,registeredAt:p?.registeredAt||null,blocked:!!ban?.blockedAt,
      blockedAt:ban?.blockedAt||null,reason:ban?.reason||null,
      vpnExempt,manualRussia:Boolean(manual?.enabledAt),russiaSeenAt:a?.russiaSeenAt||null,networkBlockedUntil:!vpnExempt&&Date.parse(network?.until)>now()?network.until:null,signals};
  }
  async function handler(req,res){
    res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Robots-Tag','noindex');
    const fail=(status,error)=>res.status(status).json({error});
    if(!req.siteActive?.()||idOf(req.siteViewer?.id)!==moderationAdmin)return fail(403,'Faqat administrator.');
    const {action,id:raw,reason}=req.body||{};
    try{
      const {store}=await open();
      void cleanup();
      if(action==='network-list'){
        const entries=await store.moderationNetworkList(0,100,false),blocks=[];
        for(const x of entries){if(!/^[a-f0-9]{64}\.json$/.test(x.name))continue;const record=await store.get(networkPrefix+x.name.slice(0,-5));if(record&&Date.parse(record.until)>now())blocks.push({ip:record.ip,until:record.until,reason:record.reason})}
        return res.json({ok:true,blocks});
      }
      if(action==='network-unblock'){
        const ip=validIp(req.body.ip);if(!ip)return fail(400,'IP manzil noto‘g‘ri.');
        await store.remove(networkKey(ip));limit(networkCache,ip,{until:now()+3000,blockedUntil:0});return res.json({ok:true});
      }
      if(action==='list'){
        const offset=req.body.offset??0;
        if(!Number.isSafeInteger(offset)||offset<0||offset>10000)return fail(400,'Sahifa noto‘g‘ri.');
        const blocked=req.body.scope==='blocked',suspicious=req.body.scope==='suspicious';
        const entries=await store.moderationList(offset,25,false,blocked);
        const items=await Promise.all(entries.filter(x=>validFile(x.name)).map(x=>info(store,x.name.slice(0,-5))));
        return res.json({ok:true,items:items.filter(x=>x&&(blocked?x.blocked:x.lastSeen)&&(!suspicious||x.signals.length)),next:entries.length===25?offset+25:null,limit:25});
      }
      const id=idOf(raw);
      if(!['lookup','block','unblock','network-block','russia-exempt','russia-unexempt'].includes(action)||!isMemberId(id))return fail(400,'Amal yoki ID noto‘g‘ri.');
      if(action!=='lookup'&&id===moderationAdmin)return fail(400,'Administrator hisobini bloklab bo‘lmaydi.');
      const item=await info(store,id);
      if(!item)return fail(404,'Foydalanuvchi topilmadi.');
      if(action==='lookup')return res.json({ok:true,item});
      if(action==='russia-exempt'||action==='russia-unexempt'){
        if(action==='russia-exempt')await store.put(regionPath(id),{enabledAt:iso(now())},true);else await store.remove(regionPath(id));
        regionCache.delete(id);return res.json({ok:true,item:await info(store,id)});
      }
      if(action==='network-block'){
        if(item.vpnExempt)return fail(400,'Rossiya VPN istisnosi faol. Haqiqiy spam bo‘lsa hisobning o‘zini bloklang.');
        const ip=validIp(req.body.ip);
        if(!ip||ip!==item.ip)return fail(409,'IP manzil o‘zgargan. Ma’lumotni yangilang.');
        if(ip===edgeIp(req))return fail(400,'O‘zingizning joriy IP manzilingizni bloklab bo‘lmaydi.');
        const owner=await store.get(prefix+moderationAdmin);
        if(ip===owner?.ip&&Date.parse(owner.lastSeen)>now()-hour)return fail(400,'Bu IP administrator bilan bir xil. Hisobning o‘zini bloklang.');
        const until=now()+day;await store.put(networkKey(ip),{ip,until:iso(until),reason:tidy(reason,160)||'Administrator qarori'},true);
        limit(networkCache,ip,{until:now()+3000,blockedUntil:until});return res.json({ok:true,item:await info(store,id)});
      }
      await queue(blockWrites,id,async()=>{
        if(blockReads.has(id))await blockReads.get(id).catch(()=>{});
        if(action==='block'){
          await store.put(banPath(id),{blockedAt:iso(now()),reason:tidy(reason,160)||'Administrator qarori'},true);
          limit(cached,id,{blocked:true,until:now()+10000});
          try{await onBlock(id)}catch{}
        }else{
          await store.remove(banPath(id));
          limit(cached,id,{blocked:false,until:now()+3000});
        }
      });
      return res.json({ok:true,item:await info(store,id)});
    }catch{return fail(503,'Ma’lumot vaqtincha olinmadi. Qayta urinib ko‘ring.')}
  }
  return {isBlocked,isBlockedCached,isIpBlocked,isIpBlockedCached,observe,handler,setOnBlock(fn){onBlock=typeof fn==='function'?fn:()=>{}},close:()=>clearInterval(timer),cleanup};
}
