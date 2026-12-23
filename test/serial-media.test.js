import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {createSerialMediaHandler} from '../api/_lib/serial-media.js';

const serialName=(n,title)=>n.toString(16).padStart(32,'0')+'-'+Buffer.from(title).toString('base64url')+'.mp4';
const row=(n,title,createdAt,meta={})=>({id:'file-'+n,name:serialName(n,title),created_at:createdAt,metadata:{size:100,mimetype:'video/mp4',...meta}});
const datasets={
 uz:[row(1,'O‘zbek serial 5-qism','2026-12-20T12:00:00Z',{posterUrl:'https://images.example.test/serial.jpg',season:2,episodeCount:30}),row(8,'Tugallanmagan','2026-12-25T00:00:00Z',{size:0}),row(9,'Yashirin katalog','2026-12-25T00:00:00Z',{posterUrl:'https://example.com/?token=secret'}),{name:serialName(7,'Papkaga o‘xshagan'),id:null,created_at:'2026-12-28T00:00:00Z'}],
 tr:[row(2,'Dizi 9. Bölüm','2026-12-22T12:00:00Z',{poster_url:'/images/serial.png'}),row(4,'Film','2026-12-24T00:00:00Z',{mimetype:'text/html'})],
 ru:[row(3,'Сериал 3 сезон 8 серия','2026-12-23T12:00:00Z',{posterUrl:'javascript:alert(1)',privateKey:'never-return'}),row(5,'Сериал 1-10 серия','2026-12-19T00:00:00Z'),{id:'invalid',name:'wrong.mp4',created_at:'2026-12-29T00:00:00Z'}],
};
const response=()=>({code:200,body:null,headers:{},set(k,v){this.headers[k]=v;return this;},status(n){this.code=n;return this;},sendStatus(n){this.code=n;return this;},json(v){this.body=v;return this;}});
function mockApi(){
 let config={},opened=0;const calls=[],signed=[];
 const handler=createSerialMediaHandler({
  authenticate:(req)=>req.siteViewer?.id==='verified',
  openFiles:async()=>{opened++;return {
   list:async(category,options)=>{calls.push({category,options});return {data:datasets[category],error:null}},
   createSignedUrl:async(path,ttl)=>{signed.push({path,ttl});return {data:{signedUrl:'https://media.example.test/signed.mp4'}}},
  }},
  config:()=>config,
 });
 return {handler,set cfg(v){config=v},get opened(){return opened},calls,signed,async request(body,authenticated=true){const res=response();await handler({body,siteViewer:authenticated?{id:'verified'}:null},res);return res}};
}
test('Authenticated serial latest merges actual uploads, sorts by creation and returns only allowed metadata',async()=>{
 const api=mockApi();
 const unauth=await api.request({action:'latest',siteViewer:{id:'verified'}},false);
 assert.equal(unauth.code,401);assert.equal(api.opened,0);
 const res=await api.request({action:'latest'});assert.equal(res.code,200);
 assert.equal(res.headers['Cache-Control'],'private, no-store');
 const items=res.body.items;
 assert.deepEqual(items.map(x=>x.category),['uz','ru','tr','uz','ru']);
 assert.deepEqual(items.map(x=>x.name),[datasets.uz[2].name,datasets.ru[0].name,datasets.tr[0].name,datasets.uz[0].name,datasets.ru[1].name]);
 assert.equal(items[0].posterUrl,''); // no signed storage credentials or private metadata passed through
 assert.equal(items[1].posterUrl,'');
 assert.equal(items[1].season,3);assert.equal(items[1].episode,8);assert.equal(items[1].episodeCount,null);
 assert.equal(items[1].privateKey,undefined);assert.equal(items[1].url,undefined);assert.equal(items[2].episode,9);
 assert.equal(items[3].episode,5);assert.equal(items[3].season,2);assert.equal(items[3].episodeCount,30);
 assert.equal(items[3].posterUrl,'https://images.example.test/serial.jpg');
 assert.equal(items[4].episode,null);
 assert.equal(items[2].createdAt,Date.parse('2026-12-22T12:00:00Z'));
 assert.deepEqual(res.body.config,{enabled:true,carouselEnabled:true,categories:['uz','tr','ru'],carouselLimit:8});
 assert.deepEqual(api.calls.map(x=>x.category),['uz','tr','ru']);assert.ok(api.calls.every(x=>x.options.limit===100&&x.options.sortBy.column==='created_at'));
});
test('Server policy applies to all callers: disabled categories cannot list or sign, and latest honors limit',async()=>{
 const api=mockApi();api.cfg={categories:['ru','tr'],carouselLimit:1};
 const latest=await api.request({action:'latest'});assert.equal(latest.body.items.length,1);assert.equal(latest.body.items[0].category,'ru');
 assert.equal((await api.request({action:'list',category:'uz'})).code,404);
 assert.equal((await api.request({action:'play',category:'uz',name:datasets.uz[0].name})).code,404);
 assert.equal(api.signed.length,0);
 api.cfg={carouselEnabled:false};
 assert.deepEqual((await api.request({action:'latest'})).body.items,[]);
 const list=await api.request({action:'list',category:'ru'});assert.equal(list.code,200);assert.equal(list.body.items[0].title,'Сериал 3 сезон 8 серия');
 const play=await api.request({action:'play',category:'ru',name:datasets.ru[0].name});assert.equal(play.code,200);assert.deepEqual(api.signed,[{path:'ru/'+datasets.ru[0].name,ttl:14400}]);
 api.cfg={enabled:false};const before=api.opened;
 assert.equal((await api.request({action:'latest'})).body.config.enabled,false);
 assert.equal((await api.request({action:'play',category:'ru',name:datasets.ru[0].name})).code,404);assert.equal(api.opened,before);
 api.cfg='invalid';assert.equal((await api.request({action:'latest'})).body.config.enabled,false);
});
test('Serial archive remains read-only: malformed names/categories and upload actions denied before storage',async()=>{
 const api=mockApi();
 for(const body of [{action:'upload',category:'uz'},{action:'prepare',category:'uz'},{action:'list',category:'../uz'},{action:'play',category:'uz',name:'../'+datasets.uz[0].name},{action:'play',category:'uz',name:'abc-video.mp4'},{action:'play',category:'uz',name:'a'.repeat(32)+'-'+'x'.repeat(500)+'.mp4'}]){
  assert.equal((await api.request(body)).code,400);
 }
 assert.equal((await api.request({action:'list',category:'uz'},false)).code,401);
 assert.equal((await api.request({action:'play',category:'uz',name:datasets.uz[0].name},false)).code,401);
 assert.equal(api.opened,0);
});
test('Actual Express POST entry point: authenticated latest and playback, unauthorized denied',async()=>{
 const app=express();app.use(express.json());const api=mockApi();
 // Stand-in for real existing web-session middleware. Production binding in server.js is asserted separately.
 app.post('/api/serial-media',(req,res,next)=>{if(req.get('Authorization')==='Bearer local-test')req.siteViewer={id:'verified'};next()},api.handler);
 const srv=app.listen(0,'127.0.0.1');await new Promise((resolve,reject)=>srv.once('listening',resolve).once('error',reject));
 try{
  const url='http://127.0.0.1:'+srv.address().port+'/api/serial-media';
  const post=(body,auth=true)=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer local-test'}:{})},body:JSON.stringify(body)});
  assert.equal((await post({action:'latest'},false)).status,401);
  const latest=await post({action:'latest'});assert.equal(latest.status,200);assert.ok((await latest.json()).items.length);
  const signed=await post({action:'play',category:'uz',name:datasets.uz[0].name});assert.equal(signed.status,200);assert.equal((await signed.json()).url,'https://media.example.test/signed.mp4');
 }finally{srv.close()}
});

