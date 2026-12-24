import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import sharp from 'sharp';
import {createHmac} from 'node:crypto';
import dating,{ownDatingDTO,publicDatingDTO} from '../api/dating.js';
import {createWebSessions} from '../api/_lib/web-session.js';
import {datingPreferences} from '../api/_lib/dating-preferences.js';
const owner='12345';
const day=new Date().toISOString().slice(0,10),birth=(+day.slice(0,4)-25)+day.slice(4);
const photo=async()=> 'data:image/jpeg;base64,'+(await sharp({create:{width:48,height:48,channels:3,background:'#224488'}}).jpeg().toBuffer()).toString('base64');
const unverified=x=>{assert.equal(x.verification_status,'unverified');assert.equal(x.identity_verified,false);assert.equal(x.marital_status_verified,false);};

test('actual native bearer + HTTP /api/dating plain enrollment checks consent, exact adult age, photo and no biometric data; preserves server-owned fields',async t=>{
 const keys=['TELEGRAM_BOT_TOKEN','SUPABASE_URL','SUPABASE_SECRET_KEY','SUPABASE_SERVICE_KEY','SUPABASE_SERVICE_ROLE_KEY'];
 const old=new Map(keys.map(k=>[k,process.env[k]])),realFetch=globalThis.fetch,oldClaimed=datingPreferences.claimed;
 Object.assign(process.env,{TELEGRAM_BOT_TOKEN:'synthetic-token',SUPABASE_URL:'https://example.test',SUPABASE_SERVICE_KEY:'synthetic-only'});delete process.env.SUPABASE_SECRET_KEY;delete process.env.SUPABASE_SERVICE_ROLE_KEY;
 t.after(()=>{globalThis.fetch=realFetch;datingPreferences.claimed=oldClaimed;for(const [k,v] of old)v===undefined?delete process.env[k]:process.env[k]=v;});
 datingPreferences.claimed=async()=>false;
 let record=null,writes=0,delBeforePatch=false,conflictCreate=false,unconfirmed=false;
 globalThis.fetch=async(url,options)=>{
   const u=new URL(url);assert.equal(u.origin,'https://example.test');assert.equal(u.pathname,'/rest/v1/dating_profiles');
   if(options.method==='GET'){assert.equal(u.searchParams.get('telegram_id'),'eq.'+owner);return Response.json(record?[record]:[]);}
   writes++;
   if(options.method==='POST'){
     assert.match(options.headers.Prefer,/resolution=ignore-duplicates/);
     const r=JSON.parse(options.body);assert.equal(r.telegram_id,owner);
     for(const bad of ['selfie','face_template','is_admin','is_premium','is_verified','verification_status','identity_verified','marital_status_verified','is_spam'])assert.equal(Object.hasOwn(r,bad),false);
     if(conflictCreate||record)return Response.json([]);
     record={...r,is_spam:false,is_premium:false};return Response.json(unconfirmed?[{...record,telegram_id:'9999'}]:[record]);
   }
   assert.equal(options.method,'PATCH');assert.equal(u.searchParams.get('telegram_id'),'eq.'+owner);assert.equal(u.searchParams.get('age'),'eq.25');assert.equal(u.searchParams.get('gender'),'eq.male');
   assert.match(u.searchParams.get('is_spam'),/^(eq.false|is.null)$/);
   const patch=JSON.parse(options.body);
   for(const bad of ['telegram_id','age','gender','birth_date','owner_consent','profile_for','is_active','is_admin','verification_status','is_premium','selfie'])assert.equal(Object.hasOwn(patch,bad),false);
   if(delBeforePatch){record=null;return Response.json([])}
   record={...record,...patch};return Response.json([record]);
 };
 const records=new Map(),store={get:async k=>records.get(k)||null,put:async(k,v,replace)=>{if(!replace&&records.has(k))return false;records.set(k,v);return true},remove:async k=>records.delete(k)};
 const firebase={config:()=>({}),identity:async()=>({}),resolve:async()=>({id:owner,first_name:'Synthetic'})};
 const auth=createWebSessions({member:async()=>true,openSessions:async()=>({store}),firebase});
 t.after(()=>auth.close());
 const app=express();app.use(express.json({limit:'512kb'}));
 app.post('/api/site/:action',auth.handle);app.post('/api/native/:action',auth.nativeHandle);app.post('/api/dating',auth.middleware,dating);
 const srv=app.listen(0,'127.0.0.1');t.after(()=>srv.close());await new Promise(r=>srv.once('listening',r));
 const base='http://127.0.0.1:'+srv.address().port;
 const post=(path,body,headers={})=>realFetch(base+path,{method:'POST',headers:{Host:'vibego.uz','Content-Type':'application/json',...headers},body:JSON.stringify(body)});
 // Bootstrap the bearer through real session handlers using a synthetic
 // trusted host/origin (loopback HTTP itself cannot present a real TLS host).
 const authReq=(action,body,headers={},path='/api/site/'+action)=>({method:'POST',path,body,params:{action},ip:'127.0.0.1',get:k=>({host:'vibego.uz',...headers})[k],is:k=>k==='application/json'});
 const authRes=()=>({code:200,set(){},status(n){this.code=n;return this},setHeader(k,v){if(k==='Set-Cookie')this.cookie=v},json(v){this.value=v;return this}});
 const login=await auth.handle(authReq('auth-firebase',{idToken:'synthetic'},{origin:'https://vibego.uz'}),authRes());assert.equal(login.code,200);
 const cookie=login.cookie.split(';')[0],key=login.value.account.initData;
 const pair=await auth.handle(authReq('native-pair',{key},{origin:'https://vibego.uz',cookie}),authRes());assert.equal(pair.code,200);
 const native=await auth.nativeHandle(authReq('login',{code:pair.value.code},{},'/api/native/login'),authRes());assert.equal(native.code,200);
 const token=native.value.token;
 const send=async body=>{const r=await post('/api/dating',body,{Authorization:'Bearer '+token});return {status:r.status,body:await r.json()}};
 const ordinary={display_name:'Synthetic Test',age:25,gender:'male',city:'Toshkent',birth_date:birth,profile_for:'self',owner_consent:true,looking_for:'women',photo_url:await photo(),family_status:'single'};
 const create=(profile=ordinary,other={})=>({action:'profile',profile_data_consent:true,profile,...other});
 assert.equal((await post('/api/dating',create())).status,401);
 assert.equal((await send({action:'verification_begin',photo:'test'})).status,403);
 assert.equal((await send(create({...ordinary,owner_consent:false}))).status,403);
 assert.equal((await send(create(ordinary,{profile_data_consent:false}))).status,403);
 assert.equal((await send(create({...ordinary,birth_date:'2000-02-31'}))).status,400);
 assert.equal((await send(create({...ordinary,age:15,birth_date:(+day.slice(0,4)-15)+day.slice(4)}))).status,403);
 assert.equal((await send(create({...ordinary,age:26}))).status,403);
 assert.equal((await send(create({...ordinary,profile_for:'relative'}))).status,403);
 assert.equal((await send(create({...ordinary,photo_url:''}))).body.code,'PHOTO_REQUIRED');
 assert.equal((await send(create({...ordinary,photo_url:'data:image/jpeg;base64,AAAA'}))).status,400);
 assert.equal((await send(create({...ordinary,photo_url:'https://other.example/person.jpg'}))).status,400);
 assert.equal((await send(create({...ordinary,selfie:'test'}))).body.code,'BIOMETRIC_NOT_ACCEPTED');
 assert.equal((await send(create(ordinary,{face_template:'test'}))).body.code,'BIOMETRIC_NOT_ACCEPTED');
 assert.equal((await send(create({...ordinary,religion:'test'}))).body.code,'SENSITIVE_FIELDS_NOT_ACCEPTED');
 assert.equal((await send(create({...ordinary,gender:'female'}))).status,403); // existing policy retained
 assert.equal(writes,0);
 conflictCreate=true;assert.equal((await send(create())).body.code,'PROFILE_SAVE_CONFLICT');conflictCreate=false;assert.equal(record,null);
 const receipt=await send(create({...ordinary,telegram_id:'9999',identity_verified:true,marital_status_verified:true,verification_status:'approved',is_admin:true,is_premium:true}));
 assert.equal(receipt.status,200);assert.equal(receipt.body.success,true);unverified(receipt.body);unverified(receipt.body.profile);
 const p=receipt.body.profile;
 for(const k of ['display_name','age','birth_date','gender','city','looking_for','profile_for','owner_consent','family_status'])assert.equal(p[k],ordinary[k]);
 assert.equal(p.is_active,true);assert.equal(p.is_spam,false);assert.equal(p.telegram_id,undefined);assert.match(p.photo_url,/^data:image\/jpeg;base64,/);
 const own=await send({action:'own_profile'});assert.equal(own.status,200);unverified(own.body);assert.equal(own.body.profile.display_name,p.display_name);
 record.is_active=false;const edit=await send(create({...ordinary,display_name:'Edited',photo_url:''}));assert.equal(edit.status,200);assert.equal(edit.body.profile.is_active,false);assert.equal(record.photo_url,p.photo_url);
 delBeforePatch=true;const stale=await send(create({...ordinary,display_name:'Stale'}));assert.equal(stale.status,409);assert.equal(record,null);
 delBeforePatch=false;unconfirmed=true;assert.equal((await send(create())).body.code,'PROFILE_SAVE_UNCONFIRMED'); // never return success for mismatched DB receipt
 });

