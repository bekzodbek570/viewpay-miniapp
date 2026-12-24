import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {webcrypto} from 'node:crypto';
import WebSocket from 'ws';
import {createSiteChat} from '../api/vibe-chat.js';
import {generateDevice} from '../web/direct-keys.js';
globalThis.crypto??=webcrypto;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const bearer='f'.repeat(43),headers={authorization:'Bearer '+bearer};
const fixtures=()=>{
 const rows=new Map([['members/2',{first:'Fixture',last:'User',birthDate:'1999-02-01'}]]);
 const store={get:async k=>structuredClone(rows.get(k)||null),put:async(k,v,replace)=>{if(!replace&&rows.has(k))return false;rows.set(k,structuredClone(v));return true},remove:async k=>rows.delete(k)};
 return {open:async()=>({store,directFiles:store})};
};
async function setup(t,fresh,active=()=>true){
 const {open}=fixtures(),chat=createSiteChat({open});
 const server=createServer(async(req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);req.body=JSON.parse(Buffer.concat(chunks));
  req.siteViewer={id:2};req.siteNative=true;req.siteSessionRef='website/sessions/'+'f'.repeat(64);
  req.siteActive=active;req.siteSocketActive=h=>h.authorization===headers.authorization&&!h.cookie&&!h.origin;
  req.siteSessionFresh=fresh;
  res.status=n=>(res.statusCode=n,res);res.json=x=>res.end(JSON.stringify(x));await chat.connect(req,res);
 });
 server.on('upgrade',(req,socket,head)=>chat.upgrade(req,socket,head));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+server.address().port;
 t.after(()=>{chat.close();server.close();});
 const issue=async()=>{
  const d=await generateDevice();
  const {ticket}=await(await fetch(url,{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({action:'connect',publicKey:d.publicKey})})).json();
  assert.ok(ticket);return ticket;
 };
 const connect=async()=>{
  const ws=new WebSocket(url.replace('http','ws'),{headers});
  t.after(()=>ws.terminate());
  const received=[];ws.on('message',v=>received.push(JSON.parse(v)));
  const closed=new Promise(r=>ws.once('close',r));
  await new Promise(r=>ws.once('open',r));
  return {ws,received,closed,send:ticket=>ws.send(JSON.stringify({ticket}))};
 };
 return {issue,connect};
}
async function waitFor(check){
 for(let i=0;i<100&&!check();i++)await delay(10);
 assert.ok(check(),'expected condition before deadline');
}
test('a socket cannot consume two different valid same-session tickets concurrently before fresh authentication',async t=>{
 let resolveGate,started=0;const gate=new Promise(r=>{resolveGate=r});
 t.after(resolveGate);
 const f=await setup(t,async()=>{started++;await gate;return true;});
 const tickets=await Promise.all([f.issue(),f.issue()]);assert.notEqual(...tickets);
 const socket=await f.connect();
 socket.send(tickets[0]);socket.send(tickets[1]);
 await waitFor(()=>started>=1);
 await delay(70);resolveGate();
 assert.equal(await socket.closed,4001);
 assert.equal(started,1,'at most one fresh auth for socket');
 assert.equal(socket.received.filter(v=>v.event==='ready').length,0,'double-ticket socket fails closed');
 // First consumed ticket cannot replay on a new socket; second untouched ticket can still be used.
 const replay=await f.connect();replay.send(tickets[0]);assert.equal(await replay.closed,4001);
 const reconnect=await f.connect();reconnect.send(tickets[1]);
 await waitFor(()=>reconnect.received.some(v=>v.event==='ready'));
 assert.equal(started,2);
});
test('disconnect during fresh auth never enrolls socket; consumed ticket cannot replay, new ticket works',async t=>{
 let release,started=0;const gate=new Promise(r=>{release=r});t.after(release);
 const f=await setup(t,async()=>{started++;await gate;return true;});
 const first=await f.issue(),socket=await f.connect();socket.send(first);
 await waitFor(()=>started===1);socket.ws.close();await socket.closed;release();
 await delay(30);assert.equal(socket.received.some(v=>v.event==='ready'),false);
 const replay=await f.connect();replay.send(first);assert.equal(await replay.closed,4001);
 const next=await f.issue(),connected=await f.connect();connected.send(next);
 await waitFor(()=>connected.received.some(v=>v.event==='ready'));assert.equal(started,2);
});
test('fresh auth errors fail closed, revoked session after fresh check cannot enroll',async t=>{
 let mode='throw',active=true;
 const f=await setup(t,async()=>{if(mode==='throw')throw new Error('fixture unavailable');active=false;return true;},()=>active);
 const a=await f.issue(),one=await f.connect();one.send(a);assert.equal(await one.closed,4001);
 assert.equal(one.received.some(v=>v.event==='ready'),false);
 mode='revoked';const b=await f.issue(),two=await f.connect();two.send(b);assert.equal(await two.closed,4001);
 assert.equal(two.received.some(v=>v.event==='ready'),false);
});
test('hung fresh auth preserves handshake deadline and socket closes without ready',async t=>{
 let release,started=0;const gate=new Promise(r=>{release=r});t.after(release);
 const f=await setup(t,async()=>{started++;await gate;return true;});
 const ticket=await f.issue(),socket=await f.connect();socket.send(ticket);await waitFor(()=>started===1);
 const watchdog=new Promise((_,reject)=>{const timer=setTimeout(()=>reject(new Error('handshake timer was cleared too soon')),9500);t.after(()=>clearTimeout(timer));});
 assert.equal(await Promise.race([socket.closed,watchdog]),1006);
 release();assert.equal(socket.received.some(v=>v.event==='ready'),false);
});
