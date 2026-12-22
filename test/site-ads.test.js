import test from 'node:test';
import assert from 'node:assert/strict';
import {createSiteAds} from '../api/_lib/site-ads.js';
function setup(){
 let now=1700000000000,off=false;
 const data=new Map(),store={get:async k=>structuredClone(data.get(k)||null),put:async(k,v,upsert)=>{if(data.has(k)&&!upsert)return false;data.set(k,structuredClone(v));return true;},adsList:async(prefix,offset,limit)=>[...data.keys()].reverse().filter(k=>k.startsWith('website/ads/orders/')).map(k=>k.split('/').at(-1)).filter(k=>k.startsWith(prefix)).slice(offset,offset+limit)};
 const config={open:async()=>({store}),now:()=>now,disabled:async()=>off};
 const api=createSiteAds(config);
 const call=async(handler,body={},trusted={})=>{
   const out={status:200,body:null,headers:{}};const res={set(k,v){out.headers[k]=v;return this;},status(code){out.status=code;return this;},json(v){out.body=v;return this;}};
   await handler({...trusted,body},res);return out;
 };
 const act=id=>({siteViewer:{id},siteActive:()=>true});
 return {api,call,one:act('12345'),two:act('vibe_'+'1'.repeat(32)),admin:{siteAdsAdmin:true},advance:t=>now+=t,disable:()=>off=true,config};
}
const create={action:'create',title:'Kafe',description:'Yangi taomlar',days:7,url:'https://example.com/kafe'};
test('private orders, server verified credentials, public cannot see pending',async()=>{
 const f=setup(),{api,call,one,two,admin}=f;
 assert.equal((await call(api.site,create)).status,403);
 assert.equal((await call(api.admin,{action:'list',siteAdsAdmin:true},one)).status,403);
 const r=await call(api.site,create,one);assert.equal(r.status,201);
 const id=r.body.item.id;assert.equal('owner' in r.body.item,false);
 assert.equal((await call(api.site,{action:'accept',id,price:1000},two)).status,404);
 assert.deepEqual((await call(api.site,{action:'list'},two)).body.items,[]);
 assert.equal((await call(api.admin,{action:'list'},admin)).body.items[0].owner,'12345');
 assert.deepEqual((await call(api.publicList)).body.items,[]);
 const second=createSiteAds(f.config);assert.equal((await call(second.site,{action:'list'},one)).body.items[0].id,id);
});
test('quote, price consent, manual verified payment, publication, expiry and stop',async()=>{
 const f=setup(),{api,call,one,admin}=f;
 const id=(await call(api.site,create,one)).body.item.id;
 assert.equal((await call(api.admin,{action:'publish',id,paymentVerified:true},admin)).status,409);
 assert.equal((await call(api.admin,{action:'quote',id,price:20000,note:'Kelishamiz'},admin)).status,200);
 assert.equal((await call(api.site,{action:'accept',id,price:20001},one)).status,409);
 assert.equal((await call(api.site,{action:'accept',id,price:20000},one)).body.item.status,'accepted');
 assert.equal((await call(api.admin,{action:'publish',id},admin)).status,409);
 assert.deepEqual((await call(api.publicList)).body.items,[]);
 assert.equal((await call(api.admin,{action:'publish',id,paymentVerified:true},admin)).body.item.status,'active');
 let publicAd=(await call(api.publicList)).body.items[0];
 assert.deepEqual(Object.keys(publicAd).sort(),['description','expiresAt','title','url']);
 assert.equal(publicAd.title,'Kafe');
 f.advance(8*86400000);
 assert.deepEqual((await call(api.publicList)).body.items,[]);
 assert.equal((await call(api.site,{action:'list'},one)).body.items[0].status,'expired');
});
test('stop and master disable hide publication, and input limits prevent unsafe URLs',async()=>{
 const f=setup(),{api,call,one,admin}=f;
 assert.equal((await call(api.site,{...create,url:'javascript:alert(1)'},one)).status,400);
 assert.equal((await call(api.site,{...create,url:'https://user:pass@example.com'},one)).status,400);
 const id=(await call(api.site,create,one)).body.item.id;
 await call(api.admin,{action:'quote',id,price:20000},admin);
 await call(api.site,{action:'accept',id,price:20000},one);
 await call(api.admin,{action:'publish',id,paymentVerified:true},admin);
 assert.equal((await call(api.publicList)).body.items.length,1);
 await call(api.admin,{action:'stop',id},admin);
 assert.deepEqual((await call(api.publicList)).body.items,[]);
 f.disable();assert.equal((await call(api.site,create,one)).status,503);
 assert.deepEqual((await call(api.publicList)).body.items,[]);
});
test('website directory and ads route are live; guest writes and admin API denied',async t=>{
 const {default:express}=await import('express');
 const {installPortal}=await import('../api/_lib/web-portal.js');
 const store={get:async()=>null,put:async()=>true,adsList:async()=>[]};
 const app=express();app.use(express.json());installPortal(app,{openSessions:async()=>({store})});
 const srv=app.listen(0,'127.0.0.1');t.after(()=>srv.close());await new Promise(r=>srv.once('listening',r));
 const base='http://127.0.0.1:'+srv.address().port;
 const home=await (await fetch(base+'/sayt')).text();assert.match(home,/Reklama/);assert.match(home,/id="wSponsored"/);
 const route=await fetch(base+'/sayt/ads');assert.equal(route.status,200);assert.match(await route.text(),/"id":"ads"/);
 assert.equal((await fetch(base+'/web/ads.js')).status,200);
 assert.deepEqual(await (await fetch(base+'/api/site-ads-public')).json(),{items:[]});
 assert.equal((await fetch(base+'/api/site-ads',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(create)})).status,403);
 assert.equal((await fetch(base+'/admin-app/api/ads',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://vibego.uz'},body:JSON.stringify({action:'list'})})).status,401);
 const admin=await (await fetch(base+'/admin-app/')).text();assert.match(admin,/data-tab="ads"/);
});
