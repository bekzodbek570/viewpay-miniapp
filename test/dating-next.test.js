import test from 'node:test';
import assert from 'node:assert/strict';
import {createDatingPreferences,datingSiteIdentity,normalizeDatingPreferences} from '../api/_lib/dating-preferences.js';
import {readFileSync} from 'node:fs';
const memory=()=>{
 const data=new Map();
 return {data,open:async()=>({store:{async get(k){return data.has(k)?structuredClone(data.get(k)):null},async put(k,v,overwrite){if(!overwrite&&data.has(k))return false;data.set(k,structuredClone(v));return true}}})};
};
test('dating private settings are isolated, validated and durable',async()=>{
 const {open}=memory(),store=createDatingPreferences(open);
 await store.change('123',p=>({...p,settings:{...p.settings,showOnline:false,theme:'dark',unknown:true},saved:['456'],blocked:['789']}));
 assert.deepEqual((await store.get('123')).saved,['456']);
 assert.equal((await store.get('123')).settings.showOnline,false);
 assert.equal((await store.get('123')).settings.unknown,undefined);
 assert.equal((await store.get('456')).settings.showOnline,true);
 assert.deepEqual((await store.get('456')).blocked,[]);
});
test('one free intro is reserved atomically and retry remains idempotent',async()=>{
 const {open}=memory(),store=createDatingPreferences(open);
 const result=await Promise.all([store.claimFree('100','200'),store.claimFree('100','300')]);
 assert.equal(result.filter(Boolean).length,1);
 assert.equal(await store.claimed('100'),true);
 assert.equal(await store.claimed('200'),false);
 assert.equal(await store.claimFree('100',result[0]?'200':'300'),true);
});
test('standalone VibeGo user has reserved negative identity, not a Telegram account',async()=>{
 const {open}=memory(),id='vibe_'+ 'a'.repeat(32);
 const a=await datingSiteIdentity(id,open),b=await datingSiteIdentity(id,open),other=await datingSiteIdentity('vibe_'+'b'.repeat(32),open);
 assert.match(a,/^-\d+$/);assert.equal(a,b);assert.notEqual(a,other);
 assert.equal(await datingSiteIdentity('8728511614',open),null);
});
test('all four sections, sheet layout and independent auth integration exist',()=>{
 const js=readFileSync(new URL('../web/dating-next.js',import.meta.url),'utf8'),css=readFileSync(new URL('../web/dating-next.css',import.meta.url),'utf8'),portal=readFileSync(new URL('../api/_lib/web-portal.js',import.meta.url),'utf8');
 for(const label of ['Katalog','Xabarlar','Saqlangan','Men','Filtr','Bepul yozish','VIP nomzodlar','Profilni tahrirlash'])assert.ok(js.includes(label),label);
 assert.match(css,/vd-sheet-scroll\{flex:1;min-height:0;overflow:auto/);assert.match(css,/grid-template-columns:repeat\(4,1fr\)/);
 assert.ok(portal.includes('/web/dating-next.js'));assert.ok(portal.includes('/web/dating-next.css'));
});
test('private profile extras only visible after explicit consent, surname and exact birthplace stay private',async()=>{
 const {normalizeDatingExtra,publicDatingExtra}=await import('../api/_lib/dating-preferences.js');
 const extra={last_name:'Private surname',birth_district:'Private district',nationality:'Sample',seeking:'Sample',phone:'12345'};
 assert.deepEqual(publicDatingExtra(extra),{});
 const pub=publicDatingExtra({...extra,share_public:true});
 assert.equal(pub.nationality,'Sample');assert.equal(pub.seeking,'Sample');assert.equal(pub.last_name,undefined);assert.equal(pub.birth_district,undefined);assert.equal(pub.phone,undefined);
 assert.equal(normalizeDatingExtra({...extra,share_public:true}).last_name,'Private surname');
});
test('catalog masks unmatched pictures and excludes blocked records',async()=>{
 const {default:handler}=await import('../api/dating.js');
 const {datingPreferences}=await import('../api/_lib/dating-preferences.js');
 const crypto=await import('node:crypto');
 const before=globalThis.fetch,oldGet=datingPreferences.get,env={};
 for(const k of ['TELEGRAM_BOT_TOKEN','SUPABASE_URL','SUPABASE_SECRET_KEY'])env[k]=process.env[k];
 try{
  Object.assign(process.env,{TELEGRAM_BOT_TOKEN:'test-token',SUPABASE_URL:'https://example.test',SUPABASE_SECRET_KEY:'test-secret'});
  const args=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:123})});
  const data=[...args].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+'='+v).join('\n');
  args.set('hash',crypto.createHmac('sha256',crypto.createHmac('sha256','WebAppData').update('test-token').digest()).update(data).digest('hex'));
  datingPreferences.get=async id=>({settings:{showOnline:true,showLastSeen:true},saved:[],blocked:String(id)==='789'?['123']:[],extra:{share_public:false}});
  globalThis.fetch=async (url)=>{
    const u=new URL(url),q=u.searchParams;
    if(u.pathname.endsWith('/dating_matches'))return Response.json([]);
    if(q.get('telegram_id')==='eq.123')return Response.json([{telegram_id:'123',gender:'male',looking_for:'women'}]);
    return Response.json([{telegram_id:'456',display_name:'Test',age:30,gender:'female',city:'Namangan',looking_for:'men',photo_url:'https://example.test/private.jpg'},{telegram_id:'789',display_name:'Blocked',age:30,gender:'female',looking_for:'men',photo_url:'https://example.test/private2.jpg'}]);
  };
  const res={setHeader(){},status(code){this.code=code;return this;},json(body){this.body=body;return this;}};
  await handler({method:'POST',body:{initData:args.toString(),action:'discover'}},res);
  assert.equal(res.code,200);assert.equal(res.body.profiles.length,1);const p=res.body.profiles[0];
  assert.equal(p.photo_url,'');assert.equal(p.photo_unlocked,false);assert.equal(p.telegram_id,undefined);assert.match(p.profile_key,/^v2\./);assert.ok(!JSON.stringify(res.body).includes('private.jpg'));
 }finally{globalThis.fetch=before;datingPreferences.get=oldGet;for(const [k,v] of Object.entries(env))v===undefined?delete process.env[k]:process.env[k]=v;}
});
