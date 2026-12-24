import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto,randomUUID} from 'node:crypto';
import {generateDevice,identity,channelKeys,mediaKeys,parseCode,validCode,pretty} from '../web/direct-keys.js';
import sharp from 'sharp';
import {createMessages,publicCard,Notice,chunkSize,maxFileBytes} from '../api/_lib/direct-messages.js';
import {createSiteChat} from '../api/vibe-chat.js';
import {createChannelStore} from '../api/_lib/channel-store.js';

globalThis.crypto??=webcrypto;
const fixtureAvatar=async()=> 'data:image/jpeg;base64,'+(await sharp({create:{width:32,height:32,channels:3,background:'#334455'}}).jpeg().toBuffer()).toString('base64');
function storage(){
  const data=new Map();
  for(let id=1;id<=3;id++)data.set('members/'+id,{first:'User',last:String(id),birthDate:'1999-02-01'});
  const store={
    async get(key){return structuredClone(data.get(key)||null)},
    async remove(key){data.delete(key)},
    async put(key,value,replace){
      if(!replace&&data.has(key))return false;
      data.set(key,structuredClone(value));return true;
    }
  };
  return {data,store,open:async()=>({store,directFiles:store})};
}
test('Both members can open their messages in either direction and invitations identify the device',async()=>{
  const [a,b,c]=await Promise.all([generateDevice(),generateDevice(),generateDevice()]);
  const {id}=await identity(b.publicKey);
  assert.equal(id,b.id);assert.ok(validCode(id));
  assert.equal(parseCode('https://vibego.uz/sayt/call#'+pretty(id).toLowerCase()),id);
  assert.equal(validCode('invalid'),false);
  assert.equal(a.secret.extractable,false);
  const ab=await channelKeys(a,b),ba=await channelKeys(b,a),cb=await channelKeys(c,b);
  const clear='Shaxsiy suhbat 🔒';
  const first={...await ab.seal(clear),from:a.id};
  assert.ok(!JSON.stringify(first).includes(clear));
  assert.equal(await ba.read(first),clear);
  assert.equal(await ab.read(first),clear);
  const second={...await ba.seal('Xo‘p'),from:b.id};
  assert.equal(await ab.read(second),'Xo‘p');
  await assert.rejects(()=>cb.read(second));
  await assert.rejects(()=>channelKeys(a,{...b,id:c.id}));
});
test('Relayed audio and video are encrypted for the accepted pair and call only',async()=>{
  const [a,b,c]=await Promise.all([generateDevice(),generateDevice(),generateDevice()]);
  const call=randomUUID();
  const ab=await mediaKeys(a,b,call),ba=await mediaKeys(b,a,call);
  const other=await mediaKeys(c,a,call),later=await mediaKeys(b,a,randomUUID());
  for(const kind of [1,2]){
    const payload=new Uint8Array([5,12,16,24]);
    const packet=await ab.encode(kind,payload);
    const opened=await ba.decode(packet);
    assert.deepEqual(new Uint8Array(opened.content),payload);
    assert.equal(opened.kind,kind);
    await assert.rejects(()=>other.decode(packet));
    await assert.rejects(()=>later.decode(packet));
  }
});
test('A participant sees their own pair only. A third party gets no history or inbox entry',async()=>{
  const {open,data}=storage();
  const m=createMessages(open);
  const [a,b,c]=await Promise.all([generateDevice(),generateDevice(),generateDevice()]);
  const [alice,bob,other]=await Promise.all([a,b,c].map((k,i)=>m.enroll({id:i+1},k.publicKey)));
  assert.deepEqual(Object.keys(publicCard(alice)).sort(),['id','name','publicKey']);
  assert.deepEqual(await m.resolve(alice,b.id),bob);
  await assert.rejects(()=>m.enroll({id:3},a.publicKey),Notice);
  await assert.rejects(()=>m.enroll({id:4},a.publicKey),Notice);
  await assert.rejects(()=>m.resolve(alice,a.id),Notice);
  await assert.rejects(()=>m.resolve(alice,'not-a-vibe-id'),Notice);
  await assert.rejects(()=>m.history(other,bob,-1),Notice);
  await assert.rejects(()=>m.send(other,bob,{text:'no plaintext allowed'}),Notice);
  const secret='Faqat ikkimizga';
  const keys=await channelKeys(a,b);
  const incoming={...await keys.seal(secret),from:other.id,text:secret};
  const item=await m.send(alice,bob,incoming);
  assert.equal(item.from,a.id);
  assert.deepEqual(await m.send(alice,bob,incoming),item);
  assert.deepEqual((await m.history(bob,alice)).items,[item]);
  assert.deepEqual((await m.history(alice,bob)).items,[item]);
  assert.deepEqual((await m.history(other,bob)).items,[]);
  assert.deepEqual((await m.history(other,alice)).items,[]);
  assert.deepEqual(await m.contacts(other),[]);
  assert.deepEqual((await m.contacts(alice)).map(x=>x.id),[bob.id]);
  assert.deepEqual((await m.contacts(bob)).map(x=>x.id),[alice.id]);
  assert.ok(!JSON.stringify([...data]).includes(secret));
});
test('Read receipts mark only a real message from the other member, persist, and never move backward',async()=>{
  const {open}=storage(),m=createMessages(open);
  const [a,b,c]=await Promise.all([generateDevice(),generateDevice(),generateDevice()]);
  const [alice,bob,other]=await Promise.all([a,b,c].map((k,i)=>m.enroll({id:i+1},k.publicKey)));
  const ab=await channelKeys(a,b),ba=await channelKeys(b,a);
  const first=await m.send(alice,bob,await ab.seal('first')),second=await m.send(alice,bob,await ab.seal('second')),own=await m.send(bob,alice,await ba.seal('own'));
  assert.deepEqual(await m.readReceipts(alice,bob),{myRead:null,peerRead:null});
  await assert.rejects(()=>m.markRead(bob,alice,own.nonce),Notice);
  await assert.rejects(()=>m.markRead(other,alice,first.nonce),Notice);
  await assert.rejects(()=>m.markRead(bob,alice,randomUUID()),Notice);
  const receipt={nonce:second.nonce,at:second.at};
  assert.deepEqual(await m.markRead(bob,alice,second.nonce),{changed:true,receipt});
  assert.deepEqual(await m.markRead(bob,alice,first.nonce),{changed:false,receipt});
  assert.deepEqual(await createMessages(open).readReceipts(alice,bob),{myRead:null,peerRead:receipt});
  assert.deepEqual(await m.readReceipts(other,alice),{myRead:null,peerRead:null});
});
test('Legacy room search handles either sorted device position and filters unrelated folders',async()=>{
  const a='0000000000000001',b='0000000000000002',c='0000000000000003',d='0000000000000004';
  const dirs={'direct/rooms':[a,b,c,'malformed'],['direct/rooms/'+a]:[b,c],['direct/rooms/'+b]:[c,d],['direct/rooms/'+c]:[d]};
  const bucket={list:async(path,{search,offset,limit})=>({data:(dirs[path]||[]).filter(n=>!search||n.includes(search)).slice(offset,offset+limit).map(name=>({name,id:null}))})};
  const store=createChannelStore({listBuckets:async()=>({data:[{name:'test',public:false}]}),from:()=>bucket},'test');
  assert.deepEqual((await store.directRooms(b)).sort(),[a,c,d]);
  await assert.rejects(()=>store.directRooms('../invalid'));
});
test('Opening a chat persists for its opener, and a missing inbox is rebuilt only from its existing encrypted rooms',async()=>{
  const {open,data,store}=storage();
  const [a,b,c]=await Promise.all([generateDevice(),generateDevice(),generateDevice()]);
  const m=createMessages(open);
  const [alice,bob,other]=await Promise.all([a,b,c].map((k,i)=>m.enroll({id:i+1},k.publicKey)));
  await m.remember(alice,bob);
  assert.deepEqual((await createMessages(open).contacts(alice)).map(x=>x.id),[bob.id]);
  assert.deepEqual(await m.contacts(bob),[]);
  // Generate genuine encrypted history for two pairs and remove only the
  // index of Alice in this isolated test fixture.
  const ab=await channelKeys(a,b),bc=await channelKeys(b,c);
  const saved=await m.send(alice,bob,await ab.seal('old message'));
  await m.send(bob,other,await bc.seal('unrelated message'));
  data.delete('direct/inbox/'+a.id);
  // Even an erroneously broad list may never grant access to another room.
  store.directRooms=async id=>{assert.equal(id,a.id);return [a.id,b.id,c.id,'bad']};
  const restarted=createMessages(open),list=await restarted.contacts(alice,async()=>null,true);
  assert.deepEqual(list.map(x=>x.id),[b.id]);
  assert.equal(await ab.read(list[0].last),'old message');
  assert.deepEqual((await restarted.history(alice,bob)).items,[saved]);
  assert.deepEqual((await createMessages(open).contacts(alice)).map(x=>x.id),[b.id]);
});
test('Concurrent sends are serialized and older pages remain available only to the same pair',async()=>{
  const m=createMessages(storage().open);
  const [a,b,c]=await Promise.all([generateDevice(),generateDevice(),generateDevice()]);
  const [me,peer,other]=await Promise.all([a,b,c].map((k,i)=>m.enroll({id:i+1},k.publicKey)));
  const keys=await channelKeys(a,b),receiver=await channelKeys(b,a);
  const packets=await Promise.all(Array.from({length:16},(_,i)=>keys.seal(String(i))));
  await Promise.all(packets.map(packet=>m.send(me,peer,packet)));
  const recent=await m.history(peer,me);
  assert.equal(recent.older,0);assert.equal(recent.items.length,2);
  const old=await m.history(peer,me,recent.older);
  assert.equal(old.older,null);
  assert.deepEqual(await Promise.all([...old.items,...recent.items].map(x=>receiver.read(x))),packets.map((_,i)=>String(i)));
  assert.deepEqual((await m.history(other,peer,0)).items,[]);
});
test('A raw Telegram launch, supplied user ID or expired session cannot obtain a site socket ticket',async t=>{
  const chat=createSiteChat({open:storage().open});t.after(()=>chat.close());
  const {publicKey}=await generateDevice();
  const body={action:'connect',initData:'user=1',userId:1,publicKey};
  const res={setHeader(){},status(code){this.code=code;return this},json(x){return x}};
  for(const extra of [{},{siteViewer:{id:1},siteActive:()=>false}]){
    const value=await chat.connect({body,...extra},res);
    assert.equal(res.code,403);assert.equal(value.ticket,undefined);
  }
  const reply=await chat.connect({body,siteViewer:{id:2},siteActive:()=>true},res);
  assert.ok(reply.ticket);assert.equal(reply.me.name,'User 2');assert.equal(reply.me.owner,undefined);
});

