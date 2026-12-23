import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {createNativeUpdateChannel,createSupabaseReleaseStore,createS3ReleaseStore,PACKAGE,SIGNER,DOWNLOAD,PREFIX,MAX} from '../api/_lib/native-update-channel.mjs';
function response(){return {code:200,heads:{},body:null,set(k,v){this.heads[k]=v;return this;},status(c){this.code=c;return this;},json(x){this.body=x;return this;},send(x){this.body=x;return this;}}}
const owner={native:true,user:{id:'fixture-owner'}},bucket='authorized-test-private';
const b=Buffer.from('fixture APK bytes, not a real release'),hash=createHash('sha256').update(b).digest('hex');
const release={available:true,packageName:PACKAGE,signerSha256:SIGNER,versionCode:24,versionName:'3.0.2-test',sizeBytes:b.length,sha256:hash},name=release.versionCode+'-'+hash+'.apk';
const env={VIBEGO_NATIVE_UPDATE_ENABLED:'true',VIBEGO_NATIVE_UPDATE_RELEASE_ENABLED:'true',VIBEGO_NATIVE_UPDATE_OWNER_ID:owner.user.id,VIBEGO_NATIVE_UPDATE_BACKEND:'supabase',VIBEGO_NATIVE_UPDATE_BUCKET:bucket,SUPABASE_URL:'https://test-project.supabase.co/rest/v1/',SUPABASE_SECRET_KEY:'fixture-only-key'};
async function invoke(h,action,version=23,active=owner,sha256){const r=response();await h({body:{packageName:PACKAGE,versionCode:version,sha256}},r,active,action);return r;}
function fixture(){
 const state={private:true,manifest:release,apk:b,infoSize:b.length,calls:[]};
 const json=x=>new Response(JSON.stringify(x),{status:200,headers:{'content-type':'application/json'}});
 const fetchImpl=async(url,options)=>{
  state.calls.push({url,options});
  assert.equal(new URL(url).origin,'https://test-project.supabase.co');assert.equal(options.redirect,'error');
  assert.equal(options.headers.Authorization,'Bearer fixture-only-key');assert.equal(options.method,'GET');
  const route=new URL(url).pathname.replace('/storage/v1','');
  if(route==='/bucket/'+bucket)return json({id:bucket,public:!state.private});
  if(route==='/object/'+bucket+'/'+PREFIX+'manifest.json')return json(state.manifest);
  if(route==='/object/info/'+bucket+'/'+PREFIX+name)return json({size:state.infoSize,bucket_id:bucket,content_type:'application/octet-stream'});
  if(route==='/object/'+bucket+'/'+PREFIX+name)return new Response(state.apk,{status:200,headers:state.headers});
  throw Error('unexpected path');
 };
 const factory=()=>createSupabaseReleaseStore({env,fetchImpl});
 return {state,fetchImpl,factory,handler:createNativeUpdateChannel({env,storeFactory:factory,identityGate:async()=>({verified:true})})};
}
test('default disabled and non-owner rejected without any object read',async()=>{
 const {state,factory,handler}=fixture();
 assert.equal((await invoke(createNativeUpdateChannel({env:{...env,VIBEGO_NATIVE_UPDATE_ENABLED:'false'},storeFactory:factory}),'update')).code,503);
 assert.equal((await invoke(handler,'update',23,{native:true,user:{id:'other'}})).code,403);
 assert.equal((await invoke(handler,'update-download',24,{native:false,user:owner.user})).code,403);
 assert.equal(state.calls.length,0);
});
test('Google owner requiring identity can use channel only with verified live identityGate',async()=>{
 const {state,factory}=fixture();const google={...owner,identityRequired:true};
 assert.equal((await invoke(createNativeUpdateChannel({env,storeFactory:factory,identityGate:async()=>({verified:false})}),'update',23,google)).code,403);assert.equal(state.calls.length,0);
 let actual;const h=createNativeUpdateChannel({env,storeFactory:factory,identityGate:async(id)=>{actual=id;return {verified:true}}});
 assert.equal((await invoke(h,'update',23,google)).body.available,true);assert.equal(actual,owner.user.id);
});
test('Supabase release check validates private bucket and already latest, no apk download',async()=>{
 const {handler,state}=fixture();const r=await invoke(handler,'update');
 assert.equal(r.body.downloadUrl,DOWNLOAD);assert.equal(r.body.sha256,release.sha256);assert.equal(r.heads['Cache-Control'],'private, no-store');assert.equal(state.calls.length,3);
 assert.ok(state.calls.every(c=>!c.url.endsWith('/object/'+bucket+'/'+PREFIX+name)));
 assert.deepEqual((await invoke(handler,'update',24)).body,{ok:true,available:false});
 state.private=false;assert.equal((await invoke(handler,'update')).code,503);
});
test('private Supabase download verifies exact manifest hash, bounded length and bytes',async()=>{
 const {handler,state}=fixture();
 assert.equal((await invoke(handler,'update-download',25,owner,release.sha256)).code,409);
 assert.equal((await invoke(handler,'update-download',24,owner,'x')).code,409);
 const r=await invoke(handler,'update-download',24,owner,release.sha256);assert.deepEqual(r.body,b);assert.equal(r.heads['Content-Type'],'application/vnd.android.package-archive');
 state.apk=Buffer.alloc(b.length);assert.equal((await invoke(handler,'update-download',24,owner,release.sha256)).code,503);
 state.apk=Buffer.alloc(b.length+1);assert.equal((await invoke(handler,'update-download',24,owner,release.sha256)).code,503);
 state.apk=b;state.headers={'content-length':String(MAX+1)};assert.equal((await invoke(handler,'update-download',24,owner,release.sha256)).code,503);
 state.headers={};state.infoSize=b.length+1;assert.equal((await invoke(handler,'update-download',24,owner,release.sha256)).code,503);
});
test('malformed manifest, oversized manifest, wrong origin fail closed',async()=>{
 const {handler,state,fetchImpl}=fixture();
 state.manifest={...release,signerSha256:'bad'};assert.equal((await invoke(handler,'update')).code,503);
 state.manifest={garbage:'x'.repeat(8193)};assert.equal((await invoke(handler,'update')).code,503);
 state.manifest={available:false};assert.deepEqual((await invoke(handler,'update')).body,{ok:true,available:false});
 assert.throws(()=>createSupabaseReleaseStore({env:{...env,SUPABASE_URL:'https://example.com'},fetchImpl}));
});
test('S3 adapter uses existing prefixed private object; no presigned URL or unbounded read',async()=>{
 let blocked=true;const observed=[];
 const stream=value=>(async function*(){yield value})();
 const send=async(op,params)=>{observed.push({op,params});switch(op){
  case 'GetPublicAccessBlockCommand':return {PublicAccessBlockConfiguration:{BlockPublicAcls:blocked,IgnorePublicAcls:true,BlockPublicPolicy:true,RestrictPublicBuckets:true}};
  case 'GetBucketPolicyStatusCommand':return {PolicyStatus:{IsPublic:false}};
  case 'HeadObjectCommand':assert.equal(params.Key,PREFIX+name);return {ContentLength:b.length,ContentType:'application/octet-stream'};
  case 'GetObjectCommand':
   if(params.Key===PREFIX+'manifest.json'){const content=Buffer.from(JSON.stringify(release));return {ContentLength:content.length,Body:stream(content)};}
   assert.equal(params.Key,PREFIX+name);return {ContentLength:b.length,Body:stream(b)};
  default:throw Error('unexpected command');
 }};
 const handler=createNativeUpdateChannel({env:{...env,VIBEGO_NATIVE_UPDATE_BACKEND:'s3'},storeFactory:()=>createS3ReleaseStore({bucket,send})});
 assert.equal((await invoke(handler,'update')).body.available,true);
 assert.deepEqual((await invoke(handler,'update-download',24,owner,hash)).body,b);
 blocked=false;assert.equal((await invoke(handler,'update')).code,503);
 assert.ok(observed.every(o=>o.params.Bucket===bucket));
});

