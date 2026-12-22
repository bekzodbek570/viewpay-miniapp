import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import {createSiteLive} from '../api/_lib/site-live.js';
import {directAdminKey} from '../api/_lib/direct-permissions.js';

const admin='9001',google='vibe_'+'a'.repeat(32),person='1001',other='1002',mail='owner@site.test';
const fakeOffer={type:'offer',sdp:'v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=sendonly\r\n'};
const fakeAnswer={type:'answer',sdp:'v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=recvonly\r\n'};
async function fixture(t,limits={viewers:4,durationMs:600000,connections:16}){
  const records=new Map([[directAdminKey(google),{emailHash:createHash('sha256').update(mail).digest('hex')}]]);
  let time=1000000;
  const live=createSiteLive({open:async()=>({store:{get:async k=>records.get(k)}}),ownerId:admin,ownerEmail:()=>mail,limits,now:()=>time});
  const server=createServer();server.on('upgrade',(req,socket,head)=>{live.upgrade(req,socket,head)});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const host='127.0.0.1:'+server.address().port;
  const sessions=new Set(),sockets=[];
  t.after(()=>{for(const socket of sockets)socket.terminate();live.close();server.close()});
  const cookie=id=>'test-session='+id;
  async function ticket(id,body={action:'connect'},authenticated=true){
    if(authenticated&&id)sessions.add(id);
    const req={siteViewer:id?{id}:null,siteSessionRef:authenticated?'session':null,siteActive:c=>authenticated&&sessions.has(id)&&(c==null||c===cookie(id)),body};
    const res={code:200,headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(data){this.data=data;return this}};
    await live.connect(req,res);assert.equal(res.headers['Cache-Control'],'private, no-store');return res;
  }
  async function socket(id,token,origin='http://'+host){
    const ws=new WebSocket('ws://'+host+'/api/site-live-stream',{headers:{cookie:cookie(id),origin}});sockets.push(ws);
    const rows=[],waiters=new Set();
    ws.on('message',raw=>{const row=JSON.parse(raw.toString());rows.push(row);for(const x of waiters)x()});
    ws.once('error',()=>{});
    await once(ws,'open');
    const api={ws,send:data=>ws.send(JSON.stringify(data)),take:async(event)=>{
      const limit=Date.now()+2000;while(Date.now()<limit){const i=rows.findIndex(x=>x.event===event);if(i!==-1)return rows.splice(i,1)[0];await new Promise(resolve=>{const listener=()=>{clearTimeout(timer);waiters.delete(listener);resolve()};const timer=setTimeout(listener,25);waiters.add(listener)});}throw Error('Missing event '+event+' '+JSON.stringify(rows));
    }};
    api.send({ticket:token});return api;
  }
  async function user(id,fields={}){const r=await ticket(id,{action:'connect',...fields});assert.equal(r.code,200);const s=await socket(id,r.data.ticket);s.ready=await s.take('ready');await s.take('state');return s;}
  return {ticket,user,socket,advance:ms=>time+=ms,records,sessions};
}

test('Jonli efir: authenticated owner only, forged admin flags denied, spectator never broadcasts',async t=>{
  const f=await fixture(t);
  assert.equal((await f.ticket(null)).code,403);assert.equal((await f.ticket(person,{action:'connect'},false)).code,403);
  const v=await f.user(person,{admin:true,ownerId:admin});assert.equal(v.ready.admin,false);
  v.send({action:'start'});assert.match((await v.take('error')).error,/Faqat administrator/);
  const owner=await f.user(google);assert.equal(owner.ready.admin,true);
  owner.send({action:'start'});const {id}=await owner.take('started');
  const status=await owner.take('state');assert.equal(status.live.id,id);assert.equal(status.hosting,true);assert.equal(status.viewerLimit,4);assert.equal(status.durationMs,600000);
  assert.equal((await v.take('state')).live.id,id);
  v.send({action:'end'});assert.match((await v.take('error')).error,/huquqingiz yo‘q/);
  owner.send({action:'end'});assert.equal((await owner.take('ended')).reason,'finished');assert.equal((await v.take('state')).live,null);
});

