/** Public Audius metadata discovery. Audio is never downloaded, copied, or rehosted. */
export const MUSIC_INTERVAL_MS=12*60*60*1000;
export const MUSIC_LANGS=Object.freeze(['uz','ru','tj','tr']);
const SEARCHES=Object.freeze({
 uz:Object.freeze(['uzbek',"o'zbek"]),
 ru:Object.freeze(['russian','русская музыка']),
 tj:Object.freeze(['tajik','тоҷикӣ']),
 tr:Object.freeze(['turkish','türkçe']),
});
const API='https://api.audius.co/v1/tracks/search';
const MAX_ITEMS=20,MAX_BYTES=2*1024*1024;
const key=lang=>'website/music/latest-v1/'+lang;
function time(v){
 if(typeof v==='number')return Number.isSafeInteger(v)&&v>0&&v<8.64e15?v:null;
 if(typeof v!=='string'||v.length>100||!v.trim())return null;
 const t=Date.parse(v);return Number.isSafeInteger(t)&&t>0?t:null;
}
function label(v,max){return typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max):'';}
function publicArtwork(v){
 if(typeof v!=='string'||v.length>1000||/[\x00-\x20\x7f\\]/.test(v))return '';
 try{
  const u=new URL(v),host=u.hostname.toLowerCase();
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||u.search||
     !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(host)||
     /(?:^|\.)(?:localhost|local|internal|home|lan|test|invalid|onion)$/.test(host))return '';
  const established=['audius.co','audius.org','audiuscontent.com'].some(d=>host===d||host.endsWith('.'+d));
  // Audius is decentralized. Its actual artwork URLs often target a registered
  // content node's unrelated public DNS name. Only content-addressed image paths
  // are accepted on such nodes; no query parameters, credentials or local IPs.
  if(!established&&!/^\/content\/[a-zA-Z0-9]{32,128}\/(?:150x150|480x480)\.(?:jpg|jpeg|png|webp)$/i.test(u.pathname))return '';
  return u.href;
 }catch{return '';}
}
/** Only return genuinely accessible, public Audius streams with meaningful metadata. */
function cleanTrack(t){
 if(!t||typeof t!=='object'||typeof t.id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(t.id)||
    t.is_streamable!==true||t.is_unlisted===true||t.is_private===true||t.is_available===false||
    t.is_stream_gated===true||t.is_purchaseable===true||t.is_delete===true||t.stream_conditions!=null||
    !Number.isSafeInteger(t.duration)||t.duration<=0||t.duration>86400)return null;
 const title=label(t.title,250),name=label(t.user?.name,150);
 if(!title||!name)return null;
 const artwork={};
 for(const size of ['150x150','480x480']){
  const url=publicArtwork(t.artwork?.[size]);
  if(url)artwork[size]=url;
 }
 return {id:t.id,title,duration:t.duration,user:{name},artwork,is_streamable:true,
  createdAt:time(t.created_at??t.createdAt),releaseDate:time(t.release_date??t.releaseDate)};
}
// Search engines may fuzzy-match unrelated names (e.g. Taji vs Tajik).
// Explicit matching tags or description/title/user region are a relevance signal,
// not proof of the language of the recording.
const LABEL_MATCH=Object.freeze({
 uz:/(?:uzbek|o'zbek|ўзбек|узбек|tashkent|toshkent|ташкент)/iu,
 ru:/(?:russian|russia|русск|россий|россия)/iu,
 tj:/(?:tajik|tojik|тоҷик|таджик|душанбе|dushanbe)/iu,
 tr:/(?:turkish|turkiye|türkiye|türkçe|turkce|türk)/iu,
});
function matchesShelf(lang,t){
 const s=[t?.title,t?.description,t?.tags,t?.user?.name,t?.user?.location,t?.user?.bio,t?.language,t?.lang]
   .filter(v=>typeof v==='string').map(v=>v.slice(0,2000)).join(' ').normalize('NFKC').replace(/[ʻ‘’ʼ`]/g,"'");
 return LABEL_MATCH[lang].test(s)||[t?.language,t?.lang].some(v=>v===lang);
}
function newest(tracks){
 const unique=new Map();
 for(const item of tracks){
  const t=cleanTrack(item);
  if(!t)continue;
  const prior=unique.get(t.id);
  if(!prior||(t.releaseDate??t.createdAt??0)>(prior.releaseDate??prior.createdAt??0))unique.set(t.id,t);
 }
 return [...unique.values()].sort((a,b)=>(b.releaseDate??b.createdAt??0)-(a.releaseDate??a.createdAt??0)||a.id.localeCompare(b.id)).slice(0,MAX_ITEMS);
}
export async function searchAudius(query,{fetcher=fetch,timeoutMs=12000}={}){
 const u=new URL(API);
 u.search=new URLSearchParams({query,limit:'50',sort_method:'recent',include_purchaseable:'false',app_name:'VibeUz'}).toString();
 const response=await fetcher(u,{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(timeoutMs)});
 if(!response.ok)throw Error('Audius unavailable: HTTP '+response.status);
 // Use a bounded streamed response, not an unbounded object/body.
 const size=Number(response.headers.get('content-length')||0);
 if(size>MAX_BYTES)throw Error('Audius response too large');
 if(!response.body)throw Error('Audius response empty');
 const reader=response.body.getReader(),chunks=[];let total=0;
 try{
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   total+=value.byteLength;if(total>MAX_BYTES)throw Error('Audius response too large');
   chunks.push(Buffer.from(value));
  }
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 const payload=JSON.parse(Buffer.concat(chunks,total).toString('utf8'));
 if(!Array.isArray(payload?.data))throw Error('Audius response invalid');
 return payload.data;
}

/**
 * A per-language persistent snapshot, plus fast in-memory reads.
 * Categories are search-based shelves, not certified lyric-language detection.
 * No GET request triggers a provider/database request.
 */
export function createLatestMusic({
 open,search=searchAudius,now=Date.now,intervalMs=MUSIC_INTERVAL_MS,
 schedule=setTimeout,unschedule=clearTimeout,log=console,
}={}){
 if(typeof open!=='function')throw Error('Existing music snapshot store required');
 if(!Number.isSafeInteger(intervalMs)||intervalMs<=0)throw Error('Invalid music interval');
 const cache=new Map(),lastAttempt=new Map();
 let running=null,started=false,timer=null,boot=null,storePromise=null;
 function store(){
  return storePromise??=Promise.resolve().then(open).then(({store})=>{
   if(!store||typeof store.get!=='function'||typeof store.put!=='function')throw Error('Music store unavailable');
   return store;
  }).catch(error=>{storePromise=null;throw error;});
 }
 function warn(lang,phase,error){
  // Never expose request contents, storage credentials or provider query bodies.
  log?.warn?.('[latest-music] '+lang+' '+phase+' failed',error?.name||'Error');
 }
 function snapshot(lang,updatedAt,items,partial=false){return {lang,updatedAt,items,partial,languageBasis:'metadata_match',languageVerified:false};}
 async function restore(){
  await Promise.all(MUSIC_LANGS.map(async lang=>{
   try{
    const value=await (await store()).get(key(lang));
    if(value?.lang!==lang||!Number.isSafeInteger(value.updatedAt)||value.updatedAt<=0||value.updatedAt>now()||
       !Array.isArray(value.items)||!value.items.length)return;
    const items=newest(value.items);
    if(items.length)cache.set(lang,snapshot(lang,value.updatedAt,items,value.partial===true));
   }catch(error){warn(lang,'restore',error);}
  }));
 }
 async function refreshLang(lang){
  let rows=[],complete=true;
  // Fixed, bounded search requests; metadata only.
  for(const query of SEARCHES[lang]){
   try{
    const result=await search(query);
    if(!Array.isArray(result))throw Error('Invalid track response');
    rows.push(...result.slice(0,50).filter(t=>matchesShelf(lang,t)));
   }catch(error){complete=false;warn(lang,'search',error);}
  }
  // Retain previous successful snapshot on ANY partial failure or empty refresh.
  // On first boot only, a valid partial response is better than inventing data.
  const fresh=newest(rows);
  if(!fresh.length||(!complete&&cache.has(lang)))return false;
  const value=snapshot(lang,now(),fresh,!complete);
  // A first-boot partial response is memory-only: even a failed restore must
  // never allow partial provider data to overwrite a valid persisted snapshot.
  if(complete){
   try{if(!await (await store()).put(key(lang),value,true))throw Error('Snapshot write failed');}
   catch(error){warn(lang,'save',error);}
  }
  // On persistent-store failure, a successful provider response is still useful
  // until process restart. The previously persisted snapshot is not deleted.
  cache.set(lang,value);
  return complete;
 }
 const dueAt=lang=>Math.max(cache.get(lang)?.updatedAt??-Infinity,lastAttempt.get(lang)??-Infinity)+intervalMs;
 function arrange(){
  if(!started)return;
  if(timer!==null)unschedule(timer);
  const next=Math.min(...MUSIC_LANGS.map(dueAt));
  const delay=Math.min(intervalMs,Math.max(1000,next-now()));
  timer=schedule(()=>{
   timer=null;
   void refresh(false).catch(()=>{}).finally(arrange);
  },delay);
  timer?.unref?.();
 }
 function refresh(force=true){
  if(running)return running;
  running=(async()=>{
   const due=MUSIC_LANGS.filter(lang=>force||now()>=dueAt(lang));
   // At most eight requests per scheduled sweep, sequential by language.
   const result={};
   for(const lang of due){
    try{result[lang]=await refreshLang(lang);}
    catch(error){result[lang]=false;warn(lang,'refresh',error);}
    finally{lastAttempt.set(lang,now());}
   }
   return result;
  })().finally(()=>{running=null;});
  return running;
 }
 function start(){
  if(started)return boot;
  started=true;
  boot=(async()=>{
   try{await restore();if(started)await refresh(false);}
   finally{arrange();}
  })();
  return boot;
 }
 function stop(){
  started=false;
  if(timer!==null){unschedule(timer);timer=null;}
 }
 function handler(req,res){
  res.set('Cache-Control','public, max-age=60');
  if(req.method!=='GET')return res.status(405).json({error:'Faqat GET so‘rovi mumkin.'});
  const lang=req.query?.lang??'uz';
  if(typeof lang!=='string'||!MUSIC_LANGS.includes(lang))return res.status(400).json({error:'Til noto‘g‘ri.'});
  return res.json(cache.get(lang)??snapshot(lang,null,[]));
 }
 return {start,stop,refresh,handler};
}
