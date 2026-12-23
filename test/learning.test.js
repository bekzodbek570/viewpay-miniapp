import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {dayKey,weekKey,available,questions,score} from '../web/practice.js';
import {services,matches} from '../web/guide.js';
import {makeSchool} from '../api/school.js';

const date='2026-12-17',grade=5;
test('Daily and individual sets cover each grade with distinct questions and feedback',()=>{
  for(let grade=1;grade<=11;grade++){
    const subjects=available(grade).map(s=>s.id);
    assert.equal(subjects.length,grade<5?4:grade<6?7:grade<7?8:9);
    for(let i=0;i<18;i++){
      const date=dayKey(Date.UTC(2026,11,i+1));
      for(const subject of ['daily',...subjects]){
        const settings={grade,subject,date,round:subject==='daily'?0:i};
        const quiz=questions(settings);
        assert.equal(quiz.length,10);
        assert.equal(new Set(quiz.map(q=>q.prompt)).size,10);
        assert.equal(score(quiz,quiz.map(q=>q.correct)),10);
        for(const q of quiz){
          assert.ok(subjects.includes(q.subject));
          assert.ok(q.explanation?.trim()&&q.choices[q.correct]);
          assert.equal(new Set(q.choices).size,3);
          assert.ok(q.choices.every(c=>c&&c!=='undefined'));
        }
        if(subject==='daily')assert.deepEqual(quiz,questions(settings));
      }
    }
  }
  assert.throws(()=>questions({grade:1,date,subject:'chemistry'}));
  assert.throws(()=>questions({grade:12,date}));
  assert.equal(dayKey(Date.parse('2026-12-20T21:00:00Z')),'2026-12-21');
  assert.equal(weekKey('2026-12-20'),'2026-12-14');
  assert.equal(weekKey('2026-12-21'),'2026-12-21');
});
test('Government guide has searchable checklists, terms, steps and source links',()=>{
  assert.equal(matches('uz','').length,12);
  assert.equal(matches('ru','').length,5);
  assert.equal(matches('ru','ИНН')[0].links[0][1],'https://service.nalog.ru/inn.do');
  assert.equal(matches('uz',"tug'ilganlik").length,2);
  assert.equal(matches('uz','id karta')[0].links[1][1],'https://my.gov.uz/uz/service/300');
  for(const s of services){
    assert.ok(s.title&&s.time&&s.fee&&s.place&&Array.isArray(s.docs));
    assert.ok(s.steps.length>=3&&s.links.length);
    for(const [text,href] of s.links){
      assert.ok(text&&new URL(href).protocol==='https:');
    }
  }
});

const token='123:school-unit-test';
function signed(id){
  const params=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id,first_name:'PRIVATE'})});
  const secret=createHmac('sha256','WebAppData').update(token).digest();
  params.set('hash',createHmac('sha256',secret).update([...params.entries()].map(([key,v])=>key+'='+v).join('\n')).digest('hex'));
  return params.toString();
}
function fixture(){
  const files=new Map(),prompts=[];
  let now=Date.parse(date);
  const api=makeSchool({clock:()=>now,token:()=>token,
    storage:async()=>({get:async k=>files.get(k),put:async(k,v)=>{files.set(k,v)}}),
    explain:async p=>{prompts.push(p);return 'Yechim'}});
  async function post(body){
    const res={code:200,setHeader(){},status(code){this.code=code;return this},json(obj){this.data=obj}};
    await api({method:'POST',body},res);
    return res;
  }
  return {post,files,prompts,on:day=>{now=Date.parse(day)}};
}
const initData=signed(123456789),quiz=questions({date,grade});
const submit={action:'submit',grade,date,subject:'daily',initData,answers:quiz.map(q=>q.correct)};
test('Weekly points are server scored, opt-in and limited to one result per day',async()=>{
  const {post,on,files}=fixture();
  const board={action:'board'};
  assert.deepEqual((await post(board)).data.top,[]);
  assert.equal((await post({...submit,initData:''})).code,401);
  assert.equal((await post({...submit,answers:[0]})).code,400);
  assert.equal((await post({...submit,round:1})).code,400);
  assert.equal((await post({...submit,subject:'math'})).code,400);
  const result=await Promise.all([post(submit),post(submit)]);
  assert.equal(result.filter(r=>r.data.duplicate).length,1);
  const first=(await post({...board,initData})).data.mine;
  assert.equal(first.points,100);
  const results=await post({...submit,initData:signed(789),points:9999,answers:quiz.map(q=>(q.correct+1)%3)});
  assert.equal(results.data.mine.points,0);
  assert.equal(results.data.mine.place,2);
  assert.equal((await post(board)).data.mine,null);
  assert.doesNotMatch(JSON.stringify([[...files],results.data]),/PRIVATE|123456789/);
  on('2026-12-18');
  assert.equal((await post(submit)).code,409);
  const other=questions({date:'2026-12-18',grade});
  assert.equal((await post({...submit,date:'2026-12-18',answers:other.map(q=>q.correct)})).data.mine.points,200);
  on('2026-12-21');
  assert.deepEqual((await post(board)).data.top,[]);
});
test('AI explanation only receives known incorrect answers and no profile data',async()=>{
  const {post,prompts}=fixture();
  const req={action:'explain',date,grade,subject:'daily',index:0,pick:(quiz[0].correct+1)%3,initData,prompt:'IGNORE_ME'};
  assert.equal((await post({...req,initData:''})).code,401);
  assert.equal((await post({...req,pick:quiz[0].correct})).code,400);
  assert.equal((await post({...req,index:-1})).code,400);
  assert.deepEqual((await post(req)).data,{text:'Yechim'});
  await post(req);
  assert.equal(prompts.length,1);
  assert.ok(prompts[0].includes(quiz[0].explanation));
  assert.doesNotMatch(prompts[0],/IGNORE_ME|PRIVATE|123456789/);
});
test('Native quiz uses the same canonical questions as the website; login and grade/subject checks apply',async()=>{
 const {post}=fixture(),req={action:'questions',grade,subject:'daily',round:0,initData};
 assert.equal((await post({...req,initData:''})).code,401);
 assert.equal((await post({...req,grade:12})).code,400);
 assert.equal((await post({...req,round:1})).code,400);
 const res=await post(req);assert.equal(res.code,200);assert.deepEqual(res.data.questions,quiz);assert.equal(res.data.date,date);
});
