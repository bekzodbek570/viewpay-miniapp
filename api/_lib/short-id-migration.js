import {createShortVibeIds,shortVibeEnabled} from './short-vibe-id.js';

const CHECKPOINT='direct/short-vibe-id/migration/v1';
export const shortIdMigrationMode=()=>process.env.VIBEGO_SHORT_ID_MIGRATION;
const validMode=m=>m==='dry-run'||m==='apply';
const count=v=>Number.isSafeInteger(v)&&v>=0;
const initial=()=>({version:1,status:'running',offset:0,pass:1,scanned:0,registered:0,allocated:0,passAllocated:0,updatedAt:0});
function validate(raw){
 if(!raw||raw.version!==1||!['running','complete'].includes(raw.status)||!count(raw.offset)||raw.offset>1_000_000||!count(raw.pass)||raw.pass<1||
    !count(raw.scanned)||!count(raw.registered)||!count(raw.allocated)||!count(raw.passAllocated)||!count(raw.updatedAt))throw Error('Invalid migration checkpoint');
 return {version:1,status:raw.status,offset:raw.offset,pass:raw.pass,scanned:raw.scanned,registered:raw.registered,allocated:raw.allocated,passAllocated:raw.passAllocated,updatedAt:raw.updatedAt};
}
function summary(state,status='progress',dryRun=false){
 return {status,dryRun,pass:state.pass,scanned:state.scanned,registered:state.registered,allocated:state.allocated,more:state.status!=='complete'};
}

/** Small, resumable, opt-in background sweep. Uses the existing verified private
 * registration store only; no database/bucket creation, no user/device ID logs.
 * Claims are idempotent across overlapping workers and a checkpoint advances only
 * after every record in its batch completed. Overlapping pages plus a verification
 * pass mitigate offset movement caused by concurrent account additions/deletions.
 * New accounts are also lazily assigned upon registration/profile/chat access. */
export function createShortIdMigrationWorker({
 open,ids=createShortVibeIds(open),mode=shortIdMigrationMode,enabled=shortVibeEnabled,now=Date.now,
 batchSize=8,intervalMs=60_000,retryMs=300_000,initialDelayMs=15_000,
 schedule=setTimeout,unschedule=clearTimeout,log=console,
}={}){
 if(typeof open!=='function'||!Number.isSafeInteger(batchSize)||batchSize<3||batchSize>20)throw Error('Invalid migration worker');
 let timer=null,inFlight=null,started=false,stopped=false,dryState=initial(),preflightDone=false,lastStatus="waiting";
 const overlap=Math.min(2,batchSize-1);
 const active=m=>!stopped&&mode()===m&&validMode(m)&&(m==='dry-run'||enabled());
 const out=(message)=>{log?.info?.('[short-id migration]',message);return message;};
 function nextState(state,batch,m){
  const next={...state,scanned:state.scanned+batch.scanned,registered:state.registered+batch.registered,
   allocated:state.allocated+batch.created,passAllocated:state.passAllocated+batch.created,updatedAt:now()};
  if(batch.nextOffset!==null){next.offset=batch.nextOffset-(m==='apply'?overlap:0);if(next.offset<=state.offset||next.offset>1_000_000)throw Error('No migration progress');}
  else if(m==='dry-run'||(state.pass>=2&&next.passAllocated===0)){next.status='complete';next.offset=0;}
  else{next.pass++;next.offset=0;next.passAllocated=0;}
  return next;
 }
 async function run(){
  const m=mode();
  if(!active(m))return {status:'disabled'};
  try{
   if(m==='dry-run'){
    if(dryState.status==='complete')return summary(dryState,'complete',true);
    const batch=await ids.migrate({dryRun:true,offset:dryState.offset,limit:batchSize,shouldContinue:()=>active(m)});
    if(batch.interrupted||!active(m))return {status:'disabled'};
    dryState=nextState(dryState,batch,m);
    return out(summary(dryState,dryState.status==='complete'?'complete':'progress',true));
   }
   const {store}=await open();
   if(!store||typeof store.get!=='function'||typeof store.put!=='function'||typeof store.referralList!=='function')throw Error('Private store not available');
   const stored=await store.get(CHECKPOINT),state=stored==null?initial():validate(stored);
   if(state.status==='complete')return summary(state,'complete');
   if(!preflightDone){
    // Read-only directory check before making any allocation writes.
    const check=await ids.migrate({dryRun:true,offset:state.offset,limit:batchSize,shouldContinue:()=>active(m)});
    if(check.interrupted||!active(m))return {status:'disabled'};
    preflightDone=true;
    out({status:'preflight-ok',dryRun:true,pass:state.pass,scanned:check.scanned,registered:check.registered,allocated:0,more:true});
   }
   const batch=await ids.migrate({dryRun:false,offset:state.offset,limit:batchSize,shouldContinue:()=>active(m)});
   if(batch.interrupted||!active(m))return {status:'disabled'};
   const next=nextState(state,batch,m);
   if(!await store.put(CHECKPOINT,next,true))throw Error('Migration checkpoint write failed');
   return out(summary(next,next.status==='complete'?'complete':'progress'));
  }catch{
   // Leave checkpoint at its previous position if provider/storage fails. A
   // subsequent bounded attempt replays the same idempotent allocation claims.
   preflightDone=false;
   log?.warn?.('[short-id migration] paused; will retry bounded batch');
   return {status:'retry'};
  }
 }
 function step(){
  if(inFlight)return inFlight;
  inFlight=run().then(result=>{lastStatus=result.status;return result;}).finally(()=>{inFlight=null;});
  return inFlight;
 }
 function queue(delay){
  if(stopped||timer!==null)return;
  timer=schedule(async()=>{
   timer=null;
   const result=await step();
   if(!stopped&&!['complete','disabled'].includes(result.status))queue(result.status==='retry'?retryMs:intervalMs);
  },delay);
  timer?.unref?.();
 }
 function start(){if(started||!active(mode()))return false;started=true;queue(initialDelayMs);return true;}
 function stop(){stopped=true;if(timer!==null){unschedule(timer);timer=null;}}
 return {start,stop,step,status:()=>active(mode())?lastStatus:"disabled"};
}
