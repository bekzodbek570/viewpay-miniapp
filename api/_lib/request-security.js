import {isIP} from 'node:net';

// Fixed-window limits with bounded memory. Counters are process-local; they
// protect upstream quotas and are not a replacement for edge DDoS controls.
export function createRateGuard({now=Date.now,windowMs=60_000,perKey,global,maxKeys=4096}){
  let start=now(),total=0;
  const counts=new Map();
  return key=>{
    const time=now();
    if(time-start>=windowMs||time<start){start=time;total=0;counts.clear()}
    if(total>=global||!key)return false;
    const count=counts.get(key)||0;
    if(count>=perKey||(!count&&counts.size>=maxKeys))return false;
    counts.set(key,count+1);total++;
    return true;
  };
}
export function clientRateKey(req,railway=Boolean(process.env.RAILWAY_ENVIRONMENT_ID)){
  const read=name=>req.get?.(name);
  if(railway&&/^[a-z]{3}\d{1,3}$/i.test(read('x-railway-edge')||'')){
    const ip=String(read('x-real-ip')||'').trim();
    if(isIP(ip))return ip;
  }
  const socket=req.socket?.remoteAddress;
  return isIP(socket||'')?socket:'unknown';
}
const aiGuard=createRateGuard({perKey:15,global:150});
const videoGuard=createRateGuard({perKey:15,global:90});
export const allowAI=account=>aiGuard(String(account||''));
export const allowVideo=req=>videoGuard(clientRateKey(req));
export function tooMany(res){
  res.setHeader('Retry-After','60');
  return res.status(429).json({error:'Juda ko‘p so‘rov yuborildi. Bir daqiqadan keyin qayta urinib ko‘ring.'});
}
export function baselineHeaders(_req,res,next){
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
  res.setHeader('Strict-Transport-Security','max-age=31536000');
  return next();
}
export function safeErrors(error,req,res,next){
  if(res.headersSent)return next(error);
  if(error?.type==='entity.too.large')return res.status(413).json({error:'Fayl yoki so‘rov juda katta.'});
  if(['entity.parse.failed','request.aborted','request.size.invalid'].includes(error?.type))return res.status(400).json({error:'So‘rov formati noto‘g‘ri.'});
  const status=Number(error?.status||error?.statusCode);
  if(Number.isInteger(status)&&status>=400&&status<500)return res.status(status).json({error:'So‘rov bajarilmadi.'});
  // Never send stack traces, upstream credentials, database details or request bodies.
  console.warn('[HTTP] Request failed',String(req.method||''),Number.isInteger(status)?status:500);
  return res.status(500).json({error:'Server xatosi. Keyinroq qayta urinib ko‘ring.'});
}
