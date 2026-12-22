import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
test('The settings menu opens each real section individually without duplicate controls',()=>{
  const src=readFileSync(new URL('../web/direct.js',import.meta.url),'utf8');
  const definitions=src.slice(src.indexOf('const $='),src.indexOf('async function copy('));
  const section=src.slice(src.indexOf('  function showOwnSection('),src.indexOf('  function profileStatus('));
  const nodes=new Map();
  const get=id=>{if(!nodes.has(id))nodes.set(id,{hidden:false,dataset:{},textContent:'',scrollTop:0});return nodes.get(id)};
  const c={document:{getElementById:get},profileMode:'own',ownSection:'vdSettingsMenu',requestAnimationFrame:f=>f(),fitProfile:()=>{}};
  vm.createContext(c);vm.runInContext(definitions+'\n'+section+'\nthis.layout=layout;this.show=showOwnSection;this.sections=ownSettingsSections;',c);
  const page={dataset:{}};c.layout(page);
  const ids=[...page.innerHTML.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
  assert.equal(ids.length,new Set(ids).size);
  for(const id of c.sections)assert.ok(ids.includes(id));
  for(const target of [...page.innerHTML.matchAll(/data-settings="([^"]+)"/g)].map(x=>x[1]))assert.ok(ids.includes(target)||['invite','help'].includes(target));
  for(const id of c.sections){
    c.show(id);assert.equal(get(id).hidden,false);
    for(const other of c.sections.filter(x=>x!==id))assert.equal(get(other).hidden,true);
    assert.equal(get('vdProfileNav').hidden,id!=='vdSettingsMenu');
    assert.equal(get('vdProfileHero').hidden,!['vdSettingsMenu','vdOwnDetails'].includes(id));
  }
  c.show('vdSettingsMenu');assert.equal(get('vdSettingsEdit').hidden,false);
});
