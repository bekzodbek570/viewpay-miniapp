import {randomBytes} from 'node:crypto';
import {prepareRegistration} from '../profile.js';

const root='website/feed/';
const token=()=>randomBytes(12).toString('hex');
const validId=id=>typeof id==='string'&&/^[a-f0-9]{24}$/.test(id);
const pageSize=8, sheetSize=256;
const absent='Post topilmadi yoki o‘chirildi.';
const signedOnly='Avval VibeGo.uz saytiga kiring.';
const readOnly=new Set(['list','one']);
const actions=new Set([...readOnly,'publish','edit','like','comment','removeComment','remove','report','dismiss']);

class FeedError extends Error{
  constructor(code,message){super(message);this.code=code}
}
function check(ok,message='So‘rov noto‘g‘ri.',status=400){
  if(!ok)throw new FeedError(status,message);
}
function input(s,limit){
  check(typeof s==='string'&&s.length<=limit,'Matnni tekshiring. Eng ko‘p '+limit+' ta belgi.');
  return s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim();
}
function author(s){
  const name=input(s,32).replace(/\s+/gu,' ');
  check(/^[\p{L}\p{N}][\p{L}\p{N}\p{M} ._’‘'ʻʼ-]{1,31}$/u.test(name),'Lenta uchun 2–32 belgili ism yoki taxallus yozing.');
  return name;
}
// Uploads are canvas-encoded still JPEGs only. Check both file and frame bounds.
function photoData(data){
  if(data==null)return null;
  const message='Suratni qayta tanlang.';
  check(typeof data==='string'&&data.length<=348000&&data.startsWith('data:image/jpeg;base64,'),message);
  const base64=data.slice(23),bytes=Buffer.from(base64,'base64');
  check(bytes.length>100&&bytes.toString('base64')===base64&&bytes.readUInt16BE()===0xffd8&&bytes.readUInt16BE(bytes.length-2)===0xffd9,message);
  let frame=false;
  for(let i=2;i+4<bytes.length;){
    check(bytes[i]===255,message);
    const type=bytes[i+1],length=bytes.readUInt16BE(i+2);
    check(length>=2&&i+2+length<=bytes.length,message);
    if(type===0xc0||type===0xc2){
      check(length>=8,message);
      const h=bytes.readUInt16BE(i+5),w=bytes.readUInt16BE(i+7);
      check(h>0&&w>0&&h<=1600&&w<=1600,message);
      frame=true;
    }
    if(type===0xda&&frame)return base64;
    i+=length+2;
  }
  throw new FeedError(400,message);
}

export function createSiteFeed({open=prepareRegistration,isPremium=async()=>false,nameEmoji=async()=>null,adminId='8728511614',now=Date.now}={}){
  // The website and its sessions run on one instance. Serialize changes per
  // record so concurrent likes, comments and index appends cannot overwrite one another.
  const locks=new Map(),cache=new Map(),limits=new Map();
  async function lock(key,fn){
    const previous=locks.get(key)||Promise.resolve();
    const next=previous.catch(()=>{}).then(fn);
    locks.set(key,next);
    try{return await next}finally{if(locks.get(key)===next)locks.delete(key)}
  }
  function remember(key,value){
    cache.delete(key);
    if(cache.size>=128)cache.delete(cache.keys().next().value);
    cache.set(key,{value,until:now()+60000});
  }
  async function read(store,key){
    const old=cache.get(key);
    if(old&&old.until>now())return old.value;
    const value=await store.get(root+key);
    if(cache.get(key)===old)remember(key,value);
    return value;
  }
  async function write(store,key,value){
    if(Buffer.byteLength(JSON.stringify(value))>380*1024)throw new FeedError(409,'Bu postdagi joy to‘ldi.');
    try{
      if(!await store.put(root+key,value,true))throw Error('Feed write failed');
    }catch(error){
      // The upload might have completed before a timeout. Re-read it on retry.
      cache.delete(key);throw error;
    }
    remember(key,value);
  }
  function throttle(me,action){
    const cost=action==='publish'?12:action==='comment'?4:2;
    const t=now();
    if(limits.size>6000)for(const [id,v] of limits)if(t-v.at>60000)limits.delete(id);
    const last=limits.get(me)||{points:60,at:t};
    const points=Math.min(60,last.points+(t-last.at)/1000);
    check(points>=cost,'Biroz kutib, qayta urinib ko‘ring.',429);
    limits.set(me,{at:t,points:points-cost});
  }
  async function sheet(store,number){
    const latest=await read(store,'latest')||{number:0,rows:[]};
    if(number==null||number===latest.number)return latest;
    check(number>=0&&number<latest.number&&Number.isSafeInteger(number));
    const page=await read(store,'pages/'+number);
    if(!page)throw Error('Feed index unavailable');
    return page;
  }
  // Only an indexed post is public. A partially completed upload or deletion
  // must not leave the text or the photo accessible by direct link.
  async function published(store,id){
    const row=await read(store,'posts/'+id);
    if(!row)return null;
    const page=await sheet(store,row.part);
    return page.rows.some(ref=>ref?.id===id)?row:null;
  }
  const mediaKey=(id,n)=>root+'media/'+id+(n?'_'+n:'');
  const mediaCount=row=>row.image?(row.photoCount||1):0;
  async function describe(row,who,detail=false){
    // Never return the stored object directly. Private member identifiers,
    // message data, login details, voter lists and reporter identities stay out.
    const out={id:row.id,name:row.name,body:row.body,created:row.created,edited:row.edited||null,
      image:row.image?'/api/site-feed/photo/'+row.id:null,mine:who===row.owner,
      moderator:row.owner===adminId,isAdmin:row.owner===adminId,likes:row.likes.length,liked:row.likes.includes(who),
      commentCount:row.comments.length};
    out.premium=await isPremium(row.owner).catch(()=>false);
    if(out.premium)out.emoji=await nameEmoji(row.owner);
    if(mediaCount(row)>1)out.images=Array.from({length:mediaCount(row)},(_,n)=>out.image+'?n='+n);
    if(detail){
      const icons=new Map();
      for(const {owner} of row.comments)if(!icons.has(owner))icons.set(owner,nameEmoji(owner));
      out.comments=await Promise.all(row.comments.map(async c=>({id:c.id,name:c.name,body:c.body,created:c.created,emoji:await icons.get(c.owner),
      canRemove:who===c.owner||who===row.owner||who===adminId,moderator:c.owner===adminId,isAdmin:c.owner===adminId})));
    }
    return out;
  }
  async function listing(store,who,q){
    const tab=q.tab||'latest';
    check(['latest','mine','reports'].includes(tab));
    if(tab==='mine')check(who,signedOnly,401);
    if(tab==='reports')check(who===adminId,'Ruxsat yo‘q.',403);
    let offset,number;
    if(q.cursor!=null){
      check(typeof q.cursor==='string'&&/^\d{1,9}:\d{1,4}$/.test(q.cursor));
      [number,offset]=q.cursor.split(':').map(Number);
    }
    const ids=[];
    let next=null;
    const flags=tab==='reports'?await read(store,'reports')||{}:null;
    if(flags){
      const list=Object.keys(flags);
      let i=offset??list.length;
      while(i>0&&ids.length<pageSize){const id=list[--i];if(id)ids.push(id)}
      if(i>0)next='0:'+i;
    }else{
      for(let page=0;page<4;page++){
        const block=await sheet(store,number);
        let i=offset??block.rows.length;
        check(i<=block.rows.length);
        while(i>0&&ids.length<pageSize){
          const ref=block.rows[--i];
          if(ref&&(tab!=='mine'||ref.owner===who))ids.push(ref.id);
        }
        next=i>0?block.number+':'+i:block.number>0?(block.number-1)+':'+sheetSize:null;
        if(!next||ids.length===pageSize)break;
        number=block.number-1;offset=undefined;
      }
    }
    const rows=await Promise.all(ids.map(id=>flags?published(store,id):read(store,'posts/'+id)));
    return {posts:await Promise.all(rows.filter(Boolean).map(async row=>{
      const post=await describe(row,who);
      if(flags)post.reports=flags[row.id].length;
      return post;
    })),next};
  }
  async function publish(store,who,q,active,req){
    const name=author(q.name),body=input(q.body??'',1600);
    const photos=q.photos??(q.photo==null?[]:[q.photo]);
    check(Array.isArray(photos)&&photos.length<=4&&photos.every(v=>typeof v==='string'),'4 tagacha rasm tanlang.');
    if(photos.length>1)check(await isPremium(who,req),'Bir nechta rasm uchun Premium kerak.',403);
    const images=photos.map(photoData);
    check(body||images.length,'Matn yozing yoki surat tanlang.');
    check(validId(q.nonce));
    return lock('index',async()=>{
      const index=await sheet(store);
      const duplicate=index.rows.find(r=>r?.owner===who&&r.nonce===q.nonce);
      if(duplicate){
        const record=await read(store,'posts/'+duplicate.id);
        check(record,absent,404);return {post:await describe(record,who)};
      }
      const id=token();
      let page=structuredClone(index);
      if(page.rows.length>=sheetSize){
        await write(store,'pages/'+page.number,page);
        page={number:page.number+1,rows:[]};
      }
      const record={id,owner:who,name,body,image:!!images.length,photoCount:images.length,created:now(),part:page.number,likes:[],comments:[]};
      check(active(),signedOnly,401);
      await Promise.all(images.map(async(image,i)=>{
        if(!await store.put(mediaKey(id,i),{image},false))throw Error('Image unavailable');
      }));
      await write(store,'posts/'+id,record);
      page.rows.push({id,owner:who,nonce:q.nonce});
      await write(store,'latest',page);
      return {post:await describe(record,who)};
    });
  }
  function flag(store,id,reporter){
    return lock('reports',async()=>{
      const flags={...await read(store,'reports')};
      if(reporter){
        const group=flags[id]||[];
        if(group.includes(reporter)||group.length>=100)return;
        flags[id]=[...group,reporter];
      }else if(flags[id])delete flags[id];else return;
      await write(store,'reports',flags);
    });
  }
  async function remove(store,row){
    await lock('index',async()=>{
      const page=structuredClone(await sheet(store,row.part));
      const i=page.rows.findIndex(v=>v?.id===row.id);
      if(i>=0){
        page.rows[i]=null;
        const latest=await sheet(store);
        await write(store,latest.number===row.part?'latest':'pages/'+row.part,page);
      }
    });
    await store.remove(root+'posts/'+row.id);
    remember('posts/'+row.id,null);
    await Promise.all(Array.from({length:mediaCount(row)},(_,i)=>store.remove(mediaKey(row.id,i))));
    await flag(store,row.id,null);
    return {removed:true};
  }
  async function detail(store,who,q,active){
    check(validId(q.id),absent,404);
    const key='posts/'+q.id;
    return lock(key,async()=>{
      const current=await published(store,q.id);
      check(current,absent,404);
      if(q.action==='one')return {post:await describe(current,who,true)};
      check(active(),signedOnly,401);
      const row=structuredClone(current),own=who===row.owner,admin=who===adminId;
      if(q.action==='remove'){
        check(own||admin,'Bu postni o‘chira olmaysiz.',403);
        return remove(store,row);
      }
      if(q.action==='report'||q.action==='dismiss'){
        check(q.action==='report'||admin,'Ruxsat yo‘q.',403);
        await flag(store,row.id,q.action==='report'?who:null);
        return {ok:true};
      }
      if(q.action==='like'){
        check(typeof q.liked==='boolean');
        row.likes=row.likes.filter(k=>k!==who);
        if(q.liked)row.likes.push(who);
      }else if(q.action==='edit'){
        check(own,'Faqat o‘z postingizni tahrirlay olasiz.',403);
        row.body=input(q.body,1600);check(row.body||row.image,'Post bo‘sh qolmasin.');row.edited=now();
      }else if(q.action==='comment'){
        const body=input(q.body,400),name=author(q.name);
        check(body&&validId(q.nonce),'Izoh yozing.');
        if(!row.comments.some(c=>c.owner===who&&c.nonce===q.nonce)){
          row.comments.push({id:token(),owner:who,name,body,created:now(),nonce:q.nonce});
        }
      }else if(q.action==='removeComment'){
        const comment=row.comments.find(c=>c.id===q.comment);
        check(comment,'Izoh topilmadi.',404);
        check(own||admin||comment.owner===who,'Bu izohni o‘chira olmaysiz.',403);
        row.comments=row.comments.filter(c=>c!==comment);
      }
      await write(store,key,row);
      return {post:await describe(row,who,q.action==='comment'||q.action==='removeComment')};
    });
  }
  async function handler(req,res){
    res.setHeader('Cache-Control','private, no-store');
    const q=req.body||{};
    const who=req.siteViewer?.id&&req.siteActive?.()?String(req.siteViewer.id):null;
    try{
      check(actions.has(q.action));
      const mutate=!readOnly.has(q.action);
      if(mutate){
        check(who,signedOnly,401);
        throttle(who,q.action);
      }
      const {store}=await open();
      if(mutate)check((await store.get('members/'+who))?.birthDate,'Avval ro‘yxatdan o‘ting.',403);
      const result=q.action==='list'?await listing(store,who,q)
        :q.action==='publish'?await publish(store,who,q,req.siteActive,req)
        :await detail(store,who,q,req.siteActive);
      return res.json({ok:true,admin:who===adminId,...result});
    }catch(e){
      if(e instanceof FeedError)return res.status(e.code).json({error:e.message});
      return res.status(503).json({error:'Lenta hozir yuklanmadi. Qayta urinib ko‘ring.'});
    }
  }
  async function image(req,res){
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    const {id}=req.params;
    if(!validId(id))return res.sendStatus(404);
    try{
      const {store}=await open();
      const row=await published(store,id);
      const index=req.query?.n??'0';
      if(!row||typeof index!=='string'||!/[0-3]/.test(index)||index.length!==1||Number(index)>=mediaCount(row))return res.sendStatus(404);
      const value=await store.get(mediaKey(id,Number(index)));
      if(!value?.image)return res.sendStatus(404);
      return res.type('image/jpeg').send(Buffer.from(value.image,'base64'));
    }catch{return res.sendStatus(503)}
  }
  return {handler,image};
}