test('Large encrypted attachments preserve bytes across chunks, are not stored in history, and cannot be read by a third user',async()=>{
  const {open,data}=storage(),m=createMessages(open);
  const [a,b,c]=await Promise.all([generateDevice(),generateDevice(),generateDevice()]);
  const [alice,bob,other]=await Promise.all([a,b,c].map((k,i)=>m.enroll({id:i+1},k.publicKey)));
  const keys=await channelKeys(a,b),receiver=await channelKeys(b,a),foreign=await channelKeys(c,a);
  const bytes=new Uint8Array(chunkSize+30000);for(let i=0;i<bytes.length;i++)bytes[i]=i%251;
  const id=randomUUID(),message=await keys.seal('\0VibeGo:'+JSON.stringify({kind:'file',name:'test.mp4',size:bytes.length,fileId:id}));
  const bound=i=>'attachment/'+id+'/'+i;
  assert.equal((await m.fileStart(alice,bob,message,bytes.length)).count,2);
  await assert.rejects(()=>m.fileFinish(alice,bob,message.nonce),Notice);
  await assert.rejects(()=>m.fileRead(bob,alice,a.id,message.nonce),Notice);
  for(let i=0;i<2;i++){
    const encrypted=await keys.sealBytes(bytes.slice(i*chunkSize,(i+1)*chunkSize),bound(i));
    assert.deepEqual(await m.filePart(alice,bob,message.nonce,i,encrypted),{ok:true});
    await assert.rejects(()=>m.filePart(other,bob,message.nonce,i,encrypted),Notice);
  }
  const packet=await m.fileFinish(alice,bob,message.nonce),history=await m.history(bob,alice);
  assert.deepEqual(history.items,[packet]);assert.ok(JSON.stringify(history).length<1000);
  assert.deepEqual(await m.fileRead(bob,alice,a.id,packet.nonce),{count:2,size:bytes.length});
  for(let i=0;i<2;i++){
    const downloaded=await m.fileRead(bob,alice,a.id,packet.nonce,i);
    assert.deepEqual(new Uint8Array(await receiver.readBytes(downloaded,bound(i))),bytes.slice(i*chunkSize,(i+1)*chunkSize));
    await assert.rejects(()=>receiver.readBytes(downloaded,bound(1-i)));
    await assert.rejects(()=>foreign.readBytes(downloaded,bound(i)));
  }
  await assert.rejects(()=>m.fileRead(other,alice,a.id,packet.nonce),Notice);
  await assert.rejects(()=>m.fileRead(bob,alice,c.id,packet.nonce),Notice);
  await assert.rejects(()=>m.fileStart(alice,bob,packet,maxFileBytes+1),Notice);
  const big=await keys.seal('big');assert.equal((await m.fileStart(alice,bob,big,maxFileBytes)).count,Math.ceil(maxFileBytes/chunkSize));await m.fileAbort(alice,bob,big.nonce);
  assert.ok(!JSON.stringify([...data]).includes('test.mp4'));
  for(const [key,value] of data)if(key.includes('/files/'))assert.ok(JSON.stringify(value).length<5*1024*1024);
});
test('Profile photos are per Vibe device, survive re-enrollment, show to contacts and can be removed',async()=>{
  const m=createMessages(storage().open),[a,b]=await Promise.all([generateDevice(),generateDevice()]);
  const [alice,bob]=await Promise.all([m.enroll({id:1},a.publicKey),m.enroll({id:2},b.publicKey)]);
  const input=await fixtureAvatar();
  const changed=await m.updateAvatar(alice,input), avatar=changed.avatar;assert.match(avatar,/^data:image\/jpeg;base64,/);assert.equal(publicCard(changed).avatar,avatar);
  assert.equal((await m.enroll({id:1},a.publicKey)).avatar,avatar);
  assert.equal((await m.resolve(bob,a.id)).avatar,avatar);
  await m.send(alice,bob,await (await channelKeys(a,b)).seal('Hello'));
  assert.equal((await m.contacts(bob))[0].avatar,avatar);
  await assert.rejects(()=>m.updateAvatar(alice,'data:image/svg+xml,<svg/>'),Notice);
  await assert.rejects(()=>m.updateAvatar({...alice,owner:'2'},avatar),Notice);
  await m.updateAvatar(alice,null);assert.equal((await m.contacts(bob))[0].avatar,undefined);
  assert.equal((await m.enroll({id:1},a.publicKey)).avatar,undefined);
});

