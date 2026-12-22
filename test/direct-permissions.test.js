import test from 'node:test';
import assert from 'node:assert/strict';
import {createDirectPermissions,directAdminKey} from '../api/_lib/direct-permissions.js';
import {createHash} from 'node:crypto';
function fixture(){
 const data=new Map(),store={get:async k=>structuredClone(data.get(k)??null),put:async(k,v)=>{data.set(k,structuredClone(v));return true}};
 const a={id:'AAAAAAAAAAAAAAAA',owner:'1',name:'A'},b={id:'BBBBBBBBBBBBBBBB',owner:'2',name:'B'},c={id:'CCCCCCCCCCCCCCCC',owner:'3',name:'C'};
 for(const p of [a,b,c])data.set('direct/people/'+p.id,p);
 let time=1000000000;
 const make=()=>createDirectPermissions(async()=>({store}),{now:()=>time,adminOwner:'99',adminEmail:'admin@example.com'});
 return {a,b,c,make,data,advance:n=>time+=n};
}
test('Strangers require explicit recipient consent, durably and for both accounts',async()=>{
 const {a,b,c,make}=fixture();const p=make();
 assert.equal(await p.state(a,b),'none');await assert.rejects(p.requireAllowed(a,b));
 assert.deepEqual(await p.invite(a,b),{state:'pending',created:true});
 assert.deepEqual(await p.invite(a,b),{state:'pending',created:false});
 assert.equal(await p.state(b,a),'incoming');assert.equal((await make().incoming(b))[0].id,a.id);
 assert.deepEqual(await make().incoming(c),[]);await assert.rejects(p.answer(a,b,true));
 assert.equal(await p.answer(b,a,true),'allowed');await make().requireAllowed(a,b);await make().requireAllowed(b,a);
 await assert.rejects(p.requireAllowed(a,c));
 assert.equal(await p.revoke(b,a),'denied-by-me');await assert.rejects(make().requireAllowed(a,b));await assert.rejects(p.invite(a,b));
});
test('Reject and expiry do not allow messages; repeated request is not repeatedly notified',async()=>{
 const {a,b,c,make,advance}=fixture(),p=make();
 await p.invite(a,b);await p.answer(b,a,false);assert.equal(await p.state(a,b),'denied');await assert.rejects(p.invite(a,b));
 await p.invite(a,c);advance(7*86400000+10);
 assert.deepEqual(await p.incoming(c),[]);await assert.rejects(p.answer(c,a,true));await assert.rejects(p.requireAllowed(a,c));
});
test('Only server-verified administrator exemption can bypass consent',async()=>{
 const {a,b,make,data}=fixture(),p=make();
 await assert.rejects(p.requireAllowed({...a,admin:true},b));
 await p.requireAllowed({id:'XYZ',owner:'99'},b);
 await assert.rejects(p.requireAllowed({id:'XYZ',owner:'98'},b));
 data.set(directAdminKey(a.owner),{emailHash:'bad'});await assert.rejects(p.requireAllowed(a,b));
 data.set(directAdminKey(a.owner),{emailHash:createHash('sha256').update('admin@example.com').digest('hex')});
 await p.requireAllowed(a,b);await p.requireAllowed(b,a);
});
