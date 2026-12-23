// Registration records are private and separate from the legacy public list.
import { randomUUID } from 'node:crypto';
import {markRegistrationChannel} from './_lib/admin-users.js';
import {createShortVibeIds,optionalShortVibeId} from './_lib/short-vibe-id.js';
import { createClient } from '@supabase/supabase-js';
import { verifyTelegramInitData } from './telegram-auth.js';
import { createChannelStore } from './_lib/channel-store.js';
import { calendarDay, dateError, validName } from '../web/birth-date.js';
import {claimRegistration,ensureReferralMarker,removeReferralMarker} from './_lib/site-referrals.js';

const bucket='vibe-registration-private';
const publicFields='first,last,photo_url';
const unavailable='Profilni saqlash xizmati vaqtincha ishlamayapti. Qayta urinib ko‘ring.';
const pickPublic=row=>({first:row.first,last:row.last,photo_url:row.photo_url||null});
const recordKey=id=>'members/'+String(id);
const isMissingTable=e=>e?.code==='PGRST205'||e?.code==='42P01';
const picture=x=>typeof x==='string'&&x.length<300000&&/^(https:\/\/|data:image\/(?:png|webp|jpeg);base64,|\/api\/profile-photo\?)/.test(x)?x:null;

// Check read / write / overwrite at startup without a user, real date or public URL.
export async function checkStore(store){
  const key='checks/'+randomUUID();
  if(await store.get(key)!==null)throw new Error('registration storage conflict');
  if(!await store.put(key,{check:1}))throw new Error('registration storage conflict');
  try{
    await store.put(key,{check:2},true);
    if((await store.get(key))?.check!==2)throw new Error('registration storage read failed');
  }finally{await store.remove(key)}
}

function source(){
  let current,connection;
  const url=(process.env.SUPABASE_URL||'').trim().replace(/\/rest\/v1\/?$/i,'').replace(/\/+$/,'');
  const keys=new Set([process.env.SUPABASE_SECRET_KEY,process.env.SUPABASE_SERVICE_KEY,process.env.SUPABASE_SERVICE_ROLE_KEY].map(v=>v?.trim()).filter(Boolean));
  async function connect(){
    for(const key of keys){
      try{
        const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},
          global:{fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(7000)})}});
        const store=createChannelStore(db.storage,bucket,384*1024);
        const directFiles=createChannelStore(db.storage,'vibe-direct-files-private',5*1024*1024);
        await checkStore(store);
        // Keep the existing directory compatible when its optional table is installed.
        const legacy={
          async list(){
            const {data,error}=await db.from('profiles').select(publicFields).order('updated_at',{ascending:false}).limit(200);
            if(isMissingTable(error))return [];
            if(error)throw error;
            return data;
          },
          async read(id){
            const {data}=await db.from('profiles').select(publicFields).eq('tg_id',String(id)).maybeSingle();
            return data;
          },
          async save(id,profile){
            const row={tg_id:String(id),...pickPublic(profile),updated_at:new Date().toISOString()};
            const {error}=await db.from('profiles').upsert(row,{onConflict:'tg_id'});
            if(error&&!isMissingTable(error))throw error;
          },
          async remove(id){
            const {error}=await db.from('profiles').delete().eq('tg_id',String(id));
            if(error&&!isMissingTable(error))throw error;
          }
        };
        const adminUsers={
          async botStarts(offset,limit){
            const {data,error}=await db.from('vibe_bot_users').select('telegram_id,updated_at').order('telegram_id',{ascending:true}).range(offset,offset+limit-1);
            if(error)throw error;
            return data||[];
          },
          async telegramUsers(offset,limit){
            const {data,error}=await db.from('users').select('telegram_id,username,created_at').order('telegram_id',{ascending:true}).range(offset,offset+limit-1);
            if(error)throw error;
            return data||[];
          }
        };
        return current={store,legacy,directFiles,adminUsers};
      }catch(e){console.warn('[Profil] Private storage unavailable',e?.name,e?.status??'',e?.code??'',/native WebSocket not found/.test(e?.message||'')?'Node runtime lacks native WebSocket':'')}
    }
    throw new Error('Private registration storage unavailable');
  }
  return {
    ready:()=>Boolean(current),
    open:()=>connection??=connect().catch(e=>{connection=undefined;throw e}),
  };
}

const storage=source();
export const registrationReady=storage.ready;
export const prepareRegistration=storage.open;

