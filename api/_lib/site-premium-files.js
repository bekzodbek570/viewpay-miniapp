import {makeFile,mime,normalizeDoc} from './talaba-files.js';

function split(text,size){
  const parts=[];
  while(text.length>size){
    let end=text.lastIndexOf(' ',size);
    if(end<size/2)end=size;
    parts.push(text.slice(0,end));
    text=text.slice(end).trimStart();
  }
  if(text)parts.push(text);
  return parts;
}
function checked(value,max){
  if(typeof value!=='string'||value.length>max)throw Error('Matn hajmini tekshiring.');
  return value.trim();
}
// Produce a compact, extractive outline from the student's own sections.
// No new model requests, persistent uploads or Telegram messages.
function bullets(text){
  const lines=checked(text,12000).replace(/^[\s#*•-]+/gm,'').split(/\n+|(?<=[.!?])\s+/u).filter(Boolean);
  return lines.slice(0,4).map(line=>{
    const clean=line.trim().replace(/\s+/g,' ');
    const first=split(clean,128)[0];
    return '• '+first+(first===clean?'':'…');
  }).join('\n');
}
export function preparePremiumDocument({source,format,text,sections,title,university,subject}){
  if(source==='ai'&&['pdf','docx'].includes(format)){
    const answer=checked(text,60000);
    if(!answer)throw Error('AI javobi bo‘sh.');
    return normalizeDoc({type:'notes',name:'AI javobi',title:'VibeGo.uz',subject:'VibeGo.uz',
      uni:'VibeGo.uz',parts:split(answer,11000).map(text=>({title:'',text}))},format);
  }
  if(source!=='talaba'||format!=='pptx'||!Array.isArray(sections)||!sections.length||sections.length>100)
    throw Error('Taqdimot uchun matn kerak.');
  const parts=sections.map((s,i)=>({
    title:checked(s.title,800).slice(0,110)||String(i+1)+'-qism',
    text:bullets(s.text)
  })).filter(p=>p.text);
  // One slide per section for short papers. Longer papers keep their opening
  // and closing sections and distribute the remaining sections across the deck.
  const selected=parts.length<=20?parts:Array.from({length:20},(_,i)=>parts[Math.round(i*(parts.length-1)/19)]);
  return normalizeDoc({type:'slides',name:'Taqdimot',title:checked(title,250)||'Taqdimot',
    subject:checked(subject,250)||'Vibe Talaba',uni:checked(university,250)||'VibeGo.uz',
    parts:selected},format);
}

export function createPremiumExport(active){
  const busy=new Set();
  return async function premiumExport(req,res){
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    const fail=(status,error)=>res.status(status).json({error});
    const id=req.siteViewer?.id;
    if(!id||!req.siteActive?.())return fail(401,'Saytga kiring.');
    if(busy.size>=4||busy.has(id))return fail(429,'Fayl tayyorlanmoqda. Biroz kuting.');
    busy.add(id);
    try{
      if(!await active(id))return fail(403,'Bu imkoniyat uchun Premium kerak.');
      if(!req.siteActive())return fail(401,'Saytga qayta kiring.');
      let doc;
      try{doc=preparePremiumDocument(req.body||{})}
      catch{return fail(400,'Natijani tekshiring. Matn bo‘sh yoki juda uzun.')}
      const {format,source}=req.body;
      const data=await makeFile(format,doc);
      if(!req.siteActive())return fail(401,'Saytga qayta kiring.');
      res.setHeader('Content-Type',mime[format]);
      res.setHeader('Content-Disposition','attachment; filename="Vibe-'+(source==='ai'?'AI':'Talaba')+'.'+format+'"');
      return res.status(200).send(data);
    }catch{return fail(503,'Faylni tayyorlab bo‘lmadi. Qayta urinib ko‘ring.')}
    finally{busy.delete(id)}
  };
}
