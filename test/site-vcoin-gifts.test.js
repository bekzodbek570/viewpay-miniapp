import test from 'node:test';
import assert from 'node:assert/strict';
import {createWebsitePremium} from '../api/_lib/site-premium.js';

const admin='8728511614',a='vibe_'+'a'.repeat(32),b='456789123',unregistered='987654321';
const root='website/vcoin/',ledger=id=>root+'accounts/'+id+'/';
const initial=Date.parse('2026-12-22T13:00:00Z');
const gift=(recipient=a,amount=Number.MAX_SAFE_INTEGER-1000,nonce='0'.repeat(32))=>({action:'gift',recipient,amount,nonce});
function fixture(){
  let time=initial,failKey=null;
  const records=new Map([a,b].map(id=>['members/'+id,{birthDate:'2000-01-01',first:'Private'}]));
  records.set(ledger(a)+'state',{version:0,balance:500,until:initial+30*86400000,history:[]});
  const store={async get(k){return structuredClone(records.get(k)??null)},async put(k,v,replace=false){
    if(k===failKey)throw Error('offline');
    if(!replace&&records.has(k))return false;
    records.set(k,structuredClone(v));return true;
  },async referralList(dir,offset,limit,sort){assert.equal(dir,'website/vcoin/gift-requests');assert.equal(sort,'created_at');return [...records.keys()].filter(k=>k.startsWith(dir+'/')).reverse().slice(offset,offset+limit).map(k=>({name:k.slice(dir.length+1)+'.json'}));}};
  const make=()=>createWebsitePremium({open:async()=>({store}),adminId:admin,now:()=>time});
  const app=make();
  async function send(q,{who=admin,verified=true,live=true,handler=app.handler}={}){
    const req={siteViewer:who?{id:who}:null,siteActive:()=>live,body:q,...(verified?{vibeAdminAppUser:{id:admin}}:{})};
    const res={code:200,headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(v){this.value=v}};
    await handler(req,res);assert.equal(res.headers['Cache-Control'],'private, no-store');return res;
  }
  const balance=async(id,handler=make().handler)=>(await send({action:'account'},{who:id,verified:false,handler})).value;
  return {app,records,make,send,balance,store,fail:key=>failKey=key,restore:()=>failKey=null,advance:ms=>time+=ms};
}

test('Only the server-verified Admin app may mint V Coin: website owner, spoofed flags, guests and regular accounts cannot',async()=>{
 const f=fixture(),q=gift();
 for(const opts of [{who:null,verified:false},{who:a,verified:false},{who:admin,verified:false},{who:a,verified:true},{who:admin,verified:true,live:false}]){
   const r=await f.send({...q,admin:true,siteViewer:{id:admin},vibeAdminAppUser:{id:admin}},opts);
   assert.ok([401,403].includes(r.code));
 }
 assert.equal([...f.records.keys()].filter(k=>k.includes('/gift-requests/')).length,0);
 const r=await f.send(q);assert.equal(r.code,200);assert.equal(r.value.gift.recipient,a);assert.equal(r.value.gift.amount,q.amount);
 const wallet=await f.balance(a);assert.equal(wallet.balance,500+q.amount);assert.equal(wallet.until,initial+30*86400000);
 assert.equal(wallet.active,true);assert.equal(wallet.history[0].type,'gift');assert.equal(wallet.history[0].delta,q.amount);
 const history=JSON.stringify(wallet.history);for(const privateValue of [admin,a,q.nonce,'issuedBy','recipient','giftId'])assert.ok(!history.includes(privateValue));
 const event=f.records.get(ledger(a)+'events/1');assert.equal(event.giftId,q.nonce);assert.equal(event.recipient,a);assert.equal(event.issuedBy,admin);assert.equal(event.at,initial);
 const receipt=f.records.get(root+'gift-receipts/'+q.nonce);assert.equal(receipt.amount,q.amount);assert.equal(receipt.balanceAfter,500+q.amount);assert.equal(receipt.at,initial);
});
test('Positive safe integer amounts only; nonexistent profiles and overflow never receive credits',async()=>{
 const f=fixture();
 for(const value of [0,-5,1.2,NaN,Infinity,'10',Number.MAX_SAFE_INTEGER+1,null]){
   assert.equal((await f.send(gift(a,value))).code,400,String(value));
 }
 assert.equal((await f.send(gift('../other',10))).code,400);
 assert.equal((await f.send(gift(unregistered,10))).code,404);
 assert.equal((await f.send(gift(a,Number.MAX_SAFE_INTEGER))).code,409);
 assert.equal((await f.send(gift(b,Number.MAX_SAFE_INTEGER))).code,200);
 assert.equal((await f.send(gift(b,1,'1'.repeat(32)))).code,409);
 assert.equal((await f.balance(a)).balance,500);assert.equal((await f.balance(b)).balance,Number.MAX_SAFE_INTEGER);
});
test('An immutable request ID cannot be replayed to a different recipient or amount; same-request retry returns one receipt',async()=>{
 const f=fixture(),q=gift(a,700);
 const first=await f.send(q);assert.equal(first.code,200);assert.equal(first.value.replayed,false);
 const again=await f.send(q,{handler:f.make().handler});assert.equal(again.code,200);assert.equal(again.value.replayed,true);assert.deepEqual(again.value.gift,first.value.gift);
 assert.equal((await f.send({...q,recipient:b},{handler:f.make().handler})).code,409);
 assert.equal((await f.send({...q,amount:701},{handler:f.make().handler})).code,409);
 assert.equal((await f.balance(a)).balance,1200);assert.equal((await f.balance(b)).balance,0);
});
test('Concurrent copies on separate instances, state-write failures and receipt-write failures recover without duplicate gifts',async()=>{
 const f=fixture(),q=gift(a,1000);
 const copies=await Promise.all([f.send(q,{handler:f.make().handler}),f.send(q,{handler:f.make().handler})]);
 assert.ok(copies.every(x=>x.code===200));assert.equal((await f.balance(a)).balance,1500);
 const interrupted=gift(a,250,'1'.repeat(32));f.fail(ledger(a)+'state');
 assert.equal((await f.send(interrupted)).code,503);assert.ok(f.records.has(ledger(a)+'events/2'));
 f.restore();const resumed=await f.send(interrupted,{handler:f.make().handler});assert.equal(resumed.code,200);assert.equal(resumed.value.replayed,true);assert.equal((await f.balance(a)).balance,1750);
 const lost=gift(a,50,'2'.repeat(32));f.fail(root+'gift-receipts/'+lost.nonce);
 assert.equal((await f.send(lost)).code,503);assert.equal((await f.balance(a)).balance,1800);
 f.restore();const replay=await f.send(lost,{handler:f.make().handler});assert.equal(replay.code,200);assert.equal(replay.value.replayed,true);
 assert.equal((await f.balance(a)).balance,1800);
 // The immutable receipt survives much more than the wallet's 20 recent rows.
 for(let i=3;i<30;i++)assert.equal((await f.send(gift(a,1,i.toString(16).padStart(32,'0')))).code,200);
 assert.equal((await f.send(q,{handler:f.make().handler})).value.replayed,true);assert.equal((await f.balance(a)).balance,1827);
});
test('Same nonce cannot mint two accounts concurrently; an ordinary recipient can spend gifts on real Premium without resetting expiry',async()=>{
 const f=fixture(),q=gift(a,300),other={...q,recipient:b};
 const [x,y]=await Promise.all([f.send(q,{handler:f.make().handler}),f.send(other,{handler:f.make().handler})]);
 assert.deepEqual([x.code,y.code].sort(),[200,409]);
 const walletA=await f.balance(a),walletB=await f.balance(b);assert.equal(walletA.balance+walletB.balance,800);
 const user=x.code===200?a:b,wallet=user===a?walletA:walletB;
 const result=await f.send({action:'buy',months:1,price:300,revision:0,version:wallet.version},{who:user,verified:false});
 assert.equal(result.code,200);assert.equal(result.value.balance,wallet.balance-300);assert.ok(result.value.until>Math.max(initial,wallet.until));
 const replay=await f.send(user===a?q:other);assert.equal(replay.code,200);assert.equal(replay.value.replayed,true);assert.equal((await f.balance(user)).balance,result.value.balance);
});

