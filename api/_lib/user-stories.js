import {randomBytes} from 'node:crypto';
import {prepareRegistration} from '../profile.js';

const ROOT='website/user-stories/', TTL=48*60*60*1000, MAX=3*1024*1024;
const ADMIN='8728511614', BUCKET='vibe-user-stories-private';
const idPattern=/^u_[a-f0-9]{32}$/;
const types=new Map([['image/jpeg','jpg'],['image/png','png'],['image/webp','webp'],['video/mp4','mp4'],['video/webm','webm']]);
const err=(code,message)=>Object.assign(Error(message),{storyStatus:code});
const need=(ok,code,message)=>{if(!ok)throw err(code,message)};
export const isUserStory=id=>typeof id==='string'&&idPattern.test(id);
// Opt-in transport representation, not an authorization boundary. Handler
// must authenticate before invoking this. Existing web clients remain strict.
export async function storyListForClient(userStories,user,body){
  if(body?.nativeStorySnapshot===1)return userStories.listSnapshot(user);
  return {stories:await userStories.list(user)};
}
export function storyListResponse(legacy,personal,legacyUnavailable,personalUnavailable,body,mediaUnavailable){
  const data={stories:[...legacy,...personal].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)),legacyUnavailable,personalUnavailable};
  if(body?.nativeStorySnapshot===1)data.mediaUnavailable=mediaUnavailable===true;
  return data;
}

