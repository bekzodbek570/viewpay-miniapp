import {createHash,createHmac} from 'node:crypto';
import {createRateGuard} from './request-security.js';
import {validCode} from '../../web/direct-keys.js';
import {dateError,calendarDay} from '../../web/birth-date.js';

const OWNER=/^(?:[1-9]\d{0,14}|vibe_[a-f0-9]{32})$/;
const DIGITS=/^[1-9]\d{5}$/;
const HASH=s=>createHash('sha256').update(String(s)).digest('hex');
const ownerKey=owner=>'direct/short-vibe-id/accounts/'+HASH(owner);
const codeKey=digits=>'direct/short-vibe-id/codes/'+digits;
const deviceKey=owner=>'direct/short-vibe-id/devices/'+HASH(owner);
const quotaKey=owner=>'direct/short-vibe-id/lookup/'+HASH(owner);
const memberKey=owner=>'members/'+owner;
const DAY=86400000;
export function parseShortVibeId(raw){
 if(typeof raw!=='string')return null;
 const m=raw.trim().match(/^(?:VG-([1-9]\d{5})|([1-9]\d{5})|([1-9]\d{2})-(\d{3}))$/i);
 return m?(m[1]||m[2]||(m[3]+m[4])):null;
}
export const prettyShortVibeId=digits=>DIGITS.test(digits||'')?'VG-'+digits:null;
export const shortVibeEnabled=()=>process.env.VIBEGO_SHORT_ID_ENABLED==='true';
function candidate(owner,attempt,secret){
 if(!secret)throw Error('Short Vibe ID allocation secret unavailable');
 return String(100000+(createHmac('sha256',secret).update('vibego-short-id:v1:'+owner+':'+attempt).digest().readUInt32BE(0)%900000));
}
function ownerId(raw){const owner=String(raw??'');if(!OWNER.test(owner))throw Error('Invalid registered account');return owner;}
/** Short IDs are supplementary. A slow or failed optional storage operation must never
 * break a legacy profile, connection ticket or registration. The underlying allocation
 * continues idempotently after the deadline; rejected promises are always consumed. */
export async function optionalShortVibeId(ids,work,{timeoutMs=1500}={}){
 let timer;
 try{
  if(!ids?.enabled?.())return null;
  return await Promise.race([
   Promise.resolve().then(work).catch(()=>null),
   new Promise(resolve=>{timer=setTimeout(()=>resolve(null),timeoutMs);}),
  ]);
 }catch{return null;}finally{if(timer)clearTimeout(timer);}
}

/** Two atomic create-only claims. A code is never recycled, including failed/abandoned claims.
 * Matching forward and reverse mappings must both exist before lookup can succeed.
 * HMAC candidate sequence makes competing requests for one owner converge even across processes.
 * Existing encrypted device keys/rooms are not changed.
 */