test('Website-session HTTP uploads and realtime chat deliver a file and reject a foreign session',async t=>{
  const {createServer}=await import('node:http'),{default:WebSocket}=await import('ws');
  let turnCalls=0;const revokedCookies=new Set();
  const chat=createSiteChat({open:storage().open,turnIce:async()=>{turnCalls++;return [{urls:['turn:turn.cloudflare.com:3478'],username:'temporary',credential:'ephemeral'}]}});
  const server=createServer(async(req,res)=>{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);req.body=JSON.parse(Buffer.concat(chunks));
    const cookie=req.headers.cookie,id=Number(cookie?.match(/^uid=(\d+)/)?.[1]);
    req.siteViewer=id?{id}:null;req.siteActive=value=>!!id&&!revokedCookies.has(cookie)&&(value==null||value===cookie);
    req.siteSessionRef=cookie;req.siteSessionRevoke=async()=>{revokedCookies.add(cookie);};
    res.status=code=>(res.statusCode=code,res);res.json=x=>{res.setHeader('content-type','application/json');return res.end(JSON.stringify(x))};
    await chat.connect(req,res);
  });
  server.on('upgrade',(req,socket,head)=>chat.upgrade(req,socket,head));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  t.after(()=>{chat.close();server.close()});
  const http=(id,data,session='main')=>fetch(url,{method:'POST',headers:{cookie:'uid='+id+'; sid='+session,'content-type':'application/json'},body:JSON.stringify(data)});
  async function connect(device,id,session='main'){
    const {ticket}=await (await http(id,{action:'connect',publicKey:device.publicKey},session)).json();
    const ws=new WebSocket(url.replace('http','ws'),{origin:url,headers:{cookie:'uid='+id+'; sid='+session}});
    t.after(()=>ws.terminate());
    const queue=[],waiters=[];
    ws.on('message',raw=>{const message=JSON.parse(raw);const i=waiters.findIndex(x=>x.filter(message));if(i>=0)waiters.splice(i,1)[0].resolve(message);else queue.push(message)});
    const next=filter=>new Promise((resolve,reject)=>{const i=queue.findIndex(filter);if(i>=0)return resolve(queue.splice(i,1)[0]);const timer=setTimeout(()=>reject(Error('Missing socket event')),5000);waiters.push({filter,resolve:m=>{clearTimeout(timer);resolve(m)}})});
    await new Promise(resolve=>ws.once('open',resolve));ws.send(JSON.stringify({ticket}));await next(q=>q.event==='ready');
    return {ws,next};
  }
  const [a,b,c]=await Promise.all([generateDevice(),generateDevice(),generateDevice()]);
  const [alice,bob,other]=await Promise.all([connect(a,1),connect(b,2),connect(c,3)]);
  const ab=await channelKeys(a,b),ba=await channelKeys(b,a);
  const input=await fixtureAvatar();alice.ws.send(JSON.stringify({seq:1,action:'avatar',avatar:input}));const avatar=(await alice.next(q=>q.seq===1)).result.avatar;assert.match(avatar,/^data:image\/jpeg;base64,/);
  bob.ws.send(JSON.stringify({seq:2,action:'open',to:a.id}));assert.equal((await bob.next(q=>q.seq===2)).result.peer.avatar,avatar);
  const reopened=await connect(b,2,'other-device');reopened.ws.send(JSON.stringify({seq:101,action:'contacts'}));assert.deepEqual((await reopened.next(q=>q.seq===101)).result.people.map(x=>x.id),[a.id]);
  alice.ws.send(JSON.stringify({seq:102,action:'contacts'}));assert.deepEqual((await alice.next(q=>q.seq===102)).result.people,[]);
  // Unknown accounts may request access, but cannot message, ring or upload.
  bob.ws.send(JSON.stringify({seq:199,action:'profile-save',details:{handle:'Bob_2026'}}));assert.equal((await bob.next(q=>q.seq===199)).result.profile.handle,'Bob_2026');
  alice.ws.send(JSON.stringify({seq:200,action:'find-handle',handle:'@BOB_2026'}));assert.deepEqual((await alice.next(q=>q.seq===200)).result,{id:b.id});
  const unapproved=await ab.seal('blocked');
  alice.ws.send(JSON.stringify({seq:201,action:'send',to:b.id,packet:unapproved}));assert.match((await alice.next(q=>q.seq===201)).error,/ruxsat/);
  alice.ws.send(JSON.stringify({seq:202,action:'ring',to:b.id,kind:'audio'}));assert.match((await alice.next(q=>q.seq===202)).error,/ruxsat/);
  assert.equal((await http(1,{action:'file-start',deviceId:a.id,to:b.id,packet:unapproved,size:10})).status,400);
  bob.ws.send(JSON.stringify({seq:401,action:'settings-save',patch:{allowRequests:false,previews:false},owner:1}));assert.equal((await bob.next(q=>q.seq===401)).result.settings.allowRequests,false);
  alice.ws.send(JSON.stringify({seq:402,action:'settings-get',owner:2}));assert.equal((await alice.next(q=>q.seq===402)).result.settings.allowRequests,true);
  alice.ws.send(JSON.stringify({seq:403,action:'contact-invite',to:b.id}));assert.match((await alice.next(q=>q.seq===403)).error,/so‘rovlarini o‘chirgan/);
  bob.ws.send(JSON.stringify({seq:404,action:'settings-save',patch:{allowRequests:true}}));assert.equal((await bob.next(q=>q.seq===404)).result.settings.previews,false);
  reopened.ws.send(JSON.stringify({seq:405,action:'settings-get'}));assert.equal((await reopened.next(q=>q.seq===405)).result.settings.previews,false);
  bob.ws.send(JSON.stringify({seq:406,action:'active-devices'}));const deviceList=(await bob.next(q=>q.seq===406)).result.devices;assert.ok(deviceList.length>=2);assert.equal(deviceList.filter(x=>x.current).length,1);assert.ok(deviceList.every(x=>x.id===b.id));assert.ok(deviceList.every(x=>!('key' in x)&&!('cookie' in x)));const remote=deviceList.find(x=>x.canEnd);const currentDevice=deviceList.find(x=>x.current);assert.ok(remote);assert.equal(currentDevice.canEnd,false);
  other.ws.send(JSON.stringify({seq:411,action:'end-device',sessionId:remote.sessionId}));assert.ok((await other.next(q=>q.seq===411)).error);
  bob.ws.send(JSON.stringify({seq:412,action:'end-device',sessionId:currentDevice.sessionId}));assert.ok((await bob.next(q=>q.seq===412)).error);
  alice.ws.send(JSON.stringify({seq:203,action:'contact-invite',to:b.id}));assert.equal((await alice.next(q=>q.seq===203)).result.state,'pending');
  assert.equal((await bob.next(q=>q.event==='contact-request')).peer.id,a.id);
  reopened.ws.send(JSON.stringify({seq:204,action:'contact-requests'}));assert.equal((await reopened.next(q=>q.seq===204)).result.requests[0].id,a.id);
  alice.ws.send(JSON.stringify({seq:205,action:'contact-accept',to:b.id}));assert.ok((await alice.next(q=>q.seq===205)).error);
  bob.ws.send(JSON.stringify({seq:206,action:'contact-accept',to:a.id}));assert.equal((await bob.next(q=>q.seq===206)).result.state,'allowed');
  bob.ws.send(JSON.stringify({seq:407,action:'settings-save',patch:{allowCalls:false,favorites:[a.id]}}));assert.equal((await bob.next(q=>q.seq===407)).result.settings.allowCalls,false);
  alice.ws.send(JSON.stringify({seq:408,action:'ring',to:b.id,kind:'audio'}));assert.match((await alice.next(q=>q.seq===408)).error,/qo‘ng‘iroqlarni o‘chirgan/);
  bob.ws.send(JSON.stringify({seq:409,action:'settings-save',patch:{allowCalls:true}}));assert.deepEqual((await bob.next(q=>q.seq===409)).result.settings.favorites,[a.id]);
  bob.ws.send(JSON.stringify({seq:410,action:'settings-save',patch:{allowCalls:'yes'}}));assert.ok((await bob.next(q=>q.seq===410)).error);
  // A managed relay credential is only issued to participants of an
  // accepted call; duplicate requests reuse the same short-lived credential.
  alice.ws.send(JSON.stringify({seq:301,action:'ring',to:b.id,kind:'video'}));
  const callId=(await alice.next(q=>q.seq===301)).result.id;
  assert.ok(callId);await bob.next(q=>q.event==='ring'&&q.id===callId);
  alice.ws.send(JSON.stringify({seq:302,action:'ice-config',id:callId}));
  assert.ok((await alice.next(q=>q.seq===302)).error);
  assert.equal(turnCalls,0);
  bob.ws.send(JSON.stringify({seq:303,action:'accept',id:callId}));
  assert.ok((await bob.next(q=>q.seq===303)).result);
  await alice.next(q=>q.event==='accepted'&&q.id===callId);
  other.ws.send(JSON.stringify({seq:304,action:'ice-config',id:callId}));assert.ok((await other.next(q=>q.seq===304)).error);
  for(const [client,seq] of [[alice,305],[alice,306],[bob,307]]){
    client.ws.send(JSON.stringify({seq,action:'ice-config',id:callId}));
    assert.equal((await client.next(q=>q.seq===seq)).result.iceServers[0].username,'temporary');
  }
  assert.equal(turnCalls,2);
  bob.ws.send(JSON.stringify({seq:308,action:'restart-ice',id:callId}));
  await alice.next(q=>q.event==='ice-restart'&&q.id===callId);
  assert.ok((await bob.next(q=>q.seq===308)).result);
  alice.ws.send(JSON.stringify({seq:309,action:'end',id:callId}));
  await alice.next(q=>q.event==='ended'&&q.id===callId);await alice.next(q=>q.seq===309);
  const sticker='\0VibeGo:'+JSON.stringify({kind:'sticker',value:'😀'});alice.ws.send(JSON.stringify({seq:3,action:'send',to:b.id,packet:await ab.seal(sticker)}));const received=(await bob.next(q=>q.event==='message')).packet;assert.equal(await ba.read(received),sticker);
  other.ws.send(JSON.stringify({seq:501,action:'read-receipt',to:a.id,nonce:received.nonce}));assert.ok((await other.next(q=>q.seq===501)).error);
  alice.ws.send(JSON.stringify({seq:502,action:'open',to:b.id}));assert.equal((await alice.next(q=>q.seq===502)).result.peerRead,null);
  alice.ws.send(JSON.stringify({seq:503,action:'read-receipt',to:b.id,nonce:received.nonce}));assert.ok((await alice.next(q=>q.seq===503)).error);
  bob.ws.send(JSON.stringify({seq:504,action:'read-receipt',to:a.id,nonce:received.nonce,at:1234567890}));const actualReceipt={nonce:received.nonce,at:received.at};assert.deepEqual((await bob.next(q=>q.seq===504)).result.receipt,actualReceipt);assert.deepEqual((await alice.next(q=>q.event==='read-receipt')).receipt,actualReceipt);
  alice.ws.send(JSON.stringify({seq:505,action:'open',to:b.id}));assert.deepEqual((await alice.next(q=>q.seq===505)).result.peerRead,actualReceipt);

  const raw=new Uint8Array(500000).fill(42),fileId=randomUUID(),file=await ab.sealBytes(raw,'attachment/'+fileId+'/0'),packet=await ab.seal('file:'+fileId);
  const request={action:'file-start',deviceId:a.id,to:b.id,packet,size:raw.length};
  assert.equal((await http(3,request)).status,403);
  assert.equal((await http(1,request)).status,200);
  const part={action:'file-part',deviceId:a.id,to:b.id,nonce:packet.nonce,index:0,file};
  assert.equal((await http(3,part)).status,403);assert.equal((await http(1,part)).status,200);
  const response=await http(1,{action:'file-finish',deviceId:a.id,to:b.id,nonce:packet.nonce});assert.equal(response.status,200);const sent=(await response.json()).packet;
  assert.equal((await bob.next(q=>q.event==='message')).packet.nonce,sent.nonce);
  const read={action:'file-read',deviceId:b.id,to:a.id,from:a.id,nonce:sent.nonce,index:0};
  assert.equal((await http(3,read)).status,403);
  assert.equal((await http(3,{...read,deviceId:c.id})).status,400);
  const downloaded=await (await http(2,read)).json();assert.deepEqual(new Uint8Array(await ba.readBytes(downloaded.file,'attachment/'+fileId+'/0')),raw);
  const closed=new Promise(resolve=>reopened.ws.once('close',resolve));
  bob.ws.send(JSON.stringify({seq:413,action:'end-device',sessionId:remote.sessionId}));assert.ok((await bob.next(q=>q.seq===413)).result.ok);await closed;
  assert.equal((await http(2,{action:'connect',publicKey:b.publicKey},'other-device')).status,403);
  bob.ws.send(JSON.stringify({seq:207,action:'contact-revoke',to:a.id}));assert.equal((await bob.next(q=>q.seq===207)).result.state,'denied-by-me');
  alice.ws.send(JSON.stringify({seq:208,action:'send',to:b.id,packet:await ab.seal('blocked again')}));assert.match((await alice.next(q=>q.seq===208)).error,/ruxsat/);
});

