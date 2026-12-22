import {createHash} from 'node:crypto';
import webpush from 'web-push';
import {prepareRegistration} from '../profile.js';
import {createRateGuard} from './request-security.js';
const root='website/live-push/',directory=root+'subscriptions',MAX=500;
const hash=s=>createHash('sha256').update(s).digest('hex');
const accountId=id=>typeof id==='string'&&/^(?:[1-9]\d{0,14}|vibe_[a-f0-9]{32})$/.test(id);
function asKey(value,bytes){if(typeof value!=='string'||!/^[-_A-Za-z0-9]+$/.test(value))return null;const raw=Buffer.from(value,'base64url');return raw.length===bytes&&raw.toString('base64url')===value?raw:null;}
export function checkedPushEndpoint(value){
 if(typeof value!=='string'||value.length>2048)return null;
 try{const u=new URL(value);const host=u.hostname.toLowerCase();const trusted=host==='fcm.googleapis.com'||host==='updates.push.services.mozilla.com'||host==='push.services.mozilla.com'||host==='web.push.apple.com'||host.endsWith('.push.apple.com');
  if(!trusted||u.protocol!=='https:'||u.port||u.username||u.password||u.hash||u.pathname==='/')return null;
  return u.href;
 }catch{return null;}
}
function subscription(value){const endpoint=checkedPushEndpoint(value?.endpoint),publicKey=asKey(value?.keys?.p256dh,65),auth=asKey(value?.keys?.auth,16);if(!endpoint||!publicKey||publicKey[0]!==4||!auth)return null;return {endpoint,keys:{p256dh:value.keys.p256dh,auth:value.keys.auth}};}
function keyPair(value){return asKey(value?.publicKey,65)?.[0]===4&&asKey(value?.privateKey,32)?value:null;}
export function createLivePush({open=prepareRegistration,push=webpush,now=Date.now,max=MAX}={}){
 const rate=createRateGuard({now,perKey:12,global:240,maxKeys:1000});let keyPromise,dispatch=Promise.resolve(),lastAlert=0;
 const seen=new Set();
 const key=endpoint=>directory+'/'+hash(endpoint);
 async function keys(store){
  if(!keyPromise)keyPromise=(async()=>{let pair=keyPair(await store.get(root+'vapid'));if(pair)return pair;
   const fresh=keyPair(push.generateVAPIDKeys());if(!fresh)throw Error('Push key unavailable');
   if(await store.put(root+'vapid',fresh,false))return fresh;
   pair=keyPair(await store.get(root+'vapid'));if(!pair)throw Error('Push key unavailable');return pair;
  })().catch(error=>{keyPromise=null;throw error});return keyPromise;
 }
 async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');const fail=(n,error)=>res.status(n).json({error});
  const id=String(req.siteViewer?.id||'');if(!accountId(id)||req.siteActive?.()!==true)return fail(401,'VibeGo hisobingizga kiring.');
  if(!rate(id))return fail(429,'Bir oz kutib qayta urining.');
  const q=req.body||{};try{
   const {store}=await open();if(q.action==='key'){const pair=await keys(store);return res.json({ok:true,publicKey:pair.publicKey});}
   const endpoint=checkedPushEndpoint(q.endpoint||q.subscription?.endpoint);if(!endpoint)return fail(400,'Bildirishnoma manzili qo‘llab-quvvatlanmaydi.');
   const path=key(endpoint),prior=await store.get(path);
   if(q.action==='status')return res.json({ok:true,subscribed:prior?.owner===id&&!!subscription(prior?.subscription)});
   if(q.action==='unsubscribe'){
    if(prior?.owner===id){if(req.siteActive?.()!==true)return fail(401,'Saytga qayta kiring.');await store.remove(path);}
    return res.json({ok:true,subscribed:false});
   }
   if(q.action!=='subscribe')return fail(400,'Noma’lum amal.');
   const sub=subscription(q.subscription);if(!sub||sub.endpoint!==endpoint||q.consent!==true)return fail(400,'Avval LIVE bildirishnomalariga ruxsat bering.');
   if(!prior){const rows=await store.referralList(directory,0,max+1);if(rows.length>=max)return fail(429,'Bildirishnomalar sinov limiti to‘ldi.');}
   if(req.siteActive?.()!==true)return fail(401,'Saytga qayta kiring.');
   const saved={version:1,owner:id,subscription:sub,updatedAt:now()};
   if(!await store.put(path,saved,true))throw Error('Push subscription storage unavailable');
   return res.json({ok:true,subscribed:true});
  }catch{return fail(503,'Bildirishnoma xizmati vaqtincha ishlamayapti.');}
 }
 async function notify(stream){
  if(!stream||typeof stream.id!=='string'||!/^[-_A-Za-z0-9]{20,100}$/.test(stream.id)||!Number.isFinite(stream.endsAt)||stream.endsAt<=now()||seen.has(stream.id))return;
  // Only the verified broadcaster's start hook can call this method. Rate-limit
  // rapid restarts to avoid bombarding opted-in phones; the live banner is independent.
  seen.add(stream.id);if(seen.size>100)seen.delete(seen.values().next().value);
  if(lastAlert&&now()-lastAlert<60000)return;lastAlert=now();
  const run=dispatch.catch(()=>{}).then(async()=>{
   const {store}=await open(),pair=await keys(store),rows=await store.referralList(directory,0,max,'created_at');
   const payload=JSON.stringify({title:'VibeGo LIVE 🔴',body:'Administrator jonli efirni boshladi. Tomosha qilish uchun bosing.',url:'/sayt/live',tag:'vibego-live',endsAt:stream.endsAt});
   for(let i=0;i<rows.length;i+=8){if(stream.endsAt<=now())break;await Promise.all(rows.slice(i,i+8).map(async record=>{
    const name=String(record.name||'').replace(/\.json$/,'');if(!/^[a-f0-9]{64}$/.test(name))return;
    const path=directory+'/'+name;try{const saved=await store.get(path),sub=subscription(saved?.subscription);if(!sub||!accountId(saved.owner)||hash(sub.endpoint)!==name)return;
     await push.sendNotification(sub,payload,{vapidDetails:{subject:'https://vibego.uz',publicKey:pair.publicKey,privateKey:pair.privateKey},TTL:Math.max(1,Math.min(300,Math.floor((stream.endsAt-now())/1000))),urgency:'normal',timeout:8000});
    }catch(error){if([404,410].includes(error?.statusCode))await store.remove(path).catch(()=>{});}
   }));}
  });dispatch=run.catch(()=>{});return run;
 }
 return {handler,notify};
}
