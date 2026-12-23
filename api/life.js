import {createHmac} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {verifyTelegramInitData} from './telegram-auth.js';
import {configuredProviders,experientialChat} from './_lib/experiential.js';
import {createChannelStore} from './_lib/channel-store.js';
import {today,dayKey,eventOf,play,RuleError,cities,names,gardenCounts,gardens,tasks,challenges,quizVersion,professions,market,lesson,bonusReady} from '../web/life-game.js';

const secret=()=> (process.env.TELEGRAM_BOT_TOKEN||process.env.BOT_TOKEN||'').trim();
const digest=(token,value)=>createHmac('sha256',token).update('vibe-life/v1/'+value).digest('hex');
const alias=(key,p)=>names[p.name]+' '+key.slice(-5).toUpperCase();
const invite=(token,day,key)=>digest(token,'match/'+day+'/'+key).slice(0,10).toUpperCase();
async function connect(){
  const url=process.env.SUPABASE_URL?.trim().replace(/\/rest\/v1\/?$/i,'');
  const keys=new Set([process.env.SUPABASE_SECRET_KEY,process.env.SUPABASE_SERVICE_KEY,process.env.SUPABASE_SERVICE_ROLE_KEY]);
  for(const key of keys){
    if(!url||!key)continue;
    try{
      const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
      const store=createChannelStore(db.storage,'vibe-life-private',2097152);
      const initial=await store.get('city-0');
      return Object.assign(store,{initialLifeSnapshot:initial});
    }catch{}
  }
  throw Error('Life storage unavailable');
}
async function story(day){
  const [provider]=await configuredProviders();
  if(!provider)return eventOf(day);
  const base=eventOf(day);
  const prompt='O‘zbek lotin yozuvida Vibe City bolalar uchun ham mos xayoliy shaharda '+day+
    ' uchun yangi, ijobiy va xavfsiz hikoya yozing. Mavzu uchun ilhom: '+base.text+
    ' Pul, tibbiyot, hujjat, xavf, siyosat, reklama, haqiqiy shaxs va aloqa ma’lumotlari bo‘lmasin.'+
    ' Faqat JSON qaytaring. "text" 140 belgigacha mahalladagi voqea, "a" 42 belgigacha qisqa ish,'+
    ' "b" 42 belgigacha ko‘chat ekib mahallaga ko‘maklashish. Ikkala javob ham birinchi shaxsda.';
  const reply=await experientialChat(provider,[{role:'user',content:prompt}]);
  const obj=JSON.parse(reply.replace(/^```(?:json)?\s*|\s*```$/gi,''));
  if(!['text','a','b'].every(k=>typeof obj?.[k]==='string'&&obj[k].trim().length>=5&&
    obj[k].length<=(k==='text'?175:54)&&/^[a-zA-Z ,!?–—.‘’ʻʼ'\-]+$/.test(obj[k])&&!/\.\w|https|www/i.test(obj[k]))||
    obj.a===obj.b||!/ko[‘’ʻʼ']?chat|daraxt|gul|ekaman|ekamiz/i.test(obj.b))return base;
  return {text:obj.text,a:obj.a,b:obj.b,ai:true};
}

function overview(records,key,p){
  let trees=0,shops=0;
  const gardenTotals=Object.fromEntries(gardens.map(g=>[g.id,0]));
  const list=[];
  for(const [id,v] of records){
    trees+=v.trees;
    const counts=gardenCounts(v);for(const g of gardens)gardenTotals[g.id]+=counts[g.id];
    shops+=v.assets.filter(x=>x.startsWith('shop')).length;
    list.push({alias:alias(id,v),city:v.city,xp:v.xp,face:v.face,mine:id===key});
  }
  list.sort((a,b)=>b.xp-a.xp||a.alias.localeCompare(b.alias));
  function rank(rows){
    let last,place;
    const table=rows.map((row,i)=>{
      if(row.xp!==last)place=i+1;
      last=row.xp;
      return {...row,place};
    });
    return {top:table.slice(0,10),mine:table.find(r=>r.mine)?.place||null,count:table.length};
  }
  return {trees,gardens:gardenTotals,shops,total:list.length,all:rank(list),
    city:p?rank(list.filter(row=>row.city===p.city)):null,
    country:p?rank(list.filter(row=>cities[row.city][1]===cities[p.city][1])):null};
}

// The app runs as a single Railway instance. Serialize related writes, publish
// snapshots only after a successful private upload, and never store a TG profile.
export function makeLife({storage=connect,token=secret,clock=Date.now,generate=story}={}){
  const parts=Array.from({length:8},(_,i)=>'city-'+i),cache=new Map(),reading=new Map();
  let db,queue=Promise.resolve(),currentStory;
  const connectOnce=()=>db??=storage().catch(e=>{db=null;throw e});
  async function get(part){
    if(cache.has(part))return cache.get(part);
    if(reading.has(part))return reading.get(part);
    const pending=(async()=>{
      const store=await connectOnce();
      let value;
      // The private-bucket credential check already downloaded city-0. Reuse it.
      if(part==='city-0'&&Object.hasOwn(store,'initialLifeSnapshot')){
        value=store.initialLifeSnapshot;delete store.initialLifeSnapshot;
      }else value=await store.get(part);
      if(value&&(!value.players||typeof value.players!=='object'))throw Error('Invalid save');
      const data=value?.players||{};
      cache.set(part,data);return data;
    })();
    reading.set(part,pending);
    try{return await pending}finally{if(reading.get(part)===pending)reading.delete(part)}
  }
  async function city(){
    const data=await Promise.all(parts.map(get));
    return data.flatMap(d=>Object.entries(d));
  }
  function transaction(fn){
    const result=queue.then(fn);
    queue=result.catch(()=>{});
    return result;
  }
  async function daily(day){
    if(currentStory?.day!==day){
      const response=Promise.resolve().then(()=>generate(day)).catch(()=>eventOf(day));
      currentStory={day,response};
    }
    let timer;
    try{
      return await Promise.race([currentStory.response,new Promise(resolve=>{
        timer=setTimeout(()=>resolve(eventOf(day)),5500);
      })]);
    }finally{clearTimeout(timer)}
  }
  return async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    const fail=(status,error)=>res.status(status).json({error});
    if(req.method!=='POST')return fail(405,'POST kerak.');
    const {action,initData,move}=req.body||{};
    if(!['load','move','city','story'].includes(action))return fail(400,'Amal topilmadi.');
    const t=token(),u=req.siteActive?.()?req.siteViewer:initData&&verifyTelegramInitData(initData,t);
    if(!u&&(initData||action==='move'||action==='load'))return fail(401,'Saytga qayta kiring yoki botdan oching.');
    const key=u?digest(t,'player/'+u.id).slice(0,24):null;
    const zone=key?parts[parseInt(key[0],16)%parts.length]:null;
    if(action==='story'){
      const day=dayKey(clock());
      return res.json({day,event:await daily(day)});
    }
    try{
      // Reads see committed immutable snapshots and need not wait for unrelated users' writes.
      const execute=action==='move'?transaction:fn=>fn();
      const result=await execute(async()=>{
        const day=dayKey(clock());
        const saved=key?await get(zone):{};
        const player=today(saved[key]||null,day);
        const snapshot=p=>({day,player:p,alias:p?alias(key,p):null,
          code:p?.duel!==undefined?invite(t,day,key):null,...(req.siteNative&&p?{nativeGame:{quizVersion,tasks:[...tasks(p),...professions.map((_,i)=>lesson(i)).filter((_,i)=>!p.known.includes(i))].map(task=>({...task,questions:challenges(p,task.id)})),market,gardens,bonusReady:bonusReady(p)}}:{})});
        if(action==='city')return {day,world:overview(await city(),key,player)};
        if(action==='load')return snapshot(player);
        if(!move||typeof move.type!=='string')throw new RuleError('Amal topilmadi.');
        let opponent;
        if(move.type==='compare'){
          if(player?.duel===undefined||typeof move.code!=='string'||!/^[0-9A-F]{10}$/.test(move.code))throw new RuleError('Bugungi bahs kodini kiriting.');
          const other=(await city()).find(([id,p])=>id!==key&&p.day===day&&p.duel!==undefined&&invite(t,day,id)===move.code);
          if(!other)throw new RuleError('Do‘stingizning bugungi kodini tekshiring. O‘z kodingizni ishlata olmaysiz.');
          opponent=other[1].duel;
        }
        const updated=play(player,move,{day,opponent});
        const players={...saved,[key]:updated};
        await (await connectOnce()).put(zone,{players},true);
        cache.set(zone,players);
        return snapshot(updated);
      });
      return res.json(result);
    }catch(err){
      if(err instanceof RuleError)return fail(409,err.message);
      return fail(503,'Shaharga ulanib bo‘lmadi. Qayta urinib ko‘ring.');
    }
  };
}
export default makeLife();

