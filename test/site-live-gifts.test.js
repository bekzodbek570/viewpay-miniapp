import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createWebsitePremium,liveGiftCatalog,WalletError} from '../api/_lib/site-premium.js';

const admin='8728511614',a='vibe_'+'a'.repeat(32),b='456789123',owner='vibe_'+'b'.repeat(32),unregistered='987654321';
const root='website/vcoin/',ledger=id=>root+'accounts/'+id+'/';
const start=Date.parse('2026-12-22T13:00:00Z'),until=start+30*86400000;
const stream='live_abcd1234-efgh5678',otherStream='live_wxyz1234-efgh5678';
const request=(sender=a,giftId='rose',nonce='0'.repeat(32),streamId=stream)=>({sender,giftId,nonce,streamId,valid:()=>true,authorize:async()=>true});
function fixture(balance=50){
 let time=start,failKey=null;
 const records=new Map([a,b,admin,owner].map(id=>['members/'+id,{birthDate:'2000-01-01',first:'Private'}]));
 for(const id of [a,b])records.set(ledger(id)+'state',{version:0,balance,until,history:[]});
 records.set(ledger(admin)+'state',{version:0,balance:1234,until:0,history:[]});
 const email='admin@example.invalid';records.set('direct/admin-owner/'+createHash('sha256').update(owner).digest('hex'),{emailHash:createHash('sha256').update(email).digest('hex')});
 const store={async get(k){return structuredClone(records.get(k)??null)},async put(k,v,replace=false){if(k===failKey)throw Error('private storage detail');if(!replace&&records.has(k))return false;records.set(k,structuredClone(v));return true;}};
 const make=()=>createWebsitePremium({open:async()=>({store}),adminId:admin,ownerEmail:()=>email,now:()=>time});
 const wallets=make();
 async function call(q,who=a,instance=wallets){const req={siteViewer:{id:who},siteActive:()=>true,body:q};const res={code:200,setHeader(){},status(n){this.code=n;return this},json(v){this.value=v}};await instance.handler(req,res);return res;}
 const account=async id=>(await call({action:'account'},id,make())).value;
 return {records,store,make,wallets,call,account,fail:k=>failKey=k,recover:()=>failKey=null,advance:ms=>time+=ms};
}
const bad=code=>error=>error instanceof WalletError&&error.code===code;

