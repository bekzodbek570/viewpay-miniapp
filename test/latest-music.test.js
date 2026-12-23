import test from 'node:test';
import assert from 'node:assert/strict';
import {createLatestMusic,MUSIC_INTERVAL_MS,MUSIC_LANGS,searchAudius} from '../api/_lib/latest-music.js';

const NOW=Date.parse('2026-12-23T12:00:00Z');
const labels={uz:'Uzbek',ru:'Russian',tj:'Tajik',tr:'Turkish'};
const artwork='https://audius-discovery-3.altego.net/content/baeaaaiqsebl2tw6rleixag4i5vy53k7k765gpyuoqnbk7oas6n46oi4hb3usc/150x150.jpg';
const mapQuery=q=>['uzbek',"o'zbek"].includes(q)?'uz':['russian','русская музыка'].includes(q)?'ru':['tajik','тоҷикӣ'].includes(q)?'tj':'tr';
function track(lang,i,extra={}){
 return {id:lang+'_'+i,title:labels[lang]+' song '+i,user:{name:'Artist '+i,secret:'never expose'},duration:150+i,
  is_streamable:true,is_available:true,is_unlisted:false,is_stream_gated:false,stream_conditions:null,
  created_at:new Date(NOW-i*1000).toISOString(),release_date:new Date(NOW-i*1000).toISOString(),
  tags:labels[lang],artwork:{'150x150':artwork,'480x480':'http://not-safe.example/image.jpg'},secret:'unneeded',...extra};
}
function fixture({seed={},search,clock=()=>NOW}={}){
 const data=new Map(Object.entries(seed)),calls=[],reads=[],writes=[],timers=[],cleared=[];
 const fakeStore={async get(k){reads.push(k);return data.has(k)?structuredClone(data.get(k)):null;},
  async put(k,v,upsert){assert.equal(upsert,true);writes.push(k);data.set(k,structuredClone(v));return true;}};
 const svc=createLatestMusic({open:async()=>({store:fakeStore}),now:clock,
  log:{warn(){}},schedule(fn,delay){const h={fn,delay,unref(){h.unreffed=true}};timers.push(h);return h;},
  unschedule(h){cleared.push(h)},
  search:async q=>{calls.push(q);return search?search(q):[...Array.from({length:22},(_,i)=>track(mapQuery(q),i)),track(mapQuery(q),0)]}
 });
 return {svc,data,calls,reads,writes,timers,cleared};
}
function request(svc,lang,method='GET'){
 const r={statusCode:200,set(name,value){this[name]=value;return this},status(code){this.statusCode=code;return this},json(body){this.body=body;return this}};
 svc.handler({method,query:lang===undefined?{}:{lang}},r);return r;
}

