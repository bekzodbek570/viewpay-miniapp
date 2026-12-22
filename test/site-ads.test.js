import test from 'node:test';
import assert from 'node:assert/strict';
import {createSiteAds} from '../api/_lib/site-ads.js';
const chatId='0123456789ABCDEF';
function setup(){
 let now=1700000000000,off=false;
 const data=new Map([['direct/people/'+chatId,{id:chatId,owner:'12345',name:'Sinov reklama egasi',publicKey:'test-public',details:{handle:'kafe',phone:'+998000000000',showPhone:false}}],['direct/handles/kafe',{id:chatId,owner:'12345'}]]),store={get:async k=>structuredClone(data.get(k)||null),put:async(k,v,upsert)=>{if(data.has(k)&&!upsert)return false;data.set(k,structuredClone(v));return true;},adsList:async(prefix,offset,limit)=>[...data.keys()].reverse().filter(k=>k.startsWith('website/ads/orders/')).map(k=>k.split('/').at(-1)).filter(k=>k.startsWith(prefix)).slice(offset,offset+limit)};
 const config={open:async()=>({store}),now:()=>now,disabled:async()=>off};
 const api=createSiteAds(config);
 const call=async(handler,body={},trusted={})=>{
   const out={status:200,body:null,headers:{}};const res={set(k,v){out.headers[k]=v;return this;},status(code){out.status=code;return this;},json(v){out.body=v;return this;}};
   await handler({...trusted,body},res);return out;
 };
 const act=id=>({siteViewer:{id},siteActive:()=>true});
 return {api,call,one:act('12345'),two:act('vibe_'+'1'.repeat(32)),admin:{siteAdsAdmin:true},advance:t=>now+=t,disable:()=>off=true,config};
}
const create={action:'create',title:'Kafe',description:'Yangi taomlar',days:7,url:'https://example.com/kafe',category:'service',company:'Kafe sinov',address:'Toshkent',priceText:'20 000 so‘m',phone:'+998 90 000 00 00',advertiser:'@kafe',contactConsent:true};
test('all non-admin writes and lists denied even after login; public only reads',async()=>{
 const f=setup(),{api,call,one,two,admin}=f;
 for(const actor of [{},one,two,admin]){
   assert.equal((await call(api.site,create,actor)).status,403);
   assert.equal((await call(api.site,{action:'list'},actor)).status,403);
   assert.equal((await call(api.site,{action:'stop',id:'a'.repeat(32)+'-'+'b'.repeat(32)},actor)).status,403);
 }
 assert.equal((await call(api.admin,{...create,siteAdsAdmin:true},one)).status,403);
 assert.equal((await call(api.admin,{action:'list',siteAdsAdmin:true},two)).status,403);
 assert.deepEqual((await call(api.publicList)).body.items,[]);
});
test('admin creates advertisement directly, public sees only display fields and expiry',async()=>{
 const f=setup(),{api,call,admin}=f;
 const r=await call(api.admin,create,admin);assert.equal(r.status,201);
 const id=r.body.item.id;assert.equal(r.body.item.status,'active');
 assert.equal((await call(api.admin,{action:'list'},admin)).body.items[0].id,id);
 const publicAd=(await call(api.publicList)).body.items[0];
 assert.deepEqual(Object.keys(publicAd).sort(),['address','advertiserName','category','chatId','company','description','expiresAt','phone','priceText','title','url']);
 assert.equal(publicAd.title,'Kafe');assert.equal(publicAd.chatId,chatId);assert.equal(publicAd.advertiserName,'Sinov reklama egasi');assert.equal(publicAd.phone,'+998900000000');assert.equal(publicAd.category,'service');assert.equal(publicAd.company,'Kafe sinov');
 const second=createSiteAds(f.config);assert.equal((await call(second.publicList)).body.items[0].title,'Kafe');
 f.advance(8*86400000);
 assert.deepEqual((await call(api.publicList)).body.items,[]);
 assert.equal((await call(api.admin,{action:'list'},admin)).body.items[0].status,'expired');
});
test('admin stops an ad, unsafe URLs rejected, master disable hides public ads',async()=>{
 const f=setup(),{api,call,one,admin}=f;
 assert.equal((await call(api.admin,{...create,url:'javascript:alert(1)'},admin)).status,400);
 assert.equal((await call(api.admin,{...create,url:'https://user:pass@example.com'},admin)).status,400);
 const id=(await call(api.admin,create,admin)).body.item.id;
 assert.equal((await call(api.publicList)).body.items.length,1);
 assert.equal((await call(api.site,{action:'stop',id},one)).status,403);
 await call(api.admin,{action:'stop',id},admin);
 assert.deepEqual((await call(api.publicList)).body.items,[]);
 await call(api.admin,create,admin);
 assert.equal((await call(api.publicList)).body.items.length,1);
 f.disable();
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
test('public UI is read-only for guest and logged-in users; admin sees publishing form',async t=>{
 const {mountAds}=await import('../web/ads.js');
 const make=tag=>({tag,children:[],textContent:'',isConnected:true,append(...x){this.children.push(...x)},replaceChildren(...x){this.children=x},setAttribute(){}});
 t.mock.method(globalThis,'fetch',async()=>Response.json({items:[{title:'Sinov reklama',description:'Matn',url:'https://example.com',chatId,phone:'+998900000000',advertiserName:'Sinov reklama egasi',category:'service',expiresAt:Date.now()+10000}]}));
 const previous=globalThis.document;globalThis.document={createElement:make};t.after(()=>{if(previous===undefined)delete globalThis.document;else globalThis.document=previous});
 const walk=node=>[node,...node.children.flatMap(walk)];
 for(const account of [null,{initData:'test'}]){
   const target=make('div');await mountAds(target,account,()=>{throw Error('No login allowed')});
   assert.ok(walk(target).some(n=>n.textContent==='Sinov reklama'));assert.ok(walk(target).some(n=>n.href==='/sayt/call#'+chatId));assert.ok(walk(target).some(n=>n.href==='tel:+998900000000'));
   assert.ok(!walk(target).some(n=>['form','input','textarea','select'].includes(n.tag)));
   assert.ok(!walk(target).some(n=>n.textContent==='Kirish'));
 }
 const target=make('div');await mountAds(target,{},()=>{},{admin:true,call:async action=>{assert.equal(action,'list');return {items:[]}}});
 assert.ok(walk(target).some(n=>n.textContent==='Yangi reklama joylash'));
 assert.ok(walk(target).some(n=>n.textContent==='Reklamani e’lon qilish'));
 assert.ok(walk(target).some(n=>n.tag==='form'));assert.ok(walk(target).some(n=>n.textContent==='Reklama turi'));assert.ok(walk(target).some(n=>n.textContent==='Reklama egasining telefon raqami (ixtiyoriy)'));
});

test('advertiser identity must exist, consent required, no private profile data leaked',async()=>{
 const f=setup(),{api,call,admin}=f;
 for(const change of [{advertiser:'@unknown'},{advertiser:'https://example.com/sayt/call#'+chatId},{phone:'javascript:123'},{contactConsent:false},{category:'invalid'},{advertiser:'0123456789ABCDEG'}]){
   assert.equal((await call(api.admin,{...create,...change},admin)).status,400);
 }
 const a=await call(api.admin,{...create,advertiser:'0123-4567-89AB-CDEF'},admin);assert.equal(a.status,201);
 const b=await call(api.admin,{...create,advertiser:'https://vibego.uz/sayt/call#'+chatId},admin);assert.equal(b.status,201);
 const items=(await call(api.publicList)).body.items;
 assert.equal(items.length,2);
 for(const item of items){assert.equal(item.chatId,chatId);assert.equal(item.phone,'+998900000000');assert.equal('owner' in item,false);assert.equal('details' in item,false);assert.equal('publicKey' in item,false);}
});
