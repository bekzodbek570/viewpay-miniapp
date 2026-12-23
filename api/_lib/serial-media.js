import {isIP} from 'node:net';

const categoryKeys=['uz','tr','ru'];
const validName=name=>typeof name==='string'&&name.length<=440&&/^[a-f0-9]{32}-[a-zA-Z0-9_-]+\.mp4$/.test(name);
const defaults=()=>({enabled:true,carouselEnabled:true,categories:[...categoryKeys],carouselLimit:8});

export function readSerialConfig(raw=process.env.VIBEGO_SERIALS_CONFIG){
 if(raw===undefined||raw===null||raw==='')return defaults();
 try{
  const x=typeof raw==='string'?JSON.parse(raw):raw;
  if(!x||typeof x!=='object'||Array.isArray(x))throw Error();
  if(x.enabled!==undefined&&typeof x.enabled!=='boolean'||x.carouselEnabled!==undefined&&typeof x.carouselEnabled!=='boolean')throw Error();
  if(x.categories!==undefined&&(!Array.isArray(x.categories)||x.categories.some(k=>!categoryKeys.includes(k))))throw Error();
  if(x.carouselLimit!==undefined&&(!Number.isInteger(x.carouselLimit)||x.carouselLimit<1||x.carouselLimit>10))throw Error();
  const enabled=x.enabled??true;
  return {enabled,carouselEnabled:enabled&&(x.carouselEnabled??true),categories:enabled?[...new Set(x.categories??categoryKeys)]:[],carouselLimit:x.carouselLimit??8};
 }catch{return {enabled:false,carouselEnabled:false,categories:[],carouselLimit:8};}
}
function decodeTitle(name){
 try{
  if(!validName(name))return '';
  const payload=name.slice(33,-4), bytes=Buffer.from(payload,'base64url');
  if(bytes.toString('base64url')!==payload)return '';
  const decoded=new TextDecoder('utf-8',{fatal:true}).decode(bytes).trim();
  return decoded.length<=304&&!/[\x00-\x1f\x7f]/.test(decoded)?decoded:'';
 }catch{return '';}
}
function safePoster(value){
 if(typeof value!=='string')return '';
 const raw=value.trim();
 if(!raw||raw.length>2048||/[\x00-\x20\x7f\\]/.test(raw))return '';
 if(raw.startsWith('/'))return /^\/(?:posters|images|assets|media)\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.(?:png|jpe?g|webp|avif)$/i.test(raw)?raw:'';
 try{
  const u=new URL(raw),host=u.hostname.replace(/\.$/,'').toLowerCase();
  // Poster metadata must be a public image address, never an expiring signed storage credential.
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||u.search||!host.includes('.')||isIP(host)||host.endsWith('.local')||host.endsWith('.localhost')||host.endsWith('.internal'))return '';
  return u.href;
 }catch{return '';}
}
function positiveInt(value){
 if(typeof value==='string'&&/^\d{1,5}$/.test(value))value=Number(value);
 return Number.isInteger(value)&&value>0&&value<=10000?value:null;
}
function explicitNumber(title,word){
 const normalized=title.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/ı/g,'i');
 const before=new RegExp('(?:^|[^\\p{L}\\p{N}])([0-9]{1,5})[.\\s-]*(?:'+word+')(?!\\p{L})','gu');
 const after=new RegExp('(?:^|[^\\p{L}\\p{N}])(?:'+word+')[.\\s-]*([0-9]{1,5})(?![0-9])','gu');
 // Do not invent a specific episode from ranges or collections.
 if(/\d\s*[-–—]\s*\d/.test(normalized))return null;
 const left=[...normalized.matchAll(before)].map(m=>positiveInt(m[1])).filter(x=>x!==null);
 const right=[...normalized.matchAll(after)].map(m=>positiveInt(m[1])).filter(x=>x!==null);
 const labels='(?:qism|кисм|қисм|bolum|серия|серии|episode|fasl|sezon|сезон|season)';
 const leftPair=new RegExp('\\d+[.\\s-]*'+labels+'[.\\s-]+\\d+[.\\s-]*'+labels+'(?!\\p{L})','u').test(normalized);
 const rightPair=new RegExp(labels+'[.\\s-]*\\d+[.\\s-]+'+labels+'[.\\s-]*\\d+','u').test(normalized);
 const matches=leftPair&&!rightPair?left:rightPair&&!leftPair?right:[...left,...right];
 return matches.length===1?matches[0]:null;
}
function serialRecord(row,category){
 if(!row||row.id===null||row.is_delete_marker===true||row.archived_at||!validName(row.name))return null;
 const title=decodeTitle(row.name);
 if(!title)return null;
 const meta=row.metadata&&typeof row.metadata==='object'?row.metadata:{};
 if(meta.size!==undefined&&(!Number.isFinite(Number(meta.size))||Number(meta.size)<=0))return null;
 if(meta.mimetype&&meta.mimetype!=='video/mp4'&&meta.mimetype!=='application/octet-stream')return null;
 const createdAt=typeof row.created_at==='string'?Date.parse(row.created_at):NaN;
 const episode=positiveInt(meta.episode)??explicitNumber(title,'qism|кисм|қисм|bolum|серия|серии|episode');
 const season=positiveInt(meta.season)??explicitNumber(title,'fasl|sezon|сезон|season');
 return {name:row.name,title,category,posterUrl:safePoster(meta.posterUrl??meta.poster_url),createdAt:Number.isSafeInteger(createdAt)&&createdAt>0?createdAt:0,episode,season,episodeCount:positiveInt(meta.episodeCount??meta.episode_count)};
}

/** Read-only authenticated archive; no upload, publication or arbitrary storage paths. */
export function createSerialMediaHandler({authenticate,openFiles,config=readSerialConfig}){
 return async function serialMedia(req,res){
  res.set('Cache-Control','private, no-store');
  const {initData,action,category,name}=req.body||{};
  const reply=(status,error)=>res.status(status).json({error});
  try{
   if(!await authenticate(req,initData))return reply(401,'Avval VibeGo yoki Telegram hisobiga kiring.');
   if(!['list','play','latest'].includes(action)||(action!=='latest'&&!categoryKeys.includes(category)))return res.sendStatus(400);
   const policy=readSerialConfig(config());
   if(action==='latest'&&(!policy.enabled||!policy.carouselEnabled||!policy.categories.length))return res.json({items:[],config:policy});
   if(action!=='latest'&&(!policy.enabled||!policy.categories.includes(category)))return reply(404,'Serial topilmadi.');
   if(action==='play'&&!validName(name))return res.sendStatus(400);
   const files=await openFiles();
   if(action==='play'){
    const {data,error}=await files.createSignedUrl(category+'/'+name,14400);
    if(error||!data?.signedUrl)throw Error('play');
    return res.json({url:data.signedUrl});
   }
   async function list(key){
    const {data,error}=await files.list(key,{limit:100,sortBy:{column:'created_at',order:'desc'}});
    if(error||!Array.isArray(data))throw Error('list');
    return data.map(row=>serialRecord(row,key)).filter(Boolean).sort((a,b)=>b.createdAt-a.createdAt||a.name.localeCompare(b.name));
   }
   if(action==='list')return res.json({items:await list(category),config:policy});
   const items=(await Promise.all(policy.categories.map(list))).flat()
    .sort((a,b)=>b.createdAt-a.createdAt||a.category.localeCompare(b.category)||a.name.localeCompare(b.name))
    .slice(0,policy.carouselLimit);
   return res.json({items,config:policy});
  }catch{return reply(503,'Video ombori bilan bog‘lanib bo‘lmadi.');}
 };
}
