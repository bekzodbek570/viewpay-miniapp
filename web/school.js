import {el,btn,note,heading,sectionTitle,announce,present} from './learning-ui.js';
import {questions,subjects,validGrade,available,dayKey,weekKey,score} from './practice.js';

const label=key=>key==='daily'?'Kunlik mashq':subjects.find(s=>s.id===key).name;
const account=()=>window.VIBE_WEB?window.VIBE_WEB.account:window.Telegram?.WebApp;
const user=()=>account()?.initDataUnsafe?.user?.id;
const level=(hits,total)=>{
  if(total<10)return 'Darajani bilish uchun yana '+(10-total)+' ta savolga javob bering.';
  const pct=Math.round(hits*100/total);
  return pct+'% to‘g‘ri · '+(pct>=90?'A’lo':pct>=70?'Yaxshi':pct>=50?'O‘rganishda davom eting':'Yana mashq qiling');
};
const meter=(done,total=10)=>{
  const progress=el('progress','progress');
  progress.max=total;progress.value=done;
  progress.setAttribute('aria-label','Javob berilgan savollar soni');
  return progress;
};

function restore(key){
  try{
    const state=JSON.parse(localStorage.getItem(key));
    if(validGrade(state?.grade)&&state.date&&state.sets&&Number.isInteger(state.hits)&&Number.isInteger(state.total)){
      for(const q of Object.values(state.sets)){
        if(q.date!==state.date||!Array.isArray(q.answers)||q.answers.length>10||
          q.answers.some(n=>![0,1,2].includes(n)))return null;
        questions(q);
      }
      return state;
    }
  }catch{}
  return null;
}
export function createApp(root,auth){
  const key='vibe.school.v1.'+(user()||'guest');
  let state=restore(key)||{grade:5},screen='home',active,quiz,storageError=false;
  function save(){
    try{localStorage.setItem(key,JSON.stringify(state));storageError=false}
    catch{storageError=true}
  }
  function renew(){
    const date=dayKey();
    if(state.date===date)return false;
    if(!state.date||weekKey(state.date)!==weekKey(date)){
      state.hits=0;state.total=0;state.dailyHits=0;
    }
    state.sets={};state.date=date;
    save();return true;
  }
  function resetIfNeeded(){
    if(!renew())return false;
    home();
    return true;
  }
  async function request(action,params={}){
    const initData=action==='board'&&!user()?'':await auth();
    const res=await fetch('/api/school',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action,...params,initData}),signal:AbortSignal.timeout(action==='explain'?50000:15000)});
    const data=await res.json();
    if(!res.ok)throw Error(data.error||'Qayta urinib ko‘ring.');
    return data;
  }
  function start(subject,again=false){
    if(resetIfNeeded())return;
    const prev=state.sets[subject];
    if(!prev||(prev.grade!==state.grade&&(subject!=='daily'||!prev.answers.length))||(again&&subject!=='daily')){
      state.sets[subject]={grade:state.grade,subject,date:state.date,round:prev&&subject!=='daily'?(prev.round+1)%1000000:0,answers:[]};
    }
    active=state.sets[subject];
    quiz=questions(active);
    if(active.answers.length===10)results();
    else question();
  }
  function home(){
    screen='home';renew();
    const grade=el('select','grade');
    grade.setAttribute('aria-label','Sinfni tanlang');
    for(let n=1;n<=11;n++)grade.append(new Option(n+'-sinf',String(n),false,n===state.grade));
    grade.onchange=()=>{
      state.grade=Number(grade.value);
      save();home();
    };
    const daily=state.sets.daily;
    const done=daily?.answers.length||0;
    const name=done===10?'Natijani ko‘rish':done?'Davom etish':'Boshlash';
    const action=btn(name+' →',()=>start('daily'),'action');
    action.dataset.quiz='daily';
    const hero=el('div','hero',
      el('div','row',el('span','eyebrow','BUGUN • '+(done?daily.grade:state.grade)+'-SINF'),el('strong','number',done+' / 10')),
      el('h2','',done===10?'Kunlik mashq yakunlandi!':'Kunlik mashq'),
      el('p','',done===10?'Natijangizni ko‘ring va xatolarni tahlil qiling.':'Turli fanlardan 10 ta savol. Har bir javobga izoh beramiz.'),
      meter(done),action);
    const stats=btn(el('div','row',el('strong','',state.dailyHits*10+' ball'),el('strong','stars','★ '+state.hits),el('span','rank','Reyting →')),
      ()=>board(),'stats');
    stats.append(el('small','',level(state.hits,state.total)));
    const grid=el('div','subjects');
    for(const s of available(state.grade)){
      const item=state.sets[s.id],n=item?.grade===state.grade?item.answers.length:0;
      const tile=btn(el('span','symbol',s.symbol),()=>start(s.id),'subject');
      tile.dataset.quiz=s.id;
      tile.append(el('strong','',s.name),el('small','',n===10?'Natija va yangi mashq':n?n+' / 10 · Davom etish':'10 ta savol'));
      grid.append(tile);
    }
    const locked=state.grade<7?'Tarix, geografiya va biologiya 5-sinfdan, fizika 6-sinfdan, kimyo 7-sinfdan ochiladi.':'';
    present(root,heading('school','Vibe Maktab',grade),hero,
      done&&daily.grade!==state.grade?note('Bugungi kunlik mashqni '+daily.grade+'-sinfda boshlagansiz. Yangi sinf fan mashqlariga qo‘llanadi.'):null,
      sectionTitle('Bu haftadagi natijam'),stats,sectionTitle('Fan bo‘yicha mashq'),grid,
      locked?note(locked):null,note('To‘g‘ri javob uchun 1 yulduz, kunlik mashqda yana 10 ball olasiz. Daraja shu qurilmadagi haftalik javoblaringizga asoslanadi. Yangi kun Moskva vaqti bilan 00:00 da boshlanadi.'),
      storageError?note('Qurilmada saqlash o‘chiq. Sahifa yopilganda natijalar yo‘qolishi mumkin.'):null);
  }

  function explain(i){
    const item=quiz[i],pick=active.answers[i];
    const result=announce(el('div','aiText'));
    const control=btn(!user()&&window.VIBE_WEB?'✦  AI izohi uchun kirish':'✦  AI bilan tushunish',async()=>{
      if(resetIfNeeded())return;
      if(!user()&&window.VIBE_WEB){window.vibeSignIn?.();return}
      control.disabled=true;
      result.textContent='AI tushuntiryapti…';
      try{
        const {grade,subject,date,round}=active;
        const data=await request('explain',{grade,subject,date,round,index:i,pick});
        result.textContent=data.text;
        result.append(note('AI xato qilishi mumkin. Javobni yuqoridagi izoh bilan solishtiring.'));
        control.remove();
      }catch(e){
        result.textContent=e.name==='Error'?e.message:'Aloqa uzildi. Qayta urinib ko‘ring.';
        control.disabled=false;
      }
    },'ai');
    return el('div','aiHelp',el('strong','','To‘g‘ri javob — '+item.choices[item.correct]),
      el('p','',item.explanation),control,result);
  }
  function question(){
    screen='question';
    const i=active.answers.length,item=quiz[i];
    const feedback=announce(el('div','feedback'));
    const options=el('div','options');
    const card=el('div','panel',
      el('div','row',el('span','eyebrow',label(item.subject)),el('strong','number',(i+1)+' / 10')),
      meter(i),el('h2','prompt',item.prompt),options);
    const exit=btn('Mashqni keyin davom ettirish',home,'plain');
    item.choices.forEach((value,k)=>{
      const option=btn(el('span','letter','ABC'[k]),()=>{
        if(i!==active.answers.length||resetIfNeeded())return;
        const ok=k===item.correct;
        active.answers.push(k);
        state.total++;if(ok)state.hits++;
        if(ok&&active.subject==='daily')state.dailyHits++;
        save();
        [...options.children].forEach((b,j)=>{
          b.disabled=true;
          if(j===item.correct||j===k){
            const correct=j===item.correct;
            b.dataset.answer=correct?'yes':'no';
            b.firstChild.textContent=correct?'✓':'×';
          }
        });
        card.querySelector('progress').value=i+1;
        feedback.dataset.ok=String(ok);
        const next=btn(i===9?'Natijani ko‘rish →':'Keyingi savol →',()=>{
          if(resetIfNeeded())return;
          if(i===9)results();else question();
        },'action');
        feedback.append(el('strong','verdict',ok?'To‘g‘ri!  +1 ★':'Keling, birga tekshiramiz'),
          ok?el('p','',item.explanation):explain(i),next);
        exit.textContent='Mashqlar menyusi';
        next.focus({preventScroll:true});
        if(next.getBoundingClientRect().bottom>window.innerHeight-20)feedback.scrollIntoView({block:'nearest'});
      },'option');
      option.append(el('span','',value));options.append(option);
    });
    present(root,heading('school',label(active.subject),el('span','tag',active.grade+'-sinf')),card,feedback,exit);
  }
  function results(){
    screen='results';
    const hits=score(quiz,active.answers),daily=active.subject==='daily';
    const hero=el('div','hero',el('span','eyebrow',label(active.subject)+' • '+active.grade+'-sinf'),
      el('h2','',hits+' / 10 ta to‘g‘ri'),el('p','',level(hits,10)),
      el('strong','reward','★ '+hits+(daily?'  ·  '+hits*10+' ball':'')));
    const review=el('div','review');
    if(hits!==10){
      review.append(sectionTitle('Xatolar ustida ishlash'));
      quiz.forEach((item,i)=>{
        const pick=active.answers[i];
        if(pick===item.correct)return;
        review.append(el('div','panel',el('strong','',item.prompt),
          el('p','error','Siz tanladingiz — '+item.choices[pick]),explain(i)));
      });
    }
    const entered=active.joined&&user();
    present(root,heading('school','Natijam'),hero,
      daily?note('Reyting ixtiyoriy. Unda haftalik ball va vaqtinchalik taxallus ko‘rinadi. Bir hisobdan kuniga bir natija qabul qilinadi.'):null,
      daily?btn(entered?'Haftalik reyting':!user()&&window.VIBE_WEB?'Reyting uchun kirish':'Reytingga qo‘shilish',()=>board(!entered),'action'):
        btn('Yangi mashq →',()=>start(active.subject,true),'action'),
      btn('Mashqlar menyusi',home,'plain'),review);
  }
  let returnTo='home';
  async function board(submit=false){
    if(resetIfNeeded())return;
    if(submit&&!user()&&window.VIBE_WEB){window.vibeSignIn?.();return}
    if(screen!=='board')returnTo=screen;
    screen='board';
    const box=announce(el('div','board','Yuklanmoqda…'));
    present(root,heading('school','Haftalik reyting'),note('Dushanbadan yakshanbagacha kunlik mashqlardan yig‘ilgan ballar. Teng ball olganlar bir xil o‘rinda.'),box,btn('← Qaytish',back,'plain'));
    const target=active;
    try{
      const data=await request(submit?'submit':'board',submit?
        {date:target.date,grade:target.grade,subject:'daily',answers:[...target.answers]}:{});
      if(submit){target.joined=true;save()}
      box.replaceChildren();
      if(data.mine){
        box.append(el('div','mine',el('strong','',data.mine.place+'-o‘rin · '+data.mine.points+' ball'),el('p','',data.mine.alias+' · Siz')));
      }
      if(data.duplicate)box.append(note('Bugungi birinchi natijangiz allaqachon hisoblangan.'));
      if(!data.top.length)box.append(el('p','panel','Bu hafta hali hech kim natija qo‘shmagan. Kunlik mashqni tugatib, birinchi bo‘ling!'));
      for(const row of data.top){
        const line=el('div','rankRow',el('strong','place',row.place+'.'),el('span','',row.mine?'Siz':row.alias),el('strong','',row.points+' ball'));
        box.append(line);
      }
      if(state.sets.daily?.answers.length===10&&!state.sets.daily.joined){
        box.append(btn('Kunlik natijamni ochish',()=>start('daily'),'secondary'));
      }
    }catch(e){
      box.replaceChildren(note(e.name==='Error'?e.message:'Reytingga ulanishda xato.'),
        btn('Qayta urinish',()=>board(submit)));
    }
  }
  function back(){
    if(screen==='home')return false;
    if(screen==='board'&&returnTo==='results'&&!resetIfNeeded())results();
    else home();
    return true;
  }
  return {open:home,back,leave(){screen='home';root.replaceChildren()}};
}
