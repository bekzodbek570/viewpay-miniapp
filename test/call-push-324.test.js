import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID,createHash,webcrypto} from 'node:crypto';
import {createServer} from 'node:http';
import WebSocket from 'ws';
import {generateDevice} from '../web/direct-keys.js';
import {createNativePush} from '../api/_lib/native-push.js';
import {createSiteChat} from '../api/vibe-chat.js';
globalThis.crypto??=webcrypto;
const hex=x=>createHash('sha256').update(x).digest('hex');
const token='fake:APA'+'z'.repeat(100);
const bearer='b'.repeat(43),ref='website/sessions/'+hex('vibe-session-id:'+bearer);
const scope=hex('vibe-call-push:'+ref);
function storeFixture(){
 const rows=new Map(),sent=[],key=randomBytes(32);
 for(let id=1;id<=3;id++) rows.set('members/'+id,{first:'User',last:String(id),birthDate:'1999-02-01'});
 rows.set(ref,{until:Date.now()+600000});
 const store={get:async k=>structuredClone(rows.get(k)||null),put:async(k,v,replace)=>{if(!replace&&rows.has(k))return false;rows.set(k,structuredClone(v));return true;},remove:async k=>rows.delete(k)};
 const open=async()=>({store,directFiles:store});
 const push=createNativePush({open,key:()=>key,configured:()=>true,send:async p=>{sent.push(p)}});
 return {rows,sent,open,push,store};
}
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function waitFor(fn){for(let i=0;i<100;i++){const x=fn();if(x)return x;await delay(10)}throw Error('missing expected FCM delivery');}
test('Call push is opt-in, authenticated device/session only, data-only, expiring, private; no old clients or revoked session',async()=>{
 const {push,rows,sent}=storeFixture(),id='ABCD1234EFGH5678',peer={id,owner:'2'},c={native:true,active:()=>true,me:peer,sessionRef:ref};
 const invitation={id:randomUUID(),expiresAt:Date.now()+30000};
 await push.register(c,{token,consent:true});
 assert.equal(await push.hasCallDevice(peer),false);
 assert.equal(await push.notifyCall(peer,invitation),false);
 await push.register(c,{token,consent:true,call_push:true});
 assert.equal(await push.hasCallDevice(peer),true);
 assert.equal(await push.notifyCall({...peer,owner:'3'},invitation),false);
 assert.equal(await push.notifyCall(peer,{...invitation,expiresAt:Date.now()-1}),false);
 assert.equal(await push.notifyCall(peer,invitation,'call',()=>false),false);
 assert.equal(await push.notifyCall(peer,invitation,'call',null,()=>false),false);
 assert.equal(await push.notifyCall(peer,invitation),true);
 assert.equal(sent.length,1);assert.equal(sent[0].notification,undefined);
 assert.deepEqual(sent[0].data,{kind:'call',call_id:invitation.id,expires_at:String(invitation.expiresAt),recipient_scope:scope});
 assert.equal(sent[0].android.priority,'high');assert.ok(sent[0].android.ttl<=30000);
 assert.ok(!JSON.stringify(sent[0].data).includes(token));
 assert.equal(await push.notifyCall(peer,invitation,'call_end'),true);
 assert.equal(sent[1].data.kind,'call_end');
 rows.delete(ref);assert.equal(await push.hasCallDevice(peer),false);assert.equal(await push.notifyCall(peer,invitation),false);
});
test('Offline eligible Android receives ring push; authenticated reconnect replays only its still-ringing invitation; answer cancels push',async t=>{
 const {open,push,sent}=storeFixture(),chat=createSiteChat({open,nativePush:push,ringMs:5000});
 const server=createServer(async(req,res)=>{
   const chunks=[];for await(const chunk of req)chunks.push(chunk);req.body=JSON.parse(Buffer.concat(chunks));
   const native=req.headers.authorization==='Bearer '+bearer,cookie=req.headers.cookie,id=native?2:Number(cookie?.match(/^uid=(\d+)/)?.[1]);
   req.siteViewer=id?{id}:null;req.siteActive=v=>!!id&&(native?v==null:v==null||v===cookie);
   if(native){req.siteNative=true;req.siteSessionRef=ref;req.siteSocketActive=h=>h.authorization==='Bearer '+bearer&&!h.cookie&&!h.origin;}
   res.status=code=>(res.statusCode=code,res);res.json=x=>res.end(JSON.stringify(x));await chat.connect(req,res);
 });
 server.on('upgrade',(req,socket,head)=>chat.upgrade(req,socket,head));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
 t.after(()=>{chat.close();server.close()});
 const [a,b,c]=await Promise.all([generateDevice(),generateDevice(),generateDevice()]);
 async function connect(device,headers){
   const {ticket}=await(await fetch(url,{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({action:'connect',publicKey:device.publicKey})})).json();
   const ws=new WebSocket(url.replace('http','ws'),{headers});t.after(()=>ws.terminate());const queue=[];
   ws.on('message',data=>queue.push(JSON.parse(data)));
   const next=async filter=>{const found=await waitFor(()=>{const i=queue.findIndex(filter);return i<0?null:queue.splice(i,1)[0]});return found;};
   let seq=0;const ask=async(action,extra={})=>{const n=++seq;ws.send(JSON.stringify({seq:n,action,...extra}));return await next(q=>q.seq===n)};
   await new Promise(r=>ws.once('open',r));ws.send(JSON.stringify({ticket}));await next(q=>q.event==='ready');return {ws,ask,next,queue};
 }
 const androidHeaders={authorization:'Bearer '+bearer};
 const alice=await connect(a,{cookie:'uid=1',origin:url}),bob=await connect(b,androidHeaders);
 assert.match((await alice.ask('ring',{to:b.id})).error,/ruxsat/);
 assert.equal((await alice.ask('contact-invite',{to:b.id})).result.state,'pending');
 assert.equal((await bob.ask('contact-accept',{to:a.id})).result.state,'allowed');
 assert.equal((await bob.ask('push-register',{token,consent:true,call_push:true})).result.enabled,true);
 const closed=new Promise(r=>bob.ws.once('close',r));bob.ws.close();await closed;await delay(40);
 const ring=await alice.ask('ring',{to:b.id,kind:'video'});assert.ok(ring.result?.id);
 const id=ring.result.id,invitation=await waitFor(()=>sent.find(p=>p.data.kind==='call'));
 assert.equal(invitation.data.call_id,id);assert.equal(invitation.data.recipient_scope,scope);
 const other=await connect(c,{cookie:'uid=3',origin:url});
 assert.ok((await other.ask('accept',{id})).error);
 assert.deepEqual((await other.ask('call-pending')).result,{pending:null});
 assert.equal(other.queue.some(q=>q.event==='ring'),false);
 const bob2=await connect(b,androidHeaders),event=await bob2.next(q=>q.event==='ring');
 assert.equal(event.id,id);assert.equal(event.kind,'video');assert.ok(event.expires_at>Date.now());
 assert.equal((await bob2.ask('call-pending')).result.pending.id,id);
 assert.ok((await bob2.ask('accept',{id})).result);
 await alice.next(q=>q.event==='accepted'&&q.id===id);
 assert.deepEqual((await bob2.ask('call-pending')).result,{pending:null});
 const cancelled=await waitFor(()=>sent.find(p=>p.data.kind==='call_end'));
 assert.equal(cancelled.data.call_id,id);
 assert.ok((await alice.ask('end',{id})).result);
 await bob2.next(q=>q.event==='ended'&&q.id===id);
});
