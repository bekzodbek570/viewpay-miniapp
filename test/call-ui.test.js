import test from 'node:test';
import assert from 'node:assert/strict';
import {calls,formatCallElapsed,supportsCallOutput,selectCallOutput} from '../web/direct-rtc.js';

test('Elapsed call time formats minutes, seconds and hours without advancing before connection',()=>{
  assert.equal(formatCallElapsed(-1000),'00:00');
  assert.equal(formatCallElapsed(59000),'00:59');
  assert.equal(formatCallElapsed(61499),'01:01');
  assert.equal(formatCallElapsed(3661000),'01:01:01');
  assert.equal(formatCallElapsed(NaN),'00:00');
});
test('Output chooser only routes to the genuine browser-selected device on the active transport',async()=>{
  let selected=0;
  let applied=[];
  const media={selectAudioOutput:async()=>{selected++;return {deviceId:'actual-speaker'}}};
  const target={setSinkId:async id=>applied.push(id)};
  assert.equal(supportsCallOutput(media,{}),false);
  assert.equal(supportsCallOutput({},target),false);
  assert.equal(await selectCallOutput(media,{}),null);
  assert.equal(selected,0);
  assert.deepEqual(await selectCallOutput(media,target),{deviceId:'actual-speaker'});
  assert.deepEqual(applied,['actual-speaker']);
  let current=true;
  const late={selectAudioOutput:async()=>{current=false;return {deviceId:'late'}}};
  assert.equal(await selectCallOutput(late,target,()=>current),null);
  assert.deepEqual(applied,['actual-speaker']);
  await assert.rejects(selectCallOutput(media,{setSinkId:async()=>{throw Error('Unsupported device')}}),/Unsupported device/);
});

function domNode(){
  const children=new Map(),classes=new Set(),attrs=new Map();
  return {hidden:false,disabled:false,dataset:{},textContent:'',open:false,srcObject:null,
    classList:{add(...items){items.forEach(i=>classes.add(i))},remove(...items){items.forEach(i=>classes.delete(i))},toggle(i,state){const value=state??!classes.has(i);if(value)classes.add(i);else classes.delete(i);return value},contains:i=>classes.has(i)},
    querySelector(s){if(!children.has(s))children.set(s,domNode());return children.get(s)},
    setAttribute(k,v){attrs.set(k,v)},getAttribute:k=>attrs.get(k),removeAttribute:k=>attrs.delete(k),
    replaceChildren(...items){this.lastChildren=items;items.forEach(v=>v.parentNode=this);},
    append(){},showModal(){this.open=true},close(){this.open=false},pause(){},play:async()=>{}
  };
}
test('Real call view waits for server ringing and RTC connection, renders peer avatar, controls and cleans up elapsed timer',async t=>{
  const saved=new Map();
  const setGlobal=(k,v)=>{saved.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{configurable:true,value:v,writable:true})};
  t.after(()=>{for(const [k,d] of saved)if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k]});
  const dialog=domNode();
  setGlobal('document',{body:{append(){}},createElement:tag=>tag==='dialog'?dialog:domNode()});
  setGlobal('window',{addEventListener(){}});
  const track={kind:'audio',enabled:true,stop(){this.stopped=true}};
  let captured=0;
  setGlobal('navigator',{mediaDevices:{getUserMedia:async options=>{captured++;assert.equal(options.video,false);return {getAudioTracks:()=>[track],getVideoTracks:()=>[],getTracks:()=>[track]}}}});
  let pc;
  setGlobal('RTCPeerConnection',class{
    constructor(){pc=this;this.signalingState='stable';this.connectionState='new';}
    addTrack(){} getSenders(){return []} close(){this.closed=true}
    getConfiguration(){return {iceServers:[]}} setConfiguration(){}
    async createOffer(){return {type:'offer'}} async setLocalDescription(){this.localDescription={toJSON:()=>({type:'offer'})}}
  });
  const commands=[];let resolveRing;
  const ring=new Promise(resolve=>resolveRing=resolve);
  const api=calls(async(action,payload)=>{
    commands.push([action,payload]);
    if(action==='ring')return ring;
    if(action==='ice-config')return {iceServers:[]};
    return {};
  },()=>{},{id:'test'},()=>{});
  t.after(()=>api.disconnect());
  const get=id=>dialog.querySelector('#vd'+id);
  const peer={id:'peer',online:true,name:'Mamurakhan Yunuskhonova',avatar:'data:image/jpeg;base64,/9j/AAAA'};
  const dialing=api.start(peer,'audio');
  assert.equal(dialog.open,true);assert.equal(dialog.dataset.kind,'audio');assert.equal(dialog.dataset.phase,'requesting');
  assert.equal(get('Caller').textContent,peer.name);assert.equal(dialog.querySelector('.vd-face').lastChildren[0].src,peer.avatar);
  assert.equal(get('Camera').hidden,true);assert.equal(get('Speaker').disabled,true);assert.equal(get('Mic').disabled,true);
  assert.equal(get('Duration').hidden,true);assert.equal(captured,0);
  resolveRing({id:'c'});await dialing;
  assert.equal(dialog.dataset.phase,'ringing');assert.equal(get('Duration').hidden,true);assert.equal(captured,0);
  await api.incoming({event:'accepted',id:'c'});
  assert.equal(captured,1);assert.equal(get('Duration').hidden,true);
  assert.equal(get('Mic').disabled,false);
  pc.connectionState='connected';pc.onconnectionstatechange();
  assert.equal(dialog.dataset.phase,'connected');assert.equal(get('Duration').hidden,false);assert.equal(get('Duration').textContent,'00:00');
  get('Mic').onclick();assert.equal(track.enabled,false);assert.equal(get('Mic').getAttribute('aria-pressed'),'false');
  pc.connectionState='disconnected';pc.onconnectionstatechange();assert.equal(get('Duration').hidden,true);
  pc.connectionState='connected';pc.onconnectionstatechange();assert.equal(get('Duration').hidden,false);
  get('Hang').onclick();assert.equal(dialog.open,false);assert.equal(track.stopped,true);assert.equal(pc.closed,true);assert.ok(commands.some(([action])=>action==='end'));
  await api.incoming({event:'ring',id:'incoming',kind:'audio',peer});
  assert.equal(dialog.dataset.phase,'incoming');assert.equal(get('Pick').hidden,false);assert.equal(get('Mic').hidden,true);
  assert.equal(get('Duration').hidden,true);get('Hang').onclick();
});