test('LIVE catalog fixes costs and host recipient; ordinary participant spends own coins without changing Premium or crediting host',async()=>{
 const f=fixture();assert.deepEqual(liveGiftCatalog.map(x=>[x.id,x.cost]),[['rose',1],['heart',5],['star',10],['crown',25]]);
 assert.ok(Object.isFrozen(liveGiftCatalog)&&liveGiftCatalog.every(Object.isFrozen));
 const q=request(a,'heart');const r=await f.wallets.sendLiveGift({...q,cost:0,amount:-100,recipient:b});
 assert.equal(r.replayed,false);assert.equal(r.gift.kind,'heart');assert.equal(r.gift.recipient,admin);assert.equal(r.gift.cost,5);assert.equal(r.gift.streamId,stream);assert.equal(r.gift.giftId,q.nonce);
 const sender=await f.account(a);assert.equal(sender.balance,45);assert.equal(sender.until,until);assert.equal(sender.history[0].type,'live_gift');assert.equal(sender.history[0].delta,-5);assert.equal(sender.history[0].kind,'heart');
 const visible=JSON.stringify(sender.history);for(const hidden of [a,admin,stream,q.nonce,'sender','recipient','giftId','streamId'])assert.ok(!visible.includes(hidden));
 assert.equal((await f.account(b)).balance,50);assert.equal((await f.account(admin)).balance,1234);
 const audit=f.records.get(ledger(a)+'events/1');assert.equal(audit.sender,a);assert.equal(audit.recipient,admin);assert.equal(audit.delta,-5);assert.equal(audit.at,start);
 const receipt=f.records.get(root+'live-gift-receipts/'+q.nonce);assert.deepEqual(receipt,r.gift);
});
test('No public mint/debit, owner self-gift, guest, inactive viewer, invalid kind or insufficient balance',async()=>{
 const f=fixture(2),q=request(a,'crown');
 assert.equal((await f.call({action:'live_gift',...q})).code,400);
 assert.equal((await f.call({action:'gift',...q})).code,403);
 for(const invalid of [{...q,sender:admin},{...q,giftId:'custom',cost:0},{...q,streamId:'../wrong'},{...q,nonce:'bad'}])await assert.rejects(f.wallets.sendLiveGift(invalid),bad(400));
 await assert.rejects(f.wallets.sendLiveGift({...q,valid:()=>false}),bad(401));
 await assert.rejects(f.wallets.sendLiveGift({...q,authorize:async()=>false}),bad(403));
 await assert.rejects(f.wallets.sendLiveGift({...q,authorize:async()=>({allowed:true})}),bad(403));
 await assert.rejects(f.wallets.sendLiveGift({...q,sender:owner}),bad(403));
 await assert.rejects(f.wallets.sendLiveGift({...q,sender:unregistered}),bad(403));
 await assert.rejects(f.wallets.sendLiveGift(q),bad(409));
 assert.equal((await f.account(a)).balance,2);assert.ok(![...f.records.keys()].some(k=>k.startsWith(root+'live-gift-receipts/')));
});
test('Rechecks live authorization before debit; ended stream or revoked session mid-request cannot spend',async()=>{
 const f=fixture(),q=request(a,'heart');let checks=0;
 await assert.rejects(f.wallets.sendLiveGift({...q,authorize:async()=>++checks===1}),bad(403));assert.equal(checks,2);
 assert.equal((await f.account(a)).balance,50);assert.ok(!f.records.has(ledger(a)+'events/1'));
 // A new nonce is not authorized by the failed request. The same nonce can
 // resume only if the caller is again a currently authorized attendee.
 const again=await f.wallets.sendLiveGift(q);assert.equal(again.replayed,false);assert.equal((await f.account(a)).balance,45);
 let active=true,n=0;const next=request(a,'rose','1'.repeat(32));
 await assert.rejects(f.wallets.sendLiveGift({...next,valid:()=>active,authorize:async()=>{if(++n===2)active=false;return true}}),bad(401));
 assert.equal((await f.account(a)).balance,45);
});
test('Same nonce cannot debit another kind, sender, or stream; duplicate confirmation can recover even after the broadcast ends',async()=>{
 const f=fixture(),q=request(a,'star'),first=await f.wallets.sendLiveGift(q);
 for(const patch of [{sender:b},{giftId:'heart'},{streamId:otherStream}])await assert.rejects(f.make().sendLiveGift({...q,...patch}),bad(409));
 const replay=await f.make().sendLiveGift({...q,authorize:async()=>false});assert.equal(replay.replayed,true);assert.deepEqual(replay.gift,first.gift);
 await assert.rejects(f.make().sendLiveGift({...q,valid:()=>false}),bad(401));
 assert.equal((await f.account(a)).balance,40);assert.equal((await f.account(b)).balance,50);
});
test('Concurrent copies, debit failures and receipt failures recover once across server instances',async()=>{
 const f=fixture(),q=request(a,'crown');const results=await Promise.all([f.make().sendLiveGift(q),f.make().sendLiveGift(q)]);
 assert.ok(results.some(x=>x.replayed===false));assert.deepEqual(results[0].gift,results[1].gift);assert.equal((await f.account(a)).balance,25);
 const lostState=request(a,'heart','1'.repeat(32));f.fail(ledger(a)+'state');await assert.rejects(f.wallets.sendLiveGift(lostState),bad(503));assert.ok(f.records.has(ledger(a)+'events/2'));
 f.recover();const recovered=await f.make().sendLiveGift({...lostState,authorize:async()=>false});assert.equal(recovered.replayed,true);assert.equal((await f.account(a)).balance,20);
 const lostReceipt=request(a,'heart','2'.repeat(32));f.fail(root+'live-gift-receipts/'+lostReceipt.nonce);await assert.rejects(f.make().sendLiveGift(lostReceipt),bad(503));assert.equal((await f.account(a)).balance,15);
 f.recover();assert.equal((await f.make().sendLiveGift(lostReceipt)).replayed,true);assert.equal((await f.account(a)).balance,15);
});
test('Simultaneous different LIVE gifts and Premium purchases cannot overdraw a sender wallet',async()=>{
 const f=fixture(305),gift=request(a,'star'),buy={action:'buy',months:1,price:300,revision:0,version:0};
 const results=await Promise.allSettled([f.make().sendLiveGift(gift),f.call(buy,a,f.make())]);
 const wallet=await f.account(a);assert.ok(wallet.balance===295||wallet.balance===5);
 const giftCommitted=wallet.history.some(x=>x.type==='live_gift');
 if(!giftCommitted)await assert.rejects(f.make().sendLiveGift(gift),bad(409));
 assert.ok(results.some(r=>r.status==='fulfilled'));assert.ok((await f.account(a)).balance>=0);
 const g=fixture(5),one=request(a,'heart'),two=request(a,'heart','3'.repeat(32));
 const race=await Promise.allSettled([g.make().sendLiveGift(one),g.make().sendLiveGift(two)]);assert.equal(race.filter(x=>x.status==='fulfilled').length,1);assert.equal((await g.account(a)).balance,0);
});