test('Contact previews are encrypted and visible only to the same pair',async()=>{
  const {open}=storage(),m=createMessages(open),[a,b,c]=await Promise.all([generateDevice(),generateDevice(),generateDevice()]);
  const [alice,bob,other]=await Promise.all([a,b,c].map((k,i)=>m.enroll({id:i+1},k.publicKey)));
  const keys=await channelKeys(a,b),receiver=await channelKeys(b,a),clear='Oxirgi shaxsiy xabar';
  const item=await m.send(alice,bob,await keys.seal(clear));
  const list=await m.contacts(bob,null,true);assert.equal(list.length,1);assert.equal(list[0].publicKey,a.publicKey);assert.deepEqual(list[0].last,item);assert.equal(await receiver.read(list[0].last),clear);
  assert.ok(!JSON.stringify(list).includes(clear));assert.deepEqual(await m.contacts(other,null,true),[]);
});
test('Direct profile optional fields stay private unless the owner explicitly shares them',async()=>{
  const {open}=storage(),m=createMessages(open),[a,b]=await Promise.all([generateDevice(),generateDevice()]);
  const [alice,bob]=await Promise.all([a,b].map((k,i)=>m.enroll({id:i+1},k.publicKey)));
  const details={bio:'Salom!',handle:'bek_123',phone:'+998 1234567',birthday:'11.09',showPhone:false,showBirthday:false};
  const updated=await m.updateProfile(alice,details);
  assert.equal((await m.getProfile(alice)).phone,details.phone);
  const hidden=await m.getProfile(bob,a.id);assert.equal(hidden.phone,'');assert.equal(hidden.birthday,'');assert.equal(hidden.bio,'Salom!');assert.equal(hidden.handle,'bek_123');
  assert.ok(!JSON.stringify(publicCard(updated)).includes(details.phone));
  await m.updateProfile(alice,{...details,showPhone:true,showBirthday:true});
  const shared=await m.getProfile(bob,a.id);assert.equal(shared.phone,details.phone);assert.equal(shared.birthday,details.birthday);
  assert.equal((await m.enroll({id:1},a.publicKey)).details.phone,details.phone);
  await assert.rejects(()=>m.updateProfile(alice,{...details,birthday:'31.02'}),Notice);
  await assert.rejects(()=>m.updateProfile({...alice,owner:'2'},details),Notice);
});

