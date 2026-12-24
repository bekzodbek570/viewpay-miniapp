import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createUserStories,decodeStoryMedia,storyListForClient,storyListResponse} from '../api/_lib/user-stories.js';

const alice={id:'vibe_0123456789abcdef0123456789abcdef',name:'Ali'},bob={id:'70123456789',name:'Bob'},admin={id:'8728511614',name:'Admin'};
const PNG='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRhwAAAAASUVORK5CYII=';
// MP4 media header-only test fixture; actual file type is sniffed server-side.
const MP4=Buffer.from('00000018667479706d703432000000006d703432','hex').toString('base64');
const payload={mime_type:'image/png',base64:PNG,content:'Salom',nonce:'a'.repeat(32)};
function fixture(){
  let time=Date.now();const records=new Map([alice,bob].map(u=>['members/'+u.id,{birthDate:'2000-09-10',first:'Name '+u.name,last:'Example'}]));
  const files=new Map(),signed=[],buckets=[];let failWrite=false;const failSigning=new Set();
  const store={async get(k){return structuredClone(records.get(k)||null)},async put(k,v){if(failWrite&&k.endsWith('/index'))throw Error('offline');records.set(k,structuredClone(v));return true},async remove(k){records.delete(k)}};
  const storage={async listBuckets(){return {data:buckets}},async createBucket(name,opts){assert.equal(opts.public,false);assert.equal(opts.fileSizeLimit,3*1024*1024);buckets.push({name,public:false});return {}},from(name){assert.equal(name,'vibe-user-stories-private');return {
    async upload(path,data,opts){assert.equal(opts.upsert,false);assert.ok(!files.has(path));files.set(path,{data,mime:opts.contentType});return {}},
    async remove(paths){for(const p of paths)files.delete(p);return {}},
    async createSignedUrl(path,expires){if(failSigning.has(path))return {error:Error("temporary storage failure")};assert.ok(files.has(path));assert.ok(expires<=300);signed.push({path,expires});return {data:{signedUrl:'https://example.test/signed/'+path+'?expires='+expires}}}
  }}};
  const create=()=>createUserStories({open:async()=>({store}),storage:()=>storage,now:()=>time});
  return {create,files,records,signed,failSigning,advance:n=>time+=n,fail:()=>failWrite=true,recover:()=>failWrite=false};
}
const bad=code=>error=>error.storyStatus===code;

