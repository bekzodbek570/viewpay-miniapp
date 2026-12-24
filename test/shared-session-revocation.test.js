import test from 'node:test';
import assert from 'node:assert/strict';
import {createWebSessions} from '../api/_lib/web-session.js';
test('HTTP-verified native and web socket guards observe cross-replica logout from shared store',async()=>{
 const records=new Map(),store={get:async k=>records.get(k)||null,put:async(k,v)=>{if(records.has(k))return false;records.set(k,v);return true},remove:async k=>records.delete(k)};
 const firebase={config:()=>({}),identity:async()=>({}),resolve:async()=>({id:'vibe_'+'f'.repeat(32),first_name:'Fixture'})};
 const make=()=>createWebSessions({member:async()=>true,openSessions:async()=>({store}),firebase});
 const a=make(),b=make();
 const req=(action,body,headers={},path='/api/'+action)=>({method:'POST',path,body,params:{action},ip:'127.0.0.1',get:k=>({host:'vibego.uz',...headers})[k],is:k=>k==='application/json'});
 const res=()=>({code:200,set(){},status(n){this.code=n;return this},setHeader(k,v){if(k==='Set-Cookie')this.cookie=v},json(v){this.value=v;return this}});
 const site=(instance,action,body,headers={})=>instance.handle(req(action,body,{origin:'https://vibego.uz',...headers}),res());
 const native=(instance,action,body,headers={})=>instance.nativeHandle(req(action,body,headers,'/api/native/'+action),res());
 try{
  const login=await site(a,'auth-firebase',{idToken:'fixture'}),cookie=login.cookie.split(';')[0],key=login.value.account.initData;
  const pair=await site(a,'native-pair',{key},{cookie});
  const app=await native(a,'login',{code:pair.value.code}),token=app.value.token;
  const message=req('vibe-chat',{action:'connect'},{authorization:'Bearer '+token}),web=req('vibe-chat',{action:'connect',initData:key},{origin:'https://vibego.uz',cookie});
  await a.middleware(message,res(),()=>{});await a.middleware(web,res(),()=>{});
  assert.equal(await message.siteSessionFresh(),true);assert.equal(await web.siteSessionFresh(),true);
  // A socket's local cache still thinks it is active until the authoritative guard runs.
  await native(b,'logout',{}, {authorization:'Bearer '+token});
  assert.equal(message.siteActive(),true);
  assert.equal(await message.siteSessionFresh(),false);
  assert.equal(message.siteActive(),false);
  assert.equal(await web.siteSessionFresh(),true);
  await site(b,'logout',{key},{cookie});
  assert.equal(await web.siteSessionFresh(),false);assert.equal(web.siteActive(),false);
 }finally{a.close();b.close()}
});
