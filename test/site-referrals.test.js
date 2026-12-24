import test from 'node:test';
import assert from 'node:assert/strict';
import {createReferralHandler,claimRegistration,ensureReferralMarker,removeReferralMarker} from '../api/_lib/site-referrals.js';
const owner='111111111',friend='222222222',other='333333333',admin='8728511614',newcomer='vibe_'+'a'.repeat(32);
const profile={first:'Test',last:'User',birthDate:'2000-01-01'};
function fixture(){
 const records=new Map();
 const store={async get(k){return records.get(k)||null},async put(k,v,replace){if(!replace&&records.has(k))return false;records.set(k,structuredClone(v));return true},async remove(k){records.delete(k)},
 async referralList(dir,offset,limit){const entries=new Map();for(const k of records.keys()){if(!k.startsWith(dir+'/'))continue;const p=k.slice(dir.length+1).split('/'),name=p[0]+(p.length===1?'.json':'');entries.set(name,{name,createdAt:'2026-12-22T00:00:00Z'})}return [...entries.values()].sort((a,b)=>a.name.localeCompare(b.name)).slice(offset,offset+limit)}};
 const handler=createReferralHandler(async()=>({store}));
 async function request(id,action,active=true){const req={body:{action},siteViewer:{id},siteActive:()=>active};const res={code:200,data:null,setHeader(){},status(n){this.code=n;return this},json(x){this.data=x;return this}};await handler(req,res);return res}
 return {records,store,request};
}
test('Only the authenticated administrator receives private registration reports',async()=>{
 const {records,request}=fixture();records.set('members/'+owner,profile);
 assert.equal((await request(owner,'admin')).code,403);assert.equal((await request(admin,'admin',false)).code,403);
 const a=await request(admin,'admin');assert.equal(a.code,200);assert.equal(a.data.total,1);assert.equal(a.data.members[0].name,'Test User');
 assert.ok(!JSON.stringify(a.data).includes('2000-01-01'));
});
test('Stable personal referral link, count only completed registration, deduplicate repeats',async()=>{
 const {store,records,request}=fixture();records.set('members/'+owner,profile);
 const first=await request(owner,'invite');assert.equal(first.code,200);assert.equal((await request(owner,'invite')).data.code,first.data.code);
 assert.equal((await request(friend,'invite')).code,403);
 const claim=await claimRegistration(store,friend,first.data.code);assert.equal(claim.referrer,owner);
 assert.equal((await request(owner,'invite')).data.count,0);
 const complete={...profile,...claim};records.set('members/'+friend,complete);
 await ensureReferralMarker(store,friend,complete);await ensureReferralMarker(store,friend,complete);
 assert.equal((await request(owner,'invite')).data.count,1);
 const a=await request(admin,'admin');assert.equal(a.data.referrals,1);assert.equal(a.data.ranking[0].id,owner);assert.equal(a.data.ranking[0].count,1);
 assert.equal(a.data.members.find(m=>m.id===owner).invited,1);
});
test('Cannot self-refer, take another inviter, or count invalid referral',async()=>{
 const {store,records,request}=fixture();records.set('members/'+owner,profile);records.set('members/'+other,profile);
 const a=(await request(owner,'invite')).data.code,b=(await request(other,'invite')).data.code;
 assert.equal((await claimRegistration(store,owner,a)).referrer,null);
 assert.equal((await claimRegistration(store,friend,a)).referrer,owner);
 assert.equal((await claimRegistration(store,friend,b)).referrer,owner);
 assert.equal((await claimRegistration(store,newcomer,'invalid')).referrer,null);
 await ensureReferralMarker(store,friend,{...profile,referrer:owner});assert.equal((await request(other,'invite')).data.count,0);
});
test('Deleted signups erase incoming attribution and raw identity; new registration starts afresh',async()=>{
 const {store,records,request}=fixture();records.set('members/'+owner,profile);records.set('members/'+other,profile);
 const a=(await request(owner,'invite')).data.code,b=(await request(other,'invite')).data.code;
 const claim=await claimRegistration(store,newcomer,a);const p={...profile,...claim};
 records.set('members/'+newcomer,p);await ensureReferralMarker(store,newcomer,p);
 assert.equal((await request(owner,'invite')).data.count,1);
 await removeReferralMarker(store,newcomer,p);records.delete('members/'+newcomer);
 assert.equal((await request(owner,'invite')).data.count,0);
 assert.ok(![...records.keys()].some(k=>k.includes(newcomer)));
 assert.equal((await claimRegistration(store,newcomer,b)).referrer,other);
});

test('Retry cleans an orphaned raw referral claim and its marker',async()=>{
 const {store,records}=fixture();
 records.set('referrals/claimed/'+friend,{referrer:owner});
 records.set('referrals/joins/'+owner+'/'+friend,{registeredAt:'2026-12-22'});
 await removeReferralMarker(store,friend,null);
 await removeReferralMarker(store,friend,null);
 assert.equal(records.size,0);
});
