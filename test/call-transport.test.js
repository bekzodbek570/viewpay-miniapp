import test from 'node:test';
import assert from 'node:assert/strict';
import {callMediaConstraints,tuneCallSenders,candidateMatchesDescription} from '../web/direct-rtc.js';
import {createTurnIceProvider} from '../api/_lib/call-turn.js';
test('call defaults enable echo cancellation/noise suppression and bound video while allowing network adaptation',async()=>{
 const video=callMediaConstraints('video');
 assert.equal(video.audio.echoCancellation,true);assert.equal(video.audio.noiseSuppression,true);
 assert.equal(video.video.height.ideal,720);assert.equal(video.video.frameRate.max,30);
 assert.equal(callMediaConstraints('audio').video,false);
 const sent=[];
 const sender=kind=>({track:{kind},getParameters:()=>({encodings:[{}]}),setParameters:async p=>sent.push(p)});
 await tuneCallSenders({getSenders:()=>[sender('video'),sender('audio'),{track:{kind:'video'},getParameters:()=>({encodings:[{}]}),setParameters:async()=>{throw Error('unsupported')}}]});
 assert.equal(sent[0].encodings[0].maxBitrate,1200000);
 assert.equal(sent[0].degradationPreference,'maintain-framerate');
 assert.equal(sent[1].encodings[0].maxBitrate,48000);
});
test('old network ICE candidate is ignored, matching generation accepted',()=>{
 const d={sdp:'v=0\r\na=ice-ufrag:newnetwork\r\n'};
 assert.equal(candidateMatchesDescription({usernameFragment:'old'},d),false);
 assert.equal(candidateMatchesDescription({usernameFragment:'newnetwork'},d),true);
 assert.equal(candidateMatchesDescription({},d),true);
 assert.equal(candidateMatchesDescription({},null),false);
});
test('TURN disabled or absent never calls external provider; only supported relay URLs and ephemeral credentials exposed',async()=>{
 let calls=0;
 const env={VIBE_TURN_KEY_ID:'abc0123456789012',VIBE_TURN_KEY_SECRET:'SecretToken00000001'};
 const fetcher=async(url,opts)=>{
  calls++;assert.match(url,/^https:\/\/rtc\.live\.cloudflare\.com\/v1\/turn\/keys\//);assert.equal(JSON.parse(opts.body).ttl,3600);
  assert.equal(opts.headers.Authorization,'Bearer '+env.VIBE_TURN_KEY_SECRET);
  return Response.json({iceServers:[{urls:['stun:stun.cloudflare.com:3478','turn:turn.cloudflare.com:3478?transport=udp','turn:evil.example:3478'],username:'temporary',credential:'ephemeral',secret:env.VIBE_TURN_KEY_SECRET}]});
 };
 const get=createTurnIceProvider({env,fetcher,now:()=>1700000000000});
 assert.deepEqual(await get(),[]);assert.equal(calls,0);
 env.VIBE_TURN_ENABLED='true';
 const result=await get();assert.equal(calls,1);assert.deepEqual(result,[{urls:['stun:stun.cloudflare.com:3478','turn:turn.cloudflare.com:3478?transport=udp'],username:'temporary',credential:'ephemeral'}]);
 assert.ok(!JSON.stringify(result).includes(env.VIBE_TURN_KEY_SECRET));
 for(let i=0;i<59;i++)await get();assert.equal(calls,60);assert.deepEqual(await get(),[]);assert.equal(calls,60);
});
test('TURN outage leaves STUN and encrypted fallback available',async()=>{
 const get=createTurnIceProvider({env:{VIBE_TURN_ENABLED:'true',VIBE_TURN_KEY_ID:'fakekey9876543210',VIBE_TURN_KEY_SECRET:'fakesecret123456789'},fetcher:async()=>{throw Error('network')}});
 assert.deepEqual(await get(),[]);
});
test('Turnix verifies no-overage free plan, issues short-lived credentials and hides API token',async()=>{
 const token='turnixFakeToken0123456789',env={VIBE_TURN_ENABLED:'true',VIBE_TURN_PROVIDER:'turnix',TURNIX_API_TOKEN:token};
 const seen=[]; let now=1700000000000,plan='FREE';
 const get=createTurnIceProvider({env,now:()=>now,fetcher:async(url,opts)=>{
  seen.push(url);assert.equal(opts.headers.Authorization,'Bearer '+token);
  if(url.endsWith('/usage/current'))return Response.json({current_plan:plan,is_overage_available:false,limit_before_avarage_gb:10,current_period_usage_gb:0});
  assert.equal(url,'https://turnix.io/api/v1/credentials/ice');assert.equal(JSON.parse(opts.body).ttl,3600);
  assert.equal(opts.headers['X-TURN-CLIENT-IP'],undefined);
  return Response.json({iceServers:[{urls:['stun:stun.turnix.io:3478']},{urls:['turn:eu-central.turnix.io:3478?transport=udp','turns:eu-central.turnix.io:443?transport=tcp','turn:evil.example:3478'],username:'temp-user',credential:'temp-password',token}]});
 }});
 const result=await get();
 assert.equal(result.length,2);assert.equal(result[1].urls.length,2);assert.ok(!JSON.stringify(result).includes(token));
 assert.equal(seen.length,2);await get();assert.equal(seen.length,3);
 now+=61000;plan='PAID';assert.deepEqual(await get(),[]);assert.equal(seen.length,4);
});
test('Turnix quota exhausted or provider fails returns no relay',async()=>{
 const env={VIBE_TURN_ENABLED:'true',VIBE_TURN_PROVIDER:'turnix',TURNIX_API_TOKEN:'turnixFakeToken012345'};
 const get=createTurnIceProvider({env,fetcher:async()=>Response.json({current_plan:'FREE',is_overage_available:false,limit_before_avarage_gb:10,current_period_usage_gb:10})});
 assert.deepEqual(await get(),[]);
 const unavailable=createTurnIceProvider({env,fetcher:async(url)=>url.endsWith('usage/current')?Response.json({current_plan:'FREE',is_overage_available:false,limit_before_avarage_gb:10,current_period_usage_gb:0}):new Response('',{status:429})});
 assert.deepEqual(await unavailable(),[]);
});
test('data saver limits camera resolution and sender bitrate without changing regular defaults',async()=>{
 const reduced=callMediaConstraints('video',true);assert.equal(reduced.video.height.ideal,360);assert.equal(reduced.video.frameRate.max,20);
 let sent;await tuneCallSenders({getSenders:()=>[{track:{kind:'video'},getParameters:()=>({encodings:[{}]}),setParameters:async p=>{sent=p}}]},true);
 assert.equal(sent.encodings[0].maxBitrate,350000);assert.equal(sent.encodings[0].maxFramerate,20);
});
