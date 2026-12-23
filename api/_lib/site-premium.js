import {createHash,randomBytes,randomInt} from 'node:crypto';
import {prepareRegistration} from '../profile.js';
import {questions} from '../../web/practice.js';
import {isMemberId} from './site-referrals.js';
import {renewtestOwnerAllowed} from './renewtest-update-channel.mjs';
import {createVerifiedGoogleOwnerGate} from './native-update-channel.mjs';

const root='website/vcoin/';
export const periods=[1,3,6,12,24];
// The only purchasable LIVE gifts: fixed VC prices shared with the live UI.
export const liveGiftCatalog=Object.freeze([
  Object.freeze({id:'rose',emoji:'🌹',label:'Atirgul',cost:1}),
  Object.freeze({id:'heart',emoji:'💖',label:'Yurak',cost:5}),
  Object.freeze({id:'star',emoji:'⭐',label:'Yulduz',cost:10}),
  Object.freeze({id:'crown',emoji:'👑',label:'Toj',cost:25}),
]);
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
  // Gift audit identifiers remain in immutable server ledger events, not in
  // the recipient's public wallet response.
  const visible=event.type==='gift'?{version:event.version,type:'gift',at:event.at,delta:event.delta}:
    event.type==='live_gift'?{version:event.version,type:'live_gift',at:event.at,delta:event.delta,kind:event.kind}:event;
  next.history=[{...visible,balance:next.balance},...row.history].slice(0,20);
  return next;
}
const fresh=()=>({version:0,balance:0,until:0,history:[]});
const hash=value=>createHash('sha256').update(String(value)).digest('hex');
const amount=v=>Number.isSafeInteger(v)&&v>0&&v<=100000000;
const stale='Ma’lumot yangilandi. Hamyonni qayta oching.';
export class WalletError extends Error{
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
export function createWebsitePremium({open=prepareRegistration,adminId='8728511614',now=Date.now,prices=defaultPrices,pick=randomInt,ownerEmail=()=>process.env.VIBE_ADMIN_GOOGLE_EMAIL,env=process.env,ownerGate=createVerifiedGoogleOwnerGate({open,env})}={}){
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
  // This is a product/design entitlement only. Require server-established native
  // Google session context (never JSON fields, a name, or ID alone).
  async function ownerDesign(id,req){
    if(env.VIBEGO_NATIVE_OWNER_DESIGN_ENABLED!=='true'||!req||req.siteNative!==true||req.siteAuthProvider!=='google'||String(req.siteViewer?.id)!==String(id)||req.siteActive?.()!==true)return false;
    try{return await renewtestOwnerAllowed({native:true,provider:'google',user:{id}},env,ownerGate)===true&&req.siteActive()===true;}catch{return false;}
  }
  async function membership(id,req){
    if(!id)return {active:false,until:0,isAdmin:false,ownerDesign:false,membershipTier:'free'};
    // Canonical admin authority is independent of complimentary Premium.
    // Callers pass the already-authenticated account or stored author ID.
    const isAdmin=String(id)===String(adminId);
    const {store}=await open();
    const design=await ownerDesign(id,req);
    if(design||await ownerEntitlement(store,id))return {active:true,until:0,ownerPremium:true,isAdmin,ownerDesign:design,membershipTier:isAdmin?'owner':'premium'};
    const cached=badges.get(String(id));
    let until=cached?.until||0;
    if(!cached||cached.expires<=now()){
      until=(await store.get(root+'accounts/'+id+'/state'))?.until||0;
      remember(id,until);
    }
    const active=until>now();
    return {active,until,isAdmin,ownerDesign:false,membershipTier:active?'premium':'free'};
  }
  async function active(id,req){return (await membership(id,req)).active}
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
  // A gift is a separately authorized mint, not a transfer out of an
  // administrator's wallet. The request ID is immutable across recipients.
  // The account event is committed create-only, just like purchase debits.
  // The immutable request remembers the first possible version so a lost
  // response can recover its receipt even after the visible history rolls off.
  const giftRequest=nonce=>root+'gift-requests/'+nonce;
  const giftReceiptKey=nonce=>root+'gift-receipts/'+nonce;
  const giftReceipt=(claim,event)=>({giftId:claim.giftId,recipient:claim.recipient,amount:claim.amount,at:event.at,issuedBy:claim.issuedBy,version:event.version,balanceAfter:event.balanceAfter});
  function sameGift(claim,recipient,value,issuer){
    return claim?.recipient===recipient&&claim.amount===value&&claim.issuedBy===issuer;
  }
  async function findGift(store,claim,row){
    const first=claim.firstVersion,last=row.version;
    check(Number.isSafeInteger(first)&&first>0&&first<=last+1,503,stale);
    // Normally the receipt is already present; this path is only reached
    // after an interrupted receipt write. Never issue again if a very old
    // request cannot be searched within the safe recovery budget.
    check(last-first<1000,503,'Oldingi V Coin amali tekshiruvni talab qiladi. Qayta bermang.');
    const base=root+'accounts/'+claim.recipient+'/events/';
    for(let version=first;version<=last;version++){
      const event=await store.get(base+version);
      check(event?.version===version,503,stale);
      if(event.type==='gift'&&event.giftId===claim.giftId){
        check(event.recipient===claim.recipient&&event.issuedBy===claim.issuedBy&&event.delta===claim.amount,503,stale);
        return event;
      }
    }
    return null;
  }
  async function saveGiftReceipt(store,claim,event){
    const key=giftReceiptKey(claim.giftId),receipt=giftReceipt(claim,event);
    const saved=await store.put(key,receipt,false);
    if(!saved){
      const existing=await store.get(key);
      check(existing&&existing.giftId===receipt.giftId&&sameGift(existing,receipt.recipient,receipt.amount,receipt.issuedBy)&&existing.version===receipt.version&&existing.balanceAfter===receipt.balanceAfter,503,stale);
      return existing;
    }
    return receipt;
  }
  async function gift(store,q,who,valid){
    const recipient=q.recipient,delta=q.amount,nonce=q.nonce;
    check(isMemberId(recipient)&&Number.isSafeInteger(delta)&&delta>0&&typeof nonce==='string'&&/^[a-f0-9]{32,64}$/.test(nonce),400,'Foydalanuvchi ID, to‘liq musbat V Coin soni va amal ID sini tekshiring.');
    return lock(recipient,async()=>{
      check(valid(),401,'Admin ilovasiga qayta kiring.');
      let row=await state(store,recipient),claim=await store.get(giftRequest(nonce));
      if(!claim){
        check((await store.get('members/'+recipient))?.birthDate,404,'Tugallangan profil topilmadi.');
        check(Number.isSafeInteger(row.balance+delta),409,'V Coin balansi xavfsiz son chegarasidan oshadi.');
        const candidate={giftId:nonce,recipient,amount:delta,issuedBy:who,at:now(),firstVersion:row.version+1};
        check(Number.isSafeInteger(candidate.firstVersion),409,stale);
        check(valid(),401,'Admin ilovasiga qayta kiring.');
        if(await store.put(giftRequest(nonce),candidate,false))claim=candidate;
        else claim=await store.get(giftRequest(nonce));
      }
      check(claim?.giftId===nonce&&sameGift(claim,recipient,delta,who),409,'Bu amal ID si boshqa V Coin sovg‘asi uchun band.');
      let receipt=await store.get(giftReceiptKey(nonce));
      if(receipt){
        check(receipt.giftId===nonce&&sameGift(receipt,recipient,delta,who)&&Number.isSafeInteger(receipt.version)&&Number.isSafeInteger(receipt.balanceAfter),503,stale);
        return {gift:receipt,replayed:true};
      }
      // A concurrent app instance may have credited this request after our
      // initial state read. Refresh the immutable event tip before scanning.
      row=await state(store,recipient);
      let event=await findGift(store,claim,row);
      if(event)return {gift:await saveGiftReceipt(store,claim,event),replayed:true};
      check((await store.get('members/'+recipient))?.birthDate,404,'Tugallangan profil topilmadi.');
      check(Number.isSafeInteger(row.balance+delta),409,'V Coin balansi xavfsiz son chegarasidan oshadi.');
      check(valid(),401,'Admin ilovasiga qayta kiring.');
      const change={type:'gift',at:claim.at,delta,giftId:nonce,recipient,issuedBy:who,balanceAfter:row.balance+delta};
      try{await commit(store,recipient,row,change,valid)}catch(error){
        // A competing purchase/reward or retry can claim this wallet version.
        // Return a known receipt if it was this exact gift; never attempt a
        // second debit or credit until the caller retries the same nonce.
        if(error instanceof WalletError&&error.code===409){
          row=await state(store,recipient);event=await findGift(store,claim,row);
          if(event)return {gift:await saveGiftReceipt(store,claim,event),replayed:true};
        }
        throw error;
      }
      event={...change,version:row.version+1};
      receipt=await saveGiftReceipt(store,claim,event);
      return {gift:receipt,replayed:false};
    });
  }
  async function giftHistory(store,q){
    const offset=q.offset??0,size=20;
    check(Number.isSafeInteger(offset)&&offset>=0&&offset<=1000000,400,'Sahifa noto‘g‘ri.');
    const refs=await store.referralList('website/vcoin/gift-requests',offset,size+1,'created_at');
    const rows=await Promise.all(refs.slice(0,size).map(async ref=>{
      const nonce=String(ref?.name||'').replace(/\.json$/,'');
      if(!/^[a-f0-9]{32,64}$/.test(nonce))return null;
      const claim=await store.get(giftRequest(nonce));
      if(!claim||claim.giftId!==nonce||!isMemberId(claim.recipient)||!Number.isSafeInteger(claim.amount)||claim.amount<=0||!Number.isFinite(claim.at))return null;
      const [receipt,member]=await Promise.all([store.get(giftReceiptKey(nonce)),store.get('members/'+claim.recipient)]);
      const issued=receipt?.giftId===nonce&&sameGift(receipt,claim.recipient,claim.amount,claim.issuedBy)&&Number.isSafeInteger(receipt.version)&&Number.isSafeInteger(receipt.balanceAfter);
      const name=[member?.first,member?.last].filter(x=>typeof x==='string').map(x=>x.trim().slice(0,80)).join(' ');
      return {giftId:nonce,recipient:claim.recipient,name:name||null,amount:claim.amount,at:claim.at,status:issued?'issued':'pending',...(issued?{balanceAfter:receipt.balanceAfter}:{})};
    }));
    return {items:rows.filter(Boolean),offset,next:refs.length>size?offset+size:null};
  }
  // LIVE gifts are earned-coin spending (a virtual reaction), not a wallet
  // transfer or an owner mint. Only the authenticated live module receives
  // this function; the public wallet handler never dispatches this operation.
  const liveRequest=nonce=>root+'live-gift-requests/'+nonce;
  const liveReceiptKey=nonce=>root+'live-gift-receipts/'+nonce;
  const liveMatches=(r,nonce,sender,streamId,kind,cost)=>r?.giftId===nonce&&r.sender===sender&&r.recipient===String(adminId)&&r.streamId===streamId&&r.kind===kind&&r.cost===cost;
  function validLiveReceipt(r,claim){
    return liveMatches(r,claim.giftId,claim.sender,claim.streamId,claim.kind,claim.cost)&&Number.isSafeInteger(r.version)&&r.version>0&&Number.isSafeInteger(r.balanceAfter)&&r.balanceAfter>=0&&Number.isFinite(r.at);
  }
  async function loadLiveEvent(store,claim,row){
    const first=claim.firstVersion,last=row.version;
    check(Number.isSafeInteger(first)&&first>0&&first<=last+1,503,stale);
    check(last-first<1000,503,'Oldingi LIVE sovg‘asi tekshiruvni talab qiladi. Yangi so‘rov yubormang.');
    for(let version=first;version<=last;version++){
      const event=await store.get(root+'accounts/'+claim.sender+'/events/'+version);
      check(event?.version===version,503,stale);
      if(event.type==='live_gift'&&event.giftId===claim.giftId){
        check(validLiveReceipt(event,claim)&&event.delta===-claim.cost,503,stale);return event;
      }
    }
    return null;
  }
  async function finishLiveReceipt(store,claim,event){
    const receipt={giftId:claim.giftId,streamId:claim.streamId,sender:claim.sender,recipient:claim.recipient,kind:claim.kind,cost:claim.cost,at:event.at,version:event.version,balanceAfter:event.balanceAfter};
    check(validLiveReceipt(receipt,claim),503,stale);
    const saved=await store.put(liveReceiptKey(claim.giftId),receipt,false);
    if(!saved){
      const existing=await store.get(liveReceiptKey(claim.giftId));
      check(validLiveReceipt(existing,claim)&&existing.version===receipt.version&&existing.balanceAfter===receipt.balanceAfter,503,stale);return existing;
    }
    return receipt;
  }
  async function sendLiveGift({sender,streamId,giftId,nonce,valid,authorize}={}){
    try{
      const gift=liveGiftCatalog.find(g=>g.id===giftId);
      check(isMemberId(sender)&&sender!==String(adminId)&&typeof streamId==='string'&&/^[A-Za-z0-9_-]{16,96}$/.test(streamId)&&gift&&typeof nonce==='string'&&/^[a-f0-9]{32,64}$/.test(nonce),400,'LIVE sovg‘asi ma’lumoti noto‘g‘ri.');
      const active=()=>typeof valid==='function'&&valid()===true;
      check(active()&&typeof authorize==='function',401,'Avval saytga kiring.');
      const assertLive=async()=>{
        check(active(),401,'Saytga qayta kiring.');
        check(await authorize({sender,streamId})===true,403,'Sovg‘a faqat faol LIVE tomoshabiniga ruxsat etiladi.');
        check(active(),401,'Saytga qayta kiring.');
      };
      const {store}=await open();
      return await lock(sender,async()=>{
        check(active(),401,'Saytga qayta kiring.');
        let claim=await store.get(liveRequest(nonce)),row=null;
        const same=r=>liveMatches(r,nonce,sender,streamId,giftId,gift.cost);
        if(claim){
          check(same(claim),409,'Bu amal ID si boshqa LIVE sovg‘asi uchun band.');
          const receipt=await store.get(liveReceiptKey(nonce));
          if(receipt){check(active()&&validLiveReceipt(receipt,claim),403,stale);return {gift:receipt,replayed:true};}
          row=await state(store,sender);
          const known=await loadLiveEvent(store,claim,row);
          // Returning a receipt for a verified, already-committed event is
          // safe even if that broadcast ended after the original request.
          if(known){check(active(),401,'Saytga qayta kiring.');return {gift:await finishLiveReceipt(store,claim,known),replayed:true};}
        }
        await assertLive();
        check((await store.get('members/'+sender))?.birthDate,403,'Avval ro‘yxatdan o‘ting.');
        check(!await ownerEntitlement(store,sender),403,'Administrator o‘z LIVE efiriga sovg‘a jo‘natmaydi.');
        row=await state(store,sender);
        if(!claim){
          check(row.balance>=gift.cost,409,'V Coin yetarli emas.');
          check(Number.isSafeInteger(row.version+1),409,stale);
          const candidate={giftId:nonce,streamId,sender,recipient:String(adminId),kind:giftId,cost:gift.cost,at:now(),firstVersion:row.version+1};
          if(await store.put(liveRequest(nonce),candidate,false))claim=candidate;
          else claim=await store.get(liveRequest(nonce));
          check(same(claim),409,'Bu amal ID si boshqa LIVE sovg‘asi uchun band.');
        }
        const receipt=await store.get(liveReceiptKey(nonce));
        if(receipt){check(active()&&validLiveReceipt(receipt,claim),403,stale);return {gift:receipt,replayed:true};}
        // Another instance may have reached the same wallet while the live
        // check or the immutable request create was in flight.
        row=await state(store,sender);
        let event=await loadLiveEvent(store,claim,row);
        if(event){check(active(),401,'Saytga qayta kiring.');return {gift:await finishLiveReceipt(store,claim,event),replayed:true};}
        check(row.balance>=gift.cost,409,'V Coin yetarli emas.');
        // Reconfirm the live attendee immediately before the immutable debit.
        await assertLive();
        const change={type:'live_gift',at:now(),delta:-gift.cost,giftId:nonce,streamId,sender,recipient:String(adminId),kind:giftId,cost:gift.cost,balanceAfter:row.balance-gift.cost};
        try{await commit(store,sender,row,change,active)}catch(error){
          if(error instanceof WalletError&&error.code===409){
            row=await state(store,sender);event=await loadLiveEvent(store,claim,row);
            if(event){check(active(),401,'Saytga qayta kiring.');return {gift:await finishLiveReceipt(store,claim,event),replayed:true};}
          }
          throw error;
        }
        event={...change,version:row.version+1};
        return {gift:await finishLiveReceipt(store,claim,event),replayed:false};
      });
    }catch(error){
      if(error instanceof WalletError)throw error;
      throw new WalletError(503,'LIVE sovg‘asi natijasi tasdiqlanmadi. Shu amalni qayta tekshiring.');
    }
  }
  async function action(store,q,who,valid,req){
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
    const design=await ownerDesign(who,req);
    const ownerPremium=design||await ownerEntitlement(store,who);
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
      const active=ownerPremium||row.until>now();
      // Existing canonical admin boolean is the only source of OWNER authority.
      return {...row,tasks:available(row,day),active,...(ownerPremium?{ownerPremium:true}:{}),admin,isAdmin:admin,ownerDesign:design,membershipTier:admin?'owner':active?'premium':'free',...forSale(offer)};
    });
  }
  async function handler(req,res){
    res.setHeader('Cache-Control','private, no-store');
    const who=req.siteViewer?.id&&req.siteActive?.()?String(req.siteViewer.id):null;
    const valid=()=>!!who&&req.siteActive();
    const q=req.body||{};
    try{
      check(q.action==='plans'||who,401,'Avval saytga kiring.');
      const adminApp=()=>valid()&&who===String(adminId)&&String(req.vibeAdminAppUser?.id)===String(adminId);
      if(['gift','gift_history'].includes(q.action))check(adminApp(),403,'V Coin faqat administrator ilovasidan boshqariladi.');
      const {store}=await open();
      const result=q.action==='gift'?await gift(store,q,who,adminApp):q.action==='gift_history'?await giftHistory(store,q):await action(store,q,who,valid,req);
      check(!who||valid(),401,stale);
      return res.json({ok:true,...result});
    }catch(error){
      if(error instanceof WalletError)return res.status(error.code).json({error:error.message});
      return res.status(503).json({error:'Hamyon holatini tekshirib bo‘lmadi. Sahifani yangilang.'});
    }
  }
  return {handler,active,membership,sendLiveGift};
}


