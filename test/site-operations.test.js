import test from 'node:test';
import assert from 'node:assert/strict';
import {createSiteOperations} from '../api/_lib/site-operations.js';
const owner={id:'8728511614'};
const res=()=>({code:200,body:null,set(){return this},status(n){this.code=n;return this;},json(x){this.body=x;return this;}});
function fixture(){
 const m=new Map(),store={get:async k=>structuredClone(m.get(k)||null),put:async(k,v)=>{m.set(k,structuredClone(v));return true;}};
 const now=()=>Date.parse('2026-12-22T21:30:00Z');
 return {m,ops:createSiteOperations({open:async()=>({store}),now,secret:()=> 'not-a-real-secret'})};
}
test('website service controls default on and leave Telegram/core route alone',async()=>{
 const {ops}=fixture();
 assert.equal(await ops.disabled('videos'),false);
 const off={action:'set',id:'videos',enabled:false};
 let out=res();await ops.manager({body:off},out);assert.equal(out.code,403);
 out=res();await ops.manager({vibeAdminAppUser:owner,body:off},out);assert.equal(out.code,200);
 assert.equal(await ops.disabled('videos'),true);
 assert.equal(await ops.disabled('support'),false);
 out=res();await ops.manager({vibeAdminAppUser:owner,body:{...off,id:'support'}},out);assert.equal(out.code,400);
 let b=0;
 out=res();await ops.routeGuard({path:'/api/youtube',get:()=>null},out,()=>b++);assert.equal(b,1);
 out=res();await ops.routeGuard({path:'/api/youtube',siteAuthProvider:'google',get:()=>null},out,()=>b++);assert.equal(out.code,503);
 out=res();await ops.routeGuard({path:'/api/site-films/id',get:()=>null},out,()=>b++);assert.equal(out.code,503);
});
test('daily site opens and distinct registered accounts use a hashed daily marker',async()=>{
 const {ops,m}=fixture();
 ops.note('videos','12345');ops.note('videos','12345');ops.note('home');ops.note('unknown');
 const out=res();await ops.stats({vibeAdminAppUser:owner},out);
 assert.equal(out.body.date,'2026-12-23');assert.equal(out.body.opens,3);assert.equal(out.body.active,1);
 assert.match(m.get('website/service-stats/2026-12-23').users[0],/^[\da-f]{32}$/);
 assert.ok(!JSON.stringify(out.body).includes('12345'));assert.ok(!out.body.users);
});
