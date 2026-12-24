import {webcrypto} from 'node:crypto';
import {safeJpegData, ImageBusy} from './safe-jpeg.js';
import {identity,validCode} from '../../web/direct-keys.js';

export class Notice extends Error{}
const person=id=>'direct/people/'+id;
const handleKey=value=>'direct/handles/'+value.toLowerCase();
const normalizedHandle=value=>typeof value==='string'?value.trim().replace(/^@/,'').toLowerCase():'';
const index=id=>'direct/inbox/'+id;
const room=(a,b)=>'direct/rooms/'+[a,b].sort().join('/');
const pageSize=14;
export const maxFileBytes=200*1024*1024;
export const chunkSize=3*1024*1024;
const maxFileBox=Math.ceil((chunkSize+16)*4/3);
const nonceOk=n=>typeof n==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(n);
const packetOk=(input,max=22000)=>nonceOk(input?.nonce)&&typeof input.iv==='string'&&/^[A-Za-z0-9_-]{16}$/.test(input.iv)&&typeof input.box==='string'&&input.box.length>=23&&input.box.length<=max&&/^[A-Za-z0-9_-]+$/.test(input.box);
const fileKey=(me,other,from,nonce)=>room(me.id,other.id)+'/files/'+from+'/'+nonce;
const filePartCount=size=>Math.ceil(size/chunkSize);
const partBytes=(size,index)=>Math.min(chunkSize,size-index*chunkSize);
const boxLength=size=>Math.ceil((size+16)*4/3);
const pendingKey=key=>'pending/'+key.replaceAll('/','_');
const validFileKey=key=>typeof key==='string'&&/^direct\/rooms\/[0-9A-HJKMNP-TV-Z]{16}\/[0-9A-HJKMNP-TV-Z]{16}\/files\/[0-9A-HJKMNP-TV-Z]{16}\/[0-9a-f-]{36}$/.test(key);

export const publicCard=({id,name,publicKey,avatar})=>({...{id,name,publicKey},...(avatar?{avatar}:{})});
function directProfile(p,own=false){
  const data=p?.details||{};
  return {id:p.id,name:p.name,avatar:p.avatar||null,bio:data.bio||'',handle:data.handle||'',phone:own||data.showPhone===true?data.phone||'':'',birthday:own||data.showBirthday===true?data.birthday||'':'',...(own?{showPhone:data.showPhone===true,showBirthday:data.showBirthday===true}:{})};
}
function profileDetails(input){
  const clean=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
  const bio=clean(input?.bio,160),handle=clean(input?.handle,32),phone=clean(input?.phone,25),birthday=clean(input?.birthday,5);
  if(handle&&!/^[A-Za-z0-9_]{3,32}$/.test(handle))throw new Notice('Taxallus 3–32 ta lotin harfi, raqam yoki _ dan iborat bo‘lsin.');
  if(phone&&!/^\+?[0-9 ()-]{5,25}$/.test(phone))throw new Notice('Telefon raqamini tekshiring.');
  if(birthday&&!/^(0[1-9]|[12][0-9]|3[01])\.(0[1-9]|1[0-2])$/.test(birthday))throw new Notice('Tug‘ilgan kunni KK.OO shaklida kiriting.');
  if(birthday){const [day,month]=birthday.split('.').map(Number);if(day>new Date(Date.UTC(2000,month,0)).getUTCDate())throw new Notice('Tug‘ilgan kunni tekshiring.');}
  return {bio,handle,phone,birthday,showPhone:input?.showPhone===true,showBirthday:input?.showBirthday===true};
}
const validAvatar=avatar=>typeof avatar==='string'&&avatar.length<=20000&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(avatar);

