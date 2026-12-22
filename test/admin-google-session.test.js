import test from 'node:test';
import assert from 'node:assert/strict';
import {createAdminGoogleSession} from '../api/_lib/admin-google-session.js';
import {createFirebaseAuth} from '../api/_lib/web-firebase.js';
const addr='owner@example.net', projectId='vibe-test', token='aa.bb.cc';
function fixture(){
 let time=2e12, allow=addr, saved;
 const now=()=>time;
 const verified={aud:projectId,iss:'https://securetoken.google.com/'+projectId,sub:'registered-subject',exp:time/1000+3600,auth_time:time/1000,email_verified:true,email:addr,firebase:{sign_in_provider:'google.com',identities:{'google.com':['1234']}}};
 let claims=verified;
 const firebase=createFirebaseAuth({config:()=>({projectId}),verify:async()=>claims,now});
 const store={get:async()=>saved,put:async(k,v)=>{saved=v;return true}};
 const admin=createAdminGoogleSession({open:async()=>({store}),firebase,owner:'8728511614',ownerEmail:()=>allow,now});
 const res=()=>({code:200,headers:{},set(k,v){this.headers[k]=v;return this;},status(c){this.code=c;return this;},json(v){this.body=v;return this;}});
 const start=async(body={idToken:token})=>{const out=res();await admin.start({body,socket:{}},out);return out};
 const account=cookie=>admin.account({get:k=>k==='cookie'?cookie:''});
 return {admin,start,account,verified,claims:v=>claims=v,saved:()=>saved,advance:t=>time+=t,allow:v=>allow=v};
}
test('only verified, fresh, same-project Google owner is accepted; input ID/email cannot elevate',async()=>{
 const f=fixture();
 for(const opt of [{email:'other@example.net'},{email_verified:false},{auth_time:0},{aud:'different-project'},{firebase:{sign_in_provider:'password'}}]){
   f.claims({...f.verified,...opt});
   const rejected=await f.start({idToken:token,email:addr,id:'8728511614'});
   assert.ok([401,403].includes(rejected.code));assert.equal(rejected.headers['Set-Cookie'],undefined);
 }
 f.claims(f.verified);
 const out=await f.start();
 assert.equal(out.code,200);
 const cookie=out.headers['Set-Cookie'];
 assert.match(cookie,/Path=\/admin-app\/; Secure; HttpOnly; SameSite=Strict; Max-Age=7200/);
 assert.equal(JSON.stringify(out.body).includes(addr),false);
 assert.equal(JSON.stringify(f.saved()).includes(addr),false);
 assert.equal((await f.account(cookie))?.initDataUnsafe?.user?.id,'8728511614');
 assert.equal(await f.account('vibe_web=consumer'),null);
 f.advance(7200000);
 assert.equal(await f.account(cookie),null);
});
test('removing the server allowlist disables verification and invalidates previous admin sessions',async()=>{
 const f=fixture(), out=await f.start();
 f.allow('');
 assert.equal(f.admin.config(),null);
 assert.equal((await f.start()).code,503);
 assert.equal(await f.account(out.headers['Set-Cookie']),null);
});
