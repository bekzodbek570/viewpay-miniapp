import test from 'node:test';
import assert from 'node:assert/strict';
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
