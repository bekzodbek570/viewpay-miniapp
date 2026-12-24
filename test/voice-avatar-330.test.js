import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import {createVoiceRooms} from '../api/_lib/voice-rooms.js';
import {createVoiceAvatar} from '../api/_lib/voice-avatar.js';
test('avatar: own opt-in only, sanitized output, private records never returned, disable and stale update fail closed',async t=>{
 const bytes=await sharp({create:{width:160,height:160,channels:3,background:'#112233'}}).jpeg().toBuffer();
 const raw='data:image/jpeg;base64,'+bytes.toString('base64');let reads=[];
 const f=createVoiceAvatar(async()=>({store:{get:async key=>{reads.push(key);return {photo_url:raw,birthDate:'PRIVATE',other:'PRIVATE'}}}}));
 assert.equal(await f('../secret'),null);assert.equal(reads.length,0);
 const small=await f('12345');assert.equal((await sharp(Buffer.from(small.split(',')[1],'base64')).metadata()).width,128);
 assert.deepEqual(reads,['members/12345']);
 let unblock;const v=createVoiceRooms({verifyInitData:()=>null,avatarFor:async id=>{assert.equal(id,'a');return new Promise(r=>{unblock=()=>r(small);})}});t.after(()=>v.close());
 function api(id,body){const r={code:200,set(){},status(n){this.code=n;return this},json(x){this.data=x;return this}};const req={body,get:()=> 'vibego.uz',...(id?{siteViewer:{id,first_name:id},siteActive:()=>true,siteSocketActive:()=>true}:{})};return {r,result:v.handle(req,r)};}
 const a=api('a',{action:'join',room:'uz'}).r.data,b=api('b',{action:'join',room:'uz'}).r.data;
 assert.equal(api('b',{action:'avatar',room:'uz',peer:a.peer,share:true}).r.code,410);
 const pending=api('a',{action:'avatar',room:'uz',peer:a.peer,share:true});await new Promise(r=>setImmediate(r));
 assert.equal(api('a',{action:'avatar',room:'uz',peer:a.peer,share:false}).r.data.shared,false);unblock();await pending.result;assert.equal(pending.r.code,410);
 const rows=api('b',{action:'sync',room:'uz',peer:b.peer,voiceUi:1}).r.data.members;
 assert.ok(rows.every(m=>!('avatar'in m)&&!('id'in m)&&!('birthDate'in m)));
});

test('avatar: explicit sharing appears only to room members using new protocol and revokes immediately',async t=>{
 const raw='data:image/jpeg;base64,'+(await sharp({create:{width:128,height:128,channels:3,background:'#334455'}}).jpeg().toBuffer()).toString('base64');
 const v=createVoiceRooms({verifyInitData:()=>null,avatarFor:async id=>{assert.equal(id,'a');return raw;}}),server=createServer();
 server.on('upgrade',(req,socket,head)=>v.upgrade(req,socket,head));server.listen(0,'127.0.0.1');await once(server,'listening');
 const sockets=[];t.after(()=>{sockets.forEach(x=>x.terminate());v.close();server.close();});
 function api(id,body){const r={code:200,set(){},status(n){this.code=n;return this},json(x){this.data=x;return this}};const result=v.handle({body,get:()=> 'vibego.uz',siteViewer:{id,first_name:id},siteActive:()=>true,siteSocketActive:h=>h.authorization==='Bearer '+id},r);return {r,result};}
 const a=api('a',{action:'join',room:'uz'}).r.data,b=api('b',{action:'join',room:'uz'}).r.data,c=api('c',{action:'join',room:'msk'}).r.data;
 for(const [id,p] of [['a',a],['b',b]]){const ws=new WebSocket('ws://127.0.0.1:'+server.address().port+'/api/voice-stream',{headers:{authorization:'Bearer '+id}});sockets.push(ws);await once(ws,'open');const ready=once(ws,'message');ws.send(JSON.stringify({room:p.room.id,ticket:p.ticket}));assert.equal((await ready)[0].toString(),'ready');}
 const sync=(id,p,voiceUi)=>api(id,{action:'sync',room:p.room.id,peer:p.peer,voiceUi}).r.data.members;
 const find=(rows)=>rows.find(m=>m.peer===a.peer);
 assert.equal(find(sync('b',b,1)).avatar,undefined);
 const share=api('a',{action:'avatar',room:'uz',peer:a.peer,share:true});await share.result;assert.equal(share.r.data.shared,true);
 assert.equal(find(sync('b',b,1)).avatar,raw);assert.equal(find(sync('b',b,0)).avatar,undefined);assert.equal(find(sync('c',c,1)),undefined);
 assert.equal(api('a',{action:'avatar',room:'uz',peer:a.peer,share:false}).r.data.shared,false);assert.equal(find(sync('b',b,1)).avatar,undefined);
});
