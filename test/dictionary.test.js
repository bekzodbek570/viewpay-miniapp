import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import dictionary, {lookup} from '../api/dictionary.js';
import {lessons} from '../api/_lib/learner-words.js';
import {everyday} from '../api/_lib/everyday-words.js';
import {services} from '../web/catalog.js';

test('The dictionary appears by Tarjimon in both menus and needs no paid or signed session',()=>{
  const entry=services[services.findIndex(([id])=>id==='translator')+1];
  assert.equal(entry[0],'dictionary');
  assert.equal(entry[1],'Inglizcha lug‘at');
  assert.equal(entry[3],'Ta’lim va AI');
  assert.ok(!entry[5]);
});

test('Learners can distinguish meanings and read a translation for each example',async()=>{
  const result=await lookup('  BoOk ');
  assert.deepEqual(result.senses.map(s=>[s.pos,s.uz]),[['noun','kitob'],['verb','oldindan band qilmoq']]);
  for(const [key,items] of lessons){
    assert.equal((await lookup(key,'en')).word,key);
    for(const entry of items){
      assert.ok(entry.pos&&entry.uz&&entry.definition&&entry.example&&entry.translation,key);
    }
  }
  assert.equal((await lookup('  GIVE   up ')).senses[0].pos,'phrase');
  assert.equal((await lookup('How are you?')).word,'how are you');
});

test('Uzbek searches keep the matching sense, translated examples and alternate words',async()=>{
  const noun=await lookup('  KITOB! ');
  assert.equal(noun.word,'book');
  assert.deepEqual(noun.senses.map(s=>s.pos),['noun']);
  assert.match(noun.senses[0].example,/book/);
  assert.match(noun.senses[0].translation,/kitob/);
  assert.equal((await lookup('band qilmoq')).senses[0].pos,'verb');
  const moon=await lookup('oy');
  assert.deepEqual([moon,...moon.others].map(r=>r.word),['moon','month']);
  assert.equal((await lookup('it')).word,'dog');
  assert.equal((await lookup('it','en')).word,'it');
  assert.equal((await lookup('bank','uz')).senses.length,1);
  assert.equal((await lookup('bank')).senses.length,2);
  assert.equal((await lookup('apple','uz')).senses.length,0);
  assert.ok((await lookup('kitop','uz')).suggestions.includes('kitob'));
});

test('Uzbek spelling, Cyrillic, aliases, plurals and short phrases work automatically',async()=>{
  for(const [query,target] of [
    ['олма','apple'],['ҚУЁШ','sun'],['ДЎСТ','friend'],['ўқувчи','student'],['Китоблар','book'],
    ['oʻqituvchi','teacher'],['o‘qituvchi','teacher'],["o'qituvchi",'teacher'],['oqituvchi','teacher'],
    ['mashina','car'],['maktab','school'],['suv','water'],['uy','house'],['yaxshimisiz?','how are you'],
    ['Xayrli   tong!','good morning'],['Men seni sevaman','i love you'],['so’z','word'],['rahmat','thank you']
  ])assert.equal((await lookup(query)).word,target,query);
  for(const [key,items] of [...lessons,...everyday]){
    const english=await lookup(key,'en');
    assert.equal(english.word,key);
    for(const entry of items){
      assert.ok((english.translations||english.senses).includes(entry),key);
      for(const uz of entry.uz.split(', ').filter(text=>!text.startsWith('-'))){
        const hit=await lookup(uz,'uz');
        assert.ok(hit?.senses.length,uz);
        assert.ok([hit,...hit.others].some(r=>r.word===key&&r.senses.includes(entry)),uz);
      }
    }
  }
});

test('Common inflections can fall back to their base word',async()=>{
  for(const [query,base] of [['went','go'],['apples','apple'],['children','child'],['studies','study'],['teacher’s','teacher']]){
    const result=await lookup(query);
    assert.equal(result.word,base);
    assert.ok(result.senses[0].definition);
  }
  const adjective=await lookup('studied');
  assert.equal(adjective.senses[0].pos,'adj');
  assert.equal(adjective.verb,'study');
  assert.equal((await lookup('running')).verb,'run');
});

test('Real WordNet data handles all four parts of speech, multiword terms and synonyms',async()=>{
  for(const [word,pos] of [['photosynthesis','noun'],['negotiate','verb'],['fragrant','adj'],['rapidly','adv']]){
    const entry=await lookup(word);
    assert.equal(entry.source,'WordNet');
    assert.ok(entry.senses.some(s=>s.pos===pos&&s.definition.length>3));
  }
  assert.match((await lookup('ice cream')).senses[0].definition,/frozen dessert/);
  const car=await lookup('automobile');
  assert.ok(car.senses.some(s=>s.synonyms.includes('car')));
  const explain=await lookup('explain');
  assert.ok(explain.senses.length>2);
});

test('Public JSON lookup rejects invalid input, suggests corrections and serves the source notice',async t=>{
  const app=express();
  app.get('/api/dictionary',dictionary);
  const server=app.listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await new Promise(resolve=>server.once('listening',resolve));
  const get=qs=>fetch('http://127.0.0.1:'+server.address().port+'/api/dictionary?'+qs);
  assert.equal((await (await get('word=kitob')).json()).word,'book');
  assert.equal((await (await get('word=it&lang=uz')).json()).word,'dog');
  assert.equal((await (await get('word=it&lang=en')).json()).word,'it');
  assert.equal((await get('word=it&lang=uz&lang=en')).status,400);
  assert.equal((await get('word=it&lang=xx')).status,400);
  for(const input of ['', 'word=123','word=%3Cscript%3E','word=a&word=b','word='+'a'.repeat(65)]){
    assert.equal((await get(input)).status,400);
  }
  const bad=await get('word=appl');
  assert.equal(bad.status,404);
  assert.ok((await bad.json()).suggestions.includes('apple'));
  assert.equal((await get('word=toString')).status,404);
  const hit=await get('word=bank');
  assert.equal(hit.status,200);
  assert.equal((await hit.json()).senses[1].uz,'qirg‘oq');
  const notice=await (await get('license=wordnet')).text();
  assert.match(notice,/WordNet 3\.1 Copyright 2011 by Princeton University/);
  assert.match(notice,/LICENSEE agrees to preserve same/);
  assert.doesNotMatch(notice,/00001740/);
});
