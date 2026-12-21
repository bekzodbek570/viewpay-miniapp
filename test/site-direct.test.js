import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto,randomUUID} from 'node:crypto';
import {generateDevice,identity,channelKeys,mediaKeys,parseCode,validCode,pretty} from '../web/direct-keys.js';
import {createMessages,publicCard,Notice} from '../api/_lib/direct-messages.js';
import {createSiteChat} from '../api/vibe-chat.js';

globalThis.crypto??=webcrypto;
function storage(){
  const data=new Map();
  for(let id=1;id<=3;id++)data.set('members/'+id,{first:'User',last:String(id),birthDate:'1999-02-01'});
  const store={
    async get(key){return structuredClone(data.get(key)||null)},
    async put(key,value,replace){
      if(!replace&&data.has(key))return false;
      data.set(key,structuredClone(value));return true;
    }
  };
  return {data,store,open:async()=>({store})};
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
