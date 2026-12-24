import {ramadanCountries,countryFor} from './ramadan-cities.js';
const $=(root,id)=>root.querySelector('#'+id);
const node=(tag,text,cls)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;if(cls)el.className=cls;return el;};
const option=(label,value)=>{const o=node('option',label);o.value=value;return o;};
const months=['yanvar','fevral','mart','aprel','may','iyun','iyul','avgust','sentabr','oktabr','noyabr','dekabr'];
function shortDate(iso){const [,m,d]=iso.split('-').map(Number);return d+' '+months[m-1];}
function dayInZone(zone){try{const p=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());return ['year','month','day'].map(k=>p.find(x=>x.type===k).value).join('-');}catch{return '';}}
function upcomingYear(){try{const parts=new Intl.DateTimeFormat('en-u-ca-islamic-umalqura',{year:'numeric',month:'numeric'}).formatToParts(new Date());const y=Number(parts.find(p=>p.type==='year').value),m=Number(parts.find(p=>p.type==='month').value);return Math.max(1447,Math.min(1451,y+(m>9?1:0)));}catch{return 1448;}}
const zoneCountry={'Asia/Tashkent':'uz','Asia/Samarkand':'uz','Europe/Moscow':'ru','Europe/Istanbul':'tr','Asia/Almaty':'kz','Asia/Bishkek':'kg','Asia/Dushanbe':'tj','Asia/Ashgabat':'tm','Asia/Riyadh':'sa','Asia/Dubai':'ae','Europe/Berlin':'de','Europe/London':'gb','America/New_York':'us','Asia/Seoul':'kr'};
export function mountRamadan(root){
 if(!document.querySelector('link[data-ramadan-style]')){const style=document.createElement('link');style.rel='stylesheet';style.href='/web/ramadan.css';style.dataset.ramadanStyle='1';document.head.append(style);}
 root.innerHTML='<main class="ram-wrap"><div class="ram-hero"><span>☪</span><p>VibeGo · Ro‘za taqvimi</p><h1>Ramazon taqvimi</h1><small>Har bir shahar uchun saharlik va iftorlik</small></div><form id="ramForm" class="ram-card"><h2>Hududingizni tanlang</h2><label for="ramYear">Ramazon yili</label><select id="ramYear"></select><label for="ramCountry">Davlat</label><select id="ramCountry"></select><div id="ramCountryInput" hidden><label for="ramPlace">Davlat nomi (xalqaro nomi)</label><input id="ramPlace" maxlength="75" placeholder="Masalan: France"></div><label for="ramCity">Viloyat / shahar</label><select id="ramCity"></select><div id="ramCityInput" hidden><label for="ramCustom">Shahar nomi (xalqaro nomi)</label><input id="ramCustom" maxlength="75" placeholder="Masalan: Paris"></div><button id="ramLoad" type="submit">Taqvimni ko‘rish</button></form><div id="ramStatus" role="status" class="ram-status"></div><section id="ramResult" hidden class="ram-card"><div class="ram-result-head"><h2 id="ramTitle"></h2><p id="ramRange"></p><small id="ramMethod"></small></div><div class="ram-highlight"><div><small id="ramFocusText">Birinchi kun</small><strong id="ramFocusDate"></strong></div><div><small>Saharlik</small><strong id="ramFocusImsak"></strong></div><div><small>Iftorlik</small><strong id="ramFocusIftar"></strong></div></div><table aria-label="Ramazon jadvali"><thead><tr><th>Kun</th><th>Sana</th><th>Saharlik<br><small>Imsak</small></th><th>Bomdod</th><th>Iftor</th></tr></thead><tbody id="ramRows"></tbody></table><p class="ram-note" id="ramNote">Hisoblangan taqvim. Imsak bomdoddan avvalgi ehtiyot vaqti, iftor shom vaqtida. Ramazonning boshlanishi va tugashi hilol kuzatuvi hamda mahalliy diniy idora e’loniga bog‘liq; rasmiy taqvim ustuvor.</p><p class="ram-source">Manba: <a id="ramSourceLink" href="https://aladhan.com/prayer-times-api" target="_blank" rel="noopener noreferrer">AlAdhan hisoblash xizmati</a><span id="ramOfficial"></span></p></section></main>';
 const get=id=>$(root,id),country=get('ramCountry'),city=get('ramCity'),year=get('ramYear'),custom=get('ramCustom'),place=get('ramPlace');
 let controller,serial=0;
 let defaultCountry='uz';try{defaultCountry=zoneCountry[Intl.DateTimeFormat().resolvedOptions().timeZone]||'uz';}catch{}
 let saved;try{saved=JSON.parse(localStorage.getItem('vibego.ramadan.location'));}catch{}
 country.replaceChildren(...ramadanCountries.map(row=>option(row[1],row[0])));
 country.value=countryFor(saved?.country)?saved.country:defaultCountry;
 year.replaceChildren(...[1447,1448,1449,1450,1451].map((y,i)=>option(y+' hijriy · '+(2026+i),y)));
 year.value=String(upcomingYear());
 function cityChange(){get('ramCityInput').hidden=city.value!=='other';custom.required=city.value==='other';}
 function countryChange(){
  const data=countryFor(country.value);get('ramCountryInput').hidden=data[0]!=='other';place.required=data[0]==='other';
  city.replaceChildren(...data[4].map(row=>option(row[0],row[1])),option('Boshqa shahar','other'));
  if(saved?.country===country.value){
    const same=[...city.options].some(o=>o.value===saved.city);city.value=same?saved.city:'other';if(!same&&typeof saved.city==='string')custom.value=saved.city;
    if(data[0]==='other'&&typeof saved.place==='string')place.value=saved.place;
  }else{custom.value='';place.value='';}
  cityChange();
 }
 country.onchange=()=>{saved=null;countryChange();get('ramResult').hidden=true;get('ramStatus').textContent='Shaharni tanlab taqvimni oching.';controller?.abort();serial++;get('ramLoad').disabled=false;};
 city.onchange=()=>{cityChange();get('ramResult').hidden=true;get('ramStatus').textContent='Tanlangan hudud uchun taqvimni oching.';controller?.abort();serial++;get('ramLoad').disabled=false;};
 year.onchange=()=>{get('ramResult').hidden=true;get('ramStatus').textContent='Tanlangan yil uchun taqvimni oching.';controller?.abort();serial++;get('ramLoad').disabled=false;};
 countryChange();get('ramForm').onsubmit=event=>{event.preventDefault();void load();};
 async function load(){
   const selectedCountry=country.value,selectedCity=city.value==='other'?custom.value.trim():city.value;
   if(!selectedCity||selectedCountry==='other'&&!place.value.trim()){get('ramStatus').textContent='Davlat va shahar nomini kiriting.';return;}
   controller?.abort();controller=new AbortController();const current=++serial,currentController=controller;
   get('ramLoad').disabled=true;get('ramResult').hidden=true;get('ramStatus').textContent='Taqvim yuklanmoqda…';
   const q=new URLSearchParams({country:selectedCountry,city:selectedCity,year:year.value,official:'1'});
   if(selectedCountry==='other')q.set('place',place.value.trim());
   try{
     const response=await fetch('/api/ramadan?'+q,{signal:currentController.signal}),data=await response.json();
     if(!response.ok)throw Error(data.error||'Taqvim yuklanmadi.');
     if(current!==serial||!root.isConnected)return;
     if(!Array.isArray(data.rows)||!data.rows.length)throw Error('Taqvim bo‘sh.');
     try{localStorage.setItem('vibego.ramadan.location',JSON.stringify({country:selectedCountry,city:selectedCity,place:selectedCountry==='other'?place.value.trim():''}));}catch{}
     const rows=data.rows,first=rows[0],last=rows.at(-1),today=dayInZone(data.timezone),focus=rows.find(x=>x.date===today)||first;
     get('ramTitle').textContent=countryFor(selectedCountry)[1]+(selectedCountry==='other'?' · '+data.country:'')+' · '+data.regionLabel;
     get('ramRange').textContent=shortDate(first.date)+' – '+shortDate(last.date)+' '+last.date.slice(0,4)+' · '+rows.length+(data.estimated?' kun (taxminiy)':' kun (Diyanet taqvimi)');
     get('ramMethod').textContent=data.methodName+' · '+data.timezone;
     const official=data.source==='Diyanet'&&data.estimated===false&&/^https:\/\/namazvakitleri\.diyanet\.gov\.tr\/en-US\/\d+$/.test(data.sourceUrl);
     const source=get('ramSourceLink');source.href=official?data.sourceUrl:'https://aladhan.com/prayer-times-api';source.textContent=official?'Diyanet (rasmiy)': 'AlAdhan hisoblash xizmati';
     get('ramNote').textContent=official?'Diyanet e’lon qilgan taqvim. Imsak — ro‘za va bomdod boshlanishi, iftor — shom vaqti. Sanalar mahalliy diniy idoraning keyingi e’loniga ko‘ra yangilanishi mumkin.':'Hisoblangan taqvim. Imsak bomdoddan avvalgi ehtiyot vaqti, iftor shom vaqtida. Ramazonning boshlanishi va tugashi hilol kuzatuvi hamda mahalliy diniy idora e’loniga bog‘liq; rasmiy taqvim ustuvor.';
     get('ramFocusText').textContent=focus.date===today?'Bugun':'1-kun';get('ramFocusDate').textContent=shortDate(focus.date);get('ramFocusImsak').textContent=focus.imsak;get('ramFocusIftar').textContent=focus.iftar;
     const fragment=document.createDocumentFragment();
     for(const row of rows){const tr=document.createElement('tr');if(row.date===today)tr.className='ram-today';for(const val of [row.day,shortDate(row.date),row.imsak,row.fajr,row.iftar])tr.append(node('td',String(val)));fragment.append(tr);}
     get('ramRows').replaceChildren(fragment);get('ramOfficial').replaceChildren();
     if(selectedCountry==='uz'){const a=node('a',' · Rasmiy O‘zbekiston e’lonlari');a.href='https://muslim.uz/';a.target='_blank';a.rel='noopener noreferrer';get('ramOfficial').append(a);}
     get('ramStatus').textContent='';get('ramResult').hidden=false;
   }catch(e){if(current===serial&&root.isConnected&&e.name!=='AbortError')get('ramStatus').textContent=e.message||'Internetni tekshirib, qayta urinib ko‘ring.';}
   finally{if(current===serial&&root.isConnected)get('ramLoad').disabled=false;}
 }
 void load();
}
