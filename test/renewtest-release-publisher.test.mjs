import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import express from 'express';
import http from 'node:http';
import {createRenewtestReleasePublisher,createRenewtestPublishStore} from '../api/_lib/renewtest-release-publisher.mjs';
import {RENEWTEST_PACKAGE,RENEWTEST_SIGNER,RENEWTEST_PREFIX,createRenewtestUpdateChannel} from '../api/_lib/renewtest-update-channel.mjs';
import {PREFIX as OLD_PREFIX} from '../api/_lib/native-update-channel.mjs';

const t=Date.now(),token='A'.repeat(43),bytes=Buffer.from('fixture APK; actual deployment must use locally verified signed 33 artifact');
const sha=v=>createHash('sha256').update(v).digest('hex'),hash=sha(bytes),bucket='existing-films-bucket';
const env={VIBEGO_RENEWTEST_PUBLISH_ENABLED:'true',VIBEGO_RENEWTEST_UPDATE_RELEASE_ENABLED:'false',VIBEGO_RENEWTEST_PUBLISH_TOKEN_SHA256:sha(token),VIBEGO_RENEWTEST_PUBLISH_EXPIRES_AT:String(t+600000),VIBEGO_RENEWTEST_PUBLISH_SHA256:hash,VIBEGO_RENEWTEST_PUBLISH_SIZE_BYTES:String(bytes.length),VIBEGO_NATIVE_UPDATE_BACKEND:'s3',VIBEGO_NATIVE_UPDATE_BUCKET:bucket,FILMS_S3_BUCKET:bucket};
const apk=RENEWTEST_PREFIX+'33-'+hash+'.apk',manifest=RENEWTEST_PREFIX+'manifest.json';
const viewer={native:true,provider:'google',user:{id:'vibe_'+'1'.repeat(32)}};
const fakeRes=()=>({code:200,headers:{},set(k,v){this.headers[k]=v;return this},status(n){this.code=n;return this},json(v){this.body=v;return this},send(v){this.body=v;return this}});
function fixture(extra={}){
 const objects=new Map([[OLD_PREFIX+'manifest.json',{bytes:Buffer.from('old channel unchanged'),type:'application/json'}]]);
 const claims=new Map(),events=[];let reads=0,writes=0;const state={publicName:'',badReadback:false,failPut:false,preflightFailure:false};
 const store={get:async k=>claims.get(k)||null,put:async(k,v,overwrite)=>{if(!overwrite&&claims.has(k))return false;claims.set(k,v);return true}};
 const storage=()=>createRenewtestPublishStore({bucket,anonymousProbe:async(n,key)=>{
  events.push({op:'anon',key});if(key===state.publicName)throw Error('public');
 },send:async(op,p)=>{
  events.push({op,key:p.Key});assert.equal(p.Bucket,bucket);assert.ok(p.Key.startsWith(RENEWTEST_PREFIX));assert.ok(!p.Key.startsWith(OLD_PREFIX));
  const o=objects.get(p.Key);
  if(op==='HeadObjectCommand'){if(!o){const e=Error('missing');e.name='NotFound';throw e}return {ContentLength:o.bytes.length,ContentType:o.type};}
  if(op==='PutObjectCommand'){
   assert.equal(p.IfNoneMatch,'*');assert.equal(p.ContentLength,p.Body.length);
   if(o||state.failPut)throw Error('conditional write failed');
   objects.set(p.Key,{bytes:Buffer.from(p.Body),type:p.ContentType});writes++;return {};
  }
  if(op==='GetObjectCommand'){
   if(!o)throw Error('missing');
   const payload=state.badReadback&&p.Key===apk?Buffer.alloc(o.bytes.length,0):o.bytes;
   return {ContentLength:payload.length,ContentType:o.type,Body:(async function*(){yield payload;})()};
  }
  throw Error('unexpected');
 }});
 const handler=createRenewtestReleasePublisher({env:{...env},now:()=>t,ready:()=>true,open:async()=>({store}),storeFactory:storage,...extra});
 const req=(headers={},body=bytes)=>({
  method:'POST',get:k=>({host:'vibego.uz','x-forwarded-proto':'https',authorization:'Bearer '+token,'content-type':'application/vnd.android.package-archive','content-length':String(bytes.length),...headers})[k],
  async *[Symbol.asyncIterator](){reads++;yield body;}
 });
 return {handler,objects,claims,events,storage,state,req,get reads(){return reads},get writes(){return writes},async send(headers={},body=bytes){const r=fakeRes();await handler(req(headers,body),r);return r}};
}
test('Disabled, expired, long-window, wrong auth, HTTP/noncanonical source or malformed headers rejected before body and storage',async()=>{
 for(const cfg of [{...env,VIBEGO_RENEWTEST_PUBLISH_ENABLED:'false'},{...env,VIBEGO_RENEWTEST_UPDATE_RELEASE_ENABLED:'true'},{...env,VIBEGO_RENEWTEST_PUBLISH_EXPIRES_AT:String(t-1)},{...env,VIBEGO_RENEWTEST_PUBLISH_EXPIRES_AT:String(t+900001)}]){
  const f=fixture({env:cfg});assert.equal((await f.send()).code,404);assert.equal(f.reads,0);assert.equal(f.events.length,0);
 }
 const f=fixture();
 for(const h of [{authorization:'Bearer '+'B'.repeat(43)}, {'x-forwarded-proto':'http'}, {host:'other.example'}, {origin:'https://vibego.uz'}, {cookie:'sid=abc'}])assert.equal((await f.send(h)).code,404);
 for(const h of [{'content-type':'application/json'},{'content-length':'0'},{'content-encoding':'gzip'},{'transfer-encoding':'chunked'}])assert.equal((await f.send(h)).code,400);
 assert.equal(f.reads,0);assert.equal(f.events.length,0);assert.equal(f.writes,0);
});
test('Exact hash and size before one-time claim; failed body cannot write objects or manifest',async()=>{
 const f=fixture();assert.equal((await f.send({},Buffer.alloc(bytes.length,0))).code,400);
 assert.equal(f.claims.size,0);assert.equal(f.writes,0);
 assert.equal((await f.send({},bytes.subarray(0,3))).code,503);assert.equal(f.claims.size,0);assert.equal(f.writes,0);
});
test('First private conditional publish verifies full APK readback before immutable manifest, exactly 33 signer metadata, rejects reuse',async()=>{
 const f=fixture();const result=await f.send();assert.equal(result.code,200);
 assert.deepEqual(result.body,{ok:true,versionCode:33,versionName:'3.1.1-test',packageName:RENEWTEST_PACKAGE,signerSha256:RENEWTEST_SIGNER,sha256:hash,sizeBytes:bytes.length,verified:true});
 assert.equal(f.writes,2);assert.equal(f.claims.size,1);assert.equal([...f.claims.values()][0].status,'complete');
 const apkRead=f.events.findIndex(x=>x.op==='GetObjectCommand'&&x.key===apk),manifestWrite=f.events.findIndex(x=>x.op==='PutObjectCommand'&&x.key===manifest);
 assert.ok(apkRead>=0&&manifestWrite>apkRead);
 assert.ok(f.events.some(x=>x.op==='anon'&&x.key===apk));assert.ok(f.events.some(x=>x.op==='anon'&&x.key===manifest));
 assert.deepEqual(f.objects.get(apk).bytes,bytes);
 const j=JSON.parse(f.objects.get(manifest).bytes.toString());assert.equal(j.sha256,hash);assert.equal(j.signerSha256,RENEWTEST_SIGNER);
 const reads=f.reads;assert.equal((await f.send()).code,409);assert.equal(f.reads,reads);assert.equal(f.writes,2);
 assert.equal(f.objects.get(OLD_PREFIX+'manifest.json').bytes.toString(),'old channel unchanged');
});
test('Public APK or wrong full readback stops before manifest, failed/uncertain claim refuses retries',async()=>{
 for(const problem of ['public','wrong']){
  const f=fixture();if(problem==='public')f.state.publicName=apk;else f.state.badReadback=true;
  assert.equal((await f.send()).code,503);assert.ok(f.objects.has(apk));assert.ok(!f.objects.has(manifest));assert.equal(f.claims.size,1);
  const reads=f.reads;assert.equal((await f.send()).code,409);assert.equal(f.reads,reads);
 }
});
test('Preexisting object refuses publication without overwrite; provider rejects conditional create safely',async()=>{
 let f=fixture();f.objects.set(manifest,{bytes:Buffer.from('previous'),type:'application/json'});
 assert.equal((await f.send()).code,503);assert.equal(f.writes,0);assert.equal(f.reads,0);
 f=fixture();f.state.failPut=true;assert.equal((await f.send()).code,503);assert.equal(f.writes,0);assert.equal(f.claims.size,1);assert.equal((await f.send()).code,409);
});
test('Actual Express raw POST route runs before JSON parser and tenant authorization; binary success after exact checks',async()=>{
 const f=fixture(),app=express();app.post('/api/native/renewtest-publish',f.handler);app.use(express.json({limit:'1kb'}));
 const server=app.listen(0,'127.0.0.1');await new Promise((r,e)=>server.once('listening',r).once('error',e));
 try{
  const headers={Host:'vibego.uz','X-Forwarded-Proto':'https','Content-Type':'application/octet-stream','Content-Length':bytes.length};
  const post=authorization=>new Promise((resolve,reject)=>{
   const request=http.request({hostname:'127.0.0.1',port:server.address().port,path:'/api/native/renewtest-publish',method:'POST',headers:{...headers,...(authorization?{Authorization:'Bearer '+token}:{})}},response=>{
    const parts=[];response.on('data',x=>parts.push(x));response.on('end',()=>resolve({status:response.statusCode,json:JSON.parse(Buffer.concat(parts).toString())}));response.on('error',reject);
   });request.on('error',reject);request.end(bytes);
  });
  const denied=await post(false);assert.equal(denied.status,404);
  const ok=await post(true);assert.equal(ok.status,200);assert.equal(ok.json.verified,true);
  const repeat=await post(true);assert.equal(repeat.status,409);
 }finally{server.close()}
});
