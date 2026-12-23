import test from 'node:test';
import assert from 'node:assert/strict';
import {createFirebaseAuth} from '../api/_lib/web-firebase.js';
test('native Google identity uses audience, fresh verified claims, nonce, and same Google subject as browser',async t=>{const key='VIBE_AUTH_GOOGLE_WEB_CLIENT_ID',old=process.env[key],aud='123-test.apps.googleusercontent.com',nonce='a'.repeat(64),now=1700000000000;process.env[key]=aud;t.after(()=>old===undefined?delete process.env[key]:process.env[key]=old);
 const time=Math.floor(now/1000);let claims={aud,iss:'https://accounts.google.com',nonce,sub:'12345',email:'owner@example.test',email_verified:true,iat:time-2,exp:time+300,given_name:'Test',family_name:'Owner'};
 const auth=createFirebaseAuth({config:()=>({projectId:'test-app'}),now:()=>now,verifyGoogle:async(token,audience)=>{assert.equal(audience,aud);return claims;},verify:async()=>({aud:'test-app',iss:'https://securetoken.google.com/test-app',sub:'firebase-uid',exp:time+300,auth_time:time-2,email_verified:true,email:'owner@example.test',given_name:'Test',family_name:'Owner',firebase:{sign_in_provider:'google.com',identities:{'google.com':['12345']}}})});
 const native=await auth.nativeIdentity('a.b.c',nonce),web=await auth.identity('a.b.c');assert.equal(native.path,web.path);assert.equal(native.user.id,web.user.id);assert.equal(native.user.first_name,'Test');
 for(const invalid of [{nonce:'b'.repeat(64)},{aud:'wrong'},{email_verified:false},{iat:time-301},{exp:time-1},{iss:'https://other.invalid'}]){let original=claims;claims={...claims,...invalid};await assert.rejects(auth.nativeIdentity('a.b.c',nonce));claims=original;}
 delete process.env[key];await assert.rejects(auth.nativeIdentity('a.b.c',nonce));});
