import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createWebsitePremium,addMonths} from '../api/_lib/site-premium.js';
import {questions} from '../web/practice.js';
import {createSitePreferences} from '../api/_lib/site-preferences.js';
import {createSiteFeed} from '../api/_lib/site-feed.js';
import {createPremiumExport} from '../api/_lib/site-premium-files.js';

const user='111',other='222',admin='333';
const day=86400000;
const initial=Date.parse('2026-01-31T12:15:00+05:00');
const ledger='website/vcoin/accounts/111/';
const buyer={months:1,price:300,revision:0,version:0};
function fixture(balance=0,ownerEmail=()=>undefined){
  let time=initial;
  const records=new Map([user,other,admin].map(id=>['members/'+id,{birthDate:'2000-01-01',first:'Private'}]));
  if(balance)records.set(ledger+'state',{version:0,balance,until:0,history:[]});
  const store={
    async get(k){return structuredClone(records.get(k)??null)},
    async put(k,v,replace=false){
      assert.ok(k.startsWith('website/'));
      if(!replace&&records.has(k))return false;
      records.set(k,structuredClone(v));return true;
    },
    async remove(k){records.delete(k)}
  };
  const open=async()=>({store});
  const create=()=>createWebsitePremium({open,adminId:admin,now:()=>time,pick:()=>0,ownerEmail});
  const service=create();
  async function send(id,action,fields={},expected=200,handler=service.handler,live=true){
    const req={siteViewer:id?{id}:null,siteActive:()=>live,body:{action,...fields}};
    const res={code:200,headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},
      json(data){this.data=data},send(data){this.data=data}};
    await handler(req,res);
    assert.equal(res.headers['Cache-Control'],'private, no-store');
    assert.equal(res.code,expected,action+' '+(res.data?.error||''));return res.data;
  }
  async function solve(task='math'){
    const r=await send(user,'quiz',{task});
    assert.ok(!JSON.stringify(r).match(/correct|explanation|birthDate/));
    const date=new Date(time+5*3600000).toISOString().slice(0,10);
    const [subject,grade]={math:['math',5],english:['english',6],world:['native',7]}[task];
    const sample=questions({subject,grade,date,round:0}).slice(0,3);
    assert.deepEqual(r.questions,sample.map(({prompt,choices})=>({prompt,choices})));
    return {task,ticket:r.ticket,answers:sample.map(q=>q.correct)};
  }
  return {open,send,create,service,store,records,solve,advance:ms=>time+=ms};
}
test('Public plans expose five prices. Only registered website users can access their own wallets',async()=>{
  const {send,service}=fixture(500);
  const plans=await send(null,'plans');
  assert.deepEqual(plans.plans.map(p=>[p.months,p.price]),[[1,300],[3,810],[6,1500],[12,2700],[24,4800]]);
  assert.equal(plans.balance,undefined);
  for(const action of ['account','buy','prices','quiz','submit'])await send(null,action,{...buyer,initData:'user',id:user},401);
  await send(user,'account',{},401,service.handler,false);
  await send('missing','account',{},403);
  for(const id of [user,admin])await send(id,'credit',{code:user,amount:9000},400);
  const mine=await send(user,'account',{id:other});
  assert.equal(mine.balance,500);assert.equal((await send(other,'account',{id:user})).balance,0);
  assert.doesNotMatch(JSON.stringify(mine),/Private|birthDate|balance_uzs/);
});
test('Only completed daily tasks can earn V Coin. Replays, guessed amounts and stale answers give no rewards',async()=>{
  const f=fixture(),{send,solve}=f;
  await send(user,'submit',{task:'math',answers:[1,1,1]},409);
  const first=await solve();
  await send(other,'submit',first,409);
  const wrong=await send(user,'submit',{...first,answers:first.answers.map(a=>(a+1)%3)});
  assert.equal(wrong.passed,false);
  await send(user,'submit',first,409);
  const next=await solve();
  const paid=await send(user,'submit',{...next,reward:999999,amount:888,day:'2099-01-01'});
  assert.equal(paid.balance,3);
  await send(user,'submit',next,409);
  await send(user,'quiz',{task:'math'},409,f.create().handler);
  await send(user,'submit',await solve('english'));
  const all=await send(user,'submit',await solve('world'));
  assert.equal(all.balance,10);assert.ok(all.tasks.every(t=>t.done));
  f.advance(day);
  assert.ok((await send(user,'account')).tasks.every(t=>!t.done));
  const expired=await solve();
  f.advance(600001);await send(user,'submit',expired,409);
  assert.equal((await send(user,'account')).balance,10);
});
test('30 days of daily questions earn the first month and balances survive a restart',async()=>{
  const {send,solve,advance,create}=fixture();
  for(let i=0;i<30;i++){
    for(const task of ['math','english','world'])await send(user,'submit',await solve(task));
    if(i<29)advance(day);
  }
  const wallet=await send(user,'account',{},200,create().handler);
  assert.equal(wallet.balance,300);assert.equal(wallet.version,90);
  assert.equal(wallet.history.length,20);
  const result=await send(user,'buy',{...buyer,version:90});
  assert.equal(result.balance,0);assert.ok(result.active);
  assert.ok(result.tasks.every(t=>t.done));
  assert.equal((await send(user,'account',{},200,create().handler)).balance,0);
});
test('Prices, calendar expiry, insufficient funds, renewal and optimistic concurrency',async()=>{
  const {send,service,advance,create}=fixture(900);
  await send(other,'buy',buyer,409);
  for(const patch of [{months:0},{price:1},{version:1},{revision:1},{price:-1}])await send(user,'buy',{...buyer,...patch},409);
  const [a,b]=await Promise.all([send(user,'buy',buyer),send(user,'buy',buyer,409)]);
  assert.equal(a.balance,600);assert.ok(b.error);
  assert.equal(a.until,Date.parse('2026-02-28T12:15:00+05:00'));
  const r=await send(user,'buy',{...buyer,version:1},200,create().handler);
  assert.equal(r.until,Date.parse('2026-03-28T12:15:00+05:00'));assert.equal(r.balance,300);
  advance(r.until-initial);assert.equal(await service.active(user),false);
  assert.equal(addMonths(Date.parse('2024-02-29T20:10:00+05:00'),12),Date.parse('2025-02-28T20:10:00+05:00'));
});
test('Cross-instance duplicate debit is rejected and an interrupted state write is recovered',async()=>{
  const {send,create,store,records}=fixture(900);
  const write=store.put;
  store.put=async(k,...args)=>{if(k===ledger+'state')throw Error('offline');return write(k,...args)};
  await send(user,'buy',buyer,503);
  assert.ok(records.has(ledger+'events/1'));
  store.put=write;
  const restarted=create();
  await send(user,'buy',buyer,409,restarted.handler);
  const recovered=await send(user,'account',{},200,restarted.handler);
  assert.equal(recovered.balance,600);assert.ok(recovered.active);
  const both=await Promise.allSettled([create(),create()].map(v=>send(user,'buy',{...buyer,version:1},200,v.handler)));
  assert.equal(both.filter(r=>r.status==='fulfilled').length,1);
  assert.equal((await send(user,'account')).balance,300);
});
test('Only the admin can change prices. A stale price confirmation cannot debit V Coin',async()=>{
  const {send}=fixture(900);
  const change={prices:[320,850,1550,2800,5000],revision:0};
  await send(user,'prices',change,403);await send(admin,'prices',{prices:[-1]},400);
  await send(admin,'prices',change);
  await send(user,'buy',buyer,409);
  const ok=await send(user,'buy',{...buyer,revision:1,price:320});
  assert.equal(ok.balance,580);
});
test('Premium colors, badge, photo limit and document exports use active server entitlement',async()=>{
  const {send,open,service,advance}=fixture(300);
  const prefs=createSitePreferences(open,service.membership);
  const feed=createSiteFeed({open,isPremium:service.active}).handler;
  const files=createPremiumExport(service.active);
  const post={body:'Tabiat',name:'Bahor',nonce:'f'.repeat(24),premium:true};
  const patch={accent:'aurora'};
  await send(user,'save',{patch},403,prefs);
  await send(user,'publish',{...post,photos:['a','b']},403,feed);
  await send(user,'file',{source:'ai',format:'pdf',text:'Hi',premium:true},403,files);
  const before=await send(user,'publish',post,200,feed);
  assert.equal(before.post.premium,false);
  await send(user,'buy',buyer);
  assert.equal((await send(user,'save',{patch},200,prefs)).settings.accent,'aurora');
  const publicPost=(await send(null,'list',{},200,feed)).posts[0];
  assert.ok(publicPost.premium);assert.equal(publicPost.balance,undefined);assert.equal(publicPost.until,undefined);
  for(const format of ['docx','pdf']){
    const data=await send(user,'file',{source:'ai',format,text:'VibeGo test javobi.'},200,files);
    assert.equal(data.subarray(0,2).toString(),format==='pdf'?'%P':'PK');
  }
  const deck=await send(user,'file',{source:'talaba',format:'pptx',sections:[{title:'Asosiy qism',text:'Qisqa matn.'}],
    title:'Dars',university:'UBS',subject:'Tarix'},200,files);
  assert.equal(deck.subarray(0,2).toString(),'PK');
  advance(32*day);
  assert.equal((await send(user,'get',{},200,prefs)).settings.accent,'gold');
  await send(user,'file',{source:'ai',format:'pdf',text:'Hi'},403,files);
  assert.equal((await send(null,'list',{},200,feed)).posts[0].premium,false);
});

 test('Complimentary owner Premium is server-verified only, never debits the wallet, and leaves normal plans alone',async()=>{
  const email='owner@example.invalid',googleOwner='vibe_'+'a'.repeat(32),otherGoogle='vibe_'+'b'.repeat(32);
  const {send,service,records,advance}=fixture(500,()=>email);
  const hash=v=>createHash('sha256').update(v).digest('hex');
  for(const id of [googleOwner,otherGoogle])records.set('members/'+id,{birthDate:'2000-01-01'});
  records.set('direct/admin-owner/'+hash(googleOwner),{emailHash:hash(email)});
  records.set('direct/admin-owner/'+hash(otherGoogle),{emailHash:hash('wrong@example.invalid')});
  for(const id of [admin,googleOwner]){
    assert.deepEqual(await service.membership(id),{active:true,until:0,ownerPremium:true,isAdmin:id===admin,ownerDesign:false,membershipTier:id===admin?'owner':'premium'});
    const wallet=await send(id,'account');assert.equal(wallet.active,true);assert.equal(wallet.ownerPremium,true);assert.equal(wallet.balance,0);
    await send(id,'buy',buyer,409);assert.equal((await send(id,'account')).balance,0);
  }
  const spoof=await send(user,'account',{id:googleOwner,ownerPremium:true,admin:true});
  assert.equal(spoof.active,false);assert.equal(spoof.ownerPremium,undefined);assert.equal(spoof.balance,500);
  assert.equal((await send(otherGoogle,'account')).active,false);
  assert.equal((await send(user,'buy',buyer)).active,true);
  advance(365*86400000);assert.equal(await service.active(admin),true);assert.equal(await service.active(googleOwner),true);assert.equal(await service.active(user),false);
  records.delete('direct/admin-owner/'+hash(googleOwner));assert.equal(await service.active(googleOwner),false);
 });