test('public and own DTOs never relay client-supplied verified marital/identity claims; matched image policy unchanged',()=>{
 const raw={telegram_id:'1',display_name:'Synthetic',age:25,verification_status:'approved',identity_verified:true,marital_status_verified:true,photo_url:'https://example.test/photo.jpg'};
 const own=ownDatingDTO(raw),pub=publicDatingDTO(raw,{profileKey:'opaque'});unverified(own);unverified(pub);assert.equal(pub.photo_url,'');assert.equal(own.telegram_id,undefined);
});

test('legacy authenticated Telegram web profile still saves without native-only JPEG requirement; no verified claims',async t=>{
 const keys=['TELEGRAM_BOT_TOKEN','SUPABASE_URL','SUPABASE_SECRET_KEY','SUPABASE_SERVICE_KEY','SUPABASE_SERVICE_ROLE_KEY'];
 const old=new Map(keys.map(k=>[k,process.env[k]])),realFetch=globalThis.fetch;
 Object.assign(process.env,{TELEGRAM_BOT_TOKEN:'legacy-synthetic-token',SUPABASE_URL:'https://example.test',SUPABASE_SERVICE_KEY:'synthetic-only'});
 delete process.env.SUPABASE_SECRET_KEY;delete process.env.SUPABASE_SERVICE_ROLE_KEY;
 t.after(()=>{globalThis.fetch=realFetch;for(const [k,v] of old)v===undefined?delete process.env[k]:process.env[k]=v;});
 let row=null;
 globalThis.fetch=async(url,opts)=>{
  const u=new URL(url);assert.equal(u.origin,'https://example.test');assert.equal(u.pathname,'/rest/v1/dating_profiles');
  if(opts.method==='GET'){assert.equal(u.searchParams.get('telegram_id'),'eq.'+owner);return Response.json(row?[row]:[]);}
  if(opts.method==='POST'){const r=JSON.parse(opts.body);assert.equal(r.telegram_id,owner);row={...r,is_spam:false};return Response.json([row]);}
  assert.equal(opts.method,'PATCH');assert.equal(u.searchParams.get('telegram_id'),'eq.'+owner);row={...row,...JSON.parse(opts.body)};return Response.json([row]);
 };
 const params=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:Number(owner)})});
 const check=[...params.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+'='+v).join('\n');
 params.set('hash',createHmac('sha256',createHmac('sha256','WebAppData').update('legacy-synthetic-token').digest()).update(check).digest('hex'));
 const app=express();app.use(express.json());app.post('/api/dating',dating);
 const srv=app.listen(0,'127.0.0.1');t.after(()=>srv.close());await new Promise(r=>srv.once('listening',r));
 const send=async profile=>{const r=await realFetch('http://127.0.0.1:'+srv.address().port+'/api/dating',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'profile',initData:params.toString(),profile})});return {status:r.status,body:await r.json()}};
 const legacy={display_name:'Legacy Test',age:25,gender:'male',city:'Test City',looking_for:'women',identity_verified:true,marital_status_verified:true};
 const saved=await send(legacy);assert.equal(saved.status,200);unverified(saved.body);assert.equal(saved.body.profile.photo_url,'');
 const edited=await send({...legacy,display_name:'Legacy Edit'});assert.equal(edited.status,200);unverified(edited.body.profile);assert.equal(edited.body.profile.display_name,'Legacy Edit');
});
