import { lookup, subjects, topics, tasks, normalize } from './catalog.js';
import { blank, paper, outline, contents, buildJobs, requestPart, models, readAttachment, slotsToCalendar, chartValues } from './work.js';

function el(tag, cls, text) {
  const view = document.createElement(tag);
  if (cls) view.className = cls;
  if (text != null) view.textContent = text;
  return view;
}
function action(text, cls, handler) {
  const b=el('button',cls,text);
  b.type='button';
  b.addEventListener('click',handler);
  return b;
}
function group(...nodes) {
  const g=el('div','st-row');
  g.append(...nodes);
  return g;
}
function note(text) { return el('p','st-note',text); }
function valueControl(parent,label,name,model,options={}) {
  const field=el('label','st-field');
  field.append(el('span','',label));
  const input=el(options.choices?'select':options.rows?'textarea':'input');
  input.id='st-'+name;
  if (options.choices) for (const [k,v] of options.choices) input.add(new Option(v,k));
  else if (options.rows) input.rows=options.rows;
  else input.type=options.type||'text';
  if (options.max) input.maxLength=options.max;
  if (options.placeholder) input.placeholder=options.placeholder;
  input.value=model[name]??'';
  input.addEventListener('input',()=>{model[name]=input.value});
  field.append(input);
  parent.append(field);
  return input;
}
function ask(message) {
  const out=el('div','st-warn',message);
  out.setAttribute('role','alert');
  return out;
}
function moveTo(node) {
  node.scrollIntoView({block:'start',behavior:'instant'});
}
const idOf = () => window.VIBE_WEB?.account?.initDataUnsafe?.user?.id || window.Telegram?.WebApp?.initDataUnsafe?.user?.id || 'guest';
const listKey = ()=>'vibe.talaba.schedule.'+idOf();
const range = (n,m,step=1)=>Array.from({ length: 1+Math.floor((m-n)/step) },(_,i)=>[n+i*step,n+i*step]);
const weekdays=['Yakshanba','Dushanba','Seshanba','Chorshanba','Payshanba','Juma','Shanba'];
function fileLink(file) {
  const a=el('a','st-btn st-main','Yuklab olish · '+file.name);
  a.href=URL.createObjectURL(file);
  a.download=file.name;
  return a;
}
export function createStudent(root, getAuth) {
  let stage=0, uni='', subject='', task, work=blank(), output, pending, fileUrl, clock;
  let uniterm='', subterm='', category='', limit=8, calendarUrl;
  const title=el('div','st-heading');
  title.innerHTML='<div class="st-headline"><div><h1>Vibe Talaba</h1><p>O‘qish va topshiriqlar uchun</p></div><svg aria-hidden="true" viewBox="0 0 96 76" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path fill="#183f53" stroke="#52bfae" d="M5 31 48 7l43 24v4H5Z"/><circle cx="48" cy="23" r="4" fill="currentColor"/><path d="M14 39h68M14 60h68M10 65h76M5 70h86M19 43v13m5-13v13m13-13v13m5-13v13m13-13v13m5-13v13m13-13v13m5-13v13" stroke-width="3"/><path d="m79 8 1 4 4 1-4 1-1 4-1-4-4-1 4-1Z" fill="currentColor"/></svg></div>';
  const trail=el('div','st-trail');
  const stepBox=el('div','st-box');
  root.replaceChildren(title,trail,stepBox);

  function releaseFile() {
    if (fileUrl) URL.revokeObjectURL(fileUrl);
    fileUrl=null;
  }
  function releaseCalendar() {
    if(calendarUrl)URL.revokeObjectURL(calendarUrl);
    calendarUrl=null;
  }
  function stop() {
    clearInterval(clock);
    if (pending) pending.abort();
    pending=null;
  }
  function choose(step) {
    stop(); releaseFile(); releaseCalendar();
    stage=step;
    stepBox.replaceChildren();
    trail.replaceChildren();
    root.dataset.step=stage;
    const steps=['Universitet','Fan','Ish turi','Mavzu','Natija'];
    const values=[uni,subject,task?.[1],work.topic||'Topshiriq'];
    for(let i=0;i<stage;i++){
      const b=action('','st-done',()=>choose(i));
      b.append(el('span','','✓'),el('b','',values[i]),el('small','','O‘zgartirish'));
      b.setAttribute('aria-label',steps[i]+' · '+values[i]+' · O‘zgartirish');
      trail.append(b);
    }
    const headings=['Universitetni tanlang','Qaysi fan?','Qaysi ishni tayyorlaymiz?',task?.[1],'Natija'];
    const h=el('h2','st-step');
    h.append(el('span','',stage<4?stage+1:'✓'),el('b','',headings[stage]));
    stepBox.append(h);
    if(stage===0||stage===1) searchStep();
    if(stage===2) types();
    if(stage===3) {
      if(task[0]==='schedule') schedule();
      else if(task[0]==='chart') chart();
      else taskForm();
    }
    if(stage===4) results();
    if(stage<=2)window.scrollTo(0,0);
    else moveTo(stepBox);
  }
  function reset() { work=blank();output=null; }
  function select(text) {
    if (stage===0) {
      if (uni!==text) {subject='';subterm='';task=null;reset()}
      uni=text;
    } else {
      if(subject!==text){task=null;reset()}
      subject=text;
    }
    limit=8;
    choose(stage+1);
  }
  function searchStep() {
    const isUni=stage===0;
    const search=el('div','st-search');
    const input=el('input');
    input.type='search';input.autocomplete='off';input.maxLength=isUni?220:120;
    input.id=isUni?'st-university':'st-subject';
    input.placeholder=isUni?'OTM nomi yoki TATU kabi qisqartma':'Fan nomini kiriting';
    input.setAttribute('aria-label',isUni?'Universitet qidirish':'Fan qidirish');
    input.value=isUni?uniterm:subterm;
    search.innerHTML='<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>';
    search.append(input);
    stepBox.append(search);
    const filters=el('div','st-chips');
    if(isUni){
      for(const type of ['','Davlat','Nodavlat','Xorijiy']){
        const b=action(type||'Barchasi','',()=>{
          category=type;limit=8;
          for(const node of filters.children)node.setAttribute('aria-pressed',String(node===b));
          refresh();
        });
        b.setAttribute('aria-pressed',String(type===category));
        filters.append(b);
      }
      stepBox.append(filters);
    }else stepBox.append(note('Tavsiya etilgan fanlar. O‘z dars jadvalingizdagi fan nomini ham kirita olasiz.'));
    const total=el('div','st-total');
    total.setAttribute('aria-live','polite');
    const list=el('div',isUni?'st-list':'st-choices');
    const extra=el('div','st-extra');
    stepBox.append(total,list,extra);
    const refresh=()=>{
      const q=input.value.trim();
      if(isUni)uniterm=input.value; else subterm=input.value;
      const data=isUni?lookup(q,category):subjects(uni,q).map(name=>({name}));
      list.replaceChildren();extra.replaceChildren();
      total.textContent=(q?'Natijalar':'Jami')+' · '+data.length+(isUni?' ta OTM va filial':' ta fan');
      for(const {name,group:kind} of data.slice(0,limit)){
        const b=action('',isUni?'st-uni':'st-subject',()=>select(name));
        const text=el('div');
        text.append(el('b','',name));
        if(isUni)text.append(el('small','',kind));
        b.append(text,el('span','','›'));
        list.append(b);
      }
      if(q.length>1&&normalize(q)&&!data.some(v=>normalize(v.name)===normalize(q))){
        const own=action('＋ «'+q+'» nomini kiritish','st-own',()=>select(q));
        if(!data.length) list.append(note('Ro‘yxatda topilmadi. O‘zingiz kiritgan nom bilan davom eting.'));
        list.append(own);
      }
      if(data.length>limit)extra.append(action('Yana ko‘rsatish ↓','st-btn',()=>{limit+=20;refresh()}));
    };
    input.oninput=()=>{limit=8;refresh()};
    input.onkeydown=e=>{
      if(e.key==='Enter'&&!e.isComposing){
        e.preventDefault();
        const matches=list.querySelectorAll('.st-uni,.st-subject');
        if(matches.length===1)matches[0].click();else if(!matches.length)list.querySelector('.st-own')?.click();
        else input.blur();
      }
    };
    refresh();
    if(isUni){
      const about=el('details','st-more');
      about.append(el('summary','','Ro‘yxat manbalari'),note('2025/2026 yilgi ochiq jadval, qabul portali va qo‘shimcha OTMlar. Nom yoki filial topilmasa, uni qo‘lda kiriting.'));
      for(const [label,url] of [['Vazirlik jadvali','https://api-portal.gov.uz/uploads/7/2025/12/02/13eb6508-61fe-a99c-307f-1cbf63d55a6f_media_.pdf'],['Qabul portali','https://my.uzbmb.uz/university/1']]){
        const a=el('a','',label+' ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';about.append(a);
      }
      stepBox.append(about);
    }
  }
  function types() {
    const grid=el('div','st-choices st-types');
    for (const option of tasks) {
      const [id,label,icon]=option;
      const btn=action('','st-type',()=>{
        if(task!==option)reset();
        task=option;choose(3);
      });
      btn.dataset.kind=id;
      const ic=el('span','st-icon',icon);ic.setAttribute('aria-hidden','true');
      btn.append(ic,el('b','',label));
      grid.append(btn);
    }
    stepBox.append(grid);
  }

  function taskForm(){
    const [id,name]=task;
    const isPaper=paper.has(id),isSlides=id==='slides',isTest=id==='test';
    const form=el('form','st-form');
    const status=el('div','st-status');
    status.setAttribute('aria-live','polite');
    const special={
      translate:['Tarjima qilinadigan matn','Matn yozing yoki fayl tanlang'],
      notes:['Matn yoki mavzu','Ma’ruza matnini kiriting yoki PDF tanlang'],
      cv:['Lavozim va tajriba','Qaysi ishga topshirmoqchisiz? Ta’lim, ko‘nikma, til va tajribangizni yozing.'],
      math:['Misol yoki masala','Masalan, (2x + 1)/(x − 3) = 5'],
      ustoz:['Savol yoki topshiriq','Savol yozing yoki vazifani suratga oling'],
      defense:['Ishingiz mazmuni','Tadqiqotingizni yozing yoki ishingizni PDF ko‘rinishida tanlang.'],
      other:['Topshiriq','Qanday yordam kerakligini yozing'],
    }[id];
    const topic=valueControl(form,special?.[0]||'Mavzu','topic',work,{
      placeholder:special?.[1]||'Qaysi mavzuda yozamiz?',rows:special?5:2,max:special?7000:210,
    });
    if(!special){
      const samples=el('details','st-more st-samples');
      samples.append(el('summary','','Mavzu takliflari'));
      for(const sample of topics(subject))samples.append(action(sample,'st-sample',()=>{
        topic.value=work.topic=sample.slice(0,210);samples.open=false;
      }));
      form.append(samples);
    }
    const pair=el('div','st-choices');
    if(isPaper)valueControl(pair,'Betlar soni','pages',work,{choices:range(5,30)});
    if(isSlides)valueControl(pair,'Slaydlar soni','slides',work,{choices:range(3,20)});
    if(isTest)valueControl(pair,'Savollar soni','questions',work,{choices:range(10,100,10)});
    valueControl(pair,id==='translate'?'Qaysi tilga?':'Ish tili','language',work,{choices:[
      ['O‘zbek','O‘zbekcha'],['Rus','Ruscha'],['Ingliz','Inglizcha'],['Qoraqalpoq','Qoraqalpoqcha'],['Turk','Turkcha']
    ]});
    valueControl(pair,'AI modeli','provider',work,{choices:[['auto','Avtomatik'],...Object.entries(models)]});
    form.append(pair);
    form.append(note('Avtomatik rejimda javob kelmasa yoki chala kelsa, shu qism ikkinchi bepul modelda bir marta qayta tayyorlanadi.'));
    if(isPaper||isSlides||['essay','lab','cv'].includes(id)){
      const cover=el('details','st-more');
      cover.append(el('summary','',id==='cv'?'Ism va aloqa ma’lumotlari':'Titul varag‘i · ixtiyoriy'));
      valueControl(cover,'Ism-familiya','author',work,{max:100,placeholder:'Talabaning ism-familiyasi'});
      if(id!=='cv'){
        valueControl(cover,'Fakultet yoki yo‘nalish','faculty',work,{max:130});
        valueControl(cover,'Guruh','group',work,{max:42});
        valueControl(cover,'O‘qituvchi','teacher',work,{max:100});
      }
      valueControl(cover,id==='cv'?'Aloqa uchun':'Shahar','city',work,{max:100});
      cover.append(note('Bu maydonlar faqat hujjatga qo‘shiladi.'));
      form.append(cover);
    }
    valueControl(form,'Qo‘shimcha talablar','details',work,{rows:2,max:1250,placeholder:'Masalan, o‘qituvchi bergan reja yoki misollar'});
    if(isPaper){
      valueControl(form,'Adabiyotlar va havolalar','sources',work,{rows:2,max:2200,placeholder:'Foydalanadigan manbalaringizni alohida qatorlarda yozing'});
      form.append(note('Titul, mundarija va adabiyotlar betlar soniga kiradi. Yakuniy hajm matnga bog‘liq. Manbalarni o‘zingiz tekshiring.'));
    }
    const upload=el('label','st-attach','＋ Rasm, PDF yoki matn biriktirish');
    const file=el('input'); file.type='file'; file.accept='.pdf,.txt,.csv,.md,image/jpeg,image/png,image/webp';file.hidden=true;
    const info=el('div','st-file');
    function fileInfo(){
      info.replaceChildren();
      if(work.attachment)info.append(note(work.description+(work.attachment.cut?' · Faqat dastlabki 60 000 belgi':'') ),
        action('Olib tashlash','st-link',()=>{work.attachment=null;work.description='';fileInfo()}));
    }
    fileInfo();
    upload.append(file);form.append(upload,info);
    const submit=el('button','st-btn st-main',id==='defense'?'Himoyani boshlash':id==='translate'?'Tarjima qilish':'AI bilan tayyorlash');
    submit.type='submit';submit.id='st-create';
    const controls=el('div','st-extra');
    const current=work;
    let reading=false;
    file.onchange=async()=>{
      const f=file.files[0]; if(!f)return;
      reading=submit.disabled=true;
      file.disabled=true;
      current.attachment=null;fileInfo();status.replaceChildren(note('Fayl o‘qilmoqda…'));
      try{
        const a=await readAttachment(f);
        if(!form.isConnected)return;
        current.attachment=a; current.description=f.name;
        if(current===work&&form.isConnected)fileInfo();
        status.replaceChildren();
      }catch{status.replaceChildren(ask('Faylni o‘qib bo‘lmadi. Matnli PDF, TXT yoki 8 MB gacha rasm tanlang.'))}
      finally{reading=submit.disabled=false;file.disabled=false;file.value=''}
    };
    function valid(){
      if(reading)return false;
      if(!work.topic.trim()&&(!work.attachment||!special)){
        status.replaceChildren(ask('Avval '+(special?'topshiriqni':'mavzuni')+' kiriting.'));
        topic.focus();return false;
      }
      return true;
    }
    if(isPaper){
      const plan=action('Titul va rejani ko‘rish','st-btn',()=>{
        if(!valid())return;
        output={parts:contents(outline(work,task),work.sources),plan:true};choose(4);
      });
      plan.id='st-plan'; controls.append(plan);
    }
    controls.append(submit);
    form.append(note('Mavzu, fan, talablar, manbalar va ilovalar ishni tayyorlaydigan AI modeliga yuboriladi. Maxfiy ma’lumot kiritmang.'),controls);
    stepBox.append(form,status);
    form.onsubmit=e=>{
      e.preventDefault();
      if(!valid()||pending)return;
      output={parts:[],jobs:buildJobs(work,task,subject),done:0};
      choose(4);generate();
    };
  }

  async function generate(){
    if(pending)return;
    const result=output;
    const controller=pending=new AbortController();
    result.started=Date.now();
    result.attempt=null;
    results();
    try{
      const initData=await getAuth();
      while(result.done<result.jobs.length){
        const job=result.jobs[result.done];
        const prior=result.parts.map(p=>p.title).join('\n').slice(-2600);
        const prompt=job.prompt+(prior?'\nOldingi qismlar quyida. Ularni takrorlama.\n'+prior:'');
        const batch=await requestPart({
          job,prompt,initData,attachment:work.attachment,mode:work.provider,
          preferred:result.preferred,signal:controller.signal,
          onAttempt(provider,retry){
            result.attempt={provider,retry};
            results();
          },
        });
        if(controller.signal.aborted)return;
        result.preferred=batch.provider;
        result.parts.push(...batch.parts);
        result.done++;
      }
      if(paper.has(task[0]))result.parts=contents(result.parts,work.sources);
      result.finished=true;result.error='';
    }catch(error){
      if(!controller.signal.aborted)result.error=error.message;
    }finally{
      if(pending===controller){pending=null;results()}
    }
  }
  function results(){
    clearInterval(clock);
    const h=stepBox.firstChild;stepBox.replaceChildren(h);
    const id=task[0];
    const busy=output.jobs&&!output.finished;
    h.firstChild.textContent=busy?(pending?'…':'!'):'✓';
    h.lastChild.textContent=busy?(pending?'Tayyorlanmoqda':'Ish yakunlanmadi'):'Natija';
    if(output.plan){
      h.lastChild.textContent='Titul va ish rejasi';
      stepBox.append(note('Bu reja namunasi. Mavzuga oid matnni olish uchun AI bilan tayyorlang.'),
        action('AI bilan tayyorlash','st-btn st-main',()=>{
          output={parts:[],jobs:buildJobs(work,task,subject),done:0};
          choose(4);generate();
        }));
    } else if(busy){
      const status=el('div','st-extra');
      status.setAttribute('role','status');
      if(pending){
        const progress=el('progress');
        progress.max=output.jobs.length;
        if(output.done)progress.value=output.done;
        progress.setAttribute('aria-label','Tayyor qismlar');
        const elapsed=el('span','st-elapsed');
        elapsed.setAttribute('aria-hidden','true');
        const update=()=>{elapsed.textContent=Math.floor((Date.now()-output.started)/1000)+' soniya'};
        update();clock=setInterval(update,1000);
        const label=output.jobs.length===1?'AI javobi kutilmoqda':(output.done+1)+'-qism · jami '+output.jobs.length+' ta';
        const attempt=output.attempt;
        const line=attempt ? (attempt.retry?'Qayta urinish · ':'')+models[attempt.provider] : 'Ulanmoqda…';
        status.append(group(el('b','',label),elapsed),progress,note(line));
        if(output.done)status.append(note(output.done+' ta qism tayyor. Matnni pastda ko‘rishingiz mumkin.'));
        status.append(action('To‘xtatish','st-btn',()=>{stop();output.error='Tayyorlash to‘xtatildi.';results()}));
      }else{
        status.append(ask(output.error||'Tayyorlash to‘xtatildi.'),
          action(output.done?'Davom ettirish':'Qayta urinish','st-btn',generate),
          action('Modelni yoki mavzuni o‘zgartirish','st-link',()=>choose(3)));
      }
      stepBox.append(status);
    }
    if(!output.parts.length)return;
    if(!busy)stepBox.append(note('Matn va manbalarni tekshiring. Natijani tahrirlab, so‘ng yuklab olishingiz mumkin.'));
    if(paper.has(id)||id==='slides') {
      const cover=el('div','st-paper');
      cover.append(el('b','',uni),el('p','',work.faculty),el('strong','',task[1]),el('h3','',work.topic),el('p','',subject));
      for(const item of [work.author,work.group,work.teacher,[work.city,new Date().getFullYear()].filter(Boolean).join(' · ')])if(item)cover.append(el('div','',item));
      stepBox.append(cover);
    }
    const parts=el('div','st-parts');
    for(const part of output.parts){
      const box=el('div','st-part');
      if(part.title)box.append(el('b','',part.title));
      const body=el('div','st-prose',part.text);
      if(!busy){
        const edit=action('Tahrirlash','st-link',()=>{
          const field=el('textarea');
          field.setAttribute('aria-label','Natija matni');field.rows=10;field.maxLength=12000;field.value=part.text;
          field.oninput=()=>{part.text=field.value;body.textContent=field.value;clearDownloads()};
          const save=action('Tayyor','st-link',()=>{field.replaceWith(body);save.replaceWith(edit)});
          edit.replaceWith(save);body.replaceWith(field);field.focus();
        });
        box.append(edit);
      }
      box.append(body);parts.append(box);
    }
    stepBox.append(parts);
    if(!busy&&id==='defense')defense();
    if(!pending){
      downloads(id==='slides'?['pptx','pdf','docx']:id==='test'?['docx','pdf','xlsx']:['docx','pdf']);
      stepBox.append(action('Boshqa ishni tanlash','st-btn',()=>choose(2)));
    }
  }

  function defense(){
    const area=el('div','st-extra');
    const answer=el('textarea');answer.rows=3;answer.placeholder='Javobingizni yozing';
    const feedback=el('div');
    const send=action('Javobni tekshirish','st-btn st-main',async()=>{
      if(!answer.value.trim()||pending)return;
      const ctrl=pending=new AbortController();
      feedback.replaceChildren(note('Javob tahlil qilinmoqda…'));
      const value=answer.value.trim().slice(0,2000);
      send.disabled=true;
      try{
        const transcript=output.parts.slice(-6).map(p=>p.text).join('\n').slice(-4000);
        const prompt='Fan — '+subject+'. '+work.language+' tilida javobni tahlil qil. Kuchli tomoni va nimani tuzatishni tushuntir, so‘ng bitta yangi savol ber.\n'+
          work.topic.slice(0,3000)+'\n'+transcript+'\nTalabaning javobi — '+value;
        const batch=await requestPart({job:{kind:'text'},prompt,initData:await getAuth(),
          mode:work.provider,preferred:output.preferred,signal:ctrl.signal,
          onAttempt(provider,retry){
            feedback.replaceChildren(note((retry?'Qayta urinish · ':'Javob tahlil qilinmoqda · ')+models[provider]));
          },
        });
        if(ctrl.signal.aborted)return;
        output.preferred=batch.provider;
        output.parts.push({title:'Javob',text:value},{title:'Tahlil va yangi savol',text:batch.parts[0].text});
        pending=null;releaseFile();results();
        moveTo(stepBox.querySelector('.st-part:last-child'));
      }catch(e){if(!ctrl.signal.aborted)feedback.replaceChildren(ask(e.message))}
      finally{if(pending===ctrl)pending=null;send.disabled=false}
    });
    area.append(answer,send,feedback);stepBox.append(area);
  }
  function chart(){
    const area=el('div');
    valueControl(area,'Diagramma nomi','topic',work,{placeholder:subject,max:130});
    valueControl(area,'Ma’lumotlar','description',work,{rows:5,max:2000,placeholder:'Yanvar = 12\nFevral = 18\nMart = 10'});
    const preview=el('div','st-extra');
    area.append(note('Har satrda nom va qiymatni tenglik belgisi bilan ajrating.'),
      action('Diagramma chizish','st-btn st-main',()=>{
        releaseFile();preview.replaceChildren();
        try{
          const values=chartValues(work.description);
          const max=Math.max(1,...values.map(v=>Math.abs(v[1])));
          preview.append(el('h3','',work.topic||subject));
          for(const [key,n] of values){
            const w=el('div','st-bar');const bar=el('span');
            bar.style.width=Math.abs(n)*100/max+'%';
            if(n<0)bar.style.background='#ef9b88';
            w.append(bar);preview.append(group(el('b','',key),el('b','',n)),w);
          }
          output={parts:values.map(([k,n])=>({title:k,text:String(n)})),rows:[['Nomi','Qiymati'],...values]};
          downloads(['pdf','xlsx'],preview);
        }catch(e){preview.append(ask(e.message))}
      }),preview);
    stepBox.append(area);
  }
  function schedule(){
    let rows=[];
    try{const saved=JSON.parse(localStorage.getItem(listKey()));if(Array.isArray(saved))rows=saved;}catch{}
    const form=el('form','st-form');
    const pair=el('div','st-choices');
    const now=new Date();
    const entry={date:new Date(now-now.getTimezoneOffset()*60000).toISOString().slice(0,10),time:'09:00',room:''};
    valueControl(pair,'Sana','date',entry,{type:'date'}).required=true;
    valueControl(pair,'Boshlanish','time',entry,{type:'time'}).required=true;
    form.append(pair);
    valueControl(form,'Xona yoki eslatma','room',entry,{max:70,placeholder:'O‘quv binosi, 210-xona'});
    const submit=el('button','st-btn st-main','＋ Darsni qo‘shish');
    submit.type='submit';form.append(submit);
    const list=el('div','st-extra');
    stepBox.append(form,note('Jadval shu qurilmada saqlanadi. Telefon taqvimiga qo‘shsangiz, darsdan 15 daqiqa oldin eslatma olasiz.'),list);
    function draw(save){
      releaseFile();list.replaceChildren();
      rows.sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
      if(save)try{localStorage.setItem(listKey(),JSON.stringify(rows))}catch{list.append(ask('Jadvalni qurilmaga saqlab bo‘lmadi.'))}
      releaseCalendar();
      if(!rows.length)return;
      for(const row of rows){
        const date=new Date(row.date+'T12:00');
        list.append(group(el('b','',weekdays[date.getDay()]+' · '+row.date+' · '+row.time),
          action('O‘chirish','st-link',()=>{rows=rows.filter(x=>x.id!==row.id);draw(true)})),
          note(row.subject+' '+row.room+' · '+row.uni));
      }
      const link=fileLink(new File([slotsToCalendar(rows)],'Darslar.ics',{type:'text/calendar'}));
      calendarUrl=link.href;
      list.append(link);
      output={rows:[['Sana','Vaqt','Fan','Xona','Universitet'],...rows.map(r=>[r.date,r.time,r.subject,r.room,r.uni])],parts:[]};
      downloads(['xlsx'],list);
    }
    form.onsubmit=e=>{
      e.preventDefault();
      if(rows.length>=150){list.prepend(ask('Eski darslarni o‘chiring.'));return}
      if(!rows.some(r=>r.time===entry.time&&r.date===entry.date&&r.subject===subject&&r.uni===uni)){
        rows.push({...entry,subject,uni,id:Date.now().toString(36)});
      }
      draw(true);
    };
    draw(false);
  }
  function clearDownloads(){
    releaseFile();
    root.querySelector('.st-saved')?.replaceChildren();
  }
  function downloads(formats,host=stepBox){
    const row=el('div','st-downloads');
    const info=el('div','st-saved');
    const block=el('div','st-extra');
    const data=()=>{
      const {author,teacher,group,city,faculty}=work;
      const title=work.topic.trim().length<=210&&work.topic.trim()&&!['cv','translate','notes','defense','ustoz','math','other'].includes(task[0])?work.topic.trim():subject;
      return {author,teacher,group,city,faculty,uni,subject,title,type:task[0],name:task[1]+(output.plan?' · Reja':''),parts:output.parts,
        rows:output.rows||(task[0]==='test'?[['Savol','Variantlar va javob'],...output.parts.map(p=>[p.title,p.text])]:undefined)};
    };
    for(const format of formats){
      row.append(action(format.toUpperCase(),'st-btn',async()=>{
        if(pending)return;
        clearDownloads();
        const ctrl=pending=new AbortController();
        info.replaceChildren(note('Fayl tayyorlanmoqda…'));
        try{
          const response=await fetch('/api/talaba-export',{method:'POST',headers:{'Content-Type':'application/json'},signal:ctrl.signal,
            body:JSON.stringify({format,initData:await getAuth(),document:data()})});
          if(!response.ok)throw new Error((await response.json().catch(()=>({}))).error||'Fayl tayyorlanmadi.');
          const blob=await response.blob();
          if(ctrl.signal.aborted)return;
          const file=new File([blob],'Vibe-Talaba.'+format,{type:blob.type});
          const a=fileLink(file);fileUrl=a.href;
          info.replaceChildren(a);
          const send=action('Botdagi shaxsiy chatimga yuborish','st-btn',async()=>{
            if(send.disabled)return;
            send.disabled=true;send.textContent='Yuborilmoqda…';
            try{
              const response=await fetch('/api/talaba-export',{method:'POST',headers:{'Content-Type':'application/json'},
                body:JSON.stringify({format,initData:await getAuth(),document:data(),toSelf:true})});
              const body=await response.json();
              if(!response.ok||!body.ok)throw new Error(body.error||'Yuborishni tasdiqlab bo‘lmadi.');
              send.textContent='✓ Shaxsiy chatga yuborildi';
            }catch(e){send.textContent='Shaxsiy chatni tekshiring';info.append(ask(e.message))}
          });
          info.append(send);
          if(navigator.canShare?.({files:[file]})){
            info.append(action('Telefonga saqlash yoki ulashish','st-btn',async()=>{
              try{await navigator.share({files:[file]})}catch(e){if(e.name!=='AbortError')info.append(ask('Yuklab olish tugmasini bosing.'))}
            }));
          }
        }catch(e){if(!ctrl.signal.aborted)info.replaceChildren(ask(e.message))}
        finally{if(pending===ctrl)pending=null}
      }));
    }
    if(output.parts.length)row.append(action('Nusxa','st-btn',async()=>{
      const d=data();
      const text=[d.uni,d.name,d.subject,d.title,...d.parts.map(p=>p.title+'\n'+p.text)].join('\n\n');
      try{await navigator.clipboard.writeText(text);info.replaceChildren(note('Nusxa olindi.'))}
      catch{const box=el('textarea');box.value=text;info.replaceChildren(box);box.select()}
    }));
    block.append(el('b','','Fayl formatini tanlang'),row,info);
    host.append(block);
  }
  return {
    open(){choose(stage)},
    leave(){stop();releaseFile();releaseCalendar();stage=0},
    back(){
      if(stage===0)return false;
      if(pending&&output?.jobs&&!output.finished){stop();results();return true}
      choose(stage-1);
      return true;
    },
  };
}
