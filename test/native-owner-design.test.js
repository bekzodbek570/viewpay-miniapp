import test from 'node:test';import assert from 'node:assert/strict';
import {createWebsitePremium} from '../api/_lib/site-premium.js';
const records=new Map([['members/owner',{birthDate:'2000-01-01'}],['members/other',{birthDate:'2000-01-01'}]]);
const open=async()=>({store:{get:async k=>records.get(k)||null,put:async(k,v)=>{records.set(k,v);return true}}});
const env={VIBEGO_NATIVE_OWNER_DESIGN_ENABLED:'true',VIBEGO_NATIVE_UPDATE_OWNER_MODE:'explicit-account',VIBEGO_NATIVE_UPDATE_OWNER_ID:'owner'};
const svc=createWebsitePremium({open,env,adminId:'admin',ownerEmail:()=>undefined});
const ctx=(id='owner',extra={})=>({siteNative:true,siteAuthProvider:'google',siteViewer:{id},siteActive:()=>true,...extra});
test('only exact authenticated native owner receives design, never admin role',async()=>{
 const r=await svc.membership('owner',ctx());assert.equal(r.active,true);assert.equal(r.ownerDesign,true);assert.equal(r.ownerPremium,true);assert.equal(r.isAdmin,false);assert.equal(r.membershipTier,'premium');
 for(const bad of [undefined,ctx('other'),ctx('owner',{siteAuthProvider:'telegram'}),ctx('owner',{siteNative:false}),ctx('owner',{siteActive:()=>false}),{body:{ownerDesign:true,isAdmin:true}}]){const a=await svc.membership('owner',bad);assert.equal(a.ownerDesign,false);assert.equal(a.active,false);assert.equal(a.isAdmin,false);}
 assert.equal((await svc.membership('other',ctx('other'))).ownerDesign,false);
 assert.equal((await svc.membership('admin',ctx('admin'))).isAdmin,true);
});
test('flag off, mismatched identity and denied verified gate fail closed',async()=>{
 const off=createWebsitePremium({open,env:{...env,VIBEGO_NATIVE_OWNER_DESIGN_ENABLED:'false'},ownerEmail:()=>undefined});assert.equal((await off.membership('owner',ctx())).ownerDesign,false);
 const verified=createWebsitePremium({open,env:{...env,VIBEGO_NATIVE_UPDATE_OWNER_MODE:'verified-google'},ownerGate:async()=>false,ownerEmail:()=>undefined});assert.equal((await verified.membership('owner',ctx())).ownerDesign,false);
});
test('owner wallet does not grant admin privileges or buy debit',async()=>{
 const send=async action=>{const req={...ctx(),body:{action}};const res={code:200,setHeader(){},status(n){this.code=n;return this},json(j){this.body=j}};await svc.handler(req,res);return res;};
 const own=await send('account');assert.equal(own.code,200);assert.equal(own.body.active,true);assert.equal(own.body.isAdmin,false);assert.equal(own.body.ownerDesign,true);
 assert.equal((await send('gift')).code,403);assert.equal((await send('buy')).code,409);
});
