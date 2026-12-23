import {randomBytes,randomInt,createHmac,timingSafeEqual} from 'node:crypto';

// Owner-only closed trial. Not a production account/session provider.
export function createSmsRuTrial({apiId,ownerPhone,secret,fetchImpl=fetch,now=Date.now}={}) {
  if(typeof apiId!=='string'||!apiId||typeof ownerPhone!=='string'||!/^\+7[0-9]{10}$/.test(ownerPhone)||typeof secret!=='string'||secret.length<32) throw Error('SMS trial is not configured');
  const owner=ownerPhone.slice(1), ttl=5*60*1000;
  let active=null, lastSent=null, sending=false;
  const digest=(id,code)=>createHmac('sha256',secret).update(id+':'+code).digest();
  async function call(path,params={}) {
    const req=await fetchImpl('https://sms.ru/'+path,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({api_id:apiId,json:'1',...params}),signal:AbortSignal.timeout(10000),redirect:'error'});
    if(!req.ok)throw Error('SMS provider unavailable');
    const data=await req.json();
    if(data?.status!=='OK'||data.status_code!==100)throw Error('SMS provider rejected request');
    return data;
  }
  async function begin({phone}={}) {
    if(phone!==ownerPhone||sending||lastSent!==null&&now()-lastSent<60000)throw Error('SMS trial unavailable or requested too soon');
    sending=true;
    try {
      const free=await call('my/free');
      if(!Number.isInteger(free.total_free)||!Number.isInteger(free.used_today)||free.used_today>=free.total_free)throw Error('No free SMS remaining');
      const code=String(randomInt(100000,1000000)),challenge=randomBytes(32).toString('base64url');
      const params={to:owner,msg:'VibeGo kodi: '+code+'. Kodni hech kimga bermang.',ttl:'5'};
      const quote=await call('sms/cost',params), q=quote.sms?.[owner];
      if(q?.status_code!==100||q.cost!==0||q.sms!==1)throw Error('SMS is not confirmed free. Not sent.');
      lastSent=now();active=null;
      const response=await call('sms/send',params);
      const entry=response.sms?.[owner];
      if(entry?.status_code!==100||entry.status!=='OK'||!entry.sms_id)throw Error('SMS was not accepted');
      active={challenge,hash:digest(challenge,code),expires:now()+ttl,attempts:0};
      return {challenge,expiresIn:300};
    } finally {sending=false;}
  }
  function finish({challenge,code}={}) {
    if(!active||active.expires<=now()||active.challenge!==challenge||active.attempts>=5)throw Error('Challenge expired or unavailable');
    active.attempts++;
    if(typeof code!=='string'||!/^\d{6}$/.test(code)||!timingSafeEqual(active.hash,digest(challenge,code)))throw Error('Incorrect SMS code');
    active=null;
    return {phoneVerified:true,scope:'owner-test-only'};
  }
  return {begin,finish};
}
