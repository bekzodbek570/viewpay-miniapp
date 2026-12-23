import {createFilmBucket,partBytes} from './films-s3.js';
import {randomBytes} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {isIP} from 'node:net';
const KEY='website/films/catalog-v1', MAX=50_000_000, QUOTA=200_000_000, COUNT=30;
const categories=['O‘zbek kino','Tarjima kino','Multfilm','Hujjatli film','Boshqa'];
const idOk=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
const field=(s,max)=>typeof s==='string'?s.trim().slice(0,max):'';
const path=id=>'kinolar/'+id+'.mp4';
const sectionKeys=['translated','uzbek','cartoon','youtube','english','masha','official'];
const categorySections={'O‘zbek kino':'uzbek','Tarjima kino':'translated','Multfilm':'cartoon'};
const defaults=()=>({enabled:true,carouselEnabled:true,categories:[...sectionKeys],carouselLimit:8});

/** One global catalog configuration; never varies by reviewer, region or caller. */
export function readFilmsConfig(raw=process.env.VIBEGO_FILMS_CONFIG){
 if(raw===undefined||raw===null||raw==='')return defaults();
 try{
   const parsed=typeof raw==='string'?JSON.parse(raw):raw;
   if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error('Invalid config');
   if(parsed.enabled!==undefined&&typeof parsed.enabled!=='boolean')throw Error('Invalid enabled');
   if(parsed.carouselEnabled!==undefined&&typeof parsed.carouselEnabled!=='boolean')throw Error('Invalid carouselEnabled');
   if(parsed.categories!==undefined&&(!Array.isArray(parsed.categories)||parsed.categories.some(k=>!sectionKeys.includes(k))))throw Error('Invalid categories');
   if(parsed.carouselLimit!==undefined&&(!Number.isInteger(parsed.carouselLimit)||parsed.carouselLimit<1||parsed.carouselLimit>10))throw Error('Invalid limit');
   const enabled=parsed.enabled??true;
   return {enabled,carouselEnabled:enabled&&(parsed.carouselEnabled??true),categories:enabled?[...new Set(parsed.categories??sectionKeys)]:[],carouselLimit:parsed.carouselLimit??8};
 }catch{
   // Explicit malformed policy must never accidentally expose disabled content.
   return {enabled:false,carouselEnabled:false,categories:[],carouselLimit:8};
 }
}
function posterUrl(value){
 if(typeof value!=='string')return '';
 const raw=value.trim();
 if(!raw||raw.length>2048||/[\x00-\x20\x7f\\]/.test(raw))return '';
 if(raw.startsWith('/')){
   // No arbitrary same-origin API calls, redirects or path traversal.
   return /^\/(?:posters|images|assets|media)\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.(?:png|jpe?g|webp|avif)$/i.test(raw)?raw:'';
 }
 try{
   const u=new URL(raw);
   const host=u.hostname.replace(/\.$/,'').toLowerCase();
   if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||!host.includes('.')||isIP(host)||host.endsWith('.local')||host.endsWith('.localhost')||host.endsWith('.internal')||host==='localhost')return '';
   return u.href;
 }catch{return '';}
}
function filmYear(value){
 if(typeof value==='string'&&/^\d{4}$/.test(value))value=Number(value);
 return Number.isInteger(value)&&value>=1888&&value<=2100?value:null;
}
const filmCreated=value=>Number.isSafeInteger(value)&&value>0?value:0;

