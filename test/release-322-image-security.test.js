import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {safeJpegData,ImageRejected} from '../api/_lib/safe-jpeg.js';
import dating,{datingRestBase} from '../api/dating.js';
import proxy from '../api/profile-photo.js';
import {createSitePreferences} from '../api/_lib/site-preferences.js';
const uri=bytes=>'data:image/jpeg;base64,'+bytes.toString('base64');
const image=async(w=32,h=32)=>sharp({create:{width:w,height:h,channels:3,background:'#123456'}}).jpeg().toBuffer();
const reply=()=>({code:200,setHeader(){},status(n){this.code=n;return this},json(o){this.body=o;return this},end(){return this}});
test('valid JPEG fully decodes; JPEG with bad MIME, magic, dimensions, truncated or fake scan fails',async()=>{
 const sample=await image();
 const canonical=await safeJpegData(uri(sample));
 assert.match(canonical,/^data:image\/jpeg;base64,/);
 assert.equal((await sharp(Buffer.from(canonical.split(',')[1],'base64')).metadata()).width,32);
 const big=await image(1081,20), placeholder=Buffer.concat([Buffer.from([255,216,255]),Buffer.alloc(300),Buffer.from([255,217])]);
 const truncated=Buffer.concat([sample.subarray(0,sample.length-40),Buffer.from([255,217])]);
 for(const bad of [null,'',uri(placeholder),uri(big),uri(truncated),uri(sample)+' ',uri(sample).replace('jpeg','png'),uri(Buffer.alloc(200)),uri(sample)+'AAAA',uri(Buffer.alloc(200000))])
    await assert.rejects(()=>safeJpegData(bad),ImageRejected);
 assert.equal(datingRestBase('http://vibe.example'),null);
});
test('private avatar is bound to actor, sanitized decoded JPEG, invalid inputs never overwrite',async()=>{
 const data=new Map([['members/1',{birthDate:'1990-01-01'}],['members/2',{birthDate:'1990-01-01'}]]);
 const writes=[];const store={async get(k){return data.get(k)||null},async put(k,v){writes.push(k);data.set(k,v);return true}};
 const h=createSitePreferences(async()=>({store}));
 const send=async(id,body)=>{const r=reply();await h({siteViewer:{id},siteActive:()=>true,body},r);return r};
 assert.equal((await send(1,{action:'save',userId:2,patch:{photo:uri(Buffer.from([255,216,255,217]))}})).code,400);
 assert.equal((await send(1,{action:'save',userId:2,patch:{first:'<svg onload=alert(1)>'}})).code,400);
 assert.deepEqual(writes,[]);
 assert.equal((await send(1,{action:'save',userId:2,patch:{photo:uri(await image())}})).code,200);
 assert.deepEqual(writes,['website/preferences/1']);
 assert.deepEqual((await send(2,{action:'get',userId:1})).body.settings,{});
 assert.match((await send(1,{action:'get'})).body.settings.photo,/^data:image\/jpeg;base64,/);
});
test('dating rejects malformed photo before write, third-party profile/role ID ignored, unrelated chat denied',async()=>{
 const keys=['TELEGRAM_BOT_TOKEN','SUPABASE_URL','SUPABASE_SECRET_KEY','SUPABASE_SERVICE_KEY','SUPABASE_SERVICE_ROLE_KEY'];
 const saved=keys.map(k=>[k,process.env[k]]),oldFetch=globalThis.fetch;
 try{
  process.env.TELEGRAM_BOT_TOKEN='test-only-placeholder';process.env.SUPABASE_URL='https://vibe.example';process.env.SUPABASE_SERVICE_KEY='test-only-placeholder';delete process.env.SUPABASE_SECRET_KEY;delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  let writes=0,record=null,reads=[];
  globalThis.fetch=async(url,opts)=>{
   const u=new URL(url);assert.equal(u.hostname,'vibe.example');reads.push(u.pathname);
   if(u.pathname.endsWith('/dating_profiles')){
     if(opts.method==='POST'){writes++;record=JSON.parse(opts.body);return new Response(JSON.stringify([record]));}
     assert.equal(u.searchParams.get('telegram_id'),'eq.1234');
     return new Response(JSON.stringify(record?[record]:[]));
   }
   if(u.pathname.endsWith('/dating_matches')){assert.equal(u.searchParams.get('id'),'eq.foreign-match');return new Response(JSON.stringify([{id:'foreign-match',user_one:'2222',user_two:'3333'}]));}
   assert.fail('No message read or external provider allowed for foreign match');
  };
  const send=async(body)=>{const r=reply();await dating({method:'POST',body,siteNative:true,siteViewer:{id:'1234'},siteActive:()=>true},r);return r};
  const adult=new Date().getUTCFullYear()-25+'-01-01',base={display_name:'Test',age:25,gender:'male',city:'Toshkent',looking_for:'women',birth_date:adult,profile_for:'self',owner_consent:true};
  for(const photo_url of ['https://foreign.example/a.jpg','data:image/svg+xml;base64,PHN2Zz4=',uri(Buffer.from([255,216,255,217])),uri(await image(1081,5))])
      assert.equal((await send({action:'profile',profile:{...base,photo_url}})).code,400);
  assert.equal(writes,0);
  assert.equal((await send({action:'profile',profile:{...base,telegram_id:'2222',is_admin:true,is_premium:true,photo_url:uri(await image())}})).code,200);
  assert.equal(writes,1);assert.equal(record.telegram_id,'1234');assert.equal(Object.hasOwn(record,'is_admin'),false);assert.equal(Object.hasOwn(record,'is_premium'),false);
  assert.equal((await send({action:'chat',match_id:'foreign-match',message:'attempt'})).code,403);
  assert.ok(!reads.some(p=>p.endsWith('/dating_messages')));
 }finally{globalThis.fetch=oldFetch;for(const [k,v] of saved){if(v===undefined)delete process.env[k];else process.env[k]=v}}
});
test('legacy numeric avatar proxy rejects unauthenticated and distinct owner without upstream call',async()=>{
 const prev=globalThis.fetch;globalThis.fetch=()=>assert.fail('No external network');
 try{
  for(const req of [{method:'GET',query:{user_id:'12345'}},{method:'GET',query:{user_id:'12345'},siteViewer:{id:'12346'},siteActive:()=>true}]){
   const r=reply();await proxy(req,r);assert.equal(r.code,403);
  }
 }finally{globalThis.fetch=prev}
});

