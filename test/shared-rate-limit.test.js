import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createSharedRateLimiter,clientAddress,normalizePhone,edgeGroup,writeGroup} from '../api/_lib/shared-rate-limit.js';
import {PGlite} from '@electric-sql/pglite';
const response=()=>({headers:{},statusCode:200,setHeader(k,v){this.headers[k]=v;return this},status(n){this.statusCode=n;return this},json(b){this.body=b;return this}});
const req=(path,body={},address='203.0.113.7',headers={})=>({path,method:'POST',body,socket:{remoteAddress:address},get:k=>headers[k]});
const options={url:'https://db.example.test',key:'fixture-service-key-abcdef0123456789',secret:'a'.repeat(43),verifyTelegram:()=>null};
const invoke=async(fn,r)=>{const o=response();let next=false;await fn(r,o,()=>{next=true});return {next,status:o.statusCode,headers:o.headers,body:o.body}};
test('trusted IP rules: no header trust by default; proxy allowlist and canonical IPv4/IPv6',()=>{
 const headers={'x-real-ip':'198.51.100.8'};
 assert.equal(clientAddress(req('/','','::ffff:c000:201',headers)),'192.0.2.1');
 const p=req('/','','10.0.0.1',headers);
 assert.equal(clientAddress(p),'10.0.0.1');
 assert.equal(clientAddress(p,{trustedProxy:true,trustedPeers:['10.0.0.2']}),'10.0.0.1');
 assert.equal(clientAddress(p,{trustedProxy:true,trustedPeers:['10.0.0.1']}),'198.51.100.8');
 assert.equal(clientAddress(req('/','','10.0.0.1',{'x-real-ip':'1.2.3.4, 5.6.7.8'}),{trustedProxy:true,trustedPeers:['10.0.0.1']}),'10.0.0.1');
 assert.equal(clientAddress(req('/','','2001:0DB8:0:0:0:0:0:5')),'2001:db8::5');
});
test('phone normalization cannot bypass with Russian local formatting',()=>{
 assert.equal(normalizePhone('8 (999) 123-45-67'),'+79991234567');
 assert.equal(normalizePhone('+998 90-123-45-67'),'+998901234567');
 assert.equal(normalizePhone('foo'),null);assert.equal(normalizePhone('9991234567'),null);
});
test('express path case/trailing/encoded dynamic auth segments cannot bypass grouping',()=>{
 assert.equal(edgeGroup(req('/API/NATIVE/%6cogin/')),'auth');
 assert.equal(edgeGroup(req('/api/site/google-status')),'auth-poll');
 assert.equal(edgeGroup(req('/api/native/logout')),null);
 assert.equal(edgeGroup({...req('/api/site/auth-callback'),method:'GET'}),'auth');
 assert.equal(edgeGroup(req('/api/site-preferences')),'content');
 assert.equal(writeGroup(req('/api/site-preferences',{action:'save',patch:{photo:null}})),'upload');
 assert.equal(writeGroup(req('/api/dating',{action:'chat',message:'synthetic'})),'message');
 assert.equal(writeGroup(req('/api/vibe-chat',{action:'file-part'})),'file-part');
 assert.equal(writeGroup(req('/api/site-feed',{action:'list'})),null);
});
test('fail closed on configuration, malformed responses and DB outage; logout not blocked',async()=>{
 let m=createSharedRateLimiter({...options,secret:'',fetchImpl:async()=>assert.fail('must not connect')});
 assert.equal((await invoke(m.edge,req('/api/native/login'))).status,503);
 assert.equal((await invoke(m.edge,req('/api/native/logout'))).next,true);
 for(const fetchImpl of [async()=>{throw Error('network')},async()=>({ok:false}),async()=>({ok:true,json:async()=>({allowed:'yes'})})]){
   m=createSharedRateLimiter({...options,fetchImpl});
   assert.equal((await invoke(m.edge,req('/api/native/login'))).status,503);
 }
});
test('credential targets and account identity HMAC, no client-supplied user id trusted',async()=>{
 const calls=[];
 const m=createSharedRateLimiter({...options,fetchImpl:async(u,o)=>{assert.equal(u,'https://db.example.test/rest/v1/rpc/vibe_consume_rate_limits');assert.equal(o.redirect,'error');calls.push(JSON.parse(o.body));return {ok:true,json:async()=>({allowed:true,retryAfter:0})}}});
 await invoke(m.credentials,req('/api/native-sms-trial',{phone:'8 (999) 123-45-67',op:'begin'}));
 await invoke(m.credentials,req('/api/native-sms-trial',{phone:'+79991234567',op:'begin'}));
 assert.deepEqual(calls[0],calls[1]);assert.ok(!JSON.stringify(calls).includes('79991234567'));
 await invoke(m.authenticated,req('/api/site-feed',{action:'publish',userId:'victim'}));assert.equal(calls.length,2);
 const real={...req('/api/site-feed',{action:'publish',userId:'victim'}),siteViewer:{id:'owner'}};
 await invoke(m.authenticated,real);
 await invoke(m.authenticated,{...real,body:{...real.body,userId:'different'}});
 assert.deepEqual(calls[2],calls[3]);assert.ok(!JSON.stringify(calls).includes('owner'));
});
test('shared PostgreSQL SQL migration + ACL + two independent middleware instances + rollover',async(t)=>{
 const pg=new PGlite();
 try{
  await pg.exec('create role anon;create role authenticated;create role service_role bypassrls;');
  await pg.exec(await readFile(new URL('../supabase/migrations/202612240002_shared_rate_limits.sql',import.meta.url),'utf8'));
  const rule={scope:'fixture-global',key:'a'.repeat(64),window:600,limit:5};
  const consume=async(rules)=>(await pg.query('select public.vibe_consume_rate_limits($1::jsonb) v',[JSON.stringify(rules)])).rows[0].v;
  for(const role of ['anon','authenticated']){
   await pg.exec('set role '+role);
   await assert.rejects(consume([rule]),/permission denied/);
   await assert.rejects(pg.query('select * from public.vibe_shared_rate_counters'),/permission denied/);
   await pg.exec('reset role');
  }
  await pg.exec('set role service_role');
  await assert.rejects(pg.query('select * from public.vibe_shared_rate_counters'),/permission denied/);
  // Same DB, simultaneous callers: SQL atomic upsert rather than process-local Map.
  const results=await Promise.all(Array.from({length:15},()=>consume([rule])));
  assert.equal(results.filter(x=>x.allowed).length,5);
  assert.equal(results.filter(x=>!x.allowed).length,10);
  assert.ok(results.filter(x=>!x.allowed).every(x=>x.retryAfter>=1&&x.retryAfter<=600));
  await assert.rejects(consume([{...rule,scope:'invalid scope'}]),/invalid rate rule/);
  const dbFetch=async(_u,o)=>({ok:true,json:async()=>consume(JSON.parse(o.body).p_rules)});
  const a=createSharedRateLimiter({...options,fetchImpl:dbFetch}),b=createSharedRateLimiter({...options,fetchImpl:dbFetch});
  const same=()=>({...req('/api/site-preferences',{action:'save',patch:{photo:'synthetic'}}),siteViewer:{id:'fixture1'}});
  const quotas=await Promise.all(Array.from({length:20},(_,i)=>invoke((i%2?a:b).authenticated,same())));
  assert.equal(quotas.filter(x=>x.next).length,12);
  assert.equal(quotas.filter(x=>x.status===429).length,8);
  const p=await invoke(a.authenticated,{...same(),siteViewer:{id:'fixture2'}});assert.equal(p.next,true);
  const auth=await Promise.all(Array.from({length:9},(_,i)=>(i%2?a:b).authIssue('fixture-account','native-pair')));
  assert.equal(auth.filter(x=>x.allowed).length,5);
  const ws=await Promise.all(Array.from({length:70},(_,i)=>(i%2?a:b).socketSend('fixture-chat')));
  assert.equal(ws.filter(x=>x.allowed).length,60);
  const calls=await Promise.all(Array.from({length:9},(_,i)=>(i%2?a:b).socketCall('fixture-caller','fixture-callee')));
  assert.equal(calls.filter(x=>x.allowed).length,4);
  assert.equal((await a.socketCall('other-caller','fixture-callee')).allowed,true);
  await pg.exec('reset role');
  // Fixture-only move current row into a past bucket to simulate rollover.
  await pg.exec("update public.vibe_shared_rate_counters set bucket_start=bucket_start-window_seconds,expires_at=clock_timestamp()-interval '2 hours' where scope='fixture-global'");
  await pg.exec('set role service_role');
  assert.equal((await consume([rule])).allowed,true);
  t.diagnostic('real local PostgreSQL WASM RPC, ACL, 15 concurrent promises, two middleware instances; not a TCP multi-replica/production test');
 }finally{await pg.close()}
});

