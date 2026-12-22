import {prepareRegistration} from '../profile.js';
import {createHash} from 'node:crypto';
const key=id=>'dating/preferences/'+createHash('sha256').update(String(id)).digest('hex');
const serial=new Map();
export const datingDefaults={theme:'auto',language:'uz',notifyMessages:true,showOnline:true,showLastSeen:true};
const ids=x=>Array.isArray(x)?x.filter(v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(v)).slice(0,200):[];
export const datingExtraFields={last_name:60,nationality:60,birth_country:80,birth_region:100,birth_district:100,legal_divorce:30,relocate:40,smoking:40,housing:60,alcohol:40,disability:50,religious_family:30,languages:160,offer:200,offer_note:100,seeking:350};
export function normalizeDatingExtra(value={}){
 const extra={};for(const [k,n] of Object.entries(datingExtraFields))if(typeof value?.[k]==='string')extra[k]=value[k].trim().slice(0,n);
 extra.share_public=value?.share_public===true;return extra;
}
export function publicDatingExtra(value={}){
 const extra=normalizeDatingExtra(value);if(!extra.share_public)return {};
 // Surname and precise birth district are never exposed. Other optional
 // attributes are only shared following the explicit visibility choice.
 const {last_name,birth_district,share_public,...safe}=extra;return safe;
}
export function normalizeDatingPreferences(record={}){
 return {settings:{...datingDefaults,...Object.fromEntries(Object.entries(record.settings||{}).filter(([k,v])=>k==='theme'?['light','dark','auto'].includes(v):k==='language'?['uz','ru','en'].includes(v):Object.hasOwn(datingDefaults,k)&&typeof v==='boolean'))},saved:ids(record.saved),blocked:ids(record.blocked),read:record.read&&typeof record.read==='object'?record.read:{},search:record.search&&typeof record.search==='object'?record.search:null,intros:record.intros&&typeof record.intros==='object'?record.intros:{},freeIntro:typeof record.freeIntro==='string'?record.freeIntro:null,extra:normalizeDatingExtra(record.extra)};
}
export function createDatingPreferences(open=prepareRegistration){
 async function get(id){const {store}=await open();return normalizeDatingPreferences(await store.get(key(id))||{})}
 async function change(id,fn){
  const k=key(id),prior=serial.get(k)||Promise.resolve();
  const next=prior.catch(()=>{}).then(async()=>{const {store}=await open();const current=normalizeDatingPreferences(await store.get(k)||{});const updated=normalizeDatingPreferences(fn(current)||current);await store.put(k,updated,true);return updated;});
  serial.set(k,next);try{return await next}finally{if(serial.get(k)===next)serial.delete(k)}
 }
 async function claimFree(id,target){
  const {store}=await open(),path=key(id)+'/first-intro';
  if(await store.put(path,{target},false))return true;
  return (await store.get(path))?.target===target;
 }
 async function claimed(id){const {store}=await open();return !!await store.get(key(id)+'/first-intro')}
 return {get,change,claimFree,claimed};
}
export const datingPreferences=createDatingPreferences();

// Reserve a distinct negative numeric namespace for standalone website accounts.
// Telegram user IDs are positive; collision detection fails closed.
export async function datingSiteIdentity(id,open=prepareRegistration){
 if(typeof id!=='string'||!/^vibe_[a-f0-9]{32}$/.test(id))return null;
 const digest=createHash('sha256').update('dating/standalone:'+id).digest();
 const mapped='-'+String((digest.readBigUInt64BE()&0xfffffffffffffn)+1n);
 const path='dating/site-identity/'+mapped;
 const {store}=await open();
 if(await store.put(path,{owner:id},false))return mapped;
 return (await store.get(path))?.owner===id?mapped:null;
}
