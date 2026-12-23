import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import {createVoiceRooms} from '../api/_lib/voice-rooms.js';
test('native voice rooms: session-bound socket, muted joining, PCM relay, sync and leave',async t=>{
 const sessions=new Set(['a','b']),room=createVoiceRooms({verifyInitData:()=>null});
 const server=createServer();server.on('upgrade',(req,socket,head)=>room.upgrade(req,socket,head));server.listen(0,'127.0.0.1');await once(server,'listening');
 const clients=[];t.after(()=>{for(const ws of clients)ws.terminate();room.close();server.close()});
 const res=()=>({code:200,set(){},status(n){this.code=n;return this},json(x){this.data=x;return this}});
 function api(id,body){
  const r=res(),req={body,get:k=>k==='host'?'vibego.uz':undefined};
  if(id){req.siteViewer={id,first_name:id};req.siteActive=()=>sessions.has(id);req.siteSocketActive=headers=>headers.authorization==='Bearer '+id&&sessions.has(id)}
  room.handle(req,r);return r;
 }
 async function sock(ticket,token){
  const ws=new WebSocket('ws://127.0.0.1:'+server.address().port+'/api/voice-stream',{headers:{authorization:'Bearer '+token}});clients.push(ws);
  const rows=[];ws.on('message',(data,binary)=>rows.push({data,binary}));ws.on('error',()=>{});
  await once(ws,'open');ws.send(JSON.stringify({ticket:ticket.ticket,room:ticket.room.id}));return {ws,rows};
 }
 async function until(fn){for(let i=0;i<60;i++){let x=fn();if(x)return x;await new Promise(r=>setTimeout(r,10));}throw Error('Missing event');}
 assert.equal(api(null,{action:'join',room:'uz'}).code,401);assert.equal(api(null,{action:'list'}).data.rooms.length,5);
 const a=api('a',{action:'join',room:'uz'}).data,b=api('b',{action:'join',room:'uz'}).data;
 assert.equal(api('b',{action:'sync',room:'uz',peer:a.peer}).code,410);
 const stolen=await sock(a,'b');await until(()=>stolen.ws.readyState===WebSocket.CLOSED);
 const x=await sock(a,'a'),y=await sock(b,'b');await until(()=>x.rows[0]&&y.rows[0]);assert.equal(x.rows[0].data.toString(),'ready');
 const chunk=Buffer.alloc(640,8);x.ws.send(chunk);await new Promise(r=>setTimeout(r,80));assert.equal(y.rows.length,1);
 x.ws.send('mic');x.ws.send(chunk);const audio=await until(()=>y.rows.find(r=>r.binary));assert.deepEqual(audio.data.subarray(0,12),Buffer.from(a.peer,'hex'));assert.deepEqual(audio.data.subarray(12),chunk);assert.equal(x.rows.length,1);
 assert.equal(api('a',{action:'sync',room:'uz',peer:a.peer}).data.members.find(m=>m.peer===a.peer).mic,true);
 sessions.delete('a');x.ws.send(chunk);await until(()=>x.ws.readyState===WebSocket.CLOSED);
 assert.equal(api('a',{action:'sync',room:'uz',peer:a.peer}).code,410);
 assert.equal(api('b',{action:'leave',room:'uz',peer:b.peer}).data.ok,true);
 const p=api('b',{action:'create',title:'Private',private:true});assert.equal(p.data.room.private,true);assert.ok(!api(null,{action:'list'}).data.rooms.some(r=>r.id===p.data.room.id));
});
