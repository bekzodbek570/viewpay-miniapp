import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { lookup, subjects, topics, tasks, normalize } from '../talaba/catalog.js';
import { blank, outline, contents, buildJobs, parsePart, requestPart, chartValues, slotsToCalendar } from '../talaba/work.js';
import aiChat from '../api/ai-chat.js';
import { makeFile, normalizeDoc } from '../api/_lib/talaba-files.js';
import exportDocument from '../api/talaba-export.js';

const task = key => tasks.find(([id])=>id===key);
const doc = {uni:'Namangan davlat universiteti',subject:'Matematika',name:'Mustaqil ish',type:'mustaqil',
  title:'Kasr-chiziqli tenglamalar',parts:[{title:'Kirish',text:'Farg‘ona va Ўзбекистон'}],rows:[['Fan','Soni'],['Matematika',3]]};

test('Directory supports abbreviated, Cyrillic and apostrophe variants and filters',()=>{
  const all=lookup();
  assert.ok(all.length>=215);
  assert.equal(new Set(all.map(u=>u.name)).size,all.length);
  for(const name of ['TATU','ТАТУ','TUIT','ТУИТ'])
    assert.equal(lookup(name)[0].name,'Toshkent axborot texnologiyalari universiteti');
  assert.equal(lookup("o'zMU")[0].name,'O‘zbekiston Milliy universiteti');
  assert.equal(lookup('НамДУ')[0].name,doc.uni);
  assert.equal(lookup('ТДЮУ')[0].name,'Toshkent davlat yuridik universiteti');
  assert.match(lookup('Тошкент давлат иқтисодиёт')[0].name,/iqtisodiyot/);
  assert.match(lookup('Қорақалпоқ')[0].name,/Qoraqalpoq/);
  assert.equal(normalize('Farg\x60ona'),normalize('Фарғона'));
  assert.ok(lookup('TATU Samarqand')[0].name.includes('Samarqand'));
  const groups=['Davlat','Nodavlat','Xorijiy'];
  assert.equal(groups.reduce((sum,g)=>sum+lookup('',g).length,0),all.length);
  assert.equal(lookup('WIUT','Davlat').length,0);
  assert.equal(lookup('Maxsus sinov OTM').length,0);
});

test('Suggested subjects and topics depend on the selection and allow custom text',()=>{
  const uni=lookup('TATU')[0].name;
  assert.equal(subjects(uni)[0],'Dasturlash');
  assert.equal(subjects(uni,'Математика')[0],'Matematika');
  assert.ok(subjects(uni).length>=97);
  assert.match(topics(doc.subject)[0],/Kasr-chiziqli/);
  assert.match(topics('Maxsus fan')[0],/Maxsus fan/);
  assert.equal(new Set(tasks.map(t=>t[0])).size,17);
  for(const id of ['mustaqil','referat','kurs','other'])assert.ok(task(id));
});

test('Paper length includes front matter and references, never passes title-page fields to AI',()=>{
  for (let pages=5;pages<=30;pages++) {
    const work={...blank(),topic:doc.title,pages:String(pages),author:'PRIVATE_A',group:'PRIVATE_B',
      faculty:'PRIVATE_C',teacher:'PRIVATE_D',city:'PRIVATE_E',sources:'Talaba bergan manba'};
    const sections=contents(outline(work,task('mustaqil')),work.sources);
    assert.equal(sections.length+1,pages);
    assert.equal(sections[0].title,'Mundarija');
    assert.equal(sections.at(-1).text,work.sources);
    const jobs=buildJobs(work,task('mustaqil'),doc.subject);
    assert.equal(jobs.flatMap(j=>j.segment).length,pages-3);
    assert.equal(jobs.length,pages-3);
    assert.ok(jobs.every(j=>j.segment.length===1&&!j.prompt.includes('<<<BET>>>')));
    assert.doesNotMatch(JSON.stringify(jobs),/PRIVATE_/);
    assert.ok(jobs.every(j=>j.prompt.includes(doc.subject)&&j.prompt.includes(doc.title)));
  }
});

