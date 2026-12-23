import test from 'node:test';
import assert from 'node:assert/strict';
import {createPasskeys,passkeyOrigin} from '../api/_lib/web-identity.js';
import {createWebSessions} from '../api/_lib/web-session.js';
import {createProfileHandler} from '../api/profile.js';

const origin='https://vibego.uz';
const user={id:'vibe_0123456789abcdef0123456789abcdef',first_name:'Test',last_name:'User'};
function fixture(t){
  const flow='a'.repeat(43),identity={
    begin:async({register,site})=>{assert.equal(register,true);assert.equal(site.rpID,'vibego.uz');return {flow,options:{challenge:'test'}}},
    finish:async({flow:id,response,binding})=>{assert.equal(id,flow);assert.equal(binding,'');assert.equal(response.id,'proof');return user},
  };
  const records=new Map(),store={get:async k=>records.get(k)||null,put:async(k,v)=>{records.set(k,v);return true},remove:async k=>records.delete(k)};
  const auth=createWebSessions({openSessions:async()=>({store}),member:async()=>{throw Error('Telegram not required')},passkeys:identity});t.after(auth.close);
  function req(body,cookie='',requestOrigin=origin,path='/api/site/passkey-register'){
    const headers={host:'vibego.uz',origin:requestOrigin,cookie,'sec-fetch-site':'same-origin'};
    return {method:'POST',path,body,params:{action:path.split('/').pop()},get:k=>headers[k],is:()=>true};
  }
  function response(){return {code:200,headers:{},setHeader(k,v){this.headers[k]=v},set(k,v){this.headers[k]=v;return this},status(c){this.code=c;return this},json(v){this.value=v;return this},sendStatus(c){this.code=c;return this}}}
  async function send(action,body={},cookie='',requestOrigin=origin){const r=response();await auth.handle(req(body,cookie,requestOrigin,'/api/site/'+action),r);return r}
  async function access(endpoint,initData,cookie){const q=req({initData},cookie,origin,'/api/'+endpoint),r=response();let allowed=false;await auth.middleware(q,r,()=>allowed=true);return {q,r,allowed}}
  return {send,access,flow};
}
test('Standalone registration is independent of Telegram, but cannot use Telegram-only APIs',async t=>{
  const {send,access,flow}=fixture(t);
  assert.equal((await send('passkey-register',{},'', 'https://other.example')).code,403);
  const begin=await send('passkey-register');assert.equal(begin.code,200);assert.match(begin.headers['Set-Cookie'],/HttpOnly; SameSite=Strict/);
  assert.equal((await send('passkey-finish',{flow,response:{id:'proof'}})).code,401);
  const done=await send('passkey-finish',{flow,response:{id:'proof'}},begin.headers['Set-Cookie'].split(';')[0]);
  assert.equal(done.code,200);assert.equal(done.value.account.standalone,true);assert.equal(done.value.account.initDataUnsafe.user.id,user.id);
  const cookie=done.headers['Set-Cookie'].split(';')[0],key=done.value.account.initData;
  for(const endpoint of ['serial-media','profile','me','vibe-chat','site-feed','site-preferences','site-premium','life','school','stories','site-live','site-live-push','dating']){
    const check=await access(endpoint,key,cookie);assert.ok(check.allowed,endpoint);assert.deepEqual(check.q.siteViewer,user);assert.equal(check.q.body.initData,undefined);
  }
  for(const endpoint of ['ai','media-promos'])assert.equal((await access(endpoint,key,cookie)).r.code,403);
  assert.equal((await access('vibe-chat',key,'')).r.code,401);
  assert.equal((await access('dating',key,'')).r.code,401);assert.equal((await access('dating','site:forged',cookie)).r.code,401);
  assert.equal((await access('stories',key,'')).r.code,401);assert.equal((await access('site-live',key,'')).r.code,401);assert.equal((await access('site-live-push',key,'')).r.code,401);
  assert.equal((await access('stories','site:forged',cookie)).r.code,401);assert.equal((await access('site-live','site:forged',cookie)).r.code,401);assert.equal((await access('site-live-push','site:forged',cookie)).r.code,401);
  assert.equal((await send('logout',{key},cookie)).code,200);assert.equal((await access('vibe-chat',key,cookie)).r.code,401);assert.equal((await access('stories',key,cookie)).r.code,401);assert.equal((await access('site-live',key,cookie)).r.code,401);
});
test('Real passkey challenge is discoverable, user-verified and rejects unbound or replayed proofs',async()=>{
  const store={get:async()=>null,put:async()=>true};
  const passkeys=createPasskeys({open:async()=>({store})});
  const site={rpID:'vibego.uz',origin};
  const registration=await passkeys.begin({register:true,binding:'',site});
  assert.equal(registration.options.authenticatorSelection.residentKey,'required');assert.equal(registration.options.authenticatorSelection.userVerification,'required');
  assert.equal(registration.options.rp.id,'vibego.uz');
  await assert.rejects(()=>passkeys.finish({flow:registration.flow,response:{id:'b'.repeat(43)},binding:'wrong',site}));
  await assert.rejects(()=>passkeys.finish({flow:registration.flow,response:{id:'b'.repeat(43)},binding:'',site}));
  const login=await passkeys.begin({register:false,binding:'',site});assert.equal(login.options.userVerification,'required');
  await assert.rejects(()=>passkeys.finish({flow:login.flow,response:{id:'b'.repeat(43)},binding:'',site}));
  assert.equal(passkeyOrigin({get:key=>key==='host'?'evil.example':'https://evil.example'}),null);
});
test('Standalone account profile stays in its own private namespace and never updates Telegram directory',async()=>{
  const records=new Map(),legacy=new Proxy({}, {get(){throw Error('Telegram directory forbidden')}});
  const store={get:async k=>records.get(k)||null,put:async(k,v)=>{records.set(k,v);return true},remove:async k=>records.delete(k)};
  const handler=createProfileHandler({open:async()=>({store,legacy}),verify:()=>{throw Error('Telegram not needed')},now:()=>Date.UTC(2026,11,21)});
  function response(){return {code:200,setHeader(){},status(c){this.code=c;return this},json(v){this.value=v;return this}}}
  const req={method:'POST',siteViewer:user,siteActive:()=>true,body:{action:'save',first:'Test',last:'User',birthDate:'1999-01-01'}};
  let res=response();await handler(req,res);assert.equal(res.code,200);assert.equal(res.value.registered,true);assert.equal(res.value.birthDate,undefined);assert.ok(records.has('members/'+user.id));
  res=response();await handler({...req,body:{action:'get'}},res);assert.equal(res.value.id,user.id);assert.equal(res.value.first,'Test');
  res=response();await handler({...req,body:{action:'remove'}},res);assert.equal(res.value.ok,true);assert.equal(records.size,0);
});