const cleanText=(v,n)=>String(v||'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,n);

export function decodeStoryMedia(body){
  const mime=String(body.mime_type||'').split(';')[0].trim().toLowerCase(), encoded=body.base64;
  need(types.has(mime),400,'Faqat JPG, PNG, WebP, MP4 yoki WebM yuklang.');
  need(typeof encoded==='string'&&encoded.length>0&&encoded.length<=4*Math.ceil(MAX/3),413,'Fayl 3 MB dan kichik bo‘lishi kerak.');
  const bytes=Buffer.from(encoded,'base64');
  need(bytes.length>=12&&bytes.length<=MAX&&bytes.toString('base64')===encoded,400,'Media fayl noto‘g‘ri.');
  const valid=mime==='image/jpeg'?bytes[0]===255&&bytes[1]===216&&bytes.at(-2)===255&&bytes.at(-1)===217:
    mime==='image/png'?bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')):
    mime==='image/webp'?bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP':
    mime==='video/mp4'?bytes.toString('ascii',4,8)==='ftyp':bytes.subarray(0,4).equals(Buffer.from('1a45dfa3','hex'));
  need(valid,400,'Media fayl turi tasdiqlanmadi.');
  return {bytes,mime,ext:types.get(mime)};
}

// A separate typed, private registry supports both website and Telegram IDs
// without changing legacy SQL column types or leaking login identifiers.
export function createUserStories({open=prepareRegistration,storage,now=Date.now,adminId=ADMIN}={}){
  let bucketPromise,queue=Promise.resolve(),lastOrphanSweep=0;
  const limits=new Map();
  function limit(user){
    const t=now();for(const [id,r] of limits)if(r.until<=t)limits.delete(id);
    need(limits.size<5000||limits.has(user.id),429,'Biroz kutib qayta urinib ko‘ring.');
    const r=limits.get(user.id)||{until:t+60000,count:0};
    need(++r.count<=6,429,'Biroz kutib qayta urinib ko‘ring.');limits.set(user.id,r);
  }
  const lock=fn=>{const work=queue.catch(()=>{}).then(fn);queue=work;return work};
  async function connect(){
    const service=storage();
    const lookup=async()=>{const {data,error}=await service.listBuckets();if(error)throw error;return data.find(b=>b.name===BUCKET)};
    let known=await lookup();
    if(!known){
      const {error:e}=await service.createBucket(BUCKET,{public:false,fileSizeLimit:MAX,allowedMimeTypes:[...types.keys()]});
      if(e&&!/already exists|duplicate/i.test(e.message||''))throw e;
      known=await lookup();
    }
    if(known?.public!==false)throw Error('Private story bucket required');
    return service.from(BUCKET);
  }
  const bucket=()=>bucketPromise??=connect().catch(e=>{bucketPromise=null;throw e});
  const path=id=>ROOT+'records/'+id;
  const indexKey=ROOT+'index';
  const index=async store=>await store.get(indexKey)||{rows:[]};
  async function save(store,key,value){
    need(Buffer.byteLength(JSON.stringify(value))<380*1024,409,'Hikoya uchun joy to‘ldi.');
    if(!await store.put(key,value,true))throw Error('Story record write failed');
  }
  async function eraseMedia(keys){
    if(!keys.length)return;
    const {error}=await (await bucket()).remove(keys);if(error)throw error;
  }
  async function sweepOrphans(idx){
    // Only the private bucket created for this feature is touched. A crash
    // between upload and index commit cannot leave an object forever.
    if(!bucketPromise||now()-lastOrphanSweep<60*60*1000)return;
    lastOrphanSweep=now();
    try{
      const b=await bucket();if(typeof b.list!=='function')return;
      const {data,error}=await b.list('',{limit:100,sortBy:{column:'created_at',order:'asc'}});if(error)throw error;
      const keep=new Set(idx.rows.map(r=>r.media)),cutoff=now()-TTL;
      const remove=(data||[]).filter(r=>/^u_[a-f0-9]{32}\.(?:jpg|png|webp|mp4|webm)$/.test(r.name)&&!keep.has(r.name)&&Date.parse(r.created_at)<cutoff).map(r=>r.name);
      if(remove.length)await eraseMedia(remove);
    }catch{lastOrphanSweep=0}
  }
  async function cleanup(store,idx){
    // Remove private objects and metadata, then the index. A failure is left
    // retryable, and expired records are never returned even during cleanup.
    const expired=idx.rows.filter(r=>r.expires<=now());if(!expired.length)return idx;
    await eraseMedia(expired.map(r=>r.media));
    await Promise.all(expired.map(r=>store.remove(path(r.id))));
    idx={rows:idx.rows.filter(r=>r.expires>now())};await save(store,indexKey,idx);return idx;
  }
  const actor=user=>({telegram_id:user.id,display_name:cleanText(user.name,100)||'Foydalanuvchi',username:user.username?cleanText(user.username,80):null});
  const own=(r,user)=>r.owner===user.id;
  function publicRow(r,user,url){return {id:r.id,title:r.name,content:r.content||null,media_type:r.mime.startsWith('video/')?'video':'image',media_url:url,link_url:null,created_at:new Date(r.created).toISOString(),expires_at:new Date(r.expires).toISOString(),mine:own(r,user),likes:r.likes||0,liked:r.voted?.includes(user.id)||false,viewed:r.seen?.includes(user.id)||false};}
  async function signed(r){
    const ttl=Math.max(1,Math.min(300,Math.floor((r.expires-now())/1000)));
    const {data,error}=await (await bucket()).createSignedUrl(r.media,ttl);
    if(error)throw error;return data.signedUrl;
  }
  async function listSnapshot(user){return lock(async()=>{
    const {store}=await open();let idx=await index(store);
    if(idx.rows.some(r=>r.expires<=now())){try{idx=await cleanup(store,idx)}catch(e){console.warn('Story cleanup pending:')}}
    await sweepOrphans(idx);
    const rows=idx.rows.filter(r=>r.expires>now());
    // A single signing failure is not deletion of this or other stories.
    // Only return currently indexed, non-expired metadata; never raw paths
    // or old signed URLs. Clients can show a retry placeholder.
    const entries=await Promise.all(rows.map(async r=>{
      try{
        const url=await signed(r);
        if(typeof url!=='string'||!url.startsWith('https://'))throw Error('Story signing failed');
        return publicRow(r,user,url);
      }catch{return {...publicRow(r,user,null),mediaUnavailable:true}}
    }));
    const stories=entries.filter((_,i)=>rows[i].expires>now());
    return {stories,mediaUnavailable:stories.some(r=>r.mediaUnavailable===true)};
  })}
  async function list(user){const snapshot=await listSnapshot(user);if(snapshot.mediaUnavailable)throw Error('Story media unavailable');return snapshot.stories}
  async function publish(user,body,active=()=>true){
    need(active(),401,'Saytga qayta kiring.');limit(user);
    const media=decodeStoryMedia(body),content=cleanText(body.content,3000);
    return lock(async()=>{
      const {store}=await open(),profile=await store.get('members/'+user.id);
      need(profile?.birthDate||user.id===adminId,403,'Avval profildan ro‘yxatdan o‘ting.');
      const idx=await cleanup(store,await index(store));
      await sweepOrphans(idx);
      const nonce=body.nonce;
      if(typeof nonce==='string'&&/^[a-f0-9]{24,64}$/.test(nonce)){
        const duplicate=idx.rows.find(r=>own(r,user)&&r.nonce===nonce);
        if(duplicate)return {story:publicRow(duplicate,user,await signed(duplicate))};
      }
      need(idx.rows.length<50,429,'Hikoyalar uchun joy to‘ldi. Keyinroq urinib ko‘ring.');
      need(idx.rows.filter(r=>own(r,user)).length<3,429,'Bir vaqtda 3 tagacha hikoya joylash mumkin.');
      const id='u_'+randomBytes(16).toString('hex'),created=now();
      const row={id,owner:user.id,name:cleanText([profile?.first,profile?.last].filter(Boolean).join(' ')||user.name,100)||'Foydalanuvchi',content,mime:media.mime,media:id+'.'+media.ext,created,expires:created+TTL,likes:0,voted:[],seen:[],nonce:typeof nonce==='string'&&/^[a-f0-9]{24,64}$/.test(nonce)?nonce:null};
      need(active(),401,'Saytga qayta kiring.');
      const b=await bucket(), {error}=await b.upload(row.media,media.bytes,{contentType:media.mime,upsert:false,cacheControl:'0'});
      if(error)throw error;
      try{
        need(active(),401,'Saytga qayta kiring.');
        await save(store,path(id),{views:[],likes:[],comments:[]});
        idx.rows.unshift(row);await save(store,indexKey,idx);
      }catch(e){
        // If writing the index timed out after actually succeeding, retain
        // the media and allow the same authenticated nonce to recover it.
        try{if(!(await index(store)).rows.some(r=>r.id===id)){await eraseMedia([row.media]);await store.remove(path(id));}}catch{}
        throw e;
      }
      return {story:publicRow(row,user,await signed(row))};
    });
  }
  async function interact(user,action,body,active=()=>true){return lock(async()=>{
    need(active(),401,'Saytga qayta kiring.');
    const id=body.story_id,{store}=await open(),idx=await index(store);
    const r=idx.rows.find(row=>row.id===id&&row.expires>now());need(r,404,'Hikoya tugagan yoki o‘chirilgan.');
    const admin=user.id===adminId;
    if(action==='delete'){
      need(own(r,user)||admin,403,'Faqat o‘z hikoyangizni o‘chira olasiz.');
      // Make inaccessible first; never remove a different user's media.
      need(active(),401,'Saytga qayta kiring.');await eraseMedia([r.media]);await store.remove(path(id));
      idx.rows=idx.rows.filter(row=>row.id!==id);await save(store,indexKey,idx);return {ok:true};
    }
    const detail=await store.get(path(id))||{views:[],likes:[],comments:[]};
    if(action==='admin_details'){
      need(admin,403,'Faqat admin ko‘ra oladi.');return detail;
    }
    if(action==='view'){
      if(!r.seen.includes(user.id)&&detail.views.length<80){r.seen.push(user.id);detail.views.push({...actor(user),created_at:new Date(now()).toISOString()});}
    }else if(action==='like'){
      const exists=r.voted.includes(user.id);
      if(exists){r.voted=r.voted.filter(x=>x!==user.id);detail.likes=detail.likes.filter(x=>x.telegram_id!==user.id);}
      else{need(detail.likes.length<80,429,'Hozircha boshqa reaksiya qo‘shib bo‘lmaydi.');r.voted.push(user.id);detail.likes.push({...actor(user),created_at:new Date(now()).toISOString()});}
      r.likes=r.voted.length;
    }else if(action==='comment'){
      const content=cleanText(body.content,1000);need(content,400,'Izoh yozing.');
      need(detail.comments.length<80,429,'Hozircha boshqa izoh qo‘shib bo‘lmaydi.');
      detail.comments.push({...actor(user),id:randomBytes(12).toString('hex'),content,created_at:new Date(now()).toISOString()});
    }else throw err(400,'Noma’lum amal.');
    need(active(),401,'Saytga qayta kiring.');await save(store,path(id),detail);
    await save(store,indexKey,idx);
    return action==='like'?{liked:r.voted.includes(user.id),likes:r.likes}:{ok:true};
  })}
  const legacyPath=id=>ROOT+'legacy/'+String(id);
  function validLegacy(id){need(Number.isSafeInteger(id)&&id>0,400,'Hikoya ID noto‘g‘ri.')}
  async function legacyDetails(id){validLegacy(id);const {store}=await open();return await store.get(legacyPath(id))||{views:[],likes:[],comments:[]};}
  async function legacyRemove(ids){if(!ids.length)return;return lock(async()=>{const {store}=await open();await Promise.all(ids.map(async id=>{validLegacy(id);if(await store.get(legacyPath(id)))await store.remove(legacyPath(id))}))})}
  async function legacyInteract(user,action,body,expires,active=()=>true){return lock(async()=>{
    need(active(),401,'Saytga qayta kiring.');
    const id=Number(body.story_id);validLegacy(id);need(expires>now(),404,'Hikoya tugagan yoki o‘chirilgan.');
    const {store}=await open(),key=legacyPath(id),d=await store.get(key)||{views:[],likes:[],comments:[]};
    const me=actor(user),date=new Date(now()).toISOString();
    if(action==='view'){
      if(!d.views.some(v=>v.telegram_id===user.id)&&d.views.length<80)d.views.push({...me,created_at:date});
    }else if(action==='like'){
      if(d.likes.some(v=>v.telegram_id===user.id))d.likes=d.likes.filter(v=>v.telegram_id!==user.id);
      else{need(d.likes.length<80,429,'Hozircha boshqa reaksiya qo‘shib bo‘lmaydi.');d.likes.push({...me,created_at:date});}
    }else if(action==='comment'){
      const content=cleanText(body.content,1000);need(content,400,'Izoh yozing.');need(d.comments.length<80,429,'Hozircha boshqa izoh qo‘shib bo‘lmaydi.');
      d.comments.push({...me,id:randomBytes(12).toString('hex'),content,created_at:date});
    }else throw err(400,'Noma’lum amal.');
    need(active(),401,'Saytga qayta kiring.');await save(store,key,d);return {ok:true,liked:d.likes.some(v=>v.telegram_id===user.id),likes:d.likes.length};
  })}
  return {list,listSnapshot,publish,interact,legacyDetails,legacyRemove,legacyInteract};
}
