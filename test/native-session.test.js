import test from 'node:test';
import assert from 'node:assert/strict';
import {createWebSessions} from '../api/_lib/web-session.js';
test('native transfer code and token are one-use, scoped, separately revocable and durable',async()=>{
 let time=Date.now();
 const records=new Map(),store={get:async k=>records.get(k)||null,put:async(k,v)=>{if(records.has(k))return false;records.set(k,v);return true},remove:async k=>records.delete(k)};
 const firebase={config:()=>({}),identity:async()=>({}),resolve:async()=>({id:'vibe_1234567890abcdef1234567890abcdef',first_name:'Sinov'})};
 const make=()=>createWebSessions({member:async()=>true,now:()=>time,openSessions:async()=>({store}),firebase});
 let auth=make();
 const makeReq=(action,body,headers={},path='/api/'+action)=>({method:'POST',path,body,params:{action},ip:'127.0.0.1',get:k=>({host:'vibego.uz',...headers})[k],is:k=>k==='application/json'});
 const res=()=>({code:200,set(){},status(n){this.code=n;return this},setHeader(k,v){if(k==='Set-Cookie')this.cookie=v},json(v){this.value=v;return this}});
 const site=async(action,body,headers={})=>auth.handle(makeReq(action,body,{origin:'https://vibego.uz',...headers}),res());
 const native=async(action,body,headers={})=>auth.nativeHandle(makeReq(action,body,headers,'/api/native/'+action),res());
 const access=async(endpoint,body,token)=>{const r=makeReq(endpoint,body,{authorization:'Bearer '+token}),out=res();await auth.middleware(r,out,()=>{out.user=r.siteViewer;out.active=r.siteActive;});return out;};
 try{
  const log=await site('auth-firebase',{idToken:'fake-test'});
  assert.equal(log.code,200);assert.ok(log.cookie);const cookie=log.cookie.split(';')[0],key=log.value.account.initData;
  assert.equal((await site('native-pair',{key:'bad'},{cookie})).code,403);
  const pair=await site('native-pair',{key},{cookie});assert.match(pair.value.code,/^[A-F0-9]{16}$/);
  assert.equal((await native('login',{code:pair.value.code},{origin:'https://vibego.uz'})).code,403);
  const app=await native('login',{code:pair.value.code});assert.equal(app.code,200);const token=app.value.token;assert.match(token,/^[A-Za-z0-9_-]{43}$/);
  assert.equal((await native('login',{code:pair.value.code})).code,401);
  assert.equal((await access('site-preferences',{action:'get'},token)).user.id,app.value.user.id);
  assert.equal((await access('profile',{action:'remove'},token)).code,403);
  assert.equal((await access('site-premium',{action:'gift'},token)).code,403);
  assert.equal((await access('admin',{action:'list'},token)).code,403);
  assert.equal((await access('stories',{action:'admin_details'},token)).code,403);
  assert.equal(await auth.account(makeReq('account',{}, {cookie:'__Host-vibe_web='+token})),null);
  auth.close();auth=make();
  assert.equal((await native('account',{}, {authorization:'Bearer '+token})).value.user.id,app.value.user.id);
  assert.equal((await access('site-feed',{action:'list'},token)).user.id,app.value.user.id);
  await native('logout',{}, {authorization:'Bearer '+token});
  assert.equal((await access('site-preferences',{action:'get'},token)).code,401);
  assert.ok(await auth.account(makeReq('account',{}, {cookie})));
  const expire=await site('native-pair',{key},{cookie});time+=120001;
  assert.equal((await native('login',{code:expire.value.code})).code,401);
 }finally{auth.close()}
});
