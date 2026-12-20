import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {makeLife} from '../api/life.js';
import {play,challenges,boost,dayKey,eventOf,project,today,tasks,RuleError} from '../web/life-game.js';

const start={type:'start',face:2,city:1,job:0,name:1};
const day='2026-12-20';
const solve=(p,id)=>({type:'finish',id,answers:challenges(p,id).map(q=>q.correct)});
const move=(p,action)=>play(p,{...action,version:p.version,day:p.day},{day:p.day});
const init=()=>play(null,start,{day});
test('Life activities have deterministic, complete answer sets and feedback',()=>{
  for(let i=0;i<36;i++){
    const player={...init(),day:dayKey(Date.UTC(2026,11,i+1)),job:i%3};
    for(const [id,count] of Object.entries({work:3,math:1,read:2,words:10,duel:5,job0:5,job1:5,job2:5})){
      const qs=challenges(player,id);
      assert.equal(qs.length,count);
      assert.deepEqual(qs,challenges(player,id));
      for(const q of qs){
        assert.ok(q.choices[q.correct]&&q.explanation&&q.prompt);
        if(id==='read')assert.ok(q.passage);
        assert.equal(new Set(q.choices).size,3);
      }
    }
  }
});
test('Life rewards and purchases follow progress, job training and the daily clock',()=>{
  const buy=id=>({type:'buy',id});
  const p=init();
  assert.throws(()=>play(null,{...start,job:4},{day}),RuleError);
  assert.throws(()=>move(p,buy('house')),RuleError);
  assert.throws(()=>move(p,{...solve(p,'math'),answers:[(solve(p,'math').answers[0]+1)%3]}),RuleError);
  const first=move(p,solve(p,'math'));
  assert.equal(first.cash,500);
  assert.equal(p.cash,200);
  assert.throws(()=>move(first,solve(first,'math')),RuleError);
  let next=move(first,buy('house'));
  assert.equal(next.cash,0);
  assert.deepEqual(next.assets,['house']);
  assert.throws(()=>move(next,{type:'job',job:1}),RuleError);
  next=move(next,solve(next,'job1'));
  assert.equal(next.job,1);
  assert.equal(next.cash,5000);
  assert.throws(()=>move(next,buy('shop2')),RuleError);
  assert.throws(()=>move(next,buy('house')),RuleError);
  next=move(move(next,buy('shop1')),buy('car'));
  assert.equal(boost(next),400);
  assert.equal(tasks(next)[1].reward,850);
  next=move(next,solve(next,'work'));
  assert.equal(next.cash,2150);
  next=move(next,{type:'finish',id:'story',pick:1});
  next=move(next,{type:'plant'});
  assert.equal(next.trees,2);
  assert.throws(()=>move(next,{type:'plant'}),RuleError);
  assert.equal(project(5).goal,15);
  const tomorrow=today(next,'2026-12-21');
  assert.deepEqual(tomorrow.assets,next.assets);
  assert.deepEqual(tomorrow.done,[]);
  assert.throws(()=>move(tomorrow,solve(tomorrow,'job1')),RuleError);
  assert.equal(move(tomorrow,solve(tomorrow,'math')).cash,2550);
  assert.throws(()=>play(next,{...solve(next,'words'),day,version:next.version},{day:tomorrow.day}),RuleError);
});

const token='123:life-test-only';
function signed(id){
  const params=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id,first_name:'PRIVATE'})});
  const secret=createHmac('sha256','WebAppData').update(token).digest();
  params.set('hash',createHmac('sha256',secret).update([...params.entries()].map(([key,v])=>key+'='+v).join('\n')).digest('hex'));
  return params.toString();
}
function fixture(generate){
  const files=new Map();
  let now=Date.parse(day),offline=false;
  const create=()=>makeLife({clock:()=>now,token:()=>token,generate,
    storage:async()=>({get:async k=>files.get(k),put:async(k,v)=>{
      if(offline)throw Error('offline');
      files.set(k,structuredClone(v));
    }})});
  let api=create();
  async function post(action,id,move){
    const res={code:200,setHeader(){},status(code){this.code=code;return this},json(obj){this.data=obj}};
    await api({method:'POST',body:{action,initData:id?signed(id):'',move}},res);
    return res;
  }
  return {post,files,on:d=>{now=Date.parse(d)},offline:value=>{offline=value},restart:()=>{api=create()}};
}
test('Life saves are private and authoritative, reject replay and survive restart or a failed write',async()=>{
  const {post,files,restart,offline}=fixture();
  const id=12345678;
  assert.equal((await post('move',null,start)).code,401);
  assert.equal((await post('load')).code,401);
  assert.equal((await post('load',id)).data.player,null);
  const first=(await post('move',id,{...start,cash:1000000})).data;
  assert.equal(first.player.cash,200);
  const cmd={...solve(first.player,'words'),day,version:1,reward:999999};
  const results=await Promise.all([post('move',id,cmd),post('move',id,cmd)]);
  assert.deepEqual(results.map(r=>r.code).sort(),[200,409]);
  restart();
  const restored=(await post('load',id)).data;
  assert.equal(restored.player.cash,700);
  assert.equal(restored.alias,first.alias);
  offline(true);
  assert.equal((await post('move',id,{type:'buy',id:'house',day,version:2})).code,503);
  assert.equal((await post('load',id)).data.player.cash,700);
  assert.doesNotMatch(JSON.stringify([...files]),/12345678|PRIVATE|initData/);
});
test('Life challenges compare separate users only and ranks are public pseudonyms',async()=>{
  const {post,on}=fixture();
  const a=12345678,b=98765432;
  await post('move',a,start);await post('move',b,{...start,city:15});
  const quiz=solve(init(),'duel');
  const first=(await post('move',a,{...quiz,day,version:1})).data;
  const second=(await post('move',b,{...quiz,answers:quiz.answers.map(n=>(n+1)%3),day,version:1})).data;
  const compare={type:'compare',day,version:2,code:first.code,opponent:4};
  assert.equal((await post('move',a,compare)).code,409);
  const done=(await post('move',b,compare)).data.player;
  assert.deepEqual([done.duel,done.rival,done.cash],[0,5,1200]);
  assert.equal((await post('move',b,{...compare,version:3})).code,409);
  const winner=(await post('move',a,{...compare,code:second.code})).data.player;
  assert.equal(winner.rival,0);
  await post('move',a,{type:'plant',day,version:3});
  const {world}= (await post('city',a)).data;
  assert.deepEqual([world.all.count,world.country.count,world.city.count,world.all.mine,world.trees],[2,1,1,1,1]);
  const publicData=(await post('city')).data;
  assert.equal(publicData.world.city,null);
  assert.doesNotMatch(JSON.stringify(publicData),/12345678|98765432|PRIVATE|initData|cash|duel|code/);
  on('2026-12-21');
  const tomorrow=(await post('load',a)).data;
  assert.equal(tomorrow.code,null);
  assert.equal(tomorrow.player.rival,undefined);
  assert.equal(tomorrow.player.xp,40);
});
test('Life daily event caches one request per day and has an offline fallback',async()=>{
  let calls=0;
  const {post,on}=fixture(async()=>{calls++;throw Error('offline')});
  const events=await Promise.all([post('story'),post('story')]);
  assert.equal(calls,1);
  assert.deepEqual(events[0].data.event,eventOf(day));
  on('2026-12-21');
  await post('story');
  assert.equal(calls,2);
});
