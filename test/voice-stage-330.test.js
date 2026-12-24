import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import {createVoiceRooms} from '../api/_lib/voice-rooms.js';
test('voice UI v1: real membership, creator role, ephemeral hand/reactions and PCM speaking; legacy compatible', async t=>{
 let now=100000;const active=new Set(['a','b','c']);
 const v=createVoiceRooms({verifyInitData:()=>null,now:()=>now});
 const server=createServer();server.on('upgrade',(req,s,h)=>v.upgrade(req,s,h));server.listen(0,'127.0.0.1');await once(server,'listening');
 const sockets=[];t.after(()=>{sockets.forEach(s=>s.terminate());v.close();server.close()});
 function api(id,body){const res={code:200,set(){},status(n){this.code=n;return this},json(x){this.data=x;return this}};
 v.handle({body,get:()=> 'vibego.uz',...(id?{siteViewer:{id,first_name:id,moderator:true},siteActive:()=>active.has(id),siteSocketActive:h=>h.authorization==='Bearer '+id&&active.has(id)}:{})},res);return res;}
 async function socket(x,id){const ws=new WebSocket('ws://127.0.0.1:'+server.address().port+'/api/voice-stream',{headers:{authorization:'Bearer '+id}});sockets.push(ws);ws.on('error',()=>{});await once(ws,'open');const ready=once(ws,'message');ws.send(JSON.stringify({room:x.room.id,ticket:x.ticket}));assert.equal((await ready)[0].toString(),'ready');return ws;}
 const a=api('a',{action:'create',title:'Room',private:true}).data,b=api('b',{action:'join',room:a.room.id}).data;
 const req=(x,action,extra={})=>({room:x.room.id,peer:x.peer,action,...extra});
 const x=await socket(a,'a'),y=await socket(b,'b');
 const member=(id,who=b.peer)=>api(id,req(id==='a'?a:b,'sync',{voiceUi:1})).data.members.find(m=>m.peer===who);
 assert.equal(member('a',a.peer).moderator,true);assert.equal(member('a',a.peer).stage,true);
 assert.equal(member('a').moderator,false);assert.equal(member('a').stage,false);assert.equal(member('a').speaking,false);
 assert.equal(api('b',req(a,'hand',{raised:true})).code,410);
 assert.equal(api(null,req(b,'hand',{raised:true})).code,401);
 assert.equal(api('b',req(b,'hand',{raised:'true'})).code,400);
 assert.equal(api('b',req(b,'hand',{raised:true})).data.raised,true);assert.equal(member('a').raised,true);
 assert.equal(api('b',req(b,'hand',{raised:false})).code,429);
 assert.equal(api('b',req(b,'reaction',{emoji:'invalid'})).code,400);
 assert.equal(api('b',req(b,'reaction',{emoji:'🔥'})).code,200);
 assert.equal(member('a').reaction.emoji,'🔥');assert.equal(api('b',req(b,'reaction',{emoji:'👏'})).code,429);
 const legacy=api('a',req(a,'sync')).data.members[0];assert.deepEqual(Object.keys(legacy).sort(),['mic','name','online','peer']);
 y.send('mic');const audio=once(x,'message');y.send(Buffer.alloc(640));await audio;
 assert.equal(member('a').stage,true);assert.equal(member('a').raised,false);assert.equal(member('a').speaking,false);
 const loud=Buffer.alloc(640);for(let i=0;i<640;i+=2)loud.writeInt16LE(4000,i);
 const heard=once(x,'message');y.send(loud);await heard;assert.equal(member('a').speaking,true);
 now+=2000;assert.equal(member('a').speaking,false);
 y.send('mute');await new Promise(r=>setTimeout(r,30));assert.equal(member('a').stage,true);assert.equal(member('a').mic,false);
 assert.equal(api('b',req(b,'stage-leave')).data.ok,true);assert.equal(member('a').stage,false);assert.equal(api('a',req(a,'stage-leave')).code,409);
 now+=2000;assert.equal(member('a').reaction,undefined);
 active.delete('b');assert.equal(api('b',req(b,'reaction',{emoji:'👍'})).code,410);assert.equal(member('a'),undefined);
});