function makeStorage(){
 const url=(process.env.SUPABASE_URL||'').trim().replace(/\/rest\/v1\/?$/i,'');
 const key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key)throw Error('Storage unavailable');
 return createClient(url,key,{auth:{persistSession:false}}).storage.from('vibe-serial-media');
}
export function createFilms({open,storage=makeStorage,bucket=createFilmBucket,now=Date.now,config=readFilmsConfig}){
 let disk;
 const media=()=>disk??=bucket();
 const limits=()=>media()?{maxBytes:5_000_000_000,quotaBytes:20_000_000_000,mode:'multipart'}:{maxBytes:MAX,quotaBytes:QUOTA,mode:'supabase'};
 let pending=Promise.resolve();
 const leaseMs=2*60*60*1000;
 function queue(fn){const run=pending.then(fn);pending=run.catch(()=>{});return run;}
 async function catalog(){
   const {store}=await open();
   const data=await store.get(KEY);
   return {store,items:Array.isArray(data?.items)?data.items:[]};
 }
 const save=async(store,items)=>{if(!await store.put(KEY,{items},true))throw Error('Save failed');};
 const reply=(res,n,error)=>res.status(n).json({error});
 const protect=res=>res.set('Cache-Control','private, no-store');
 const owner=req=>String(req.vibeAdminAppUser?.id)==='8728511614';
 const listing=items=>items.map(({id,title,description,category,posterUrl:poster,year,createdAt})=>({id,title,description,category,posterUrl:posterUrl(poster),year:filmYear(year),createdAt:filmCreated(createdAt)}));
 async function openPublic(req,res){
   protect(res);
   try{
     const policy=readFilmsConfig(config());
     const officialEnabled=policy.enabled&&policy.categories.includes('official');
     if(!officialEnabled)return req.params?.id?reply(res,404,'Film topilmadi.'):res.json({items:[],config:policy});
     const {items}=await catalog();
     const published=items.filter(x=>x?.published===true&&Number.isSafeInteger(x.bytes)&&x.bytes>0&&idOk(x.id)&&categories.includes(x.category)&&(!categorySections[x.category]||policy.categories.includes(categorySections[x.category])))
       .sort((a,b)=>filmCreated(b.createdAt)-filmCreated(a.createdAt));
     if(!req.params?.id)return res.json({items:listing(published),config:policy});
     const film=published.find(x=>x.id===req.params.id);
     if(!film)return reply(res,404,'Film topilmadi.');
     if(film.storage==='s3'){const disk=media();if(!disk)throw Error('Storage unavailable');return res.json({url:await disk.play(path(film.id))});}
     const {data,error}=await storage().createSignedUrl(path(film.id),1800);
     if(error||!data?.signedUrl)throw Error('Play unavailable');
     return res.json({url:data.signedUrl});
   }catch{return reply(res,503,'Kinolar vaqtincha ochilmadi.');}
 }
 async function manage(req,res){
   protect(res);
   if(!owner(req))return reply(res,403,'Faqat administrator uchun.');
   try{
     return await queue(async()=>{
       const {store,items}=await catalog(),body=req.body||{};
       if(body.action==='list')return res.json({items:items.map(({id,title,description,category,published,bytes,storage,uploadUntil,pendingSize,uploadId,posterUrl:poster,year,createdAt})=>({id,title,description,category,published,bytes,storage,uploadPending:!!uploadId||uploadUntil>now(),pendingSize,posterUrl:posterUrl(poster),year:filmYear(year),createdAt:filmCreated(createdAt)})),...limits()});
       const item=idOk(body.id)?items.find(x=>x.id===body.id):null;
       if(body.action==='create'||body.action==='edit'){
         const title=field(body.title,120),description=field(body.description,700),category=body.category;
         if(!title||!categories.includes(category))return reply(res,400,'Film nomi va turini kiriting.');
         if(body.action==='edit'&&!item)return reply(res,404,'Film topilmadi.');
         if(!item&&items.length>=COUNT)return reply(res,409,'Film soni limitiga yetildi.');
         const value=item||{id:randomBytes(16).toString('hex'),published:false,bytes:0,createdAt:now()};
         // Older admin clients omit these fields: preserve existing metadata.
         if(Object.hasOwn(body,'posterUrl')){
           if(typeof body.posterUrl!=='string'||(body.posterUrl.trim()&&!posterUrl(body.posterUrl)))return reply(res,400,'Poster uchun to‘g‘ri HTTPS rasm havolasini kiriting.');
         }
         if(Object.hasOwn(body,'year')&&body.year!==null&&body.year!==''&&filmYear(body.year)===null)return reply(res,400,'Film yilini to‘g‘ri kiriting.');
         Object.assign(value,{title,description,category});
         if(Object.hasOwn(body,'posterUrl'))value.posterUrl=posterUrl(body.posterUrl);
         if(Object.hasOwn(body,'year'))value.year=filmYear(body.year);
         if(!item)items.unshift(value);
         await save(store,items);
         return res.json({ok:true,id:value.id});
       }
       if(!item)return reply(res,404,'Film topilmadi.');
       const backend=media();
       if(body.action==='prepare-upload'&&(backend||item.storage==='s3')){
         if(!backend)return reply(res,503,'Video ombori sozlanmagan.');
         if(item.published||item.bytes)return reply(res,409,'Faqat qoralamaga yuklash mumkin.');
         const bytes=body.bytes,fingerprint=body.fingerprint;
         if(!Number.isSafeInteger(bytes)||bytes<16||bytes>limits().maxBytes||!/^[a-f0-9]{64}$/.test(fingerprint||''))return reply(res,413,'MP4 fayl 5 GB dan oshmasin.');
         if(item.uploadId&&item.uploadUntil<=now())return reply(res,409,'Yuklash muddati o‘tgan. Uni bekor qilib, qaytadan boshlang.');
         if(item.uploadId){
           if(item.pendingSize!==bytes||item.fingerprint!==fingerprint)return reply(res,409,'Davom ettirish uchun aynan oldingi MP4 faylni tanlang yoki yuklashni bekor qiling.');
           const info=await backend.info(path(item.id));
           if(info&&info.bytes===bytes&&info.type==='video/mp4')return res.json({mode:'multipart',partBytes,completed:true});
           const parts=await backend.parts(path(item.id),item.uploadId);
           return res.json({mode:'multipart',partBytes,parts:parts.map(x=>x.PartNumber)});
         }
         if(items.reduce((t,x)=>t+(x.storage==='s3'?(x.bytes||x.pendingSize||0):0),0)+bytes>limits().quotaBytes)return reply(res,413,'Kinolar uchun 20 GB joy to‘lgan.');
         const uploadId=await backend.start(path(item.id));
         Object.assign(item,{storage:'s3',uploadId,pendingSize:bytes,fingerprint,uploadUntil:now()+7*86400000});
         try{await save(store,items)}catch(e){await backend.discard(path(item.id),uploadId);throw e;}
         return res.json({mode:'multipart',partBytes,parts:[]});
       }
       if(['part-url','complete-multipart','cancel-upload'].includes(body.action)){
         if(!backend||item.storage!=='s3'||!item.uploadId||item.bytes)return reply(res,409,'Faol yuklash topilmadi.');
         const count=Math.ceil(item.pendingSize/partBytes);
         const sizeOf=n=>Math.min(partBytes,item.pendingSize-(n-1)*partBytes);
         if(body.action==='part-url'){
           const n=body.part;
           if(!Number.isSafeInteger(n)||n<1||n>count)return reply(res,400,'Video qismi noto‘g‘ri.');
           return res.json({url:await backend.part(path(item.id),item.uploadId,n,sizeOf(n))});
         }
         if(body.action==='cancel-upload'){
           await backend.discard(path(item.id),item.uploadId);
           if(await backend.info(path(item.id)))await backend.remove(path(item.id));
           delete item.uploadId;delete item.pendingSize;delete item.fingerprint;delete item.uploadUntil;
           await save(store,items);return res.json({ok:true});
         }
         let info=await backend.info(path(item.id));
         if(!info){
           const parts=(await backend.parts(path(item.id),item.uploadId)).sort((a,b)=>a.PartNumber-b.PartNumber);
           if(parts.length!==count||parts.some((x,i)=>x.PartNumber!==i+1||x.Size!==sizeOf(i+1)||typeof x.ETag!=='string'))return reply(res,409,'Barcha video qismlari hali yuklanmagan.');
           await backend.complete(path(item.id),item.uploadId,parts);info=await backend.info(path(item.id));
         }
         if(info?.bytes!==item.pendingSize||info?.type!=='video/mp4')return reply(res,409,'Video ombordagi fayl mos kelmadi.');
         item.bytes=info.bytes;
         delete item.uploadId;delete item.pendingSize;delete item.fingerprint;delete item.uploadUntil;
         await save(store,items);return res.json({ok:true});
       }
       if(body.action==='prepare-upload'){
         const bytes=body.bytes;
         if(item.published||item.bytes)return reply(res,409,'Faqat yangi qoralamaga yuklash mumkin.');
         if(item.uploadUntil>now())return reply(res,409,'Yuklash boshlangan. Tekshirish tugmasini bosing.');
         if(!Number.isSafeInteger(bytes)||bytes<16||bytes>MAX)return reply(res,413,'MP4 fayl 50 MB dan oshmasin.');
         if(items.reduce((t,x)=>t+(x.bytes||(x.uploadUntil>now()?x.expectedBytes:0)||0),0)+bytes>QUOTA)return reply(res,413,'Filmlar uchun ajratilgan 200 MB joy to‘lgan.');
         const disk=storage();
         // Clear an abandoned object only after its old upload token expired.
         if(item.uploadUntil){const {error}=await disk.remove([path(item.id)]);if(error)throw error;}
         item.expectedBytes=bytes;item.uploadUntil=now()+leaseMs;
         await save(store,items);
         const {data,error}=await disk.createSignedUploadUrl(path(item.id),{upsert:false});
         if(error||!data?.signedUrl){delete item.expectedBytes;delete item.uploadUntil;await save(store,items);throw Error('Upload link unavailable');}
         return res.json({mode:'supabase',url:data.signedUrl});
       }
       if(body.action==='finish-upload'){
         if(item.bytes)return res.json({ok:true});
         if(!item.uploadUntil)return reply(res,409,'Yuklash hali boshlanmagan.');
         const disk=storage();
         const {data,error}=await disk.list('kinolar',{search:item.id+'.mp4',limit:3});
         if(error)throw error;
         const file=data?.find(x=>x.name===item.id+'.mp4');
         if(!file)return reply(res,409,'Video hali omborga yetib kelmagan.');
         const size=Number(file.metadata?.size);
         const mime=String(file.metadata?.mimetype||'').toLowerCase();
         if(size!==item.expectedBytes||size>MAX||mime!=='video/mp4'){
           const {error}=await disk.remove([path(item.id)]);if(error)throw error;
           return reply(res,400,'Yuklangan faylning turi yoki hajmi mos kelmadi.');
         }
         if(items.reduce((t,x)=>t+(x.bytes||0),0)+size>QUOTA)return reply(res,413,'Film joyi limiti to‘lgan.');
         item.bytes=size;delete item.expectedBytes;delete item.uploadUntil;
         await save(store,items);
         return res.json({ok:true});
       }
       if(body.action==='publish'||body.action==='hide'){
         if(body.action==='publish'&&(!item.bytes||body.rights!==true))return reply(res,400,'MP4 yuklang va tarqatish huquqini tasdiqlang.');
         item.published=body.action==='publish';
         await save(store,items);return res.json({ok:true});
       }
       if(body.action==='remove'){
         if(item.published)return reply(res,409,'Avval filmni yashiring.');
         if(item.uploadUntil>now())return reply(res,409,'Yuklash havolasi tugagach qoralamani o‘chirish mumkin.');
         if(item.storage==='s3'){
           if(!backend)return reply(res,503,'Video ombori sozlanmagan.');
           if(item.uploadId)await backend.discard(path(item.id),item.uploadId);
           await backend.remove(path(item.id));
         }else if(item.bytes||item.uploadUntil){const {error}=await storage().remove([path(item.id)]);if(error)throw error;}
         await save(store,items.filter(x=>x!==item));return res.json({ok:true});
       }
       return reply(res,400,'Noma’lum amal.');
     });
   }catch{return reply(res,503,'Film ma’lumoti saqlanmadi.');}
 }
 return {manage,openPublic};
}
