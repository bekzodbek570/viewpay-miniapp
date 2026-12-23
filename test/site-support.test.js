import test from 'node:test';
import assert from 'node:assert/strict';
import {createSiteSupport} from '../api/_lib/site-support.js';
function fixture(){
 const data=new Map(),store={get:async k=>structuredClone(data.get(k)||null),put:async(k,v,upsert)=>{if(data.has(k)&&!upsert)return false;data.set(k,structuredClone(v));return true;},supportList:async(prefix,offset,limit)=>[...data.keys()].reverse().map(k=>k.split('/').at(-1)).filter(k=>k.startsWith(prefix)).slice(offset,offset+limit)};
 const config={open:async()=>({store}),now:()=>1700000000000};
 const call=async(handler,body,trusted={})=>{
   const out={status:200,body:null,headers:{}};const res={set(k,v){out.headers[k]=v;return this;},status(code){out.status=code;return this;},json(v){out.body=v;return this;}};
   await handler({...trusted,body},res);assert.equal(out.headers['Cache-Control'],'private, no-store');return out;
 };
 const act=id=>({siteViewer:{id},siteActive:()=>true});
 return {config,api:createSiteSupport(config),call,one:act(12345),two:act('vibe_'+'1'.repeat(32)),admin:{siteSupportAdmin:true}};
}
const create={action:'create',category:'support',text:'Yordam kerak'};
test('unauthenticated or spoofed requests denied',async()=>{
 const f=fixture();
 assert.equal((await f.call(f.api.site,{...create,siteViewer:f.one.siteViewer})).status,403);
 assert.equal((await f.call(f.api.site,create,{...f.one,siteActive:()=>false})).status,403);
 assert.equal((await f.call(f.api.admin,{action:'list',siteSupportAdmin:true},f.one)).status,403);
});
test('records durable, private, owner only; admin category filter',async()=>{
 const f=fixture(),r=await f.call(f.api.site,{...create,category:'spam',target:{type:'post',id:'p_1',url:'https://example.invalid'}},f.one);
 assert.equal(r.status,201);const {id,...visible}=r.body.ticket;
 assert.deepEqual(visible.target,{type:'post',id:'p_1'});assert.equal('ownerId' in visible,false);
 const api=createSiteSupport(f.config);
 assert.equal((await f.call(api.site,{action:'get',id},f.one)).body.ticket.id,id);
 assert.equal((await f.call(api.site,{action:'get',id},f.two)).status,404);
 assert.deepEqual((await f.call(api.site,{action:'list'},f.two)).body.tickets,[]);
 assert.equal((await f.call(api.admin,{action:'list',unreadOnly:true,category:'spam'},f.admin)).body.tickets[0].ownerId,'12345');
});
test('admin reply, unread and resolve, serialization after reopen',async()=>{
 const f=fixture();const id=(await f.call(f.api.site,create,f.one)).body.ticket.id;
 assert.equal((await f.call(f.api.admin,{action:'read',id},f.admin)).body.ticket.unread,false);
 await f.call(f.api.admin,{action:'reply',id,text:'Ko‘rib chiqamiz'},f.admin);
 const t=(await f.call(f.api.site,{action:'get',id},f.one)).body.ticket;
 assert.equal(t.unread,true);assert.equal(t.messages[1].from,'admin');assert.equal('ownerId' in t,false);
 assert.equal((await f.call(f.api.site,{action:'read',id},f.one)).body.ticket.unread,false);
 assert.equal((await f.call(f.api.site,{action:'resolve',id},f.one)).status,400);
 assert.equal((await f.call(f.api.admin,{action:'resolve',id},f.admin)).body.ticket.status,'resolved');
 assert.equal((await f.call(f.api.site,{action:'reply',id,text:'X'},f.one)).status,409);
 await f.call(f.api.admin,{action:'reopen',id},f.admin);
 const both=await Promise.all(['one','two'].map(text=>f.call(f.api.site,{action:'reply',id,text},f.one)));
 assert.equal(both[1].body.ticket.messages.length,4);
});
test('bounds, rate limit, and pagination',async()=>{
 const f=fixture();
 assert.equal((await f.call(f.api.site,{...create,text:'x'.repeat(1001)},f.one)).status,400);
 assert.equal((await f.call(f.api.site,{...create,target:{type:'post',id:'../../folder'}},f.one)).status,400);
 assert.equal((await f.call(f.api.site,{action:'list',limit:21},f.one)).status,400);
 for(let i=0;i<4;i++)assert.equal((await f.call(f.api.site,create,f.one)).status,201);
 assert.equal((await f.call(f.api.site,create,f.one)).status,429);
 const one=(await f.call(f.api.site,{action:'list',limit:2},f.one)).body;
 const two=(await f.call(f.api.site,{action:'list',limit:2,offset:one.nextOffset},f.one)).body;
 assert.equal(new Set([...one.tickets,...two.tickets].map(t=>t.id)).size,4);
});
test('read receipt only follows authenticated administrator action and survives later user message',async()=>{
 const f=fixture(),id=(await f.call(f.api.site,create,f.one)).body.ticket.id;
 assert.equal((await f.call(f.api.site,{action:'get',id},f.one)).body.ticket.messages[0].readByAdmin,false);
 await f.call(f.api.site,{action:'read',id},f.one);
 assert.equal((await f.call(f.api.site,{action:'get',id},f.one)).body.ticket.messages[0].readByAdmin,false);
 await f.call(f.api.admin,{action:'read',id},f.admin);
 assert.equal((await f.call(f.api.site,{action:'get',id},f.one)).body.ticket.messages[0].readByAdmin,true);
 const sent=await f.call(f.api.site,{action:'reply',id,text:'Yana savolim bor',readByAdmin:true},f.one);
 assert.deepEqual(sent.body.ticket.messages.map(m=>m.readByAdmin),[true,false]);
 await f.call(f.api.admin,{action:'reply',id,text:'Javob'},f.admin);
 assert.equal((await f.call(f.api.site,{action:'get',id},f.one)).body.ticket.messages[1].readByAdmin,true);
});