test('Real native session middleware allows authenticated latest/translation only, strips initData and keeps OTA scope',async()=>{
 const {createWebSessions}=await import('../api/_lib/web-session.js');
 const user={id:'vibe_1234567890abcdef1234567890abcdef',first_name:'Fixture'};
 const records=new Map(),store={get:async k=>records.get(k)||null,put:async(k,v)=>{if(records.has(k))return false;records.set(k,v);return true},remove:async k=>records.delete(k)};
 const auth=createWebSessions({member:async()=>true,openSessions:async()=>({store}),firebase:{config:()=>({}),identity:async()=>({}),resolve:async()=>user}});
 const req=(action,body,headers={},path='/api/'+action)=>({method:'POST',path,body,params:{action},ip:'127.0.0.1',get:k=>({host:'vibego.uz',...headers})[k],is:k=>k==='application/json'});
 const res=()=>({code:200,body:null,set(){return this},setHeader(k,v){if(k==='Set-Cookie')this.cookie=v},status(n){this.code=n;return this},json(v){this.body=v;return this}});
 try{
  const browser=await auth.handle(req('auth-firebase',{idToken:'fixture'},{origin:'https://vibego.uz'},'/api/site/auth-firebase'),res());
  assert.equal(browser.code,200);const cookie=browser.cookie.split(';')[0],key=browser.body.account.initData;
  const pair=await auth.handle(req('native-pair',{key},{origin:'https://vibego.uz',cookie},'/api/site/native-pair'),res());
  const native=await auth.nativeHandle(req('login',{code:pair.body.code},{},'/api/native/login'),res());assert.equal(native.code,200);
  const token=native.body.token;
  async function access(endpoint,body,t=token){const q=req(endpoint,body,{authorization:'Bearer '+t}),out=res();let continued=false;await auth.middleware(q,out,()=>{continued=true});return {q,out,continued}}
  const latest=await access('serial-media',{action:'latest',initData:'forged'});
  assert.equal(latest.continued,true);assert.equal(latest.q.siteViewer.id,user.id);assert.equal(latest.q.body.initData,undefined);
  assert.equal((await access('serial-media',{action:'upload'})).out.code,403);
  const translate=await access('site-translate',{text:'Hello',from:'en',to:'uz',initData:'forged',siteViewer:{id:'other'}});
  assert.equal(translate.continued,true);assert.equal(translate.q.siteViewer.id,user.id);assert.equal(translate.q.body.initData,undefined);
  assert.equal((await access('site-translate',{text:'x'},'X'.repeat(43))).out.code,401);
  assert.equal((await access('ai',{message:'hello'})).out.code,403);
  const oldPrompt={messages:[{role:'user',content:'Quyidagi matnni O‘zbek tilidan Rus tiliga tarjima qil. Faqat tarjimani qaytar:\n\nsalom'}],initData:'forged'};
  const old=await access('ai',oldPrompt);
  assert.equal(old.continued,true);assert.equal(old.q.siteNative,true);assert.equal(old.q.siteViewer.id,user.id);
  assert.deepEqual(old.q.vibeLegacyTranslation,{text:'salom',from:'uz',to:'ru'});
  assert.equal(old.q.body.initData,undefined);
  assert.equal((await access('ai',{messages:[{role:'user',content:'hello'}],vibeLegacyTranslation:{text:'hello',from:'en',to:'uz'}})).out.code,403);
  assert.equal((await access('ai',oldPrompt,'X'.repeat(43))).out.code,401);

  assert.equal((await access('admin',{action:'list'})).out.code,403);
  await auth.nativeHandle(req('logout',{}, {authorization:'Bearer '+token},'/api/native/logout'),res());
  assert.equal((await access('serial-media',{action:'latest'})).out.code,401);
  assert.equal((await access('site-translate',{text:'x'})).out.code,401);
 }finally{auth.close()}
});
