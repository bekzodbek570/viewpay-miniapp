import test from 'node:test';
import assert from 'node:assert/strict';
import {createFilms} from '../api/_lib/site-films.js';
import {partBytes} from '../api/_lib/films-s3.js';

test('Only owner can manage; draft stays private; verified Railway multipart video publishes',async()=>{
 const store={value:null,async get(){return structuredClone(this.value)},async put(k,v){this.value=structuredClone(v);return true;}};
 const parts=[], complete=[];let info=null;
 const backend={
   start:async()=> 'upload-test',part:async(k,id,n,len)=>{parts.push({PartNumber:n,Size:len,ETag:'etag'+n});return 'https://example.test/put';},
   info:async()=>info,parts:async()=>parts,complete:async(k,id,ps)=>{complete.push(ps);info={bytes:ps.reduce((t,x)=>t+x.Size,0),type:'video/mp4'};},
   discard:async()=>{},remove:async()=>{},play:async()=> 'https://example.test/video.mp4',
 };
 const api=createFilms({open:async()=>({store}),bucket:()=>backend});
 function res(){return {code:200,body:null,set(){return this;},status(n){this.code=n;return this;},json(v){this.body=v;return this;}};}
 async function post(action,body={},owner=true){const out=res();await api.manage({body:{...body,action},vibeAdminAppUser:owner?{id:'8728511614'}:{id:'42'}},out);return out;}
 async function get(id){const out=res();await api.openPublic({params:{id}},out);return out;}
 assert.equal((await post('create',{},false)).code,403);
 assert.equal((await post('list')).body.maxBytes,5000000000);
 const draft=await post('create',{title:'Example',category:'O‘zbek kino'});
 assert.equal(draft.code,200);const id=draft.body.id;
 assert.equal((await get()).body.items.length,0); assert.equal((await get(id)).code,404);
 assert.equal((await post('publish',{id,rights:true})).code,400);
 const upload=await post('prepare-upload',{id,bytes:partBytes+10,fingerprint:'a'.repeat(64)});
 assert.equal(upload.body.partBytes,partBytes);
 assert.equal((await post('part-url',{id,part:3})).code,400);
 assert.equal((await post('part-url',{id,part:1})).code,200);
 assert.equal((await post('complete-multipart',{id})).code,409);
 assert.equal((await post('part-url',{id,part:2})).code,200);
 assert.equal((await post('complete-multipart',{id})).code,200);
 assert.equal(complete.length,1);assert.equal(parts[1].Size,10);assert.equal((await get(id)).code,404);
 assert.equal((await post('publish',{id})).code,400);
 assert.equal((await post('publish',{id,rights:true})).code,200);
 assert.equal((await get(id)).body.url,'https://example.test/video.mp4');
 assert.equal((await get()).body.items[0].title,'Example');
 assert.equal((await post('hide',{id})).code,200);
 assert.equal((await get(id)).code,404);
});
test('Supabase fallback reports conservative 50 MB limit without opening storage',async()=>{
 const api=createFilms({open:async()=>({store:{get:async()=>null}}),bucket:()=>null});
 let value;
 await api.manage({body:{action:'list'},vibeAdminAppUser:{id:'8728511614'}},{set(){},json(x){value=x}});
 assert.equal(value.maxBytes,50000000);
});

const reply=()=>({code:200,body:null,headers:{},set(k,v){this.headers[k]=v;return this;},status(n){this.code=n;return this;},json(v){this.body=v;return this;}});
const filmId=n=>n.toString(16).padStart(32,'0');
const sampleFilm=(n,overrides={})=>({id:filmId(n),title:'Film '+n,description:'Haqiqiy tavsif '+n,category:'O‘zbek kino',published:true,bytes:100,storage:'s3',createdAt:1000*n,...overrides});

test('Public catalog is newest first, includes actual optional metadata, all published films and no playback or storage secrets',async()=>{
 const entries=[
   sampleFilm(1),sampleFilm(9,{published:false}),sampleFilm(3,{posterUrl:'https://images.example.test/3.webp',year:2024,description:'New film',secret:'x',url:'https://signed.example.test/secret'}),
   sampleFilm(2,{bytes:0}),sampleFilm(4,{posterUrl:'javascript:alert(1)',year:'fake'}),sampleFilm(5,{id:'untrusted'}),
   sampleFilm(6,{category:'Multfilm',posterUrl:'/images/film-6.jpg',year:'2023'}),sampleFilm(7,{category:'Unrecognized'}),
 ];
 let reads=0;const api=createFilms({open:async()=>({store:{get:async()=>{reads++;return {items:entries}}}}),bucket:()=>null,config:()=>({carouselLimit:1})});
 const out=reply();
 await api.openPublic({params:{}},out);
 assert.equal(out.code,200);assert.equal(reads,1);
 assert.equal(out.headers['Cache-Control'],'private, no-store');
 assert.deepEqual(out.body.config,{enabled:true,carouselEnabled:true,categories:['translated','uzbek','cartoon','youtube','english','masha','official'],carouselLimit:1});
 assert.deepEqual(out.body.items.map(x=>x.id),[filmId(6),filmId(4),filmId(3),filmId(1)]);
 assert.deepEqual(out.body.items[0],{id:filmId(6),title:'Film 6',description:'Haqiqiy tavsif 6',category:'Multfilm',posterUrl:'/images/film-6.jpg',year:2023,createdAt:6000});
 assert.equal(out.body.items[1].posterUrl,'');assert.equal(out.body.items[1].year,null);
 assert.equal(out.body.items[2].posterUrl,'https://images.example.test/3.webp');
 assert.equal(out.body.items[2].year,2024);
 assert.equal(out.body.items[2].url,undefined);assert.equal(out.body.items[2].secret,undefined);assert.equal(out.body.items[2].bytes,undefined);
 assert.equal(out.body.items[3].posterUrl,'');assert.equal(out.body.items[3].year,null);
});

