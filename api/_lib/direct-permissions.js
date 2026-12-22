import {createHash} from 'node:crypto';
import {Notice} from './direct-messages.js';

const hash=value=>createHash('sha256').update(String(value)).digest('hex');
export const directAdminKey=owner=>'direct/admin-owner/'+hash(owner);
const pairKey=(a,b)=>'direct/consent/'+hash(JSON.stringify([String(a),String(b)].sort()));
const inboxKey=owner=>'direct/requests/'+hash(owner);
const quotaKey=owner=>'direct/request-quota/'+hash(owner);
const lifetime=7*86400000;
export function createDirectPermissions(open,{now=Date.now,adminOwner=process.env.VIBE_ADMIN_DIRECT_OWNER_ID||'8728511614',adminEmail=process.env.VIBE_ADMIN_GOOGLE_EMAIL||''}={}){
  const locks=new Map(), adminEmailHash=adminEmail?hash(adminEmail.trim().toLowerCase()):'';
  async function change(key,fn){
    const previous=locks.get(key)||Promise.resolve(),current=previous.catch(()=>{}).then(fn);
    locks.set(key,current);try{return await current}finally{if(locks.get(key)===current)locks.delete(key)}
  }
  async function put(store,key,value){
    if(!await store.put(key,value,true))throw Error('Permission storage unavailable');
  }
  async function isAdmin(store,owner){
    if(String(owner)===String(adminOwner))return true;
    if(!adminEmailHash)return false;
    const grant=await store.get(directAdminKey(owner));
    return grant?.emailHash===adminEmailHash;
  }
  async function readState(store,me,peer){
    if(String(me.owner)===String(adminOwner)||String(peer.owner)===String(adminOwner))return 'allowed';
    const [a,b,record]=await Promise.all([isAdmin(store,me.owner),isAdmin(store,peer.owner),store.get(pairKey(me.owner,peer.owner))]);
    if(a||b)return 'allowed';
    if(record?.status==='accepted')return 'allowed';
    if(record?.status==='denied')return record.by===String(me.owner)?'denied-by-me':'denied';
    if(record?.status==='pending'&&now()-record.at<lifetime)return record.from===String(me.owner)?'pending':'incoming';
    return 'none';
  }
  async function state(me,peer){const {store}=await open();return readState(store,me,peer)}
  async function requireAllowed(me,peer){
    if(await state(me,peer)!=='allowed')throw new Notice('Avval suhbat uchun ruxsat oling.');
  }
  async function invite(me,peer){
    const {store}=await open(),key=pairKey(me.owner,peer.owner),from=String(me.owner),to=String(peer.owner);
    return change(key,async()=>{
      const current=await readState(store,me,peer);
      if(current==='allowed'||current==='pending'||current==='incoming')return {state:current,created:false};
      if(current==='denied')throw new Notice('Bu foydalanuvchi takliflarni qabul qilmayapti.');
      await change(quotaKey(from),async()=>{
        const saved=await store.get(quotaKey(from)),time=now(),at=(Array.isArray(saved)?saved:[]).filter(t=>Number.isFinite(t)&&time-t<86400000);
        if(at.length>=8)throw new Notice('Kuniga 8 ta yangi suhbat taklifi yuborish mumkin.');
        await put(store,quotaKey(from),[...at,time]);
      });
      const time=now();
      await change(inboxKey(to),async()=>{
        const old=await store.get(inboxKey(to)),list=(Array.isArray(old)?old:[]).filter(x=>x.key!==key&&time-x.at<lifetime);
        if(list.length>=100)throw new Notice('Bu foydalanuvchi so‘rovlar limitiga yetgan.');
        await put(store,inboxKey(to),[{key,at:time},...list]);
      });
      await put(store,key,{status:'pending',from,to,fromId:me.id,toId:peer.id,at:time});
      return {state:'pending',created:true};
    });
  }
  async function incoming(me){
    const {store}=await open(),id=String(me.owner),list=await store.get(inboxKey(id)),rows=[];
    for(const entry of (Array.isArray(list)?list:[]).slice(0,100)){
      if(!/^direct\/consent\/[a-f0-9]{64}$/.test(entry.key)||now()-entry.at>=lifetime)continue;
      const r=await store.get(entry.key);
      if(r?.status!=='pending'||r.to!==id||now()-r.at>=lifetime)continue;
      const peer=await store.get('direct/people/'+r.fromId);
      if(peer?.id===r.fromId&&String(peer.owner)===r.from)rows.push({id:peer.id,name:peer.name,at:r.at});
    }
    return rows;
  }
  async function answer(me,peer,accept){
    const {store}=await open(),key=pairKey(me.owner,peer.owner),owner=String(me.owner);
    return change(key,async()=>{
      const r=await store.get(key);
      if(r?.status!=='pending'||r.to!==owner||r.from!==String(peer.owner)||now()-r.at>=lifetime)throw new Notice('Bu taklif endi faol emas.');
      await put(store,key,{...r,status:accept?'accepted':'denied',by:owner,answered:now()});
      return accept?'allowed':'denied-by-me';
    });
  }
  async function revoke(me,peer){
    const {store}=await open(),key=pairKey(me.owner,peer.owner),owner=String(me.owner);
    return change(key,async()=>{
      if(await isAdmin(store,me.owner)||await isAdmin(store,peer.owner))throw new Notice('Administrator aloqasi uchun bu sozlama ishlamaydi.');
      await put(store,key,{status:'denied',by:owner,answered:now()});return 'denied-by-me';
    });
  }
  return {state,requireAllowed,invite,incoming,answer,revoke};
}
