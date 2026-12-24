import {diyanet1448} from './ramadan-diyanet-1448.js';
import {countryFor,ramadanMethodNames,ramadanCoordinates} from '../../web/ramadan-cities.js';
const placeValid=s=>typeof s==='string'&&s.length>=2&&s.length<=75&&/^[\p{L}\p{M}][\p{L}\p{M}\s.'’‘-]*$/u.test(s);
const time=s=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d(?:\s|$)/.test(s)?s.slice(0,5):null;
const date=s=>{const m=String(s).match(/^(\d\d)-(\d\d)-(\d{4})$/);if(!m)return null;const iso=m[3]+'-'+m[2]+'-'+m[1],d=new Date(iso+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().startsWith(iso)?iso:null;};
export function calendarQuery(query){
  const country=countryFor(query.country);
  if(!country)throw Error('Davlatni tanlang.');
  const year=Number(query.year);
  if(!Number.isInteger(year)||year<1447||year>1451)throw Error('Ramazon yilini tanlang.');
  const customCountry=country[0]==='other'?(typeof query.place==='string'?query.place.trim():''):country[2];
  const city=typeof query.city==='string'?query.city.trim():'';
  if(!placeValid(customCountry)||!placeValid(city))throw Error('Davlat va shahar nomini tekshiring.');
  const preset=country[4].find(row=>row[1].toLowerCase()===city.toLowerCase()),coords=preset?ramadanCoordinates[country[0]]?.[preset[1]]:null;
  return {country:customCountry,city:preset?.[1]||city,year,method:Number(country[3]),regionLabel:preset?.[0]||city,coords:coords||null};
}
export function normalizeCalendar(payload,q){
  const days=payload?.data;
  if(payload?.code!==200||!Array.isArray(days)||![29,30].includes(days.length))throw Error('Jadval to‘liq emas.');
  const timezone=days[0]?.meta?.timezone;
  if(typeof timezone!=='string')throw Error('Vaqt mintaqasi topilmadi.');
  new Intl.DateTimeFormat('en',{timeZone:timezone});
  let previous=0;
  const rows=days.map((row,i)=>{
    const h=row?.date?.hijri,g=date(row?.date?.gregorian?.date),fajr=time(row?.timings?.Fajr),iftar=time(row?.timings?.Maghrib),imsak=time(row?.timings?.Imsak);
    if(!g||Number(h?.month?.number)!==9||Number(h?.year)!==q.year||Number(h?.day)!==i+1||!fajr||!iftar||fajr>=iftar||!imsak||imsak>fajr||row.meta?.timezone!==timezone||Number(row.meta?.method?.id)!==q.method)throw Error('Jadval tekshiruvdan o‘tmadi.');
    if(q.coords&&(!Number.isFinite(Number(row.meta?.latitude))||!Number.isFinite(Number(row.meta?.longitude))||Math.abs(Number(row.meta.latitude)-q.coords[0])>.02||Math.abs(Number(row.meta.longitude)-q.coords[1])>.02))throw Error('Shahar koordinatasi mos kelmadi.');
    const current=Date.parse(g+'T00:00:00Z');
    if(i&&current-previous!==86400000)throw Error('Kunlar ketma-ketligi noto‘g‘ri.');
    previous=current;
    return {day:i+1,date:g,imsak,fajr,iftar};
  });
  return {country:q.country,city:q.city,regionLabel:q.regionLabel,year:q.year,method:q.method,methodName:ramadanMethodNames[q.method],timezone,rows,estimated:true,source:'AlAdhan',location:q.coords||[Number(days[0].meta?.latitude),Number(days[0].meta?.longitude)]};
}
export function createRamadanHandler({fetcher=fetch,now=Date.now}={}){
  const cache=new Map(),pending=new Map();const ttl=12*3600000;
  return async (req,res)=>{
    let q;try{q=calendarQuery(req.query)}catch(e){return res.status(400).json({error:e.message});}
    // Old Android builds hard-code the AlAdhan attribution; official data
    // requires an explicit client version/opt-in that renders its provenance.
    if(req.query.official==='1'&&req.query.country==='tr'&&q.year===1448&&Object.hasOwn(diyanet1448,q.city)){
      const official=diyanet1448[q.city];
      const rows=official.pairs.map(([imsak,iftar],i)=>({day:i+1,date:new Date(Date.UTC(2027,1,8+i)).toISOString().slice(0,10),imsak,fajr:imsak,iftar}));
      res.set('Cache-Control','public, max-age=3600');
      return res.json({country:q.country,city:q.city,regionLabel:q.regionLabel,year:q.year,method:q.method,methodName:'Diyanet rasmiy taqvimi',timezone:'Europe/Istanbul',rows,estimated:false,source:'Diyanet',sourceUrl:official.sourceUrl,location:q.coords});
    }
    const key=JSON.stringify([q.country.toLowerCase(),q.city.toLowerCase(),q.year,q.method]);
    const old=cache.get(key);
    if(old&&old.until>now()){res.set('Cache-Control','public, max-age=3600');return res.json(old.data);}
    if(!pending.has(key)){
      if(pending.size>=8)return res.status(429).json({error:'Birozdan keyin qayta urinib ko‘ring.'});
      const p=(async()=>{
        const url=new URL('https://api.aladhan.com/v1/'+(q.coords?'hijriCalendar':'hijriCalendarByCity')+'/'+q.year+'/9');
        const where=q.coords?{latitude:String(q.coords[0]),longitude:String(q.coords[1])}:{country:q.country,city:q.city};
        url.search=new URLSearchParams({...where,method:String(q.method),school:'1',calendarMethod:'UAQ'}).toString();
        const r=await fetcher(url,{signal:AbortSignal.timeout(12000),redirect:'error'});
        if(!r.ok)throw Error('Taqvim vaqtincha ochilmadi.');
        const data=normalizeCalendar(await r.json(),q);
        if(cache.size>=350)cache.delete(cache.keys().next().value);
        cache.set(key,{data,until:now()+ttl});return data;
      })().finally(()=>pending.delete(key));
      pending.set(key,p);
    }
    try{const data=await pending.get(key);res.set('Cache-Control','public, max-age=3600');return res.json(data);}
    catch{return res.status(503).json({error:'Taqvim yuklanmadi. Shahar nomini tekshiring yoki qayta urinib ko‘ring.'});}
  };
}
