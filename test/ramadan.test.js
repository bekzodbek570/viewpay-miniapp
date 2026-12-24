import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarQuery,normalizeCalendar,createRamadanHandler} from '../api/_lib/ramadan-calendar.js';
import {ramadanCountries} from '../web/ramadan-cities.js';
import {websiteServices} from '../web/catalog.js';
const payload=(q,days=29)=>({code:200,data:Array.from({length:days},(_,i)=>({date:{gregorian:{date:new Date(Date.UTC(2027,1,8+i)).toISOString().slice(0,10).split('-').reverse().join('-')},hijri:{day:String(i+1),month:{number:9},year:String(q.year)}},timings:{Imsak:'05:20 (+05)',Fajr:'05:30 (+05)',Maghrib:'18:10 (+05)'},meta:{timezone:'Asia/Tashkent',method:{id:q.method},latitude:q.coords?.[0]??40,longitude:q.coords?.[1]??71}}))});
test('Ramadan is a separate public service and 14 Uzbekistan regions are represented',()=>{
 assert.ok(websiteServices.some(row=>row[0]==='ramadan'&&row[5]!==true));assert.ok(websiteServices.some(row=>row[0]==='namoz'));
 assert.equal(ramadanCountries[0][4].slice(0,14).length,14);
 assert.equal(new Set(ramadanCountries[0][4].slice(0,14).map(r=>r[1])).size,14);
});
test('Country-specific method and exact selected city without a default Russian location',()=>{
 assert.deepEqual(calendarQuery({country:'ru',city:'Moscow',year:'1448'}).method,14);
 assert.equal(calendarQuery({country:'tr',city:'Istanbul',year:1448}).method,13);
 assert.equal(calendarQuery({country:'uz',city:'Namangan',year:1448}).regionLabel,'Namangan viloyati · Namangan');
 assert.equal(calendarQuery({country:'other',place:'France',city:'Paris',year:1448}).country,'France');
 assert.throws(()=>calendarQuery({country:'other',place:'https://test',city:'Paris',year:1448}));
 assert.throws(()=>calendarQuery({country:'uz',city:'',year:1448}));
 assert.throws(()=>calendarQuery({country:'uz',city:'Namangan',year:9000}));
});
test('Calendar validates actual sequential 29 or 30 Ramadan days and local time zone',()=>{
 const q=calendarQuery({country:'uz',city:'Namangan',year:1448});let d=normalizeCalendar(payload(q),q);
 assert.equal(d.rows.length,29);assert.equal(d.rows[0].date,'2027-02-08');assert.equal(d.rows.at(-1).date,'2027-03-08');assert.equal(d.rows[0].imsak,'05:20');assert.equal(d.rows[0].fajr,'05:30');assert.equal(d.rows[0].iftar,'18:10');assert.equal(d.estimated,true);
 assert.equal(normalizeCalendar(payload(q,30),q).rows.length,30);
 const bad=payload(q);bad.data[0].date.hijri.month.number=8;assert.throws(()=>normalizeCalendar(bad,q));
 assert.throws(()=>normalizeCalendar(payload(q,28),q));
 const wrong=payload(q);wrong.data[0].timings.Maghrib='99:99';assert.throws(()=>normalizeCalendar(wrong,q));
});
test('Public handler caches per city and country, and returns a clear error without invented times',async()=>{
 let count=0;const handler=createRamadanHandler({fetcher:async url=>{count++;assert.equal(url.hostname,'api.aladhan.com');assert.equal(url.pathname,'/v1/hijriCalendar/1448/9');assert.equal(url.searchParams.get('method'),'3');return Response.json(payload({year:1448,method:3,coords:[Number(url.searchParams.get('latitude')),Number(url.searchParams.get('longitude'))]}));}});
 async function call(query,h=handler){const out={code:200,body:null,set(){return this},status(x){this.code=x;return this},json(x){this.body=x;return this}};await h({query},out);return out;}
 const q={country:'uz',city:'Namangan',year:'1448'};assert.equal((await call(q)).code,200);assert.equal((await call(q)).code,200);assert.equal(count,1);
 assert.equal((await call({...q,city:'Andijan'})).code,200);assert.equal(count,2);
 assert.equal((await call({...q,city:'https://x'})).code,400);
 const failing=createRamadanHandler({fetcher:async()=>new Response('',{status:503})});assert.equal((await call(q,failing)).code,503);
});

test('Diyanet seven exact city official tables, legacy clients and unrelated countries retain fallback',async()=>{
 const {diyanet1448}=await import('../api/_lib/ramadan-diyanet-1448.js');
 assert.equal(Object.keys(diyanet1448).length,7);
 let count=0;
 const handler=createRamadanHandler({fetcher:async url=>{count++;return Response.json(payload({year:1448,method:Number(url.searchParams.get('method')),coords:[Number(url.searchParams.get('latitude')),Number(url.searchParams.get('longitude'))]}));}});
 async function call(query){const o={code:200,body:null,set(){return this},status(x){this.code=x;return this},json(x){this.body=x;return this}};await handler({query},o);return o;}
 for(const [city,official] of Object.entries(diyanet1448)){
   const result=await call({country:'tr',city,year:'1448',official:'1'});
   assert.equal(result.code,200);const d=result.body;
   assert.equal(d.estimated,false);assert.equal(d.source,'Diyanet');assert.equal(d.sourceUrl,official.sourceUrl);
   assert.equal(d.rows.length,29);assert.equal(d.rows[0].date,'2027-02-08');assert.equal(d.rows[28].date,'2027-03-08');
   assert.deepEqual(d.rows.map(r=>[r.imsak,r.iftar]),official.pairs);assert.ok(d.rows.every(r=>r.fajr===r.imsak&&r.imsak<r.iftar));
 }
 assert.equal(count,0);
 assert.equal((await call({country:'tr',city:'Istanbul',year:1448})).body.estimated,true);
 assert.equal((await call({country:'uz',city:'Namangan',year:1448,official:'1'})).body.estimated,true);
 assert.equal(count,2);
});
