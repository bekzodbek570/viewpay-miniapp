import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createTvHandler, parseChannels } from '../tv.js';
import { readTvList } from '../web/tv.js';

const sample=`#EXTM3U
#EXTINF:-1 tvg-id="Kanal.uz@HD" tvg-logo="https://img.example/1,2" group-title="Sports",Jonli, HD
https://tv.example/live/master.m3u8?channel=1&x=abc
#EXTINF:-1 tvg-country="KZ" group-title="Kids",Bolalar
https://tv.example/live/kids.m3u8
`;

async function requestList(t,opts){
  const app=express();
  app.get('/api/tv',createTvHandler(opts));
  const server=app.listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await new Promise(resolve=>server.once('listening',resolve));
  return async (encoding='gzip')=>{
    const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/tv',{headers:{'accept-encoding':encoding}});
    assert.equal(r.status,200);
    assert.match(r.headers.get('content-type'),/mpegurl/);
    const text=await r.text();
    return {text,mode:r.headers.get('x-tv-list'),channels:readTvList(text)};
  };
}

test('TV rejects malformed or incompatible lists and unsafe stream URLs',()=>{
  for (const body of ['{"error":"missing"}','#EXTM3U\n#EXT-X-TARGETDURATION:5\n#EXTINF:5,live\nhttps://cdn.example/1.ts']){
    assert.deepEqual(parseChannels(body),[]);
    assert.deepEqual(readTvList(body),[]);
  }
  for(const url of ['javascript:alert(1)','http://cdn.example/1.m3u8','https://user:pass@cdn.example/live.m3u8','https://127.0.0.1/stream.m3u8','https://cdn.local/live.m3u8','https://demo.example/not-video']){
    assert.deepEqual(parseChannels('#EXTM3U\n#EXTINF:-1,Bad\n'+url,true),[]);
  }
  assert.equal(parseChannels(sample+sample,true).length,2);
});

test('TV uses public streams without configuration and exposes more than 300 channels',async t=>{
  let calls=0;
  const get=await requestList(t,{source:'https://iptv-org.github.io/iptv/index.m3u',fetchList:async()=>{
    calls++;
    return new Response(sample+Array.from({length:350},(_,i)=>'#EXTINF:-1 tvg-id="Ch.fr@SD",Channel '+i+'\nhttps://tv.example/'+i+'.m3u8\n').join(''));
  }});
  const {channels,mode,text}=await get();
  assert.equal(mode,'public');
  assert.ok(channels.some(c=>c.name==='Jonli, HD'&&c.type==='Sport'&&c.country==='UZ'));
  assert.ok(channels.some(c=>c.name==='Channel 349'&&c.country==='FR'));
  assert.equal((await get('identity')).text,text);
  assert.equal(calls,1);
});

test('TV honours a custom playlist and keeps its most recent good copy during a failure',async t=>{
  let clock=1, calls=0;
  const get=await requestList(t,{source:'https://tv.example/custom',now:()=>clock,fetchList:async()=>{
    if(calls++) throw Error('offline');
    return new Response(sample.replaceAll('\n','\r\n'));
  }});
  const [a,b]=await Promise.all([get(),get()]);
  assert.equal(a.mode,'provider');
  assert.equal(a.channels.length,2);
  assert.equal(b.channels[1].type,'Bolalar');
  assert.equal(calls,1);
  clock+=301000;
  const stale=await get();
  assert.equal(stale.mode,'stale');
  assert.equal(a.text,stale.text);
  clock+=3601000;
  assert.equal((await get()).mode,'backup');
});

test('TV never shows an empty successful list when the provider is down',async t=>{
  for(const response of [new Response('error',{status:503}),new Response('<html>Maintenance</html>')]){
    const get=await requestList(t,{fetchList:async()=>response});
    const v=await get();
    assert.equal(v.mode,'backup');
    assert.ok(v.channels.some(c=>c.country==='RU'&&c.type==='Sport'));
    assert.ok(v.channels.every(c=>c.url.startsWith('https://')));
  }
});
