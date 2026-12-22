import test from 'node:test';
import assert from 'node:assert/strict';
import {buildQuery,normalizeSearch,parsePlaces,parseGeoapify,createNearbyPlaces} from '../api/_lib/nearby-places.js';
test('supported cities and categories, no default and GPS rounded globally including Uzbekistan',()=>{
 for(const category of ['food','hair','mosque','halal','doctor','car']){
   const ru=normalizeSearch({city:'moscow',category}), uz=normalizeSearch({city:'tashkent',category});
   assert.ok(ru&&uz);assert.ok(buildQuery(ru).includes('55.7558'));assert.ok(buildQuery(uz).includes('41.3111'));
   assert.ok(buildQuery(ru).endsWith('out center 80;'));
 }
 assert.equal(normalizeSearch({category:'food'}),null);
 assert.equal(normalizeSearch({city:'moscow',category:'bad'}),null);
 const gps=normalizeSearch({category:'food',grid:{lat:41.3112345,lon:69.285321}});
 assert.equal(gps.id,'gps');assert.equal(gps.lat,41.32);assert.equal(gps.lon,69.28);assert.equal(gps.radius,6000);
 assert.ok(!buildQuery(gps).includes('41.3112345'));
});
test('only explicit address tags and optional actual language tags support returned business data',()=>{
 const search=normalizeSearch({city:'moscow',category:'doctor'});
 const data=[
  {type:'node',id:10,lat:55.71,lon:37.62,tags:{name:'Example Clinic','addr:street':'Test Street','addr:housenumber':'28','language:uz':'yes'}},
  {type:'way',id:11,center:{lat:55.72,lon:37.61},tags:{name:'Example Other','addr:street':'Known Street',languages:'ru; uz'}},
  {type:'node',id:12,lat:55.7,lon:37.61,tags:{name:'Clinic with no language data','addr:street':'Main Street','addr:housenumber':'2'}},
 ];
 const out=parsePlaces(data,search);assert.equal(out.length,2);
 assert.equal(out[0].address,'Test Street, 28');assert.equal(out[0].osm,'node/10');
 assert.equal(out[1].address,null);assert.equal(out[1].center,true);
 assert.equal(out[0].distanceKm,null);
});
test('guest learns limited public results, shared fresh results use one request, upstream errors stay honest',async()=>{
 let calls=0;
 const provider=async (url,options)=>{
   calls++;assert.equal(url.hostname,'overpass.private.coffee');assert.equal(options.method,'POST');assert.match(options.body,/^data=/);return {ok:true,json:async()=>({elements:[]})};
 };
 const handler=createNearbyPlaces({geoKey:()=>'',fetcher:provider});
 const call=async(h,body)=>{
  const reply={n:200,body:null,set(){},status(n){this.n=n;return this;},json(v){this.body=v;return this;}};
  await h({body,is:()=>true},reply);return reply;
 };
 const ask={city:'moscow',category:'food'};
 const replies=await Promise.all([call(handler,ask),call(handler,ask),call(handler,ask)]);
 assert.equal(calls,1);assert.ok(replies.every(x=>x.n===200&&x.body.items.length===0));
 const fail=await call(createNearbyPlaces({geoKey:()=>'',fetcher:async()=>({ok:false,status:503})}),ask);
 assert.equal(fail.n,503);assert.ok(!fail.body.items);
});

test('fallback uses allowed independent VK endpoint and cannot duplicate one provider attempt',async()=>{
 const trace=[];
 const h=createNearbyPlaces({geoKey:()=>'',fetcher:async(url,options)=>{
   trace.push([url.hostname,url.pathname]);assert.equal(options.method,'POST');
   if(trace.length===1)return {ok:false,status:503};
   return {ok:true,json:async()=>({elements:[]})};
 }});
 const res={body:null,set(){},status(){return this;},json(v){this.body=v;return this;}};
 await h({body:{city:'tashkent',category:'food'},is:()=>true},res);
 assert.deepEqual(trace,[['overpass.private.coffee','/api/interpreter'],['maps.mail.ru','/osm/tools/overpass/api/interpreter']]);
 assert.deepEqual(res.body.items,[]);
});
test('Geoapify validates known category, radius, exact address, and explicit Uzbek doctor metadata',async()=>{
 const search=normalizeSearch({city:'tashkent',category:'doctor'});
 const f=(name,raw)=>({properties:{name,street:'Kutubxona',housenumber:'15',lat:41.3111,lon:69.2797,datasource:{raw}}});
 const places=parseGeoapify([f('Example clinic',{'language:uz':'yes',osm_type:'n',osm_id:444}),f('Clinic without language',{})],search);
 assert.equal(places.length,1);assert.equal(places[0].address,'Kutubxona, 15');assert.equal(places[0].osm,'node/444');
 const res={body:null,set(){},status(){return this;},json(v){this.body=v;return this;}};
 const handler=createNearbyPlaces({geoKey:()=> 'mock_test_public_key_not_real',fetcher:async(url)=>{
   assert.equal(url.hostname,'api.geoapify.com');
   assert.equal(url.searchParams.get('categories'),'religion.place_of_worship.islam');
   assert.ok(url.searchParams.get('filter').startsWith('circle:69.2797,41.3111,'));
   assert.equal(url.searchParams.get('limit'),'60');
   return {ok:true,json:async()=>({features:[]})};
 }});
 await handler({body:{city:'tashkent',category:'mosque'},is:()=>true},res);
 assert.equal(res.body.source,'Geoapify');assert.ok(!JSON.stringify(res.body).includes('mock_test_public'));
});
