import test from 'node:test';
import assert from 'node:assert/strict';
import {createSiteModeration,observedIp,moderationAdmin} from '../api/_lib/site-moderation.js';
const known='12345678';
const wait=()=>new Promise(r=>setImmediate(r));
function fixture(){
  let time=Date.UTC(2026,11,22), records=new Map();
  const store={get:async k=>records.get(k)||null,put:async(k,v)=>{records.set(k,structuredClone(v));return true;},remove:async k=>records.delete(k),moderationNetworkList:async()=>[...records].filter(([k])=>k.startsWith('moderation/ip-blocks/')).map(([k,v])=>({name:k.split('/').at(-1)+'.json',updatedAt:v.until})),moderationList:async(offset=0,limit=25,asc=false,blocked=false)=>{
    const prefix=blocked?'moderation/blocked/':'moderation/activity/';
    return [...records].filter(([k])=>k.startsWith(prefix)).map(([k,v])=>({name:k.slice(prefix.length)+'.json',updatedAt:v.lastSeen||v.blockedAt})).sort((a,b)=>(asc?1:-1)*Date.parse(a.updatedAt)-(asc?1:-1)*Date.parse(b.updatedAt)).slice(offset,offset+limit);
  }};
  const open=async()=>({store});
  const m=createSiteModeration({open,now:()=>time,edgeIp:req=>req.ip||'8.8.8.8',lookupCountry:async(ip)=>({'77.88.8.8':'RU','9.9.9.9':'UZ'})[ip]||'US'});
  function request(action,id,viewer=moderationAdmin,extra={}){
    const req={ip:'1.1.1.1',siteViewer:{id:viewer},siteActive:()=>true,body:{action,id,...extra}}, out={status:200,body:null};
    const res={setHeader(){},status(s){out.status=s;return this;},json(v){out.body=v;return this;}};
    return m.handler(req,res).then(()=>out);
  }
  return {m,store,records,open,request,advance:ms=>{time+=ms}};
}
test('Only admin reads private status; block survives a new instance and can be reversed',async()=>{
  const f=fixture(),{m,request}=f;
  try{
    m.observe({}, {id:known,first_name:'Sinov',password:'never log'},'google');await wait();await wait();
    assert.equal((await request('list',null,known)).status,403);
    const list=await request('list');
    assert.equal(list.status,200);assert.equal(list.body.items[0].name,'Sinov');
    assert.equal(list.body.items[0].ip,'8.8.8.8');assert.equal(list.body.items[0].country,'US');
    assert.ok(!JSON.stringify([...f.records]).includes('never log'));
    assert.equal((await request('block',moderationAdmin)).status,400);
    let disconnected=null;m.setOnBlock(id=>{disconnected=id});
    assert.equal((await request('block',known,moderationAdmin,{reason:'Spam'})).body.item.blocked,true);
    assert.equal(disconnected,known);assert.equal(await m.isBlocked(known),true);
    const restarted=createSiteModeration({open:f.open});
    try{assert.equal(await restarted.isBlocked(known),true);}finally{restarted.close();}
    assert.equal((await request('unblock',known)).body.item.blocked,false);assert.equal(await m.isBlocked(known),false);
  }finally{m.close();}
});
test('IP input is validated and expiry removes private network observations',async()=>{
  assert.equal(observedIp({get:k=>k==='x-railway-edge'?'iad1':k==='x-real-ip'?'8.8.8.8, 1.1.1.1':''},true),null);
  assert.equal(observedIp({get:k=>k==='x-railway-edge'?'iad1':k==='x-real-ip'?'8.8.8.8':''},true),'8.8.8.8');
  assert.equal(observedIp({socket:{remoteAddress:'127.0.0.1'}},false),null);
  assert.equal(observedIp({get:()=> '8.8.8.8',socket:{remoteAddress:'10.0.0.1'}},false),null);
  const f=fixture();
  try{
    f.m.observe({}, {id:known,first_name:'Sinov'},'google');await wait();await wait();
    for(let i=0;i<3;i++){f.advance(16000);f.m.observe({}, {id:known},'google',{rateLimited:true});await wait();}
    assert.equal((await f.request('lookup',known)).body.item.signals.length,1);
    f.advance(31*86400000);await f.m.cleanup();
    assert.equal((await f.request('list')).body.items.length,0);
    assert.equal(f.records.has('moderation/activity/'+known),false);
  }finally{f.m.close();}
});