test('Opt-in taxallus is unique, exact and case-insensitive; changes remove old lookup',async()=>{
  const {open}=storage(),m=createMessages(open),[a,b,c]=await Promise.all([generateDevice(),generateDevice(),generateDevice()]);
  const [alice,bob,other]=await Promise.all([a,b,c].map((k,i)=>m.enroll({id:i+1},k.publicKey)));
  await m.updateProfile(alice,{handle:'Bek_2026'});
  assert.equal((await m.findHandle(bob,'@BEK_2026')).id,alice.id);
  assert.equal(await m.findHandle(alice,'bek_2026'),null);
  assert.equal(await m.findHandle(bob,'bek'),null);
  await assert.rejects(m.updateProfile(other,{handle:'bek_2026'}),Notice);
  await m.updateProfile(alice,{handle:'newname'});
  assert.equal(await m.findHandle(bob,'bek_2026'),null);
  assert.equal((await m.findHandle(bob,'NEWNAME')).id,alice.id);
  await m.updateProfile(other,{handle:'bek_2026'});
  assert.equal((await m.findHandle(bob,'bek_2026')).id,other.id);
  await m.updateProfile(alice,{handle:''});
  assert.equal(await m.findHandle(bob,'newname'),null);
});


test('Native WebSocket requires the exact bearer used to issue its one-use ticket',async t=>{
  const {createServer}=await import('node:http'),{default:WebSocket}=await import('ws');
  const auth='Bearer '+'a'.repeat(43),other='Bearer '+'b'.repeat(43);
  const chat=createSiteChat({open:storage().open});let active=true;
  const server=createServer(async(req,res)=>{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);req.body=JSON.parse(Buffer.concat(chunks));
    req.siteViewer=req.headers.authorization===auth?{id:1}:null;req.siteActive=()=>active&&req.headers.authorization===auth;req.siteNative=true;
    req.siteSocketActive=h=>active&&h.authorization===auth&&!h.cookie&&!h.origin;
    res.status=code=>(res.statusCode=code,res);res.json=x=>res.end(JSON.stringify(x));
    await chat.connect(req,res);
  });
  server.on('upgrade',(req,socket,head)=>chat.upgrade(req,socket,head));
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
  t.after(()=>{chat.close();server.close()});
  const device=await generateDevice(),issue=async()=>await (await fetch(url,{method:'POST',headers:{authorization:auth,'content-type':'application/json'},body:JSON.stringify({action:'connect',publicKey:device.publicKey})})).json();
  const ticket=(await issue()).ticket;
  async function socket(headers,ticket){
    const ws=new WebSocket(url.replace('http','ws'),{headers});t.after(()=>ws.terminate());
    await new Promise((ok,fail)=>{ws.once('open',ok);ws.once('error',fail)});ws.send(JSON.stringify({ticket}));return ws;
  }
  const bad=await socket({authorization:other},ticket);
  assert.equal(await new Promise(r=>bad.once('close',r)),4001);
  const good=await socket({authorization:auth},ticket);
  assert.equal(await new Promise(r=>good.once('message',x=>r(JSON.parse(x).event))),'ready');
  good.send(JSON.stringify({seq:1,action:'contacts'}));
  assert.deepEqual(await new Promise(r=>good.once('message',x=>r(JSON.parse(x)))),{seq:1,result:{people:[]}});
  const replay=await socket({authorization:auth},ticket);assert.equal(await new Promise(r=>replay.once('close',r)),4001);
  active=false;good.send(JSON.stringify({seq:2,action:'contacts'}));assert.equal(await new Promise(r=>good.once('close',r)),4001);
});

