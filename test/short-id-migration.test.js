import test from 'node:test';
import assert from 'node:assert/strict';
import {createShortVibeIds,optionalShortVibeId} from '../api/_lib/short-vibe-id.js';
import {createShortIdMigrationWorker} from '../api/_lib/short-id-migration.js';
import {createProfileHandler} from '../api/profile.js';
import {ensureNativeRegistration} from '../api/_lib/native-identity-gate.js';
const cp='direct/short-vibe-id/migration/v1';
const owners=Array.from({length:9},(_,i)=>'vibe_'+String(i+1).padStart(32,'0'));
function fixture(){
 const data=new Map(owners.map(id=>['members/'+id,{first:'Sinov',last:'Foydalanuvchi',birthDate:'2000-01-01'}]));
 let fail=false,writeCount=0,mode='apply',enabled=true;const logs=[];
 const store={
  async get(k){return structuredClone(data.get(k)??null)},
  async put(k,v,overwrite=false){
   if(fail&&k.startsWith('direct/short-vibe-id/accounts/'))throw Error('Provider unavailable');
   if(!overwrite&&data.has(k))return false;
   data.set(k,structuredClone(v));writeCount++;return true;
  },
  async remove(k){data.delete(k)},
  async referralList(dir,offset,limit){assert.equal(dir,'members');return [...data.keys()].filter(k=>k.startsWith('members/')).map(k=>k.slice(8)+'.json').sort().slice(offset,offset+limit).map(name=>({name}));},
 };
 const open=async()=>({store,legacy:{}});
 const options={enabled:()=>enabled,secret:()=>'fixture-short-id',gate:()=>true};
 const ids=()=>createShortVibeIds(open,options);
 const worker=()=>createShortIdMigrationWorker({open,ids:ids(),mode:()=>mode,enabled:()=>enabled,batchSize:4,log:{info:(...x)=>logs.push(x),warn:(...x)=>logs.push(x)}});
 return {data,store,open,worker,ids,logs,get writes(){return writeCount},set fail(v){fail=v},set mode(v){mode=v},set enabled(v){enabled=v}};
}
test('Dry run can precede enable; disabled mode performs no work or writes',async()=>{
 const f=fixture();f.mode='off';f.enabled=false;const w=f.worker();
 assert.equal(w.start(),false);assert.equal((await w.step()).status,'disabled');assert.equal(f.writes,0);
 f.mode='dry-run';let result;
 for(let i=0;i<5;i++){result=await w.step();if(result.status==='complete')break}
 assert.equal(result.status,'complete');assert.equal(result.scanned,9);assert.equal(result.registered,9);assert.equal(result.allocated,0);assert.equal(f.writes,0);assert.equal(f.data.has(cp),false);
 f.mode='apply';assert.equal((await w.step()).status,'disabled');assert.equal(f.writes,0);
});
test('Durable checkpoint resumes after restart; bounded overlapping pages plus verification pass complete without reassigning',async()=>{
 const f=fixture();
 const first=await f.worker().step();assert.equal(first.status,'progress');assert.equal(first.allocated,4);assert.equal(f.data.get(cp).offset,2);
 const firstCode=await f.ids().ensure(owners[0]);
 let result;
 for(let i=0;i<40;i++){result=await f.worker().step();if(result.status==='complete')break;}
 assert.equal(result.status,'complete');assert.equal(result.allocated,9);assert.ok(result.pass>=2);assert.equal(f.data.get(cp).status,'complete');
 assert.equal(await f.ids().ensure(owners[0]),firstCode);
 const codes=await Promise.all(owners.map(owner=>f.ids().ensure(owner)));assert.equal(new Set(codes).size,9);
 const writes=f.writes;assert.equal((await f.worker().step()).status,'complete');assert.equal(f.writes,writes);
 const serialized=JSON.stringify(f.logs);
 for(const owner of owners)assert.equal(serialized.includes(owner),false);
 for(const code of codes)assert.equal(serialized.includes(code),false);
});
test('Provider failure leaves checkpoint unchanged; idempotent retry reuses claims; stopping flag does not continue',async()=>{
 const f=fixture();const w=f.worker();await w.step();const before=structuredClone(f.data.get(cp));
 f.fail=true;assert.equal((await w.step()).status,'retry');assert.deepEqual(f.data.get(cp),before);
 f.fail=false;assert.equal((await f.worker().step()).status,'progress');assert.ok(f.data.get(cp).offset>before.offset);
 f.mode='off';const stopped=structuredClone(f.data.get(cp));assert.equal((await w.step()).status,'disabled');assert.deepEqual(f.data.get(cp),stopped);
});
test('Concurrent directory addition during offset sweep is caught by verification pass',async()=>{
 const f=fixture();await f.worker().step();
 const later='vibe_'+'0'.repeat(32);
 f.data.set('members/'+later,{first:'Later',last:'User',birthDate:'1998-01-01'});
 let done;
 for(let i=0;i<50;i++){done=await f.worker().step();if(done.status==='complete')break}
 assert.equal(done.status,'complete');assert.equal(done.allocated,10);assert.match(await f.ids().ensure(later),/^VG-\d{6}$/);
});
test('Optional short IDs return null under provider failure and timeout; real registration/profile entry points still work',async()=>{
 const broken={enabled:()=>true,ensure:async()=>{throw Error('Provider offline');}};
 assert.equal(await optionalShortVibeId(broken,()=>broken.ensure('x')),null);
 assert.equal(await optionalShortVibeId(broken,()=>new Promise(()=>{}),{timeoutMs:15}),null);
 const f=fixture(),id='vibe_'+'a'.repeat(32);
 const identity={first_name:'Bek',last_name:'Sinov',birthDate:'2000-01-01'};
 assert.equal(await ensureNativeRegistration(f.open,id,identity,Date.now(),broken),true);
 assert.equal(await ensureNativeRegistration(f.open,id,identity,Date.now(),broken),true);
 const profile=createProfileHandler({open:f.open,shortIds:broken});
 const req={method:'POST',siteViewer:{id},siteActive:()=>true,siteAuthProvider:'google',body:{action:'get'}};
 const res={code:200,setHeader(){},status(n){this.code=n;return this},json(body){this.body=body;return this}};
 await profile(req,res);assert.equal(res.code,200);assert.equal(res.body.registered,true);assert.equal(res.body.id,id);assert.equal(res.body.vibeId,undefined);
});
