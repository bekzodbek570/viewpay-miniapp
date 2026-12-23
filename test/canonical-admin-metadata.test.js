import test from 'node:test';
import assert from 'node:assert/strict';
import {createProfileHandler} from '../api/profile.js';
import meHandler from '../api/me.js';
const admin='8728511614',ordinary='vibe_'+'1'.repeat(32);
const response=()=>({code:200,body:null,setHeader(){},status(n){this.code=n;return this},json(v){this.body=v;return this}});
test('Authenticated native profile and me expose only canonical admin metadata; body spoof has no effect',async()=>{
 const data=new Map([[admin,{first:'Admin',last:'Account',birthDate:'2000-01-01'}],[ordinary,{first:'Sinov',last:'User',birthDate:'2000-01-01'}]]);
 const store={get:async k=>data.get(k.slice(8))||null,put:async()=>true};
 const profile=createProfileHandler({open:async()=>({store,legacy:{}}),verify:()=>null,shortIds:{enabled:()=>false}});
 const spoof={action:'get',id:admin,isAdmin:true,admin:true,ownerPremium:true,role:'owner',siteViewer:{id:admin}};
 for(const id of [ordinary,admin]){
  const req={method:'POST',body:spoof,siteViewer:{id},siteActive:()=>true};
  const p=response();await profile(req,p);
  assert.equal(p.code,200);assert.equal(p.body.id,id);assert.equal(p.body.isAdmin,id===admin);
  const me=response();await meHandler(req,me);
  assert.equal(me.code,200);assert.equal(me.body.isAdmin,id===admin);
  assert.equal(me.body.admin,false); // standalone legacy contract unchanged
 }
 const forged=response();await profile({method:'POST',body:spoof,siteActive:()=>false},forged);assert.equal(forged.code,401);
 assert.equal(forged.body.isAdmin,undefined);
});
