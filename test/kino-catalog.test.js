import test from 'node:test';
import assert from 'node:assert/strict';
import { createKinoCatalog } from '../api/_lib/kino-catalog.js';
import youtube from '../api/youtube.js';

const id = n => 'clip' + String(n).padStart(7,'0');
const row = (n,title='O‘zbek kino') => ({
  id: id(n),
  snippet: { title: title+' '+n, channelTitle:'Kino', channelId:'other', liveBroadcastContent:'none',
    publishedAt:new Date(1_730_000_000_000+n*1000).toISOString() },
  status:{privacyStatus:'public',embeddable:true,uploadStatus:'processed'},
  contentDetails:{duration:'PT1H22M5S'},
});

function fixture(videos, feed) {
  let clock=0;
  const calls=[];
  const request = async url => {
    const u = new URL(url);
    const params=Object.fromEntries(u.searchParams);
    const method=u.pathname.split('/').pop();
    calls.push({method,...params});
    if (method==='videos') {
      const ids=params.id.split(',');
      assert.ok(ids.length<=50);
      return Response.json({items:ids.map(key=>videos.find(v=>v.id===key)).filter(Boolean)});
    }
    const {entries=[],next='',status=200}=feed(method,params);
    return Response.json({ items:entries.map(videoId=>method==='playlistItems' ? {contentDetails:{videoId}} : {id:{videoId}}),
      nextPageToken:next }, {status});
  };
  return {page:createKinoCatalog({now:()=>clock,request}),calls,advance:ms=>{clock+=ms;}};
}

test('Kino shares feeds across users, pages beyond the first 50 and refreshes without moving the cursor', async ()=>{
  const all=Array.from({length:135},(_,i)=>row(135-i));
  let published=false;
  const {page,calls,advance}=fixture(all,(_method,{pageToken})=>{
    const start=Number(pageToken || (published?0:1));
    return {entries:all.slice(start,start+50).map(v=>v.id),next:start+50<all.length?String(start+50):''};
  });
  const [first,other]=await Promise.all([page('uzbek'),page('uzbek')]);
  assert.deepEqual(first,other);
  assert.equal(first.items.length,36);
  assert.equal(calls.length,5);
  assert.ok(calls.filter(c=>c.method==='search').every(c=>c.videoEmbeddable==='true' && c.videoDuration==='long' && c.maxResults==='50'));
  const two=await page('uzbek',first.cursor);
  assert.equal(two.items.length,36);
  assert.equal(calls.filter(c=>c.pageToken==='51').length,4);
  published=true;
  advance(15*60*1000);
  const updated=await page('uzbek');
  assert.equal(updated.items[0].id,id(135));
  assert.equal(calls.filter(c=>c.method==='search').length,4);
  assert.deepEqual(await page('uzbek',first.cursor),two);
  const three=await page('uzbek',two.cursor);
  const four=await page('uzbek',three.cursor);
  assert.equal(four.cursor,'');
  const ids=[first,two,three,four].flatMap(p=>p.items.map(v=>v.id));
  assert.equal(new Set(ids).size,134);
  assert.equal(ids.length,134);
  advance(105*60*1000);
  await page('uzbek');
  assert.equal(calls.filter(c=>c.method==='search'&&c.order==='date'&&!c.pageToken).length,2);
  assert.equal(calls.filter(c=>c.method==='search'&&c.order==='relevance'&&!c.pageToken).length,1);
});

test('Kino excludes disallowed, non-embeddable, unrelated videos, clips and removed titles', async ()=>{
  const rows=['O‘zbek film','Hind kino uzbek tilida','O‘zbek multfilm','TABALUGA tarjima kino',
    'Insoniy tashvishlar — Tarjima kino','O‘zbek kino treyler','Uzbek film (qisqa)','O‘zbek kino',
    'Uzbek kino','O‘zbek kino','Uzbek kino','Uzbek kino','Uzbek kino','Multfilm o‘zbek tilida','Kino sharxi',
    'O‘zbek kino serial 42 qism'].map((t,i)=>row(i,t));
  rows[6].contentDetails.duration='PT2M';
  rows[7].status.embeddable=false;
  rows[8].status.privacyStatus='private';
  rows[9].contentDetails.regionRestriction={blocked:['UZ']};
  rows[10].contentDetails.contentRating={ytRating:'ytAgeRestricted'};
  rows[11].snippet.liveBroadcastContent='live';
  rows[12].contentDetails.regionRestriction={allowed:['FR']};
  rows[13].contentDetails.duration='PT5M';
  const {page,calls}=fixture(rows,()=>({entries:rows.map(v=>v.id)}));
  for (const [k,expected] of [['uzbek',[0]],['translated',[1]],['cartoon',[13,2]]]) {
    const result=await page(k);
    assert.deepEqual(result.items.map(v=>v.id),expected.map(id));
    assert.equal(result.cursor,'');
  }
  assert.ok(calls.some(c=>c.method==='search' && c.safeSearch==='strict'));
});