test('dating public DTO strips private identifiers and photos until match; owner DTO excludes arbitrary columns',async()=>{
 const {publicDatingDTO,ownDatingDTO}=await import('../api/dating.js');
 const photo=uri(await image());
 const synthetic={telegram_id:'private-id',telegram_username:'private-user',birth_date:'2000-01-01',phone:'+000000',email:'secret@example.test',admin_password:'password',display_name:'Test',age:25,photo_url:photo,city:'Test City',bio:'Public',is_premium:false};
 const prefs={extra:{share_public:true,last_name:'Secret surname',birth_district:'Secret district',nationality:'Uzbek'},settings:{showOnline:false,showLastSeen:false}};
 const unmatched=publicDatingDTO(synthetic,{profileKey:'opaque',prefs});
 const matched=publicDatingDTO(synthetic,{profileKey:'opaque',matchedId:'synthetic-match',prefs});
 assert.equal(unmatched.photo_url,'');assert.equal(unmatched.photo_unlocked,false);assert.equal(unmatched.has_photo,true);
 assert.equal(matched.photo_url,photo);assert.equal(matched.match_id,'synthetic-match');
 const outputs=JSON.stringify([matched,unmatched]);
 for(const forbidden of ['private-id','private-user','birth_date','phone','email','password','Secret surname','Secret district'])assert.ok(!outputs.includes(forbidden),forbidden);
 const own=ownDatingDTO(synthetic);assert.equal(own.birth_date,'2000-01-01');assert.equal(own.phone,undefined);assert.equal(own.telegram_id,undefined);
 assert.equal(publicDatingDTO({...synthetic,photo_url:'data:image/svg+xml;base64,PHN2Zz4='},{profileKey:'opaque',matchedId:'match'}).photo_url,'');
});
test('actual legacy dating escape routine protects HTML attribute and text; message renderer uses textContent',async()=>{
 const {readFile}=await import('node:fs/promises'),{runInNewContext}=await import('node:vm');
 const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
 const fn=html.match(/^function datingEscape\(v\)\{.*\}$/m)?.[0];
 assert.ok(fn);
 const escape=runInNewContext(fn+';datingEscape');
 const attack='"><img src=x onerror=alert(1)>&\'';
 const escaped=escape(attack);
 assert.equal(escaped,'&quot;&gt;&lt;img src=x onerror=alert(1)&gt;&amp;&#39;');
 assert.match(html,/line\.textContent=m\.message/);
 const feed=await readFile(new URL('../web/feed.js',import.meta.url),'utf8');
 assert.match(feed,/el\.textContent=text/);
});

