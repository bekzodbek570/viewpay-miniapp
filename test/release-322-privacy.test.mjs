import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
async function load(rel){return import(new URL('../'+rel,import.meta.url))}
test('upstream errors cannot leak API keys, OTP, phone, request text into logs or response',async()=>{
 const m=await load('api/deepseek.js');
 const old=globalThis.fetch,log=console.error,key=process.env.DEEPSEEK_API_KEY,rows=[];
 const marker='fixture secret OTP 123456 email privacy@example.invalid phone +999123456789 chat contents';
 process.env.DEEPSEEK_API_KEY='fixture-secret-key';console.error=(...a)=>rows.push(a);
 try{
  globalThis.fetch=async()=>new Response(JSON.stringify({error:{message:marker,code:marker}}),{status:401});
  await assert.rejects(m.deepseekChat({messages:[{role:'user',content:marker}]}),e=>e.message.includes('401')&&!e.message.includes('privacy@example'));
  globalThis.fetch=async()=>{throw Error(marker)};
  await assert.rejects(m.deepseekChat({messages:[{role:'user',content:marker}]}),e=>!e.message.includes('privacy@example'));
  assert.equal(rows.length,2);
  assert.doesNotMatch(JSON.stringify(rows),/123456|fixture-secret|privacy@example|chat contents|\+999/);
 }finally{globalThis.fetch=old;console.error=log;if(key===undefined)delete process.env.DEEPSEEK_API_KEY;else process.env.DEEPSEEK_API_KEY=key}
});
test('legacy malformed visibility flags do not expose phone or birthday',async()=>{
 const m=await load('api/_lib/direct-messages.js');
 const a='0123456789ABCDEF',b='0123456789ABCDEG';
 const row={id:b,owner:'2',name:'B',details:{showPhone:'false',phone:'fixture phone',showBirthday:1,birthday:'19.12'}};
 const store={get:async p=>p==='direct/people/'+b?row:null};
 const client=m.createMessages(async()=>({store}));
 const hidden=await client.getProfile({id:a,owner:'1'},b);assert.equal(hidden.phone,'');assert.equal(hidden.birthday,'');
 row.details.showPhone=true;row.details.showBirthday=true;
 const shared=await client.getProfile({id:a,owner:'1'},b);assert.equal(shared.phone,'fixture phone');assert.equal(shared.birthday,'19.12');
 assert.ok(!JSON.stringify(m.publicCard(row)).includes('fixture phone'));
});
test('combined source removes raw sensitive logging from representative handlers',async()=>{
 const read=rel=>readFile(new URL('../'+rel,import.meta.url),'utf8');
 const files=await Promise.all(['api/dating.js','api/profile-photo.js','api/webhook.js','api/media-promo-cron.js','api/telegram-webhook.js','api/deepseek.js'].map(read));
 assert.doesNotMatch(files.join('\n'),/console\.error\("Dating API:",error\)|console\.error\("Supabase xatosi:", await saved\.text\(\)\)|console\.error\("Media promo Telegram error:",result\)|console\.error\("Telegram webhook:",e\)/);
});
