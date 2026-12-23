import {randomBytes} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {prepareRegistration} from '../profile.js';
import {verifyTelegramInitData} from '../telegram-auth.js';
const KEY='website/reels/catalog-v1', MAX=4_000_000, QUOTA=80_000_000, MAX_ITEMS=24;
const idOk=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
const field=(s,max)=>typeof s==='string'?s.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,max):'';
const path=id=>'reels/'+id+'.mp4';
const fail=(code,error)=>Object.assign(Error(error),{code});
const check=(condition,code,error)=>{if(!condition)throw fail(code,error);};
function mediaStorage(){
 const url=(process.env.SUPABASE_URL||'').trim().replace(/\/rest\/v1\/?$/i,''),key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key)throw fail(503,'Video ombori sozlanmagan.');
 return createClient(url,key,{auth:{persistSession:false}}).storage.from('vibe-serial-media');
}
function boxes(bytes,start,end){
 const items=[];let n=start;
 while(n+8<=end&&items.length<10000){const size=bytes.readUInt32BE(n),type=bytes.toString('ascii',n+4,n+8);if(size<8||n+size>end)throw fail(400,'MP4 fayl tuzilishi noto‘g‘ri.');items.push({type,start:n+8,end:n+size});n+=size;}
 if(n!==end)throw fail(400,'MP4 fayl tuzilishi noto‘g‘ri.');return items;
}
export function parseReel(value){
 check(typeof value==='string'&&value.length<=Math.ceil(MAX/3)*4+4,413,'MP4 4 MB dan oshmasin.');
 const bytes=Buffer.from(value,'base64');check(bytes.length>100&&bytes.length<=MAX&&bytes.toString('base64')===value,400,'MP4 faylni qayta tanlang.');
 const top=boxes(bytes,0,bytes.length),moov=top.find(b=>b.type==='moov');check(top.some(b=>b.type==='ftyp')&&top.some(b=>b.type==='mdat')&&moov,400,'Haqiqiy MP4 video kerak.');
 const children=boxes(bytes,moov.start,moov.end),head=children.find(b=>b.type==='mvhd');check(head&&head.end-head.start>=32,400,'Video davomiyligi topilmadi.');
 let scale,duration;const v=bytes[head.start];if(v===0){scale=bytes.readUInt32BE(head.start+12);duration=bytes.readUInt32BE(head.start+16);}else if(v===1&&head.end-head.start>=36){scale=bytes.readUInt32BE(head.start+20);duration=Number(bytes.readBigUInt64BE(head.start+24));}
 const seconds=duration/scale;check(Number.isFinite(seconds)&&seconds>0&&seconds<=60,400,'Video 1–60 soniya bo‘lsin.');
 const video=children.filter(x=>x.type==='trak').some(trak=>{const mdia=boxes(bytes,trak.start,trak.end).find(b=>b.type==='mdia');if(!mdia)return false;const media=boxes(bytes,mdia.start,mdia.end),handler=media.find(b=>b.type==='hdlr'),minf=media.find(b=>b.type==='minf');if(!handler||handler.end-handler.start<12||bytes.toString('ascii',handler.start+8,handler.start+12)!=='vide'||!minf)return false;const stbl=boxes(bytes,minf.start,minf.end).find(b=>b.type==='stbl');if(!stbl)return false;const stsd=boxes(bytes,stbl.start,stbl.end).find(b=>b.type==='stsd');return !!stsd&&stsd.end-stsd.start>=16&&boxes(bytes,stsd.start+8,stsd.end).some(b=>b.type==='avc1'||b.type==='avc3');});
 check(video,400,'MP4 ichida H.264 (AVC) video trek kerak.');return {bytes,seconds:Math.ceil(seconds)};
}
export function createReels({open=prepareRegistration,storage=mediaStorage,now=Date.now,telegram=verifyTelegramInitData}={}){
 let pending=Promise.resolve();const queue=fn=>{const p=pending.then(fn);pending=p.catch(()=>{});return p;};
 const writes=new Map();
 function rate(id,action){const key=id+':'+action,at=now(),old=writes.get(key);if(writes.size>5000)for(const[k,v]of writes)if(at-v.at>60000)writes.delete(k);const r=old&&at-old.at<60000?old:{at,count:0};r.count++;writes.set(key,r);check(r.count<=(action==='publish'?2:action==='play'?60:30),429,'Biroz kutib qayta urining.');}
 const identity=req=>{const u=req.siteViewer?.id&&req.siteActive?.()?req.siteViewer:telegram(req.body?.initData||'');return u?.id?{id:String(u.id),name:field(u.first_name||u.username||'VibeGo',32)||'VibeGo'}:null;};
 async function adult(store,id){const profile=await store.get('members/'+id),birth=profile?.birthDate||profile?.birth_date;const b=typeof birth==='string'?birth.slice(0,10):'';if(!/^\d{4}-\d{2}-\d{2}$/.test(b))return false;const d=new Date(b+'T00:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==b)return false;const today=new Date(now()).toISOString().slice(0,10),age=Number(today.slice(0,4))-Number(b.slice(0,4))-(today.slice(5)<b.slice(5)?1:0);return age>=18&&age<=120;}
 async function load(){const {store}=await open();const saved=await store.get(KEY);return {store,items:Array.isArray(saved?.items)?saved.items:[]};}
 const save=async(store,items)=>{check(Buffer.byteLength(JSON.stringify(items))<=350000,409,'Reels ma’lumotlari limiti to‘ldi.');check(await store.put(KEY,{items},true),503,'Saqlash imkoni bo‘lmadi.');};
 const summary=(r,me)=>({id:r.id,title:r.title,author:r.author,seconds:r.seconds,createdAt:r.createdAt,status:r.status,mine:r.owner===me,likes:r.likes.length,liked:r.likes.includes(me),saved:r.saved.includes(me),comments:r.comments.length});
 const can=(r,me)=>!!r&&(r.status==='published'||r.owner===me&&r.status!=='removing');
 async function signed(r){const {data,error}=await storage().createSignedUrl(path(r.id),180);check(!error&&typeof data?.signedUrl==='string'&&data.signedUrl.startsWith('https://'),503,'Video omboridan javob olinmadi.');return data.signedUrl;}
 async function remove(store,items,r){r.status='removing';await save(store,items);const {error}=await storage().remove([path(r.id)]);check(!error,503,'Video yashirildi, faylni o‘chirishni qayta urinib ko‘ring.');await save(store,items.filter(x=>x.id!==r.id));}
 async function handler(req,res){res.set('Cache-Control','private, no-store');try{
   const me=identity(req);check(me,401,'VibeGo hisobingizga kiring.');
   const b=req.body||{},action=b.action;check(['list','play','publish','remove','like','save','comment','comments','remove-comment','report'].includes(action),400,'Reels amali noto‘g‘ri.');const {store}=await load();check(await adult(store,me.id),403,'Reels uchun 18+ tug‘ilgan sanasi tasdiqlangan profil kerak.');
   rate(me.id,action);
   const execute=async()=>{const {store,items}=await load(),r=idOk(b.id)?items.find(x=>x.id===b.id):null;
    if(action==='list'){const mode=b.mode||'latest';check(['latest','mine','saved'].includes(mode),400,'Ro‘yxat turi noto‘g‘ri.');return {items:items.filter(x=>mode==='mine'?x.owner===me.id:x.status==='published'&&(mode!=='saved'||x.saved.includes(me.id))).map(x=>summary(x,me.id))};}
    if(action==='publish'){
      const title=field(b.title,120);check(title&&b.rights===true,400,'Video nomi va mualliflik roziligi kerak.');const {bytes,seconds}=parseReel(b.data);
      check(items.length<MAX_ITEMS&&items.reduce((n,x)=>n+x.bytes,0)+bytes.length<=QUOTA,409,'Reels video ombori limiti to‘ldi.');check(items.filter(x=>x.owner===me.id).length<3,409,'Bir hisobga 3 ta video. Eskisini o‘chirishingiz mumkin.');
      const item={id:randomBytes(16).toString('hex'),owner:me.id,author:me.name,title,seconds,bytes:bytes.length,status:'pending',createdAt:new Date(now()).toISOString(),likes:[],saved:[],comments:[],reports:[]};
      const {error}=await storage().upload(path(item.id),bytes,{contentType:'video/mp4',upsert:false});check(!error,503,'Video omboriga yuklab bo‘lmadi.');try{await save(store,[item,...items]);}catch(e){try{await storage().remove([path(item.id)])}catch{}throw e;}return {item:summary(item,me.id)};
    }
    check(can(r,me.id)||action==='remove'&&r?.owner===me.id,404,'Video topilmadi.');
    if(action==='play')return {url:await signed(r)};
    if(action==='remove'){check(r.owner===me.id,403,'Faqat o‘z videongizni o‘chira olasiz.');await remove(store,items,r);return {ok:true};}
    if(action==='comments')return {comments:r.comments.map(c=>({id:c.id,name:c.name,text:c.text,mine:c.owner===me.id,at:c.at}))};
    check(r.status==='published',403,'Video hali tasdiqlanmagan.');
    if(action==='like'||action==='save'){const k=action==='like'?'likes':'saved',set=new Set(r[k]);check(typeof b.active==='boolean',400,'Tanlov noto‘g‘ri.');if(b.active){check(set.size<1000||set.has(me.id),409,'Video limiti to‘ldi.');set.add(me.id);}else set.delete(me.id);r[k]=[...set];}
    else if(action==='comment'){const text=field(b.text,180);check(text&&r.comments.length<100,400,'Izoh yozing yoki izoh limiti to‘ldi.');r.comments.push({id:randomBytes(12).toString('hex'),owner:me.id,name:me.name,text,at:new Date(now()).toISOString()});}
    else if(action==='remove-comment'){const before=r.comments.length;r.comments=r.comments.filter(c=>!(c.id===b.commentId&&c.owner===me.id));check(r.comments.length<before,403,'Faqat o‘z izohingizni o‘chira olasiz.');}
    else if(action==='report'){const reason=field(b.reason,120);check(reason,400,'Shikoyat sababini yozing.');if(!r.reports.some(x=>x.owner===me.id)){check(r.reports.length<100,409,'Shikoyat limiti to‘ldi.');r.reports.push({owner:me.id,reason});}}
    else throw fail(400,'Reels amali noto‘g‘ri.');
    await save(store,items);return {ok:true,item:summary(r,me.id)};
   };const result=await (['list','play','comments'].includes(action)?execute():queue(execute));return res.json(result);
  }catch(e){return res.status(e.code||503).json({error:e.code?e.message:'Reels vaqtincha ishlamayapti.'});}}
 async function admin(req,res){res.set('Cache-Control','private, no-store');try{check(String(req.vibeAdminAppUser?.id)==='8728511614',403,'Faqat administrator uchun.');return res.json(await queue(async()=>{const {store,items}=await load(),b=req.body||{},r=idOk(b.id)?items.find(x=>x.id===b.id):null;
   if(b.action==='list')return {items:items.map(x=>({...summary(x,''),bytes:x.bytes,reports:x.reports.map(q=>q.reason)})),used:items.reduce((n,x)=>n+x.bytes,0),quota:QUOTA};
   check(r,404,'Video topilmadi.');
   if(b.action==='play'){check(r.status!=='removing',409,'Video o‘chirilmoqda.');return {url:await signed(r)};}
   if(b.action==='approve'){check(r.status!=='removing',409,'Video o‘chirilmoqda.');r.status='published';await save(store,items);return{ok:true};}
   if(b.action==='hide'){check(r.status!=='removing',409,'Video o‘chirilmoqda.');r.status='pending';await save(store,items);return{ok:true};}
   if(b.action==='remove'){await remove(store,items,r);return{ok:true};}
   throw fail(400,'Amal noto‘g‘ri.');
 }));}catch(e){return res.status(e.code||503).json({error:e.code?e.message:'Reels boshqaruvi ishlamayapti.'});}}
 return {handler,admin};
}
