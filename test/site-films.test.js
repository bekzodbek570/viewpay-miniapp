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
