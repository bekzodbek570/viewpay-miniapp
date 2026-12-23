import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {createRenewtestUpdateChannel,createRenewtestS3Store,RENEWTEST_PACKAGE as PACKAGE,RENEWTEST_SIGNER as SIGNER,RENEWTEST_DOWNLOAD as DOWNLOAD,RENEWTEST_PREFIX as PREFIX} from '../api/_lib/renewtest-update-channel.mjs';
import {PACKAGE as OLD_PACKAGE,SIGNER as OLD_SIGNER,PREFIX as OLD_PREFIX,createNativeUpdateChannel,createVerifiedGoogleOwnerGate} from '../api/_lib/native-update-channel.mjs';
import {createWebSessions} from '../api/_lib/web-session.js';

const ownerId='vibe_'+'1'.repeat(32),owner={native:true,provider:'google',user:{id:ownerId}};
const other={native:true,provider:'google',user:{id:'vibe_'+'2'.repeat(32)}};
const bytes=Buffer.from('fixture test APK bytes, not a real signed application');
const hash=createHash('sha256').update(bytes).digest('hex');
const release={available:true,packageName:PACKAGE,signerSha256:SIGNER,versionCode:32,versionName:'3.1.1',sizeBytes:bytes.length,sha256:hash};
const name=release.versionCode+'-'+hash+'.apk',bucket='existing-films-bucket';
const env={VIBEGO_RENEWTEST_UPDATE_ENABLED:'true',VIBEGO_RENEWTEST_UPDATE_RELEASE_ENABLED:'true',VIBEGO_NATIVE_UPDATE_OWNER_MODE:'explicit-account',VIBEGO_NATIVE_UPDATE_OWNER_ID:ownerId,VIBEGO_NATIVE_UPDATE_BACKEND:'s3',VIBEGO_NATIVE_UPDATE_BUCKET:bucket,FILMS_S3_BUCKET:bucket};
const check='renewtest-update',download='renewtest-update-download';
const res=()=>Object.assign(new EventEmitter(),{code:200,headers:{},set(k,v){this.headers[k]=v;return this},status(n){this.code=n;return this},json(v){this.body=v;return this},send(v){this.body=v;return this}});
const body=(action,override={})=>({packageName:PACKAGE,versionCode:action===download?32:31,...(action===download?{sha256:hash}:{}),...override});
async function invoke(handler,action=check,viewer=owner,override={},active=async()=>true,r=res()){
 await handler({body:body(action,override)},r,viewer,action,active);return r;
}
function fixture(extra={}){
 const state={manifest:release,bytes:Buffer.from(bytes),size:bytes.length,manifestType:'application/json',apkType:'application/vnd.android.package-archive',encoding:'identity',publicName:'',calls:[]};
 const stream=b=>(async function*(){yield b.subarray(0,Math.min(5,b.length));yield b.subarray(Math.min(5,b.length));})();
 const factory=()=>createRenewtestS3Store({bucket,anonymousProbe:async(n,key)=>{
   state.calls.push({op:'anonymous',key});if(n===state.publicName)throw Error('public');
 },send:async(op,p)=>{
   state.calls.push({op,key:p.Key});assert.equal(p.Bucket,bucket);
   assert.ok(p.Key.startsWith(PREFIX));assert.ok(!p.Key.startsWith(OLD_PREFIX));
   if(op==='HeadObjectCommand')return {ContentLength:state.size,ContentType:state.apkType,ContentEncoding:state.encoding};
   if(op==='GetObjectCommand'&&p.Key===PREFIX+'manifest.json'){
     const b=Buffer.from(JSON.stringify(state.manifest));return {ContentLength:b.length,ContentType:state.manifestType,Body:stream(b)};
   }
   if(op==='GetObjectCommand'&&p.Key===PREFIX+name)return {ContentLength:state.bytes.length,ContentType:state.apkType,ContentEncoding:state.encoding,Body:stream(state.bytes)};
   throw Error('unexpected read');
 }});
 const h=createRenewtestUpdateChannel({env:{...env},storeFactory:factory,checkRate:()=>true,downloadRate:()=>true,...extra});
 return {h,state,factory};
}
test('Separate disabled/empty channel uses exact existing allowlist + authenticated Google provider, no original flags needed',async()=>{
 let reads=0;const factory=()=>{reads++;throw Error('storage must not be reached')};
 const h=createRenewtestUpdateChannel({env:{...env,VIBEGO_RENEWTEST_UPDATE_ENABLED:'false'},storeFactory:factory});
 assert.equal((await invoke(h)).code,503);assert.equal(reads,0);
 const empty=createRenewtestUpdateChannel({env:{...env,VIBEGO_RENEWTEST_UPDATE_RELEASE_ENABLED:'false',VIBEGO_NATIVE_UPDATE_ENABLED:'false'},storeFactory:factory});
 assert.deepEqual((await invoke(empty)).body,{ok:true,available:false});
 assert.equal((await invoke(empty,check,other,{ownerId,provider:'google',isAdmin:true})).code,403);
 assert.equal((await invoke(empty,check,{...owner,provider:'website'},{provider:'google'})).code,403);
 assert.equal((await invoke(empty,check,{native:false,provider:'google',user:{id:ownerId}})).code,403);
 assert.equal((await invoke(empty,check,owner,{},async()=>false)).code,401);
 assert.equal((await invoke(empty,download)).code,404);
 assert.equal(reads,0);
});
test('Existing verified-google mode still demands actual private owner marker and Google session',async()=>{
 const ownerEnv={...env,VIBEGO_NATIVE_UPDATE_OWNER_MODE:'verified-google',VIBEGO_NATIVE_UPDATE_OWNER_ID:'',VIBE_ADMIN_GOOGLE_EMAIL:'fixture@example.test',VIBEGO_RENEWTEST_UPDATE_RELEASE_ENABLED:'false'};
 const markerPath='direct/admin-owner/'+createHash('sha256').update(ownerId).digest('hex');
 const data=new Map([[markerPath,{emailHash:createHash('sha256').update('fixture@example.test').digest('hex')}]]);
 const ownerGate=createVerifiedGoogleOwnerGate({env:ownerEnv,open:async()=>({store:{get:async k=>data.get(k)}})});
 const h=createRenewtestUpdateChannel({env:ownerEnv,ownerGate});
 assert.equal((await invoke(h)).code,200);
 assert.equal((await invoke(h,check,other,{email:'fixture@example.test',admin:true})).code,403);
 assert.equal((await invoke(h,check,{...owner,provider:'telegram'})).code,403);
 data.clear();assert.equal((await invoke(h)).code,403);
});
test('Immutable test prefix, exact package/signer, authenticated manifest and binary, no cross-channel or signed URL',async()=>{
 const {h,state}=fixture();
 const badPkg=await invoke(h,check,owner,{packageName:OLD_PACKAGE});assert.equal(badPkg.code,400);
 const badAction=await invoke(h,'update');assert.equal(badAction.code,400);assert.equal(state.calls.length,0);
 const r=await invoke(h);assert.deepEqual(r.body,{ok:true,available:true,packageName:PACKAGE,signerSha256:SIGNER,versionCode:32,versionName:'3.1.1',sizeBytes:bytes.length,sha256:hash,downloadUrl:DOWNLOAD});
 assert.deepEqual(state.calls.map(c=>c.key),[PREFIX+'manifest.json',PREFIX+'manifest.json',PREFIX+name,PREFIX+name]);
 assert.deepEqual((await invoke(h,check,owner,{versionCode:32})).body,{ok:true,available:false});
 const binary=await invoke(h,download);assert.deepEqual(binary.body,bytes);assert.equal(binary.headers['Content-Type'],'application/vnd.android.package-archive');assert.equal(binary.headers['Content-Length'],String(bytes.length));assert.equal(binary.headers['Content-Encoding'],'identity');assert.match(binary.headers['Cache-Control'],/no-transform/);
 binary.emit('finish');
 assert.equal((await invoke(h,download,owner,{sha256:'0'.repeat(64)})).code,409);
 const old=createNativeUpdateChannel({env:{...env,VIBEGO_NATIVE_UPDATE_ENABLED:'true',VIBEGO_NATIVE_UPDATE_RELEASE_ENABLED:'false'},storeFactory:()=>{throw Error('no read')}});
 const oldReq=res();await old({body:{packageName:PACKAGE,versionCode:31}},oldReq,owner,'update');assert.equal(oldReq.code,400);
 const oldGood=res();await old({body:{packageName:OLD_PACKAGE,versionCode:29}},oldGood,owner,'update');assert.deepEqual(oldGood.body,{ok:true,available:false});
});
test('Public objects, malformed signature/package, hash/size mismatch, wrong MIME and encoding fail closed',async()=>{
 const {h,state}=fixture();
 for(const bad of ['manifest.json',name]){state.publicName=bad;assert.equal((await invoke(h)).code,503)}
 state.publicName='';state.manifest={...release,signerSha256:OLD_SIGNER};assert.equal((await invoke(h)).code,503);
 state.manifest={...release,packageName:OLD_PACKAGE};assert.equal((await invoke(h)).code,503);
 state.manifest={...release,versionName:'x'.repeat(8193)};assert.equal((await invoke(h)).code,503);
 state.manifest=release;state.manifestType='text/html';assert.equal((await invoke(h)).code,503);
 state.manifestType='application/json';state.apkType='text/html';assert.equal((await invoke(h)).code,503);
 state.apkType='application/vnd.android.package-archive';state.encoding='gzip';assert.equal((await invoke(h)).code,503);
 state.encoding='identity';state.size=bytes.length+1;assert.equal((await invoke(h)).code,503);
 state.size=bytes.length;state.bytes=Buffer.alloc(bytes.length,1);assert.equal((await invoke(h,download)).code,503);
 state.bytes=Buffer.from(bytes);const ok=await invoke(h,download);assert.deepEqual(ok.body,bytes);ok.emit('finish');
});
test('Revoked session and identity-required account cannot receive manifest or APK; wrong bucket fails closed',async()=>{
 const {h}=fixture();
 for(const action of [check,download]){
  let n=0;const r=await invoke(h,action,owner,{},async()=>++n<3);
  assert.equal(r.code,401);assert.ok(!Buffer.isBuffer(r.body));
 }
 assert.equal((await invoke(h,check,{...owner,identityRequired:true})).code,403);
 const mismatch=createRenewtestUpdateChannel({env:{...env,FILMS_S3_BUCKET:'other-bucket'},storeFactory:()=>{throw Error('wrong bucket must not read')}});
 assert.equal((await invoke(mismatch)).code,503);
});
test('Single test-download slot survives early socket close until storage settles; then retry is allowed',async()=>{
 let began,releaseRead;const started=new Promise(r=>began=r),gate=new Promise(r=>releaseRead=r);
 let first=true;
 const h=createRenewtestUpdateChannel({env,checkRate:()=>true,downloadRate:()=>true,storeFactory:()=>({
  verifyPrivate:async()=>{},info:async()=>bytes.length,read:async n=>{
   if(n==='manifest.json')return Buffer.from(JSON.stringify(release));
   if(first){first=false;began();await gate;}
   return bytes;
  }
 })});
 const r=res(),p=invoke(h,download,owner,{},async()=>true,r);
 await started;r.emit('close');
 assert.equal((await invoke(h,download)).code,429);
 releaseRead();await p;assert.ok(!r.body);
 const retry=await invoke(h,download);assert.deepEqual(retry.body,bytes);
 assert.equal((await invoke(h,download)).code,429);retry.emit('finish');
 const final=await invoke(h,download);assert.deepEqual(final.body,bytes);final.emit('finish');
});
test('Rate limit counts authorized checks/downloads separately and cannot be spent by unrelated account',async()=>{
 const empty=createRenewtestUpdateChannel({env:{...env,VIBEGO_RENEWTEST_UPDATE_RELEASE_ENABLED:'false'}});
 for(let i=0;i<30;i++)assert.equal((await invoke(empty,check,other)).code,403);
 for(let i=0;i<20;i++)assert.equal((await invoke(empty)).code,200);
 assert.equal((await invoke(empty)).code,429);
 for(let i=0;i<3;i++)assert.equal((await invoke(empty,download)).code,404);
 assert.equal((await invoke(empty,download)).code,429);
});
test('Actual native session dispatch authenticates new route and isolates existing original OTA',async()=>{
 const envs={...env,VIBEGO_RENEWTEST_UPDATE_RELEASE_ENABLED:'false',VIBEGO_NATIVE_UPDATE_ENABLED:'true',VIBEGO_NATIVE_UPDATE_RELEASE_ENABLED:'false'};
 const previous=Object.fromEntries(Object.keys(envs).map(k=>[k,process.env[k]]));Object.assign(process.env,envs);
 const data=new Map(),store={get:async k=>data.get(k)||null,put:async(k,v)=>{if(data.has(k))return false;data.set(k,v);return true},remove:async k=>data.delete(k)};
 const auth=createWebSessions({member:async()=>true,openSessions:async()=>({store}),firebase:{config:()=>({}),identity:async id=>({id}),resolve:async v=>({id:v.id,first_name:'Test'})}});
 const req=(action,body,headers={},path='/api/'+action)=>({method:'POST',path,body,params:{action},ip:'127.0.0.1',get:k=>({host:'vibego.uz',...headers})[k],is:k=>k==='application/json'});
 const response=()=>({code:200,set(){},status(n){this.code=n;return this},setHeader(k,v){if(k==='Set-Cookie')this.cookie=v},json(v){this.value=v;return this}});
 const site=(action,body,h={})=>auth.handle(req(action,body,{origin:'https://vibego.uz',...h}),response());
 const native=(action,body,t)=>auth.nativeHandle(req(action,body,t?{authorization:'Bearer '+t}:{},'/api/native/'+action),response());
 const login=async id=>{const w=await site('auth-firebase',{idToken:id});assert.equal(w.code,200);const pair=await site('native-pair',{key:w.value.account.initData},{cookie:w.cookie.split(';')[0]});assert.equal(pair.code,200);return (await native('login',{code:pair.value.code})).value.token};
 try{
  assert.equal((await native(check,body(check))).code,401);
  const token=await login(ownerId),stranger=await login(other.user.id);
  assert.deepEqual((await native(check,body(check),token)).value,{ok:true,available:false});
  assert.equal((await native(check,{...body(check),id:ownerId,provider:'google',isAdmin:true},stranger)).code,403);
  assert.equal((await native(check,{...body(check),packageName:OLD_PACKAGE},token)).code,400);
  assert.equal((await native('update',body(check),token)).code,400);
  assert.deepEqual((await native('update',{packageName:OLD_PACKAGE,versionCode:29},token)).value,{ok:true,available:false});
  await native('logout',{},token);assert.equal((await native(check,body(check),token)).code,401);
 }finally{auth.close();for(const [k,v] of Object.entries(previous))if(v===undefined)delete process.env[k];else process.env[k]=v;}
});
