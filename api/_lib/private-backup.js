import {createCipheriv,createDecipheriv,randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';

const BUCKET='vibe-user-backup-private';
const CORE=['vibe-registration-private','vibe-life-private','vibe-school-private'];
const MEDIA='vibe-direct-files-private';
const LIMIT=10*1024*1024; // maximum complete archive, including encryption overhead
const RAW_LIMIT=9*1024*1024;
const DATA_LIMIT=6*1024*1024;
const STORAGE_LIMIT=5*1024*1024; // before base64
const MAX_RECORDS=2000;
const KEEP=7;
const MAGIC=Buffer.from('VGB1');
const namePattern=/^\d{4}-\d{2}-\d{2}\.vgb$/;
const DAY=86400000;
let lastVerified=null;
export const backupReady=()=>!!lastVerified&&Date.now()-lastVerified<2*DAY;
const fail=code=>Object.assign(Error('Backup failed'),{backupCode:code});
function keyBytes(key){
  if(typeof key!=='string'||!(/^[a-f0-9]{64}$/i.test(key)))throw fail('key');
  return Buffer.from(key,'hex');
}
function dayValid(day){return typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day)}
export function sealBackup(snapshot,key,day){
  if(!dayValid(day)||snapshot?.day!==day)throw fail('date');
  const bytes=Buffer.from(JSON.stringify(snapshot));
  if(bytes.length>RAW_LIMIT)throw fail('size');
  const iv=randomBytes(12);
  const c=createCipheriv('aes-256-gcm',keyBytes(key),iv);
  c.setAAD(Buffer.from('VibeGo/backup/1/'+day));
  const box=Buffer.concat([c.update(gzipSync(bytes)),c.final()]);
  const sealed=Buffer.concat([MAGIC,iv,c.getAuthTag(),box]);
  if(sealed.length>LIMIT)throw fail('size');
  return sealed;
}
export function openBackup(sealed,key,day){
  if(!dayValid(day)||!Buffer.isBuffer(sealed)||sealed.length>LIMIT||sealed.length<33||!sealed.subarray(0,4).equals(MAGIC))throw fail('format');
  const d=createDecipheriv('aes-256-gcm',keyBytes(key),sealed.subarray(4,16));
  d.setAAD(Buffer.from('VibeGo/backup/1/'+day));
  d.setAuthTag(sealed.subarray(16,32));
  const bytes=Buffer.concat([d.update(sealed.subarray(32)),d.final()]);
  const obj=JSON.parse(gunzipSync(bytes,{maxOutputLength:RAW_LIMIT}).toString('utf8'));
  if(obj?.format!==1||obj.day!==day||!obj.tables||!Array.isArray(obj.objects)||obj.objects.length>MAX_RECORDS)throw fail('format');
  return obj;
}
function excluded(path){
  return /^(checks|pending)(\/|$)/.test(path)||
    /^(website\/(sessions|admin-google)|moderation\/activity|direct\/admin-owner)(\/|$)/.test(path);
}
function safePart(x){return typeof x==='string'&&x.length>0&&x.length<256&&x!=='.'&&x!=='..'&&!/[\/\\\u0000-\u001f]/.test(x);}
async function listTree(bucket){
  const files=[],queue=[''];
  let visited=0,size=0;
  while(queue.length){
    const path=queue.shift();
    if(++visited>MAX_RECORDS||path.split('/').length>16)throw fail('listing');
    for(let offset=0;;offset+=100){
      const {data,error}=await bucket.list(path,{limit:100,offset,sortBy:{column:'name',order:'asc'}});
      if(error||!Array.isArray(data))throw fail('listing');
      for(const row of data){
        if(!safePart(row.name))throw fail('listing');
        const name=path?path+'/'+row.name:row.name;
        if(excluded(name))continue;
        if(!row.id){queue.push(name);if(queue.length>MAX_RECORDS)throw fail('listing');continue;}
        const n=Number(row.metadata?.size);
        if(!Number.isSafeInteger(n)||n<0||n>STORAGE_LIMIT)throw fail('size');
        size+=n;if(size>STORAGE_LIMIT)throw fail('size');
        files.push({path:name,size:n});if(files.length>MAX_RECORDS)throw fail('listing');
      }
      if(data.length<100)break;
      if(offset>=MAX_RECORDS)throw fail('listing');
    }
  }
  return {files,size};
}
async function loadFiles(bucket,files,remaining){
  const objects=[];let total=0;
  for(const entry of files){
    const {data,error}=await bucket.download(entry.path);
    if(error||!data)throw fail('read');
    if(data.size>remaining-total)throw fail('size');
    const bytes=Buffer.from(await data.arrayBuffer());total+=bytes.length;
    if(total>remaining)throw fail('size');
    objects.push({path:entry.path,content:bytes.toString('base64')});
  }
  return {objects,total};
}
async function bytesFrom(bucket,path){
  const {data,error}=await bucket.download(path);
  if(error||!data||data.size>LIMIT)throw fail('download');
  return Buffer.from(await data.arrayBuffer());
}
async function dailyEntries(bucket){
  const {data,error}=await bucket.list('daily',{limit:100,sortBy:{column:'name',order:'desc'}});
  if(error||!Array.isArray(data)||data.length>=100)throw fail('index');
  const entries=data.filter(row=>namePattern.test(row.name));
  if(entries.length>KEEP+1)throw fail('retention');
  if(entries.some(row=>!Number.isSafeInteger(Number(row.metadata?.size))||Number(row.metadata.size)>LIMIT))throw fail('size');
  return entries;
}
async function prune(bucket,entries){
  const old=entries.sort((a,b)=>b.name.localeCompare(a.name)).slice(KEEP);
  if(old.length){
    const {error}=await bucket.remove(old.map(row=>'daily/'+row.name));
    if(error)throw fail('retention');
  }
}
export async function makeBackup(db,key,{day=new Date().toISOString().slice(0,10)}={}){
  keyBytes(key);if(!dayValid(day))throw fail('date');
  let {data:buckets,error}=await db.storage.listBuckets();
  if(error||!Array.isArray(buckets))throw fail('buckets');
  let target=buckets.find(b=>b.name===BUCKET);
  if(!target){
    const created=await db.storage.createBucket(BUCKET,{public:false,fileSizeLimit:LIMIT,allowedMimeTypes:['application/octet-stream']});
    if(created.error)throw fail('bucket-create');
    ({data:buckets,error}=await db.storage.listBuckets());
    if(error||!Array.isArray(buckets))throw fail('buckets');
    target=buckets.find(b=>b.name===BUCKET);
  }
  if(target?.public!==false)throw fail('private');
  const dest=db.storage.from(BUCKET),entries=await dailyEntries(dest),name=day+'.vgb',path='daily/'+name;
  if(entries.some(row=>row.name===name)){
    const existing=await bytesFrom(dest,path),obj=openBackup(existing,key,day);
    await prune(dest,entries);
    return {day,bytes:existing.length,objects:obj.objects.length,tables:Object.keys(obj.tables).length,attachments:obj.attachments};
  }
  if(entries.length>KEEP)throw fail('retention');
  const rpc=await db.rpc('vibe_backup_snapshot');
  if(rpc.error||!rpc.data||typeof rpc.data!=='object'||Array.isArray(rpc.data)||Object.keys(rpc.data).length!==23||Buffer.byteLength(JSON.stringify(rpc.data))>DATA_LIMIT)throw fail('database');
  const snapshot={format:1,day,tables:rpc.data,objects:[],attachments:'not-created'};
  let remaining=STORAGE_LIMIT;
  for(const bucketName of CORE){
    const source=buckets.find(b=>b.name===bucketName);
    if(source?.public!==false)throw fail('private-source');
    const bucket=db.storage.from(bucketName),index=await listTree(bucket);
    if(index.size>remaining||snapshot.objects.length+index.files.length>MAX_RECORDS)throw fail('size');
    const data=await loadFiles(bucket,index.files,remaining);
    remaining-=data.total;
    snapshot.objects.push(...data.objects.map(o=>({bucket:bucketName,...o})));
  }
  const media=buckets.find(b=>b.name===MEDIA);
  if(media){
    if(media.public!==false)throw fail('private-source');
    const bucket=db.storage.from(MEDIA);
    try{
      const index=await listTree(bucket);
      if(index.size>remaining||snapshot.objects.length+index.files.length>MAX_RECORDS)throw fail('size');
      const data=await loadFiles(bucket,index.files,remaining);
      const old=snapshot.objects.length;
      snapshot.objects.push(...data.objects.map(o=>({bucket:MEDIA,...o})));
      if(Buffer.byteLength(JSON.stringify(snapshot))>RAW_LIMIT){snapshot.objects.length=old;throw fail('size');}
      snapshot.attachments='included';
    }catch(error){if(error.backupCode!=='size')throw error;snapshot.attachments='excluded-size-limit';}
  }
  const encrypted=sealBackup(snapshot,key,day);
  const upload=await dest.upload(path,encrypted,{contentType:'application/octet-stream',cacheControl:'0',upsert:false});
  if(upload.error)throw fail('upload');
  // Download and cryptographically validate the persisted encrypted artifact
  // before ever pruning a previous good recovery point.
  const readback=await bytesFrom(dest,path);
  if(!timingSafeEqual(createHash('sha256').update(encrypted).digest(),createHash('sha256').update(readback).digest()))throw fail('integrity');
  openBackup(readback,key,day);
  await prune(dest,await dailyEntries(dest));
  return {day,bytes:encrypted.length,objects:snapshot.objects.length,tables:Object.keys(snapshot.tables).length,attachments:snapshot.attachments};
}
export function startPrivateBackups(){
  const key=process.env.VIBE_BACKUP_KEY;
  if(!key||process.env.VIBE_BACKUP_ENABLED!=='true')return;
  let running=false,today='',attempts=0;
  const tick=async()=>{
    if(running)return;
    const day=new Date().toISOString().slice(0,10);
    if(day!==today){today=day;attempts=0;}
    if(attempts>=2||lastVerified&&new Date(lastVerified).toISOString().slice(0,10)===day)return;
    attempts++;running=true;
    try{
      const url=(process.env.SUPABASE_URL||'').trim().replace(/\/rest\/v1\/?$/i,'').replace(/\/+$/,'');
      const secret=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
      if(!url||!secret)throw fail('config');
      const {createClient}=await import('@supabase/supabase-js');
      const db=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(30000)})}});
      const info=await makeBackup(db,key,{day});
      lastVerified=Date.now();
      console.log('[Backup] verified',info.day,'bytes',info.bytes,'tables',info.tables,'objects',info.objects,'attachments',info.attachments);
    }catch(error){console.warn('[Backup] not verified',error?.backupCode||'storage-or-database');}
    finally{running=false;}
  };
  setTimeout(tick,12000).unref();
  setInterval(tick,6*60*60*1000).unref();
}
