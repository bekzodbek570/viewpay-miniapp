// Private referral attribution and registration reports. No automatic payout.
import {randomBytes} from 'node:crypto';
const admin='8728511614';
export const isMemberId=id=>typeof id==='string'&&/^(?:[0-9]{5,15}|vibe_[a-f0-9]{32})$/.test(id);
export const validReferral=code=>typeof code==='string'&&/^[A-Za-z0-9_-]{22}$/.test(code);
const stamp=n=>new Date(n).toISOString();
const member=id=>'members/'+id;
const claimPath=id=>'referrals/claimed/'+id;
const ownerPath=id=>'referrals/owner/'+id;
const codePath=code=>'referrals/codes/'+code;
const joinPath=(owner,id)=>'referrals/joins/'+owner+'/'+id;
const seenByStore=new WeakMap();
const seenFor=store=>{if(!seenByStore.has(store))seenByStore.set(store,new Set());return seenByStore.get(store)};
const label=p=>[p?.first,p?.last].filter(x=>typeof x==='string').join(' ').slice(0,128);
const nameFor=(id,p)=>label(p)||'Vibe foydalanuvchisi';
const eligible=p=>!!p?.birthDate;
async function listAll(store,dir,ceiling=10000){
  const all=[];let offset=0;
  while(offset<ceiling){
    const limit=Math.min(1000,ceiling-offset),page=await store.referralList(dir,offset,limit);
    all.push(...page);offset+=page.length;
    if(page.length<limit)return {items:all,truncated:false};
  }
  return {items:all,truncated:true};
}
export async function claimRegistration(store,id,code,now=Date.now){
  id=String(id);if(!isMemberId(id))return null;
  let claim=await store.get(claimPath(id));if(claim)return claim;
  let referrer=null;
  if(validReferral(code)){
    const info=await store.get(codePath(code)),owner=info?.owner;
    if(isMemberId(owner)&&owner!==id&&eligible(await store.get(member(owner))))referrer=owner;
  }
  claim={referrer,registeredAt:stamp(now())};
  if(!await store.put(claimPath(id),claim,false))return await store.get(claimPath(id));
  return claim;
}
export async function ensureReferralMarker(store,id,record){
  id=String(id);const referrer=record?.referrer;
  if(!eligible(record)||!isMemberId(id)||!isMemberId(referrer)||id===referrer)return;
  // Duplicate writes target exactly the same new member, never a counter.
  const path=joinPath(referrer,id),written=seenFor(store);if(written.has(path))return;
  await store.put(path,{registeredAt:record.registeredAt||null},false);
  if(written.size>=10000)written.delete(written.values().next().value);written.add(path);
}
export async function removeReferralMarker(store,id,record){
  id=String(id);if(!isMemberId(id))return;
  // A raw account ID in a storage object name is personal data, not an
  // anonymous fraud marker. Remove the incoming attribution on deletion.
  // A retry also cleans orphaned claims even if the member profile is gone.
  const claim=await store.get(claimPath(id));
  const referrers=new Set([record?.referrer,claim?.referrer].filter(isMemberId));
  for(const referrer of referrers){
    const path=joinPath(referrer,id);
    await store.remove(path);
    seenFor(store).delete(path);
  }
  await store.remove(claimPath(id));
}
async function personalCode(store,id){
  let saved=await store.get(ownerPath(id));
  if(!validReferral(saved?.code)){
    const candidate={code:randomBytes(16).toString('base64url')};
    if(await store.put(ownerPath(id),candidate,false))saved=candidate;
    else saved=await store.get(ownerPath(id));
  }
  if(!validReferral(saved?.code))throw Error('Referral unavailable');
  const path=codePath(saved.code),registered=await store.get(path);
  if(!registered){
    if(!await store.put(path,{owner:id},false)){
      const again=await store.get(path);if(again?.owner!==id)throw Error('Referral collision');
    }
  }else if(registered.owner!==id)throw Error('Referral collision');
  return saved.code;
}
async function countOwner(store,id){
  const all=await listAll(store,'referrals/joins/'+id);
  return {count:all.items.filter(x=>isMemberId(x.name?.replace(/\.json$/,''))&&x.name.endsWith('.json')).length,truncated:all.truncated};
}
async function rankings(store){
  const owners=await listAll(store,'referrals/joins',10000),ids=[...new Set(owners.items.map(x=>x.name).filter(isMemberId))],rank=[];
  for(let i=0;i<ids.length;i+=12){
    const batch=await Promise.all(ids.slice(i,i+12).map(async id=>({id,...await countOwner(store,id)})));
    rank.push(...batch.filter(x=>x.count>0));
  }
  rank.sort((a,b)=>b.count-a.count||a.id.localeCompare(b.id));
  const top=await Promise.all(rank.slice(0,100).map(async r=>({...r,name:nameFor(r.id,await store.get(member(r.id)))})));
  return {top,counts:new Map(rank.map(r=>[r.id,r.count])),total:rank.reduce((n,x)=>n+x.count,0),truncated:owners.truncated||rank.some(x=>x.truncated)};
}
export function createReferralHandler(open){
  return async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    const fail=(status,error)=>res.status(status).json({error});
    if(!req.siteActive?.()||!req.siteViewer?.id)return fail(403,'Avval saytda hisobingizga kiring.');
    const id=String(req.siteViewer.id),action=req.body?.action;
    if(!isMemberId(id))return fail(403,'Hisob noto‘g‘ri.');
    if(action==='admin'&&id!==admin)return fail(403,'Faqat administrator.');
    if(!['invite','admin'].includes(action))return fail(400,'Noma’lum amal.');
    try{
      const {store}=await open();
      if(action==='invite'){
        const profile=await store.get(member(id));
        if(!eligible(profile))return fail(403,'Avval ro‘yxatdan o‘ting.');
        const code=await personalCode(store,id),stats=await countOwner(store,id);
        return res.json({ok:true,code,...stats});
      }
      const offset=Number(req.body?.offset??0);
      if(!Number.isSafeInteger(offset)||offset<0||offset>10000)return fail(400,'Sahifa noto‘g‘ri.');
      const [all,rank,profiles]=await Promise.all([listAll(store,'members'),rankings(store),store.referralList('members',offset,50,'created_at')]);
      const items=await Promise.all(profiles.filter(p=>isMemberId(p.name?.replace(/\.json$/,''))&&p.name.endsWith('.json')).map(async meta=>{
        const id=meta.name.slice(0,-5),p=await store.get(member(id));
        if(!eligible(p))return null;
        return {id,name:nameFor(id,p),registeredAt:p.registeredAt||meta.createdAt||null,
          source:p.source||(/^[0-9]+$/.test(id)?'telegram':'website'),invited:rank.counts.get(id)||0};
      }));
      return res.json({ok:true,total:all.items.filter(x=>isMemberId(x.name?.replace(/\.json$/,''))&&x.name.endsWith('.json')).length,
        totalTruncated:all.truncated,referrals:rank.total,ranking:rank.top,rankingTruncated:rank.truncated,
        members:items.filter(Boolean),next:profiles.length===50?offset+50:null,offset});
    }catch(error){console.warn('[Referral] Private report unavailable',error?.name||'Error');return fail(503,'Ma’lumot vaqtincha olinmadi. Qayta urinib ko‘ring.')}
  };
}
