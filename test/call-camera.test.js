import test from 'node:test';
import assert from 'node:assert/strict';
import {rotateVideoTrack} from '../web/direct-rtc.js';

function track(facing,enabled=true){
  return {kind:'video',enabled,readyState:'live',getSettings:()=>({facingMode:facing}),stop(){this.readyState='ended'}};
}
function fixture({relay=false,enabled=true}={}){
  const front=track('user',enabled),audio={kind:'audio',enabled:true,stop(){throw Error('Microphone must not stop')}},tracks=[audio,front];
  const stream={getVideoTracks:()=>tracks.filter(t=>t.kind==='video'),getTracks:()=>tracks.slice(),removeTrack:t=>tracks.splice(tracks.indexOf(t),1),addTrack:t=>tracks.push(t)};
  const changes=[],sender={track:front,async replaceTrack(t){changes.push(t);this.track=t}};
  const call={stream,facing:'user',relaying:relay,pc:{signalingState:'stable',getSenders:()=>[sender]}};
  return {call,front,audio,changes,tracks};
}
function capture(trackValue,checks){
  return async options=>{checks.push(options);return {getVideoTracks:()=>[trackValue],getTracks:()=>[trackValue]}};
}
test('Camera switch replaces the sender, keeps microphone and camera mute unchanged',async()=>{
  const {call,front,audio,changes,tracks}=fixture({enabled:false});
  const back=track('environment'),checks=[];
  assert.equal(await rotateVideoTrack(call,capture(back,checks)),true);
  assert.deepEqual(checks,[{audio:false,video:{facingMode:{exact:'environment'}}}]);
  assert.equal(call.facing,'environment');assert.equal(front.readyState,'ended');
  assert.equal(back.enabled,false);assert.deepEqual(tracks,[audio,back]);assert.deepEqual(changes,[back]);
  const newFront=track('user');await rotateVideoTrack(call,capture(newFront,checks));
  assert.equal(call.facing,'user');assert.equal(newFront.enabled,false);
  assert.deepEqual(checks[1],{audio:false,video:{facingMode:{exact:'user'}}});
});
test('Encrypted relay sees the new camera in the original MediaStream and leaves audio alone',async()=>{
  const {call,audio,tracks,changes}=fixture({relay:true}),stream=call.stream,back=track('environment');
  assert.equal(await rotateVideoTrack(call,capture(back,[])),true);
  assert.strictEqual(call.stream,stream);assert.deepEqual(tracks,[audio,back]);assert.deepEqual(changes,[]);
});
test('Single camera hardware can release front camera and retry rear camera',async()=>{
  const {call,front}=fixture(),back=track('environment');let attempt=0;
  await rotateVideoTrack(call,async options=>{
    assert.equal(options.audio,false);assert.equal(options.video.facingMode.exact,'environment');
    if(++attempt===1)throw Object.assign(Error('busy'),{name:'NotReadableError'});
    assert.equal(front.readyState,'ended');return {getVideoTracks:()=>[back],getTracks:()=>[back]};
  });
  assert.equal(attempt,2);assert.equal(call.facing,'environment');assert.equal(call.stream.getVideoTracks()[0],back);
});
test('Unavailable rear camera preserves the currently working front camera',async()=>{
  const {call,front,changes}=fixture();
  await assert.rejects(()=>rotateVideoTrack(call,async()=>{throw Object.assign(Error('missing'),{name:'OverconstrainedError'})}));
  assert.equal(front.readyState,'live');assert.equal(call.stream.getVideoTracks()[0],front);assert.deepEqual(changes,[]);
});
test('If switching after release fails, restore the original camera',async()=>{
  const {call,front,changes}=fixture(),restored=track('user');let attempt=0;
  await assert.rejects(()=>rotateVideoTrack(call,async options=>{
    if(++attempt<=2){assert.equal(options.video.facingMode.exact,'environment');throw Object.assign(Error('busy'),{name:'NotReadableError'})}
    assert.equal(options.video.facingMode.exact,'user');return {getVideoTracks:()=>[restored],getTracks:()=>[restored]};
  }));
  assert.equal(front.readyState,'ended');assert.equal(call.facing,'user');assert.deepEqual(changes,[restored]);assert.equal(call.stream.getVideoTracks()[0],restored);
});
test('If the call ends during camera permission prompt, stop the new track',async()=>{
  const {call,front,changes}=fixture(),back=track('environment');
  const pending=rotateVideoTrack(call,async()=>{call.closed=true;return {getVideoTracks:()=>[back],getTracks:()=>[back]}});
  assert.equal(await pending,false);assert.equal(back.readyState,'ended');assert.equal(call.stream.getVideoTracks()[0],front);assert.deepEqual(changes,[]);
});
