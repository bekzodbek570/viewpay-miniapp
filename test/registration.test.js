import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createProfileHandler,checkStore} from '../api/profile.js';
import {calendarDay,dateError} from '../web/birth-date.js';

const now=Date.parse('2026-12-20T22:06:00Z');
const form={first:'Akmal',last:'O‘ktamov',birthDate:'2000-12-21'};
function service(){
  const records=new Map(),directory=new Map(),events=[];
  const store={
    async get(k){return records.get(k)??null},
    async put(k,v,replace=false){if(!replace&&records.has(k))return false;records.set(k,v);return true},
    async remove(k){records.delete(k)},
  };
  const legacy={
    async read(id){return directory.get(id)},
    async save(id,p){directory.set(id,p);events.push(p)},
    async list(){return [...directory.values()]},
    async remove(id){directory.delete(id)}
  };
  const handler=createProfileHandler({now:()=>now,open:async()=>({store,legacy}),
    verify:auth=>auth==='test-a'?{id:1}:auth==='test-b'?{id:2}:null});
  async function send(body={},initData='test-a',method='POST'){
    const req={method,body:{initData,minutesEast:180,...body}};
    const res={code:200,headers:{},setHeader(k,v){this.headers[k]=v},status(c){this.code=c;return this},json(b){this.data=b;return this}};
    return handler(req,res);
  }
  return {send,store,legacy,records,directory,events};
}
test('Calendar validation includes leap days, midnight, and the eighteenth birthday',()=>{
  assert.equal(calendarDay(now,180),'2026-12-21');
  assert.equal(calendarDay(now,-300),'2026-12-20');
  assert.equal(calendarDay(now,9999),'2026-12-20');
  assert.equal(dateError('2008-12-21','2026-12-21'),'');
  assert.match(dateError('2008-12-22','2026-12-21'),/18/);
  assert.equal(dateError('2000-02-29','2026-02-28'),'');
  for(const date of ['1900-02-29','2001-02-29','2001-04-31','2007-00-05','2001-01-00','0000-01-02','2027-01-01','1998-1-2','',{},null]){
    assert.ok(dateError(date,'2026-12-21'));
  }
});
test('Only authenticated accounts can read or save, and initial registration must have a valid date',async()=>{
  const {send,records}=service();
  for(const action of ['get','save','remove']){
    assert.equal((await send({...form,action},'invalid')).code,401);
  }
  for(const birthDate of [undefined,null,'2001-02-29','2030-01-03','2015-03-05','no-date']){
    assert.equal((await send({...form,birthDate})).code,400);
  }
  assert.equal((await send({first:'Aziz',last:'Valiyev'})).code,400);
  assert.equal((await send({...form,last:''})).code,400);
  assert.equal(records.size,0);
});
test('A legacy registration can add just the date, return on another device, and get a private local-day greeting',async()=>{
  const {send,records,directory,events}=service();
  directory.set(1,{first:form.first,last:form.last,photo_url:'https://example.org/a.jpg'});
  const old=await send({action:'get'});
  assert.equal(old.data.registered,false);
  assert.equal(old.data.first,form.first);
  const added=await send({...form,photo_url:old.data.photo,id:2});
  assert.equal(added.code,200);
  assert.equal(added.data.birthdayToday,true);
  assert.equal(records.get('members/1').birthDate,form.birthDate);
  assert.equal(records.has('members/2'),false);
  assert.deepEqual(Object.keys(events[0]).sort(),['first','last','photo_url']);
  const next=await send({action:'get',minutesEast:-300});
  assert.equal(next.data.registered,true);
  assert.equal(next.data.birthdayToday,false);
  assert.equal(next.data.photo,'https://example.org/a.jpg');
  assert.equal((await send({action:'get',id:1},'test-b')).data.registered,false);
  for(const result of [old,added,next]){
    assert.match(result.headers['Cache-Control'],/no-store/);
    assert.doesNotMatch(JSON.stringify(result.data),/2000|birthDate|age"|tg_id/i);
  }
});
test('Anonymous bulk directory access returns no names, photos or private fields',async()=>{
  const {send,directory}=service();
  directory.set(1,{...form,age:26,tg_id:'1',birth_year:2000,photo_url:null});
  const result=await send({},'','GET');
  assert.equal(result.code,403);
  assert.doesNotMatch(JSON.stringify(result.data),/Akmal|O‘ktamov|2000|photo_url/);
});
test('Profile changes preserve the date and photo, corrections are private, removal is account-scoped',async()=>{
  const {send,records,directory}=service();
  await send({...form,photo_url:'https://example.org/a.jpg'});
  await send(form,'test-b');
  assert.equal((await send({first:'Aziz',last:'Valiyev'})).code,200);
  assert.equal(records.get('members/1').birthDate,form.birthDate);
  assert.equal((await send({photo_url:'https://example.org/b.jpg'})).code,200);
  assert.equal((await send({birthDate:''})).code,400);
  const updated=await send({birthDate:'1999-02-12'});
  assert.equal(updated.data.birthdayToday,false);
  assert.equal(updated.data.first,'Aziz');
  assert.equal(updated.data.photo,'https://example.org/b.jpg');
  assert.equal(records.get('members/1').birthDate,'1999-02-12');
  assert.equal((await send({action:'remove',id:2})).code,200);
  assert.equal(records.has('members/1'),false);
  assert.equal(directory.has(1),false);
  assert.equal(records.has('members/2'),true);
});
test('No false success on persistence failure and no private data in errors',async()=>{
  const {send,store,legacy,records}=service();
  const put=store.put;
  store.put=async()=>{throw new Error(form.birthDate)};
  const failure=await send(form);
  assert.equal(failure.code,503);
  assert.doesNotMatch(failure.data.error,/2000/);
  assert.equal(records.size,0);
  store.put=put;
  legacy.read=async()=>{throw new Error('optional table missing')};
  assert.equal((await send({action:'get'})).data.registered,false);
  assert.equal((await send(form)).data.registered,true);
});
test('Readiness checks never use a real registration and remove the temporary record',async()=>{
  const {store,records,send}=service();
  await send(form);
  await checkStore(store);
  assert.deepEqual([...records.keys()],['members/1']);
  assert.equal(records.get('members/1').birthDate,form.birthDate);
});

test('Signed website navigation validates the profile silently, and failed checks remain blocking and retryable',async t=>{
  const {registration}=await import('../web/registration.js');
  const account={initData:'test-a',initDataUnsafe:{user:{id:1}}};
  const profile={ok:true,registered:true,id:1,first:'Akmal',last:'O‘ktamov',photo:null};
  const storage=new Map(),created=[],changes=[];
  let current;
  const previous=new Map();
  for(const [key,value] of Object.entries({
    window:{VIBE_WEB:{account}},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    document:{body:{append(d){d.isConnected=true;current=d}},createElement(){
      const button={},paragraph={};
      const d={showModal(){this.open=true},close(){this.open=false},remove(){this.isConnected=false;current=null},setAttribute(){},querySelector:s=>s==='button'?button:paragraph};
      created.push(d);return d;
    }},
  })){previous.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,writable:true,value})}
  t.after(()=>{for(const [k,v] of previous){if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k]}});
  const requests=[];
  t.mock.method(globalThis,'fetch',async(path,options)=>new Promise(resolve=>requests.push({path,body:JSON.parse(options.body),resolve})));
  const make=()=>registration({account:()=>account,auth:()=>account.initData,onChange:p=>changes.push(p)});
  const first=make(),checking=first.start();
  assert.equal(first.start(),checking);
  await Promise.resolve();
  assert.equal(requests.length,1);
  assert.equal(requests[0].path,'/api/profile');
  assert.equal(requests[0].body.initData,'test-a');
  assert.equal(created.length,0);
  requests[0].resolve(Response.json(profile));
  await checking;
  assert.equal(created.length,0);
  assert.equal(changes.length,1);
  const retry=make().start();
  await Promise.resolve();
  requests[1].resolve(Response.json({error:'Sinov xatosi'},{status:503}));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(current.open,true);
  assert.match(current.innerHTML,/Profil ochilmadi/);
  assert.equal(current.querySelector('p').textContent,'Sinov xatosi');
  let finished=false;retry.then(()=>finished=true);
  await Promise.resolve();
  assert.equal(finished,false);
  current.querySelector('button').onclick();
  await Promise.resolve();
  assert.equal(requests.length,3);
  requests[2].resolve(Response.json(profile));
  await retry;
  assert.equal(finished,true);
  assert.equal(current,null);
  assert.equal(created.length,1);
});
