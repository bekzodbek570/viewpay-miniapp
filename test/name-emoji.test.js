import test from 'node:test';
import assert from 'node:assert/strict';
import {choices} from '../web/name-emoji.js';
import {createNameEmoji} from '../api/_lib/name-emoji.js';
import {createSitePreferences} from '../api/_lib/site-preferences.js';
import {createSiteFeed} from '../api/_lib/site-feed.js';
import {createWebsitePremium} from '../api/_lib/site-premium.js';
import {createMessages} from '../api/_lib/direct-messages.js';

const a='7000000091',b='7000000081',free='7000000003';
function setup(){
  let time=Date.now();
  const records=new Map();
  for(const id of [a,b,free])records.set('members/'+id,{first:'PrivateName',birthDate:'2000-09-10'});
  for(const id of [a,b])records.set('website/vcoin/accounts/'+id+'/state',{until:time+10000});
  const store={
    async get(k){return structuredClone(records.get(k)??null)},
    async put(k,v,replace=false){
      assert.ok(k.startsWith('website/'));
      if(!replace&&records.has(k))return false;
      records.set(k,structuredClone(v));return true;
    },
  };
  const open=async()=>({store}),now=()=>time;
  const wallet=createWebsitePremium({open,now});
  const create=()=>createNameEmoji(open,wallet.membership);
  const icons=create();
  function api(handler){
    return async(id,action,fields={},expected=200,active=true)=>{
      const req={siteViewer:id?{id}:null,siteActive:()=>active,body:{action,...fields}};
      const res={code:200,setHeader(){},status(n){this.code=n;return this},json(obj){this.value=obj}};
      await handler(req,res);
      assert.equal(res.code,expected,action+' '+(res.value?.error||''));return res.value;
    };
  }
  const prefs=api(createSitePreferences(open,wallet.membership,icons));
  const feed=api(createSiteFeed({open,now,isPremium:wallet.active,nameEmoji:icons.get}).handler);
  return {prefs,feed,records,store,icons,create,open,expire:()=>time+=10001};
}

test('Name emoji selection requires an active registered Premium account and a curated symbol',async()=>{
  const {prefs,records,icons}=setup();
  assert.equal(choices.size,80);
  const payload={emoji:'🔥',owner:a,premium:true};
  await prefs(null,'emoji',payload,403);
  await prefs(free,'emoji',payload,403);
  await prefs(a,'emoji',payload,403,false);
  await prefs(free,'save',{patch:{emoji:'🔥'}},400);
  await prefs(free,'save',{patch:{first:'User🔥'}},400);
  for(const emoji of [undefined,0,'','🔥🔥','<script>',{},['🔥'],'✅'])await prefs(a,'emoji',{emoji},400);
  records.delete('members/'+b);
  await prefs(b,'emoji',payload,403);
  assert.equal(await icons.set(a,'🔥',()=>false),false);
  assert.equal((await prefs(a,'get')).emoji,null);
  assert.ok(![...records.keys()].some(k=>k.includes('name-emoji')));
});

test('Emoji persists independently from private preferences and concurrent same-shard writes',async()=>{
  const {prefs,create,records,store}=setup();
  const before=structuredClone(records);
  await Promise.all([prefs(a,'emoji',{emoji:'🔥',owner:b}),prefs(b,'emoji',{emoji:'💎'})]);
  for(const [key,value] of before)assert.deepEqual(records.get(key),value);
  const fresh=create();
  assert.equal(await fresh.get(a),'🔥');assert.equal(await fresh.get(b),'💎');
  assert.equal((await prefs(a,'save',{patch:{first:'Bahor'}})).emoji,'🔥');
  await prefs(a,'emoji',{emoji:'🇺🇿'});
  const data=await prefs(a,'get');
  assert.equal(data.emoji,'🇺🇿');assert.deepEqual(data.settings,{first:'Bahor'});
  store.put=async()=>false;
  await prefs(a,'emoji',{emoji:'🚀'},503);
  assert.equal(await create().get(a),'🇺🇿');
  store.get=async()=>{throw Error('offline')};
  assert.equal(await create().get(a),null);
});

test('Existing public bylines change on selection, removal or expiry without exposing a profile',async()=>{
  const {prefs,feed,expire,icons}=setup();
  const nonce=n=>String(n).padStart(24,'0');
  const post={name:'Taxallus',body:'Chorvoq',nonce:nonce(1),emoji:'👑'};
  const {id}=(await feed(a,'publish',post)).post;
  await feed(a,'comment',{...post,id,nonce:nonce(2)});
  await feed(free,'comment',{...post,id,name:'Bahor',nonce:nonce(3)});
  const read=async emoji=>{
    const row=(await feed(null,'one',{id})).post;
    assert.equal(row.name,'Taxallus');assert.equal(row.emoji??null,emoji);
    assert.equal(row.comments.find(c=>c.name==='Taxallus').emoji,emoji);
    assert.equal(row.comments.find(c=>c.name==='Bahor').emoji,null);
    for(const word of [a,free,'PrivateName','birthDate','owner','until'])assert.ok(!JSON.stringify(row).includes(word));
  };
  await read(null);
  await prefs(a,'emoji',{emoji:'⭐'});await read('⭐');
  await prefs(a,'emoji',{emoji:'💙'});await read('💙');
  await prefs(a,'emoji',{emoji:null});await read(null);
  await prefs(a,'emoji',{emoji:'👑'});await read('👑');
  expire();await read(null);
  assert.equal((await prefs(a,'get')).emoji,null);
  await prefs(a,'emoji',{emoji:'🔥'},403);
  assert.equal(await icons.set(a,'🔥',()=>true),false);
});

test('Conversation list only shares the current emoji, never the member ID',async()=>{
  const {prefs,icons,open,records,expire}=setup();
  const chat=createMessages(open);
  const entry={id:'peer',name:'Bahor',at:10};
  records.set('direct/inbox/client',[{...entry,owner:a}]);
  const people=()=>chat.contacts({id:'client'},icons.get);
  await prefs(a,'emoji',{emoji:'🌸'});
  assert.deepEqual(await people(),[{...entry,emoji:'🌸'}]);
  expire();assert.deepEqual(await people(),[entry]);
});
