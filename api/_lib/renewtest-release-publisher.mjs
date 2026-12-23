/** One-time per version operator publisher for preverified test APKs.
 * Default off; no general file upload, storage credentials, old-prefix writes,
 * public URLs, or browser session authorization. Register before parsers. */
import {createHash,timingSafeEqual} from 'node:crypto';
import {createRenewtestS3Store,RENEWTEST_PACKAGE,RENEWTEST_SIGNER,RENEWTEST_PREFIX,RENEWTEST_MAX} from './renewtest-update-channel.mjs';

const MAX_WINDOW=15*60_000,CLAIM_PREFIX='website/native-renewtest-publish/v1/';
const version=v=>typeof v==='string'&&/^[1-9]\d{0,9}$/.test(v)&&Number(v)<=2147483647?Number(v):0;
const etag=v=>typeof v==='string'&&/^"[a-fA-F0-9]{32,64}(?:-[1-9]\d{0,5})?"$/.test(v);
const digest=v=>createHash('sha256').update(v).digest('hex');
const sha=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const bucketOk=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{2,62}$/.test(v);
const apkName=release=>release.versionCode+'-'+release.sha256+'.apk';
const metadata=(env,now)=>{
 if(env.VIBEGO_RENEWTEST_PUBLISH_ENABLED!=='true'||env.VIBEGO_RENEWTEST_UPDATE_RELEASE_ENABLED!=='false')return null;
 const exp=env.VIBEGO_RENEWTEST_PUBLISH_EXPIRES_AT,size=env.VIBEGO_RENEWTEST_PUBLISH_SIZE_BYTES,hash=env.VIBEGO_RENEWTEST_PUBLISH_SHA256,token=env.VIBEGO_RENEWTEST_PUBLISH_TOKEN_SHA256;
 if(typeof exp!=='string'||!/^\d{13}$/.test(exp)||Number(exp)<=now||Number(exp)-now>MAX_WINDOW||typeof size!=='string'||!/^[1-9]\d{0,7}$/.test(size)||Number(size)>RENEWTEST_MAX||!sha(hash)||!sha(token))return null;
 if(env.VIBEGO_NATIVE_UPDATE_BACKEND!=='s3'||!bucketOk(env.VIBEGO_NATIVE_UPDATE_BUCKET)||env.VIBEGO_NATIVE_UPDATE_BUCKET!==env.FILMS_S3_BUCKET)return null;
 const versionCode=version(env.VIBEGO_RENEWTEST_PUBLISH_VERSION_CODE),versionName=env.VIBEGO_RENEWTEST_PUBLISH_VERSION_NAME,previousCode=version(env.VIBEGO_RENEWTEST_PUBLISH_PREVIOUS_VERSION_CODE),previousHash=env.VIBEGO_RENEWTEST_PUBLISH_PREVIOUS_SHA256;
 if(previousCode<33||versionCode<=previousCode||typeof versionName!=='string'||!/^[0-9]+\.[0-9]+\.[0-9]+-test$/.test(versionName)||versionName.length>70||!sha(previousHash)||previousHash===hash)return null;
 const release={available:true,packageName:RENEWTEST_PACKAGE,signerSha256:RENEWTEST_SIGNER,versionCode,versionName,sizeBytes:Number(size),sha256:hash};
 return {release,previous:{versionCode:previousCode,sha256:previousHash},expires:Number(exp),token};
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
  if(typeof name!=='string'||name!=='manifest.json'&&!(/^[1-9]\d{0,9}-[a-f0-9]{64}\.apk$/.test(name)||/^cas-probe-[1-9]\d{0,9}\.json$/.test(name)))throw Error('bad test publish key');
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
 async function previousPointer(previous){
  await reader.verifyPrivate();
  const p=key('manifest.json'),r=await send('GetObjectCommand',p);
  try{
   if(!etag(r.ETag)||!Number.isSafeInteger(r.ContentLength)||r.ContentLength<1||r.ContentLength>8192||r.ContentEncoding&&r.ContentEncoding!=='identity'||r.ContentType!=='application/json')throw Error('invalid current pointer');
   let n=0;const chunks=[];
   for await(const chunk of r.Body){const b=Buffer.from(chunk);n+=b.length;if(n>r.ContentLength)throw Error('oversized pointer');chunks.push(b);}
   if(n!==r.ContentLength)throw Error('truncated pointer');
   const j=JSON.parse(Buffer.concat(chunks).toString('utf8'));
   if(j?.available!==true||j.packageName!==RENEWTEST_PACKAGE||j.signerSha256!==RENEWTEST_SIGNER||j.versionCode!==previous.versionCode||j.sha256!==previous.sha256||!Number.isSafeInteger(j.sizeBytes)||j.sizeBytes<1||j.sizeBytes>RENEWTEST_MAX||typeof j.versionName!=='string'||!j.versionName)throw Error('current predecessor mismatch');
   if(await reader.info(apkName(j))!==j.sizeBytes)throw Error('predecessor missing or invalid');
   return r.ETag;
  }finally{r?.Body?.destroy?.();}
 }
 async function proveCas(release){
  // Tiny dedicated marker uses identical bytes even if provider ignores bad
  // condition. Never probe using the real pointer or any APK.
  const name='cas-probe-'+release.versionCode+'.json',bytes=Buffer.from(JSON.stringify({versionCode:release.versionCode,sha256:release.sha256}));
  await put(name,bytes,'application/json');
  const p=key(name);
  await anonymousProbe(name,p.Key);
  const r=await send('HeadObjectCommand',p);
  if(!etag(r.ETag)||r.ContentLength!==bytes.length)throw Error('probe ETag missing');
  const wrong=r.ETag==='"00000000000000000000000000000000"'?'"11111111111111111111111111111111"':'"00000000000000000000000000000000"';
  const args={...p,Body:bytes,ContentLength:bytes.length,ContentType:'application/json',CacheControl:'private, no-store, no-transform'};
  try{await send('PutObjectCommand',{...args,IfMatch:wrong});}
  catch(e){if(e?.$metadata?.httpStatusCode!==412)throw Error('conditional pointer support not proven');await send('PutObjectCommand',{...args,IfMatch:r.ETag});return;}
  throw Error('provider ignored IfMatch');
 }
 return {
  async preflight(release,previous){
   if(!await absent(apkName(release))||!await absent('cas-probe-'+release.versionCode+'.json'))throw Error('test release already exists');
   return previousPointer(previous);
  },
  proveCas,
  async writeApk(release,bytes){
   const name=apkName(release);
   if(bytes.length!==release.sizeBytes||digest(bytes)!==release.sha256)throw Error('wrong test release bytes');
   await put(name,bytes,'application/vnd.android.package-archive');
   if(await reader.info(name)!==release.sizeBytes)throw Error('private APK HEAD size mismatch');
   if(digest(await reader.read(name,RENEWTEST_MAX,release.sizeBytes))!==release.sha256)throw Error('private APK readback mismatch');
  },
  async writeManifest(release,previous,expectedETag,stillAuthorized){
   if(!etag(expectedETag)||await previousPointer(previous)!==expectedETag)throw Error('current pointer changed');
   if(typeof stillAuthorized!=='function'||!stillAuthorized())throw Error('publish authorization expired before CAS');
   const bytes=Buffer.from(JSON.stringify(release));
   await send('PutObjectCommand',{...key('manifest.json'),Body:bytes,ContentLength:bytes.length,ContentType:'application/json',CacheControl:'private, no-store, no-transform',IfMatch:expectedETag});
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
  const stillAuthorized=()=>{const fresh=metadata(env,now());return !!fresh&&fresh.token===config.token&&fresh.expires===config.expires&&JSON.stringify(fresh.release)===JSON.stringify(config.release)&&JSON.stringify(fresh.previous)===JSON.stringify(config.previous);};
  try{
   const {store}=await open();
   const claimKey=CLAIM_PREFIX+config.release.versionCode;
   if(await store.get(claimKey))return fail(409);
   const storage=await storeFactory();
   const pointerETag=await storage.preflight(config.release,config.previous);
   if(!stillAuthorized())return fail(403);
   const bytes=await readBody(req,config.release.sizeBytes,config.expires,now);
   if(digest(bytes)!==config.release.sha256)return fail(400);
   if(!stillAuthorized())return fail(403);
   // Existing Supabase private namespace's create-only write is the cross-replica
   // version lock. A failed/uncertain publish deliberately leaves the claim:
   // never overwrite or delete an existing release after an interrupted operation.
   const claim={versionCode:config.release.versionCode,previous:config.previous,sha256:config.release.sha256,sizeBytes:config.release.sizeBytes,status:'claimed',at:now()};
   if(!await store.put(claimKey,claim,false))return fail(409);
   if(!stillAuthorized())return fail(403);
   await storage.proveCas(config.release);
   if(!stillAuthorized())return fail(403);
   await storage.writeApk(config.release,bytes);
   if(!stillAuthorized())return fail(403);
   // Only after full APK readback, exact hash/size and anonymous-denial proof.
   await storage.writeManifest(config.release,config.previous,pointerETag,stillAuthorized);
   if(!await store.put(claimKey,{...claim,status:'complete',completedAt:now()},true))throw Error('publisher checkpoint not saved');
   return res.json({ok:true,versionCode:config.release.versionCode,versionName:config.release.versionName,packageName:RENEWTEST_PACKAGE,signerSha256:RENEWTEST_SIGNER,sha256:config.release.sha256,sizeBytes:config.release.sizeBytes,verified:true});
  }catch{return fail(503);}
  finally{busy=false;}
 };
}