test('Android text and encrypted audio relay interoperate with website chat without exposing another member',async t=>{
  const {createServer}=await import('node:http'),{default:WebSocket}=await import('ws');
  const auth='Bearer '+'a'.repeat(43),chat=createSiteChat({open:storage().open});
  const server=createServer(async(req,res)=>{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);req.body=JSON.parse(Buffer.concat(chunks));
    const native=req.headers.authorization===auth,cookie=req.headers.cookie,id=native?1:Number(cookie?.match(/^uid=(\d+)/)?.[1]);
    req.siteViewer=id?{id}:null;req.siteActive=v=>!!id&&(native?v==null:v==null||v===cookie);
    if(native){req.siteNative=true;req.siteSessionRef='native-test';req.siteSocketActive=h=>h.authorization===auth&&!h.cookie&&!h.origin;}
    res.status=code=>(res.statusCode=code,res);res.json=x=>res.end(JSON.stringify(x));await chat.connect(req,res);
  });
  server.on('upgrade',(req,socket,head)=>chat.upgrade(req,socket,head));
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
  t.after(()=>{chat.close();server.close()});
  const [a,b]=await Promise.all([generateDevice(),generateDevice()]);
  async function connect(device,headers){
    const {ticket}=await (await fetch(url,{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({action:'connect',publicKey:device.publicKey})})).json();
    const ws=new WebSocket(url.replace('http','ws'),{headers});t.after(()=>ws.terminate());const queue=[],waiters=[];
    ws.on('message',(data,binary)=>{const q=binary?{binary:data}:JSON.parse(data),i=waiters.findIndex(x=>x.filter(q));if(i>=0)waiters.splice(i,1)[0].resolve(q);else queue.push(q)});
    const next=filter=>new Promise((resolve,reject)=>{const i=queue.findIndex(filter);if(i>=0)return resolve(queue.splice(i,1)[0]);const timer=setTimeout(()=>reject(Error('Missing message')),4000);waiters.push({filter,resolve:q=>{clearTimeout(timer);resolve(q)}})});
    let seq=0;const ask=async(action,extra={})=>{const n=++seq;ws.send(JSON.stringify({seq:n,action,...extra}));return await next(q=>q.seq===n);};
    await new Promise(r=>ws.once('open',r));ws.send(JSON.stringify({ticket}));await next(q=>q.event==='ready');return {ws,ask,next};
  }
  const android=await connect(a,{authorization:auth}),web=await connect(b,{cookie:'uid=2',origin:url});
  assert.equal((await android.ask('open',{to:b.id})).result.permission,'none');
  assert.equal((await android.ask('contact-invite',{to:b.id})).result.state,'pending');
  assert.equal((await web.ask('contact-accept',{to:a.id})).result.state,'allowed');
  const keys=await channelKeys(a,b),webKeys=await channelKeys(b,a),clear='Android matni';
  const sent=await android.ask('send',{to:b.id,packet:await keys.seal(clear)});
  assert.equal(await webKeys.read((await web.next(q=>q.event==='message')).packet),clear);
  assert.ok(sent.result.packet);
  const file=async(data)=>await(await fetch(url,{method:'POST',headers:{authorization:auth,'content-type':'application/json'},body:JSON.stringify({deviceId:a.id,to:b.id,...data})})).json();
  const raw=new Uint8Array([5,12,16,24]),fileId=randomUUID(),packet=await keys.seal('file metadata');
  const begin=await file({action:'file-start',packet,size:raw.length});assert.equal(begin.count,1);
  const piece=await keys.sealBytes(raw,'attachment/'+fileId+'/0');
  await file({action:'file-part',nonce:packet.nonce,index:0,file:piece});
  const done=await file({action:'file-finish',nonce:packet.nonce});assert.equal(done.packet.nonce,packet.nonce);
  const read=await file({action:'file-read',from:a.id,nonce:packet.nonce,index:0});
  assert.deepEqual(new Uint8Array(await keys.readBytes(read.file,'attachment/'+fileId+'/0')),raw);

  assert.equal((await web.ask('read-receipt',{to:a.id,nonce:sent.result.packet.nonce})).result.receipt.nonce,sent.result.packet.nonce);
  assert.equal((await android.next(q=>q.event==='read-receipt')).receipt.nonce,sent.result.packet.nonce);
  const ring=await android.ask('ring',{to:b.id,kind:'audio'}),id=ring.result.id;
  assert.equal((await web.next(q=>q.event==='ring')).id,id);
  await web.ask('accept',{id});await android.next(q=>q.event==='accepted');
  await android.ask('relay',{id});await web.next(q=>q.event==='relay');
  const am=await mediaKeys(a,b,id),bm=await mediaKeys(b,a,id),payload=new Uint8Array(1280);payload[0]=42;
  android.ws.send(await am.encode(1,payload),{binary:true});
  assert.deepEqual(new Uint8Array((await bm.decode((await web.next(q=>q.binary)).binary)).content),payload);
  assert.ok((await android.ask('settings-save',{patch:{allowRequests:false}})).error);
  await android.ask('end',{id});assert.equal((await web.next(q=>q.event==='ended')).id,id);
});

