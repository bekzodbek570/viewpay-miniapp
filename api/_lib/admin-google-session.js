import {createHash,randomBytes} from 'node:crypto';

const COOKIE='__Secure-vibe_admin', TTL=2*60*60*1000;
const KEY='website/admin-google/current';
const random=()=>randomBytes(32).toString('base64url');
const hash=id=>createHash('sha256').update(id).digest('hex');
const cookieValue=req=>{const parts=(req.get('cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(COOKIE+'='));
  const id=parts.length===1?parts[0].slice(COOKIE.length+1):'';
  return /^[\w-]{43}$/.test(id)?id:null;
};
const flags='; Path=/admin-app/; Secure; HttpOnly; SameSite=Strict';
export function createAdminGoogleSession({open,firebase,owner,ownerEmail=()=>process.env.VIBE_ADMIN_GOOGLE_EMAIL,now=Date.now}){
 const email=()=>String(ownerEmail()||'').trim().toLowerCase();
 const rate=new Map();
 function canTry(req){
   const t=now();
   for(const [key,val] of rate)if(val.until<=t)rate.delete(key);
   const id=req.socket?.remoteAddress||'unknown';
   const shared=rate.get('.all');
   if((shared?.count||0)>=120||rate.size>=1024)return false;
   const val=rate.get(id);
   if((val?.count||0)>=60)return false;
   for(const key of [id,'.all']){
      const old=rate.get(key);rate.set(key,{count:(old?.count||0)+1,until:old?.until||t+600000});
   }
   return true;
 }
 function config(){return email()&&open?firebase.config():null;}
 async function start(req,res){
   const fail=(n,error)=>res.status(n).json({error});
   if(!config())return fail(503,'Google orqali administrator kirishi sozlanmagan.');
   if(!canTry(req))return fail(429,'Birozdan keyin qayta urinib ko‘ring.');
   let verified;try{verified=await firebase.identity(req.body?.idToken)}catch{return fail(401,'Google orqali kirish tasdiqlanmadi.');}
   const allow=email();
   if(!allow||verified.email!==allow)return fail(403,'Bu Google hisobi administratorniki emas.');
   const {store}=await open();
   const id=random(),csrf=random(),until=now()+TTL;
   if(!await store.put(KEY,{digest:hash(id),csrf,until,owner:hash(allow)},true))throw Error('Admin session not saved');
   res.set('Set-Cookie',COOKIE+'='+id+flags+'; Max-Age='+TTL/1000).json({ok:true});
 }
 async function account(req){
   const id=cookieValue(req),allow=email();
   if(!id||!allow||!config())return null;
   const {store}=await open();
   const saved=await store.get(KEY);
   if(!saved||saved.digest!==hash(id)||saved.until<=now()||saved.owner!==hash(allow)||!(/^[\w-]{43}$/).test(saved.csrf))return null;
   return {adminGoogle:true,initData:saved.csrf,initDataUnsafe:{user:{id:owner}}};
 }
 return {config,start,account};
}
