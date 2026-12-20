import { lessons } from './learner-words.js';
import { everyday } from './everyday-words.js';

const cyrillic = {
  а:'a', б:'b', в:'v', г:'g', д:'d', е:'e', ё:'yo', ж:'j', з:'z', и:'i', й:'y', к:'k',
  л:'l', м:'m', н:'n', о:'o', п:'p', р:'r', с:'s', т:'t', у:'u', ф:'f', х:'x', ц:'s',
  ч:'ch', ш:'sh', ъ:"'", ь:'', э:'e', ю:'yu', я:'ya', ў:"o'", ғ:"g'", қ:'q', ҳ:'h',
};
const replacements = new Map([
  ['band qilmoq','oldindan band qilmoq'],
  ['hayrli tong','xayrli tong'],['hayrli tun','xayrli tun'],['hayrli kun','xayrli kun'],
  ['hayrli kech','xayrli kech'],['hayr','xayr'],['raxmat','rahmat'],['katta raxmat','katta rahmat'],
  ['assalom alaykum','assalomu alaykum'],['qalesiz','qalaysiz'],['qalesan','qalaysiz'],
  ['qalaysan','qalaysiz'],['yaxshimisan','yaxshimisiz'],['yahshimisiz','yaxshimisiz'],
  ['moshina','mashina'],['komputer','kompyuter'],
  ['muxabbat','muhabbat'],['ingliz','inglizcha'],
]);

export function latin(text){
  return text.replace(/(^|[ аеиоуў])е/g,'$1ye').replace(/[а-яёўғқҳ]/g,c=>cyrillic[c]??c);
}
export const normalizeApostrophes=text=>text.replace(/[‘’ʼʻ`´ʹ]/g,"'");
const plain=text=>text.replaceAll("'","");
const exact=new Map(), relaxed=new Map();

// Keep each English meaning separate. Searching "kitob" must not show
// the verb "book", and "oy" should offer both "moon" and "month".
function add(index,key,word,sense){
  if(!index.has(key))index.set(key,new Map());
  const byWord=index.get(key);
  if(!byWord.has(word))byWord.set(word,new Set());
  byWord.get(word).add(sense);
}

for(const [word,senses] of [...lessons,...everyday]){
  for(const sense of senses){
    for(const label of sense.uz.split(', ')){
      if(label.startsWith('-'))continue;
      const key=normalizeApostrophes(label);
      add(exact,key,word,sense);
      add(relaxed,plain(key),word,sense);
    }
  }
}

function lookupKey(key){
  return exact.get(key) || relaxed.get(plain(key)) || exact.get(replacements.get(key));
}
export function findUzbek(query){
  let group=lookupKey(query);
  if(!group && query.endsWith('lar')){
    const singular=lookupKey(query.slice(0,-3));
    if(singular){
      group=new Map();
      for(const [word,senses] of singular){
        const nouns=[...senses].filter(s=>s.pos==='noun');
        if(nouns.length)group.set(word,nouns);
      }
    }
  }
  if(!group?.size)return null;
  const [first,...others]=[...group].map(([word,senses])=>({word,senses:[...senses]}));
  return {query,lang:'uz',source:'VibeGo',...first,others};
}

export function suggestUzbek(query){
  const prefix=plain(query).slice(0,3);
  if(prefix.length<2)return [];
  const matches=[];
  for(const key of exact.keys()){
    if(plain(key).startsWith(prefix))matches.push(key.replace(/([og])'/g,'$1‘').replaceAll("'","’"));
    if(matches.length===4)break;
  }
  return matches;
}
