import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {createSmsRuTrial} from './sms-ru.mjs';
const hash=value=>createHash('sha256').update(value).digest();
const equals=(a,b)=>typeof a==='string'&&typeof b==='string'&&timingSafeEqual(hash(a),hash(b));
// Closed transport trial only: never issues an existing VibeGo account credential.
export function createSmsRuTrialRoute({apiId,ownerPhone,access,now=Date.now,fetchImpl=fetch,aeroEmail=process.env.SMS_AERO_EMAIL,aeroKey=process.env.SMS_AERO_API_KEY}={}){
 apiId=String(apiId||'').trim();access=String(access||'').trim();ownerPhone=String(ownerPhone||'').replace(/[\s()\-]/g,'');
 if(/^[78]\d{10}$/.test(ownerPhone))ownerPhone='+7'+ownerPhone.slice(1);
 if(!/^[-_A-Za-z0-9]{43}$/.test(access))return null;
 if(!apiId||!/^\+7\d{10}$/.test(ownerPhone))return (req,res)=>{res.setHeader('Cache-Control','no-store');if(!equals(req.body?.access,access))return res.status(403).json({error:'Sinov ruxsati yo‘q.'});return res.status(503).json({error:!apiId?'SMS.RU API kalit sozlanmagan.':'Sinov raqami +7 va 10 raqam formatida emas.'});};
 const trial=createSmsRuTrial({apiId,ownerPhone,secret:access,now,fetchImpl});
 let session=null,sent=false,callState=null,callBusy=false,lastCall=-Infinity,lastPoll=-Infinity;
 const mask=ownerPhone.slice(0,2)+'•••••••'+ownerPhone.slice(-3);
 const verify=token=>session&&session.until>now()&&typeof token==='string'&&equals(session.digest,hash(token).toString('hex'));
 return async function(req,res){
  res.setHeader('Cache-Control','no-store');
  const body=req.body;
  if(!body||!equals(body.access,access))return res.status(403).json({error:'Sinov ruxsati yo‘q.'});
  const {op,phone,challenge,code,token}=body;
  async function provider(path,params){
   const response=await fetchImpl('https://sms.ru/'+path,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({api_id:apiId,json:'1',...params}),signal:AbortSignal.timeout(10000),redirect:'error'});
   if(!response.ok)throw Error('provider network');
   return response.json();
  }
  function issueSession(){
   const token=randomBytes(32).toString('base64url');session={digest:hash(token).toString('hex'),until:now()+86400000};
   return res.json({ok:true,phoneVerified:true,scope:'owner-test-only',token,maskedPhone:mask});
  }
  try{
   if(op==='aero_diagnose'){
    if(phone!==ownerPhone)return res.status(403).json({error:'Sinov faqat sozlangan raqam uchun.'});
    if(!aeroEmail||!aeroKey)return res.json({ok:false,stage:'configuration',emailConfigured:!!aeroEmail,keyConfigured:!!aeroKey});
    const basic=Buffer.from(String(aeroEmail).trim()+':'+String(aeroKey).trim()).toString('base64');
    async function aeroRead(path){
     try{if(!['balance','sign/list','tariffs'].includes(path))throw Error('not read-only');const response=await fetchImpl('https://gate.smsaero.ru/v2/'+path,{method:'GET',headers:{Authorization:'Basic '+basic,Accept:'application/json'},signal:AbortSignal.timeout(10000),redirect:'error'});if(!response.ok)return {httpStatus:response.status};return await response.json();}catch{return {networkFailure:true};}
    }
    const balance=await aeroRead('balance');
    if(balance.success!==true)return res.json({ok:false,stage:'authorization',httpStatus:balance.httpStatus||null,networkFailure:!!balance.networkFailure});
    const [signs,tariffs]=await Promise.all([aeroRead('sign/list'),aeroRead('tariffs')]);
    const entries=Array.isArray(signs.data)?signs.data:Object.values(signs.data||{}).filter(x=>x&&typeof x.name==='string');
    const safeSigns=entries.slice(0,20).filter(x=>typeof x.name==='string').map(x=>({name:x.name.slice(0,30),active:Number(x.status)===1||x.extendStatus==='active'}));
    const amount=balance.data?.balance;
    return res.json({ok:signs.success===true,stage:'read_only',balance:typeof amount==='number'&&Number.isFinite(amount)?amount:typeof amount==='string'&&/^\d+(?:\.\d+)?$/.test(amount)?Number(amount):null,signs:safeSigns,signCount:Number.isFinite(Number(signs.data?.totalCount))?Number(signs.data.totalCount):safeSigns.length,freeSignTariffs:Object.fromEntries(Object.entries(tariffs.data?.['FREE SIGN']||{}).filter(([k,v])=>['MEGAFON','MTS','BEELINE','t2','OTHER'].includes(k)&&typeof v==='number'&&Number.isFinite(v)&&v>=0)),liveSendEnabled:false});
   }
   if(op==='call_begin'){
    if(phone!==ownerPhone)return res.status(403).json({error:'Sinov faqat egasining raqami uchun.'});
    if(callBusy)return res.status(429).json({error:'So‘rov bajarilmoqda.'});
    if(callState&&callState.until>now())return res.json({ok:true,challenge:callState.challenge,callPhone:callState.callPhone,backupPhone:callState.backupPhone,expiresIn:Math.ceil((callState.until-now())/1000)});
    if(now()-lastCall<60000)return res.status(429).json({error:'Bir daqiqa kuting.'});
    callBusy=true;lastCall=now();
    try{
     const r=await provider('callcheck/add',{phone:ownerPhone.slice(1)});
     if(Number(r.status_code)!==100||r.status!=='OK'||typeof r.check_id!=='string'||!/^[-A-Za-z0-9]{1,100}$/.test(r.check_id)||!/^\+7\d{10}$/.test(r.call_phone||''))return res.status(502).json({error:'Qo‘ng‘iroq xizmati so‘rovni qabul qilmadi.',providerCode:Number(r.status_code)||null});
     callState={challenge:randomBytes(32).toString('base64url'),checkId:r.check_id,callPhone:r.call_phone,backupPhone:/^\+7\d{10}$/.test(r.call_phone2||'')?r.call_phone2:'',until:now()+300000};
     return res.json({ok:true,challenge:callState.challenge,callPhone:callState.callPhone,backupPhone:callState.backupPhone,expiresIn:300});
    }finally{callBusy=false;}
   }
   if(op==='call_status'){
    if(!callState||callState.until<=now()||!equals(challenge,callState.challenge))return res.status(410).json({error:'Qo‘ng‘iroq sinovi tugadi.'});
    if(callBusy||now()-lastPoll<3000)return res.json({ok:true,pending:true});
    callBusy=true;lastPoll=now();const current=callState;
    try{
     const r=await provider('callcheck/status',{check_id:current.checkId});
     if(current!==callState||current.until<=now())return res.status(410).json({error:'Qo‘ng‘iroq sinovi tugadi.'});
     if(Number(r.status_code)!==100||r.status!=='OK')return res.status(502).json({error:'Qo‘ng‘iroq holatini tekshirib bo‘lmadi.',providerCode:Number(r.status_code)||null});
     if(Number(r.check_status)===401){callState=null;return issueSession();}
     if(Number(r.check_status)===400)return res.json({ok:true,pending:true});
     if(Number(r.check_status)===402){callState=null;return res.status(410).json({error:'Qo‘ng‘iroq sinovi tugadi.'});}
     return res.status(502).json({error:'Qo‘ng‘iroq holati noma’lum.'});
    }finally{callBusy=false;}
   }
   if(op==='diagnose'){
    if(phone!==ownerPhone)return res.json({ok:false,stage:'phone_mismatch'});
    async function read(path,params={}){
     try{const response=await fetchImpl('https://sms.ru/'+path,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({api_id:apiId,json:'1',...params}),signal:AbortSignal.timeout(10000),redirect:'error'});if(!response.ok)return {httpStatus:response.status};return await response.json();}catch{return {networkFailure:true};}
    }
    function numeric(value){return typeof value==='number'&&Number.isFinite(value)?value:typeof value==='string'&&/^\d+(?:\.\d+)?$/.test(value)?Number(value):null;}
    const free=await read('my/free');if(free.status_code!==100)return res.json({ok:false,stage:'quota',providerCode:numeric(free.status_code),httpStatus:numeric(free.httpStatus),networkFailure:!!free.networkFailure});
    const total=numeric(free.total_free);let used=numeric(free.used_today);
    const rawUsedType=free.used_today===null?'null':typeof free.used_today;
    if(used===null){
     try{const response=await fetchImpl('https://sms.ru/my/free',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({api_id:apiId}),signal:AbortSignal.timeout(10000),redirect:'error'});if(response.ok){const lines=(await response.text()).trim().split(/\r?\n/);if(lines.length===3&&lines[0]==='100'&&numeric(lines[1])===total)used=numeric(lines[2]);}}catch{}
    }
    const owner=ownerPhone.slice(1),msg='VibeGo kodi: 000000. Kodni hech kimga bermang.';
    const quote=await read('sms/cost',{to:owner,msg,ttl:'5'});const entry=quote.sms?.[owner];
    return res.json({ok:quote.status_code===100&&entry?.status_code===100&&numeric(entry?.cost)===0&&numeric(entry?.sms)===1&&total!==null&&used!==null&&used<total,stage:'price',providerCode:numeric(quote.status_code),recipientCode:numeric(entry?.status_code),cost:numeric(entry?.cost),parts:numeric(entry?.sms),total,used,rawUsedType,httpStatus:numeric(quote.httpStatus),networkFailure:!!quote.networkFailure});
   }
   if(op==='begin'){
    if(phone!==ownerPhone)return res.status(403).json({error:'SMS yopiq sinovi faqat sozlangan raqam uchun.'});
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
  }catch{return res.status(400).json({error:op==='begin'?'Bepul SMS yuborilmadi. Sinov sozlamasini tekshiring.':op.startsWith?.('call_')?'Qo‘ng‘iroq xizmatiga ulanib bo‘lmadi.':'Kod tasdiqlanmadi.'});}
 };
}