test('Jonli efir: authenticated viewers receive one direction only; peer IDs cannot hijack offers or answers; four seats capped',async t=>{
  const f=await fixture(t),host=await f.user(admin),viewer=await f.user(person),stranger=await f.user(other);
  host.send({action:'start'});const {id}=await host.take('started');await host.take('state');await viewer.take('state');await stranger.take('state');
  viewer.send({action:'watch',id});const {peer}=await viewer.take('watching');assert.equal((await host.take('viewer-joined')).peer,peer);
  stranger.send({action:'answer',peer,description:fakeAnswer});assert.match((await stranger.take('error')).error,/ruxsat yo‘q/);
  host.send({action:'offer',peer,description:{...fakeOffer,sdp:fakeOffer.sdp.replace('sendonly','sendrecv')}});assert.match((await host.take('error')).error,/noto‘g‘ri/);
  host.send({action:'offer',peer,description:fakeOffer});assert.deepEqual((await viewer.take('offer')).description,fakeOffer);
  viewer.send({action:'answer',peer,description:{...fakeAnswer,sdp:fakeAnswer.sdp.replace('recvonly','sendrecv')}});assert.match((await viewer.take('error')).error,/noto‘g‘ri/);
  viewer.send({action:'answer',peer,description:fakeAnswer});assert.deepEqual((await host.take('answer')).description,fakeAnswer);
  for(const uid of ['1003','1004','1005']){const c=await f.user(uid);c.send({action:'watch',id});await c.take('watching');await host.take('viewer-joined');}
  stranger.send({action:'watch',id});assert.match((await stranger.take('error')).error,/joylari to‘ldi/);
  viewer.send({action:'leave'});await viewer.take('left');assert.equal((await host.take('viewer-left')).peer,peer);
  stranger.send({action:'watch',id});await stranger.take('watching');
});

test('Jonli efir: hard duration and host disconnect terminate broadcaster state; owner marker hash must match',async t=>{
  const f=await fixture(t);
  f.records.set(directAdminKey(google),{emailHash:'incorrect'});
  const unauthorised=await f.user(google);assert.equal(unauthorised.ready.admin,false);
  const host=await f.user(admin),viewer=await f.user(person);
  host.send({action:'start'});const {id}=await host.take('started');await host.take('state');await viewer.take('state');
  viewer.send({action:'watch',id});await viewer.take('watching');await host.take('viewer-joined');
  f.advance(600001);viewer.send({action:'status'});assert.equal((await viewer.take('ended')).reason,'time-limit');assert.equal((await host.take('ended')).reason,'time-limit');
  // Consume the prior end notifications and prove the second room actually disappears on owner disconnect.
  await viewer.take('state');await viewer.take('state');await viewer.take('state');
  host.send({action:'start'});const second=await host.take('started');
  const started=await viewer.take('state');assert.equal(started.live.id,second.id);
  host.ws.close();await once(host.ws,'close');assert.equal((await viewer.take('state')).live,null);
});

test('Jonli efir: ticket cookie binding, expiry, replay and binary signalling rejected',async t=>{
  const f=await fixture(t);
  const key=(await f.ticket(person)).data.ticket,s=await f.socket(other,key);assert.equal((await once(s.ws,'close'))[0],4001);
  const first=await f.socket(person,key);await first.take('ready');
  const replay=await f.socket(person,key);assert.equal((await once(replay.ws,'close'))[0],4001);
  const timeout=(await f.ticket(other)).data.ticket;f.advance(20001);const expired=await f.socket(other,timeout);assert.equal((await once(expired.ws,'close'))[0],4001);
  first.ws.send(Buffer.from('video'));assert.equal((await once(first.ws,'close'))[0],4008);
});