// Writes are serialized by file on the same instance that owns website sessions.
// Objects live under a dedicated namespace of the verified private bucket.
export function createMessages(open){
  const pending=new Map(),uploads=new Map(),repairs=new Map();
  let sweepStore,lastSweep=0,sweeping=false,repairActive=0;
  async function change(key,fn){
    const previous=pending.get(key)||Promise.resolve();
    const next=previous.catch(()=>{}).then(fn);
    pending.set(key,next);
    try{return await next}finally{if(pending.get(key)===next)pending.delete(key)}
  }
  async function enroll(viewer,publicKey){
    let id;
    try{id=(await identity(publicKey,webcrypto.subtle)).id}
    catch{throw new Notice('Qurilma kaliti noto‘g‘ri.')}
    const {store}=await open();
    const profile=await store.get('members/'+viewer.id);
    if(!profile?.birthDate)throw new Notice('Avval saytda ro‘yxatdan o‘ting.');
    const account={id,owner:String(viewer.id),publicKey,name:[profile.first,profile.last].filter(Boolean).join(' ').slice(0,82)};
    await change(person(id),async()=>{
      const saved=await store.get(person(id));
      if(saved&&(saved.owner!==account.owner||saved.publicKey!==publicKey))throw new Notice('Bu qurilma kaliti boshqa hisobga tegishli.');
      if(saved?.avatar)account.avatar=saved.avatar;
      if(saved?.details)account.details=saved.details;
      if(!saved||saved.name!==account.name){
        if(!await store.put(person(id),account,!!saved))throw new Notice('Qayta ulanib ko‘ring.');
        if(!saved)await change(index(id),async()=>{if(await store.get(index(id))==null)await store.put(index(id),[],false)});
      }
    });
    return account;
  }
  async function resolve(me,id){
    if(!validCode(id))throw new Notice('16 belgili Vibe ID ni kiriting.');
    if(id===me.id)throw new Notice('Suhbatdoshingizning Vibe ID sini kiriting.');
    const {store}=await open();
    const target=await store.get(person(id));
    if(!target||target.id!==id)throw new Notice('Bu Vibe ID topilmadi.');
    if(target.owner===me.owner)throw new Notice('Boshqa foydalanuvchining Vibe ID sini kiriting.');
    return target;
  }
  async function contacts(me,nameEmoji,previews=false,recover=false){
    const {store}=await open();
    const saved=await store.get(index(me.id));
    let list=saved||[];
    if((saved==null||recover)&&store.directRooms)list=await repairInbox(store,me,recover);
    // Never send internal member IDs or store a stale Premium badge on the device.
    const entries=[];
    for(let i=0;i<list.length;i+=16)entries.push(...await Promise.all(list.slice(i,i+16).map(async({id,name,at,owner},offset)=>{
      const [emoji,profile]=await Promise.all([nameEmoji?.(owner,id),store.get(person(id)).catch(()=>null)]);
      const entry={id,name:profile?.name||name,at,...(emoji?{emoji}:{}),...(profile?.avatar?{avatar:profile.avatar}:{})};
      // Only ciphertext belonging to the caller's own conversation is returned.
      if(previews&&i+offset<30&&profile?.publicKey&&validCode(id)){
        const latest=await store.get(room(me.id,id)+'/latest').catch(()=>null),last=latest?.items?.at(-1);
        if(last&&packetOk(last)&&[me.id,id].includes(last.from)){entry.last=last;entry.publicKey=profile.publicKey;}
      }
      return entry;
    })));
    return entries;
  }
  async function repairInbox(store,me,recover=false){
    const old=repairs.get(me.id);
    if(old&&old.until>Date.now()){await old.pending;return await store.get(index(me.id))||[];}
    if(repairs.size>=1000)for(const [id,value] of repairs)if(value.until<=Date.now())repairs.delete(id);
    if(repairs.size>=1000||repairActive>=3)throw new Notice('Chatlarni tiklash band. Keyinroq urinib ko‘ring.');
    const repair={until:Date.now()+600000,pending:null};
    repairActive++;repair.pending=(async()=>{
      const current=await store.get(index(me.id))||[];
      if(current.length&&!recover)return current;
      const recovered=[];
      const ids=[...new Set(await store.directRooms(me.id))].filter(id=>validCode(id)&&id!==me.id&&!current.some(x=>x.id===id)).slice(0,500);
      for(let i=0;i<ids.length;i+=8){
        const entries=await Promise.all(ids.slice(i,i+8).map(async id=>{
          const [peer,page]=await Promise.all([store.get(person(id)),store.get(room(me.id,id)+'/latest')]);
          const last=page?.items?.at(-1);
          // No other person's conversation, no missing or empty room, and
          // no plaintext is imported into an inbox.
          if(!peer||peer.id!==id||peer.owner===me.owner||!packetOk(last)||![me.id,id].includes(last.from)||!Number.isFinite(last.at))return null;
          return {id,name:peer.name,owner:peer.owner,at:last.at};
        }));
        recovered.push(...entries.filter(Boolean));
      }
      return change(index(me.id),async()=>{
        const latest=await store.get(index(me.id))||[];
        const additions=recovered.filter(x=>!latest.some(y=>y.id===x.id));
        const merged=[...latest,...additions].sort((a,b)=>b.at-a.at).slice(0,500);
        if((additions.length||!latest.length)&&!await store.put(index(me.id),merged,true))throw Error('Inbox repair failed');
        return merged;
      });
    })().finally(()=>repairActive--);
    repairs.set(me.id,repair);
    try{return await repair.pending}catch(error){repairs.delete(me.id);throw error}
  }
  async function remember(me,other){
    const {store}=await open();
    // Opening a conversation is private to the opener; do not make a chat
    // appear in the other user's inbox before a message is sent.
    return change(index(me.id),async()=>{
      const list=await store.get(index(me.id))||[];
      if(list.some(x=>x.id===other.id))return;
      const entry={id:other.id,name:other.name,owner:other.owner,at:Date.now()};
      if(!await store.put(index(me.id),[entry,...list].slice(0,500),true))throw Error('Inbox save failed');
    });
  }
  function touch(store,id,other,at){
    return change(index(id),async()=>{
      const list=await store.get(index(id))||[];
      const next=[{id:other.id,name:other.name,owner:other.owner,at},...list.filter(v=>v.id!==other.id)];
      await store.put(index(id),next.slice(0,500),true);
    });
  }
  async function history(me,other,part){
    const {store}=await open();
    if(part!=null&&(!Number.isSafeInteger(part)||part<0))throw new Notice('Sahifa noto‘g‘ri.');
    // A caller can only open its own pair. A client-supplied conversation ID is never used.
    const key=room(me.id,other.id);
    const page=await store.get(key+'/'+(part??'latest'))||{part:0,items:[]};
    return {items:page.items,older:page.part>0?page.part-1:null};
  }
  // A read receipt contains only the server-validated position of a peer's
  // encrypted message. It is stored under the authenticated conversation pair.
  const receiptKey=(me,other)=>room(me.id,other.id)+'/read/'+me.id;
  const publicReceipt=row=>row&&Number.isSafeInteger(row.at)&&nonceOk(row.nonce)?{at:row.at,nonce:row.nonce}:null;
  async function readReceipts(me,other){
    const {store}=await open();
    const [mine,peer]=await Promise.all([store.get(receiptKey(me,other)),store.get(receiptKey(other,me))]);
    return {myRead:publicReceipt(mine),peerRead:publicReceipt(peer)};
  }
  async function markRead(me,other,nonce,part){
    if(!nonceOk(nonce)||(part!=null&&(!Number.isSafeInteger(part)||part<0)))throw new Notice('Xabar topilmadi.');
    const {store}=await open(),key=room(me.id,other.id),receipt=receiptKey(me,other);
    // Never trust a client-supplied timestamp or receipt for its own message.
    return change(key,async()=>{
      const latest=await store.get(key+'/latest');if(!latest)throw new Notice('Xabar topilmadi.');
      const pages=part==null?[latest,...(latest.part>0?[await store.get(key+'/'+(latest.part-1))]:[])]:[part===latest.part?latest:await store.get(key+'/'+part)];
      let position;
      for(const page of pages){if(!page||!Array.isArray(page.items))continue;const i=page.items.findIndex(p=>p.from===other.id&&p.nonce===nonce&&Number.isSafeInteger(p.at));if(i>=0){position={part:page.part,index:i,nonce,at:page.items[i].at};break}}
      if(!position)throw new Notice('Xabar topilmadi.');
      const old=await store.get(receipt);
      if(old&&(old.part>position.part||old.part===position.part&&old.index>=position.index))return {receipt:publicReceipt(old),changed:false};
      if(!await store.put(receipt,position,true))throw Error('Read receipt save failed');
      return {receipt:publicReceipt(position),changed:true};
    });
  }
  async function send(me,other,input){
    const {nonce,iv,box}=input||{};
    if(!packetOk(input))throw new Notice('Shifrlangan xabar noto‘g‘ri.');
    const {store}=await open();
    const key=room(me.id,other.id);
    return change(key,async()=>{
      let page=await store.get(key+'/latest')||{part:0,items:[]};
      const packet={from:me.id,nonce,iv,box,at:Math.max(Date.now(),(page.items.at(-1)?.at||0)+1)};
      const previous=page.items.find(x=>x.from===me.id&&x.nonce===nonce);
      if(previous)return previous;
      if(page.items.length>=pageSize){
        await store.put(key+'/'+page.part,page,true);
        page={part:page.part+1,items:[]};
      }
      page.items.push(packet);
      await Promise.all([touch(store,me.id,other,packet.at),touch(store,other.id,me,packet.at)]);
      if(!await store.put(key+'/latest',page,true))throw new Error('storage error');
      return packet;
    });
  }
  async function getProfile(me,to){
    const {store}=await open();
    if(to&&to!==me.id)return directProfile(await resolve(me,to));
    const saved=await store.get(person(me.id));if(!saved||saved.owner!==me.owner)throw new Notice('Qayta ulaning.');
    return directProfile(saved,true);
  }
  async function findHandle(me,value){
    const handle=normalizedHandle(value);
    if(!/^[a-z0-9_]{3,32}$/.test(handle))throw new Notice('Taxallus 3–32 ta lotin harfi, raqam yoki _ dan iborat bo‘lsin.');
    const {store}=await open(),entry=await store.get(handleKey(handle));
    if(!entry||!validCode(entry.id))return null;
    const target=await store.get(person(entry.id));
    if(!target||target.id!==entry.id||target.owner!==entry.owner||normalizedHandle(target.details?.handle)!==handle||target.owner===me.owner)return null;
    return target;
  }
  async function updateProfile(me,input){
    const details=profileDetails(input),{store}=await open();
    return change(person(me.id),async()=>{
      const saved=await store.get(person(me.id));if(!saved||saved.owner!==me.owner)throw new Notice('Qayta ulaning.');
      const old=normalizedHandle(saved.details?.handle),next=normalizedHandle(details.handle);
      const save=async()=>{
        saved.details=details;
        if(!await store.put(person(me.id),saved,true))throw Error('storage error');
      };
      if(next){
        const key=handleKey(next);
        await change(key,async()=>{
          const existing=await store.get(key);
          if(existing&&(existing.id!==me.id||existing.owner!==me.owner))throw new Notice('Bu taxallus band. Boshqasini tanlang.');
          let reserved=false;
          if(!existing){
            reserved=await store.put(key,{id:me.id,owner:me.owner},false);
            if(!reserved)throw new Notice('Bu taxallus band. Boshqasini tanlang.');
          }
          try{await save()}catch(error){if(reserved)await store.remove(key).catch(()=>{});throw error}
        });
      }else await save();
      if(old&&old!==next){
        const key=handleKey(old);
        // A failed cleanup cannot expose the old alias: findHandle also
        // checks the current saved profile. Only remove our own reservation.
        await change(key,async()=>{
          const existing=await store.get(key);
          if(existing?.id===me.id&&existing.owner===me.owner)await store.remove(key);
        }).catch(()=>{});
      }
      return saved;
    });
  }
  async function updateAvatar(me,avatar){
    if(avatar!==null){
      if(!validAvatar(avatar))throw new Notice('Profil rasmi noto‘g‘ri.');
      try{avatar=await safeJpegData(avatar,20000)}catch(e){throw new Notice(e instanceof ImageBusy?e.message:'Profil rasmi noto‘g‘ri.');}
    }
    const {store}=await open();
    return change(person(me.id),async()=>{
      const saved=await store.get(person(me.id));
      if(!saved||saved.owner!==me.owner)throw new Notice('Qayta ulaning.');
      if(avatar)saved.avatar=avatar;else delete saved.avatar;
      if(!await store.put(person(me.id),saved,true))throw Error('storage error');
      return saved;
    });
  }
  async function fileStart(me,other,packet,size){
    if(!packetOk(packet)||!Number.isSafeInteger(size)||size<1||size>maxFileBytes)throw new Notice('Fayl 200 MB dan oshmasligi kerak.');
    const {directFiles}=await open();if(!directFiles)throw Error('file storage unavailable');
    sweepStore=directFiles;
    const key=fileKey(me,other,me.id,packet.nonce);
    return change(key,async()=>{
      if(uploads.has(key)||await directFiles.get(key))throw new Notice('Fayl allaqachon yuborilgan.');
      if([...uploads.values()].filter(x=>x.owner===me.owner).length>=2||uploads.size>=100)throw new Notice('Avval joriy fayl yuklanishini yakunlang.');
      if(!await directFiles.put(pendingKey(key),{key,count:filePartCount(size),at:Date.now()},true))throw Error('storage error');
      uploads.set(key,{owner:me.owner,packet,size,count:filePartCount(size),done:new Set(),at:Date.now(),store:directFiles});
      return {count:filePartCount(size)};
    });
  }
  async function filePart(me,other,nonce,index,file){
    if(!nonceOk(nonce)||!Number.isSafeInteger(index)||!packetOk(file,maxFileBox))throw new Notice('Fayl bo‘lagi noto‘g‘ri.');
    const key=fileKey(me,other,me.id,nonce);
    return change(key,async()=>{
      const u=uploads.get(key);
      if(!u||index<0||index>=u.count||file.box.length!==boxLength(partBytes(u.size,index)))throw new Notice('Fayl bo‘lagi noto‘g‘ri.');
      if(u.done.has(index))return {ok:true};
      u.at=Date.now();
      if(!await u.store.put(key+'/'+index,{nonce:file.nonce,iv:file.iv,box:file.box},true))throw Error('storage error');
      u.done.add(index);return {ok:true};
    });
  }
  async function fileFinish(me,other,nonce){
    if(!nonceOk(nonce))throw new Notice('Fayl topilmadi.');
    const key=fileKey(me,other,me.id,nonce);
    return change(key,async()=>{
      const u=uploads.get(key);
      if(!u||u.done.size!==u.count)throw new Notice('Fayl hali to‘liq yuklanmadi.');
      if(!await u.store.put(key,{count:u.count,size:u.size},true))throw Error('storage error');
      const packet=await send(me,other,u.packet);uploads.delete(key);await u.store.remove(pendingKey(key)).catch(()=>{});return packet;
    });
  }
  async function removeParts(store,key,count){
    const paths=Array.from({length:count},(_,i)=>key+'/'+i);
    if(store.removeMany)await store.removeMany(paths);
    else for(let i=0;i<paths.length;i+=8)await Promise.all(paths.slice(i,i+8).map(path=>store.remove(path)));
  }
  async function discard(key){
    return change(key,async()=>{
      const u=uploads.get(key);if(!u)return;
      uploads.delete(key);
      // A completed manifest may already be visible even if the response was lost.
      if(!await u.store.get(key))await removeParts(u.store,key,u.count);
      await u.store.remove(pendingKey(key));
    });
  }
  async function fileAbort(me,other,nonce){
    if(nonceOk(nonce))await discard(fileKey(me,other,me.id,nonce));return {ok:true};
  }
  async function cleanFiles(now=Date.now()){
    for(const [key,u] of uploads)if(now-u.at>3600000)await discard(key).catch(()=>{});
    if(!sweepStore?.pendingUploads||sweeping||now-lastSweep<3600000)return;
    sweeping=true;lastSweep=now;
    try{
      for(const path of await sweepStore.pendingUploads()){
        const marker=await sweepStore.get(path);
        if(!marker||!validFileKey(marker.key)||pendingKey(marker.key)!==path||!Number.isInteger(marker.count)||marker.count<1||marker.count>filePartCount(maxFileBytes)||!Number.isFinite(marker.at)||now-marker.at<86400000||uploads.has(marker.key))continue;
        if(!await sweepStore.get(marker.key))await removeParts(sweepStore,marker.key,marker.count);
        await sweepStore.remove(path);
      }
    }finally{sweeping=false}
  }
  async function fileRead(me,other,from,nonce,index){
    if(!nonceOk(nonce)||![me.id,other.id].includes(from))throw new Notice('Fayl topilmadi.');
    const {directFiles}=await open();if(!directFiles)throw Error('file storage unavailable');
    const key=fileKey(me,other,from,nonce),meta=await directFiles.get(key);
    if(!meta||!Number.isSafeInteger(meta.size)||meta.size<1||meta.size>maxFileBytes||meta.count!==filePartCount(meta.size))throw new Notice('Fayl topilmadi.');
    if(index==null)return meta;
    if(!Number.isSafeInteger(index)||index<0||index>=meta.count)throw new Notice('Fayl bo‘lagi topilmadi.');
    const file=await directFiles.get(key+'/'+index);
    if(!packetOk(file,maxFileBox)||file.box.length!==boxLength(partBytes(meta.size,index)))throw new Notice('Faylni yuklab bo‘lmadi.');
    return {from,...file};
  }
  return {enroll,resolve,findHandle,contacts,remember,history,readReceipts,markRead,send,fileStart,filePart,fileFinish,fileAbort,fileRead,cleanFiles,updateAvatar,getProfile,updateProfile};
}

