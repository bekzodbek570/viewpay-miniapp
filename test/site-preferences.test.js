import test from 'node:test';
import assert from 'node:assert/strict';
import {createSitePreferences} from '../api/_lib/site-preferences.js';
import {defaults,validatePatch,orderFor,serviceNames} from '../web/preference-model.js';

function setup(){
  const records=new Map();
  for(const id of [1,2])records.set('members/'+id,{first:'Akmal',last:'Sinov',birthDate:'1999-03-30'});
  const writes=[];
  const store={
    async get(k){return structuredClone(records.get(k)||null)},
    async put(k,v){
      writes.push(k);records.set(k,structuredClone(v));return true;
    }
  };
  const handler=createSitePreferences(async()=>({store}));
  async function send(id,body,live=true){
    const req={body,siteViewer:id?{id}:null,siteActive:()=>live};
    const res={code:200,setHeader(k,v){if(k==='Cache-Control')this.cache=v},status(n){this.code=n;return this},json(x){this.result=x}};
    await handler(req,res);
    return res;
  }
  return {send,records,writes};
}
test('A website profile is private, bound to the session, and never written into registration or bot data',async()=>{
  const {send,records,writes}=setup();
  const saved={...defaults(),first:'Kamola',last:'Aliyeva',accent:'mint',scheme:'light',layout:'list',
    quick:['call','dictionary','books','tv'],hidden:['tv','guide'],saved:['music'],hero:false};
  const r=await send(1,{action:'save',userId:2,patch:saved});
  assert.equal(r.code,200);assert.equal(r.cache,'private, no-store');
  assert.deepEqual(writes,['website/preferences/1']);
  const other=await send(2,{action:'get',userId:1});
  assert.deepEqual(other.result.settings,{});
  const mine=await send(1,{action:'get'});
  assert.deepEqual(mine.result.settings,{...saved,hidden:['guide']});
  assert.ok(!JSON.stringify(mine.result).includes('birthDate'));
  assert.deepEqual(records.get('members/1'),{first:'Akmal',last:'Sinov',birthDate:'1999-03-30'});
});
test('Unsigned, expired and unregistered sessions cannot save settings',async()=>{
  const {send,writes}=setup();
  const data={action:'save',patch:{first:'Aziz'},initData:'user=1'};
  assert.equal((await send(null,data)).code,403);
  assert.equal((await send(null,{action:'get'})).code,403);
  assert.equal((await send(2,data,false)).code,403);
  assert.equal((await send(3,data)).code,403);
  assert.deepEqual(writes,[]);
});
test('Invalid names, images, service IDs and unknown fields are rejected',async()=>{
  const {send,writes}=setup();
  const bad=[{first:'<img>'},{first:''},{last:null},{birthDate:'1990-01-02'},{userId:2},{photo:'https://example.org/a.jpg'},
    {photo:'data:image/svg+xml;base64,aGVsbG8='},{photo:'data:image/jpeg;base64,/9j/AAAA'},
    {photo:'data:image/jpeg;base64,/9j/'+'A'.repeat(175001)},{scheme:'other'},{accent:'constructor'},{layout:'auto'},
    {hero:'no'},{order:['tv']},{quick:['ai','tv','ai','music']},{quick:['unknown','ai','tv','call']},
    {hidden:['unknown']},{saved:['music','music']},null,{}];
  for(const patch of bad)assert.equal((await send(1,{action:'save',patch})).code,400);
  assert.deepEqual(writes,[]);
});
test('Concurrent website edits preserve unrelated fields and changes on another device',async()=>{
  const {send}=setup();
  const patches=[{first:'Olim'},{layout:'large',photo:null},{scheme:'black',accent:'lilac'},{saved:['call','tv']}];
  await Promise.all(patches.map(patch=>send(2,{action:'save',patch})));
  assert.deepEqual((await send(2,{action:'get'})).result.settings,Object.assign({},...patches));
  assert.equal(validatePatch(defaults()),true);
  assert.deepEqual(orderFor(['music','missing','music','call']).filter(k=>['music','call'].includes(k)),['music','call']);
  assert.equal(orderFor([]).length,serviceNames.size);
});


test('The default website scheme key remains stable; previous schemes remain valid',()=>{
  assert.equal(defaults().scheme,'samarqand');
  for(const scheme of ['samarqand','navy','light','black'])assert.equal(validatePatch({scheme}),true);
});

test('New Live icon preserves saved directory orders from before Live and Ramadan',()=>{
 const keys=defaults().order;assert.ok(keys.includes('live'));
 for(const omitted of [['live'],['live','ramadan']]){
  const older=keys.filter(k=>!omitted.includes(k));assert.equal(validatePatch({order:older}),true);
  assert.deepEqual(orderFor(older).filter(k=>!omitted.includes(k)),older);
 }
 assert.equal(validatePatch({order:keys.filter(k=>k!=='call')}),false);
});

test('Website services start with Life, Films and AI; old default is migrated and custom order remains',async()=>{
 const {icons,defaultWebsiteOrder}=await import('../web/preference-model.js');
 const {websiteOnlyServices}=await import('../web/catalog.js');
 const extra=websiteOnlyServices.map(s=>s[0]);
 assert.deepEqual(defaultWebsiteOrder.slice(0,3),['life','videos','ai']);
 assert.deepEqual(defaultWebsiteOrder.slice(-extra.length),extra);
 assert.deepEqual(orderFor([...extra,...icons]),defaultWebsiteOrder);
 assert.deepEqual(orderFor([...icons]),defaultWebsiteOrder);
 const personal=['music','life','ai',...defaultWebsiteOrder.filter(k=>!['music','life','ai'].includes(k))];
 assert.deepEqual(orderFor(personal),personal);
 const {directoryPreview}=await import('../web/directory.js');
 const html=directoryPreview('<main class="w-wrap"><div id="wShortcuts"></div><div id="wGrid" aria-live="polite"></div></main>');
 const grid=html.split('id="wGrid"')[1];
 assert.ok(grid.indexOf('Vibe Life')<grid.indexOf('Kino'));
 assert.ok(grid.indexOf('Kino')<grid.indexOf('Reklama'));
});
