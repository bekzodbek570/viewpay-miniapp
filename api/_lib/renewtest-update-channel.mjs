/** Separate owner-only update channel for the NEW test package.
 * Original native-update-channel.mjs, original prefix and manifests are untouched.
 * Never publish/write objects, generate presigned URLs, or provision storage here. */
import {createHash} from 'node:crypto';
import {createRateGuard} from './request-security.js';

export const RENEWTEST_PACKAGE='uz.vibego.nativepreview.renewtest';
export const RENEWTEST_SIGNER='999990ae021b256bfd8105570c505ff2677e27577fbf949b9432a71c9df28794';
export const RENEWTEST_DOWNLOAD='https://vibego.uz/api/native/renewtest-update-download';
export const RENEWTEST_PREFIX='native-releases/renewtest-owner-preview/v1/';
export const RENEWTEST_MAX=64*1024*1024;
const JSON_MAX=8192;
const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const code=v=>Number.isSafeInteger(v)&&v>0&&v<=2147483647;
const bucketOk=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{2,62}$/.test(v);
const validName=name=>name==='manifest.json'||/^[1-9][0-9]{0,9}-[a-f0-9]{64}\.apk$/.test(name);
function keyName(name){if(!validName(name))throw Error('invalid test-release name');return RENEWTEST_PREFIX+name;}
function mime(type,name){
 if(typeof type!=='string')return false;
 const v=type.split(';')[0].trim().toLowerCase();
 return name==='manifest.json'?['application/json','application/octet-stream'].includes(v):['application/vnd.android.package-archive','application/octet-stream'].includes(v);
}
function objectLength(r,max,expected){
 const n=r?.ContentLength;
 if(!Number.isSafeInteger(n)||n<1||n>max||expected!=null&&n!==expected||r.ContentEncoding&&r.ContentEncoding!=='identity')throw Error('invalid test object length');
 return n;
}
async function bytesOf(body,n){
 if(!body||typeof body[Symbol.asyncIterator]!=='function'||!Number.isSafeInteger(n)||n<1||n>RENEWTEST_MAX)throw Error('invalid test object body');
 const buf=Buffer.alloc(n);let offset=0;
 for await(const chunk of body){const b=Buffer.from(chunk);if(offset+b.length>n)throw Error('oversized test object');b.copy(buf,offset);offset+=b.length;}
 if(offset!==n)throw Error('truncated test object');
 return buf;
}
/** Uses existing private Railway Films bucket, but a disjoint immutable APK namespace.
 * Anonymous HEAD must prove manifest and APK inaccessible before any owner response. */
