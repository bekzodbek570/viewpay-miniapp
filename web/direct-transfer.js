// Fixed-width worker pool. No new work is launched after a failure, and
// rejection is delayed until in-flight work has settled (before upload abort).
export async function transferChunks(count,work,progress=()=>{},isCurrent=()=>true){
  if(!Number.isInteger(count)||count<=0)throw Error('Fayl bo‘laklari noto‘g‘ri.');
  const results=new Array(count);
  let next=0,done=0,failed=false,error;
  async function worker(){
    while(!failed&&next<count){
      try{
        if(!isCurrent())throw Error('Suhbat o‘zgardi.');
        const index=next++;
        results[index]=await work(index,()=>!failed&&isCurrent());
        if(!isCurrent())throw Error('Suhbat o‘zgardi.');
        if(!failed)progress(Math.round(++done/count*100));
      }catch(e){if(!failed){failed=true;error=e}}
    }
  }
  await Promise.all([worker(),worker()]);
  if(failed)throw error;
  return results;
}
// Only idempotent file parts and reads may use this function. Do not retry
// denied requests, rate limits, invalid data, or cryptographic failures.
export async function retryChunk(work,isCurrent=()=>true,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
  for(let attempt=0;;attempt++){
    if(!isCurrent())throw Error('Suhbat o‘zgardi.');
    try{return await work()}catch(error){
      if(attempt>=1||!isCurrent()||!(error instanceof TypeError||[408,500,502,503,504].includes(error?.status)))throw error;
      await wait(300);
    }
  }
}
