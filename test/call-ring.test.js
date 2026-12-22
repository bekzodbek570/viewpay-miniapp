import {test} from 'node:test';
import assert from 'node:assert/strict';
import {toneSamples,createCallTones,customToneGain} from '../web/direct-ring.js';
function make(){
 const plays=[],stops=[],writes=[],blocked=[];let current;
 const ctx={sampleRate:10000,state:'running',destination:{},
   resume(){this.state='running';return Promise.resolve()},
   createBuffer(_n,len,rate){return {kind:'builtin',duration:len/rate,copyToChannel(){}}},
   createGain(){return {gain:{value:0},connect(){},disconnect(){}}},
   createBufferSource(){let s={connect(){},disconnect(){},start(){plays.push(this.buffer.kind)},stop(){stops.push(this.buffer.kind)}};current=s;return s},
   async decodeAudioData(){return {kind:'custom',duration:42}}
 };
 const tones=createCallTones('scope',{contextFactory:()=>ctx,read:async()=>null,write:async data=>writes.push(data),onBlocked:b=>blocked.push(b)});
 return {tones,ctx,plays,stops,writes,blocked,source:()=>current};
}
test('Ringback is audible and contains its correct silent waiting cadence',()=>{
 const s=toneSamples('outgoing',10000);
 assert.equal(s.length,40000);assert.ok(s.slice(0,8000).some(x=>Math.abs(x)>.1));
 assert.ok(s.slice(9500).every(x=>x===0));
 const incoming=toneSamples('incoming',10000);
 assert.equal(incoming.length,30000);assert.ok(incoming.slice(14500,17000).some(x=>Math.abs(x)>.1));
 assert.ok(incoming.slice(26000).every(x=>x===0));
});
test('Outgoing and incoming ring until stopped; no stale playing audio',()=>{
 const x=make();x.tones.start('outgoing');assert.deepEqual(x.plays,['builtin']);
 x.tones.start('incoming');assert.deepEqual(x.stops,['builtin']);assert.equal(x.plays.length,2);
 x.tones.stop();assert.equal(x.stops.length,2);x.tones.unlock();assert.equal(x.plays.length,2);
});
test('Custom device ringtone is stored locally, plays only incoming and can be reset',async()=>{
 const x=make();
 const file={name:'own.mp3',type:'audio/mpeg',size:50,arrayBuffer:async()=>new ArrayBuffer(50)};
 await x.tones.setFile(file);assert.equal(x.tones.selected(),'own.mp3');assert.equal(x.writes[0].file,file);
 x.tones.start('incoming');assert.equal(x.plays[0],'custom');assert.equal(x.source().loopEnd,30);
 x.tones.start('outgoing');assert.equal(x.plays[1],'builtin');x.tones.stop();
 await x.tones.reset();assert.equal(x.tones.selected(),'');assert.equal(x.writes.at(-1),null);
 await assert.rejects(x.tones.setFile({...file,size:11*1024*1024}));
});
test('Playback starts once after browser sound is allowed',async()=>{
 const x=make();x.ctx.state='suspended';
 let resume; x.ctx.resume=()=>new Promise(r=>resume=r);
 x.tones.start('incoming');assert.equal(x.plays.length,0);assert.equal(x.blocked.at(-1),true);
 x.ctx.state='running';x.ctx.onstatechange();resume();await Promise.resolve();
 assert.equal(x.plays.length,1);x.tones.stop();assert.equal(x.stops.length,1);
});
test('Stopping a waiting call before browser permits audio prevents a late ring',async()=>{
 const x=make();x.ctx.state='suspended';let resume;
 x.ctx.resume=()=>new Promise(r=>resume=r);
 x.tones.start('incoming');x.tones.stop();x.ctx.state='running';resume();await Promise.resolve();
 assert.equal(x.plays.length,0);
});

