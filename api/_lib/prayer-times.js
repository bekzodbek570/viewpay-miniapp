const CITIES={"Uzbekistan":["Tashkent","Angren","Samarkand","Bukhara","Andijan","Fergana","Namangan","Jizzakh","Urgench","Navoi","Karshi","Termez","Gulistan","Nukus"],"Turkey":["Adana","Adıyaman","Afyonkarahisar","Ağrı","Amasya","Ankara","Antalya","Artvin","Aydın","Balıkesir","Bilecik","Bingöl","Bitlis","Bolu","Burdur","Bursa","Çanakkale","Çankırı","Çorum","Denizli","Diyarbakır","Edirne","Elazığ","Erzincan","Erzurum","Eskişehir","Gaziantep","Giresun","Gümüşhane","Hakkari","Hatay","Isparta","Mersin","İstanbul","İzmir","Kars","Kastamonu","Kayseri","Kırklareli","Kırşehir","Kocaeli","Konya","Kütahya","Malatya","Manisa","Kahramanmaraş","Mardin","Muğla","Muş","Nevşehir","Niğde","Ordu","Rize","Sakarya","Samsun","Siirt","Sinop","Sivas","Tekirdağ","Tokat","Trabzon","Tunceli","Şanlıurfa","Uşak","Van","Yozgat","Zonguldak","Aksaray","Bayburt","Karaman","Kırıkkale","Batman","Şırnak","Bartın","Ardahan","Iğdır","Yalova","Karabük","Kilis","Osmaniye","Düzce"],"Russia":["Moscow","Balashikha","Khimki","Mytishchi","Podolsk","Korolyov","Lyubertsy","Odintsovo","Serpukhov","Kolomna","Krasnogorsk","Sergiyev Posad"]};
import {createHash} from 'node:crypto';
import {createRateGuard,clientRateKey,tooMany} from './request-security.js';
const ZONES={Uzbekistan:'Asia/Tashkent',Turkey:'Europe/Istanbul',Russia:'Europe/Moscow'};
const PRAYERS=['Fajr','Sunrise','Dhuhr','Asr','Maghrib','Isha'];
const TTL=24*3600000;
const DATE=/^\d{4}-\d{2}-\d{2}$/;
const dayISO=(time,zone)=>{const p=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(time);return ['year','month','day'].map(k=>p.find(x=>x.type===k)?.value).join('-');};
const time=v=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d(?:\s|$)/.test(v)?v.slice(0,5):null;
function canonicalDate(v){if(typeof v!=='string'||!DATE.test(v))return false;const d=new Date(v+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v;}
function query(q,now){
 const country=q?.country,city=q?.city,date=q?.date;
 if(typeof country!=='string'||!Object.hasOwn(CITIES,country)||typeof city!=='string'||!CITIES[country].includes(city)||!canonicalDate(date))throw Error('Davlat, shahar va sanani tekshiring.');
 const timezone=ZONES[country],today=dayISO(now,timezone);
 if(Math.abs(Date.parse(today)-Date.parse(date))>86400000)throw Error('Bugungi sana uchun so‘rov yuboring.');
 return {country,city,date,timezone,month:date.slice(0,7)};
}
const daysInMonth=month=>{const [y,m]=month.split('-').map(Number);return new Date(Date.UTC(y,m,0)).getUTCDate();};
function validateMonthly(record,q){
 if(!record||record.country!==q.country||record.city!==q.city||record.month!==q.month||record.timezone!==q.timezone||record.method!==3||!Number.isFinite(record.at)||!Array.isArray(record.rows)||record.rows.length!==daysInMonth(q.month))return null;
 for(let i=0;i<record.rows.length;i++){const row=record.rows[i];if(row?.date!==q.month+'-'+String(i+1).padStart(2,'0')||!PRAYERS.every(key=>typeof row.timings?.[key]==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(row.timings[key])))return null;}
 return record;
}
export function normalizePrayerMonth(json,q,at){
 if(json?.code!==200||!Array.isArray(json.data))throw Error('bad upstream calendar');
 const rows=json.data.map(x=>{
  const m=String(x?.date?.gregorian?.date||'').match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if(!m||x?.meta?.timezone!==q.timezone||Number(x?.meta?.method?.id)!==3)throw Error('wrong city timezone or method');
  const date=m[3]+'-'+m[2]+'-'+m[1],timings={};
  for(const key of PRAYERS){const v=time(x?.timings?.[key]);if(!v)throw Error('invalid prayer time');timings[key]=v;}
  return {date,timings};
 });
 const value={country:q.country,city:q.city,month:q.month,timezone:q.timezone,method:3,at,rows};
 if(!validateMonthly(value,q))throw Error('incomplete upstream month');
 return value;
}
const storageKey=q=>'website/prayer-times/v1/'+createHash('sha256').update(q.country+':'+q.city).digest('hex');
export function createPrayerTimesHandler({open=null,fetcher=fetch,now=Date.now,log=console.warn,rate=createRateGuard({perKey:35,global:300})}={}){
 const memory=new Map(),pending=new Map();
 function remember(key,value){memory.delete(key);memory.set(key,value);while(memory.size>220)memory.delete(memory.keys().next().value);}
 async function persisted(q){if(!open)return null;try{const {store}=await open();return validateMonthly(await store.get(storageKey(q)),q);}catch{return null;}}
 async function refresh(q,key){
  const url=new URL('https://api.aladhan.com/v1/calendarByCity/'+q.month.replace('-','/'));url.search=new URLSearchParams({city:q.city,country:q.country,method:'3'}).toString();
  const response=await fetcher(url,{signal:AbortSignal.timeout(12000),redirect:'error'});
  if(!response.ok){const err=Error('upstream HTTP');err.status=response.status;throw err;}
  const value=normalizePrayerMonth(await response.json(),q,now());remember(key,value);
  if(open)try{const {store}=await open();await store.put(storageKey(q),value,true);}catch{log('[prayer] cache persistence unavailable');}
  return value;
 }
 return async (req,res)=>{
  if(req.method!=='GET')return res.status(405).json({error:'Faqat GET so‘rovi mumkin.'});
  let q;try{q=query(req.query,now());}catch(e){return res.status(400).json({error:e.message});}
  const key=q.country+':'+q.city+':'+q.month;
  let old=memory.get(key);
  if(!old){old=await persisted(q);if(old)remember(key,old);}
  const serve=(record,cached,stale)=>{
   const row=record.rows.find(x=>x.date===q.date);
   if(!row)return res.status(503).json({error:'Shu sana jadvali mavjud emas.'});
   res.set('Cache-Control','public, max-age=300');
   return res.json({country:q.country,city:q.city,date:q.date,timezone:q.timezone,method:3,estimated:true,source:'AlAdhan',timings:row.timings,cached,stale});
  };
  if(old&&now()-old.at>=0&&now()-old.at<TTL)return serve(old,true,false);
  if(!pending.has(key)){
   if(pending.size>=8||!rate(clientRateKey(req))){if(old)return serve(old,true,true);return tooMany(res);}
   const task=refresh(q,key).finally(()=>pending.delete(key));pending.set(key,task);
  }
  try{return serve(await pending.get(key),false,false);}
  catch(e){
   log('[prayer] upstream failed',e?.status?('HTTP '+e.status):e?.name==='TimeoutError'||e?.name==='AbortError'?'timeout':'invalid or unavailable response');
   if(old)return serve(old,true,true);
   res.set('Cache-Control','no-store');return res.status(503).json({error:'Shu sana namoz jadvali vaqtincha olinmadi. Qayta urinib ko‘ring.'});
  }
 };
}