test('Playlist results survive a search quota error. Children only get videos from their own channels',async()=>{
  const videos=[row(1),row(2,'Masha'),row(3,'Hello'),row(4,'Spam')];
  videos[1].snippet.channelId='UCu59yAFE8fM0sVNTipR4edw';
  videos[2].snippet.channelId='UCLsooMJoIpl_7ux2jvdPB-Q';
  const {page,calls}=fixture(videos,method=>method==='search'?{status:403}:{entries:videos.map(v=>v.id)});
  assert.equal((await page('uzbek')).items[0].id,id(1));
  assert.deepEqual((await page('masha')).items.map(v=>v.id),[id(2)]);
  assert.deepEqual((await page('english')).items.map(v=>v.id),[id(3)]);
  assert.equal(calls.filter(c=>c.method==='search').length,2);
});

test('The legacy entry shares the public catalog without forwarding credentials, free text or arbitrary URLs',async t=>{
  const fetchBefore=globalThis.fetch;
  const env=process.env;
  process.env={...env};
  t.after(()=>{globalThis.fetch=fetchBefore;process.env=env;});
  process.env.RAILWAY_PUBLIC_DOMAIN='viewpay-miniapp-production-5c19f623.up.railway.app';
  delete process.env.YOUTUBE_API_KEY;
  const requests=[];
  globalThis.fetch=async (url,options)=>{
    requests.push({url,body:JSON.parse(options.body),headers:options.headers});
    return Response.json({items:[],cursor:''});
  };
  const call=async body=>{
    const res={setHeader(){},status(s){this.code=s;return this;},json(data){this.data=data;}};
    await youtube({method:'POST',body},res);
    return res;
  };
  assert.equal((await call({category:'__proto__'})).code,400);
  assert.equal((await call({category:'cartoon',cursor:'not a cursor'})).code,400);
  assert.equal((await call({category:'translated',initData:'SENSITIVE',query:'test'})).code,200);
  assert.deepEqual(requests,[{url:'https://viewpay-production.up.railway.app/api/youtube',
    headers:{'Content-Type':'application/json'},body:{category:'translated',cursor:''}}]);
  process.env.YOUTUBE_API_KEY='local';
  globalThis.fetch=async url=>{
    const params=new URL(url).searchParams;
    assert.equal(params.get('pageToken'),'CAoQAA');
    assert.equal(params.get('maxResults'),'50');
    return Response.json({items:[{id:{videoId:id(1)}}],nextPageToken:'next'});
  };
  const res=await call({query:'uzbek kino',pageToken:'CAoQAA',maxResults:90});
  assert.equal(res.data.nextPageToken,'next');
});

test('Series use localized search and full episode playlists, including Turkish and Cyrillic titles',async()=>{
  const videos=['Dubaylik kuyov 27-qism','Tuğyon 5-қисм','Сериал 15 кисм','Dizi 1. Bölüm','Yeni 15. BÖLÜM','Кухня Сезон 2 Серия 31',
    'Русское. Все серии подряд','Karakuyu 2. Bölüm Fragmanı','Serial 7-qism anons','Анонс 1 серия','Qism 8',
    'Dizi 11. Bölüm','Uzbek kino','Dizi 1. Bölüm Özeti','Кухня Серия 4','Концерт'].map((t,i)=>row(i,t));
  videos[10].contentDetails.duration='PT2M';
  videos[11].status.embeddable=false;
  videos[14].contentDetails.contentRating={ytRating:'ytAgeRestricted'};
  const {page,calls}=fixture(videos,()=>({entries:videos.map(v=>v.id)}));
  for (const [lang,expected] of [['uz',[2,1,0]],['tr',[4,3]],['ru',[6,5]]]) {
    const data=await page('serial-'+lang);
    assert.deepEqual(data.items.map(v=>v.id),expected.map(id));
    const q=calls.filter(c=>c.method==='search'&&c.relevanceLanguage===lang);
    assert.deepEqual(q.map(c=>c.order).sort(),['date','relevance']);
    assert.ok(q.every(c=>c.regionCode===lang.toUpperCase()&&c.videoEmbeddable==='true'&&c.videoDuration==='long'));
  }
  assert.equal(new Set(calls.filter(c=>c.playlistId).map(c=>c.playlistId)).size,13);
});

test('A premiere appears automatically after release, and old pages stay available if search runs out',async()=>{
  const videos=Array.from({length:122},(_,i)=>row(121-i,'Hovli sirlari 7-qism'));
  videos[0].snippet.liveBroadcastContent='upcoming';
  const {page,calls,advance}=fixture(videos,(method,{pageToken})=>{
    if(method==='search')return {status:403};
    const offset=Number(pageToken||0);
    return {entries:videos.slice(offset,offset+50).map(v=>v.id),next:offset+50<videos.length?String(offset+50):''};
  });
  const a=await page('serial-uz');
  assert.equal(a.items.length,36);
  assert.equal(a.items[0].id,id(120));
  const b=await page('serial-uz',a.cursor);
  assert.equal(b.items.length,36);
  videos[0].snippet.liveBroadcastContent='none';
  advance(15*60*1000);
  const updated=await page('serial-uz');
  assert.equal(updated.items[0].id,id(121));
  assert.deepEqual((await page('serial-uz',a.cursor)).items,b.items);
  assert.equal(calls.filter(c=>c.method==='search').length,2);
});