test('shared reverse proxy never groups all unverified users under one low IP quota',async()=>{
 const rules=[];const fetchImpl=async(_u,opts)=>{rules.push(JSON.parse(opts.body).p_rules);return {ok:true,json:async()=>({allowed:true,retryAfter:0})}};
 const m=createSharedRateLimiter({...options,sharedProxy:true,fetchImpl});
 await invoke(m.edge,req('/api/site-preferences',{},'10.0.0.1',{'x-real-ip':'198.51.100.99'}));
 assert.equal(rules[0].length,1);assert.equal(rules[0][0].scope,'content-global');
 const pinned=createSharedRateLimiter({...options,sharedProxy:true,trustedProxy:true,trustedPeers:['10.0.0.1'],fetchImpl});
 await invoke(pinned.edge,req('/api/site-preferences',{},'10.0.0.1',{'x-real-ip':'198.51.100.99'}));
 assert.equal(rules[1].length,2);assert.equal(rules[1][1].scope,'content-ip');
});

test('production Supabase URL with /rest/v1/ is normalized just like the storage client',async()=>{
 let n=0;const m=createSharedRateLimiter({...options,url:' https://db.example.test/rest/v1/ ',key:options.key+' ',secret:options.secret+' ',fetchImpl:async(url,opts)=>{assert.equal(url,'https://db.example.test/rest/v1/rpc/vibe_consume_rate_limits');assert.equal(opts.headers.apikey,options.key);n++;return {ok:true,json:async()=>({allowed:true,retryAfter:0})}}});
 assert.equal(m.ready,true);assert.equal((await invoke(m.edge,req('/api/site-preferences'))).next,true);assert.equal(n,1);
});
