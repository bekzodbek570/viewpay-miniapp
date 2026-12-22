// Optional managed TURN. No account is created and no billable provider is
// contacted unless the owner explicitly installs both credentials in Railway.
// Only an authorized accepted call can reach the provider in vibe-chat.js.
const validKey=/^[A-Za-z0-9_-]{12,128}$/;
const validSecret=/^[A-Za-z0-9._~-]{12,256}$/;
const allowedUrl=/^(?:stun:stun\.cloudflare\.com(?::3478)?|turns?:turn\.cloudflare\.com:(?:3478|443|5349)(?:\?transport=(?:udp|tcp))?)$/i;
export function createTurnIceProvider({env=process.env,fetcher=fetch,now=Date.now}={}){
 let day=0,total=0;const TTL=3600,MAX=60; // conservative issuance ceiling, not a byte/cost guarantee
 return async function iceServers(){
   const key=String(env.VIBE_TURN_KEY_ID||'').trim(),secret=String(env.VIBE_TURN_KEY_SECRET||'').trim();
   if(env.VIBE_TURN_ENABLED!=='true'||!validKey.test(key)||!validSecret.test(secret))return [];
   const date=Math.floor(now()/86400000);
   if(day!==date){day=date;total=0;}
   if(total>=MAX)return [];
   total++;
   try{
     const r=await fetcher('https://rtc.live.cloudflare.com/v1/turn/keys/'+encodeURIComponent(key)+'/credentials/generate-ice-servers',{
       method:'POST',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify({ttl:TTL}),signal:AbortSignal.timeout(3500)
     });
     if(!r.ok)return [];
     const data=await r.json();
     const rows=Array.isArray(data.iceServers)?data.iceServers:[];
     return rows.slice(0,5).flatMap(row=>{
       const urls=(Array.isArray(row.urls)?row.urls:[row.urls]).filter(x=>typeof x==='string'&&allowedUrl.test(x)).slice(0,8);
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