test('A registered free Google account and ordinary Telegram account can publish media; owner identity cannot be spoofed',async()=>{
  const f=fixture(),app=f.create();
  await assert.rejects(app.publish({id:'vibe_unregistered',name:'bad'},payload),bad(403));
  await assert.rejects(app.publish(alice,payload,()=>false),bad(401));
  const {story}=await app.publish(alice,{...payload,owner:bob.id,title:'Spoof',created_by:admin.id});
  assert.match(story.id,/^u_[a-f0-9]{32}$/);assert.equal(story.title,'Name Ali Example');assert.equal(story.mine,true);assert.equal(story.media_type,'image');
  assert.equal(Date.parse(story.expires_at)-Date.parse(story.created_at),48*60*60*1000);
  const movie=(await app.publish(bob,{mime_type:'video/mp4',base64:MP4,nonce:'b'.repeat(32)})).story;
  assert.equal(movie.media_type,'video');assert.equal(f.files.size,2);
  const list=await f.create().list(bob);assert.equal(list.length,2);assert.equal(list.find(x=>x.id===story.id).mine,false);
  const output=JSON.stringify(list);
  for(const secret of [alice.id,bob.id,'created_by','owner','nonce','2000-09-10'])assert.ok(!output.includes(secret));
  assert.match(story.media_url,/\/signed\//);assert.equal(f.signed[0].expires,300);
});
test('Own stories may be deleted by their creator or the authenticated administrator, never another ordinary account',async()=>{
  const f=fixture(),app=f.create(),{story}=await app.publish(alice,payload),fields={story_id:story.id};
  await assert.rejects(app.interact(bob,'delete',fields),bad(403));
  await assert.rejects(app.interact(bob,'admin_details',fields),bad(403));
  await app.interact(bob,'view',fields);await app.interact(bob,'comment',{...fields,content:'Yaxshi'});
  assert.deepEqual(await app.interact(bob,'like',fields),{liked:true,likes:1});
  assert.equal((await app.list(bob))[0].viewed,true);
  const details=await app.interact(admin,'admin_details',fields);
  assert.equal(details.views[0].telegram_id,bob.id);assert.equal(details.comments[0].content,'Yaxshi');assert.equal(details.likes.length,1);
  assert.deepEqual(await app.interact(bob,'like',fields),{liked:false,likes:0});
  await app.interact(admin,'delete',fields);assert.equal((await app.list(alice)).length,0);assert.equal(f.files.size,0);
  const second=await app.publish(alice,payload);await app.interact(alice,'delete',{story_id:second.story.id});assert.equal(f.files.size,0);
});
test('Media is validated, publication is idempotent and quotas limit private storage',async()=>{
  const f=fixture(),app=f.create();
  assert.throws(()=>decodeStoryMedia({mime_type:'image/svg+xml',base64:PNG}),bad(400));
  assert.throws(()=>decodeStoryMedia({mime_type:'video/mp4',base64:PNG}),bad(400));
  assert.throws(()=>decodeStoryMedia({mime_type:'image/png',base64:'abcd'.repeat(1100000)}),bad(413));
  const [a,b]=await Promise.all([app.publish(alice,payload),app.publish(alice,payload)]);assert.equal(a.story.id,b.story.id);
  assert.equal(f.files.size,1);
  for(const c of ['b','c'])await app.publish(alice,{...payload,nonce:c.repeat(32)});
  await assert.rejects(app.publish(alice,{...payload,nonce:'d'.repeat(32)}),bad(429));
  assert.equal((await app.publish(alice,payload)).story.id,a.story.id);
  await assert.rejects(app.publish(alice,payload),bad(429));
});
test('Expiry, signed URL lifetime and failed pending writes are safe across restarts',async()=>{
  const f=fixture(),app=f.create();
  f.fail();await assert.rejects(app.publish(alice,payload));assert.equal(f.files.size,0);
  f.recover();const {story}=await app.publish(alice,payload);
  f.advance(48*60*60*1000-15000);
  assert.equal((await f.create().list(bob)).length,1);assert.equal(f.signed.at(-1).expires,15);
  f.advance(15001);
  await assert.rejects(app.interact(bob,'view',{story_id:story.id}),bad(404));
  assert.deepEqual(await f.create().list(alice),[]);assert.equal(f.files.size,0);
  assert.ok(!f.records.has('website/user-stories/records/'+story.id));
});
test('Standalone interaction on old admin stories stays separate from numeric Telegram columns',async()=>{
  const f=fixture(),app=f.create(),expires=Date.now()+10000,body={story_id:1234};
  await app.legacyInteract(alice,'view',body,expires);await app.legacyInteract(alice,'comment',{...body,content:'Salom'},expires);
  assert.equal((await app.legacyInteract(alice,'like',body,expires)).likes,1);
  const d=await app.legacyDetails(1234);assert.equal(d.views[0].telegram_id,alice.id);assert.equal(d.comments[0].content,'Salom');
  await app.legacyRemove([1234]);assert.deepEqual(await app.legacyDetails(1234),{views:[],likes:[],comments:[]});
});
test('Profile exposes Story creator; selected media never auto-publishes and ordinary accounts can open it',async()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8'),settings=readFileSync(new URL('../web/settings.html',import.meta.url),'utf8');
  const service=readFileSync(new URL('../web/services.js',import.meta.url),'utf8');
  assert.ok(settings.includes('/sayt/stories?compose=1'));assert.ok(service.includes('window.openStoryCreator()'));
  const code=html.slice(html.indexOf('let storyCameraStream='),html.indexOf('function previewStoryFile('));
  const elements=new Map(),get=id=>{
    if(!elements.has(id)){const classes=new Set();elements.set(id,{style:{},classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x),toggle(){}},value:'',innerHTML:''})};return elements.get(id);
  };
  let calls=[];const document={getElementById:get,querySelector:()=>({disabled:false})};
  const ctx={document,getTelegramInitData:async()=> 'site:abc',navigator:{},URL:{createObjectURL:()=> 'blob:preview',revokeObjectURL(){}},crypto:{getRandomValues:b=>{b.fill(1);return b}},Uint8Array,Array,toast:()=>{},isAdmin:()=>false,storyMediaBlob:null,storiesApi:async(action,data)=>{calls.push({action,data})},FileReader:class{readAsDataURL(){this.result='data:video/mp4;base64,'+MP4;this.onload()}},loadStories:async()=>{}};
  runInNewContext(code,ctx);
  await ctx.openStoryCreator();assert.equal(get('storyCreate').classList.contains('open'),true);
  ctx.showStoryMedia({type:'video/mp4',size:20},'video');assert.equal(calls.length,0);assert.equal(get('storyPublishBar').classList.contains('open'),true);
  await ctx.publishStory();assert.equal(calls.length,1);assert.equal(calls[0].action,'publish');assert.match(calls[0].data.nonce,/^[a-f0-9]{32}$/);assert.equal(get('storyCreate').classList.contains('open'),false);
});

