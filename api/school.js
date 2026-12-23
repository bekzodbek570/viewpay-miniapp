import {createHmac} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {verifyTelegramInitData} from './telegram-auth.js';
import {configuredProviders,experientialChat} from './_lib/experiential.js';
import {createChannelStore} from './_lib/channel-store.js';
import {available,dayKey,weekKey,validGrade,questions,score} from '../web/practice.js';

const botToken=()=>process.env.TELEGRAM_BOT_TOKEN||process.env.BOT_TOKEN;
const choice=n=>Number.isInteger(n)&&n>=0&&n<3;
const activeStore=()=>{
  const url=process.env.SUPABASE_URL?.trim().replace(/\/rest\/v1\/?$/i,'');
  const keys=new Set([process.env.SUPABASE_SECRET_KEY,process.env.SUPABASE_SERVICE_KEY,process.env.SUPABASE_SERVICE_ROLE_KEY]);
  let store;
  return async()=>{
    if(store)return store;
    for(const key of keys){
      if(!url||!key)continue;
      try{
        const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
        const candidate=createChannelStore(db.storage,'vibe-school-private');
        await candidate.get('week-0');
        return store=candidate;
      }catch{}
    }
    throw Error('School storage unavailable');
  };
};

async function aiExplain(prompt){
  const [provider]=await configuredProviders();
  if(!provider)throw Error('AI unavailable');
  return experientialChat(provider,[{role:'user',content:prompt}]);
}

// The Railway service runs one process. Serialize read/modify/write requests and
// keep two rotating weekly files. Use weekly aliases only, never raw profiles.
export function makeSchool({storage=activeStore(),explain=aiExplain,clock=Date.now,token=botToken}={}){
  let queue=Promise.resolve(),cached,expires=0;
  let today;
  const help=new Map(),quota=new Map();
  async function ranking(week,key,entry,now){
    const path='week-'+(Math.floor(Date.parse(week)/604800000)%2);
    if(!cached||cached.week!==week||now>=expires){
      const db=await storage();
      const saved=await db.get(path);
      cached=saved?.week===week?saved:{week,players:{}};
      expires=now+60000;
    }
    const players=cached.players;
    const previous=players[key];
    let duplicate=false;
    if(entry){
      const day=Math.round((Date.parse(entry.date)-Date.parse(week))/86400000);
      if(previous?.[1]===day)duplicate=true;
      else{
        const next={week,players:{...players,[key]:[(previous?.[0]||0)+entry.points,day]}};
        await (await storage()).put(path,next,true);
        cached=next;
      }
    }
    let place=0,prior;
    const results=Object.entries(cached.players).sort((a,b)=>b[1][0]-a[1][0]||a[0].localeCompare(b[0]))
      .map(([id,[points]],i)=>{
        if(prior!==points)place=i+1;
        prior=points;
        return {alias:'Bilimdon '+id.slice(0,6).toUpperCase(),points,place,mine:id===key};
      });
    return {week,top:results.slice(0,10),mine:results.find(row=>row.mine)||null,duplicate};
  }
  function board(...args){
    const read=queue.then(()=>ranking(...args));
    queue=read.catch(()=>{});
    return read;
  }
  return async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store');
    const fail=(status,error)=>res.status(status).json({error});
    if(req.method!=='POST')return fail(405,'POST kerak.');
    const {action,initData,date,grade,subject,round=0,answers,index,pick}=req.body||{};
    if(!['submit','board','explain','questions'].includes(action))return fail(400,'Amal topilmadi.');
    const secret=token();
    const account=req.siteActive?.()?req.siteViewer:initData&&verifyTelegramInitData(initData,secret);
    if((action!=='board'||initData)&&!account)return fail(401,'Saytga qayta kiring yoki botni qayta oching.');
    const now=clock(),day=dayKey(now),week=weekKey(day);
    const key=account?createHmac('sha256',secret).update('school/'+week+'/'+account.id).digest('hex').slice(0,16):null;
    const invalid=()=>fail(400,'Savol yoki javoblar mos kelmadi. Mashqni qayta oching.');
    if(action!=='board'){
      if(action!=='questions'&&date!==day)return fail(409,'Yangi kun boshlandi. Bugungi mashqni oching.');
      if(!validGrade(grade)||!Number.isInteger(round)||round<0||round>1e6||(subject==='daily'&&round!==0)||
        !(subject==='daily'||available(grade).some(s=>s.id===subject)))return invalid();
    }
    if(action==='questions'){
      return res.json({date:day,grade,subject,round,questions:questions({date:day,grade,subject,round})});
    }
    if(action==='explain'){
      if(!Number.isInteger(index)||index<0||index>=10||!choice(pick))return invalid();
      const q=questions({date,grade,subject,round})[index];
      if(q.correct===pick)return invalid();
      if(today!==day){help.clear();quota.clear();today=day}
      // Only a known exercise and selected option leave the server.
      const prompt=[grade+'-sinf o‘quvchisiga o‘zbek lotin yozuvida muloyim tushuntiring.',
        'Xato sababini ko‘rsating va bitta sodda misol bilan tushuntiring. 3 ta qisqa gap. Faqat oddiy matn yozing.',
        'Savol: '+q.prompt,'Tanlangan javob: '+q.choices[pick],'To‘g‘ri javob: '+q.choices[q.correct],
        'Tayanch izoh: '+q.explanation].join('\n');
      try{
        if(!help.has(prompt)){
          const used=quota.get(key)||0;
          if(used>=10||help.size>=1500)return fail(429,'Bugungi AI limiti tugadi. Tayyor izohdan foydalaning.');
          quota.set(key,used+1);
          help.set(prompt,Promise.resolve().then(()=>explain(prompt)).catch(err=>{help.delete(prompt);throw err}));
        }
        const text=await help.get(prompt);
        return res.json({text:text.trim().slice(0,850)});
      }catch{return fail(503,'AI hozir javob bera olmadi. Savol ostidagi izohni o‘qib ko‘ring.')}
    }
    let entry;
    if(action==='submit'){
      if(subject!=='daily'||!Array.isArray(answers)||answers.length!==10||!answers.every(choice))return invalid();
      const points=score(questions({date,grade}),answers)*10;
      entry={date,points};
    }
    try{return res.json(await board(week,key,entry,now))}
    catch{return fail(503,'Reytingga ulanib bo‘lmadi. Birozdan so‘ng qayta urinib ko‘ring.')}
  };
}
export default makeSchool();
