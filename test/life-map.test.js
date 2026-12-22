import test from 'node:test';
import assert from 'node:assert/strict';
import {play,cityName,normalizeCityName,today,RuleError,challenges,dayKey} from '../web/life-game.js';
import {cityAtlas,cityDistricts} from '../web/life-art.js';

const day='2026-12-22', start={type:'start',face:0,city:0,job:0,name:0};
test('Custom personal city name validates, migrates, persists and does not change player progress',()=>{
  const a=play(null,{...start,cityName:'  Namangan  '},{day});
  const b=play(null,start,{day});
  assert.equal(cityName(a),'Namangan');
  assert.equal(cityName(b),'Toshkent');
  const old={...b};delete old.cityName;
  assert.equal(cityName(old),'Toshkent');
  assert.throws(()=>normalizeCityName('<script>alert(1)</script>'),RuleError);
  assert.throws(()=>normalizeCityName('a'),RuleError);
  const c=play(a,{type:'rename-city',cityName:'Yangi Toshkent',version:a.version,day},{day});
  assert.equal(cityName(c),'Yangi Toshkent');
  assert.equal(c.cash,a.cash);
  assert.equal(c.xp,a.xp);
  assert.deepEqual(c.assets,a.assets);
  assert.equal(cityName(b),'Toshkent');
  assert.equal(cityName(today(c,'2026-12-23')),'Yangi Toshkent');
});
test('Six connected map districts have distinct positions; personal buildings and plants alter the map',()=>{
  globalThis.document={createElementNS(){return {attrs:{},setAttribute(key,v){this.attrs[key]=v;}}}};
  try{
    const p=play(null,start,{day});
    const a=cityAtlas(p,0),b=cityAtlas({...p,assets:['house','garage','car','tower','villa','shop2','stadium']},9);
    assert.equal(cityDistricts.length,6);
    assert.equal(new Set(cityDistricts.map(d=>d.id)).size,6);
    assert.equal(new Set(cityDistricts.map(d=>d.x+':'+d.y)).size,6);
    assert.equal(a.attrs.viewBox,'0 0 1440 1020');
    assert.notEqual(a.innerHTML,b.innerHTML);
    assert.match(a.innerHTML,/vl-cityTrafficD/);
    assert.match(a.innerHTML,/vl-cityWalkC/);
  }finally{delete globalThis.document;}
});

test('Whole-number reserve calculations do not round an exact integer upward',()=>{
  let found=0;
  for(let i=0;i<366;i++){
    const date=dayKey(Date.UTC(2026,0,i+1));
    const player={...play(null,{...start,job:4},{day:date}),day:date};
    for(const id of ['work','job4'])for(const q of challenges(player,id)){
      const m=q.prompt.match(/^4 qatorning har biriga (\d+) ta, 3 qatorning har biriga (\d+) ta/);
      if(!m)continue;
      found++;assert.equal(Number(q.choices[q.correct]),Math.ceil((4*Number(m[1])+3*Number(m[2]))*11/10));
    }
  }
  assert.ok(found>0);
});
