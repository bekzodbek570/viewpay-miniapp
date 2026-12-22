import test from 'node:test';
import assert from 'node:assert/strict';
import {transferChunks,retryChunk} from '../web/direct-transfer.js';
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
test('two transfer workers preserve ordered results, progress monotonicity and concurrency',async()=>{
  let active=0,peak=0;const progress=[];
  const files=await transferChunks(5,async i=>{
    peak=Math.max(peak,++active);await delay(i%2?1:20);active--;return i;
  },v=>progress.push(v));
  assert.equal(peak,2);assert.deepEqual(files,[0,1,2,3,4]);assert.deepEqual(progress,[20,40,60,80,100]);
});
test('failed transfer waits for in-flight work before aborting and stops scheduling',async()=>{
  const ran=[];let settled=false;
  await assert.rejects(transferChunks(5,async i=>{
    ran.push(i);if(i===0){await delay(2);throw Error('failure')}
    await delay(20);settled=true;
  }),/failure/);
  assert.deepEqual(ran,[0,1]);assert.equal(settled,true);
});
test('transient retries are bounded, cancellation and authorization errors do not retry',async()=>{
  let calls=0;
  assert.equal(await retryChunk(async()=>{if(++calls===1)throw new TypeError('network');return 2},()=>true,async()=>{}),2);
  assert.equal(calls,2);calls=0;
  await assert.rejects(retryChunk(async()=>{calls++;throw Object.assign(Error('forbidden'),{status:403})},()=>true,async()=>{}),/forbidden/);
  assert.equal(calls,1);calls=0;
  await assert.rejects(retryChunk(async()=>{calls++;throw new TypeError('network')},()=>true,async()=>{}),/network/);
  assert.equal(calls,2);calls=0;
  await assert.rejects(retryChunk(async()=>{calls++},()=>false),/Suhbat/);
  assert.equal(calls,0);
});
