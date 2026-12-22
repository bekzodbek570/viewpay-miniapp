// Optional managed TURN. No account is created and no billable provider is
// contacted unless the owner explicitly enables the selected provider in Railway.
// Only an authorized accepted call can reach the provider in vibe-chat.js.
const validKey=/^[A-Za-z0-9_-]{12,128}$/;
const validSecret=/^[A-Za-z0-9._~-]{12,256}$/;
const cloudflareUrl=/^(?:stun:stun\.cloudflare\.com(?::3478)?|turns?:turn\.cloudflare\.com:(?:3478|443|5349)(?:\?transport=(?:udp|tcp))?)$/i;
const turnixUrl=/^(?:stun:stun\.turnix\.io:3478|turns?:[a-z0-9-]+\.turnix\.io:(?:3478|443|5349)(?:\?transport=(?:udp|tcp))?)$/i;
export function createTurnIceProvider({env=process.env,fetcher=fetch,now=Date.now}={}){
 let day=0,total=0,freeUntil=0,freeCheck=null;const TTL=3600,MAX=60; // conservative issuance ceiling, not a byte/cost guarantee
 return async function iceServers(){
   const key=String(env.VIBE_TURN_KEY_ID||'').trim(),secret=String(env.VIBE_TURN_KEY_SECRET||'').trim();
   const turnix=env.VIBE_TURN_PROVIDER==='turnix',token=String(env.TURNIX_API_TOKEN||'').trim();
   if(env.VIBE_TURN_ENABLED!=='true'||(turnix?!validSecret.test(token):(!validKey.test(key)||!validSecret.test(secret))))return [];
   const date=Math.floor(now()/86400000);
   if(day!==date){day=date;total=0;}
   if(total>=MAX)return [];
   total++;
   try{
     // Turnix's free tier has no overage. Fail closed if its plan ever changes.
     // Check the plan at most once per minute; never forward user IPs or identifiers.
     if(turnix&&now()>=freeUntil){
       freeCheck??=(async()=>{
         try{
           const usage=await fetcher('https://turnix.io/api/v1/usage/current',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(2500),redirect:'error'});
           if(!usage.ok)return false;
           const plan=await usage.json();
           const limit=Number(plan.limit_before_avarage_gb),used=Number(plan.current_period_usage_gb);
           if(plan.current_plan!=='FREE'||plan.is_overage_available!==false||!Number.isFinite(limit)||limit<=0||limit>10||!Number.isFinite(used)||used<0||used>=limit)return false;
           freeUntil=now()+60000;return true;
         }catch{return false;}
       })().finally(()=>{freeCheck=null;});
       if(!await freeCheck)return [];
     }
     const endpoint=turnix?'https://turnix.io/api/v1/credentials/ice':'https://rtc.live.cloudflare.com/v1/turn/keys/'+encodeURIComponent(key)+'/credentials/generate-ice-servers';
     const r=await fetcher(endpoint,{
       method:'POST',headers:{Authorization:'Bearer '+(turnix?token:secret),'Content-Type':'application/json'},body:JSON.stringify({ttl:TTL,...(turnix?{preferred_region:'eu-central'}:{})}),signal:AbortSignal.timeout(3500),redirect:'error'
     });
     if(!r.ok)return [];
     const data=await r.json();
     const rows=Array.isArray(data.iceServers)?data.iceServers:[];
     return rows.slice(0,5).flatMap(row=>{
       const urls=(Array.isArray(row.urls)?row.urls:[row.urls]).filter(x=>typeof x==='string'&&(turnix?turnixUrl:cloudflareUrl).test(x)).slice(0,8);
       if(!urls.length)return [];
       if(urls.some(x=>/^turns?:/i.test(x))){
         if(typeof row.username!=='string'||row.username.length>256||typeof row.credential!=='string'||!row.credential||row.credential.length>256)return [];
         return [{urls,username:row.username,credential:row.credential}];
       }
       return [{urls}];
     });
   }catch{return [];}
 };
}
