/** Private release channel draft; invoke AFTER existing native auth/session/blocked checks. No object writes. */
import {createHash} from 'node:crypto';
export const PACKAGE='uz.vibego.nativepreview.didittest';
export const SIGNER='d85470d525545c64c3e0aa3f8d9f91bd2d54299def4eb0147fd74aeb31cea6de';
export const DOWNLOAD='https://vibego.uz/api/native/update-download';
export const PREFIX='native-releases/owner-preview/v1/';
export const MAX=64*1024*1024;
// Existing verified Google-owner grant. No caller-supplied ID/email is accepted.
export function createVerifiedGoogleOwnerGate({open,env=process.env}={}){
 return async owner=>{
  const expected=String(env.VIBE_ADMIN_GOOGLE_EMAIL||'').trim().toLowerCase();
  if(!expected||!owner||typeof open!=='function')return false;
  const {store}=await open();
  const marker=await store.get('direct/admin-owner/'+createHash('sha256').update(String(owner)).digest('hex'));
  return marker?.emailHash===createHash('sha256').update(expected).digest('hex');
 };
}
const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const code=v=>Number.isSafeInteger(v)&&v>0&&v<=2147483647;
const bucketOk=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{2,62}$/.test(v);
const validName=name=>name==='manifest.json'||/^[1-9][0-9]{0,9}-[a-f0-9]{64}\.apk$/.test(name);
const keyName=name=>{if(!validName(name))throw Error('invalid release name');return PREFIX+name;};
const allowedMime=v=>!v||['application/vnd.android.package-archive','application/octet-stream'].includes(v.split(';')[0].trim());
function normalizeSupabase(value){
 const normalized=(value||'').trim().replace(/\/rest\/v1\/?$/i,'').replace(/\/+$/,'');
 const u=new URL(normalized);
 if(u.protocol!=='https:'||u.port||u.username||u.password||u.search||u.hash||u.pathname!=='/'||!(/^[a-z0-9-]+\.supabase\.co$/.test(u.hostname)))throw Error('invalid storage origin');
 return u.origin+'/storage/v1';
}
/** Read each chunk into a single bounded buffer; never use unbounded response.blob/arrayBuffer. */
async function bounded(body,max,expected){
 if(!body||typeof body[Symbol.asyncIterator]!=='function'||!Number.isSafeInteger(max)||max<1||max>MAX)throw Error('bad object body');
 if(expected!=null&&(!Number.isSafeInteger(expected)||expected<1||expected>max))throw Error('invalid object length');
 const output=Buffer.alloc(expected??max);let n=0;
 for await(const raw of body){
  const b=Buffer.from(raw);if(n+b.length>output.length)throw Error('oversize object');
  b.copy(output,n);n+=b.length;
 }
 if(n===0||expected!=null&&n!==expected)throw Error('short object');
 return output.subarray(0,n);
}
function decodeJson(bytes){return JSON.parse(bytes.toString('utf8'));}
function responseLength(res,max,expected){
 const header=res.headers.get('content-length');
 if(header!=null&&(!/^\d+$/.test(header)||Number(header)<1||Number(header)>max||expected!=null&&Number(header)!==expected))throw Error('object length mismatch');
 const encoding=res.headers.get('content-encoding');
 if(encoding&&encoding!=='identity')throw Error('encoded object');
}
export function createSupabaseReleaseStore({env=process.env,fetchImpl=fetch}={}){
 const base=normalizeSupabase(env.SUPABASE_URL),bucket=env.VIBEGO_NATIVE_UPDATE_BUCKET;
 const key=(env.SUPABASE_SECRET_KEY||env.SUPABASE_SERVICE_KEY||env.SUPABASE_SERVICE_ROLE_KEY||'').trim();
 if(!bucketOk(bucket)||!key)throw Error('private storage config missing');
 const get=async(route,max,expected)=>{
  // SDK Storage API's GET object and object/info routes, server credentials only; never create a signed/public URL.
  const response=await fetchImpl(base+route,{method:'GET',headers:{apikey:key,Authorization:'Bearer '+key,'Accept-Encoding':'identity'},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000)});
  try{if(response.status!==200)throw Error('object unavailable');responseLength(response,max,expected);return await bounded(response.body,max,expected);}
  finally{try{await response.body?.cancel()}catch{}}
 };
 const obj=name=>'/'+bucket+'/'+keyName(name);
 return {
  async verifyPrivate(){
   const data=decodeJson(await get('/bucket/'+bucket,8192));
   if(data?.public!==false||data.id!==bucket)throw Error('private bucket required');
  },
  async info(name){
   const data=decodeJson(await get('/object/info'+obj(name),8192));
   if(!Number.isSafeInteger(data?.size)||data.size<1||data.size>MAX||data.bucket_id!==bucket||!allowedMime(data.content_type)||data.content_encoding&&data.content_encoding!=='identity')throw Error('invalid object metadata');
   return data.size;
  },
  read(name,max,expected){return get('/object'+obj(name),max,expected);}
 };
}
/** Optional adapter: same existing FILMS S3 credentials ONLY with explicitly approved bucket; fail closed if privacy cannot be verified. */
async function defaultS3Store(env){
 const bucket=env.VIBEGO_NATIVE_UPDATE_BUCKET;
 if(!bucketOk(bucket)||bucket!==env.FILMS_S3_BUCKET||!env.FILMS_S3_ACCESS_KEY_ID||!env.FILMS_S3_SECRET_ACCESS_KEY)throw Error('private S3 config missing');
 const endpoint=new URL(env.FILMS_S3_ENDPOINT||'');
 if(endpoint.protocol!=='https:'||endpoint.hostname!=='t3.storageapi.dev'||endpoint.pathname!=='/'||endpoint.port||endpoint.username||endpoint.password||endpoint.search||endpoint.hash)throw Error('invalid S3 origin');
 const SDK=await import('@aws-sdk/client-s3');
 const s3=new SDK.S3Client({endpoint:endpoint.origin,region:env.FILMS_S3_REGION||'auto',credentials:{accessKeyId:env.FILMS_S3_ACCESS_KEY_ID,secretAccessKey:env.FILMS_S3_SECRET_ACCESS_KEY},requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED'});
 const send=(command,params)=>s3.send(new SDK[command](params),{abortSignal:AbortSignal.timeout(30000)});
 // Railway's S3-compatible buckets are private by design. Verify the *actual*
 // anonymous object path without a credential or redirect, not AWS-only API support.
 const anonymousProbe=async(name)=>{
  const url='https://'+bucket+'.'+endpoint.hostname+'/'+keyName(name);
  const result=await fetch(url,{method:'HEAD',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)});
  if(result.status!==401&&result.status!==403)throw Error('anonymous object access not proven denied');
 };
 return createS3ReleaseStore({bucket,send,anonymousProbe});
}
export function createS3ReleaseStore({bucket,send,anonymousProbe}){
 if(!bucketOk(bucket)||typeof send!=='function')throw Error('private S3 config missing');
 const params=name=>({Bucket:bucket,Key:keyName(name)});
 const validate=(r)=>{if(!Number.isSafeInteger(r?.ContentLength)||r.ContentLength<1||r.ContentLength>MAX||r.ContentEncoding&&r.ContentEncoding!=='identity')throw Error('invalid S3 length');return r.ContentLength;};
 return {
  async verifyPrivate(){
   if(typeof anonymousProbe==='function'){await anonymousProbe('manifest.json');return;}
   const b=await send('GetPublicAccessBlockCommand',{Bucket:bucket}),cfg=b?.PublicAccessBlockConfiguration;
   if(!['BlockPublicAcls','IgnorePublicAcls','BlockPublicPolicy','RestrictPublicBuckets'].every(v=>cfg?.[v]===true))throw Error('S3 public access block required');
   try{const p=await send('GetBucketPolicyStatusCommand',{Bucket:bucket});if(p?.PolicyStatus?.IsPublic!==false)throw Error('public S3 policy');}
   catch(e){if(e?.name!=='NoSuchBucketPolicy')throw e;}
  },
  async info(name){if(typeof anonymousProbe==='function')await anonymousProbe(name);const r=await send('HeadObjectCommand',params(name));if(!allowedMime(r.ContentType))throw Error('invalid S3 type');return validate(r);},
  async read(name,max,expected){const r=await send('GetObjectCommand',params(name));try{
   const n=validate(r);if(n>max||expected!=null&&n!==expected)throw Error('S3 object length');
   return await bounded(r.Body,max,expected??n);
  }finally{r?.Body?.destroy?.();}}
 };
}
function decodeManifest(j){
 if(j?.available===false)return null;
 if(j?.available!==true||j.packageName!==PACKAGE||j.signerSha256!==SIGNER||!code(j.versionCode)||
    typeof j.versionName!=='string'||!/^[A-Za-z0-9._-]{1,70}$/.test(j.versionName)||!Number.isSafeInteger(j.sizeBytes)||j.sizeBytes<1||j.sizeBytes>MAX||!sha(j.sha256))throw Error('manifest invalid');
 return {packageName:PACKAGE,signerSha256:SIGNER,versionCode:j.versionCode,versionName:j.versionName,sizeBytes:j.sizeBytes,sha256:j.sha256};
}
export function createNativeUpdateChannel({env=process.env,identityGate,ownerGate,storeFactory}={}){
 let inFlight=false;
 return async function handler(req,res,active,action,sessionActive=async()=>true){
  res.set('Cache-Control','private, no-store');res.set('X-Content-Type-Options','nosniff');
  const fail=(status)=>res.status(status).json({ok:false,error:'Yangilanish kanali hozir faol emas.'});
  const owner=env.VIBEGO_NATIVE_UPDATE_OWNER_ID,backend=env.VIBEGO_NATIVE_UPDATE_BACKEND;
  const useVerifiedGoogle=env.VIBEGO_NATIVE_UPDATE_OWNER_MODE==='verified-google';
  if(env.VIBEGO_NATIVE_UPDATE_ENABLED!=='true'||(!owner&&!useVerifiedGoogle))return fail(503);
  // Caller must supply the authoritative native session, never a request-body user ID.
  if(!active?.native||!active.user?.id)return fail(403);
  if(owner&&String(active.user.id)!==owner)return fail(403);
  if(!['update','update-download'].includes(action)||req.body?.packageName!==PACKAGE||!code(req.body?.versionCode))return fail(400);
  const downloading=action==='update-download';
  if(downloading&&inFlight)return fail(429);
  if(downloading)inFlight=true;
  let releaseOnSocket=false,released=false,workDone=false,socketEnded=false;
  const unlock=()=>{if(!released){released=true;inFlight=false;}};
  const gone=()=>socketEnded||res.destroyed===true||res.closed===true||res.writableFinished===true;
  // Register before any awaited storage operation. A client may disconnect
  // while the manifest or object is being read, before send() is called.
  // Keep the single-download bound until storage processing has settled too.
  const onSocketEnd=()=>{socketEnded=true;if(workDone&&downloading)unlock();};
  if(downloading&&typeof res.once==='function'){
   res.once('finish',onSocketEnd);res.once('close',onSocketEnd);
  }
  try{
   if(downloading&&gone())return;
   if(!owner&&(!useVerifiedGoogle||typeof ownerGate!=='function'||!await ownerGate(active.user.id)))return fail(403);
   if(!await sessionActive())return fail(401);
   if(active.identityRequired===true){
    if(typeof identityGate!=='function'||(await identityGate(active.user.id))?.verified!==true)return fail(403);
   }
   // Baseline can be explicitly empty before an APK release has been approved.
   if(env.VIBEGO_NATIVE_UPDATE_RELEASE_ENABLED==='false')return action==='update'?res.json({ok:true,available:false}):fail(404);
   if(env.VIBEGO_NATIVE_UPDATE_RELEASE_ENABLED!=='true'||!['supabase','s3'].includes(backend)||!bucketOk(env.VIBEGO_NATIVE_UPDATE_BUCKET))return fail(503);
   const store=storeFactory?await storeFactory(backend):backend==='supabase'?createSupabaseReleaseStore({env}):await defaultS3Store(env);
   await store.verifyPrivate();
   const release=decodeManifest(decodeJson(await store.read('manifest.json',8192)));
   if(action==='update'&&(!release||req.body.versionCode>=release.versionCode))return res.json({ok:true,available:false});
   if(!release)return fail(404);
   const name=release.versionCode+'-'+release.sha256+'.apk';
   if(downloading&&(req.body.versionCode!==release.versionCode||req.body.sha256!==release.sha256))return fail(409);
   if(await store.info(name)!==release.sizeBytes)throw Error('size mismatch');
   if(action==='update'){if(!await sessionActive())return fail(401);return res.json({ok:true,available:true,...release,downloadUrl:DOWNLOAD});}
   const bytes=await store.read(name,MAX,release.sizeBytes);
   if(bytes.length!==release.sizeBytes||createHash('sha256').update(bytes).digest('hex')!==release.sha256)throw Error('checksum mismatch');
   if(!await sessionActive())return fail(401);
   if(gone()||res.writableEnded===true)return;
   res.set('Content-Type','application/vnd.android.package-archive');res.set('Content-Length',String(bytes.length));res.set('Content-Disposition','attachment; filename="VibeGo.apk"');
   res.set('Cache-Control','private, no-store, no-transform');res.set('Content-Encoding','identity');
   if(typeof res.once==='function')releaseOnSocket=true;
   return res.send(bytes);
  }catch{releaseOnSocket=false;if(!gone()&&!res.headersSent)return fail(503)}finally{
   workDone=true;if(downloading&&(!releaseOnSocket||gone()))unlock();
  }
 };
}
