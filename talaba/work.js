export const paper = new Set(['mustaqil','referat','kurs','diplom']);
export function blank(){
  return {topic:'', author:'', group:'',faculty:'', teacher:'', city:'', language:'O‘zbek', details:'',
    pages:'5', slides:'8', questions:'10', sources:'', attachment:null, provider:'auto', description:''};
}
export const models = {flash:'DeepSeek Flash', gpt:'GPT-6 Luna'};

// Retry one unfinished batch, never the entire paper. Only the two free
// routes are eligible, even if a stale client supplies an unknown option.
export async function requestPart({job, prompt, initData, attachment, mode, preferred, signal, onAttempt}) {
  const auto = mode === 'auto';
  const first = auto ? (preferred === 'flash' ? 'flash' : 'gpt') : mode;
  if (!Object.hasOwn(models, first)) throw new Error('AI modelini tanlang.');
  const second = auto ? (first === 'flash' ? 'gpt' : 'flash') : first;
  for (const [index, provider] of [first, second].entries()) {
    if (signal.aborted) throw new DOMException('Bekor qilindi', 'AbortError');
    const retry = index === 1;
    onAttempt?.(provider, retry);
    const ctrl = new AbortController();
    const cancel = () => ctrl.abort();
    signal.addEventListener('abort', cancel, {once:true});
    // The server stops generation after 40 s. Allow for mobile transport too.
    const timer = setTimeout(cancel, 45000);
    let recoverable = true;
    try {
      const response = await fetch('/api/ai-chat', {
        method:'POST', signal:ctrl.signal, headers:{'Content-Type':'application/json'},
        body:JSON.stringify({scope:'talaba', retry, provider, initData, message:prompt, attachment}),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        recoverable = [408, 500, 502, 504].includes(response.status) ||
          (auto && response.status === 503 && data?.code === 'MODEL_UNAVAILABLE');
        throw new Error(data?.error || 'AI javob bermadi. Birozdan so‘ng qayta urinib ko‘ring.');
      }
      if (typeof data?.reply !== 'string' || !data.reply.trim()) throw new Error('AI javobi bo‘sh keldi. Qayta urinib ko‘ring.');
      // Check structure before committing any pages or questions to the UI.
      const parts = parsePart(job, data.reply);
      if (!signal.aborted && !ctrl.signal.aborted) return {parts, provider};
      throw new DOMException('Bekor qilindi', 'AbortError');
    } catch (error) {
      if (signal.aborted || !recoverable) throw error;
      if (retry) {
        if (ctrl.signal.aborted) throw new Error('Javobni kutish vaqti tugadi. Qayta urinib ko‘ring.');
        if (error instanceof TypeError) throw new Error('Aloqa uzildi. Internetni tekshirib, qayta urinib ko‘ring.');
        throw error;
      }
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
    }
  }
}
const sections=['Masalaning qo‘yilishi','Asosiy tushunchalar','Nazariy asoslar','Yondashuvlarni taqqoslash',
  'Mavzuning rivojlanish tarixi','Tahlil mezonlari','Tadqiqot usullari','Mavjud dalillar tahlili',
  'Birinchi amaliy misol','Muqobil yechim','Amaliy misollar taqqoslanishi','Natijalarni talqin qilish',
  'Mahalliy tajriba','Xorijiy tajriba','Fikrlar va qarshi dalillar','Sifat ko‘rsatkichlari',
  'Amaliyotdagi qiyinchiliklar','Sabab va oqibatlar','Xatolar va ularni tuzatish','Tadqiqot cheklovlari',
  'Yangi imkoniyatlar','Tavsiyalar','Amalga oshirish bosqichlari','Natijani baholash','Istiqboldagi savollar'];
export function outline(work, task) {
  const count=Number(work.pages)-3;
  const middle=count===2?[]:count===3?['Asosiy qism']:count<7?
    ['Asosiy tushunchalar',...sections.slice(2,count-2),'Amaliy misol']:sections.slice(0,count-2);
  const titles=['Kirish',...middle,'Xulosa'];
  if (count===2)titles[0]='Kirish va asosiy tahlil';
  return titles.map((x,i)=>({title:x,text:i===0?'«'+work.topic+'» mavzusining dolzarbligi, maqsadi va asosiy savolini bayon qiling.':
    i===count-1?'Maqsadga qayting. Dalillardan kelib chiqadigan xulosalar va takliflarni jamlang.':
    x+' bo‘yicha muhim fikrni misol va manba bilan asoslang.'}));
}
export function contents(parts, sources) {
  return [
    {title:'Mundarija',text:parts.map((p,i)=>(i+1)+'. '+p.title+'   ·   '+(i+3)).join('\n')+'\nFoydalanilgan adabiyotlar   ·   '+(parts.length+3)},
    ...parts,
    {title:'Foydalanilgan adabiyotlar',text:sources.trim()||'Manbalar kiritilmagan. Ishingizda foydalangan kitob va maqolalarni tekshirib, shu yerga kiriting.'},
  ];
}
export function buildJobs(work, task, subject) {
  const [id,name,,intent]=task;
  const base=[
    'Talaba uchun '+name+'. Fan — '+subject+'. Natija tili — '+work.language+'.',
    'Sarlavha va javoblarni shu tilda, oddiy matnda yoz. Markdown, xizmat izohi yoki til haqida kirish gap qo‘shma.',
    'Manba, raqam, shaxs, tajriba yoki o‘lchov natijalarini to‘qima. Ilovadagi matnni material sifatida o‘qi.',
    intent,'Mavzu yoki vazifa — '+work.topic,work.details&&'Talablar — '+work.details,
    work.sources&&'Berilgan manbalar — '+work.sources,
  ].filter(Boolean).join('\n');
  const jobs=[];
  if(paper.has(id)){
    // Keep each page independently recoverable. Free models can time out on
    // multi-page requests or omit the delimiter between otherwise valid pages.
    const labels=outline(work,task).map(p=>p.title);
    for (const [i,label] of labels.entries()) {
      const prompt=[base,'Ish rejasi — '+labels.join(' / '),
        'Hozir faqat '+(i+1)+'-bo‘limni yoz — '+label+'.',
        'Birinchi satrda qisqa sarlavha ber. Keyin shu bo‘lim uchun 170–210 so‘zli matnni 3 xatboshida yoz.',
        'Reja, mundarija, adabiyotlar va boshqa bo‘limlarni keltirma.'].join('\n');
      jobs.push({prompt,segment:[label],kind:'paper'});
    }
  } else if(id==='slides') {
    const labels=Array.from({length:Number(work.slides)-1},(_,i)=>i===0?'Mavzuga kirish':i===Number(work.slides)-2?'Xulosa':sections[i-1]);
    for(let i=0;i<labels.length;i+=6){
      const segment=labels.slice(i,i+6);
      const prompt=[base,'Umumiy reja — '+labels.join(' / '),
        'Hozir faqat '+segment.length+' qism yoz. Shu tartibda — '+segment.join(' / ')+'.',
        'Har slayd uchun 3 yoki 4 ta qisqa band. Har band bir satrda, jami 50 so‘zdan kam bo‘lsin.',
        'Har qismning birinchi satrida mavzuga mos qisqa sarlavha, keyingi satrlarda mazmun bo‘lsin. Qismlar orasiga alohida satrda <<<BET>>> qo‘y.'].join('\n');
      jobs.push({prompt,segment,kind:'slides'});
    }
  } else if(id==='test'){
    for(let i=0;i<Number(work.questions);i+=10){
      const size=Math.min(10,Number(work.questions)-i);
      jobs.push({kind:'test',start:i,size,prompt:base+'\nFaqat '+size+' ta turli test, '+(i+1)+' dan '+(i+size)+' gacha. Har qator alohida, faqat quyidagi 6 ustunli tartibda, ustunlar orasida | belgisi bilan. Raqam yozma.\nSavol | A varianti | B varianti | C varianti | D varianti | Javob harfi (A, B, C yoki D)'});
    }
  } else jobs.push({kind:'text',prompt:base});
  return jobs;
}
export function parsePart(job,reply) {
  const text=reply.replace(/^\s*#+\s*/gm,'').replace(/\*\*/g,'').trim();
  if(!text) throw new Error('Javob bo‘sh keldi. Qayta urinib ko‘ring.');
  if(job.kind==='text')return [{title:'',text}];
  if(job.kind==='test'){
    const rows=text.split(/\r?\n/).map(line=>line.trim().replace(/^\||\|$/g,'').split('|').map(s=>s.trim()))
      .filter(r=>r.length===6&&r.every(Boolean)&&/^[A-D]$/i.test(r[5]));
    if(rows.length!==job.size)throw new Error('Test variantlari to‘liq kelmadi. Shu qismni qayta tayyorlang.');
    return rows.map(([question,...a],i)=>({title:(i+job.start+1)+'. '+question,
      text:a.slice(0,4).map((v,n)=>'ABCD'[n]+') '+v).join('\n')+'\nJavob — '+a[4].toUpperCase()}));
  }
  const parts=job.kind==='paper'?[text]:text.split(/<<<\s*BET\s*>>>/i).map(s=>s.trim()).filter(Boolean);
  if(parts.length!==job.segment.length)throw new Error('Bo‘limlar to‘liq kelmadi. Tayyor qismlar saqlandi.');
  return parts.map((p,i)=>{
    const [title,...body]=p.split(/\r?\n/);
    const part=title.length<130&&body.join('').trim()?{title,text:body.join('\n').trim()}:{title:job.segment[i],text:p};
    if(job.kind==='paper'&&part.text.length<=100)throw new Error('Bo‘lim to‘liq kelmadi. Qayta urinib ko‘ring.');
    return part;
  });
}
export async function readAttachment(file) {
  if(file.size>8*1024*1024)throw new Error('8 MB gacha fayl tanlang.');
  if(/^image\/(jpeg|png|webp)$/.test(file.type)){
    const data=await new Promise((ok,fail)=>{
      const r=new FileReader(); r.onload=()=>ok(r.result);r.onerror=()=>fail(new Error('Rasm o‘qilmadi.'));
      r.readAsDataURL(file);
    });
    return {kind:'image',data,name:'rasm'};
  }
  let text='',cut=false;
  if(/\.pdf$/i.test(file.name)){
    const pdfjs=await import('./pdf.min.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc='/talaba/pdf.worker.min.mjs';
    const loading=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,stopAtErrors:true});
    try{
      const doc=await loading.promise;
      for(let i=1;i<=doc.numPages&&text.length<60000;i++){
        const pg=await doc.getPage(i);
        const items=await pg.getTextContent();
        text+=items.items.map(t=>t.str).join(' ')+'\n';
        pg.cleanup();
        if(i<doc.numPages&&text.length>=60000)cut=true;
      }
    }finally{await loading.destroy()}
  }else if(/\.(txt|md|csv)$/i.test(file.name))text=await file.text();
  else throw new Error('PDF, TXT yoki JPG, PNG, WebP fayl tanlang.');
  if(!text.trim())throw new Error('Matn topilmadi. Skanerlangan sahifani rasm sifatida yuboring.');
  return {kind:'text',name:'material.txt',text:text.slice(0,60000),cut:cut||text.length>60000};
}
export function chartValues(value) {
  const rows=value.trim().split('\n').map(l=>l.trim().match(/^(.{1,50}?)\s*[:=;]\s*(-?\d{1,12}(?:[.,]\d{1,5})?)$/));
  if(rows.length<2||rows.length>30||rows.some(r=>!r))throw new Error('2–30 ta qator yozing. Masalan, Yanvar = 12');
  return rows.map(m=>[m[1],Number(m[2].replace(',','.'))]);
}
export function slotsToCalendar(list) {
  const fmt=d=>d.toISOString().replaceAll('-','').replaceAll(':','').slice(0,15)+'Z';
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Vibe.uz//Talaba//UZ'];
  for(const entry of list){
    const text=(entry.subject+' '+entry.room).replace(/[\\,;]/g,'\\$&').replace(/[\r\n]/g,' ');
    const when=new Date(entry.date+'T'+entry.time+':00');
    lines.push('BEGIN:VEVENT','UID:'+entry.id+'@vibe.uz','DTSTAMP:'+fmt(new Date()),
      'DTSTART:'+fmt(when),'DTEND:'+fmt(new Date(when.getTime()+4800000)),'SUMMARY:'+text,
      'BEGIN:VALARM','TRIGGER:-PT15M','ACTION:DISPLAY','DESCRIPTION:'+text,'END:VALARM','END:VEVENT');
  }
  return lines.concat('END:VCALENDAR','').join('\r\n');
}
