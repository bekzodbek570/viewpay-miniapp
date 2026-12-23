import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {createSmsRuTrial} from './sms-ru.mjs';
const hash=value=>createHash('sha256').update(value).digest();
const equals=(a,b)=>typeof a==='string'&&typeof b==='string'&&timingSafeEqual(hash(a),hash(b));
// Closed transport trial only: never issues an existing VibeGo account credential.
export function createSmsRuTrialRoute({apiId,ownerPhone,access,now=Date.now,fetchImpl=fetch}={}){
 apiId=String(apiId||'').trim();access=String(access||'').trim();ownerPhone=String(ownerPhone||'').replace(/[\s()\-]/g,'');
 if(/^[78]\d{10}$/.test(ownerPhone))ownerPhone='+7'+ownerPhone.slice(1);
 if(!/^[-_A-Za-z0-9]{43}$/.test(access))return null;
 if(!apiId||!/^\+7\d{10}$/.test(ownerPhone))return (req,res)=>{res.setHeader('Cache-Control','no-store');if(!equals(req.body?.access,access))return res.status(403).json({error:'Sinov ruxsati yo‘q.'});return res.status(503).json({error:!apiId?'SMS.RU API kalit sozlanmagan.':'Sinov raqami +7 va 10 raqam formatida emas.'});};
 const trial=createSmsRuTrial({apiId,ownerPhone,secret:access,now,fetchImpl});
 let session=null,sent=false;
 const mask=ownerPhone.slice(0,2)+'•••••••'+ownerPhone.slice(-3);
 const verify=token=>session&&session.until>now()&&typeof token==='string'&&equals(session.digest,hash(token).toString('hex'));
 return async function(req,res){
  res.setHeader('Cache-Control','no-store');
  const body=req.body;
  if(!body||!equals(body.access,access))return res.status(403).json({error:'Sinov ruxsati yo‘q.'});
  const {op,phone,challenge,code,token}=body;
  try{
   if(op==='begin'){
    if(sent)return res.status(429).json({error:'Bir martalik SMS sinovi ishlatilgan.'});
    const result=await trial.begin({phone});sent=true;return res.json({ok:true,...result});
   }
   if(op==='finish'){
    trial.finish({challenge,code});
    const token=randomBytes(32).toString('base64url');session={digest:hash(token).toString('hex'),until:now()+86400000};
    return res.json({ok:true,phoneVerified:true,scope:'owner-test-only',token,maskedPhone:mask});
   }
   if(op==='session'&&verify(token))return res.json({ok:true,phoneVerified:true,scope:'owner-test-only',maskedPhone:mask});
   if(op==='revoke'&&verify(token)){session=null;return res.json({ok:true});}
   return res.status(401).json({error:'Sinov sessiyasi tasdiqlanmadi.'});
  }catch{return res.status(400).json({error:op==='begin'?'Bepul SMS yuborilmadi. Sinov sozlamasini tekshiring.':'Kod tasdiqlanmadi.'});}
 };
}
