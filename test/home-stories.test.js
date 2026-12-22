import test from 'node:test';
import assert from 'node:assert/strict';
import {mountHomeStories} from '../web/home-stories.js';
test('home story strip uses existing private feed with age gate, guest and disabled states',async()=>{
 const original={document:globalThis.document,window:globalThis.window,fetch:globalThis.fetch,MutationObserver:globalThis.MutationObserver};
 let age=false,enabled=true,calls=0,loads=0,moved=0,hidden=false;
 const fallback={hidden:false},strip={hidden:false,querySelector:()=>({})};
 const root={querySelector:()=>fallback,querySelectorAll:()=>[],closest:()=>({hidden}),contains:()=>true,append(s){assert.equal(s,strip);moved++}};
 const profile={value:()=>({first:'X'})};
 try{
  globalThis.document={getElementById:()=>strip,addEventListener(){}};
  globalThis.window={vpAgeOk:()=>age,loadStories:async()=>{loads++}};
  globalThis.fetch=async()=>{calls++;return {ok:true,json:async()=>({enabled})}};
  globalThis.MutationObserver=class{observe(){}};
  await mountHomeStories(root,{signed:null,profile})();assert.equal(calls,0);
  const refresh=mountHomeStories(root,{signed:{id:'guest-test'},profile});
  await refresh();assert.equal(calls,0);
  age=true;hidden=true;await refresh();assert.equal(calls,0);
  hidden=false;enabled=false;await refresh();assert.equal(calls,1);assert.equal(loads,0);
  enabled=true;await refresh();assert.equal(calls,2);assert.equal(loads,1);assert.equal(moved,1);
  assert.equal(fallback.hidden,true);assert.equal(strip.hidden,false);
  await refresh();assert.equal(calls,2);
 }finally{for(const [k,v] of Object.entries(original)){if(v===undefined)delete globalThis[k];else globalThis[k]=v}}
});
