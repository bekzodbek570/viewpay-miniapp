import {createHash,randomBytes,randomInt} from 'node:crypto';
import {prepareRegistration} from '../profile.js';
import {questions} from '../../web/practice.js';

const root='website/vcoin/';
export const periods=[1,3,6,12,24];
const defaultPrices=[300,810,1500,2700,4800];
const dayOf=t=>new Date(t+5*3600000).toISOString().slice(0,10);
const daily=[
  {id:'math',title:'Tezkor hisob',grade:5,reward:3},
  {id:'english',title:'Ingliz tili',grade:6,reward:3},
  {id:'world',title:'Bilim sinovi',grade:7,reward:4},
];
function available(row,day){
  const done=row.day===day?row.done:[];
  return daily.map(({id,title,reward})=>({id,title,reward,done:done.includes(id)}));
}
function apply(row,event){
  const next={...row,version:event.version,balance:row.balance+event.delta,until:event.until??row.until};
  if(event.type==='task'){
    next.done=[...(row.day===event.day?row.done:[]),event.task];next.day=event.day;
  }
  next.history=[{...event,balance:next.balance},...row.history].slice(0,20);
  return next;
}
const fresh=()=>({version:0,balance:0,until:0,history:[]});
const hash=value=>createHash('sha256').update(String(value)).digest('hex');
const amount=v=>Number.isSafeInteger(v)&&v>0&&v<=100000000;
const stale='Ma’lumot yangilandi. Hamyonni qayta oching.';
class WalletError extends Error{
  constructor(code,message){super(message);this.code=code}
}
function check(condition,code=400,message='Ma’lumotni tekshiring.'){
  if(!condition)throw new WalletError(code,message);
}
// Calendar months in Uzbekistan. Clamp the day for February and short months.
export function addMonths(time,months){
  const shift=5*3600000,local=new Date(time+shift),day=local.getUTCDate();
  local.setUTCDate(1);local.setUTCMonth(local.getUTCMonth()+months);
  const end=new Date(local);end.setUTCMonth(end.getUTCMonth()+1,0);
  local.setUTCDate(Math.min(day,end.getUTCDate()));
  return local.getTime()-shift;
}
export function createWebsitePremium({open=prepareRegistration,adminId='8728511614',now=Date.now,prices=defaultPrices,pick=randomInt,ownerEmail=()=>process.env.VIBE_ADMIN_GOOGLE_EMAIL}={}){
  const serial=new Map(),badges=new Map(),tickets=new Map();
  async function lock(id,work){
    const previous=serial.get(id)||Promise.resolve();
    const next=previous.catch(()=>{}).then(work);
    serial.set(id,next);
    try{return await next}finally{if(serial.get(id)===next)serial.delete(id)}
  }
  async function plan(store){
    return await store.get(root+'plans')||{revision:0,prices};
  }
  function forSale(p){
    return {revision:p.revision,plans:periods.map((months,i)=>({months,price:p.prices[i]}))};
  }
  function remember(id,until){
    if(badges.size>=500)badges.delete(badges.keys().next().value);
    badges.set(String(id),{until,expires:now()+30000});
  }
  async function ownerEntitlement(store,id){
    if(String(id)===String(adminId))return true;
    const expected=String(ownerEmail()||'').trim().toLowerCase();
    if(!expected)return false;
    const marker=await store.get('direct/admin-owner/'+hash(id));
    return marker?.emailHash===hash(expected);
  }
  async function membership(id){
    if(!id)return {active:false,until:0};
    const {store}=await open();
    if(await ownerEntitlement(store,id))return {active:true,until:0,ownerPremium:true};
    const cached=badges.get(String(id));
    let until=cached?.until||0;
    if(!cached||cached.expires<=now()){
      until=(await store.get(root+'accounts/'+id+'/state'))?.until||0;
      remember(id,until);
    }
    return {active:until>now(),until};
  }
  async function active(id){return (await membership(id)).active}
  function challenge(who,task,day){
    const t=now();
    if(tickets.size>=3000){
      for(const [id,item] of tickets)if(item.expire<=t)tickets.delete(id);
      check(tickets.size<3000||tickets.has(who),429,'Bir oz kutib, qayta urining.');
    }
    const last=tickets.get(who);
    if(last&&last.day===day&&last.task===task.id&&last.expire>t)return last.public;
    const subject=task.id==='world'?['native','geography','history','russian'][pick(4)]:task.id;
    const items=questions({date:day,grade:task.grade,subject,round:pick(1000000)}).slice(0,3);
    const data={ticket:randomBytes(12).toString('hex'),questions:items.map(({prompt,choices})=>({prompt,choices}))};
    tickets.set(who,{day,expire:t+600000,task:task.id,items,public:data});
    return data;
  }
  // Each version is immutable. A create-only write commits the debit and the
  // expiry together. A lost response or a second app instance cannot apply a
  // second operation against the same wallet version.
  async function state(store,id){
    const key=root+'accounts/'+id+'/';
    let row=await store.get(key+'state')||fresh();
    const start=row.version;
    for(;;){
      const next=await store.get(key+'events/'+(row.version+1));
      if(!next)break;
      check(next.version===row.version+1&&Number.isSafeInteger(next.delta),503,stale);
      row=apply(row,next);
      check(Number.isSafeInteger(row.balance)&&row.balance>=0,503,stale);
    }
    if(start!==row.version)check(await store.put(key+'state',row,true),503,stale);
    remember(id,row.until);
    return row;
  }
  async function commit(store,id,row,change,valid){
    const key=root+'accounts/'+id+'/';
    const balance=row.balance+change.delta;
    check(Number.isSafeInteger(balance)&&balance>=0,409,'V Coin yetarli emas.');
    const version=row.version+1;
    const event={...change,version};
    const updated=apply(row,event);
    check(valid(),401,'Saytga qayta kiring.');
    check(await store.put(key+'events/'+version,event,false),409,stale);
    badges.delete(id);
    check(await store.put(key+'state',updated,true),503,stale);
    remember(id,updated.until);
    return updated;
  }
  async function action(store,q,who,valid){
    const admin=who===adminId;
    if(q.action==='plans')return forSale(await plan(store));
    check(who&&valid(),401,'Avval saytga kiring.');
    check(['account','buy','quiz','submit','prices'].includes(q.action));
    if(q.action==='prices')check(admin,403,'Bu amal faqat admin uchun.');
    check((await store.get('members/'+who))?.birthDate,403,'Avval ro‘yxatdan o‘ting.');
    if(q.action==='prices'){
      check(Array.isArray(q.prices)&&q.prices.length===periods.length&&q.prices.every(amount));
      return lock('tariffs',async()=>{
        const current=await plan(store);check(q.revision===current.revision,409,stale);
        const changed={revision:current.revision+1,prices:q.prices};
        check(valid(),401,stale);
        check(await store.put(root+'plans',changed,true),503,stale);
        return forSale(changed);
      });
    }
    const ownerPremium=await ownerEntitlement(store,who);
    if(q.action==='buy')check(!ownerPremium,409,'Sizga egasi sifatida bepul Premium berilgan.');
    return lock(who,async()=>{
      let row=await state(store,who),offer;
      const at=now(),day=dayOf(at);
      if(q.action==='quiz'||q.action==='submit'){
        const task=daily.find(t=>t.id===q.task);
        check(task,400,'Topshiriqni tanlang.');
        check(row.day!==day||!row.done.includes(task.id),409,'Bugungi mukofot olingan.');
        if(q.action==='quiz')return challenge(who,task,day);
        const item=tickets.get(who);
        check(item&&item.day===day&&item.task===task.id&&item.expire>at&&item.public.ticket===q.ticket,
          409,'Savollar muddati tugadi. Topshiriqni yangidan oching.');
        check(Array.isArray(q.answers)&&q.answers.length===item.items.length&&
          q.answers.every(a=>Number.isInteger(a)&&a>=0&&a<3));
        tickets.delete(who);
        const results=item.items.map((v,i)=>({right:v.correct===q.answers[i],explanation:v.explanation}));
        if(!results.every(r=>r.right))return {passed:false,results};
        row=await commit(store,who,row,{type:'task',at,task:task.id,day,delta:task.reward},valid);
        return {passed:true,reward:task.reward,...row,tasks:available(row,day)};
      }
      if(q.action==='buy'){
        await lock('tariffs',async()=>{
          offer=await plan(store);
          const price=offer.prices[periods.indexOf(q.months)];
          check(q.revision===offer.revision&&amount(price)&&q.price===price&&row.version===q.version,409,stale);
          check(row.balance>=price,409,'V Coin yetarli emas.');
          const at=now(),until=addMonths(Math.max(at,row.until),q.months);
          row=await commit(store,who,row,{type:'premium',at,months:q.months,delta:-price,until},valid);
        });
      }else offer=await plan(store);
      return {...row,tasks:available(row,day),active:ownerPremium||row.until>now(),...(ownerPremium?{ownerPremium:true}:{}),admin,...forSale(offer)};
    });
  }
  async function handler(req,res){
    res.setHeader('Cache-Control','private, no-store');
    const who=req.siteViewer?.id&&req.siteActive?.()?String(req.siteViewer.id):null;
    const valid=()=>!!who&&req.siteActive();
    const q=req.body||{};
    try{
      check(q.action==='plans'||who,401,'Avval saytga kiring.');
      const {store}=await open();
      const result=await action(store,q,who,valid);
      check(!who||valid(),401,stale);
      return res.json({ok:true,...result});
    }catch(error){
      if(error instanceof WalletError)return res.status(error.code).json({error:error.message});
      return res.status(503).json({error:'Hamyon holatini tekshirib bo‘lmadi. Sahifani yangilang.'});
    }
  }
  return {handler,active,membership};
}