test('explicit empty baseline is owner-only and makes no object-storage requests',async()=>{
 const empty={VIBEGO_NATIVE_UPDATE_ENABLED:'true',VIBEGO_NATIVE_UPDATE_RELEASE_ENABLED:'false',VIBEGO_NATIVE_UPDATE_OWNER_ID:owner.user.id};
 const handler=createNativeUpdateChannel({env:empty,storeFactory:()=>{throw Error('must not fetch storage');}});
 const good=await invoke(handler,'update');assert.equal(good.code,200);assert.deepEqual(good.body,{ok:true,available:false});
 const bad=await invoke(handler,'update',23,{native:true,user:{id:'not-owner'}});assert.equal(bad.code,403);
 assert.equal((await invoke(handler,'update-download')).code,404);
});

test('verified existing administrator Google grant controls exact canonical account before storage access',async()=>{
 const {createVerifiedGoogleOwnerGate}=await import('../api/_lib/native-update-channel.mjs');
 const {state,factory}=fixture();
 const markerKey='direct/admin-owner/'+createHash('sha256').update(owner.user.id).digest('hex');
 const records=new Map([[markerKey,{emailHash:createHash('sha256').update('owner@example.test').digest('hex')}]]);
 const ownerEnv={...env,VIBEGO_NATIVE_UPDATE_OWNER_ID:'',VIBEGO_NATIVE_UPDATE_OWNER_MODE:'verified-google',VIBE_ADMIN_GOOGLE_EMAIL:'owner@example.test'};
 const gate=createVerifiedGoogleOwnerGate({env:ownerEnv,open:async()=>({store:{get:async k=>records.get(k)}})});
 const h=createNativeUpdateChannel({env:ownerEnv,ownerGate:gate,storeFactory:factory});
 assert.equal((await invoke(h,'update',23,{native:true,user:{id:'other'},email:'owner@example.test'})).code,403);
 assert.equal(state.calls.length,0);
 assert.equal((await invoke(h,'update')).body.available,true);
 records.clear();assert.equal((await invoke(h,'update')).code,403);
});
test('Railway-compatible object privacy probe denies publicly accessible manifest or APK before response',async()=>{
 const {factory}=fixture();const known=[];
 const stream=value=>(async function*(){yield value})();
 let publicName='';
 const send=async(op,params)=>{
  if(op==='HeadObjectCommand')return {ContentLength:b.length,ContentType:'application/vnd.android.package-archive'};
  if(op==='GetObjectCommand'){const bytes=params.Key.endsWith('manifest.json')?Buffer.from(JSON.stringify(release)):b;return {ContentLength:bytes.length,Body:stream(bytes)};}
  throw Error('unexpected command');
 };
 const h=createNativeUpdateChannel({env:{...env,VIBEGO_NATIVE_UPDATE_BACKEND:'s3'},storeFactory:()=>createS3ReleaseStore({bucket,send,anonymousProbe:async n=>{known.push(n);if(n===publicName)throw Error('public');}})});
 assert.equal((await invoke(h,'update')).body.available,true);assert.deepEqual(known,['manifest.json',name]);
 publicName=name;assert.equal((await invoke(h,'update')).code,503);
 publicName='manifest.json';assert.equal((await invoke(h,'update')).code,503);
});
test('revoked native session cannot receive manifest or completed download',async()=>{
 const {factory}=fixture();const h=createNativeUpdateChannel({env,storeFactory:factory});
 for(const action of ['update','update-download']){
  let calls=0;const r=response();await h({body:{packageName:PACKAGE,versionCode:action==='update'?23:24,sha256:hash}},r,owner,action,async()=>++calls===1);
  assert.equal(r.code,401);assert.ok(!Buffer.isBuffer(r.body));
 }
});