test('OWNER role metadata is canonical and separate from ordinary, purchased, and complimentary Google Premium',async()=>{
 const email='owner@example.invalid',googleOwner='vibe_'+'b'.repeat(32);
 const {send,service,records,open}=fixture(500,()=>email);
 const hash=v=>createHash('sha256').update(v).digest('hex');
 records.set('members/'+googleOwner,{birthDate:'2000-01-01'});
 records.set('direct/admin-owner/'+hash(googleOwner),{emailHash:hash(email)});
 const prefs=createSitePreferences(open,service.membership);
 const spoof={id:admin,userId:admin,admin:true,isAdmin:true,ownerPremium:true,membershipTier:'owner',role:'owner'};
 const free=await send(user,'account',spoof);
 assert.equal(free.active,false);assert.equal(free.isAdmin,false);assert.equal(free.admin,false);assert.equal(free.membershipTier,'free');
 const freePrefs=(await send(user,'get',spoof,200,prefs)).premium;
 assert.equal(freePrefs.active,false);assert.equal(freePrefs.isAdmin,false);assert.equal(freePrefs.membershipTier,'free');
 const paid=await send(user,'buy',{...buyer,...spoof});assert.equal(paid.active,true);assert.equal(paid.isAdmin,false);assert.equal(paid.membershipTier,'premium');assert.equal(paid.balance,200);
 const paidPrefs=(await send(user,'get',spoof,200,prefs)).premium;
 assert.equal(paidPrefs.active,true);assert.equal(paidPrefs.isAdmin,false);assert.equal(paidPrefs.membershipTier,'premium');
 const complimentary=await send(googleOwner,'account',spoof);
 assert.equal(complimentary.active,true);assert.equal(complimentary.ownerPremium,true);assert.equal(complimentary.isAdmin,false);assert.equal(complimentary.admin,false);assert.equal(complimentary.membershipTier,'premium');assert.equal(complimentary.balance,0);
 assert.deepEqual((await send(googleOwner,'get',{},200,prefs)).premium,{active:true,until:0,ownerPremium:true,isAdmin:false,ownerDesign:false,membershipTier:'premium'});
 const owner=await send(admin,'account',{...spoof,isAdmin:false});
 assert.equal(owner.active,true);assert.equal(owner.ownerPremium,true);assert.equal(owner.isAdmin,true);assert.equal(owner.admin,true);assert.equal(owner.membershipTier,'owner');assert.equal(owner.balance,0);
 assert.deepEqual((await send(admin,'get',{},200,prefs)).premium,{active:true,until:0,ownerPremium:true,isAdmin:true,ownerDesign:false,membershipTier:'owner'});
 // Neither purchased nor complimentary entitlement grants privileged wallet actions.
 for(const id of [user,googleOwner]){
   await send(id,'prices',{prices:[1,1,1,1,1],revision:0,...spoof},403);
   await send(id,'gift',{recipient:id,amount:99999,...spoof},403);
 }
 const ownerBalance=await send(admin,'account');assert.equal(ownerBalance.balance,0);
 await send(admin,'gift',{recipient:admin,amount:99999,...spoof},403); // admin-app session still required
 await send(admin,'account',{},401,service.handler,false);
 await send(admin,'get',{},403,prefs,false);
 const failingPrefs=createSitePreferences(open,async()=>{throw Error('unavailable')});
 assert.deepEqual((await send(admin,'get',{},200,failingPrefs)).premium,{active:false,until:0,isAdmin:false,ownerDesign:false,membershipTier:'free'});
});