test('Short account Vibe ID exact native lookup opens request, blocks first message until accepted',async t=>{
 const {createShortVibeIds}=await import('../api/_lib/short-vibe-id.js');
 const {createServer}=await import('node:http'),{default:WebSocket}=await import('ws');
 const {open}=storage();const shortIds=createShortVibeIds(open,{enabled:()=>true,secret:()=>'fixture-only'});
 const chat=createSiteChat({open,shortIds});
 const auths=new Map([['Bearer '+'a'.repeat(43),1],['Bearer '+'b'.repeat(43),2],['Bearer '+'c'.repeat(43),3]]);
 const server=createServer(async(req,res)=>{
  const chunks=[];for await(const chunk of req)chunks.push(chunk);req.body=JSON.parse(Buffer.concat(chunks));
  const id=auths.get(req.headers.authorization);
  req.siteViewer=id?{id}:null;req.siteActive=()=>!!id;req.siteNative=true;req.siteSessionRef=req.headers.authorization;
  req.siteSocketActive=h=>!!id&&h.authorization===req.headers.authorization&&!h.origin&&!h.cookie;
  res.status=code=>(res.statusCode=code,res);res.json=x=>res.end(JSON.stringify(x));await chat.connect(req,res);
 });
 server.on('upgrade',(req,socket,head)=>chat.upgrade(req,socket,head));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
 t.after(()=>{chat.close();server.close()});
 const devices=await Promise.all([generateDevice(),generateDevice(),generateDevice()]);
 async function connect(device,authorization){
  const reply=await (await fetch(url,{method:'POST',headers:{authorization,'content-type':'application/json'},body:JSON.stringify({action:'connect',publicKey:device.publicKey})})).json();
  assert.match(reply.me.vibeId,/^VG-[1-9]\d{5}$/);assert.equal(reply.me.id,device.id);
  const ws=new WebSocket(url.replace('http','ws'),{headers:{authorization}});t.after(()=>ws.terminate());const queue=[],waiters=[];
  ws.on('message',data=>{const q=JSON.parse(data),i=waiters.findIndex(x=>x.filter(q));if(i>=0)waiters.splice(i,1)[0].resolve(q);else queue.push(q)});
  const next=filter=>new Promise((resolve,reject)=>{const i=queue.findIndex(filter);if(i>=0)return resolve(queue.splice(i,1)[0]);const timer=setTimeout(()=>reject(Error('Missing message')),4000);waiters.push({filter,resolve:q=>{clearTimeout(timer);resolve(q)}})});
  let seq=0;const ask=async(action,extra={})=>{const n=++seq;ws.send(JSON.stringify({seq:n,action,...extra}));return await next(q=>q.seq===n);};
  await new Promise(r=>ws.once('open',r));ws.send(JSON.stringify({ticket:reply.ticket}));await next(q=>q.event==='ready');return {ask,next,vibeId:reply.me.vibeId};
 }
 const [a,b,c]=devices;const [alice,bob,third]=await Promise.all(devices.map((d,i)=>connect(d,[...auths.keys()][i])));
 assert.notEqual(alice.vibeId,bob.vibeId);
 // 3.0.7 still opens the original long device ID with its existing inbox policy.
 assert.equal((await alice.ask('open',{to:c.id})).result.permission,'none');
 assert.ok((await alice.ask('contacts')).result.people.some(p=>p.id===c.id));
 assert.deepEqual((await alice.ask('find-vibe-id',{vibeId:bob.vibeId.slice(0,5)})).result,{id:null,vibeId:null});
 assert.deepEqual((await alice.ask('find-vibe-id',{vibeId:bob.vibeId.slice(3)})).result,{id:b.id,vibeId:bob.vibeId});
 assert.equal((await alice.ask('open',{to:b.id})).result.permission,'none');
 assert.equal((await alice.ask('contacts')).result.people.some(p=>p.id===b.id),false);
 const keys=await channelKeys(a,b),otherKeys=await channelKeys(b,a);
 assert.match((await alice.ask('send',{to:b.id,packet:await keys.seal('before')})).error,/ruxsat/);
 assert.equal((await alice.ask('contact-invite',{to:b.id})).result.state,'pending');
 assert.equal((await bob.ask('contact-requests')).result.requests[0].id,a.id);
 assert.equal((await bob.ask('contact-accept',{to:a.id})).result.state,'allowed');
 assert.ok((await alice.ask('send',{to:b.id,packet:await keys.seal('After acceptance')})).result.packet);
 assert.equal(await otherKeys.read((await bob.next(q=>q.event==='message')).packet),'After acceptance');
 assert.equal((await third.ask('contact-invite',{to:b.id})).result.state,'pending');
 assert.equal((await bob.ask('contact-deny',{to:c.id})).result.state,'denied-by-me');
 assert.match((await third.ask('send',{to:b.id,packet:await (await channelKeys(c,b)).seal('No')})).error,/ruxsat/);
 // Revoke after accepted encrypted history exists: old owner-pair history and
 // older pages remain readable, while new sends are still denied.
 const archive=createMessages(open),am=await archive.enroll({id:1},a.publicKey),bm=await archive.enroll({id:2},b.publicKey);
 for(let i=0;i<14;i++)await archive.send(am,bm,await keys.seal('History '+i));
 assert.equal((await bob.ask('contact-revoke',{to:a.id})).result.state,'denied-by-me');
 const reopened=(await alice.ask('open',{to:b.id})).result;
 assert.equal(reopened.permission,'denied');assert.equal(reopened.older,0);
 assert.equal(await keys.read(reopened.items[0]),'History 13');
 const older=(await alice.ask('older',{to:b.id,part:0})).result;
 assert.equal(older.items.length,14);assert.equal(await keys.read(older.items[0]),'After acceptance');
 assert.match((await alice.ask('send',{to:b.id,packet:await keys.seal('Denied')})).error,/ruxsat/);
});