test('One failed signed URL preserves story identity and all healthy entries, then recovers without republishing',async()=>{
  const f=fixture(),app=f.create();
  const one=(await app.publish(alice,payload)).story,two=(await app.publish(bob,{...payload,nonce:'b'.repeat(32)})).story;
  const file=[...f.files.keys()].find(k=>k.startsWith(one.id+'.'));f.failSigning.add(file);
  const partial=await app.listSnapshot(alice);
  assert.equal(partial.mediaUnavailable,true);assert.equal(partial.stories.length,2);await assert.rejects(app.list(alice),/Story media unavailable/);
  const unavailable=partial.stories.find(r=>r.id===one.id);
  assert.equal(unavailable.mine,true);assert.equal(unavailable.media_url,null);assert.equal(unavailable.mediaUnavailable,true);
  assert.equal(partial.stories.find(r=>r.id===two.id).mine,false);
  assert.ok(partial.stories.find(r=>r.id===two.id).media_url.startsWith('https://'));
  assert.ok(!JSON.stringify(partial).includes(alice.id));assert.ok(!JSON.stringify(unavailable).includes(file));
  f.failSigning.clear();const recovered=await app.listSnapshot(alice);
  assert.equal(recovered.mediaUnavailable,false);assert.deepEqual(recovered.stories.map(r=>r.id),partial.stories.map(r=>r.id));
  assert.ok(recovered.stories.every(r=>r.media_url));assert.equal(f.files.size,2);
  await app.interact(alice,'delete',{story_id:one.id});assert.ok(!(await app.listSnapshot(alice)).stories.some(r=>r.id===one.id));
  f.advance(48*60*60*1000+1);assert.deepEqual(await app.listSnapshot(alice),{stories:[],mediaUnavailable:false});
});

test('Only explicit version 1 opts into partial media snapshots; old web and Android response contract stays identical',async()=>{
  const calls=[],user={id:'fixture'},legacy={id:1,created_at:'2026-12-20T00:00:00Z'},personal={id:'u_fixture',created_at:'2026-12-21T00:00:00Z'};
  const stub={async list(x){assert.equal(x,user);calls.push('strict');return [personal]},async listSnapshot(x){assert.equal(x,user);calls.push('snapshot');return {stories:[personal],mediaUnavailable:true}}};
  for(const body of [{},{nativeStorySnapshot:'1'},{nativeStorySnapshot:true},{nativeStorySnapshot:2}]){
    assert.deepEqual(await storyListForClient(stub,user,body),{stories:[personal]});
    assert.deepEqual(storyListResponse([legacy],[personal],false,false,body,true),{stories:[personal,legacy],legacyUnavailable:false,personalUnavailable:false});
  }
  const body={nativeStorySnapshot:1};
  assert.deepEqual(await storyListForClient(stub,user,body),{stories:[personal],mediaUnavailable:true});
  assert.deepEqual(storyListResponse([legacy],[personal],false,false,body,true),{stories:[personal,legacy],legacyUnavailable:false,personalUnavailable:false,mediaUnavailable:true});
  assert.deepEqual(calls,['strict','strict','strict','strict','snapshot']);
});
