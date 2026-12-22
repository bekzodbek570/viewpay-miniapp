import {createHash,randomUUID} from 'node:crypto';
const ownerId=/^(?:[1-9]\d{0,14}|vibe_[a-f0-9]{32})$/;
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
function publicView(o){return {title:o.title,description:o.description,url:o.url,expiresAt:o.expiresAt};}
function view(o,admin,now){const {owner,...data}=o;return {...data,status:o.status==='active'&&o.expiresAt<=now?'expired':o.status,...(admin?{owner}:{})};}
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
 async function run(req,res,admin){
   res.set('Cache-Control','private, no-store');res.set('X-Robots-Tag','noindex');
   const fail=(n,error)=>res.status(n).json({error}), owner=String(req.siteViewer?.id||'');
   if(admin?req.siteAdsAdmin!==true:!ownerId.test(owner)||typeof req.siteActive!=='function'||!req.siteActive())return fail(403,'Kirish huquqi yo‘q.');
   const b=req.body||{},action=b.action,actor=admin?'admin':owner,scope=admin?'':prefix(owner);
   if(!rate('request:'+actor,50,60000))return fail(429,'Birozdan keyin qayta urining.');
   if(!(admin?['list','quote','publish','stop','reject']:['list','create','accept','cancel']).includes(action))return fail(400,'Amal noto‘g‘ri.');
   if(!['list','create'].includes(action)&&(typeof b.id!=='string'||!orderId.test(b.id)||!b.id.startsWith(scope)))return fail(404,'Buyurtma topilmadi.');
   try{
     if(!admin&&await disabled('ads'))return fail(503,'Reklama xizmati vaqtincha o‘chirilgan.');
     const {store}=await open();
     if(action==='list'){
       const offset=b.offset??0;
       if(!Number.isSafeInteger(offset)||offset<0||offset>=10000)return fail(400,'Sahifa noto‘g‘ri.');
       const keys=await store.adsList(scope,offset,10);
       const records=await Promise.all(keys.filter(k=>orderId.test(k)&&k.startsWith(scope)).map(k=>store.get(root+k)));
       return res.json({items:records.filter(o=>o&&(admin||o.owner===owner)).map(o=>view(o,admin,now())),nextOffset:keys.length===10?offset+10:null});
     }
     if(action==='create'){
       const title=clean(b.title,80),description=clean(b.description,300),url=link(b.url),days=b.days;
       if(!title||!description||url===null||![1,3,7,30].includes(days))return fail(400,'Sarlavha, tavsif, muddat yoki HTTPS havolani tekshiring.');
       if(!rate('create:'+actor,3,86400000))return fail(429,'Bir kunda 3 ta buyurtma yuborish mumkin.');
       if(!req.siteActive())return fail(403,'Hisob faol emas.');
       const o={id:scope+randomUUID().replaceAll('-',''),owner,title,description,url,days,status:'pending',createdAt:now(),price:null,note:'',expiresAt:null};
       if(!await store.put(root+o.id,o,false))throw Error();
       return res.status(201).json({item:view(o,false,now())});
     }
     return await serialize(async()=>{
       const o=await store.get(root+b.id);
       if(!o||o.id!==b.id||(!admin&&o.owner!==owner))return fail(404,'Buyurtma topilmadi.');
       if(!admin&&!req.siteActive())return fail(403,'Hisob faol emas.');
       if(action==='quote'){
         if(!['pending','quoted'].includes(o.status))return fail(409,'Bu buyurtmani qayta baholab bo‘lmaydi.');
         if(!Number.isSafeInteger(b.price)||b.price<1000||b.price>1000000000||clean(b.note??'',300)===null)return fail(400,'Narx va izohni tekshiring.');
         o.price=b.price;o.note=clean(b.note??'',300);o.status='quoted';
       }else if(action==='accept'){
         if(o.status!=='quoted'||b.price!==o.price)return fail(409,'Narx o‘zgargan yoki buyurtma tasdiqlanmagan.');
         o.status='accepted';
       }else if(action==='publish'){
         if(o.status!=='accepted'||b.paymentVerified!==true)return fail(409,'Avval mijoz narxga rozi bo‘lishi va to‘lov tekshirilishi kerak.');
         const live=await activeOrders(store);
         if(live.length>=30)return fail(409,'Faol reklama limiti to‘lgan.');
         if(!await store.put(activePath,{ids:[...live.map(x=>x.id),o.id]},true))throw Error();
         o.status='active';o.publishedAt=now();o.expiresAt=now()+o.days*day;o.paymentVerifiedAt=now();
       }else if(action==='stop'){
         if(o.status!=='active')return fail(409,'Reklama faol emas.');
         o.status='stopped';
       }else if(action==='reject'||action==='cancel'){
         if(!['pending','quoted','accepted'].includes(o.status))return fail(409,'Buyurtma yopilgan.');
         o.status=action==='reject'?'rejected':'cancelled';
       }
       if(!await store.put(root+o.id,o,true))throw Error();
       generation++;cache=null;
       return res.json({item:view(o,admin,now())});
     });
   }catch{return fail(503,'Reklama xizmati vaqtincha ishlamayapti.');}
 }
 return {site:(req,res)=>run(req,res,false),admin:(req,res)=>run(req,res,true),publicList};
}