test('GET reads only in-memory public metadata, empty until startup and invalid params rejected',()=>{
 const f=fixture();
 assert.deepEqual(request(f.svc).body.items,[]);
 assert.equal(request(f.svc).body.updatedAt,null);
 assert.equal(request(f.svc,['uz','ru']).statusCode,400);
 assert.equal(request(f.svc,'__proto__').statusCode,400);
 assert.equal(request(f.svc,'uz','POST').statusCode,405);
 assert.equal(f.calls.length,0);
 assert.equal(f.reads.length,0);
});
test('startup refresh deduplicates, sorts newest, sanitizes, limits 20, runs bounded searches and no query on GET',async()=>{
 const f=fixture({search(q){const l=mapQuery(q);return [
  track(l,99,{id:'../secret'}),track(l,100,{is_stream_gated:true}),track(l,101,{is_streamable:false}),
  track(l,102,{is_unlisted:true}),track(l,103,{stream_conditions:{foo:'x'}}),
  track(l,104,{title:'Unrelated',tags:'other',user:{name:'Unknown'},duration:20}),
  ...Array.from({length:24},(_,i)=>track(l,i)).reverse(),track(l,0),
 ]}});
 await f.svc.start();
 assert.equal(f.calls.length,8);assert.equal(f.writes.length,4);assert.equal(f.reads.length,4);
 for(const lang of MUSIC_LANGS){
  const r=request(f.svc,lang);assert.equal(r.statusCode,200);
  assert.equal(r.body.lang,lang);assert.equal(r.body.updatedAt,NOW);assert.equal(r.body.languageVerified,false);
  assert.equal(r.body.items.length,20);
  assert.deepEqual(r.body.items.map(t=>t.id),Array.from({length:20},(_,i)=>lang+'_'+i));
  assert.equal(r.body.items[0].artwork['150x150'],artwork);
  assert.equal(r.body.items[0].artwork['480x480'],undefined);assert.equal(r.body.items[0].user.secret,undefined);
  assert.equal(r.body.items[0].secret,undefined);assert.equal(r.body.items[0].createdAt,NOW);
 }
 assert.equal(f.calls.length,8);assert.equal(f.timers.length,1);assert.equal(f.timers[0].delay,MUSIC_INTERVAL_MS);assert.equal(f.timers[0].unreffed,true);
 await f.svc.start();assert.equal(f.calls.length,8);assert.equal(f.timers.length,1);
 f.svc.stop();assert.deepEqual(f.cleared,f.timers);
});
test('restores persisted snapshot before hitting provider and schedules refresh when 12h age reached',async()=>{
 const seed={};
 for(const lang of MUSIC_LANGS)seed['website/music/latest-v1/'+lang]={lang,updatedAt:NOW-MUSIC_INTERVAL_MS+120000,items:[track(lang,0)]};
 const f=fixture({seed});
 await f.svc.start();
 assert.equal(f.calls.length,0);assert.equal(request(f.svc,'tr').body.items[0].id,'tr_0');
 assert.equal(f.timers[0].delay,120000);assert.equal(f.timers[0].unreffed,true);
 f.svc.stop();
});
test('HTTP/limit failure, partial search failure and empty results never overwrite previous successful language',async()=>{
 let mode='ok',clock=NOW;
 const f=fixture({clock:()=>clock,search(q){const l=mapQuery(q);
  if(mode==='bad'&&q==='uzbek')throw Error('429');if(mode==='bad'&&l==='ru')return [];
  if(mode==='bad')return [track(l,19)];
  return [track(l,0)];}});
 await f.svc.start();
 const oldUz=structuredClone(request(f.svc,'uz').body),oldRu=structuredClone(request(f.svc,'ru').body);
 mode='bad';clock+=MUSIC_INTERVAL_MS;await f.svc.refresh();
 assert.deepEqual(request(f.svc,'uz').body,oldUz);assert.deepEqual(request(f.svc,'ru').body,oldRu);
 assert.equal(request(f.svc,'tj').body.items[0].id,'tj_19');
 assert.equal(request(f.svc,'tr').body.updatedAt,clock);
 assert.equal(f.data.get('website/music/latest-v1/uz').items[0].id,'uz_0');
 f.svc.stop();
});
test('startup partial first success is explicit, never fabricating music; simultaneous refresh shares work',async()=>{
 let release,wait=new Promise(resolve=>{release=resolve});
 const f=fixture({search:async q=>{await wait;if(q==='uzbek'||mapQuery(q)==='ru')throw Error('API unavailable');
  return [track(mapQuery(q),0)]}});
 const first=f.svc.refresh(),second=f.svc.refresh();assert.equal(first,second);
 release();await first;assert.equal(f.calls.length,8);
 assert.equal(request(f.svc,'uz').body.partial,true);assert.equal(request(f.svc,'uz').body.items[0].id,'uz_0');assert.equal(f.data.has('website/music/latest-v1/uz'),false);
 assert.equal(request(f.svc,'ru').body.updatedAt,null);assert.deepEqual(request(f.svc,'ru').body.items,[]);
});
test('provider transport uses documented endpoint recent query, bounded response and rejects HTTP/invalid metadata',async()=>{
 let seen;
 const valid=await searchAudius('uzbek',{fetcher:async(url,options)=>{seen={url,options};return new Response(JSON.stringify({data:[track('uz',0)]}));}});
 assert.equal(valid[0].id,'uz_0');
 assert.equal(seen.url.origin,'https://api.audius.co');assert.equal(seen.url.pathname,'/v1/tracks/search');
 assert.equal(seen.url.searchParams.get('sort_method'),'recent');assert.equal(seen.url.searchParams.get('include_purchaseable'),'false');
 assert.ok(seen.options.signal);assert.equal(seen.options.redirect,'error');
 await assert.rejects(()=>searchAudius('x',{fetcher:async()=>new Response('{}',{status:429})}),/429/);
 await assert.rejects(()=>searchAudius('x',{fetcher:async()=>new Response('{}')}),/invalid/);
 await assert.rejects(()=>searchAudius('x',{fetcher:async()=>new Response('x',{headers:{'content-length':String(3*1024*1024)}})}),/large/);
});
