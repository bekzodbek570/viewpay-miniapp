import {test} from 'node:test';
import assert from 'node:assert/strict';
import {firebasePublicConfig,createFirebaseAuth} from '../api/_lib/web-firebase.js';
import {createWebSessions} from '../api/_lib/web-session.js';
const t=Date.parse('2026-12-22T06:00:00Z'),now=()=>t,s=Math.floor(t/1000);
const cfg={projectId:'vibego-auth',apiKey:'AIzaSyTEST_KEY_1234567890123456789',authDomain:'vibego-auth.firebaseapp.com',appId:'1:123:web:abcd'};
const claims=(subject='1234')=>({aud:cfg.projectId,iss:'https://securetoken.google.com/'+cfg.projectId,sub:'firebase-user',exp:s+600,auth_time:s,email_verified:true,email:'test@example.com',name:'Test User',firebase:{sign_in_provider:'google.com',identities:{'google.com':[subject]}}});
function fixture(){
 const records=new Map();
 const store={get:async k=>records.get(k)||null,put:async(k,v,replace=false)=>{if(!replace&&records.has(k))return false;records.set(k,v);return true},remove:async k=>records.delete(k)};
 const open=async()=>({store});
 let data=claims(),reject=false;
 const firebase=createFirebaseAuth({config:()=>cfg,now,open,verify:async()=>{if(reject)throw Error('signature');return data}});
 return {firebase,open,records,set:v=>data=v,throwSig:()=>reject=true};
}
test('Only explicit valid Firebase config enables Google sign-in',()=>{
 const env={VIBE_AUTH_FIREBASE_PROJECT_ID:cfg.projectId,VIBE_AUTH_FIREBASE_API_KEY:cfg.apiKey,VIBE_AUTH_FIREBASE_AUTH_DOMAIN:cfg.authDomain,VIBE_AUTH_FIREBASE_APP_ID:cfg.appId};
 assert.equal(firebasePublicConfig(env),null);
 assert.deepEqual(firebasePublicConfig({...env,VIBE_AUTH_FIREBASE_ENABLED:'true'}),cfg);
 assert.equal(firebasePublicConfig({...env,VIBE_AUTH_FIREBASE_ENABLED:'true',VIBE_AUTH_FIREBASE_AUTH_DOMAIN:'evil.example'}),null);
});
test('Reject invalid claims and verifier failures',async()=>{
 const x=fixture();
 for(const bad of [{aud:'other'},{iss:'https://evil'},{exp:s},{auth_time:s-301},{auth_time:s+31},{email_verified:false},{email:''},{sub:''},{firebase:{sign_in_provider:'password',identities:{'google.com':['1234']}}},{firebase:{sign_in_provider:'google.com',identities:{'google.com':['1234','5678']}}}]){
  x.set({...claims(),...bad});await assert.rejects(x.firebase.identity('aaa.bbb.ccc'));
 }
 x.set(claims());x.throwSig();await assert.rejects(x.firebase.identity('aaa.bbb.ccc'));
});
test('The same Google account resolves once and different subjects remain distinct',async()=>{
 const x=fixture(),v=await x.firebase.identity('aaa.bbb.ccc');
 const results=await Promise.all([x.firebase.resolve(v),x.firebase.resolve(v)]);
 assert.equal(results[0].id,results[1].id);assert.match(results[0].id,/^vibe_[a-f0-9]{32}$/);
 x.set({...claims(),email:'renamed@example.com',sub:'new-firebase-id'});
 assert.equal((await x.firebase.resolve(await x.firebase.identity('aaa.bbb.ccc'))).id,results[0].id);
 x.set(claims('5678'));assert.notEqual((await x.firebase.resolve(await x.firebase.identity('aaa.bbb.ccc'))).id,results[0].id);
 assert.equal(x.records.size,2);
});
test('Explicit linking preserves old profile and conflicting link is rejected',async()=>{
 const x=fixture(),v=await x.firebase.identity('aaa.bbb.ccc');
 const owner={id:12345,first_name:'Old'};
 assert.deepEqual(await x.firebase.resolve(v,owner),owner);assert.deepEqual(await x.firebase.resolve(v),owner);
 await assert.rejects(x.firebase.resolve(v,{id:5}));
});
const mockProviders={options:()=>({google:false,email:false}),prune(){}};
const mockPasskeys={prune(){},begin:async()=>({flow:'a'.repeat(43)}),finish:async()=>({id:12345,first_name:'Old'})};
function req(action,body={},cookie='',origin='https://vibego.uz',host='vibego.uz'){
 const headers={host,origin,cookie,'sec-fetch-site':origin==='https://'+host?'same-origin':'cross-site'};
 return {params:{action},body,get:k=>headers[k.toLowerCase()],is:()=>true,ip:'127.0.0.1'};
}
function response(){return {code:200,headers:{},set(k,v){this.headers[k]=v;return this},setHeader(k,v){this.headers[k]=v;return this},status(c){this.code=c;return this},json(b){this.data=b;return this},sendStatus(c){this.code=c;return this}}}
test('Firebase login establishes a durable Lax session, rejects cross-site and unverified login',async()=>{
 const x=fixture(),opts={member:async()=>true,now,providers:mockProviders,passkeys:mockPasskeys,openSessions:x.open,firebase:x.firebase};
 const a=createWebSessions(opts);
 try{
  let res=response();await a.handle(req('auth-firebase',{idToken:'aaa.bbb.ccc'},'', 'https://evil.test'),res);assert.equal(res.code,403);
  res=response();await a.handle(req('auth-firebase',{idToken:'bad'}),res);assert.equal(res.code,401);
  res=response();await a.handle(req('auth-firebase',{idToken:'aaa.bbb.ccc'}),res);assert.equal(res.code,200);
  assert.match(res.headers['Set-Cookie'],/Max-Age=2592000; Secure; HttpOnly; SameSite=Lax/);
  const c=res.headers['Set-Cookie'].split(';')[0],id=res.data.account.initDataUnsafe.user.id;
  const fresh=createWebSessions(opts);
  try{assert.equal((await fresh.account(req('',{},c))).initDataUnsafe.user.id,id)}
  finally{fresh.close()}
 }finally{a.close()}
});
test('Existing account linking requires current cookie and key; no guest can choose a target ID',async()=>{
 const x=fixture(),opts={member:async()=>true,now,providers:mockProviders,passkeys:mockPasskeys,openSessions:x.open,firebase:x.firebase};
 const a=createWebSessions(opts);
 try{
  let res=response();await a.handle(req('auth-firebase',{idToken:'aaa.bbb.ccc',link:true,key:'madeup',user:{id:12345}}),res);assert.equal(res.code,403);
  res=response();await a.handle(req('passkey-finish',{flow:'a'.repeat(43)},'__Host-vibe_passkey='+'a'.repeat(43)),res);assert.equal(res.code,200);
  const cookie=res.headers['Set-Cookie'].split(';')[0],key=res.data.account.initData;
  res=response();await a.handle(req('auth-firebase',{idToken:'aaa.bbb.ccc',link:true,key:'wrong'},cookie),res);assert.equal(res.code,403);
  res=response();await a.handle(req('auth-firebase',{idToken:'aaa.bbb.ccc',link:true,key},cookie),res);assert.equal(res.code,200);assert.equal(res.data.linked,true);
  res=response();await a.handle(req('auth-firebase',{idToken:'aaa.bbb.ccc'}),res);assert.equal(res.data.account.initDataUnsafe.user.id,12345);
 }finally{a.close()}
});