export function createShortVibeIds(open,{enabled=shortVibeEnabled,secret=()=>process.env.VIBE_WEB_SESSION_SECRET||process.env.TELEGRAM_BOT_TOKEN||process.env.BOT_TOKEN,now=Date.now,pick=candidate,gate=createRateGuard({perKey:5,global:60})}={}){
 const pending=new Map(),ensures=new Map();
 const lock=async(key,fn)=>{const previous=pending.get(key)||Promise.resolve(),next=previous.catch(()=>{}).then(fn);pending.set(key,next);try{return await next}finally{if(pending.get(key)===next)pending.delete(key);}};
 const assertEnabled=()=>{if(!enabled())throw Error('Short Vibe ID disabled');};
 async function registered(store,owner){const profile=await store.get(memberKey(owner));return !!profile?.birthDate&&!dateError(profile.birthDate,calendarDay(now(),0));}
 async function verifyBinding(store,owner,entry){
  if(entry?.owner!==owner||!DIGITS.test(entry?.digits||''))throw Error('Short Vibe ID binding invalid');
  const reserved=await store.get(codeKey(entry.digits));
  if(reserved?.owner!==owner||reserved.digits!==entry.digits)throw Error('Short Vibe ID reservation invalid');
  return entry.digits;
 }
 async function ensureDetailed(ownerRaw){
  assertEnabled();const owner=ownerId(ownerRaw);
  if(ensures.has(owner))return ensures.get(owner);
  // Bound optional work even if many callers reconnect during a storage outage.
  if(ensures.size>=128)throw Error('Short ID allocation busy');
  const work=lock(ownerKey(owner),async()=>{
   const {store}=await open();
   if(!await registered(store,owner))throw Error('Profile is not registered');
   const existing=await store.get(ownerKey(owner));
   if(existing)return {vibeId:prettyShortVibeId(await verifyBinding(store,owner,existing)),created:false};
   for(let attempt=0;attempt<96;attempt++){
    assertEnabled();
    const digits=pick(owner,attempt,secret());
    if(!DIGITS.test(digits||''))throw Error('Invalid allocation candidate');
    const claim={owner,digits};
    const won=await store.put(codeKey(digits),claim,false);
    if(!won){const found=await store.get(codeKey(digits));if(found?.owner!==owner||found.digits!==digits)continue;}
    // Race or restart: verify canonical owner record, never overwrite it.
    const created=await store.put(ownerKey(owner),claim,false);
    const canonical=await store.get(ownerKey(owner));
    return {vibeId:prettyShortVibeId(await verifyBinding(store,owner,canonical)),created:created===true};
   }
   throw Error('Short ID capacity exhausted or allocation busy');
  });
  ensures.set(owner,work);
  try{return await work}finally{if(ensures.get(owner)===work)ensures.delete(owner);}
 }
 async function ensure(owner){return (await ensureDetailed(owner)).vibeId;}
 async function bindDevice(person,{native=false}={}){
  const owner=ownerId(person?.owner),deviceId=person?.id;
  if(!validCode(deviceId))throw Error('Invalid enrolled device');
  const vibeId=await ensure(owner),{store}=await open();
  const record=await store.get('direct/people/'+deviceId);
  if(!record||record.owner!==owner||record.id!==deviceId||record.publicKey!==person.publicKey)throw Error('Device ownership mismatch');
  // Keep native preferred over browser for new conversations. Never redirect existing chats.
  const key=deviceKey(owner);
  await lock(key,async()=>{const old=await store.get(key);if(old?.native===true&&!native)return;if(!await store.put(key,{owner,id:deviceId,native:!!native,at:now()},true))throw Error('Device binding unavailable');});
  return vibeId;
 }
 async function rate(store,owner){
  if(!gate(owner))return false;
  return lock(quotaKey(owner),async()=>{
   const t=now(),old=await store.get(quotaKey(owner));
   const times=(Array.isArray(old)?old:[]).filter(x=>Number.isFinite(x)&&x<=t&&t-x<DAY);
   if(times.length>=15)return false;
   return !!(await store.put(quotaKey(owner),[...times,t],true));
  });
 }
 async function lookup(me,raw){
  assertEnabled();const actor=ownerId(me?.owner);
  const digits=parseShortVibeId(raw);
  if(!digits)return null; // no prefix or fuzzy queries
  const {store}=await open();
  if(!validCode(me?.id))throw Error('Chat account unavailable');
  const own=await store.get('direct/people/'+me.id);
  if(!own||own.owner!==actor||own.publicKey!==me.publicKey||!await registered(store,actor))throw Error('Chat account unavailable');
  if(!await rate(store,actor))throw Error('Vibe ID lookup limit');
  const forward=await store.get(codeKey(digits));
  if(!forward||forward.digits!==digits||!OWNER.test(forward.owner||'')||forward.owner===actor)return null;
  const owner=forward.owner,reverse=await store.get(ownerKey(owner));
  if(reverse?.owner!==owner||reverse.digits!==digits||!await registered(store,owner))return null;
  const device=await store.get(deviceKey(owner));
  if(!device||device.owner!==owner||!validCode(device.id))return null;
  const peer=await store.get('direct/people/'+device.id);
  if(!peer||peer.id!==device.id||peer.owner!==owner)return null;
  // Only an internal device route and the exact share code, no canonical account/phone/name directory.
  return {id:peer.id,vibeId:prettyShortVibeId(digits)};
 }
 async function migrate({dryRun=true,offset=0,limit=100,shouldContinue=()=>true}={}){
  if(!dryRun)assertEnabled();if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>100)throw Error('Invalid migration batch');
  if(!dryRun&&!secret())throw Error('Short ID allocation secret unavailable');
  const {store}=await open(),items=await store.referralList('members',offset,limit,'name');
  if(!Array.isArray(items)||items.length>limit)throw Error('Invalid member directory response');
  let registeredCount=0,assigned=0,created=0,skipped=0,scanned=0;
  for(const item of items){
   if(!shouldContinue()||(!dryRun&&!enabled()))return {dryRun,registered:registeredCount,assigned,created,skipped,scanned,nextOffset:offset+scanned,interrupted:true};
   const name=typeof item?.name==='string'?item.name:'';
   const owner=name.endsWith('.json')?name.slice(0,-5):'';
   if(!OWNER.test(owner)||!await registered(store,owner)){skipped++;scanned++;continue;}
   registeredCount++;
   if(!dryRun){const result=await ensureDetailed(owner);assigned++;if(result.created)created++;}
   scanned++;
  }
  return {dryRun,registered:registeredCount,assigned,created,skipped,scanned,nextOffset:items.length===limit?offset+items.length:null,interrupted:false};
 }
 return {enabled,ensure,bindDevice,lookup,migrate};
}

