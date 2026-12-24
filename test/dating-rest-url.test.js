import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import handler,{datingRestBase} from '../api/dating.js';

test('normalizes both project URLs and REST URLs',()=>{
 for(const value of ['https://vibe.example','https://vibe.example/',' https://vibe.example/rest/v1/ ','https://vibe.example/rest/v1/rest/v1']){
   assert.equal(datingRestBase(value),'https://vibe.example/rest/v1');
 }
 assert.equal(datingRestBase('https://user@vibe.example'),null);
});
test('owner admin_list uses normalized read-only endpoint and service-key fallback',async()=>{
 const keys=['TELEGRAM_BOT_TOKEN','SUPABASE_URL','SUPABASE_SECRET_KEY','SUPABASE_SERVICE_KEY','SUPABASE_SERVICE_ROLE_KEY'];
 const saved=keys.map(k=>[k,process.env[k]]),before=globalThis.fetch;
 try{
   process.env.TELEGRAM_BOT_TOKEN='test-token';
   process.env.SUPABASE_URL='https://vibe.example/rest/v1/';
   delete process.env.SUPABASE_SECRET_KEY;delete process.env.SUPABASE_SERVICE_ROLE_KEY;
   process.env.SUPABASE_SERVICE_KEY='legacy-service-placeholder';
   let requests=0;
   globalThis.fetch=async (url,options)=>{
     requests++;
     assert.equal(new URL(url).pathname,'/rest/v1/dating_profiles');
     assert.equal(options.method,'GET');
     assert.equal(options.headers.apikey,'legacy-service-placeholder');
     return new Response('[]',{status:200});
   };
   const reply=()=>({code:null,setHeader(){},status(code){this.code=code;return this;},json(body){this.body=body;return this;}});
   let out=reply();
   await handler({method:'POST',body:{action:'admin_list'}},out);
   assert.equal(out.code,401);assert.equal(requests,0);
   out=reply();
   await handler({method:'POST',body:{action:'admin_list'},vibeAdminAppUser:{id:'8728511614'}},out);
   assert.equal(out.code,200);assert.deepEqual(out.body,{success:true,profiles:[]});assert.equal(requests,1);
 }finally{
   globalThis.fetch=before;
   for(const [k,v] of saved){if(v===undefined)delete process.env[k];else process.env[k]=v;}
 }
});
test('native dating validates adult consent, rejects admin override and uses the paired account identity',async()=>{
 const keys=['TELEGRAM_BOT_TOKEN','SUPABASE_URL','SUPABASE_SECRET_KEY','SUPABASE_SERVICE_KEY','SUPABASE_SERVICE_ROLE_KEY'];
 const saved=keys.map(k=>[k,process.env[k]]),before=globalThis.fetch;
 try{
  process.env.TELEGRAM_BOT_TOKEN='test-token';process.env.SUPABASE_URL='https://vibe.example';process.env.SUPABASE_SERVICE_KEY='test';delete process.env.SUPABASE_SECRET_KEY;
  let writes=0,records=[];
  globalThis.fetch=async (url,opts)=>{
   const u=new URL(url);assert.equal(u.pathname,'/rest/v1/dating_profiles');
   if(opts.method==='POST'){writes++;const body=JSON.parse(opts.body);assert.equal(body.telegram_id,'1234');records=[body];return new Response(JSON.stringify(records),{status:200});}
   assert.equal(opts.method,'GET');assert.equal(u.searchParams.get('telegram_id'),'eq.1234');return new Response(JSON.stringify(records),{status:200});
  };
  const exec=async body=>{const out={code:200,setHeader(){},status(n){this.code=n;return this;},json(x){this.body=x;return this}};await handler({method:'POST',body,siteNative:true,siteViewer:{id:'1234'},siteActive:()=>true},out);return out;};
  assert.equal((await exec({action:'own_profile',admin_action:'admin_list'})).code,403);
  assert.equal((await exec({action:'discover'})).code,403);
  const now=new Date(),adult=now.getUTCFullYear()-25+'-01-01',minor=now.getUTCFullYear()-15+'-01-01';
  const photo_url='data:image/jpeg;base64,'+(await sharp({create:{width:32,height:32,channels:3,background:'#112233'}}).jpeg().toBuffer()).toString('base64');
  const base={display_name:'Test',age:25,gender:'male',city:'Toshkent',looking_for:'women',birth_date:adult,profile_for:'self',owner_consent:true,photo_url};
  assert.equal((await exec({action:'profile',profile:{...base,birth_date:minor,age:15}})).code,403);
  assert.equal((await exec({action:'profile',profile:{...base,birth_date:'not-a-date'}})).code,400);
  assert.equal((await exec({action:'profile',profile:{...base,owner_consent:false}})).code,403);
  assert.equal(writes,0);
  assert.equal((await exec({action:'profile',profile:base})).code,200);assert.equal(writes,1);
 }finally{globalThis.fetch=before;for(const [k,v] of saved){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
});
