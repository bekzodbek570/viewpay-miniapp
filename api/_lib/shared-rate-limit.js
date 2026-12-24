import {createHmac} from 'node:crypto';
import {isIP,SocketAddress} from 'node:net';
import {verifyTelegramInitData} from '../telegram-auth.js';

const iptext=value=>{
  if(typeof value!=='string'||value.length>64||value.includes('%'))return null;
  const ip=value.trim();
  if(!isIP(ip))return null;
  try{
    const a=new SocketAddress({address:ip,family:isIP(ip)===6?'ipv6':'ipv4'}).address;
    if(a.startsWith('::ffff:')){
      const tail=a.slice(7);
      if(isIP(tail)===4)return tail;
      const pair=tail.split(':');
      if(pair.length===2&&pair.every(x=>/^[a-f0-9]{1,4}$/i.test(x))){
        const [n,m]=pair.map(x=>parseInt(x,16));return [n>>8,n&255,m>>8,m&255].join('.');
      }
    }
    return a;
  }catch{return null}
};
// Never trust client-provided forwarding headers by default. Trusted
// deployments must firewall the origin to ONLY their proxy and have the
// proxy strip/overwrite the single configured IP header.
export function clientAddress(req,{trustedProxy=false,trustedHeader='x-real-ip',trustedPeers=[]}={}){
  const real=iptext(req.socket?.remoteAddress);
  if(trustedProxy&&real&&trustedPeers.includes(real)){
    const supplied=iptext(req.get?.(trustedHeader));
    if(supplied)return supplied;
  }
  return real||'unknown';
}
export function normalizePhone(value){
  if(typeof value!=='string'||value.length>32)return null;
  let s=value.trim().replace(/[ ()-]/g,'');
  if(/^[78]\d{10}$/.test(s))s='+7'+s.slice(1);
  return /^\+[1-9]\d{7,14}$/.test(s)?s:null;
}
const cleanPath=req=>{
  let p=(req.path||'').split('?')[0].replace(/\/+$/,'').toLowerCase();
  try{p=decodeURIComponent(p)}catch{}
  return p;
};
export function edgeGroup(req){
  const p=cleanPath(req),method=String(req.method||'').toUpperCase();
  if(p==='/api/site/auth-callback'&&method==='GET')return 'auth';
  if(method!=='POST')return null;
  if(p==='/api/native-sms-trial')return 'sms';
  if(/^\/api\/(native|site)\//.test(p)){
    const a=p.split('/').at(-1);
    // Logout/revocation must remain available; not an auth issuance endpoint.
    if(a==='logout')return null;
    if(['google-status','google-cancel','account','identity-status','update','update-download'].includes(a))return 'auth-poll';
    return 'auth';
  }
  if(['/api/site-feed','/api/site-reels','/api/site-preferences','/api/stories','/api/dating','/api/profile','/admin-app/api/stories','/admin-app/api/dating'].includes(p))return 'content';
  if(p==='/api/vibe-chat')return 'chat';
  return null;
}
export function writeGroup(req){
  if(req.method!=='POST')return null;
  const p=cleanPath(req),b=req.body||{},a=b.action;
  if(p==='/api/native-sms-trial')return 'sms';
  if(p==='/api/site/auth-email')return 'email';
  if(p==='/api/vibe-chat'){
    // Chunks need separate quota from file starts.
    if(a==='file-part')return 'file-part';
    if(a==='file-start'||a==='file-finish')return 'upload';
    return null;
  }
  if(p==='/api/site-preferences'&&a==='save'&&Object.hasOwn(b.patch||{},'photo'))return 'upload';
  if(p==='/api/profile'&&(!a||a==='save')&&Object.hasOwn(b,'photo_url'))return 'upload';
  if(p==='/api/dating'){
    if(a==='profile'&&Object.hasOwn(b.profile||{},'photo_url'))return 'upload';
    if(a==='intro'||a==='chat'&&!!b.message)return 'message';
  }
  if(['/api/site-feed','/api/site-reels','/api/stories'].includes(p)){
    if(['publish','upload','create'].includes(a))return 'upload';
    if(a==='comment')return 'message';
  }
  if(p==='/admin-app/api/stories'&&['publish','create','upload'].includes(a))return 'upload';
  return null;
}
const edgeRules={
  auth:{global:360,ip:35,window:60},
  'auth-poll':{global:1800,ip:120,window:60},
  sms:{global:80,ip:20,window:60},
  content:{global:1800,ip:180,window:60},
  chat:{global:3600,ip:360,window:60}
};
const accountRules={
  upload:{window:600,global:600,account:12},
  'file-part':{window:600,global:12000,account:300},
  message:{window:60,global:1800,account:60}
};
const status=(res,n,retry)=>{res.setHeader('Cache-Control','no-store');if(retry)res.setHeader('Retry-After',String(retry));return res.status(n).json({error:n===429?'Juda ko‘p so‘rov. Birozdan keyin qayta urinib ko‘ring.':'Xavfsizlik tekshiruvi vaqtincha ishlamayapti.'})};

