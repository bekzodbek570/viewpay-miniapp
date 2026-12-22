import {createHash,randomUUID} from 'node:crypto';
import {parseCode,validCode} from '../../web/direct-keys.js';
const orderId=/^[a-f0-9]{32}-[a-f0-9]{32}$/;
const root='website/ads/orders/', activePath='website/ads/active';
const prefix=id=>createHash('sha256').update('vibego-ads:'+id).digest('hex').slice(0,32)+'-';
const day=86400000;
const clean=(s,max)=>typeof s==='string'&&s.trim().length<=max&&!/[\x00-\x1f\x7f]/.test(s.trim())?s.trim():null;
function link(s){
 if(s===''||s==null)return '';
 if(typeof s!=='string'||s.length>500)return null;
 try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password&&u.hostname.includes('.')&& !/^\d|^localhost|\.local$|\.internal$/i.test(u.hostname)?u.href:null;}catch{return null;}
}
const categories=new Set(['service','product','business','job','realestate','education','event','other']);
function phoneNumber(value){
 if(value==null||value==='')return '';
 if(typeof value!=='string'||value.length>28||!/^\+?[0-9 ()-]+$/.test(value))return null;
 const n=value.replace(/[ ()-]/g,'');
 return /^\+?[0-9]{7,15}$/.test(n)?n:null;
}
async function resolveAdvertiser(store,value){
 if(typeof value!=='string'||value.length>160)return null;
 const input=value.trim();
 let id,entry,handle;
 if(input.startsWith('@')){
   handle=input.slice(1).toLowerCase();
   if(!/^[a-z0-9_]{3,32}$/.test(handle))return null;
   entry=await store.get('direct/handles/'+handle);id=entry?.id;
 }else{
   if(input.includes('://')){
     try{const u=new URL(input);if(u.protocol!=='https:'||!['vibego.uz','www.vibego.uz'].includes(u.hostname)||u.port||u.username||u.password||u.pathname!=='/sayt/call'||!u.hash)return null;}catch{return null;}
   }else if(!/^[A-Za-z0-9 -]+$/.test(input))return null;
   id=parseCode(input);
 }
 if(!validCode(id))return null;
 const person=await store.get('direct/people/'+id);
 if(!person||person.id!==id||!person.owner||!person.publicKey)return null;
 if(handle&&(person.owner!==entry.owner||String(person.details?.handle||'').toLowerCase()!==handle))return null;
 // Only the opt-in display identity and public chat ID are copied.
 return {chatId:id,advertiserName:clean(person.name,82)||'Reklama egasi'};
}
function publicView(o){
 return {title:o.title,description:o.description,url:o.url,expiresAt:o.expiresAt,
   category:categories.has(o.category)?o.category:'other',company:o.company||'',phone:o.phone||'',address:o.address||'',priceText:o.priceText||'',
   chatId:validCode(o.chatId)?o.chatId:'',advertiserName:o.advertiserName||''};
}
function view(o,now){const {owner,...data}=o;return {...data,status:o.status==='active'&&o.expiresAt<=now?'expired':o.status};}
export function createSiteAds({open,disabled=async()=>false,now=Date.now}){
 const rates=new Map();let queue=Promise.resolve(),cache=null,loading=null,generation=0;
 function rate(key,max,interval){
   const t=now();let value=rates.get(key);
   if(!value||value.until<=t){if(rates.size>=3000){for(const [k,v] of rates)if(v.until<=t)rates.delete(k);if(rates.size>=3000)return false;}
     rates.set(key,value={count:0,until:t+interval});}
   return ++value.count<=max;
 }
 const serialize=fn=>{const job=queue.then(fn);queue=job.catch(()=>{});return job;};
 async function activeOrders(store){
   const index=await store.get(activePath);
   const ids=Array.isArray(index?.ids)?[...new Set(index.ids.filter(x=>typeof x==='string'&&orderId.test(x)))].slice(0,30):[];
   const records=await Promise.all(ids.map(id=>store.get(root+id)));
   return records.filter((o,i)=>o?.id===ids[i]&&o.status==='active'&&o.expiresAt>now());
 }
 async function publicList(req,res){
   res.set('Cache-Control','no-store');res.set('X-Robots-Tag','noindex');
   try{
     if(await disabled('ads'))return res.json({items:[]});
     if(!cache||cache.until<=now()){
       if(!loading){const version=generation;loading=(async()=>{const {store}=await open();const data=await activeOrders(store);if(version===generation)cache={items:data.map(publicView),until:now()+15000};})().finally(()=>loading=null);}
       await loading;
     }
     return res.json({items:(cache?.items||[]).filter(o=>o.expiresAt>now())});
   }catch{return res.status(503).json({error:'Reklamalar vaqtincha yuklanmadi.'});}
 }
 // The user-facing app is deliberately read-only. The legacy POST URL
 // is explicitly denied regardless of the account or requested action.
 function site(req,res){
   res.set('Cache-Control','private, no-store');res.set('X-Robots-Tag','noindex');
   return res.status(403).json({error:'Reklama faqat admin panelda joylanadi.'});
 }
 async function admin(req,res){
   res.set('Cache-Control','private, no-store');res.set('X-Robots-Tag','noindex');
   const fail=(n,error)=>res.status(n).json({error});
   if(req.siteAdsAdmin!==true)return fail(403,'Faqat administrator uchun.');
   const b=req.body||{},action=b.action;
   if(!rate('request:admin',50,60000))return fail(429,'Birozdan keyin qayta urining.');
   if(!['list','create','stop','reject'].includes(action))return fail(400,'Amal noto‘g‘ri.');
   if(!['list','create'].includes(action)&&(typeof b.id!=='string'||!orderId.test(b.id)))return fail(404,'Reklama topilmadi.');
   try{
     const {store}=await open();
     if(action==='list'){
       const offset=b.offset??0;
       if(!Number.isSafeInteger(offset)||offset<0||offset>=10000)return fail(400,'Sahifa noto‘g‘ri.');
       const keys=await store.adsList('',offset,10);
       const records=await Promise.all(keys.filter(k=>orderId.test(k)).map(k=>store.get(root+k)));
       return res.json({items:records.filter(Boolean).map(o=>view(o,now())),nextOffset:keys.length===10?offset+10:null});
     }
     return await serialize(async()=>{
       if(action==='create'){
         const title=clean(b.title,80),description=clean(b.description,600),url=link(b.url),days=b.days,category=b.category;
         const company=clean(b.company??'',100),address=clean(b.address??'',180),priceText=clean(b.priceText??'',70),phone=phoneNumber(b.phone);
         if(!title||!description||url===null||![1,3,7,30].includes(days)||!categories.has(category)||company===null||address===null||priceText===null||phone===null)return fail(400,'Reklama maydonlarini va telefon raqamini tekshiring.');
         if(b.contactConsent!==true)return fail(400,'Reklama egasi kontaktlari ommaga ko‘rinishiga roziligini tasdiqlang.');
         const advertiser=await resolveAdvertiser(store,b.advertiser);
         if(!advertiser)return fail(400,'Reklama egasining Vibe ID yoki @taxallusi topilmadi. U avval VibeGo chat profilini ochishi kerak.');

         const live=await activeOrders(store);
         if(live.length>=30)return fail(409,'Faol reklama limiti to‘lgan.');
         const stamp=now(),o={id:prefix('admin')+randomUUID().replaceAll('-',''),owner:'admin',title,description,url,days,category,company,address,priceText,phone,...advertiser,status:'active',createdAt:stamp,publishedAt:stamp,expiresAt:stamp+days*day};
         // Store the active index first: a partial failure cannot display
         // anything until its verified record exists. No public mutations.
         if(!await store.put(activePath,{ids:[...live.map(x=>x.id),o.id]},true))throw Error();
         if(!await store.put(root+o.id,o,false))throw Error();
         generation++;cache=null;
         return res.status(201).json({item:view(o,now())});
       }
       const o=await store.get(root+b.id);
       if(!o||o.id!==b.id)return fail(404,'Reklama topilmadi.');
       if(action==='stop'){
         if(o.status!=='active')return fail(409,'Reklama faol emas.');
         o.status='stopped';
       }else{
         // Preserve old requests privately; only the admin can close one.
         if(!['pending','quoted','accepted'].includes(o.status))return fail(409,'Reklama yopilgan.');
         o.status='rejected';
       }
       if(!await store.put(root+o.id,o,true))throw Error();
       generation++;cache=null;
       return res.json({item:view(o,now())});
     });
   }catch{return fail(503,'Reklama xizmati vaqtincha ishlamayapti.');}
 }
 return {site,admin,publicList};
}
