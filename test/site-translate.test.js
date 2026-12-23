import test from 'node:test';
import assert from 'node:assert/strict';
import {createTranslator} from '../api/site-translate.js';
const res=()=>({code:200,body:null,headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.code=n;return this;},json(x){this.body=x;return this;}});
const valid={text:'salom',from:'uz',to:'ru'};
const request=body=>({method:'POST',siteViewer:{id:'vibe_verified'},body});
test('requires server-authenticated account and never accepts body identity',async()=>{let called=0;const h=createTranslator({translate:async()=>{called++;return 'Привет';}});const r=res();await h({method:'POST',body:{...valid,siteViewer:{id:'fake'},userId:'fake'}},r);assert.equal(r.code,401);assert.equal(called,0);assert.equal(r.headers['Cache-Control'],'private, no-store');});
test('real account request gets a translation, shared rate limit and fixed language prompt',async()=>{let key,params;const h=createTranslator({allow:k=>{key=k;return true},translate:async p=>(params=p,'Привет')});const r=res();await h(request(valid),r);assert.equal(r.code,200);assert.deepEqual(r.body,{answer:'Привет'});assert.equal(key,'vibe_verified');assert.match(params.messages[0].content,/Uzbek to Russian/);assert.deepEqual(params.messages[1],{role:'user',content:'salom'});});
test('invalid text or language and quota never call upstream',async()=>{let called=0;const h=createTranslator({allow:()=>false,translate:async()=>{called++;return 'x'}});for(const body of [{...valid,text:''},{...valid,text:'x'.repeat(10001)},{...valid,from:'__proto__'},{...valid,to:'auto'},{...valid,to:'uz'}]){const r=res();await h(request(body),r);assert.equal(r.code,400);}const r=res();await h(request(valid),r);assert.equal(r.code,429);assert.equal(r.headers['Retry-After'],'60');assert.equal(called,0);});
test('upstream failure returns safe generic 503, no provider internals',async()=>{const h=createTranslator({allow:()=>true,translate:async()=>{throw Error('secret upstream key')}});const r=res();await h(request(valid),r);assert.equal(r.code,503);assert.doesNotMatch(r.body.error,/secret/);});

test('legacy Android translator recognizes only exact one-message translation protocol',async()=>{
 const {legacyNativeTranslation}=await import('../api/site-translate.js');
 const content='Quyidagi matnni O‘zbek tilidan Rus tiliga tarjima qil. Faqat tarjimani qaytar:\n\nsalom';
 assert.deepEqual(legacyNativeTranslation({messages:[{role:'user',content}]}),{text:'salom',from:'uz',to:'ru'});
 assert.equal(legacyNativeTranslation({messages:[{role:'assistant',content}]}),null);
 assert.equal(legacyNativeTranslation({messages:[{role:'user',content:'translate salom'}]}),null);
 assert.equal(legacyNativeTranslation({messages:[{role:'user',content},{role:'user',content:'other'}]}),null);
});