test('Global config filters catalog and direct playback identically; carousel toggle alone does not disable normal playback',async()=>{
 let cfg={categories:['official','uzbek','youtube']},plays=0,reads=0;
 const api=createFilms({
  open:async()=>({store:{get:async()=>{reads++;return {items:[sampleFilm(1),sampleFilm(2,{category:'Tarjima kino'}),sampleFilm(3,{category:'Hujjatli film'}),sampleFilm(4,{published:false})]}}}}),
  bucket:()=>({play:async()=>{plays++;return 'https://media.example.test/film.mp4'}}),config:()=>cfg,
 });
 async function get(id,headers={}){const out=reply();await api.openPublic({params:{id},headers},out);return out;}
 assert.deepEqual((await get()).body.items.map(x=>x.id),[filmId(3),filmId(1)]);
 assert.equal((await get(filmId(2))).code,404);
 assert.equal((await get(filmId(4))).code,404);
 assert.equal((await get(filmId(2),{'user-agent':'reviewer'})).code,404);
 assert.equal(plays,0);
 cfg={carouselEnabled:false};
 assert.equal((await get()).body.config.carouselEnabled,false);
 assert.equal((await get(filmId(2))).body.url,'https://media.example.test/film.mp4');
 assert.equal(plays,1);
 cfg={categories:['youtube']};
 const before=reads;
 assert.deepEqual((await get()).body.items,[]);
 assert.equal((await get(filmId(1))).code,404);assert.equal(reads,before);
 cfg={enabled:false};
 assert.deepEqual((await get()).body.config,{enabled:false,carouselEnabled:false,categories:[],carouselLimit:8});
 assert.equal((await get(filmId(1))).code,404);
 cfg='not json';
 assert.equal((await get()).body.config.enabled,false);assert.equal(reads,before);
});

test('Film metadata can only be changed by owner; old admin edits preserve it; invalid links and years fail safely',async()=>{
 const store={value:{items:[]},async get(){return structuredClone(this.value)},async put(k,v){this.value=structuredClone(v);return true;}};
 const api=createFilms({open:async()=>({store}),bucket:()=>null,now:()=>123456});
 const base={title:'Film',category:'Tarjima kino',description:'Real description'};
 async function post(action,body={},owner=true){const out=reply();await api.manage({body:{...body,action},vibeAdminAppUser:{id:owner?'8728511614':'42'}},out);return out;}
 for(const bad of ['http://images.example.test/a.png','//images.example.test/a.png','https://user:pass@images.example.test/a.png','https://127.0.0.1/a.png','https://a.local/a.png','/api/site-films','/images/../a.png','/images/a.svg','data:image/png;base64,xxx'])assert.equal((await post('create',{...base,posterUrl:bad})).code,400,bad);
 for(const bad of [0,2024.5,2101,'2024-06-01',false])assert.equal((await post('create',{...base,year:bad})).code,400,String(bad));
 assert.equal((await post('create',{...base,posterUrl:'/images/poster.png',year:2024},false)).code,403);
 const {id}= (await post('create',{...base,posterUrl:'https://images.example.test/poster.png',year:'2024'})).body;
 assert.ok(id);assert.equal(store.value.items[0].year,2024);assert.equal(store.value.items[0].createdAt,123456);
 assert.equal((await post('edit',{...base,id,title:'Updated'})).code,200);
 const admin=(await post('list')).body.items[0];
 assert.equal(admin.title,'Updated');assert.equal(admin.posterUrl,'https://images.example.test/poster.png');assert.equal(admin.year,2024);
 assert.equal((await post('edit',{...base,id,posterUrl:'/images/real.webp',year:2025},false)).code,403);
 assert.equal((await post('edit',{...base,id,posterUrl:'/images/real.webp',year:2025})).code,200);
 assert.equal(store.value.items[0].posterUrl,'/images/real.webp');assert.equal(store.value.items[0].year,2025);
 assert.equal((await post('edit',{...base,id,posterUrl:'',year:null})).code,200);
 assert.equal(store.value.items[0].posterUrl,'');assert.equal(store.value.items[0].year,null);
});
