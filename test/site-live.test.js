import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import {createSiteLive} from '../api/_lib/site-live.js';
import {directAdminKey} from '../api/_lib/direct-permissions.js';
import {createWebsitePremium,liveGiftCatalog} from '../api/_lib/site-premium.js';

const admin='90001',google='vibe_'+'a'.repeat(32),person='10001',other='10002',mail='owner@site.test';
const fakeOffer={type:'offer',sdp:'v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=sendonly\r\n'};
const fakeAnswer={type:'answer',sdp:'v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=recvonly\r\n'};
async function fixture(t,limits={viewers:4,durationMs:600000,connections:16},gifts=false){
  const records=new Map([[directAdminKey(google),{emailHash:createHash('sha256').update(mail).digest('hex')}]]);
  let time=1000000;
  const store={get:async k=>structuredClone(records.get(k)||null),put:async(k,v,replace=false)=>{if(!replace&&records.has(k))return false;records.set(k,structuredClone(v));return true;},remove:async k=>records.delete(k)};
  const open=async()=>({store}),starts=[];
  if(gifts){for(const id of [person,other,admin])records.set('members/'+id,{birthDate:'2000-01-01'});records.set('website/vcoin/accounts/'+person+'/state',{version:0,balance:25,until:0,history:[]});}
  const wallets=createWebsitePremium({open,adminId:admin,ownerEmail:()=>mail,now:()=>time});
  const live=createSiteLive({open,ownerId:admin,ownerEmail:()=>mail,limits,now:()=>time,...(gifts?{sendLiveGift:wallets.sendLiveGift}:{}),onStart:event=>starts.push(event)});
  const server=createServer();server.on('upgrade',(req,socket,head)=>{live.upgrade(req,socket,head)});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const host='127.0.0.1:'+server.address().port;
  const sessions=new Set(),sockets=[];
  t.after(()=>{for(const socket of sockets)socket.terminate();live.close();server.close()});
  const cookie=id=>'test-session='+id;
  async function ticket(id,body={action:'connect'},authenticated=true){
    if(authenticated&&id)sessions.add(id);
    const req={siteViewer:id?{id,first_name:id===person?'Ali\u202e':id===other?'Dilnoza':'VibeGo'}:null,siteSessionRef:authenticated?'session':null,siteActive:c=>authenticated&&sessions.has(id)&&(c==null||c===cookie(id)),body};
    const res={code:200,headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(data){this.data=data;return this}};
    await live.connect(req,res);assert.equal(res.headers['Cache-Control'],'private, no-store');return res;
  }
  async function socket(id,token,origin='http://'+host){
    const ws=new WebSocket('ws://'+host+'/api/site-live-stream',{headers:{cookie:cookie(id),origin}});sockets.push(ws);
    const rows=[],waiters=new Set();
    ws.on('message',raw=>{const row=JSON.parse(raw.toString());rows.push(row);for(const x of waiters)x()});
    ws.once('error',()=>{});
    await once(ws,'open');
    const api={ws,send:data=>ws.send(JSON.stringify(data)),has:event=>rows.some(x=>x.event===event),take:async(event)=>{
      const limit=Date.now()+2000;while(Date.now()<limit){const i=rows.findIndex(x=>x.event===event);if(i!==-1)return rows.splice(i,1)[0];await new Promise(resolve=>{const listener=()=>{clearTimeout(timer);waiters.delete(listener);resolve()};const timer=setTimeout(listener,25);waiters.add(listener)});}throw Error('Missing event '+event+' '+JSON.stringify(rows));
    }};
    api.send({ticket:token});return api;
  }
  async function user(id,fields={}){const r=await ticket(id,{action:'connect',...fields});assert.equal(r.code,200);const s=await socket(id,r.data.ticket);s.ready=await s.take('ready');await s.take('state');return s;}
  function status(){const res={headers:{},setHeader(k,v){this.headers[k]=v},json(value){this.value=value;return this}};live.publicStatus({},res);return res;}
  return {ticket,user,socket,advance:ms=>time+=ms,records,sessions,status,starts};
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


test('LIVE social: authenticated room-only comment events, verified display names, hearts and moderator controls',async t=>{
  const f=await fixture(t),host=await f.user(admin),viewer=await f.user(person),lobby=await f.user(other);
  host.send({action:'start'});const {id}=await host.take('started');assert.equal((await host.take('social')).hearts,0);
  await host.take('state');await viewer.take('state');await lobby.take('state');
  lobby.send({action:'comment',id,text:'I am not a watcher'});assert.match((await lobby.take('error')).error,/Avval jonli/);
  lobby.send({action:'heart',id});assert.match((await lobby.take('error')).error,/Avval jonli/);
  viewer.send({action:'watch',id});const {peer}=await viewer.take('watching');assert.deepEqual((await viewer.take('social')).comments,[]);await host.take('viewer-joined');await host.take('state');await viewer.take('state');await lobby.take('state');
  viewer.send({action:'comment',id,text:'<script>alert(1)</script>  Salom',name:'Administrator',admin:true,ownerId:admin});
  const c=(await host.take('comment')).comment;assert.equal(c.name,'Ali');assert.equal(c.host,false);assert.equal(c.text,'<script>alert(1)</script> Salom');
  assert.deepEqual(Object.keys(c).sort(),['host','id','name','text']);assert.notEqual(c.id,person);assert.deepEqual((await viewer.take('comment')).comment,c);await viewer.take('comment-accepted');
  viewer.send({action:'comment',id,text:'spam'});assert.match((await viewer.take('error')).error,/soniya kuting/);
  viewer.send({action:'remove-comment',id,commentId:c.id});assert.match((await viewer.take('error')).error,/faqat administrator/);
  viewer.send({action:'set-comments',id,enabled:false});assert.match((await viewer.take('error')).error,/faqat administrator/);
  viewer.send({action:'heart',id});assert.equal((await host.take('heart')).hearts,1);assert.equal((await viewer.take('heart')).hearts,1);
  viewer.send({action:'heart',id});f.advance(800);viewer.send({action:'heart',id});assert.equal((await host.take('heart')).hearts,2);await viewer.take('heart');
  host.send({action:'remove-comment',id,commentId:c.id});assert.equal((await viewer.take('comment-removed')).id,c.id);await host.take('comment-removed');
  host.send({action:'set-comments',id,enabled:false});assert.equal((await viewer.take('comments-enabled')).enabled,false);await host.take('comments-enabled');
  f.advance(4000);viewer.send({action:'comment',id,text:'Yana salom'});assert.match((await viewer.take('error')).error,/vaqtincha o‘chirdi/);
  host.send({action:'comment',id,text:'Admin javobi'});const adminComment=(await viewer.take('comment')).comment;assert.equal(adminComment.host,true);assert.equal(adminComment.name,'Administrator');await host.take('comment');await host.take('comment-accepted');
  lobby.send({action:'watch',id});await lobby.take('watching');const joined=await lobby.take('social');assert.equal(joined.comments.length,1);assert.equal(joined.comments[0].id,adminComment.id);assert.equal(joined.hearts,2);assert.equal(joined.commentsEnabled,false);
  // Two independently authenticated peers must report media readiness after
  // the SDP exchange; a reserved slot alone is not counted as playing video.
  host.send({action:'offer',peer,description:fakeOffer});await viewer.take('offer');
  viewer.send({action:'answer',peer,description:fakeAnswer});await host.take('answer');
  host.send({action:'media-ready',peer});viewer.send({action:'media-ready',peer});
  let count;for(let i=0;i<5;i++){count=await host.take('state');if(count.live.viewers===1)break;}
  assert.equal(count.live.viewers,1);assert.equal(count.live.count,2);
  viewer.send({action:'media-stopped',peer});assert.equal((await host.take('state')).live.viewers,0);
  host.send({action:'end'});await host.take('ended');await viewer.take('ended');
  host.send({action:'start'});const next=(await host.take('started')).id;assert.notEqual(next,id);const empty=await host.take('social');assert.deepEqual(empty.comments,[]);assert.equal(empty.hearts,0);assert.equal(empty.commentsEnabled,true);
});

test('LIVE social: bounded comment history, safe name/text limits, old room IDs and guest inputs rejected',async t=>{
  const f=await fixture(t),host=await f.user(admin),viewer=await f.user(person),late=await f.user(other);
  host.send({action:'start'});const {id}=await host.take('started');await host.take('social');
  viewer.send({action:'watch',id});await viewer.take('watching');await viewer.take('social');
  viewer.send({action:'comment',id:'previous-room',text:'Wrong room'});assert.match((await viewer.take('error')).error,/Avval jonli/);
  viewer.send({action:'comment',id,text:'x'.repeat(181)});assert.match((await viewer.take('error')).error,/180 belgidan/);
  viewer.send({action:'comment',id,text:'\u0001\u202e'});assert.match((await viewer.take('error')).error,/matnini yozing/);
  for(let i=0;i<41;i++){
    f.advance(2600);viewer.send({action:'comment',id,text:'Izoh '+i});const got=await host.take('comment');if(i===40)assert.ok(got.removed);
    await viewer.take('comment');await viewer.take('comment-accepted');
  }
  late.send({action:'watch',id});await late.take('watching');const snapshot=await late.take('social');
  assert.equal(snapshot.comments.length,40);assert.equal(snapshot.comments[0].text,'Izoh 1');assert.equal(snapshot.comments.at(-1).text,'Izoh 40');
});

test('LIVE preserves natural camera framing and fits the entire frame on mobile',async()=>{
 const {liveCaptureOptions}=await import('../web/live.js');
 assert.equal(liveCaptureOptions.video.aspectRatio,undefined);
 assert.equal(liveCaptureOptions.video.resizeMode.ideal,'none');
 const {readFileSync}=await import('node:fs');
 const css=readFileSync(new URL('../web/live.css',import.meta.url),'utf8');
 assert.match(css,/#webAction \.live-stage video\.live-video\{[^}]*object-fit:contain!important[^}]*object-position:center!important/);
 assert.doesNotMatch(css,/\.live-video\{[^}]*object-fit:cover/);
});


test('LIVE public status is seat-independent and anonymous; start callback fires once for a verified owner',async t=>{
  const f=await fixture(t);assert.deepEqual(f.status().value,{live:false});assert.match(f.status().headers['Cache-Control'],/public/);
  const outsider=await f.user(person),host=await f.user(admin);
  outsider.send({action:'start'});await outsider.take('error');assert.equal(f.starts.length,0);
  host.send({action:'start'});const {id}=await host.take('started');await host.take('state');
  const status=f.status().value;assert.deepEqual(Object.keys(status).sort(),['endsAt','live','startedAt']);assert.equal(status.live,true);assert.equal(status.endsAt-status.startedAt,600000);
  assert.deepEqual(f.starts,[{id,startedAt:status.startedAt,endsAt:status.endsAt}]);
  host.send({action:'start'});await host.take('error');assert.equal(f.starts.length,1);
  f.advance(600001);assert.deepEqual(f.status().value,{live:false});assert.equal((await host.take('ended')).reason,'time-limit');
});

test('LIVE virtual gifts use the real wallet: confirm, room authorization, fixed price, private receipt, nonce replay and end recovery',async t=>{
  const f=await fixture(t,undefined,true),host=await f.user(admin),viewer=await f.user(person),lobby=await f.user(other);
  assert.deepEqual(viewer.ready.gifts,liveGiftCatalog);host.send({action:'start'});const {id}=await host.take('started');await host.take('social');
  const nonce='a'.repeat(48),command={action:'gift',id,giftId:'rose',nonce,confirm:true,cost:0,recipient:other,sender:admin};
  // Lobby users cannot charge their wallet, and even the owner cannot buy a gift on their own stream.
  lobby.send(command);assert.equal((await lobby.take('gift-error')).retryable,false);
  host.send(command);assert.equal((await host.take('gift-error')).retryable,false);
  viewer.send({action:'watch',id});const {peer}=await viewer.take('watching');await viewer.take('social');await host.take('viewer-joined');
  viewer.send(command);assert.equal((await viewer.take('gift-error')).retryable,false);assert.equal(f.records.get('website/vcoin/accounts/'+person+'/state').balance,25);
  host.send({action:'offer',peer,description:fakeOffer});await viewer.take('offer');viewer.send({action:'answer',peer,description:fakeAnswer});await host.take('answer');
  host.send({action:'media-ready',peer});viewer.send({action:'media-ready',peer});let readyState;for(let i=0;i<5;i++){readyState=await host.take('state');if(readyState.live.viewers===1)break;}assert.equal(readyState.live.viewers,1);
  viewer.send({...command,confirm:false});assert.equal((await viewer.take('gift-error')).retryable,false);
  viewer.send(command);const event=await host.take('gift'),ownPublic=await viewer.take('gift'),receipt=await viewer.take('gift-receipt');
  assert.deepEqual(event.gift,{kind:'rose',emoji:'🌹',label:'Atirgul',cost:1,name:'Ali'});assert.deepEqual(ownPublic,event);
  assert.ok(!JSON.stringify(event).includes(nonce)&&!JSON.stringify(event).includes('balanceAfter')&&!JSON.stringify(event).includes('sender')&&!JSON.stringify(event).includes(person));
  assert.equal(receipt.balanceAfter,24);assert.equal(receipt.cost,1);assert.equal(receipt.replayed,false);
  assert.equal(f.records.get('website/vcoin/accounts/'+person+'/state').balance,24);assert.equal(f.records.has('website/vcoin/accounts/'+admin+'/state'),false);
  assert.equal(lobby.has('gift'),false);assert.equal(host.has('gift-receipt'),false);
  viewer.send(command);const replay=await viewer.take('gift-receipt');assert.equal(replay.replayed,true);assert.equal(replay.balanceAfter,24);assert.equal(host.has('gift'),false);
  host.send({action:'end'});await host.take('ended');await viewer.take('ended');
  viewer.send(command);assert.equal((await viewer.take('gift-receipt')).replayed,true);
  viewer.send({...command,nonce:'b'.repeat(48)});assert.equal((await viewer.take('gift-error')).retryable,false);assert.equal(f.records.get('website/vcoin/accounts/'+person+'/state').balance,24);
});
