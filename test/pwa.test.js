import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const read=p=>readFileSync(new URL('../'+p,import.meta.url));
test('Website app has independent scope and PNG install icons',()=>{
  const manifest=JSON.parse(read('web/vibego.webmanifest'));
  assert.equal(manifest.start_url,'/sayt');
  assert.equal(manifest.scope,'/sayt');
  assert.equal(manifest.display,'standalone');
  for(const size of [192,512]){
    const icon=manifest.icons.find(x=>x.sizes===size+'x'+size);
    const png=read(icon.src.slice(1));
    assert.deepEqual([...png.subarray(0,8)],[137,80,78,71,13,10,26,10]);
    assert.equal(png.readUInt32BE(16),size);assert.equal(png.readUInt32BE(20),size);
  }
  assert.match(String(read('web/home.html')),/rel="manifest" href="\/web\/vibego.webmanifest"/);
  assert.match(String(read('web/header.html')),/data-vibe-install/);
  assert.match(String(read('api/_lib/web-portal.js')),/Service-Worker-Allowed','\/sayt'/);
});
test('Worker never handles API requests or non-site pages',()=>{
  const handlers={};
  runInNewContext(String(read('web/pwa-sw.js')),{self:{location:{origin:'https://vibego.uz'},addEventListener:(name,fn)=>handlers[name]=fn},URL,fetch:()=>Promise.resolve('live'),Response});
  const check=(path,method,mode)=>{
    let response=null;
    handlers.fetch({request:{url:'https://vibego.uz'+path,method,mode},respondWith:p=>response=p});
    return response;
  };
  assert.equal(check('/api/me','POST','navigate'),null);
  assert.equal(check('/bot','GET','navigate'),null);
  assert.equal(check('/sayt-kod','GET','navigate'),null);
  assert.equal(check('/sayt','GET','cors'),null);
  assert.ok(check('/sayt','GET','navigate'));
});
test('PWA navigation uses the already-started network request, never caches a signed page',async()=>{
  const handlers={};let fetched=0,enabled=0,claimed=0;
  runInNewContext(String(read('web/pwa-sw.js')),{self:{location:{origin:'https://vibego.uz'},registration:{navigationPreload:{enable:async()=>enabled++}},clients:{claim:async()=>claimed++},addEventListener:(name,fn)=>handlers[name]=fn},URL,fetch:async()=>{fetched++;return 'network'},Response});
  let activated;
  handlers.activate({waitUntil:p=>activated=p});await activated;
  assert.equal(enabled,1);assert.equal(claimed,1);
  function navigation(preloadResponse){let answer;handlers.fetch({request:{url:'https://vibego.uz/sayt',method:'GET',mode:'navigate'},preloadResponse,respondWith:p=>answer=p});return answer}
  assert.equal(await navigation(Promise.resolve('preloaded')), 'preloaded');
  assert.equal(fetched,0);
  assert.equal(await navigation(Promise.resolve(undefined)), 'network');
  assert.equal(await navigation(Promise.reject(Error('unsupported'))), 'network');
  assert.equal(fetched,2);
});
