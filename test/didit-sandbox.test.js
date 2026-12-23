import test from 'node:test';
import assert from 'node:assert/strict';
import {createDiditSandbox,sandboxDecision} from '../api/_lib/didit-sandbox.js';
const account='vibe_'+'a'.repeat(32),workflow='12345678-1234-1234-1234-123456789abc',sessionId='12345678-1234-1234-1234-123456789def';
test('sandbox requires explicit consent, only named owner and provider-bound test decision; never verifies real account',async()=>{
 const records=new Map(),store={get:async k=>records.get(k)||null,put:async(k,v,replace)=>{if(!replace&&records.has(k))return false;records.set(k,v);return true;}};
 let vendor,calls=0,decisionStatus='IN_PROGRESS',expectedCountry;
 const provider=createDiditSandbox({open:async()=>({store}),config:()=>({enabled:true,allowed:account,key:'sk_test_fake-key-for-local-test',workflow}),fetcher:async(url,opts)=>{
  calls++;assert.equal(opts.headers['x-api-key'],'sk_test_fake-key-for-local-test');assert.match(url,/^https:\/\/verification.didit.me\/v3\/session\//);
  if(opts.method==='POST'){const body=JSON.parse(opts.body);vendor=body.vendor_data;expectedCountry=body.expected_details?.id_country;assert.equal(body.workflow_id,workflow);assert.ok(!vendor.includes(account));return Response.json({session_id:sessionId,workflow_id:workflow,vendor_data:vendor,url:'https://verify.didit.me/en/session/TestOnly'});}
  return Response.json({session_id:sessionId,workflow_id:workflow,vendor_data:vendor,session_kind:'user',status:decisionStatus,id_verifications:[{status:'Approved',full_name:'Synthetic'}],liveness_checks:[{status:'Approved'}],face_matches:[{status:'Approved'}]});
 }});
 assert.equal((await provider.start('1234',true)).status,'unavailable');
 assert.equal((await provider.start(account,false)).status,'unavailable');assert.equal(calls,0);
 const start=await provider.start(account,true);assert.equal(start.url,'https://verify.didit.me/en/session/TestOnly');assert.equal(start.verified,false);
 await provider.start(account,true);assert.equal(calls,2);decisionStatus='APPROVED';
 const result=await provider.status(account);assert.deepEqual(result,{status:'sandbox-approved',sandboxApproved:true,verified:false});
 assert.ok(!JSON.stringify([...records]).includes('Synthetic'));const previous=vendor;await provider.start(account,true);assert.equal(calls,5);assert.notEqual(vendor,previous);decisionStatus='IN_PROGRESS';const changed=await provider.start(account,true,false,'UZB');assert.equal(expectedCountry,'UZB');assert.equal(changed.sessionToken,'TestOnly');assert.equal(changed.verified,false);assert.equal((await provider.start(account,true,false,'INVALID')).status,'unavailable');
});
test('sandbox rejects wrong session, workflow, vendor, missing face or declined liveness',()=>{
 const row={sessionId,workflow,vendor:'test'};
 const decision={session_id:sessionId,workflow_id:workflow,vendor_data:'test',session_kind:'user',status:'Approved',id_verifications:[{status:'Approved'}],liveness_checks:[{status:'Approved'}],face_matches:[{status:'Approved'}]};
 assert.equal(sandboxDecision(decision,row).sandboxApproved,true);
 for(const change of [{vendor_data:'other'},{session_id:'other'},{workflow_id:'other'},{face_matches:[]},{liveness_checks:[{status:'Declined'}]},{status:'Declined'},{session_kind:'business'}])assert.equal(sandboxDecision({...decision,...change},row).sandboxApproved,false);
 assert.equal(sandboxDecision(decision,row).verified,false);
});
