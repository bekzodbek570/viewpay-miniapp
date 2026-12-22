import test from 'node:test';
import assert from 'node:assert/strict';
import {makeBackup,openBackup,sealBackup} from '../api/_lib/private-backup.js';
const key='ab'.repeat(32),day='2026-12-22',dest='vibe-user-backup-private';
const core=['vibe-registration-private','vibe-life-private','vibe-school-private'];
function fixture({publicBackup=false,failUpload=false,media=true}={}){
 const data=new Map(), buckets=core.map(name=>({name,public:false})), removed=[];
 if(publicBackup)buckets.push({name:dest,public:true});
 if(media)buckets.push({name:'vibe-direct-files-private',public:false});
 function set(name,path,bytes){if(!data.has(name))data.set(name,new Map());data.get(name).set(path,Buffer.from(bytes))}
 set(core[0],'members/fake.json','{"name":"PRIVATE TEST"}');
 set(core[0],'website/sessions/test.json','{"secret":"SESSION TOKEN"}');
 set(core[1],'world/fake.json','{"score":7}');
 if(media)set('vibe-direct-files-private','chunk/fake.json','{"box":"encrypted"}');
 const db={rpc:async name=>({data:Object.fromEntries(Array.from({length:23},(_,i)=>['table'+i,i===0?[{fake:'PRIVATE ROW'}]:[]]))}),storage:{
  listBuckets:async()=>({data:buckets}),createBucket:async(name,opts)=>{assert.equal(opts.public,false);buckets.push({name,public:false});return {}},
  from(name){return {
   list:async(prefix,{limit,offset})=>{
    const rows=new Map(),start=prefix?prefix+'/':'';
    for(const [path,value] of data.get(name)||[]){
     if(!path.startsWith(start))continue;
     const rel=path.slice(start.length),part=rel.split('/')[0];
     if(rel.includes('/'))rows.set(part,{name:part,id:null,metadata:null});
     else rows.set(part,{name:part,id:part,metadata:{size:value.length}});
    }
    return {data:[...rows.values()].sort((a,b)=>a.name.localeCompare(b.name)).slice(offset||0,(offset||0)+(limit||100))};
   },
   download:async path=>{const b=data.get(name)?.get(path);return b?{data:new Blob([b])}:{error:Error('missing')};},
   upload:async(path,value)=>{if(failUpload)return{error:Error('failure')}; if(data.get(name)?.has(path))return{error:Error('conflict')};set(name,path,value);return{};},
   remove:async paths=>{for(const path of paths){removed.push([name,path]);data.get(name)?.delete(path)}return{};}
  }} }};
 return {db,data,buckets,removed,set};
}
test('snapshot is encrypted, private, restores, excludes session secrets, verifies same-day existing archive',async()=>{
 const f=fixture();const info=await makeBackup(f.db,key,{day});assert.equal(info.tables,23);assert.equal(info.attachments,'included');assert.equal(info.objects,3);
 const bytes=f.data.get(dest).get('daily/'+day+'.vgb');assert.ok(!bytes.includes(Buffer.from('PRIVATE')));
 const snapshot=openBackup(bytes,key,day);assert.equal(snapshot.tables.table0[0].fake,'PRIVATE ROW');assert.ok(snapshot.objects.find(x=>x.path==='members/fake.json'));assert.ok(!JSON.stringify(snapshot).includes('SESSION TOKEN'));assert.equal(snapshot.objects.some(x=>x.path.includes('sessions')),false);
 assert.deepEqual(await makeBackup(f.db,key,{day}),info);
 assert.throws(()=>openBackup(bytes,'cc'.repeat(32),day));assert.throws(()=>openBackup(bytes,key,'2026-12-23'));
});
test('tampering with an authenticated archive fails recovery',()=>{
 const bytes=sealBackup({format:1,day,tables:{},objects:[]},key,day);
 bytes[bytes.length-1]^=1;assert.throws(()=>openBackup(bytes,key,day));
});
test('never uses a public backup bucket and never removes originals',async()=>{
 const f=fixture({publicBackup:true});await assert.rejects(makeBackup(f.db,key,{day}),e=>e.backupCode==='private');assert.equal(f.removed.length,0);assert.equal(f.data.has(dest),false);
});
test('failed upload leaves all older backups unchanged',async()=>{
 const f=fixture({failUpload:true});
 f.set(dest,'daily/2026-12-21.vgb',sealBackup({format:1,day:'2026-12-21',tables:{},objects:[]},key,'2026-12-21')); 
 await assert.rejects(makeBackup(f.db,key,{day}),e=>e.backupCode==='upload');assert.equal(f.removed.length,0);assert.ok(f.data.get(dest).has('daily/2026-12-21.vgb'));
});
test('retains seven only after new verified backup and never prunes source buckets',async()=>{
 const f=fixture();
 for(let i=15;i<=21;i++){const d='2026-12-'+i;f.set(dest,'daily/'+d+'.vgb',sealBackup({format:1,day:d,tables:{},objects:[]},key,d))}
 await makeBackup(f.db,key,{day});assert.equal(f.data.get(dest).size,7);assert.deepEqual(f.removed,[[dest,'daily/2026-12-15.vgb']]);assert.ok(f.data.get(core[0]).has('members/fake.json'));
});