export function createSharedRateLimiter({url=process.env.SUPABASE_URL,key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY,secret=process.env.VIBE_RATE_LIMIT_KEY,fetchImpl=fetch,
  trustedProxy=process.env.VIBE_RATE_TRUST_PROXY==='true',trustedHeader='x-real-ip',
  trustedPeers=String(process.env.VIBE_RATE_PROXY_PEERS||'').split(',').map(iptext).filter(Boolean),
  sharedProxy=!!process.env.RAILWAY_ENVIRONMENT_ID,
  verifyTelegram=verifyTelegramInitData}={}){
  let endpoint=null;
  try{
    // Match the production storage client: a Supabase URL may already end
    // in /rest/v1, including a trailing slash or whitespace.
    const u=new URL(String(url||'').trim().replace(/\/rest\/v1\/?$/i,'').replace(/\/+$/,''));
    if(u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash&&u.pathname==='/')endpoint=new URL('/rest/v1/rpc/vibe_consume_rate_limits',u).href;
  }catch{}
  key=typeof key==='string'?key.trim():'';
  secret=typeof secret==='string'?secret.trim():'';
  const ready=!!endpoint&&key.length>15&&/^[A-Za-z0-9_-]{43}$/.test(secret);
  let loggedAt=0;
  function diagnostic(reason){
    if(Date.now()-loggedAt<60000)return;
    loggedAt=Date.now();
    // A fixed category only. Never record URL, credentials, IP or body.
    console.warn('[shared-rate-limit]',reason);
  }
  if(!ready)diagnostic(!endpoint?'invalid-url':key.length<=15?'missing-service-key':'missing-rate-key');
  const digest=(scope,keyValue)=>createHmac('sha256',secret).update(scope+'\0'+keyValue).digest('hex');
  const rule=(scope,k,window,limit)=>({scope,key:digest(scope,k),window,limit});
  async function consume(specs){
    if(!ready)return {unavailable:true};
    try{
      const p_rules=specs.map(s=>rule(...s));
      const response=await fetchImpl(endpoint,{method:'POST',headers:{'content-type':'application/json','apikey':key,'authorization':'Bearer '+key},body:JSON.stringify({p_rules}),signal:AbortSignal.timeout(3000),redirect:'error'});
      if(!response.ok){diagnostic('rpc-http-'+String(response.status||'unknown'));return {unavailable:true}}
      const data=await response.json();
      if(data?.allowed===true&&data.retryAfter===0)return {allowed:true};
      if(data?.allowed===false&&Number.isInteger(data.retryAfter)&&data.retryAfter>=1&&data.retryAfter<=86400)return {allowed:false,retryAfter:data.retryAfter};
      diagnostic('invalid-rpc-response');return {unavailable:true};
    }catch{diagnostic('rpc-transport');return {unavailable:true}}
  }
  // Keep simultaneous database checks bounded per replica, without storing IDs.
  let inFlight=0;
  async function guarded(specs){
    if(inFlight>=64)return {unavailable:true};
    inFlight++;
    try{return await consume(specs)}finally{inFlight--}
  }
  async function allowHttp(res,next,specs){
    const r=await guarded(specs);
    if(r.allowed)return next();
    return r.unavailable?status(res,503):status(res,429,r.retryAfter);
  }
  const ip=req=>clientAddress(req,{trustedProxy,trustedHeader,trustedPeers});
  async function edge(req,res,next){
    const g=edgeGroup(req);if(!g)return next();
    const r=edgeRules[g];
    const specs=[[g+'-global','all',r.window,r.global]];
    // Railway's routing proxy is shared. Until its peer/header trust is
    // verified, keep the global and credential/account quotas but do not
    // misclassify every legitimate user as one low-limit IP.
    const peer=iptext(req.socket?.remoteAddress);
    const verified=trustedProxy&&peer&&trustedPeers.includes(peer)&&iptext(req.get?.(trustedHeader));
    if(!sharedProxy||verified)specs.push([g+'-ip',ip(req),r.window,r.ip]);
    return allowHttp(res,next,specs);
  }
  async function credentials(req,res,next){
    // Parse bounded JSON before this hook. Never key on supplied user IDs.
    const g=writeGroup(req);
    if(g==='sms'){
      const p=normalizePhone(req.body?.phone),op=String(req.body?.op||'');
      const challenge=typeof req.body?.challenge==='string'&&/^[A-Za-z0-9_-]{20,64}$/.test(req.body.challenge)?req.body.challenge:null;
      if(!p&&!challenge)return next(); // IP+global already counted; endpoint validates authorization and challenge
      const send=['begin','call_begin','aero_send'].includes(op);
      const mode=send?'sms-send':'sms-request';
      const specs=[[mode+'-global','all',600,send?40:300]];
      if(p)specs.push([mode+'-phone',p,600,send?3:25]);
      if(challenge)specs.push(['sms-challenge',challenge,600,15]);
      return allowHttp(res,next,specs);
    }
    if(g==='email'){
      const p=typeof req.body?.email==='string'?req.body.email.trim().toLowerCase():null;
      if(!p||p.length>254||!p.includes('@'))return next();
      return allowHttp(res,next,[['email-target-global','all',3600,600],['email-target',p,3600,3]]);
    }
    return next();
  }
  async function authenticated(req,res,next){
    const g=writeGroup(req);if(!Object.hasOwn(accountRules,g))return next();
    const viewer=req.siteViewer?.id??verifyTelegram(req.body?.initData)?.id;
    if(viewer==null)return next(); // existing auth must still reject; IP+global applies
    const id=String(viewer);if(id.length>128)return status(res,400);
    const r=accountRules[g];
    return allowHttp(res,next,[[g+'-global','all',r.window,r.global],[g+'-account',id,r.window,r.account]]);
  }
  async function socketSend(account){
    if(account==null||String(account).length>128)return {unavailable:true};
    const r=accountRules.message;
    return guarded([['message-global','all',r.window,r.global],['message-account',String(account),r.window,r.account]]);
  }
  async function socketCall(account,recipient){
    if(account==null||recipient==null||String(account).length>128||String(recipient).length>128)return {unavailable:true};
    return guarded([['call-global','all',60,300],['call-sender',String(account),60,8],['call-recipient',String(recipient),60,20],['call-pair',JSON.stringify([String(account),String(recipient)]),60,4]]);
  }
  async function authIssue(account,kind){
    if(!['native-pair','telegram-code'].includes(kind)||account==null||String(account).length>128)return {unavailable:true};
    const window=kind==='native-pair'?300:60;
    return guarded([[kind+'-global','all',window,200],[kind+'-account',String(account),window,5]]);
  }
  return {edge,credentials,authenticated,socketSend,socketCall,authIssue,ready};
}
