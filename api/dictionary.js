import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import wordnet from 'wordnet-db';
import { lessons } from './_lib/learner-words.js';
import { everyday } from './_lib/everyday-words.js';
import { findUzbek, latin, normalizeApostrophes, suggestUzbek } from './_lib/uzbek-index.js';

const parts = ['noun','verb','adj','adv'];
const valid = /^[a-z]+(?:[ '-][a-z]+)*$/;
const irregular = new Map(Object.entries({
  went:'go',gone:'go',came:'come',ran:'run',written:'write',wrote:'write',ate:'eat',eaten:'eat',
  bought:'buy',brought:'bring',gave:'give',given:'give',took:'take',taken:'take',made:'make',
  knew:'know',known:'know',began:'begin',begun:'begin',spoke:'speak',spoken:'speak',learnt:'learn',
  did:'do',done:'do',does:'do',was:'be',were:'be',am:'be',is:'be',are:'be',been:'be',
  had:'have',has:'have',thought:'think',said:'say',taught:'teach',told:'tell',seen:'see',
  found:'find',saw:'see',lives:'life',got:'get',gotten:'get',left:'leave',felt:'feel',heard:'hear',
  children:'child',women:'woman',men:'man',feet:'foot',teeth:'tooth',mice:'mouse',oxen:'ox',
}));

// Load the local data once, only on the first non-lesson query. The index is
// ASCII-sorted. Its offsets address bytes in the original (unmodified) file.
let database;
function load(){
  return database ??= Promise.all(parts.map(async pos=>{
    const [index,data] = await Promise.all([
      readFile(join(wordnet.path,'index.'+pos),'utf8'),
      readFile(join(wordnet.path,'data.'+pos)),
    ]);
    return {pos, rows:index.trimEnd().split('\n'), data};
  })).catch(error=>{database=undefined;throw error});
}
function lowerBound(rows,key){
  let lo=0, hi=rows.length;
  while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(rows[mid]<key)lo=mid+1;else hi=mid;
  }
  return lo;
}
function wordGroup({pos,rows,data},word){
  const key=word.replaceAll(' ','_')+' ';
  const row=rows[lowerBound(rows,key)];
  if(!row?.startsWith(key))return null;
  const columns=row.trimEnd().split(' ');
  const offsets=columns.slice(-Number(columns[2]));
  const tagged=Number(columns.at(-offsets.length-1));
  const items=[];
  for(const value of offsets){
    const start=Number(value);
    const line=data.toString('utf8',start,data.indexOf(10,start));
    const divider=line.indexOf('|');
    const head=line.slice(0,divider).trim().split(' ');
    const synonyms=[];
    for(let i=0;i<parseInt(head[3],16);i++){
      const label=head[4+2*i].replaceAll('_',' ').replace(/\((?:a|p|ip)\)$/,'');
      if(label.toLowerCase()!==word&&valid.test(label.toLowerCase())&&label.length<=64)synonyms.push(label);
    }
    const gloss=line.slice(divider+1).trim();
    // WordNet examples can use another member of the synset.
    const definition=gloss.split(/;\s*"/,1)[0].trim();
    const examples=Array.from(gloss.matchAll(/;\s*"([^"]+)"/g),m=>m[1]);
    const example=examples.find(s=>s.toLowerCase().split(/[^a-z'-]+/).includes(word)
      || (word.includes(' ')&&s.toLowerCase().includes(word)))||'';
    if(definition)items.push({pos,definition,example,synonyms:synonyms.slice(0,4)});
  }
  return items.length?{items,tagged}:null;
}

function forms(word){
  const forms=new Set([word]);
  if(irregular.has(word))forms.add(irregular.get(word));
  if(word.endsWith("'s"))forms.add(word.slice(0,-2));
  if(/i(es|ed)$/.test(word))forms.add(word.slice(0,-3)+'y');
  if(word.endsWith('s'))forms.add(word.slice(0,-1));
  if(word.endsWith('es'))forms.add(word.slice(0,-2));
  if(/(ed|ing)$/.test(word)){
    const base=word.replace(/(ed|ing)$/,'');
    forms.add(base+'e');
    if(/([bcdfghjklmnpqrstvwxyz])\1$/.test(base))forms.add(base.slice(0,-1));
    forms.add(base);
  }
  return [...forms].filter(x=>x===word||irregular.get(word)===x||x.length>=2);
}

function suggestions(db,word){
  if(word.length<3)return [];
  const matches=new Set();
  for(let size=Math.min(word.length,8);size>=3&&matches.size<3;size--){
    const prefix=word.slice(0,size);
    for(const key of lessons.keys())if(key.startsWith(prefix))matches.add(key);
    for(const {rows} of db){
      const start=lowerBound(rows,prefix);
      for(const row of rows.slice(start,start+6)){
        if(!row.startsWith(prefix))break;
        const key=row.split(' ',1)[0];
        if(valid.test(key)&&key.length<=64)matches.add(key);
      }
    }
  }
  return [...matches].slice(0,4);
}

export async function lookup(input,lang='auto'){
  if(typeof input!=='string'||input.length>96||!['auto','en','uz'].includes(lang))return null;
  const text=normalizeApostrophes(input.toLowerCase().trim()).replace(/\s+/g,' ').replace(/[?!.]+$/,'').trimEnd();
  const query=lang==='en'?text:latin(text);
  // Uzbek o‘ and g‘ can occur at the end of a word (e.g. "tog‘").
  const spelling=lang==='en'?query:query.replace(/([og])'(?=$|[ -])/g,'$1');
  if(query.length>64||!valid.test(spelling))return null;
  if(lang!=='en'){
    const match=findUzbek(query);
    if(match&&(lang==='uz'||text!==query||match.word!==query))return match;
    if(lang==='uz'||text!==query)return {query,lang:'uz',senses:[],suggestions:suggestUzbek(query)};
  }
  const candidates=forms(query);
  for(const word of candidates){
    // Keep an exact noun/adjective (e.g. "studied") and offer the related verb too.
    const verb=word===query&&(irregular.has(word)||/(ed|ing)$/.test(word))
      ?candidates.slice(1).find(key=>lessons.get(key)?.some(s=>s.pos==='verb')):undefined;
    if(lessons.has(word))return {query,word,verb,source:'VibeGo',senses:lessons.get(word)};
    const groups=(await load()).map(part=>wordGroup(part,word)).filter(Boolean);
    if(groups.length){
      // Prioritize parts of speech with usage evidence in the WordNet corpus.
      groups.sort((a,b)=>b.tagged-a.tagged);
      const senses=groups.map(group=>group.items[0]).concat(groups.flatMap(group=>group.items.slice(1)));
      return {query,word,verb,source:'WordNet',senses,translations:everyday.get(word)};
    }
    if(everyday.has(word))return {query,word,source:'VibeGo',senses:everyday.get(word)};
  }
  const guesses=suggestions(await load(),query);
  if(lang==='auto')guesses.push(...suggestUzbek(query));
  return {query,senses:[],suggestions:[...new Set(guesses)].slice(0,6)};
}

export default async function dictionary(req,res){
  if(req.method!=='GET')return res.status(405).end();
  try{
    if(req.query.license==='wordnet'){
      const [{data}]=await load();
      const notice=data.toString('utf8',0,data.indexOf('\n0')).replace(/^ +\d+ /gm,'');
      return res.type('text/plain').send(notice);
    }
    const result=await lookup(req.query.word,req.query.lang);
    if(!result)return res.status(400).json({error:'Inglizcha yoki o‘zbekcha so‘z kiriting. Masalan, book yoki kitob.'});
    res.setHeader('Cache-Control','public, max-age=3600');
    if(!result.senses.length)return res.status(404).json({...result,error:'So‘z topilmadi. Imlo yoki so‘zning asosiy shaklini tekshiring.'});
    return res.json(result);
  }catch{
    return res.status(503).json({error:'Lug‘at vaqtincha ishlamayapti. Qayta urinib ko‘ring.'});
  }
}
