import test from 'node:test';
import assert from 'node:assert/strict';
import {personalConnectionAvailable} from '../api/_lib/personal-connection.js';
import {happImportLink} from '../web/personal-connection.js';

const admin={initDataUnsafe:{user:{id:8728511614}}};
const other={initDataUnsafe:{user:{id:100}}};
const req=ip=>({get:name=>name==='x-real-ip'?ip:undefined});
test('Only administrator from a valid Russian IP gets the private test flag',async()=>{
  for(const a of [null,other])assert.equal(await personalConnectionAvailable(req('77.88.8.8'),a,()=>{throw Error('must not lookup')}),false);
  assert.equal(await personalConnectionAvailable(req('77.88.8.8'),admin),true);
  assert.equal(await personalConnectionAvailable(req('8.8.8.8'),admin),false);
  for(const ip of [null,'','127.0.0.1','77.88.8.8, 8.8.8.8','RU']){
    assert.equal(await personalConnectionAvailable(req(ip),admin),false);
  }
  assert.equal(await personalConnectionAvailable(req('1.2.3.4'),admin,async()=> 'UZ'),false);
  assert.equal(await personalConnectionAvailable(req('1.2.3.4'),admin,async()=> 'XX'),false);
  assert.equal(await personalConnectionAvailable(req('1.2.3.4'),admin,async()=> 'RU'),true);
  assert.equal(await personalConnectionAvailable(req('1.2.3.4'),admin,async()=>{throw Error('lookup')}),false);
});
test('Happ handoff accepts only a user-provided HTTPS URL; never embeds credential fields or arbitrary schemes',()=>{
  const sample='https://vpn.example.test/sub/test-subscription?type=demo#label';
  assert.equal(happImportLink(sample),'happ://add/'+sample);
  for(const url of ['http://vpn.example.test/sub/test','javascript:alert(1)','happ://add/https://a.com','https://user:pass@a.com/','https://a.com/x\nhttps://b.com','',null,'https://a.com/'+ 'x'.repeat(2100)]){
    assert.equal(happImportLink(url),null);
  }
});