test('Incomplete responses can be retried without accepting a partial batch',()=>{
  const first=buildJobs(blank(),task('referat'),doc.subject)[0];
  assert.throws(()=>parsePart(first,'Bitta bo‘lim'),/to‘liq/);
  const slideJob=buildJobs({...blank(),slides:'3'},task('slides'),doc.subject)[0];
  assert.throws(()=>parsePart(slideJob,'Bitta slayd'),/to‘liq/);
  const two=parsePart(slideJob,'**Kirish**\nBirinchi\n<<< BET >>>\nXulosa\nIkkinchi');
  assert.deepEqual(two.map(p=>p.title),['Kirish','Xulosa']);
  const tests=buildJobs({...blank(),questions:'100'},task('test'),doc.subject);
  assert.equal(tests.length,10);
  const answers=Array.from({length:10},(_,i)=>'|Savol '+i+'|A1|B1|C1|D1|B|');
  const batch=parsePart(tests.at(-1),answers.join('\n'));
  assert.match(batch.at(-1).title,/^100\. /);
  assert.match(batch[0].text,/Javob — B/);
  assert.throws(()=>parsePart(tests[0],answers[0]));
  const slides=buildJobs({...blank(),slides:'20'},task('slides'),doc.subject);
  assert.equal(slides.flatMap(s=>s.segment).length,19);
});

test('Chart values, calendar escaping and reminder',()=>{
  assert.deepEqual(chartValues('A = -1,2\nB = 2'),[['A',-1.2],['B',2]]);
  assert.throws(()=>chartValues('B = 2'));
  assert.throws(()=>chartValues('A = NaN\nB = 2'));
  const ics=slotsToCalendar([{id:'one',subject:doc.subject,date:'2027-01-03',time:'10:00',room:'A, B\nC'}]);
  assert.match(ics,/TRIGGER:-PT15M/);
  assert.ok(ics.includes('A\\, B C'));
  assert.match(ics,/END:VCALENDAR\r\n$/);
});

test('Exports produce real binary documents and reject invalid formats and overlong fields',async()=>{
  for(const format of ['docx','pdf','pptx','xlsx']){
    const bytes=await makeFile(format,normalizeDoc(doc,format));
    assert.ok(bytes.length>1000);
    assert.ok(Buffer.from(bytes).toString('ascii',0,4).startsWith(format==='pdf'?'%PDF':'PK'));
  }
  assert.throws(()=>normalizeDoc(doc,'__proto__'));
  assert.throws(()=>normalizeDoc({...doc,rows:[[{formula:'A1'}]]},'xlsx'));
  assert.throws(()=>normalizeDoc({...doc,title:'X'.repeat(251)},'docx'));
  assert.throws(()=>normalizeDoc({...doc,parts:[]},'pdf'));
});

function testLaunch(t){
  const token='123:local_test_only';
  const previous=process.env.TELEGRAM_BOT_TOKEN;
  process.env.TELEGRAM_BOT_TOKEN=token;
  t.after(()=>{if(previous===undefined)delete process.env.TELEGRAM_BOT_TOKEN;else process.env.TELEGRAM_BOT_TOKEN=previous});
  const data=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:12345})});
  const secret=createHmac('sha256','WebAppData').update(token).digest();
  data.set('hash',createHmac('sha256',secret).update([...data].map(([k,v])=>k+'='+v).join('\n')).digest('hex'));
  return data.toString();
}

test('Only signed launches can export, sending uses the verified user ID and a separate explicit request',async t=>{
  const initData=testLaunch(t);
  const recipients=[];
  t.mock.method(globalThis,'fetch',async (url,{body})=>{
    recipients.push([url.endsWith('/sendDocument'),body.get('chat_id'),body.get('document').name]);
    return {ok:true,json:async()=>({ok:true})};
  });
  async function send(body){
    const res={setHeader(){},status(s){this.code=s;return this},json(b){this.result=b},send(b){this.result=b}};
    await exportDocument({method:'POST',body:{document:doc,format:'docx',...body}},res);
    return res;
  }
  assert.equal((await send({toSelf:true})).code,401);
  assert.equal((await send({initData:initData.replace('12345','12347'),toSelf:true})).code,401);
  assert.equal((await send({initData,format:'invalid'})).code,400);
  assert.ok((await send({initData})).result.length>1000);
  assert.equal(recipients.length,0);
  assert.equal((await send({initData,toSelf:true,chat_id:6789})).code,200);
  assert.deepEqual(recipients,[[true,'12345','Vibe-Talaba.docx']]);
});

