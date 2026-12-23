import {createHash,randomBytes,randomInt,createHmac,timingSafeEqual} from 'node:crypto';
import {createSmsRuTrial} from './sms-ru.mjs';
const hash=value=>createHash('sha256').update(value).digest();
const equals=(a,b)=>typeof a==='string'&&typeof b==='string'&&timingSafeEqual(hash(a),hash(b));
// Closed transport trial only: never issues an existing VibeGo account credential.
export function createSmsRuTrialRoute({apiId,ownerPhone,access,now=Date.now,fetchImpl=fetch,aeroEmail=process.env.SMS_AERO_EMAIL,aeroKey=process.env.SMS_AERO_API_KEY,aeroMax=process.env.SMS_AERO_TRIAL_MAX_RUB,aeroGrant=process.env.SMS_AERO_TRIAL_GRANT,aeroUntil=process.env.SMS_AERO_TRIAL_UNTIL,aeroRecoveryOnly=process.env.SMS_AERO_TRIAL_RECOVERY_ONLY==='true'}={}){
 apiId=String(apiId||'').trim();access=String(access||'').trim();ownerPhone=String(ownerPhone||'').replace(/[\s()\-]/g,'');
 if(/^[78]\d{10}$/.test(ownerPhone))ownerPhone='+7'+ownerPhone.slice(1);
 if(!/^[-_A-Za-z0-9]{43}$/.test(access))return null;
 if(!apiId||!/^\+7\d{10}$/.test(ownerPhone))return (req,res)=>{res.setHeader('Cache-Control','no-store');if(!equals(req.body?.access,access))return res.status(403).json({error:'Sinov ruxsati yo‘q.'});return res.status(503).json({error:!apiId?'SMS.RU API kalit sozlanmagan.':'Sinov raqami +7 va 10 raqam formatida emas.'});};
 const trial=createSmsRuTrial({apiId,ownerPhone,secret:access,now,fetchImpl});
 let aeroActive=null,aeroBusy=false,aeroSpent=false;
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
  async function aeroRequest(path,params={}){
   if(!aeroEmail||!aeroKey||!['balance','sign/list','tariffs','sms/list','sms/send','sms/status','number/operator'].includes(path))throw Error('Aero configuration');
   const basic=Buffer.from(String(aeroEmail).trim()+':'+String(aeroKey).trim()).toString('base64');
   const url=new URL('https://gate.smsaero.ru/v2/'+path);
   const options={method:path==='sms/send'?'POST':'GET',headers:{Authorization:'Basic '+basic,Accept:'application/json'},signal:AbortSignal.timeout(10000),redirect:'error'};
   if(path==='sms/send'){options.headers['Content-Type']='application/x-www-form-urlencoded';options.body=new URLSearchParams(params);}
   else for(const [k,v] of Object.entries(params))url.searchParams.set(k,String(v));
   const response=await fetchImpl(url.toString(),options);
   if(!response.ok)throw Error('SMS Aero HTTP '+response.status);
   const data=await response.json();if(data?.success!==true)throw Error('SMS Aero rejected request');return data.data;
  }
  const parseAmount=x=>typeof x==='number'&&Number.isFinite(x)?x:typeof x==='string'&&/^\d+(?:\.\d+)?$/.test(x)?Number(x):null;
  const operatorKey=x=>x?.operator===null||x?.operator===undefined||x?.operator===''?null:({1:'MEGAFON',4:'MTS',5:'BEELINE',6:'TELE2',11:'MEGAFON',35:'MOTIV',0:'OTHER'}[Number(x?.operator)]||null);
  const operatorPrice=(rates,op)=>{const key=operatorKey(op);return key?parseAmount(rates?.['FREE SIGN']?.[key]??(key==='TELE2'?rates?.['FREE SIGN']?.t2:null)):null;};
  const grantMax=parseAmount(aeroMax),grantTime=Date.parse(aeroUntil||''),grantTag=typeof aeroGrant==='string'&&/^[A-Z0-9]{6}$/.test(aeroGrant)?aeroGrant:null;
  const grantValid=()=>grantTag&&grantMax!==null&&grantMax>0&&grantMax<=50&&Number.isFinite(grantTime)&&grantTime>now()&&grantTime-now()<=30*60000;
  const aeroDigest=(id,value)=>createHmac('sha256',access).update(id+':'+value).digest('hex');
  function issueSession(){
   const token=randomBytes(32).toString('base64url');session={digest:hash(token).toString('hex'),until:now()+86400000};
   return res.json({ok:true,phoneVerified:true,scope:'owner-test-only',token,maskedPhone:mask});
  }
  try{
   if(op==='aero_diagnose'){
    if(phone!==ownerPhone)return res.status(403).json({error:'Sinov faqat sozlangan raqam uchun.'});
    if(!aeroEmail||!aeroKey)return res.json({ok:false,stage:'configuration',emailConfigured:!!aeroEmail,keyConfigured:!!aeroKey});
    const basic=Buffer.from(String(aeroEmail).trim()+':'+String(aeroKey).trim()).toString('base64');
    async function aeroRead(path,params={}){
     try{if(!['balance','sign/list','tariffs','sms/testsend','number/operator'].includes(path))throw Error('not read-only or simulated');const u=new URL('https://gate.smsaero.ru/v2/'+path);for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);const response=await fetchImpl(u.toString(),{method:'GET',headers:{Authorization:'Basic '+basic,Accept:'application/json'},signal:AbortSignal.timeout(10000),redirect:'error'});if(!response.ok)return {httpStatus:response.status};return await response.json();}catch{return {networkFailure:true};}
    }
    const balance=await aeroRead('balance');
    if(balance.success!==true)return res.json({ok:false,stage:'authorization',httpStatus:balance.httpStatus||null,networkFailure:!!balance.networkFailure});
    const [signs,tariffs,simulated,operator]=await Promise.all([aeroRead('sign/list'),aeroRead('tariffs'),aeroRead('sms/testsend',{number:ownerPhone.slice(1),text:'VibeGo: тест интеграции',sign:'SMS Aero'}),aeroRead('number/operator',{number:ownerPhone.slice(1)})]);
    const entries=Array.isArray(signs.data)?signs.data:Object.values(signs.data||{}).filter(x=>x&&typeof x.name==='string');
    const safeSigns=entries.slice(0,20).filter(x=>typeof x.name==='string').map(x=>({name:x.name.slice(0,30),active:Number(x.status)===1||x.extendStatus==='active'}));
    const amount=balance.data?.balance;const simulatedItem=Array.isArray(simulated.data)?simulated.data[0]:simulated.data;
    return res.json({ok:signs.success===true,stage:'read_only',balance:typeof amount==='number'&&Number.isFinite(amount)?amount:typeof amount==='string'&&/^\d+(?:\.\d+)?$/.test(amount)?Number(amount):null,signs:safeSigns,signCount:Number.isFinite(Number(signs.data?.totalCount))?Number(signs.data.totalCount):safeSigns.length,freeSignTariffs:Object.fromEntries(Object.entries(tariffs.data?.['FREE SIGN']||{}).filter(([k,v])=>/^[A-Za-z0-9 _-]{1,30}$/.test(k)&&parseAmount(v)!==null&&parseAmount(v)>=0).map(([k,v])=>[k,parseAmount(v)])),tariffSuccess:tariffs.success===true,channels:Object.keys(tariffs.data||{}).filter(x=>/^[A-Za-z0-9 _-]{1,30}$/.test(x)).slice(0,20),operator:operator.success===true?operatorKey(operator.data):null,estimatedOwnerPrice:operator.success===true?operatorPrice(tariffs.data,operator.data):null,simulation:{ok:simulated.success===true,simulatedCost:parseAmount(simulatedItem?.cost),httpStatus:simulated.httpStatus||null,networkFailure:!!simulated.networkFailure},liveSendEnabled:Boolean(grantValid()&&operator.success===true&&operatorPrice(tariffs.data,operator.data)!==null&&operatorPrice(tariffs.data,operator.data)<=grantMax&&parseAmount(amount)>=operatorPrice(tariffs.data,operator.data))});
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
    if(aeroEmail&&aeroKey){
     if(!grantValid())return res.status(503).json({error:'SMS Aero jonli sinovi hali ruxsatlanmagan.'});
     if(aeroRecoveryOnly&&aeroActive&&aeroActive.until>now())return res.json({ok:true,challenge:aeroActive.challenge,expiresIn:Math.ceil((aeroActive.until-now())/1000),recovered:true});
     if(aeroSpent||aeroBusy)return res.status(429).json({error:'Bir martalik SMS sinovi ishlatilgan.'});
     aeroBusy=true;
     try{
      if(aeroRecoveryOnly){
       // Closed sandbox only; recover just the service's exact previous message, never resend or expose the OTP.
       const history=await aeroRequest('sms/list',{number:ownerPhone.slice(1)});
       const previous=Object.values(history||{}).filter(x=>x&&typeof x.text==='string'&&x.text.startsWith('VibeGo '+grantTag+':')&&String(x.number).replace(/^\+/,'')===ownerPhone.slice(1));
       if(previous.length!==1)return res.status(409).json({error:'Avvalgi SMS topilmadi. Yangi SMS yuborilmadi.'});
       const item=previous[0],created=Number(item.dateCreate)*1000,expires=created+600000;
       const match=item.text.match(/^VibeGo ([A-Z0-9]{6}): код (\d{6})\. Никому не сообщайте\.$/);
       if(!match||match[1]!==grantTag||!Number.isInteger(Number(item.id))||Number(item.id)<=0||![0,1,3,4,8].includes(Number(item.status))||!Number.isFinite(created)||created>now()||expires<=now())return res.status(410).json({error:'Avvalgi kod muddati tugagan. Yangi SMS yuborilmadi.'});
       aeroSpent=true;const id=randomBytes(32).toString('base64url');
       aeroActive={challenge:id,digest:aeroDigest(id,match[2]),smsId:Number(item.id),until:expires,attempts:0};
       return res.json({ok:true,challenge:id,expiresIn:Math.floor((expires-now())/1000),recovered:true});
      }
      const [balance,rates,history,operator]=await Promise.all([aeroRequest('balance'),aeroRequest('tariffs'),aeroRequest('sms/list',{number:ownerPhone.slice(1)}),aeroRequest('number/operator',{number:ownerPhone.slice(1)})]);
      const costCeiling=operatorPrice(rates,operator);
      const available=parseAmount(balance?.balance);
      if(costCeiling===null||costCeiling<0||costCeiling>grantMax||available===null||available<costCeiling)return res.status(402).json({error:'Tasdiqlangan SMS xarajati limiti yetarli emas.'});
      const previous=Object.values(history||{}).find(x=>x&&typeof x.text==='string'&&x.text.includes('VibeGo '+grantTag+':'));
      if(previous)return res.status(429).json({error:'Bu SMS sinovi avval ishlatilgan.'});
      if(!grantValid())return res.status(410).json({error:'SMS sinov ruxsati tugadi.'});
      aeroSpent=true;
      const otp=String(randomInt(100000,1000000)),id=randomBytes(32).toString('base64url');
      const message='VibeGo '+grantTag+': код '+otp+'. Никому не сообщайте.';
      const result=await aeroRequest('sms/send',{number:ownerPhone.slice(1),text:message,sign:'SMS Aero'});
      const item=Array.isArray(result)?result[0]:result;
      if(!item||!Number.isInteger(Number(item.id))||Number(item.id)<=0||![0,1,3,4,8].includes(Number(item.status)))return res.status(502).json({error:'SMS Aero yuborishni qabul qilmadi.'});
      aeroActive={challenge:id,digest:aeroDigest(id,otp),smsId:Number(item.id),until:now()+600000,attempts:0};
      return res.json({ok:true,challenge:id,expiresIn:600});
     }catch{return res.status(502).json({error:'SMS Aero so‘rovini yakunlab bo‘lmadi. Takroriy jo‘natish bloklandi.'});}
     finally{aeroBusy=false;}
    }
    if(sent)return res.status(429).json({error:'Bir martalik SMS sinovi ishlatilgan.'});
    const result=await trial.begin({phone});sent=true;return res.json({ok:true,...result});
   }
   if(op==='aero_status'){
    if(!aeroActive||!equals(challenge,aeroActive.challenge))return res.status(401).json({error:'Sinov topilmadi.'});
    const data=await aeroRequest('sms/status',{id:aeroActive.smsId});return res.json({ok:true,status:Number(data?.status),cost:parseAmount(data?.cost)});
   }
   if(op==='finish'){
    if(aeroActive&&equals(challenge,aeroActive.challenge)){
     if(aeroActive.until<=now()||aeroActive.attempts>=5)return res.status(400).json({error:'Kod tasdiqlanmadi.'});
     aeroActive.attempts++;if(typeof code!=='string'||!/^\d{6}$/.test(code)||!equals(aeroDigest(challenge,code),aeroActive.digest))return res.status(400).json({error:'Kod tasdiqlanmadi.'});
     aeroActive=null;return issueSession();
    }
    if(aeroEmail&&aeroKey)return res.status(400).json({error:'Kod tasdiqlanmadi.'});
    trial.finish({challenge,code});
    return issueSession();
   }
   if(op==='session'&&verify(token))return res.json({ok:true,phoneVerified:true,scope:'owner-test-only',maskedPhone:mask});
   if(op==='revoke'&&verify(token)){session=null;return res.json({ok:true});}
   return res.status(401).json({error:'Sinov sessiyasi tasdiqlanmadi.'});
  }catch{return res.status(400).json({error:op==='begin'?'Bepul SMS yuborilmadi. Sinov sozlamasini tekshiring.':op.startsWith?.('call_')?'Qo‘ng‘iroq xizmatiga ulanib bo‘lmadi.':'Kod tasdiqlanmadi.'});}
 };
}