test('Durable admin gift history is paginated, private, and reports pending receipts truthfully',async()=>{
 const f=fixture();
 for(const opts of [{who:a,verified:false},{who:admin,verified:false},{who:null,verified:false}])assert.ok([401,403].includes((await f.send({action:'gift_history'},opts)).code));
 const q=gift(a,125);f.fail(root+'gift-receipts/'+q.nonce);
 assert.equal((await f.send(q)).code,503);
 const pending=await f.send({action:'gift_history',offset:0},{handler:f.make().handler});assert.equal(pending.code,200);assert.equal(pending.value.items.length,1);assert.equal(pending.value.items[0].status,'pending');
 assert.equal(pending.value.items[0].name,'Private');assert.equal(pending.value.items[0].recipient,a);assert.equal(pending.value.items[0].amount,125);assert.equal(pending.value.items[0].at,initial);
 f.restore();const resumed=await f.send(q,{handler:f.make().handler});assert.equal(resumed.code,200);assert.equal(resumed.value.replayed,true);
 for(let i=1;i<=21;i++){f.advance(1000);assert.equal((await f.send(gift(b,10,i.toString(16).padStart(32,'0')))).code,200);}
 const first=await f.send({action:'gift_history'},{handler:f.make().handler});assert.equal(first.value.items.length,20);assert.equal(first.value.next,20);assert.equal(first.value.items[0].amount,10);assert.ok(first.value.items.every(r=>r.status==='issued'));
 const second=await f.send({action:'gift_history',offset:first.value.next},{handler:f.make().handler});assert.equal(second.value.items.length,2);assert.equal(second.value.next,null);assert.equal(second.value.items[1].giftId,q.nonce);assert.equal(second.value.items[1].status,'issued');
 assert.equal((await f.send({action:'gift_history',offset:-1})).code,400);
 assert.equal((await f.balance(a)).balance,625);assert.equal((await f.balance(b)).balance,210);
});

 test('Only the verified owner wallet displays unlimited V Coin instead of a numeric balance',async()=>{
 const {walletBalanceLabel}=await import('../web/premium.js');
 assert.equal(walletBalanceLabel({ownerPremium:true,balance:0},true),'∞ V Coin');
 assert.equal(walletBalanceLabel({ownerPremium:false,balance:0},true),'0 V Coin');
 assert.equal(walletBalanceLabel({active:true,balance:1000},true),'1 000 V Coin');
 assert.equal(walletBalanceLabel({ownerPremium:true,balance:0},false),'VibeGo Premium');
 });
