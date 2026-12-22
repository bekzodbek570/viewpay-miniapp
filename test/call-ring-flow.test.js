import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=readFileSync(new URL('../web/direct-rtc.js',import.meta.url),'utf8');
const start=src.slice(src.indexOf('  async function start(peer,kind)'),src.indexOf("  el('Pick').onclick"));
const receive=src.slice(src.indexOf('  async function incoming(event)'),src.indexOf('  // In-flight frames'));
function fake(){
 const log=[];let prepareCount=0;
 const c={active:null,notice(){},paint(){},status(s){log.push(s)},warmCallAudio(){log.push('warm')},
  tones:{stopPreview(){},unlock(){log.push('unlock')},start(s){log.push('ring:'+s)},stop(){log.push('stop')}},
  request:async action=>{log.push('request:'+action);return {id:'call1'}},
  prepare:async c=>{prepareCount++;log.push('capture');c.pc={createOffer:async()=>({type:'offer'}),setLocalDescription:async()=>log.push('offer'),localDescription:{toJSON:()=>({type:'offer'})}};return true},
  configureIce:async()=>{},guard(){},emit(){log.push('send-offer')},failed(_c,e){throw e},stop(){log.push('ended');c.active=null},
  switchPath(){},activateRelay:async()=>{},candidateMatchesDescription(){return true}
 };
 vm.createContext(c);vm.runInContext(start+'\n'+receive+'\nthis.dial=start;this.receive=incoming;',c);return {c,log,count:()=>prepareCount};
}
test('Caller rings before microphone capture and stops ringing when the peer answers',async()=>{
 const x=fake();await x.c.dial({online:true,name:'Peer'},'audio');
 assert.equal(x.count(),0);assert.ok(x.log.includes('ring:outgoing'));
 await x.c.receive({event:'accepted',id:'call1'});
 assert.equal(x.count(),1);assert.ok(x.log.indexOf('stop')<x.log.indexOf('capture'));assert.ok(x.log.includes('send-offer'));
 await x.c.receive({event:'accepted',id:'call1'});assert.equal(x.count(),1);
});
test('An immediate answer before the ring request returns never starts a stale ringback',async()=>{
 const x=fake();let resolve;x.c.request=()=>new Promise(r=>resolve=r);
 const dial=x.c.dial({online:true,name:'Peer'},'audio');await x.c.receive({event:'accepted',id:'call1'});resolve({id:'call1'});
 await dial;assert.equal(x.count(),1);assert.ok(!x.log.includes('ring:outgoing'));
});