test('actual discovery endpoint only reveals image on actor-owned match, even if unrelated row returned',async()=>{
 const {datingPreferences}=await import('../api/_lib/dating-preferences.js');
 const oldGet=datingPreferences.get,oldFetch=globalThis.fetch;
 const keys=['TELEGRAM_BOT_TOKEN','SUPABASE_URL','SUPABASE_SECRET_KEY','SUPABASE_SERVICE_KEY','SUPABASE_SERVICE_ROLE_KEY'];
 const env=keys.map(k=>[k,process.env[k]]);
 try{
  process.env.TELEGRAM_BOT_TOKEN='test-only';process.env.SUPABASE_URL='https://vibe.example';process.env.SUPABASE_SERVICE_KEY='test-only';delete process.env.SUPABASE_SECRET_KEY;delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  datingPreferences.get=async()=>({blocked:[],saved:[],extra:{},settings:{showOnline:false,showLastSeen:false}});
  const photo=uri(await image()),profile=id=>({telegram_id:id,telegram_username:'PRIVATE_'+id,phone:'SECRET',birth_date:'2000-01-01',display_name:'Person '+id,age:25,gender:'female',looking_for:'men',photo_url:photo});
  globalThis.fetch=async(url)=>{
   const u=new URL(url);assert.equal(u.hostname,'vibe.example');
   if(u.pathname.endsWith('/dating_profiles')&&u.searchParams.get('telegram_id')==='eq.1234')return new Response(JSON.stringify([{telegram_id:'1234',age:25,gender:'male',looking_for:'women'}]));
   if(u.pathname.endsWith('/dating_profiles'))return new Response(JSON.stringify([profile('2222'),profile('3333'),profile('4444')]));
   if(u.pathname.endsWith('/dating_matches')){
     assert.match(u.searchParams.get('or'),/1234/);
     return new Response(JSON.stringify([{id:'own',user_one:'1234',user_two:'2222'},{id:'unrelated',user_one:'3333',user_two:'9999'}]));
   }
   assert.fail('unexpected database path');
  };
  const r=reply();await dating({method:'POST',body:{action:'discover',telegram_id:'9999'},siteNative:true,siteViewer:{id:'1234'},siteActive:()=>true},r);
  assert.equal(r.code,200);
  assert.deepEqual(r.body.profiles.map(p=>[p.display_name,p.photo_url,p.matched]),[['Person 2222',photo,true],['Person 3333','',false],['Person 4444','',false]]);
  assert.ok(!JSON.stringify(r.body).includes('PRIVATE_'));assert.ok(!JSON.stringify(r.body).includes('SECRET'));
 }finally{
  datingPreferences.get=oldGet;globalThis.fetch=oldFetch;
  for(const [k,v] of env){if(v===undefined)delete process.env[k];else process.env[k]=v}
 }
});
