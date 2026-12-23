import {createHmac} from 'node:crypto';
import {websiteServices} from '../../web/catalog.js';
const owner='8728511614', configPath='website/service-controls';
const dayMs=86400000, maxUsers=4000;
const clock=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tashkent',year:'numeric',month:'2-digit',day:'2-digit'});
const metered=new Map([['home','Bosh sahifa'],...websiteServices.map(([key,label])=>[key,label])]);
const controlled=new Map(websiteServices.filter(([key])=>!['support','settings','premium','invite'].includes(key)).map(([key,label])=>[key,label]));
const targets={
 '/api/site-reels':'reels','/api/voice':'suhbat','/api/site-films':'videos','/api/youtube':'videos','/api/serial-media':'serials','/api/tv':'tv',
 '/api/prayer-times':'namoz','/api/music/latest':'music','/api/dictionary':'dictionary','/api/site-translate':'translator','/api/ai':'ai','/api/ai-chat':'ai','/api/life':'life','/api/school':'school',
 '/api/talaba-export':'talaba','/api/vibe-chat':'call','/api/dating':'dating','/api/stories':'stories','/api/site-live':'live'
};
const localHost=new Set(['vibego.uz','www.vibego.uz']);
const midnight=k=>Date.parse(k+'T00:00:00+05:00');
export function createSiteOperations({open,now=Date.now,secret=()=>process.env.VIBE_WEB_SESSION_SECRET||process.env.TELEGRAM_BOT_TOKEN||process.env.BOT_TOKEN}){
 let settings={off:{},until:0}, configured=null, settingsQueue=Promise.resolve(), writing=Promise.resolve(), pending=new Map(), timer=null, cleaning=0;
 const cachedMembers=new Map();
 function clean(s){const off={};for(const k of controlled.keys())if(s?.off?.[k]===true)off[k]=true;return off;}
 async function configuration(){
   if(settings.until>now())return settings.off;
   if(configured)return configured;
   configured=(async()=>{const {store}=await open();const off=clean(await store.get(configPath));settings={off,until:now()+8000};return off;})().finally(()=>{configured=null});
   return configured.catch(()=>settings.off);
 }
 const disabled=async id=>controlled.has(id)&&(await configuration())[id]===true;
 function note(id,member=null){
   if(!metered.has(id))return;
   const today=clock.format(now());
   let b=pending.get(today);
   if(!b){b={at:now(),views:{},users:new Set(),overflow:false};pending.set(today,b);}
   b.views[id]=(b.views[id]||0)+1;
   if(member&&secret()){
     const key=createHmac('sha256',secret()).update('vibego-active-v1\0'+today+'\0'+member).digest('hex').slice(0,32);
     if(b.users.size<maxUsers)b.users.add(key);else if(!b.users.has(key))b.overflow=true;
   }
   for(const date of pending.keys())if(now()-midnight(date)>2*dayMs)pending.delete(date);
   if(!timer){timer=setTimeout(()=>{timer=null;void flush().catch(()=>{});},8000);timer.unref?.();}
 }
 function flush(){
   const run=writing.then(async()=>{
     if(!pending.size)return;
     const snapshot=pending;pending=new Map();
     try{
       const {store}=await open();
       for(const [date,delta] of snapshot){
         const key='website/service-stats/'+date,prev=await store.get(key)||{};
         const views={...(prev.views||{})},users=new Set(Array.isArray(prev.users)?prev.users:[]);
         for(const [id,n] of Object.entries(delta.views))views[id]=(views[id]||0)+n;
         for(const id of delta.users)users.add(id);
         const at=Number(prev.firstAt)||delta.at;
         if(!await store.put(key,{firstAt:at,views,users:[...users].slice(0,maxUsers),overflow:!!prev.overflow||delta.overflow||users.size>maxUsers},true))throw Error('Statistics write failed');
         snapshot.delete(date);
       }
       if(now()-cleaning>dayMs&&store.referralList){
         cleaning=now();const rows=await store.referralList('website/service-stats',0,100);
         for(const row of rows){const file=String(row.name||'');if(/^\d{4}-\d{2}-\d{2}\.json$/.test(file)&&midnight(file.slice(0,10))<now()-15*dayMs)await store.remove('website/service-stats/'+file.slice(0,10));}
       }
     }catch(e){
       for(const [date,delta] of snapshot){
         const next=pending.get(date);if(!next){pending.set(date,delta);continue;}
         for(const [id,n] of Object.entries(delta.views))next.views[id]=(next.views[id]||0)+n;
         for(const id of delta.users){if(next.users.size<maxUsers)next.users.add(id);else if(!next.users.has(id))next.overflow=true;}
         next.at=Math.min(next.at,delta.at);next.overflow||=delta.overflow;
       }
       throw e;
     }
   });
   writing=run.catch(()=>{});return run;
 }
 async function registered(id){
   if(typeof id!=='string'||!/^(?:[0-9]{5,15}|vibe_[a-f0-9]{32})$/.test(id))return null;
   const x=cachedMembers.get(id);if(x?.until>now())return x.ok?id:null;
   try{
     const {store}=await open();const p=await store.get('members/'+id);
     const ok=!!p?.first&&!!p?.last;
     if(cachedMembers.size>=2000)cachedMembers.delete(cachedMembers.keys().next().value);
     cachedMembers.set(id,{ok,until:now()+60000});return ok?id:null;
   }catch{return null;}
 }
 async function openEvent(req,res,login){
   res.set('Cache-Control','private, no-store');
   if(!localHost.has(req.hostname)||req.get('origin')!=='https://'+req.hostname||req.get('sec-fetch-site')==='cross-site'||!req.is('application/json'))return res.status(403).json({error:'Faqat saytdan.'});
   const id=req.body?.id;
   if(!metered.has(id))return res.status(400).json({error:'Xizmat topilmadi.'});
   if(await disabled(id))return res.json({enabled:false});
   res.json({enabled:true});
   const user=await login.account(req).catch(()=>null);
   note(id,await registered(String(user?.initDataUnsafe?.user?.id||'')));
 }
 function routeGuard(req,res,next){
   if(!(req.path==='/api/site-films'||req.path.startsWith('/api/site-films/')||req.path==='/api/music/latest'||req.path==='/api/prayer-times'||req.siteAuthProvider||req.get('sec-fetch-site')==='same-origin'&&req.get('referer')?.startsWith('https://'+req.hostname+'/sayt')))return next();
   const route=req.siteNative===true&&req.vibeLegacyTranslation?'/api/site-translate':req.path.startsWith('/api/site-films/')?'/api/site-films':req.path;
   const id=Object.hasOwn(targets,route)?targets[route]:null;
   if(!id)return next();
   return disabled(id).then(off=>off?res.status(503).json({error:'Bu xizmat saytda vaqtincha o‘chirilgan.'}):next()).catch(next);
 }
 function manager(req,res){
   res.set('Cache-Control','private, no-store');
   if(String(req.vibeAdminAppUser?.id)!==owner)return res.status(403).json({error:'Faqat administrator uchun.'});
   const {action,id,enabled}=req.body||{};
   async function run(){
     if(action==='set'){
       if(!controlled.has(id)||typeof enabled!=='boolean')return res.status(400).json({error:'Bu xizmatni o‘zgartirib bo‘lmaydi.'});
       const change=settingsQueue.then(async()=>{
         const {store}=await open(), off=clean(await store.get(configPath));
         if(enabled)delete off[id];else off[id]=true;
         if(!await store.put(configPath,{off},true))throw Error();
         settings={off,until:now()+8000};
       });
       settingsQueue=change.catch(()=>{});await change;
     }else if(action!=='list')return res.status(400).json({error:'Noma’lum amal.'});
     const off=await configuration();
     return res.json({items:[...controlled].map(([key,label])=>({id:key,label,enabled:!off[key]}))});
   }
   return run().catch(()=>res.status(503).json({error:'Xizmat sozlamasi saqlanmadi.'}));
 }
 async function stats(req,res){
   res.set('Cache-Control','private, no-store');
   if(String(req.vibeAdminAppUser?.id)!==owner)return res.status(403).json({error:'Faqat administrator uchun.'});
   try{
     await flush();
     const {store}=await open(),date=clock.format(now()),row=await store.get('website/service-stats/'+date);
     const items=[...metered].map(([id,label])=>({id,label,opens:Number(row?.views?.[id])||0})).filter(x=>x.opens>0).sort((a,b)=>b.opens-a.opens||a.label.localeCompare(b.label));
     return res.json({date,firstAt:row?.firstAt?new Date(row.firstAt).toISOString():null,opens:items.reduce((t,x)=>t+x.opens,0),active:secret()?row?.users?.length||0:null,activeAtLeast:!!row?.overflow,items});
   }catch{return res.status(503).json({error:'Statistika vaqtincha olinmadi.'});}
 }
 return {disabled,manager,stats,routeGuard,openEvent,note,flush};
}

