const cities={
 moscow:{label:'Moskva',lat:55.7558,lon:37.6176},petersburg:{label:'Sankt-Peterburg',lat:59.9343,lon:30.3351},
 kazan:{label:'Qozon',lat:55.7961,lon:49.1064},yekaterinburg:{label:'Yekaterinburg',lat:56.8389,lon:60.6057},
 novosibirsk:{label:'Novosibirsk',lat:55.0302,lon:82.9204},tashkent:{label:'Toshkent',lat:41.3111,lon:69.2797},
 samarkand:{label:'Samarqand',lat:39.6542,lon:66.9597},bukhara:{label:'Buxoro',lat:39.775,lon:64.4286},
 andijan:{label:'Andijon',lat:40.7821,lon:72.3442},namangan:{label:'Namangan',lat:41.0011,lon:71.6726},
 fergana:{label:'Farg‘ona',lat:40.3894,lon:71.787}
};
export const nearbyCities=cities;
const Uzbek='uzbek|узбек|ўзбек|o.zbek';
const language='["language:uz"~"^(yes|primary)$",i]';
const speaks='["languages"~"(^|[;, ])uz(-[A-Z]{2})?($|[;, ])",i]';
const speakerTypes=['["amenity"~"^(doctors|clinic|hospital)$"]','["healthcare"~"^(doctor|clinic|hospital)$"]'];
const categories={
 food:['["amenity"~"^(restaurant|cafe|fast_food)$"]["cuisine"~"(^|[;, ])uzbek($|[;, ])",i]',`["amenity"~"^(restaurant|cafe|fast_food)$"]["name"~"${Uzbek}",i]`],
 hair:[`["shop"~"^(hairdresser|barber)$"]["name"~"${Uzbek}",i]`,'["shop"~"^(hairdresser|barber)$"]'+language,'["shop"~"^(hairdresser|barber)$"]'+speaks],
 mosque:['["amenity"="place_of_worship"]["religion"="muslim"]','["building"="mosque"]'],
 halal:['["shop"~"^(supermarket|convenience|butcher|grocery|general)$"]["diet:halal"="yes"]','["shop"~"^(supermarket|convenience|butcher|grocery|general)$"]["name"~"halal|халяль|halol|ҳалол",i]'],
 doctor:speakerTypes.flatMap(tag=>[tag+language,tag+speaks]),
 car:['["shop"="car_repair"]','["craft"="car_repair"]']
};
const tidy=(x,n=130)=>typeof x==='string'?x.replace(/[\u0000-\u001f]/g,' ').trim().slice(0,n):'';
const own=(o,k)=>typeof k==='string'&&Object.hasOwn(o,k);
export function distanceKm(a,b){
 const r=Math.PI/180,dy=(b.lat-a.lat)*r,dx=(b.lon-a.lon)*r;
 const s=Math.sin(dy/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dx/2)**2;
 return 12742*Math.asin(Math.min(1,Math.sqrt(s)));
}
export function normalizeSearch(body){
 if(!own(categories,body?.category))return null;
 const useGps=body?.grid!=null, city=own(cities,body?.city)?cities[body.city]:null;
 if(!city&&!useGps)return null;
 let where=city?{lat:city.lat,lon:city.lon}:null;
 if(useGps){
   const {lat,lon}=body.grid||{};
   if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return null;
   // Quantize even if an old or manipulated client supplies extra decimals.
   where={lat:Math.round(lat*50)/50,lon:Math.round(lon*50)/50};
 }
 return {id:useGps?'gps':body.city,category:body.category,gps:useGps,...where,radius:useGps?6000:['food','hair','doctor','mosque'].includes(body.category)?18000:11000};
}
export function buildQuery(search){
 const around=`(around:${search.radius},${search.lat.toFixed(4)},${search.lon.toFixed(4)})`;
 return '[out:json][timeout:10];('+categories[search.category].map(tag=>'nwr'+around+tag+'["name"];').join('')+');out center 80;';
}
function hasUzbek(t){
 return /^(yes|primary)$/i.test(t?.['language:uz']||'')||/(?:^|[;, ])uz(?:-[A-Z]{2})?(?:$|[;, ])/i.test(t?.languages||'');
}
export function parsePlaces(elements,search){
 const places=[],seen=new Set();
 for(const x of (Array.isArray(elements)?elements:[]).slice(0,100)){
   const t=x.tags||{},lat=Number(x.lat??x.center?.lat),lon=Number(x.lon??x.center?.lon),name=tidy(t.name);
   if(!name||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180||!['node','way','relation'].includes(x.type)||!Number.isSafeInteger(x.id))continue;
   if(search.category==='doctor'&&!hasUzbek(t))continue;
   const street=tidy(t['addr:street']||t['addr:place']),house=tidy(t['addr:housenumber'],35);
   const full=tidy(t['addr:full'],240);
   // A full address alone is shown as raw provider text only if it includes a building number-like token.
   const address=street&&house?[street,house].join(', '):/\d/.test(full)?full:null;
   const place={name,address,lat,lon,osm:x.type+'/'+x.id,center:x.type!=='node',
     distanceKm:search.gps?Math.round(distanceKm(search,{lat,lon})*10)/10:null,
     languageListed:search.category==='doctor'?true:undefined};
   const key=name.toLowerCase()+'|'+(address||'').toLowerCase()+'|'+lat.toFixed(4)+'|'+lon.toFixed(4);
   if(seen.has(key))continue;seen.add(key);places.push(place);
 }
 return places.sort((a,b)=>Number(!!b.address)-Number(!!a.address)||(search.gps?a.distanceKm-b.distanceKm:a.name.localeCompare(b.name))).slice(0,30);
}
export function createNearbyPlaces({fetcher=fetch,now=Date.now}={}){
 const cache=new Map(),flight=new Map();let calls=[];
 const provider='https://overpass.private.coffee/api/interpreter';
 const rate=()=>{const t=now();calls=calls.filter(x=>x>t-86400000);if(calls.length>=150||calls.filter(x=>x>t-60000).length>=5||flight.size>=2)return false;calls.push(t);return true;};
 async function fetchPlaces(search){
   const query=buildQuery(search);
   const url=new URL(provider);url.searchParams.set('data',query);
   const res=await fetcher(url,{headers:{Accept:'application/json','User-Agent':'VibeGo.uz/1.0 (public local places; https://vibego.uz/sayt/nearby)'},signal:AbortSignal.timeout(14000),redirect:'error'});
   if(!res.ok)throw Error('provider-'+res.status);
   const json=await res.json();
   if(!Array.isArray(json?.elements)||json?.remark)throw Error('provider-incomplete');
   return {items:parsePlaces(json.elements,search),fetchedAt:new Date(now()).toISOString()};
 }
 return async function handler(req,res){
   res.set('Cache-Control','private, no-store');res.set('X-Robots-Tag','noindex');
   if(!req.is('application/json'))return res.status(400).json({error:'Noto‘g‘ri so‘rov.'});
   const search=normalizeSearch(req.body);
   if(!search)return res.status(400).json({error:'Shahar va xizmatni tanlang yoki «Yaqinimda»ni bosing.'});
   const key=[search.id,search.category,search.gps?'approx':'city',search.lat,search.lon].join(':');
   const saved=cache.get(key);
   const send=(data,stale=false)=>res.json({...data,stale,radiusKm:search.radius/1000,distanceApprox:search.gps,source:'OpenStreetMap'});
   if(saved?.until>now())return send(saved.data);
   let work=flight.get(key);
   if(!work){
     if(!rate())return saved&&!search.gps&&saved.until+86400000>now()?send(saved.data,true):res.status(429).json({error:'Qidiruv band. Birozdan keyin qayta urinib ko‘ring.'});
     work=fetchPlaces(search).then(data=>{
       for(const [k,v] of cache)if(v.until+(v.gps?0:86400000)<now())cache.delete(k);
       if(cache.size>=144&&!cache.has(key))cache.delete(cache.keys().next().value);
       cache.set(key,{data,until:now()+(search.gps?15*60000:8*3600000),gps:search.gps});return data;
     }).finally(()=>flight.delete(key));
     flight.set(key,work);
   }
   try{return send(await work);}catch{
     if(saved&&!search.gps&&saved.until+86400000>now())return send(saved.data,true);
     return res.status(503).json({error:'OpenStreetMap hozir javob bermadi. Birozdan keyin qayta urinib ko‘ring.'});
   }
 };
}