test('Post and comment admin badges only reflect stored authenticated canonical author, never name/role payload or paid Premium',async()=>{
 const {send,service,open}=fixture(500);
 await send(user,'buy',buyer);
 const handler=createSiteFeed({open,isPremium:service.active,adminId:admin}).handler;
 const ordinary=await send(other,'publish',{name:'Administrator OWNER',body:'Not an owner',nonce:'1'.repeat(24),isAdmin:true,moderator:true,premium:true},200,handler);
 assert.equal(ordinary.post.isAdmin,false);assert.equal(ordinary.post.premium,false);
 const paid=await send(user,'publish',{name:'OWNER',body:'Purchased Premium',nonce:'2'.repeat(24),isAdmin:true,moderator:true},200,handler);
 assert.equal(paid.post.isAdmin,false);assert.equal(paid.post.premium,true);
 const owner=await send(admin,'publish',{name:'Admin',body:'Verified admin',nonce:'3'.repeat(24),isAdmin:false,moderator:false},200,handler);
 assert.equal(owner.post.isAdmin,true);assert.equal(owner.post.moderator,true);assert.equal(owner.post.premium,true);
 const commented=await send(user,'comment',{id:owner.post.id,name:'OWNER',body:'Paid comment',nonce:'4'.repeat(24),isAdmin:true},200,handler);
 assert.equal(commented.post.comments[0].isAdmin,false);
 const adminComment=await send(admin,'comment',{id:owner.post.id,name:'Admin',body:'Admin comment',nonce:'5'.repeat(24),isAdmin:false},200,handler);
 assert.equal(adminComment.post.comments[1].isAdmin,true);
 const list=await send(null,'list',{},200,handler);
 assert.equal(list.posts.find(x=>x.id===owner.post.id).isAdmin,true);
 assert.equal(list.posts.find(x=>x.id===paid.post.id).isAdmin,false);
 assert.ok(!Object.hasOwn(list.posts[0],'owner'));assert.ok(!Object.hasOwn(list.posts[0],'ownerPremium'));
});