test('IP blocks are explicit, temporary, admin-exempt and do not replace account bans',async()=>{
  const f=fixture();
  try{
    f.m.observe({ip:'8.8.8.8'}, {id:known,first_name:'Sinov'},'google');await wait();await wait();
    assert.equal((await f.request('network-block',known,moderationAdmin,{ip:'1.1.1.1'})).status,409);
    assert.equal((await f.request('network-block',known,moderationAdmin,{ip:'8.8.8.8'})).status,200);
    assert.equal(await f.m.isIpBlocked({ip:'8.8.8.8'},'12345679'),true);
    assert.equal(await f.m.isIpBlocked({ip:'8.8.8.8'},moderationAdmin),false);
    assert.equal(await f.m.isIpBlocked({ip:'9.9.9.9'},known),false);
    assert.equal((await f.request('network-list')).body.blocks.length,1);
    assert.equal((await f.request('block',known,moderationAdmin,{reason:'Spam'})).body.item.blocked,true);
    f.advance(25*3600000);
    assert.equal(await f.m.isIpBlocked({ip:'8.8.8.8'},known),false);
    assert.equal(await f.m.isBlocked(known),true);
    assert.equal((await f.request('network-list')).body.blocks.length,0);
    assert.equal((await f.request('unblock',known)).body.item.blocked,false);
  }finally{f.m.close();}
});

test('Russian users are exempt from VPN/network-only flags and bans; abuse account bans still work',async()=>{
  const f=fixture(),ru='12345679',uz='12345680',manual='12345681';
  try{
    f.m.observe({ip:'77.88.8.8'}, {id:ru,first_name:'RU'},'google');await wait();await wait();
    f.advance(1000);
    f.m.observe({ip:'8.8.8.8'}, {id:ru,first_name:'RU'},'google');await wait();await wait();
    f.m.observe({ip:'9.9.9.9'}, {id:uz,first_name:'UZ'},'google');await wait();await wait();
    f.advance(1000);
    f.m.observe({ip:'8.8.8.8'}, {id:uz,first_name:'UZ'},'google');await wait();await wait();
    const r=(await f.request('lookup',ru)).body.item,u=(await f.request('lookup',uz)).body.item;
    assert.equal(r.country,'US');assert.equal(r.vpnExempt,true);
    assert.ok(!r.signals.some(x=>x.includes('IP mamlakati')));
    assert.equal(u.vpnExempt,false);assert.ok(u.signals.some(x=>x.includes('IP mamlakati')));
    assert.equal((await f.request('network-block',ru,moderationAdmin,{ip:'8.8.8.8'})).status,400);
    assert.equal((await f.request('network-block',uz,moderationAdmin,{ip:'8.8.8.8'})).status,200);
    assert.equal(await f.m.isIpBlocked({ip:'8.8.8.8'},ru),false);
    assert.equal(await f.m.isIpBlocked({ip:'8.8.8.8'},uz),true);
    assert.equal((await f.request('block',ru,moderationAdmin,{reason:'Haqiqiy spam'})).status,200);
    assert.equal(await f.m.isBlocked(ru),true);
    f.m.observe({ip:'8.8.8.8'}, {id:manual,first_name:'Manual'},'google');await wait();await wait();
    assert.equal((await f.request('russia-exempt',manual)).body.item.manualRussia,true);
    assert.equal(await f.m.isIpBlocked({ip:'8.8.8.8'},manual),false);
    assert.equal((await f.request('russia-unexempt',manual)).body.item.manualRussia,false);
    assert.equal(await f.m.isIpBlocked({ip:'8.8.8.8'},manual),true);
  }finally{f.m.close();}
});
