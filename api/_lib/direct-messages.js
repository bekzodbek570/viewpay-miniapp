import {webcrypto} from 'node:crypto';
import {identity,validCode} from '../../web/direct-keys.js';

export class Notice extends Error{}
const person=id=>'direct/people/'+id;
const index=id=>'direct/inbox/'+id;
const room=(a,b)=>'direct/rooms/'+[a,b].sort().join('/');
const pageSize=14;
export const publicCard=({id,name,publicKey})=>({id,name,publicKey});

// Writes are serialized by file on the same instance that owns website sessions.
// Objects live under a dedicated namespace of the verified private bucket.
export function createMessages(open){
  const pending=new Map();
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
      if(!saved||saved.name!==account.name){
        if(!await store.put(person(id),account,!!saved))throw new Notice('Qayta ulanib ko‘ring.');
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
  async function contacts(me,nameEmoji){
    const {store}=await open();
    const list=await store.get(index(me.id))||[];
    // Never send internal member IDs or store a stale Premium badge on the device.
    return Promise.all(list.map(async({id,name,at,owner})=>{
      const emoji=await nameEmoji?.(owner,id);
      return emoji?{id,name,at,emoji}:{id,name,at};
    }));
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
  async function send(me,other,input){
    const {nonce,iv,box}=input||{};
    if(typeof nonce!=='string'||!/^[0-9a-f-]{36}$/.test(nonce)||typeof iv!=='string'||!/^[A-Za-z0-9_-]{16}$/.test(iv)||
      typeof box!=='string'||!/^[A-Za-z0-9_-]{23,22000}$/.test(box))throw new Notice('Shifrlangan xabar noto‘g‘ri.');
    const {store}=await open();
    const key=room(me.id,other.id);
    return change(key,async()=>{
      const packet={from:me.id,nonce,iv,box,at:Date.now()};
      let page=await store.get(key+'/latest')||{part:0,items:[]};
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
  return {enroll,resolve,contacts,history,send};
}
