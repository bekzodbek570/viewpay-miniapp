import test from 'node:test';
import assert from 'node:assert/strict';
import {createRateGuard,clientRateKey,baselineHeaders,safeErrors,tooMany} from '../api/_lib/request-security.js';
const resp=()=>({headers:{},code:200,body:null,setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(b){this.body=b;return this}});
test('per-account and global request limits do not interfere until the shared cap and recover after a minute',()=>{
 let time=0;
 const allow=createRateGuard({now:()=>time,perKey:2,global:4,maxKeys:3});
 assert.equal(allow('one'),true);assert.equal(allow('one'),true);assert.equal(allow('one'),false);
 assert.equal(allow('two'),true);assert.equal(allow('three'),true);assert.equal(allow('four'),false);
 time=60000;assert.equal(allow('one'),true);assert.equal(allow('four'),true);
});
test('rate guard has bounded distinct key memory and ignores absent account identity',()=>{
 const allow=createRateGuard({perKey:3,global:20,maxKeys:2});
 assert.equal(allow(''),false);assert.equal(allow('one'),true);assert.equal(allow('two'),true);
 assert.equal(allow('three'),false);assert.equal(allow('one'),true);
});
test('client rate key rejects arbitrary forwarded lists and only uses expected edge format',()=>{
 const req={socket:{remoteAddress:'127.0.0.1'},get:n=>({'x-real-ip':'8.8.8.8','x-forwarded-for':'1.1.1.1'})[n]};
 assert.equal(clientRateKey(req,false),'127.0.0.1');assert.equal(clientRateKey(req,true),'127.0.0.1');
 req.get=n=>({'x-real-ip':'8.8.8.8, 1.1.1.1','x-railway-edge':'iad1'})[n];
 assert.equal(clientRateKey(req,true),'127.0.0.1');
 req.get=n=>({'x-real-ip':'8.8.8.8','x-railway-edge':'iad1'})[n];assert.equal(clientRateKey(req,true),'8.8.8.8');
});
test('baseline headers and error responses do not disclose stack traces or request data',()=>{
 const res=resp();let next=false;baselineHeaders({},res,()=>next=true);
 assert.equal(next,true);assert.equal(res.headers['X-Content-Type-Options'],'nosniff');assert.equal(res.headers['Strict-Transport-Security'],'max-age=31536000');
 for(const [type,code] of [['entity.too.large',413],['entity.parse.failed',400],['secret',500]]){
  const r=resp();safeErrors({type,message:'CONFIDENTIAL',stack:'CONFIDENTIAL'},{method:'POST'},r,()=>{assert.fail()});
  assert.equal(r.code,code);assert.ok(!JSON.stringify(r.body).includes('CONFIDENTIAL'));
 }
 const limited=resp();tooMany(limited);assert.equal(limited.code,429);assert.equal(limited.headers['Retry-After'],'60');
});