function studentRequest(options={}) {
  const job=buildJobs({...blank(),topic:'O‘rtacha qiymat'},task('mustaqil'),'Statistika')[0];
  return {job,prompt:job.prompt,mode:blank().provider,initData:'test',signal:new AbortController().signal,...options};
}
const complete='Kirish\nO‘rta arifmetik qiymatni topish uchun kuzatilgan qiymatlarni qo‘shamiz va yig‘indini kuzatuvlar soniga bo‘lamiz.';
const conclusion='Xulosa\nO‘rtacha qiymatning o‘zi tarqoqlikni ifodalamaydi. Natijani talqin qilishda boshqa ko‘rsatkichlar bilan ham solishtirish lozim.';

test('Talaba recovers from an upstream 502 through the real chat handler and exports only the complete answer',async t=>{
  const initData=testLaunch(t);
  const old=process.env.EXPERIENTIAL_API_KEY;
  process.env.EXPERIENTIAL_API_KEY='local-test-only';
  t.after(()=>{if(old===undefined)delete process.env.EXPERIENTIAL_API_KEY;else process.env.EXPERIENTIAL_API_KEY=old});
  const requests=[],models=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    if(url==='/api/ai-chat'){
      const body=JSON.parse(options.body);
      requests.push(body);
      const res={setHeader(){},status(s){this.code=s;return this},json(d){return Response.json(d,{status:this.code})}};
      return aiChat({method:'POST',body},res);
    }
    if(url.endsWith('/models'))return Response.json({data:[
      {id:'gpt-6-luna:free'},{id:'deepseek-flash-latest:free'},{id:'deepseek-flash-latest'},
    ]});
    assert.ok(url.endsWith('/chat/completions'));
    const req=JSON.parse(options.body);
    models.push(req.model);
    assert.ok(options.signal);
    if(models.length===1)return Response.json({error:{}},{status:502});
    return Response.json({choices:[{message:{content:models.length===2?complete:conclusion}}]});
  });
  const result=await requestPart(studentRequest({initData}));
  assert.deepEqual(models,['gpt-6-luna:free','deepseek-flash-latest:free']);
  assert.deepEqual(requests.map(r=>[r.scope,r.retry]),[['talaba',false],['talaba',true]]);
  assert.equal(requests[0].message,requests[1].message);
  assert.equal(result.provider,'flash');
  assert.deepEqual(result.parts.map(p=>p.title),['Kirish']);
  const job=buildJobs({...blank(),topic:'O‘rtacha qiymat'},task('mustaqil'),'Statistika')[1];
  const last=await requestPart(studentRequest({initData,preferred:result.provider,job,prompt:job.prompt}));
  assert.equal(models[2],'deepseek-flash-latest:free');
  assert.notEqual(requests[2].message,requests[0].message);
  const data={...doc,subject:'Statistika',title:'O‘rtacha qiymat',parts:contents([...result.parts,...last.parts],'')};
  assert.deepEqual(data.parts.map(p=>p.title),['Mundarija','Kirish','Xulosa','Foydalanilgan adabiyotlar']);
  for(const format of ['docx','pdf']){
    const bytes=await makeFile(format,normalizeDoc(data,format));
    assert.ok(bytes.length>1000);
  }
  await assert.rejects(requestPart(studentRequest({initData:'invalid'})),/tasdiqlanmagan/);
  assert.equal(requests.length,4);
  assert.equal(models.length,3);
});