test('Message sound is distinct and short, and cannot interrupt ringing calls',()=>{
 const s=toneSamples('message',10000);
 assert.equal(s.length,7200);assert.ok(s.some(v=>Math.abs(v)>.12));
 const x=make();x.tones.unlock();x.tones.start('incoming');
 x.tones.start('message');assert.equal(x.plays.length,1);x.tones.stop();
 x.tones.start('message');assert.equal(x.plays.length,2);assert.equal(x.source().loop,false);x.tones.stop();
});
test('Sound settings independently persist and respect silent incoming calls',async()=>{
 const x=make();
 x.tones.setPreference('calls',false);
 x.tones.start('incoming');assert.equal(x.plays.length,0);x.tones.stop();
 x.tones.start('outgoing');assert.deepEqual(x.plays,['builtin']);x.tones.stop();
 x.tones.setPreference('messages',false);x.tones.start('message');assert.equal(x.plays.length,1);
 x.tones.start('message-preview');assert.equal(x.plays.length,2);x.tones.stop();
 assert.deepEqual(x.tones.preferences(),{calls:false,messages:false,ringVolume:1,outgoingVolume:1,incomingTone:'classic'});
});
test('Custom message soundtrack is separate from ringtone and resets independently',async()=>{
 const x=make(),writes=[];
 const y=createCallTones('scope',{contextFactory:()=>x.ctx,read:async()=>null,write:async()=>{},readMessage:async()=>null,writeMessage:async data=>writes.push(data)});
 const file={name:'message.mp3',type:'audio/mpeg',size:50,arrayBuffer:async()=>new ArrayBuffer(50)};
 await y.setMessageFile(file);
 assert.equal(y.selectedMessage(),'message.mp3');assert.equal(y.selected(),'');
 assert.equal(writes[0].file,file);
 y.unlock();y.start('message');assert.deepEqual(x.plays,['custom']);assert.equal(x.source().loop,false);y.stop();
 y.start('incoming');assert.deepEqual(x.plays,['custom','builtin']);y.stop();
 await y.resetMessage();assert.equal(y.selectedMessage(),'');assert.equal(writes.at(-1),null);
});
test('Loud defaults stay within a safe digital peak and ringback has a telephone waiting cadence',()=>{
 const peak=s=>s.reduce((p,x)=>Math.max(p,Math.abs(x)),0);
 const rms=s=>Math.sqrt(s.reduce((p,x)=>p+x*x,0)/s.length);
 for(const k of ['incoming','classic','outgoing']){
   const s=toneSamples(k,10000);assert.ok(peak(s)>.70&&peak(s)<.99);assert.ok(rms(s)>.18);
 }
 const quiet={numberOfChannels:1,sampleRate:10000,getChannelData:()=>new Float32Array(4000).fill(.025)};
 const loud={numberOfChannels:1,sampleRate:10000,getChannelData:()=>new Float32Array(4000).fill(.95)};
 assert.ok(customToneGain(quiet,1)>1);assert.ok(customToneGain(loud,1)*.95<.99);
 assert.equal(customToneGain(quiet,.5),customToneGain(quiet,1)*.5);
});
test('Personal outgoing music is distinct, persists and stops on acceptance',async()=>{
 const x=make(),out=[],ring=[];
 const tones=createCallTones('scope',{contextFactory:()=>x.ctx,read:async()=>null,write:async data=>ring.push(data),readOutgoing:async()=>null,writeOutgoing:async data=>out.push(data),readPreferences:()=>({outgoingVolume:.8}),writePreferences:()=>{}});
 const file={name:'own-wait.mp3',type:'audio/mpeg',size:50,arrayBuffer:async()=>new ArrayBuffer(50)};
 await tones.setOutgoingFile(file);assert.equal(tones.selectedOutgoing(),file.name);assert.equal(tones.selected(),'');assert.equal(out[0].file,file);assert.deepEqual(ring,[]);
 tones.start('outgoing');assert.deepEqual(x.plays,['custom']);assert.equal(x.source().loopEnd,30);tones.stop();
 tones.start('incoming');assert.equal(x.plays[1],'builtin');tones.stop();
 tones.setPreference('ringVolume',.5);tones.setPreference('outgoingVolume',.7);assert.equal(tones.preferences().outgoingVolume,.7);
 await tones.resetOutgoing();assert.equal(tones.selectedOutgoing(),'');assert.equal(out.at(-1),null);
});
