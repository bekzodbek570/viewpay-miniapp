import {createHash,randomBytes} from 'node:crypto';
// Isolated test-mode provider. No live identity record, names, document images
// or library of face templates can be written through these endpoints.
const validAccount=id=>/^(?:[1-9]\d{0,14}|vibe_[a-f0-9]{32})$/.test(String(id));
const validUuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const path=id=>'website/didit-sandbox/'+createHash('sha256').update('vibego-didit-test:'+String(id)).digest('hex');
const normalize=s=>String(s||'').trim().toLowerCase().replace(/_/g,' ');
const urlValid=value=>{try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='verify.didit.me'&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&/^\/(?:[a-z-]+\/)?session\/[A-Za-z0-9_-]+\/?$/.test(u.pathname)}catch{return false}};
const sessionToken=url=>urlValid(url)?new URL(url).pathname.replace(/\/$/,'').split('/').pop():null;
const started=url=>({status:'started',url,sessionToken:sessionToken(url),verified:false});
const everyApproved=rows=>Array.isArray(rows)&&rows.length>0&&rows.every(r=>normalize(r?.status)==='approved');
export function sandboxDecision(data,record){
 if(data?.session_id!==record?.sessionId||data?.vendor_data!==record?.vendor||data?.workflow_id!==record?.workflow||data?.session_kind!=='user')return {status:'invalid',sandboxApproved:false,verified:false};
 const state=normalize(data.status);
 if(state==='approved'){
  const approved=everyApproved(data.id_verifications)&&everyApproved(data.liveness_checks)&&everyApproved(data.face_matches);
  return {status:approved?'sandbox-approved':'incomplete',sandboxApproved:approved,verified:false};
 }
 return {status:['declined','expired','abandoned','in review','in progress','not started','awaiting user','kyc expired','resubmitted'].includes(state)?state:'pending',sandboxApproved:false,verified:false};
}
export function createDiditSandbox({open,now=Date.now,fetcher=(...args)=>fetch(...args),config=()=>({key:process.env.VIBE_DIDIT_SANDBOX_API_KEY,workflow:process.env.VIBE_DIDIT_SANDBOX_WORKFLOW_ID,allowed:process.env.VIBE_DIDIT_SANDBOX_ALLOWED_ACCOUNT,enabled:process.env.VIBE_DIDIT_SANDBOX_ENABLED==='true'})}){
 const busy=new Set();
 const ready=(id,c,owner=false)=>validAccount(id)&&c.enabled===true&&(owner===true||String(id)===String(c.allowed))&&typeof c.key==='string'&&c.key.startsWith('sk_test_')&&c.key.length>=20&&validUuid(c.workflow);
 async function api(c,route,body){
   const response=await fetcher('https://verification.didit.me/v3/session/'+route,{method:body?'POST':'GET',headers:{'x-api-key':c.key,'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(15000),...(body?{body:JSON.stringify(body)}:{})});
   if(!response.ok)throw Error('Didit sandbox unavailable');
   return response.json();
 }
 return {
   enabled:(id,owner)=>ready(id,config(),owner),
   async start(id,consent,owner=false,country=null){
     const c=config();if(!ready(id,c,owner)||consent!==true||(country!==null&&(typeof country!=='string'||! /^[A-Z]{3}$/.test(country))))return {status:'unavailable',verified:false};
     if(busy.has(id))return {status:'busy',verified:false};
     busy.add(id);
     try{
       const {store}=await open(),key=path(id),prior=await store.get(key);
       if(prior?.sessionId&&prior.until>now()&&prior.workflow===c.workflow&&(!country||prior.country===country)&&urlValid(prior.url)){
         // The user explicitly tapped Start and consented to a new sandbox test.
         // Reuse an unfinished session; start fresh only after a provider-confirmed terminal outcome.
         let d;try{d=sandboxDecision(await api(c,encodeURIComponent(prior.sessionId)+'/decision/'),prior);}catch{return started(prior.url);}
         if(!['sandbox-approved','declined','expired','abandoned'].includes(d.status))return started(prior.url);
       }
       if(!prior?.sessionId&&prior?.reservedUntil>now())return {status:'busy',verified:false};
       // Reserve before external POST. An uncertain timeout does not retry automatically.
       const vendor='vibego-test-'+randomBytes(24).toString('hex'),reserved={vendor,workflow:c.workflow,country,reservedUntil:now()+120000};
       if(!await store.put(key,reserved,!!prior))return {status:'busy',verified:false};
       const data=await api(c,'',{workflow_id:c.workflow,vendor_data:vendor,language:'uz',session_expiration_time:3600,sandbox_scenario:'approve',...(country?{expected_details:{id_country:country}}:{})});
       if(!validUuid(data.session_id)||data.workflow_id!==c.workflow||data.vendor_data!==vendor||!urlValid(data.url)||(data.session_token&&data.session_token!==sessionToken(data.url)))return {status:'invalid',verified:false};
       const row={...reserved,sessionId:data.session_id,url:data.url,until:now()+3600000};
       if(!await store.put(key,row,true))return {status:'unavailable',verified:false};
       return started(row.url);
     }catch{return {status:'unavailable',verified:false};}finally{busy.delete(id);}
   },
   async status(id,owner=false){
     const c=config();if(!ready(id,c,owner))return {status:'unavailable',verified:false,sandboxApproved:false};
     try{
       const {store}=await open(),row=await store.get(path(id));
       if(!validUuid(row?.sessionId)||row.workflow!==c.workflow||row.until<=now())return {status:'not started',verified:false,sandboxApproved:false};
       const result=sandboxDecision(await api(c,encodeURIComponent(row.sessionId)+'/decision/'),row);
       // Explicitly return only non-sensitive status. The provider reply never
       // reaches logs, general profile storage, or a live identity record.
       return result;
     }catch{return {status:'unavailable',verified:false,sandboxApproved:false};}
   }
 };
}
