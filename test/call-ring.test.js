import {test} from 'node:test';
import assert from 'node:assert/strict';
import {toneSamples,createCallTones} from '../web/direct-ring.js';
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