test('Enabled short-ID provider failure does not break legacy HTTP ticket or authenticated WebSocket open',async t=>{
 const {createServer}=await import('node:http'),{default:WebSocket}=await import('ws');
 const {open}=storage(),shortIds={enabled:()=>true,bindDevice:async()=>{throw Error('provider offline')},lookup:async()=>{throw Error('provider offline')}};
 const chat=createSiteChat({open,shortIds});
 const [a,b]=await Promise.all([generateDevice(),generateDevice()]);
 const messages=createMessages(open);await messages.enroll({id:2},b.publicKey);
 const auth='Bearer '+'d'.repeat(43);
 const server=createServer(async(req,res)=>{
  const chunks=[];for await(const chunk of req)chunks.push(chunk);req.body=JSON.parse(Buffer.concat(chunks));
  req.siteViewer=req.headers.authorization===auth?{id:1}:null;req.siteNative=true;req.siteActive=()=>!!req.siteViewer;req.siteSessionRef=auth;req.siteSocketActive=h=>h.authorization===auth&&!h.origin&&!h.cookie;
  res.status=n=>(res.statusCode=n,res);res.json=x=>res.end(JSON.stringify(x));await chat.connect(req,res);
 });
 server.on('upgrade',(req,socket,head)=>chat.upgrade(req,socket,head));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
 t.after(()=>{chat.close();server.close()});
 const response=await fetch(url,{method:'POST',headers:{authorization:auth,'content-type':'application/json'},body:JSON.stringify({action:'connect',publicKey:a.publicKey})});
 assert.equal(response.status,200);const result=await response.json();assert.equal(result.me.id,a.id);assert.equal(result.me.vibeId,undefined);
 const ws=new WebSocket(url.replace('http','ws'),{headers:{authorization:auth}});t.after(()=>ws.terminate());
 let queue=[],waiters=[];ws.on('message',data=>{const q=JSON.parse(data),i=waiters.findIndex(x=>x.filter(q));if(i>=0)waiters.splice(i,1)[0].resolve(q);else queue.push(q)});
 const next=filter=>new Promise((resolve,reject)=>{const i=queue.findIndex(filter);if(i>=0)return resolve(queue.splice(i,1)[0]);const timer=setTimeout(()=>reject(Error('Missing message')),4000);waiters.push({filter,resolve:q=>{clearTimeout(timer);resolve(q)}})});
 await new Promise(r=>ws.once('open',r));ws.send(JSON.stringify({ticket:result.ticket}));await next(q=>q.event==='ready');
 ws.send(JSON.stringify({seq:1,action:'open',to:b.id}));assert.equal((await next(q=>q.seq===1)).result.permission,'none');
 ws.send(JSON.stringify({seq:2,action:'contacts'}));assert.ok((await next(q=>q.seq===2)).result.people.some(p=>p.id===b.id));
 ws.send(JSON.stringify({seq:3,action:'find-vibe-id',vibeId:'VG-123456'}));assert.match((await next(q=>q.seq===3)).error,/takrorlang/);
});
