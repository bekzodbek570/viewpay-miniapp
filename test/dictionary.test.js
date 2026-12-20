import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import dictionary, {lookup} from '../api/dictionary.js';
import {lessons} from '../api/_lib/learner-words.js';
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
    assert.equal((await lookup(key)).word,key);
    for(const entry of items){
      assert.ok(entry.pos&&entry.uz&&entry.definition&&entry.example&&entry.translation,key);
    }
  }
  assert.equal((await lookup('  GIVE   up ')).senses[0].pos,'phrase');
  assert.equal((await lookup('How are you?')).word,'how are you');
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
