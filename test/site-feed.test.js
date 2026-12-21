import test from 'node:test';
import assert from 'node:assert/strict';
import {createSiteFeed} from '../api/_lib/site-feed.js';

const alice='70110391422',bob='72006581922',admin='71020348565';
const key=i=>i.toString(16).padStart(24,'0');
const post={name:'Bahor',body:'Chorvoq',nonce:key(1)};
function setup(){
  let now=Date.now();
  const data=new Map([alice,bob,admin].map(id=>['members/'+id,{birthDate:'2000-09-10',first:'PrivateProfileName',photo_url:'private-photo'}]));
  const store={
    async get(k){return structuredClone(data.get(k)??null)},
    async put(k,v,replace=false){
      if(!replace&&data.has(k))return false;
      assert.ok(k.startsWith('website/feed/'));data.set(k,structuredClone(v));return true;
    },
    async remove(k){assert.ok(k.startsWith('website/feed/'));data.delete(k)}
  };
  const make=()=>createSiteFeed({open:async()=>({store}),adminId:admin,now:()=>now});
  let feed=make();
  async function call(id,action,fields={},expected=200,active=true){
    const req={body:{action,...fields},siteViewer:id?{id}:null,siteActive:()=>active};
    const res={code:200,setHeader(){},status(n){this.code=n;return this},json(v){this.value=v}};
    await feed.handler(req,res);
    assert.equal(res.code,expected,action+' '+(res.value?.error||''));return res.value;
  }
  return {call,store,data,reopen:()=>feed=make(),advance:()=>now+=60000};
}
test('Guests see public fields and comments but no member IDs, private profiles or voter lists',async()=>{
  const {call,reopen}=setup();
  assert.deepEqual((await call(null,'list')).posts,[]);
  for(const action of ['publish','comment','edit','like','remove','removeComment','report','dismiss']){
    await call(null,action,{...post,initData:'user',owner:alice,siteViewer:{id:alice}},401);
  }
  await call('unregistered','publish',post,403);
  await call(alice,'publish',post,401,false);
  const {id}= (await call(alice,'publish',{...post,owner:bob,moderator:true})).post;
  await call(bob,'like',{id,liked:true});
  await call(bob,'comment',{id,nonce:key(2),name:'Mehmon',body:'Chiroyli!'});
  reopen();
  const list=await call(null,'list'),one=await call(null,'one',{id});
  assert.equal(list.posts.length,1);assert.equal(list.posts[0].comments,undefined);
  assert.equal(one.post.name,'Bahor');assert.equal(one.post.mine,false);assert.equal(one.post.moderator,false);
  assert.equal(one.post.likes,1);assert.equal(one.post.liked,false);
  assert.equal(one.post.comments[0].body,'Chiroyli!');assert.equal(one.post.comments[0].canRemove,false);
  const pub=JSON.stringify([list,one]);
  for(const text of [alice,bob,admin,'private-photo','PrivateProfileName','2000-09-10','nonce','owner'])assert.ok(!pub.includes(text));
  await call(null,'list',{tab:'mine'},401);
  assert.equal((await call(bob,'list',{tab:'mine'})).posts.length,0);
  assert.equal((await call(alice,'list',{tab:'mine'})).posts.length,1);
});
test('Retries and simultaneous writes preserve reactions, posts and comments',async()=>{
  const {call}=setup();
  const [a,b]=await Promise.all([call(alice,'publish',post),call(alice,'publish',post)]);
  const {id}=a.post;
  assert.equal(id,b.post.id);
  const c={id,name:'Bahor',body:'Salom!',nonce:key(2)};
  await Promise.all([call(bob,'like',{id,liked:true}),call(alice,'like',{id,liked:true}),
    call(bob,'like',{id,liked:true}),call(alice,'comment',c),call(alice,'comment',c),call(bob,'comment',c)]);
  const detail=(await call(null,'one',{id})).post;
  assert.equal(detail.commentCount,2);assert.equal(detail.likes,2);
  assert.equal((await call(alice,'like',{id,liked:false})).post.likes,1);
  assert.equal((await call(bob,'one',{id})).post.liked,true);
  await call(bob,'removeComment',{id,comment:detail.comments[0].id},403);
  await call(alice,'removeComment',{id,comment:detail.comments[1].id});
  assert.equal((await call(null,'one',{id})).post.commentCount,1);
});
test('Only authors can edit. Moderation is restricted to reported posts and authorized accounts',async()=>{
  const {call,reopen}=setup();
  const {id}=(await call(alice,'publish',post)).post;
  await call(bob,'edit',{id,body:'forged'},403);await call(admin,'edit',{id,body:'forged'},403);
  await call(bob,'remove',{id},403);
  await call(alice,'edit',{id,body:'Tahrir'});
  for(let i=0;i<2;i++)await call(bob,'report',{id});
  await call(bob,'list',{tab:'reports'},403);await call(bob,'dismiss',{id},403);
  const reported=await call(admin,'list',{tab:'reports'});
  assert.equal(reported.posts[0].reports,1);assert.equal(reported.posts[0].body,'Tahrir');
  assert.equal((await call(null,'one',{id})).post.reports,undefined);
  await call(admin,'dismiss',{id});assert.deepEqual((await call(admin,'list',{tab:'reports'})).posts,[]);
  await call(bob,'report',{id});await call(admin,'remove',{id});reopen();
  await call(null,'one',{id},404);
  assert.deepEqual((await call(null,'list')).posts,[]);
  assert.deepEqual((await call(admin,'list',{tab:'reports'})).posts,[]);
});
test('Input bounds and rate limits apply before publication',async()=>{
  const {call,advance}=setup();
  for(const bad of [{body:'   '},{body:'a'.repeat(1601)},{name:'<b>bad'},{photo:'data:image/svg+xml;base64,YQ=='},{photo:'data:image/jpeg;base64,YQ=='}]){
    await call(alice,'publish',{...post,...bad},400);
  }
  await call(alice,'publish',post,429);advance();
  const {id}=(await call(alice,'publish',post)).post;
  await call(bob,'comment',{...post,id,body:'a'.repeat(401)},400);
  await call(bob,'like',{id,liked:'yes'},400);
  await call(null,'one',{id:'../members/'+alice},404);
  await call(null,'list',{cursor:'-1:0'},400);
});
test('Pagination remains stable after insertions, deletion and a new sheet',async()=>{
  const {call,advance,reopen}=setup();
  for(let i=1;i<=261;i++){
    advance();
    await call(alice,'publish',{...post,nonce:key(i),body:String(i)});
  }
  reopen();
  const first=await call(null,'list');
  assert.deepEqual(first.posts.map(p=>p.body),['261','260','259','258','257','256','255','254']);
  await call(alice,'remove',{id:first.posts[6].id});
  await call(alice,'publish',{...post,nonce:key(262),body:'262'});
  assert.equal((await call(null,'list',{cursor:first.next})).posts[0].body,'253');
  assert.ok(!(await call(null,'list')).posts.some(p=>p.body==='255'));
});
test('Storage outages never expose an unindexed post or duplicate a successful upload',async()=>{
  const {call,store,data,reopen}=setup();
  const write=store.put;
  store.put=async(k,...args)=>{
    if(k.endsWith('/latest'))throw Error('offline');
    return write(k,...args);
  };
  await call(alice,'publish',post,503);
  const orphan=[...data.keys()].find(k=>k.includes('/posts/')).split('/').pop();
  await call(null,'one',{id:orphan},404);
  assert.deepEqual((await call(null,'list')).posts,[]);
  store.put=async(k,...args)=>{
    const ok=await write(k,...args);
    if(k.endsWith('/latest'))throw Error('response lost');
    return ok;
  };
  await call(alice,'publish',post,503);
  store.put=write;
  const {id}=(await call(alice,'publish',post)).post;
  reopen();
  assert.deepEqual((await call(null,'list')).posts.map(p=>p.id),[id]);
  store.remove=async()=>{throw Error('offline')};
  await call(alice,'remove',{id},503);reopen();
  await call(null,'one',{id},404);
  assert.deepEqual((await call(null,'list')).posts,[]);
});