export function createProfileHandler({open=storage.open,verify=verifyTelegramInitData,now=Date.now,shortIds=createShortVibeIds(open)}={}){
  return async function profile(req,res){
    res.setHeader('Cache-Control','private, no-store');
    const fail=(status,error)=>res.status(status).json({error});
    try{
      if(req.method==='GET'){
        // No bulk identity directory is exposed anonymously. People can choose
        // a Vibe taxallus and approve contact requests in the private chat UI.
        return fail(403,'Foydalanuvchilar ro‘yxati maxfiy.');
      }
      if(req.method!=='POST')return fail(405,'Noto‘g‘ri so‘rov.');
      const body=req.body||{};
      const authenticatedSite=req.siteActive?.()===true;
      const user=authenticatedSite?req.siteViewer:verify(body.initData);
      if(!user?.id)return fail(401,'Telegram orqali qayta kiring.');
      const id=user.id,standalone=typeof id==='string'&&/^vibe_[a-f0-9]{32}$/.test(id);
      const key=recordKey(id);
      const action=body.action??'save';
      if(!['get','save','remove'].includes(action))return fail(400,'Noma’lum amal.');
      const today=calendarDay(now(),body.minutesEast);
      const provided=Object.hasOwn(body,'birthDate');
      if(action==='save'&&provided){
        const error=dateError(body.birthDate,today);
        if(error)return fail(400,error);
      }
      const {store,legacy}=await open();
      if(action==='remove'){
        const existing=await store.get(key);
        if(existing)await removeReferralMarker(store,id,existing);
        if(!standalone)await legacy.remove(id);
        await store.remove(key);
        if(['website','telegram'].includes(existing?.registeredVia))await store.remove('admin-users/registration-'+existing.registeredVia+'/'+id).catch(()=>{});
        return res.json({ok:true});
      }
      const saved=await store.get(key);
      // The response never includes the date, year or age, even on an owner read.
      async function owner(profile){
        const registered=!!profile?.birthDate&&!dateError(profile.birthDate,today);
        const vibeId=registered?await optionalShortVibeId(shortIds,()=>shortIds.ensure(id)):null;
        if(authenticatedSite&&!req.siteActive())return fail(401,'Saytga qayta kiring.');
        return res.json({ok:true,id,registered,isAdmin:String(id)==='8728511614',...(vibeId?{vibeId}:{}),
          first:profile?.first||'',last:profile?.last||'',photo:picture(profile?.photo_url),
          birthdayToday:registered&&profile.birthDate.slice(5)===today.slice(5)});
      }
      if(action==='get'){
        if(saved){await ensureReferralMarker(store,id,saved);return owner(saved)}
        const old=standalone?null:await legacy.read(id).catch(()=>null);
        return owner(old?pickPublic(old):null);
      }
      const first=body.first??saved?.first,last=body.last??saved?.last;
      if(!validName(first)||!validName(last))return fail(400,'Ism va familiyani harflar bilan kiriting.');
      const birthDate=provided?body.birthDate:saved?.birthDate;
      const error=dateError(birthDate,today);
      if(error)return fail(400,error);
      const photo_url=Object.hasOwn(body,'photo_url')?picture(body.photo_url):saved?.photo_url||null;
      const claim=saved?null:await claimRegistration(store,id,req.siteAuthProvider?body.referral:null,now);
      const source=saved?.source||(standalone?(req.siteAuthProvider||'website'):'telegram');
      const registeredVia=saved?saved.registeredVia:(req.siteAuthProvider?'website':'telegram');
      const record={first:first.trim(),last:last.trim(),birthDate,photo_url,source,...(registeredVia?{registeredVia}:{}),
        ...(saved?.registeredAt?{registeredAt:saved.registeredAt}:claim?.registeredAt?{registeredAt:claim.registeredAt}:{}),
        ...(saved?.referrer?{referrer:saved.referrer}:claim?.referrer?{referrer:claim.referrer}:{})};
      if(!await store.put(key,record,!!saved))return fail(409,'Profil o‘zgardi. Ilovani qayta oching.');
      await ensureReferralMarker(store,id,record);
      if(registeredVia)await markRegistrationChannel(store,id,record).catch(()=>{});
      // A failure in the old listing must not undo the private registration.
      if(!standalone)await legacy.save(id,pickPublic(record)).catch(()=>console.warn('[Profil] Public directory update unavailable'));
      return owner(record);
    }catch{
      return fail(503,unavailable);
    }
  };
}
export default createProfileHandler();


