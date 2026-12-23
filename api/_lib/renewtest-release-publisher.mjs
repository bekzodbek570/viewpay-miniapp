/** One-time operator publisher for exactly the preverified 3.1.1 (33) test APK.
 * Default off; no general file upload, storage credentials, old-prefix writes,
 * public URLs, or browser session authorization. Register before parsers. */
import {createHash,timingSafeEqual} from 'node:crypto';
import {createRenewtestS3Store,RENEWTEST_PACKAGE,RENEWTEST_SIGNER,RENEWTEST_PREFIX,RENEWTEST_MAX} from './renewtest-update-channel.mjs';

const VERSION_CODE=33,VERSION_NAME='3.1.1-test',MAX_WINDOW=15*60_000,CLAIM='website/native-renewtest-publish/v1/33';
const digest=v=>createHash('sha256').update(v).digest('hex');
const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const bucketOk=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{2,62}$/.test(v);
const apkName=release=>release.versionCode+'-'+release.sha256+'.apk';
const metadata=(env,now)=>{
 if(env.VIBEGO_RENEWTEST_PUBLISH_ENABLED!=='true'||env.VIBEGO_RENEWTEST_UPDATE_RELEASE_ENABLED!=='false')return null;
 const exp=env.VIBEGO_RENEWTEST_PUBLISH_EXPIRES_AT,size=env.VIBEGO_RENEWTEST_PUBLISH_SIZE_BYTES,hash=env.VIBEGO_RENEWTEST_PUBLISH_SHA256,token=env.VIBEGO_RENEWTEST_PUBLISH_TOKEN_SHA256;
 if(typeof exp!=='string'||!/^\d{13}$/.test(exp)||Number(exp)<=now||Number(exp)-now>MAX_WINDOW||typeof size!=='string'||!/^[1-9]\d{0,7}$/.test(size)||Number(size)>RENEWTEST_MAX||!sha(hash)||!sha(token))return null;
 if(env.VIBEGO_NATIVE_UPDATE_BACKEND!=='s3'||!bucketOk(env.VIBEGO_NATIVE_UPDATE_BUCKET)||env.VIBEGO_NATIVE_UPDATE_BUCKET!==env.FILMS_S3_BUCKET)return null;
 const release={available:true,packageName:RENEWTEST_PACKAGE,signerSha256:RENEWTEST_SIGNER,versionCode:VERSION_CODE,versionName:VERSION_NAME,sizeBytes:Number(size),sha256:hash};
 return {release,expires:Number(exp),token};
};
function allowed(req,config){
 if(req.method!=='POST'||!config)return false;
 const host=req.get('host'),forwarded=req.get('x-forwarded-proto');
 if(!['vibego.uz','www.vibego.uz'].includes(host)||!(req.socket?.encrypted===true||forwarded==='https')||req.get('origin')||req.get('cookie'))return false;
 const match=(req.get('authorization')||'').match(/^Bearer ([A-Za-z0-9_-]{43}|[a-fA-F0-9]{64})$/);
 return !!match&&timingSafeEqual(Buffer.from(config.token,'hex'),Buffer.from(digest(match[1]),'hex'));
}
function validBodyHeaders(req,size){
 const type=(req.get('content-type')||'').split(';')[0].trim().toLowerCase();
 const length=req.get('content-length'),encoding=req.get('content-encoding');
 return ['application/vnd.android.package-archive','application/octet-stream'].includes(type)&&typeof length==='string'&&/^\d+$/.test(length)&&Number(length)===size&&(!encoding||encoding==='identity')&&!req.get('transfer-encoding');
}
async function readBody(req,n,deadline,now){
 if(typeof req[Symbol.asyncIterator]!=='function')throw Error('not binary request');
 let timer;
 const remaining=Math.min(120000,deadline-now());if(remaining<=0)throw Error('publish expired');
 const read=(async()=>{
  const result=Buffer.alloc(n);let offset=0;
  for await(const chunk of req){
   if(now()>=deadline)throw Error('publish expired');
   const bytes=Buffer.from(chunk);if(offset+bytes.length>n)throw Error('publish body oversized');
   bytes.copy(result,offset);offset+=bytes.length;
  }
  if(offset!==n)throw Error('publish body truncated');
  return result;
 })();
 try{return await Promise.race([read,new Promise((_,reject)=>{
  timer=setTimeout(()=>{req.destroy?.();reject(Error('publish body timeout'));},remaining);timer?.unref?.();
 })]);}finally{clearTimeout(timer);}
}
function missing(e){return e?.name==='NotFound'||e?.name==='NoSuchKey'||e?.$metadata?.httpStatusCode===404;}
export function createRenewtestPublishStore({bucket,send,anonymousProbe}){
 if(!bucketOk(bucket)||typeof send!=='function'||typeof anonymousProbe!=='function')throw Error('bad publish storage');
 const reader=createRenewtestS3Store({bucket,send,anonymousProbe});
 const key=name=>{
  if(typeof name!=='string'||name!=='manifest.json'&&!/^33-[a-f0-9]{64}\.apk$/.test(name))throw Error('bad test publish key');
  return {Bucket:bucket,Key:RENEWTEST_PREFIX+name};
 };
 async function absent(name){
  try{await send('HeadObjectCommand',key(name));}catch(e){if(missing(e))return true;throw e;}
  return false;
 }
 async function put(name,bytes,type){
  if(!await absent(name))throw Error('test object already exists');
  // Conditional creation is required. If this S3-compatible provider rejects
  // the condition, fail closed rather than retry with an overwrite.
  await send('PutObjectCommand',{...key(name),Body:bytes,ContentLength:bytes.length,ContentType:type,CacheControl:'private, no-store, no-transform',IfNoneMatch:'*'});
 }
 return {
  async preflight(release){if(!await absent(apkName(release))||!await absent('manifest.json'))throw Error('test release already exists');},
  async writeApk(release,bytes){
   const name=apkName(release);
   if(bytes.length!==release.sizeBytes||digest(bytes)!==release.sha256)throw Error('wrong test release bytes');
   await put(name,bytes,'application/vnd.android.package-archive');
   if(await reader.info(name)!==release.sizeBytes)throw Error('private APK HEAD size mismatch');
   if(digest(await reader.read(name,RENEWTEST_MAX,release.sizeBytes))!==release.sha256)throw Error('private APK readback mismatch');
  },
  async writeManifest(release){
   const bytes=Buffer.from(JSON.stringify(release));
   await put('manifest.json',bytes,'application/json');
   await reader.verifyPrivate();
   const stored=await reader.read('manifest.json',8192,bytes.length);
   if(!stored.equals(bytes))throw Error('private manifest readback mismatch');
  }
 };
}
async function defaultStore(env){
 const bucket=env.VIBEGO_NATIVE_UPDATE_BUCKET;
 if(env.VIBEGO_NATIVE_UPDATE_BACKEND!=='s3'||!bucketOk(bucket)||bucket!==env.FILMS_S3_BUCKET||!env.FILMS_S3_ACCESS_KEY_ID||!env.FILMS_S3_SECRET_ACCESS_KEY)throw Error('bad existing storage');
 const endpoint=new URL(env.FILMS_S3_ENDPOINT||'');
 if(endpoint.protocol!=='https:'||endpoint.hostname!=='t3.storageapi.dev'||endpoint.pathname!=='/'||endpoint.port||endpoint.username||endpoint.password||endpoint.search||endpoint.hash)throw Error('bad existing endpoint');
 const SDK=await import('@aws-sdk/client-s3');
 const s3=new SDK.S3Client({endpoint:endpoint.origin,region:env.FILMS_S3_REGION||'auto',credentials:{accessKeyId:env.FILMS_S3_ACCESS_KEY_ID,secretAccessKey:env.FILMS_S3_SECRET_ACCESS_KEY},requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED'});
 const send=(command,params)=>s3.send(new SDK[command](params),{abortSignal:AbortSignal.timeout(60000)});
 const anonymousProbe=async(_name,key)=>{
  const result=await fetch('https://'+bucket+'.'+endpoint.hostname+'/'+key,{method:'HEAD',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)});
  if(result.status!==403&&result.status!==401)throw Error('anonymous object access not denied');
 };
 return createRenewtestPublishStore({bucket,send,anonymousProbe});
}
export function createRenewtestReleasePublisher({env=process.env,now=Date.now,ready=()=>false,open,storeFactory=()=>defaultStore(env)}={}){
 let busy=false;
 return async function publish(req,res){
  res.set('Cache-Control','private, no-store');res.set('X-Content-Type-Options','nosniff');
  const fail=status=>{if(!res.headersSent&&!res.destroyed){res.set('Connection','close');return res.status(status).json({ok:false,error:'Sinov relizini joylash bajarilmadi.'});}};
  const config=metadata(env,now());
  // Authenticate and validate immutable headers before consuming even one byte.
  if(!allowed(req,config))return fail(404);
  if(!validBodyHeaders(req,config.release.sizeBytes))return fail(400);
  if(busy)return fail(409);
  if(!ready()||typeof open!=='function')return fail(503);
  busy=true;
  const stillAuthorized=()=>{const fresh=metadata(env,now());return !!fresh&&fresh.token===config.token&&fresh.expires===config.expires&&fresh.release.sha256===config.release.sha256&&fresh.release.sizeBytes===config.release.sizeBytes;};
  try{
   const {store}=await open();
   if(await store.get(CLAIM))return fail(409);
   const storage=await storeFactory();
   await storage.preflight(config.release);
   if(!stillAuthorized())return fail(403);
   const bytes=await readBody(req,config.release.sizeBytes,config.expires,now);
   if(digest(bytes)!==config.release.sha256)return fail(400);
   if(!stillAuthorized())return fail(403);
   // Existing Supabase private namespace's create-only write is the cross-replica
   // version lock. A failed/uncertain publish deliberately leaves the claim:
   // never overwrite or delete an existing release after an interrupted operation.
   const claim={versionCode:VERSION_CODE,sha256:config.release.sha256,sizeBytes:config.release.sizeBytes,status:'claimed',at:now()};
   if(!await store.put(CLAIM,claim,false))return fail(409);
   if(!stillAuthorized())return fail(403);
   await storage.writeApk(config.release,bytes);
   if(!stillAuthorized())return fail(403);
   // Only after full APK readback, exact hash/size and anonymous-denial proof.
   await storage.writeManifest(config.release);
   if(!await store.put(CLAIM,{...claim,status:'complete',completedAt:now()},true))throw Error('publisher checkpoint not saved');
   return res.json({ok:true,versionCode:VERSION_CODE,versionName:VERSION_NAME,packageName:RENEWTEST_PACKAGE,signerSha256:RENEWTEST_SIGNER,sha256:config.release.sha256,sizeBytes:config.release.sizeBytes,verified:true});
  }catch{return fail(503);}
  finally{busy=false;}
 };
}
