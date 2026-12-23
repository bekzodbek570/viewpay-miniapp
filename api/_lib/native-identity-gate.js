import {createHash} from 'node:crypto';
import {createShortVibeIds,optionalShortVibeId} from './short-vibe-id.js';
import {dateError,calendarDay} from '../../web/birth-date.js';
// Provider-reviewed records only. No public endpoint accepts a verification result,
// passport number, face template or selfie. A contracted provider adapter must
// establish the account binding and write the private attestation.
export const identityPath=id=>'website/identity-verification/'+createHash('sha256').update('vibego-identity:'+String(id)).digest('hex');
export function verifiedIdentity(record,id,now=Date.now()){
  const checked=Number(record?.checkedAt),until=Number(record?.until);
  if(record?.provider!=='myid'||record?.mode!=='live'||record?.account!==String(id)||
     record?.consent!==true||record?.documentVerified!==true||record?.liveness!==true||
     record?.faceMatch!==true||record?.status!=='approved'||
     !Number.isFinite(checked)||checked>now||!Number.isFinite(until)||until<=now||
     typeof record?.firstName!=='string'||!record.firstName.trim()||typeof record?.lastName!=='string'||!record.lastName.trim()||dateError(record?.birthDate,calendarDay(now,0)))return null;
  return {first_name:record.firstName.trim().slice(0,128),last_name:record.lastName.trim().slice(0,128),birthDate:record.birthDate};
}
export function createIdentityGate({open,now=Date.now,enabled=()=>process.env.VIBE_MYID_LIVE_ENABLED==='true'}){
 return async id=>{
   if(!enabled())return {verified:false,status:'unavailable'};
   try{
    const {store}=await open();
    const record=await store.get(identityPath(id));
    const identity=verifiedIdentity(record,id,now());
    return identity?{verified:true,status:'verified',identity}:{verified:false,status:'unverified'};
   }catch{return {verified:false,status:'unavailable'};}
 };
}

// Create the private account registration using the consented verified fields,
// without touching the old Telegram directory or overwriting an existing record.
export async function ensureNativeRegistration(open,id,identity,now=Date.now(),shortIds=createShortVibeIds(open)){
 const {store}=await open(),key='members/'+String(id);
 if(await store.get(key)){await optionalShortVibeId(shortIds,()=>shortIds.ensure(id));return true;}
 const record={first:identity.first_name,last:identity.last_name,birthDate:identity.birthDate,photo_url:null,source:'myid',registeredVia:'website',registeredAt:new Date(now).toISOString()};
 const registered=await store.put(key,record,false)||!!(await store.get(key));
 if(registered)await optionalShortVibeId(shortIds,()=>shortIds.ensure(id));
 return registered;
}