import {createWebSessions} from "../api/_lib/web-session.js";
test('actual native handler opens disabled-release baseline only to verified existing Google owner marker',async()=>{
 const {createHash}=await import('node:crypto');
 const keys=['VIBEGO_NATIVE_UPDATE_ENABLED','VIBEGO_NATIVE_UPDATE_RELEASE_ENABLED','VIBEGO_NATIVE_UPDATE_OWNER_MODE','VIBEGO_NATIVE_UPDATE_OWNER_ID','VIBE_ADMIN_GOOGLE_EMAIL'];
 const old=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 process.env.VIBEGO_NATIVE_UPDATE_ENABLED='true';process.env.VIBEGO_NATIVE_UPDATE_RELEASE_ENABLED='false';process.env.VIBEGO_NATIVE_UPDATE_OWNER_MODE='verified-google';
 delete process.env.VIBEGO_NATIVE_UPDATE_OWNER_ID;process.env.VIBE_ADMIN_GOOGLE_EMAIL='owner@example.test';
 const records=new Map(),store={get:async k=>records.get(k)||null,put:async(k,v)=>{if(records.has(k))return false;records.set(k,v);return true},remove:async k=>records.delete(k)};
 const hash=v=>createHash('sha256').update(v).digest('hex');
 records.set('direct/admin-owner/'+hash('fixture-owner'),{emailHash:hash('owner@example.test')});
 const firebase={config:()=>({}),identity:async v=>({id:v}),resolve:async v=>({id:v.id,first_name:'Fixture'})};
 const auth=createWebSessions({member:async()=>true,openSessions:async()=>({store}),firebase});
 const req=(action,body,headers={},path='/api/'+action)=>({method:'POST',path,body,params:{action},ip:'127.0.0.1',get:k=>({host:'vibego.uz',...headers})[k],is:k=>k==='application/json'});
 const res=()=>({code:200,set(){},status(n){this.code=n;return this},setHeader(k,v){if(k==='Set-Cookie')this.cookie=v},json(v){this.value=v;return this}});
 const site=(action,body,h={})=>auth.handle(req(action,body,{origin:'https://vibego.uz',...h}),res());
 const native=(action,body,t)=>auth.nativeHandle(req(action,body,t?{authorization:'Bearer '+t}:{},'/api/native/'+action),res());
 const login=async id=>{const w=await site('auth-firebase',{idToken:id});assert.equal(w.code,200);const pair=await site('native-pair',{key:w.value.account.initData},{cookie:w.cookie.split(';')[0]});assert.equal(pair.code,200);return (await native('login',{code:pair.value.code})).value.token};
 try{
  const body={packageName:'uz.vibego.nativepreview.didittest',versionCode:27};
  assert.equal((await native('update',body)).code,401);
  const own=await login('fixture-owner'),other=await login('fixture-other');
  assert.equal((await native('update',body,other)).code,403);
  const r=await native('update',body,own);assert.equal(r.code,200);assert.deepEqual(r.value,{ok:true,available:false});
  records.delete('direct/admin-owner/'+hash('fixture-owner'));assert.equal((await native('update',body,own)).code,403);
 }finally{auth.close();for(const k of keys){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k]}}
});


