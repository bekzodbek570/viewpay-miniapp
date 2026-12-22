import {isIP} from 'node:net';
import {isMemberId} from './site-referrals.js';
const owner='8728511614', page=25, cap=2500, month=30*86400000;
const clean=(s,n=120)=>typeof s==='string'?s.trim().slice(0,n):'';
const when=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))?new Date(s).toISOString():null;
const registrationDir=k=>'admin-users/registration-'+k;
const fileId=o=>typeof o?.name==='string'&&o.name.endsWith('.json')?o.name.slice(0,-5):'';
const websiteSources=new Set(['google','email','passkey','website']);
export function registrationChannel(id,record){
 if(['website','telegram'].includes(record?.registeredVia))return record.registeredVia;
 if(id.startsWith('vibe_')||websiteSources.has(record?.source))return 'website';
 return 'unknown';
}
export async function markRegistrationChannel(store,id,record){
 if(!isMemberId(id)||!['website','telegram'].includes(record.registeredVia))return;
 await store.put(registrationDir(record.registeredVia)+'/'+id,{v:1},true);
}
export function botNameKey(id){return 'admin-users/bot-name/'+id;}
async function scan(read){
 const rows=[];
 for(let offset=0;offset<=cap;){
   const count=Math.min(250,cap+1-offset),p=await read(offset,count);
   rows.push(...p);
   if(p.length<count)break;
   offset+=p.length;
 }
 return {rows:rows.slice(0,cap),truncated:rows.length>cap};
}
export function createAdminUsers({open,now=Date.now}){
 let cache=null,inflight=null;
 async function snapshot(){
   if(cache&&now()-cache.at<20000)return cache;
   if(inflight)return inflight;
   inflight=(async()=>{
     const {store,adminUsers}=await open();
     const [members,sites,telegrams,starts,legacy]=await Promise.allSettled([
       scan((o,l)=>store.referralList('members',o,l)),
       scan((o,l)=>store.referralList(registrationDir('website'),o,l)),
       scan((o,l)=>store.referralList(registrationDir('telegram'),o,l)),
       scan((o,l)=>adminUsers.botStarts(o,l)),
       scan((o,l)=>adminUsers.telegramUsers(o,l)),
     ]);
     if(members.status!=='fulfilled')throw Error('Registered users unavailable');
     const result=p=>p.status==='fulfilled'?p.value:{rows:[],truncated:false};
     const idsOf=p=>new Set(result(p).rows.map(fileId).filter(isMemberId));
     const webIds=idsOf(sites),tgIds=idsOf(telegrams),all=new Map();
     const item=id=>{if(!all.has(id))all.set(id,{id});return all.get(id);};
     for(const m of result(members).rows){const id=fileId(m);if(!isMemberId(id))continue;const row=item(id);row.completed=true;
       row.source=webIds.has(id)&&tgIds.has(id)?'unknown':webIds.has(id)||id.startsWith('vibe_')?'website':tgIds.has(id)?'telegram':'unknown';}
     for(const s of result(starts).rows){const id=String(s.telegram_id||'');if(!isMemberId(id))continue;item(id).botStart=true;item(id).botLast=when(s.updated_at);}
     for(const s of result(legacy).rows){const id=String(s.telegram_id||'');if(!isMemberId(id))continue;item(id).legacy=true;item(id).legacyDate=when(s.created_at);item(id).username=clean(s.username);}
     const rows=[...all.values()].sort((a,b)=>a.id.localeCompare(b.id));
     const count=fn=>rows.filter(fn).length;
     const counts={accounts:rows.length,completed:count(x=>x.completed),website:count(x=>x.completed&&x.source==='website'),telegram:count(x=>x.completed&&x.source==='telegram'),unknown:count(x=>x.completed&&x.source==='unknown'),starts:starts.status==='fulfilled'?count(x=>x.botStart):null,legacy:legacy.status==='fulfilled'?count(x=>x.legacy):null,overlap:starts.status==='fulfilled'?count(x=>x.completed&&x.botStart):null};
     const partial=[members,sites,telegrams,starts,legacy].some(p=>p.status!=='fulfilled'||result(p).truncated);
     return cache={rows,counts,partial,at:now(),store};
   })().finally(()=>{inflight=null});
   return inflight;
 }
 const filters={all:x=>true,website:x=>x.completed&&x.source==='website',telegram:x=>x.completed&&x.source==='telegram',unknown:x=>x.completed&&x.source==='unknown',starts:x=>x.botStart,legacy:x=>x.legacy};
 return async function users(req,res){
   res.set('Cache-Control','private, no-store');res.set('X-Robots-Tag','noindex');
   if(String(req.vibeAdminAppUser?.id)!==owner)return res.status(403).json({error:'Faqat administrator uchun.'});
   try{
     const offset=Number(req.body?.offset)||0, filter=req.body?.filter||'all', raw=clean(req.body?.id,64);
     if(!Object.hasOwn(filters,filter)||!Number.isSafeInteger(offset)||offset<0||offset>3*cap||raw&&!isMemberId(raw))return res.status(400).json({error:'Hisob ID yoki filtr noto‘g‘ri.'});
     const data=await snapshot(), match=data.rows.filter(r=>(!raw||r.id===raw)&&filters[filter](r));
     const items=await Promise.all(match.slice(offset,offset+page).map(async r=>{
       const [p,net,b]=await Promise.all([r.completed?data.store.get('members/'+r.id):null,data.store.get('moderation/activity/'+r.id),r.botStart?data.store.get(botNameKey(r.id)):null]);
       const web=net?.websiteObservation||((net?.surface==='website'||(!net?.surface&&websiteSources.has(net?.provider)))?net:null);
       const trusted=Date.parse(web?.lastSeen)>now()-month?web:null;
       const name=[clean(p?.first),clean(p?.last)].filter(Boolean).join(' ')||clean(b?.name)||clean(trusted?.name)||null;
       return {id:r.id,name,username:clean(b?.username)||r.username||null,completed:!!p,source:p?registrationChannel(r.id,p):null,
         registeredAt:when(p?.registeredAt),botStart:!!r.botStart,botLast:r.botLast||null,legacy:!!r.legacy,legacyDate:r.legacyDate||null,
         ip:trusted?.ip&&isIP(trusted.ip)?trusted.ip:null,country:trusted&&/^[A-Z]{2}$/.test(trusted.country||'')?trusted.country:null,lastSeen:trusted?when(trusted.lastSeen):null};
     }));
     return res.json({items,counts:data.counts,partial:data.partial,next:offset+page<match.length?offset+page:null,offset});
   }catch{return res.status(503).json({error:'Foydalanuvchilar ma’lumoti vaqtincha olinmadi.'});}
 };
}
