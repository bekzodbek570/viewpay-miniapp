import {createHash,randomUUID} from 'node:crypto';
const categories=new Set(['support','spam','inappropriate','other']);
const types=new Set(['post','comment','profile','message']);
const idRe=/^[a-f0-9]{32}-[a-f0-9]{32}$/;
const ownerRe=/^(?:[1-9]\d{0,14}|vibe_[a-f0-9]{32})$/;
const prefix=id=>createHash('sha256').update('vibego-support-owner:'+id).digest('hex').slice(0,32)+'-';
const path=id=>'website/support/tickets/'+id;
const clean=v=>typeof v==='string'?v.trim().replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g,''):'';
function view(t,admin,list=false){
 const {id,category,status,createdAt,updatedAt,target,messages}=t;
 const lastAdmin=messages.findLastIndex(m=>m.from==='admin');
 const displayed=messages.map((m,i)=>m.from==='user'?{...m,readByAdmin:m.readByAdmin===true||t.unreadAdmin===false||i<lastAdmin}:m);
 return {id,category,status,createdAt,updatedAt,target,unread:admin?t.unreadAdmin:t.unreadUser,
   messages:list?displayed.slice(-1):displayed,...(admin?{ownerId:t.ownerId}:{})};
}
export function createSiteSupport({open,now=Date.now}={}){
 const rates=new Map(),busy=new Map();
 function within(k,max,interval){
   const at=now();let v=rates.get(k);
   if(!v||v.until<=at){
     if(rates.size>=4000){for(const [key,val] of rates)if(val.until<=at)rates.delete(key);if(rates.size>=4000)return false;}
     rates.set(k,v={until:at+interval,count:0});
   }
   return ++v.count<=max;
 }
 async function serialized(id,fn){
   const job=(busy.get(id)||Promise.resolve()).catch(()=>{}).then(fn);
   busy.set(id,job);
   try{return await job;}finally{if(busy.get(id)===job)busy.delete(id);}
 }
 async function run(req,res,admin){
   res.set('Cache-Control','private, no-store');res.set('X-Robots-Tag','noindex');
   const fail=(n,error)=>res.status(n).json({error}), owner=String(req.siteViewer?.id??'');
   if(admin?req.siteSupportAdmin!==true:!ownerRe.test(owner)||typeof req.siteActive!=='function'||!req.siteActive())return fail(403,'Kirish huquqi yo‘q.');
   const body=req.body||{},action=body.action,actor=admin?'admin':'user:'+owner;
   if(!within('req:'+actor,60,60000))return fail(429,'Birozdan keyin qayta urinib ko‘ring.');
   if(!['list','get','read','reply',...(admin?['resolve','reopen']:['create'])].includes(action))return fail(400,'Amal noto‘g‘ri.');
   const id=body.id, scope=admin?'':prefix(owner);
   if(!['list','create'].includes(action)&&(typeof id!=='string'||!idRe.test(id)||!id.startsWith(scope)))return fail(404,'Murojaat topilmadi.');
   const text=['create','reply'].includes(action)?clean(body.text):null;
   if(['create','reply'].includes(action)&&(!text||text.length>1000||Buffer.byteLength(text)>2200))return fail(400,'Xabar 1–1000 belgidan iborat bo‘lsin.');
   let target=null;
   if(action==='create'){
     if(!categories.has(body.category))return fail(400,'Murojaat turini tanlang.');
     if(body.target!=null){
       const {type,id:targetId}=body.target;
       if(!types.has(type)||typeof targetId!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(targetId))return fail(400,'Xabar havolasi noto‘g‘ri.');
       target={type,id:targetId};
     }
   }
   if((action==='create'&&!within('new:'+actor,4,900000))||(action==='reply'&&!within('reply:'+actor,12,600000)))return fail(429,'Birozdan keyin qayta urinib ko‘ring.');
   try{
     const {store}=await open();
     if(action==='create'){
       const stamp=new Date(now()).toISOString(), newId=scope+randomUUID().replaceAll('-','');
       const t={id:newId,ownerId:owner,category:body.category,status:'open',createdAt:stamp,updatedAt:stamp,target,unreadAdmin:true,unreadUser:false,messages:[{from:'user',text,at:stamp,readByAdmin:false}]};
       if(!await store.put(path(newId),t,false))throw Error();
       return res.status(201).json({ticket:view(t,false)});
     }
     if(action==='list'){
       const offset=body.offset??0,limit=body.limit??12;
       if(!Number.isSafeInteger(offset)||offset<0||offset>=10000||!Number.isSafeInteger(limit)||limit<1||limit>20)return fail(400,'Sahifa noto‘g‘ri.');
       if(admin&&((body.category!=null&&!categories.has(body.category))||(body.status!=null&&!['open','resolved'].includes(body.status))))return fail(400,'Filtr noto‘g‘ri.');
       const size=Math.min(limit,10000-offset), keys=await store.supportList(scope,offset,size);
       if(!Array.isArray(keys)||keys.length>size)throw Error();
       const records=await Promise.all(keys.filter(k=>typeof k==='string'&&idRe.test(k)&&k.startsWith(scope)).map(k=>store.get(path(k))));
       const tickets=records.filter(t=>t&&idRe.test(t.id)&&Array.isArray(t.messages)&&(admin||t.ownerId===owner))
         .filter(t=>!admin||((body.category==null||body.category===t.category)&&(body.status==null||body.status===t.status)&&(body.unreadOnly!==true||t.unreadAdmin))).map(t=>view(t,admin,true));
       return res.json({tickets,nextOffset:keys.length===size&&offset+size<10000?offset+size:null});
     }
     return await serialized(id,async()=>{
       const t=await store.get(path(id));
       if(!t||t.id!==id||(!admin&&t.ownerId!==owner))return fail(404,'Murojaat topilmadi.');
       if(action==='get')return res.json({ticket:view(t,admin)});
       if(!admin&&!req.siteActive())return fail(403,'Kirish huquqi yo‘q.');
       const stamp=new Date(now()).toISOString(),mine=admin?'unreadAdmin':'unreadUser',other=admin?'unreadUser':'unreadAdmin';
       if(action==='read'){
         if(!t[mine])return res.json({ticket:view(t,admin)});
         t[mine]=false;
         if(admin)for(const message of t.messages)if(message.from==='user')message.readByAdmin=true;
       }else if(action==='reply'){
         if(t.status!=='open')return fail(409,'Murojaat yopilgan.');
         if(t.messages.length>=20)return fail(409,'Bu suhbatdagi xabarlar soni cheklangan.');
         if(admin||t.unreadAdmin===false){for(const message of t.messages)if(message.from==='user')message.readByAdmin=true;}
         t.messages.push({from:admin?'admin':'user',text,at:stamp,...(!admin?{readByAdmin:false}:{})});t[mine]=false;t[other]=true;t.updatedAt=stamp;
       }else{
         const status=action==='resolve'?'resolved':'open';
         if(t.status===status)return res.json({ticket:view(t,admin)});
         t.status=status;t.unreadUser=true;t.unreadAdmin=false;t.updatedAt=stamp;for(const message of t.messages)if(message.from==='user')message.readByAdmin=true;
       }
       if(!await store.put(path(id),t,true))throw Error();
       return res.json({ticket:view(t,admin)});
     });
   }catch{return fail(503,'Murojaatlar xizmati vaqtincha ishlamayapti.');}
 }
 return {site:(req,res)=>run(req,res,false),admin:(req,res)=>run(req,res,true)};
}
