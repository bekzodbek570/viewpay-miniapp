import assert from 'node:assert/strict';
import test from 'node:test';
import {createSmsRuTrial} from '../api/_lib/sms-ru.mjs';
function fixture({cost=0,free=5}={}){
 let time=1000,sent=0,code='';
 const p='+79123456789', owner=p.slice(1);
 const trial=createSmsRuTrial({apiId:'fake-test-key',ownerPhone:p,secret:'internal-test-only-secret-0123456789',now:()=>time,fetchImpl:async(url,{body})=>{
 let data={status:'OK',status_code:100};
 if(url.endsWith('/my/free'))Object.assign(data,{total_free:free,used_today:0});
 else if(url.endsWith('/sms/cost'))data.sms={[owner]:{status_code:100,cost,sms:1}};
 else if(url.endsWith('/sms/send')){sent++;code=body.get('msg').match(/\d{6}/)[0];data.sms={[owner]:{status:'OK',status_code:100,sms_id:'mock-message-id'}};}
 else throw Error('Unexpected');
 return {ok:true,json:async()=>data};
 }});
 return {trial,p,read:()=>({sent,code}),tick:ms=>time+=ms};
}
test('real provider contract, correct code and replay blocked',async()=>{let x=fixture();let c=await x.trial.begin({phone:x.p});assert.equal(x.read().sent,1);assert.equal(c.code,undefined);assert.deepEqual(x.trial.finish({challenge:c.challenge,code:x.read().code}),{phoneVerified:true,scope:'owner-test-only'});assert.throws(()=>x.trial.finish({challenge:c.challenge,code:x.read().code}));});
test('other numbers and paid SMS rejected before sending',async()=>{let x=fixture({cost:1});await assert.rejects(x.trial.begin({phone:'+79000000000'}));await assert.rejects(x.trial.begin({phone:x.p}));assert.equal(x.read().sent,0);});
test('free quota exhausted rejects before sending',async()=>{let x=fixture({free:0});await assert.rejects(x.trial.begin({phone:x.p}));assert.equal(x.read().sent,0);});
test('wrong code, resend cooldown, expiry',async()=>{let x=fixture();let c=await x.trial.begin({phone:x.p});let wrong=x.read().code==='111111'?'222222':'111111';assert.throws(()=>x.trial.finish({challenge:c.challenge,code:wrong}));await assert.rejects(x.trial.begin({phone:x.p}));x.tick(300001);assert.throws(()=>x.trial.finish({challenge:c.challenge,code:x.read().code}));});