export function createRenewtestS3Store({bucket,send,anonymousProbe}){
 if(!bucketOk(bucket)||typeof send!=='function'||typeof anonymousProbe!=='function')throw Error('private S3 config missing');
 const params=name=>({Bucket:bucket,Key:keyName(name)});
 return {
  async verifyPrivate(){await anonymousProbe('manifest.json',keyName('manifest.json'));},
  async info(name){
   if(name==='manifest.json')throw Error('not APK');
   const p=params(name);
   await anonymousProbe(name,p.Key);
   const r=await send('HeadObjectCommand',p);
   if(!mime(r?.ContentType,name))throw Error('invalid test object type');
   return objectLength(r,RENEWTEST_MAX);
  },
  async read(name,max,expected){
   const limit=name==='manifest.json'?JSON_MAX:RENEWTEST_MAX;
   if(!Number.isSafeInteger(max)||max<1||max>limit)throw Error('bad read limit');
   const r=await send('GetObjectCommand',params(name));
   try{
    if(!mime(r?.ContentType,name))throw Error('invalid test object type');
    const n=objectLength(r,max,expected);
    return await bytesOf(r.Body,n);
   }finally{r?.Body?.destroy?.();}
  },
 };
}
async function defaultStore(env){
 // Same existing approved storage configuration; there is NO new bucket or
 // caller-selectable endpoint/key. This channel will not fall back to other storage.
 const bucket=env.VIBEGO_NATIVE_UPDATE_BUCKET;
 if(env.VIBEGO_NATIVE_UPDATE_BACKEND!=='s3'||!bucketOk(bucket)||bucket!==env.FILMS_S3_BUCKET||!env.FILMS_S3_ACCESS_KEY_ID||!env.FILMS_S3_SECRET_ACCESS_KEY)throw Error('private test storage config missing');
 const endpoint=new URL(env.FILMS_S3_ENDPOINT||'');
 if(endpoint.protocol!=='https:'||endpoint.hostname!=='t3.storageapi.dev'||endpoint.pathname!=='/'||endpoint.port||endpoint.username||endpoint.password||endpoint.search||endpoint.hash)throw Error('invalid private storage endpoint');
 const SDK=await import('@aws-sdk/client-s3');
 const s3=new SDK.S3Client({endpoint:endpoint.origin,region:env.FILMS_S3_REGION||'auto',credentials:{accessKeyId:env.FILMS_S3_ACCESS_KEY_ID,secretAccessKey:env.FILMS_S3_SECRET_ACCESS_KEY},requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED'});
 const send=(command,params)=>s3.send(new SDK[command](params),{abortSignal:AbortSignal.timeout(30000)});
 const anonymousProbe=async(_name,key)=>{
  const result=await fetch('https://'+bucket+'.'+endpoint.hostname+'/'+key,{method:'HEAD',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)});
  if(result.status!==401&&result.status!==403)throw Error('anonymous access not proven denied');
 };
 return createRenewtestS3Store({bucket,send,anonymousProbe});
}
function manifest(raw){
 if(!raw||raw.length<1||raw.length>JSON_MAX)throw Error('invalid manifest length');
 const j=JSON.parse(raw.toString('utf8'));
 if(j?.available===false)return null;
 if(j?.available!==true||j.packageName!==RENEWTEST_PACKAGE||j.signerSha256!==RENEWTEST_SIGNER||!code(j.versionCode)||
  typeof j.versionName!=='string'||!/^[A-Za-z0-9._-]{1,70}$/.test(j.versionName)||!Number.isSafeInteger(j.sizeBytes)||j.sizeBytes<1||j.sizeBytes>RENEWTEST_MAX||!sha(j.sha256))throw Error('invalid test release manifest');
 return {packageName:RENEWTEST_PACKAGE,signerSha256:RENEWTEST_SIGNER,versionCode:j.versionCode,versionName:j.versionName,sizeBytes:j.sizeBytes,sha256:j.sha256};
}
/** Reuse existing verified owner authority. No separate caller-supplied ID, no
 * administrator role grant, and no expansion of the original allowlist. */
export async function renewtestOwnerAllowed(active,env,ownerGate){
 if(active?.native!==true||active.provider!=='google'||!active.user?.id)return false;
 const configured=env.VIBEGO_NATIVE_UPDATE_OWNER_ID;
 if(typeof configured==='string'&&configured&&String(active.user.id)!==configured)return false;
 if(env.VIBEGO_NATIVE_UPDATE_OWNER_MODE==='explicit-account')return typeof configured==='string'&&configured.length>0;
 if(env.VIBEGO_NATIVE_UPDATE_OWNER_MODE==='verified-google')return typeof ownerGate==='function'&&(await ownerGate(active.user.id))===true;
 return false;
}
export function createRenewtestUpdateChannel({
 env=process.env,identityGate,ownerGate,storeFactory=()=>defaultStore(env),
 checkRate=createRateGuard({perKey:20,global:20}),downloadRate=createRateGuard({perKey:3,global:3}),
}={}){
 let inFlight=false;
 return async function handler(req,res,active,action,sessionActive){
  res.set('Cache-Control','private, no-store');res.set('X-Content-Type-Options','nosniff');
  const fail=status=>res.status(status).json({ok:false,error:'Sinov yangilanish kanali hozir faol emas.'});
  const downloading=action==='renewtest-update-download';
  if(env.VIBEGO_RENEWTEST_UPDATE_ENABLED!=='true')return fail(503);
  if(!active?.native||!active.user?.id||active.provider!=='google')return fail(403);
  if(!['renewtest-update','renewtest-update-download'].includes(action)||req.body?.packageName!==RENEWTEST_PACKAGE||!code(req.body?.versionCode)||downloading&&!sha(req.body?.sha256))return fail(400);
  if(typeof sessionActive!=='function')return fail(403);
  let acquired=false,released=false,workDone=false,socketEnded=false,releaseOnSocket=false;
  const unlock=()=>{if(acquired&&!released){released=true;inFlight=false;}};
  const gone=()=>socketEnded||res.destroyed===true||res.closed===true||res.writableFinished===true;
  const end=()=>{socketEnded=true;if(workDone)unlock();};
  if(downloading&&typeof res.once==='function'){res.once('finish',end);res.once('close',end);}
  const current=async()=>{
   if(env.VIBEGO_RENEWTEST_UPDATE_ENABLED!=='true'||env.VIBEGO_RENEWTEST_UPDATE_RELEASE_ENABLED!=='true'||!await renewtestOwnerAllowed(active,env,ownerGate))return false;
   return await sessionActive()===true;
  };
  try{
   if(downloading&&gone())return;
   if(!await renewtestOwnerAllowed(active,env,ownerGate))return fail(403);
   if(!await sessionActive())return fail(401);
   if(active.identityRequired===true&&(!identityGate||(await identityGate(active.user.id))?.verified!==true))return fail(403);
   if(!(downloading?downloadRate:checkRate)(String(active.user.id)))return fail(429);
   if(downloading){if(gone())return;if(inFlight)return fail(429);inFlight=true;acquired=true;}
   if(env.VIBEGO_RENEWTEST_UPDATE_RELEASE_ENABLED==='false')return downloading?fail(404):res.json({ok:true,available:false});
   if(env.VIBEGO_RENEWTEST_UPDATE_RELEASE_ENABLED!=='true'||env.VIBEGO_NATIVE_UPDATE_BACKEND!=='s3'||!bucketOk(env.VIBEGO_NATIVE_UPDATE_BUCKET)||env.VIBEGO_NATIVE_UPDATE_BUCKET!==env.FILMS_S3_BUCKET)return fail(503);
   const store=await storeFactory();
   await store.verifyPrivate();
   const release=manifest(await store.read('manifest.json',JSON_MAX));
   if(!await current())return fail(401);
   if(!downloading&&(!release||req.body.versionCode>=release.versionCode))return res.json({ok:true,available:false});
   if(!release)return fail(404);
   if(downloading&&(req.body.versionCode!==release.versionCode||req.body.sha256!==release.sha256))return fail(409);
   if(downloading&&gone())return;
   const name=release.versionCode+'-'+release.sha256+'.apk';
   if(await store.info(name)!==release.sizeBytes)throw Error('test release size mismatch');
   if(!downloading){if(!await current())return fail(401);return res.json({ok:true,available:true,...release,downloadUrl:RENEWTEST_DOWNLOAD});}
   const bytes=await store.read(name,RENEWTEST_MAX,release.sizeBytes);
   if(bytes.length!==release.sizeBytes||createHash('sha256').update(bytes).digest('hex')!==release.sha256)throw Error('test release checksum mismatch');
   if(!await current())return fail(401);
   if(gone()||res.writableEnded===true)return;
   res.set('Cache-Control','private, no-store, no-transform');res.set('Content-Encoding','identity');
   res.set('Content-Type','application/vnd.android.package-archive');res.set('Content-Length',String(bytes.length));res.set('Content-Disposition','attachment; filename="VibeGo-Test.apk"');
   if(typeof res.once==='function')releaseOnSocket=true;
   return res.send(bytes);
  }catch{releaseOnSocket=false;if(!gone()&&!res.headersSent)return fail(503);}
  finally{workDone=true;if(downloading&&(!releaseOnSocket||gone()))unlock();}
 };
}