test('Retry malformed batches once, honor a fixed model, never repeat login, payment or quota errors',async t=>{
  let replies=[],attempts=[];
  t.mock.method(globalThis,'fetch',async (_,opts)=>{
    attempts.push(JSON.parse(opts.body).provider);
    const [status,data]=replies.shift();
    return Response.json(data,{status});
  });
  replies=[[200,{reply:'Faqat kirish'}],[200,{reply:complete}]];
  const batch=await requestPart(studentRequest({mode:'flash'}));
  assert.deepEqual(attempts,['flash','flash']);
  assert.equal(batch.parts.length,1);
  attempts=[];
  replies=[[503,{code:'MODEL_UNAVAILABLE'}],[200,{reply:complete}]];
  await requestPart(studentRequest());
  assert.deepEqual(attempts,['gpt','flash']);
  for(const status of [400,401,403,413,429,503]){
    attempts=[];replies=[[status,{error:'Stop here'}]];
    await assert.rejects(requestPart(studentRequest()),/Stop here/);
    assert.equal(attempts.length,1);
  }
  attempts=[];replies=[[502,{}],[504,{}]];
  await assert.rejects(requestPart(studentRequest()),/javob bermadi/);
  assert.deepEqual(attempts,['gpt','flash']);
  await assert.rejects(requestPart(studentRequest({mode:'deepseek'})),/AI modelini/);
  assert.equal(attempts.length,2);
});

test('An aborted AI request cannot send a backup or insert a late reply',async t=>{
  const cancel=new AbortController();
  const mock=t.mock.method(globalThis,'fetch',async (_,opts)=>{
    cancel.abort();
    assert.ok(opts.signal.aborted);
    return Response.json({reply:complete});
  });
  await assert.rejects(requestPart(studentRequest({signal:cancel.signal})),{name:'AbortError'});
  await assert.rejects(requestPart(studentRequest({signal:cancel.signal})),{name:'AbortError'});
  assert.equal(mock.mock.callCount(),1);
});

test('A stalled request is aborted before its single fallback',async t=>{
  const deadlines=[];
  t.mock.method(globalThis,'setTimeout',(fn,ms)=>{
    deadlines.push(ms);queueMicrotask(fn);return 123;
  });
  const mock=t.mock.method(globalThis,'fetch',(_,opts)=>new Promise((resolve,reject)=>{
    opts.signal.addEventListener('abort',()=>reject(opts.signal.reason));
  }));
  await assert.rejects(requestPart(studentRequest()),/kutish vaqti tugadi/);
  assert.equal(mock.mock.callCount(),2);
  assert.deepEqual(deadlines,[45000,45000]);
});

test('A cached catalog failure can recover and a truncated reply is never a finished paper',async t=>{
  const initData=testLaunch(t);
  const old=process.env.EXPERIENTIAL_API_KEY;
  process.env.EXPERIENTIAL_API_KEY='local-test-catalog';
  t.after(()=>{if(old===undefined)delete process.env.EXPERIENTIAL_API_KEY;else process.env.EXPERIENTIAL_API_KEY=old});
  let catalogs=0,completions=0;
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    if(url==='/api/ai-chat'){
      const res={setHeader(){},status(s){this.code=s;return this},json(d){return Response.json(d,{status:this.code})}};
      return aiChat({method:'POST',body:JSON.parse(options.body)},res);
    }
    if(url.endsWith('/models')){
      if(++catalogs===1)return Response.json({},{status:502});
      return Response.json({data:[{id:'gpt-6-luna:free'},{id:'deepseek-flash-latest:free'}]});
    }
    ++completions;
    return Response.json({choices:[{message:{content:complete},finish_reason:'length'}]});
  });
  await assert.rejects(requestPart(studentRequest({initData})),/oxirigacha/);
  assert.equal(catalogs,2);
  assert.equal(completions,1);
  const paid=await fetch('/api/ai-chat',{body:JSON.stringify({scope:'talaba',initData,message:'Test',provider:'deepseek'})});
  assert.equal(paid.status,400);
  assert.equal(completions,1);
});