test('disconnect during storage read releases download slot only after work settles',async()=>{
 let start,releaseRead;const started=new Promise(r=>start=r),gate=new Promise(r=>releaseRead=r);
 let reads=0;
 const h=createNativeUpdateChannel({env,storeFactory:()=>({verifyPrivate:async()=>{},info:async()=>b.length,read:async n=>{
  if(n==='manifest.json')return Buffer.from(JSON.stringify(release));
  if(++reads===1){start();await gate;}return b;
 }})});
 const r=Object.assign(new EventEmitter(),response());
 const first=h({body:{packageName:PACKAGE,versionCode:24,sha256:hash}},r,owner,'update-download');
 await started;r.destroyed=true;r.emit('close');
 assert.equal((await invoke(h,'update-download',24,owner,hash)).code,429);
 releaseRead();await first;assert.equal(r.body,null);
 const next=await invoke(h,'update-download',24,owner,hash);assert.equal(next.code,200);assert.deepEqual(next.body,b);
 assert.equal(next.heads['Content-Length'],String(b.length));assert.equal(next.heads['Content-Encoding'],'identity');assert.match(next.heads['Cache-Control'],/no-transform/);
});

test('open response retains download slot until finish; already closed request never locks it',async()=>{
 const {handler:h}=fixture();const req={body:{packageName:PACKAGE,versionCode:24,sha256:hash}};
 const closed=Object.assign(new EventEmitter(),response(),{destroyed:true});
 await h(req,closed,owner,'update-download');assert.equal(closed.body,null);
 const r=Object.assign(new EventEmitter(),response());await h(req,r,owner,'update-download');assert.deepEqual(r.body,b);
 assert.equal((await invoke(h,'update-download',24,owner,hash)).code,429);
 r.emit('finish');assert.deepEqual((await invoke(h,'update-download',24,owner,hash)).body,b);
});
