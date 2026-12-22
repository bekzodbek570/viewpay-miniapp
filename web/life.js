import {icon,portrait,scene,gardenScene,cityAtlas,cityDistricts} from './life-art.js';
import {cities,names,professions,tasks,market,lesson,project,challenges,boost,dayKey,eventOf,
  level,resultText,play,today,dailySolo,dailyBonus,bonusReady,achievements,gardens,gardenCounts,gardenDone,quizVersion,cityName,normalizeCityName} from './life-game.js';

const el=(tag,cls,...nodes)=>{
  const element=document.createElement(tag);
  if(cls)element.className='vl-'+cls;
  element.append(...nodes.filter(node=>node!==null&&node!==undefined&&node!==false));
  return element;
};
const box=(cls,...nodes)=>el('div',cls,...nodes);
const button=(cls,fn,...nodes)=>{
  const b=el('button',cls,...nodes);
  b.type='button';b.onclick=()=>fn?.();
  return b;
};
const detail=text=>el('small','detail',text);
const title=text=>el('h2','section',text);
const text=(name,desc)=>box('text',el('strong','',name),detail(desc));
const fmt=n=>n.toLocaleString('ru-RU');
const coin=(n,plus=false)=>el('span','gold',icon('coin'),(plus?'+':'')+fmt(n));
const pill=i=>el('span','badge',icon(i));
function meter(n,max,label){
  const bar=el('progress','progress');
  bar.max=max;bar.value=n;bar.setAttribute('aria-label',label);
  return bar;
}
function picker(label,options,initial,cb){
  const select=el('select','select');
  options.forEach((v,i)=>select.append(new Option(v,String(i),false,i===initial)));
  select.onchange=()=>cb(Number(select.value));
  return el('label','field',label,select);
}
const wrap=(body)=>box('stack',...body);
const localKey='vibe.life.guest.v1';
let loadCache;
async function requestLife(initData,action,move){
  let res,data;
  try{
    res=await fetch('/api/life',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action,move,initData}),signal:AbortSignal.timeout(16000)});
    data=await res.json();
  }catch{throw Error('Aloqa uzildi. Internetni tekshirib qayta urinib ko‘ring.')}
  if(!res.ok){
    if(data.code==='WEB_SESSION_EXPIRED')location.reload();
    const error=Error(data.error||'Qayta urinib ko‘ring.');error.status=res.status;throw error;
  }
  return data;
}
function rememberLife(key,data){
  if(key)loadCache={key,promise:Promise.resolve(data),until:Date.now()+25000};
}
function loadLife(key){
  if(loadCache?.key===key&&Date.now()<loadCache.until)return loadCache.promise;
  const entry={key,until:Date.now()+25000};
  entry.promise=requestLife(key,'load').catch(e=>{if(loadCache===entry)loadCache=null;throw e;});
  loadCache=entry;return entry.promise;
}
// Warm only the signed-in player's private state, after the home view is interactive.
export function prefetchLife(account){
  const key=account?.initData;
  if(key)void loadLife(key).catch(()=>{});
}

export function createApp(root,auth){
  const user=window.VIBE_WEB?window.VIBE_WEB.account:window.Telegram?.WebApp;
  const online=Boolean(user?.initData);
  const scope=online?String(user.initDataUnsafe?.user?.id||'member'):'guest';
  let p=null,alias,code,world,screen='start',sequence=0,localError=false;
  const login=()=>window.VIBE_WEB?window.vibeSignIn():location.assign('/sayt/life');
  function page(name,...nodes){
    sequence++;screen=name;
    root.replaceChildren(...nodes.filter(Boolean));
    root.scrollTop=0;window.scrollTo(0,0);
    const heading=root.querySelector('h1,h2');
    if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true})}
  }
  function message(note){
    const value=box('notice',note);
    value.setAttribute('role','status');
    return value;
  }
  const action=(label,fn)=>button('primary',fn,label);
  const plain=(label,fn)=>button('plain',fn,label);
  function pending(title){
    const line=message(title);
    page('busy',box('panel',line));
  }
  function failed(e,retry){
    page('error',box('panel',title('O‘yinni davom ettirish'),message(e.message||'Aloqani tekshiring.'),
      action('Qayta yuklash',retry||open),p?plain('Shaharga qaytish',home):null));
  }
  async function rpc(action,move){
    const initData=online?await auth():'';
    if(action==='load'&&online)return loadLife(initData);
    try{
      const data=await requestLife(initData,action,move);
      if(action==='move'&&online)rememberLife(initData,data);
      return data;
    }catch(error){if(action==='move')loadCache=null;throw error;}
  }
  function sync(data){
    p=data.player;alias=data.alias;code=data.code;
  }
  async function open(){
    pending('Vibe City ochilmoqda…');
    const req=sequence;
    if(online){
      try{
        const data=await rpc('load');
        if(req!==sequence)return;
        sync(data);
      }catch(e){if(req===sequence)failed(e);return}
    }else{
      try{
        const saved=JSON.parse(localStorage.getItem(localKey));
        if(saved&&names[saved.name]&&cities[saved.city]&&professions[saved.job]&&
          Array.isArray(saved.assets)&&Array.isArray(saved.done)&&Array.isArray(saved.known)){
          p=today(saved,dayKey());
        }
      }catch{localError=true}
      if(p)alias=names[p.name];
    }
    if(!p)intro();else home();
  }
  function refreshWorld(done){
    const req=sequence;
    rpc('city').then(data=>{
      if(req!==sequence)return;
      world=data.world;done(null);
    }).catch(e=>{if(req===sequence)done(e)});
  }
  const guestNote=()=>box('guest',detail(localError?'Bu brauzer saqlay olmayapti. O‘yin yopilganda natijalar yo‘qolishi mumkin.':
    'Mehmon o‘yini shu brauzerda qoladi. Bot va saytda bitta qahramon bilan o‘ynash uchun avval profilingizga kiring.'),
    window.VIBE_WEB?plain('Kirish',login):detail('Profil uchun botdan oching.'));
  async function send(move,done){
    if(screen==='busy'||screen==='closed')return;
    const old=p;
    pending('Natija saqlanmoqda…');
    const req=sequence;
    const input={...move,version:p?.version,day:p?.day};
    try{
      if(online){
        const data=await rpc('move',input);
        if(req!==sequence)return;
        sync(data);
      }else{
        p=play(p,input,{day:dayKey(),opponent:move.opponent});
        alias=names[p.name];
        try{localStorage.setItem(localKey,JSON.stringify(p));localError=false}catch{localError=true}
      }
      if(!old||p.trees!==old.trees||p.assets.length!==old.assets.length)world=null;
      done(old);
    }catch(e){if(req===sequence)failed(e)}
  }

  function intro(){
    const config={face:0,name:0,city:0,job:0};
    const cityInput=el('input','input');cityInput.maxLength=32;cityInput.placeholder='Masalan, Toshkent yoki Namangan';cityInput.setAttribute('aria-label','Shahringiz nomi');cityInput.oninput=()=>cityInput.setCustomValidity('');
    const hero=box('poster',scene(),box('posterText',el('h1','wordmark','Vibe ',el('span','','Life')),
      el('p','','Bilimingiz bilan shahar quring.')));
    hero.querySelector('svg')?.setAttribute('preserveAspectRatio','xMidYMid slice');
    const faces=box('faces'),roles=box('jobs');
    function options(target,items,key){
      const choose=i=>{
        config[key]=i;
        items.forEach((item,j)=>item.setAttribute('aria-pressed',String(j===i)));
      };
      items.forEach((b,i)=>{b.onclick=()=>choose(i);target.append(b)});
      choose(0);
    }
    options(faces,Array.from({length:6},(_,i)=>{
      const b=button('face',null,portrait(i));b.setAttribute('aria-label',(i+1)+'-qahramon');return b;
    }),'face');
    options(roles,professions.map(j=>button('job',null,icon(j.icon),j.name)),'job');
    const fields=box('fields',picker('Taxallus',names,0,n=>config.name=n),
      picker('Reyting hududi',cities.map(c=>c[0]),0,n=>config.city=n));
    const customCity=el('label','field','O‘z shahringizning nomi',cityInput);
    const start=button('primary',()=>{let custom;try{custom=normalizeCityName(cityInput.value||cities[config.city][0]);cityInput.setCustomValidity('')}catch(e){cityInput.setCustomValidity(e.message);cityInput.reportValidity();return}send({type:'start',...config,cityName:custom},()=>home('Shaharga xush kelibsiz! Sizda 200 tanga bor.'));},
      'Hayotni boshlash →',coin(200,true));
    const form=box('form',title('Qahramonni tanlang'),faces,fields,customCity,title('Birinchi kasbingiz · '+professions.length+' ta'),roles,
      start,online?detail('Reytingda o‘yin shahri, avatar, taxallus va tajriba ko‘rinadi.'):guestNote(),
      detail('Tangalar faqat o‘yin ichida ishlaydi. Ularni pulga almashtirib bo‘lmaydi.'));
    page('intro',box('setup',hero,form));
  }
  function profile(){
    return box('profile',portrait(p.face),box('text',el('strong','',alias),detail(professions[p.job].name+' · '+level(p.xp)+'-daraja'),
      meter(p.xp%100,100,'Tajriba '+p.xp)),button('wallet',()=>shop(),coin(p.cash),detail('Tanga')));
  }
  function nav(current){
    const items=[['home','city','Shahar',home],['tasks','tasks','Vazifa',missions],['shop','shop','Bozor',shop],
      ['career','hammer','Kasb',career],['rank','rank','Reyting',ranking]];
    return el('nav','nav',...items.map(([id,path,label,callback])=>{
      const b=button('navItem',()=>callback(),icon(path),label);
      if(id===current)b.setAttribute('aria-current','page');
      b.dataset.tab=id;return b;
    }));
  }
  function shell(name,heading,...body){
    page(name,profile(),nav(name),el('h1','heading',heading),...body);
  }
  function renameCity(){
    const input=el('input','input');input.maxLength=32;input.value=cityName(p);input.autocomplete='off';input.oninput=()=>input.setCustomValidity('');
    const save=action('Saqlash',()=>{try{const name=normalizeCityName(input.value);input.setCustomValidity('');send({type:'rename-city',cityName:name},()=>home('Shahar nomi saqlandi.'));}catch(e){input.setCustomValidity(e.message);input.reportValidity();}});
    page('namecity',profile(),box('panel',title('Shahar nomini o‘zgartirish'),detail('Bu nom sizning shaxsiy xaritangizda ko‘rinadi. Mulk va tangalaringiz saqlanadi.'),el('label','field','Shahringiz nomi',input),save,plain('Orqaga',home)));
  }
  function map(){
    const view=box('cityMap');
    const canvas=box('cityCanvas',cityAtlas(p,p.trees));
    const viewport=box('cityViewport',canvas);
    viewport.tabIndex=0;
    viewport.setAttribute('role','region');
    viewport.setAttribute('aria-label','Katta shahar xaritasi. Barmoq bilan suring yoki yo‘nalish tugmalaridan foydalaning.');
    const labels={homes:p.assets.includes('house')?'Uyim':'Uy qurish',center:'Markaz',work:'Ish',park:'Bog‘',culture:'Ilm va sport',transport:'Transport'};
    const actions={homes:()=>p.assets.includes('house')?collection():confirmBuy(market[0]),center:collection,work:missions,park,culture:shop,transport:shop};
    for(const district of cityDistricts){
      const pin=button('pin',actions[district.id],icon(district.icon),labels[district.id]);
      pin.style.left=district.x+'%';pin.style.top=district.y+'%';canvas.append(pin);
    }
    let zoom=0,selected='';
    const zoomLabel=el('span','mapZoomLabel','100%');
    viewport.dataset.overview='true';canvas.style.width='100%';
    const width=()=>Math.max(1,viewport.clientWidth);
    const scaleWidth=()=>zoom===0?width():Math.max(width(),Math.round(width()*zoom));
    function setZoom(value,center=null){
      const original=canvas.offsetWidth||scaleWidth();
      const xx=center?center.x/100:(viewport.scrollLeft+width()/2)/original;
      const yy=center?center.y/100:(viewport.scrollTop+viewport.clientHeight/2)/(canvas.offsetHeight||original*1020/1440);
      zoom=value;viewport.dataset.overview=String(zoom===0);canvas.style.width=zoom===0?'100%':Math.round(zoom*100)+'%';
      zoomLabel.textContent=zoom===0?'100%':Math.round(zoom*100)+'%';
      viewport.scrollLeft=xx*canvas.offsetWidth-width()/2;
      viewport.scrollTop=yy*canvas.offsetHeight-viewport.clientHeight/2;
    }
    const districts=box('districtTabs');
    function choose(d){
      selected=d.id;
      for(const b of districts.children)b.setAttribute('aria-pressed',String(b.dataset.district===selected));
      setZoom(zoom===0?2:Math.max(zoom,1.5),d);
    }
    for(const d of cityDistricts){
      const b=button('district',()=>choose(d),icon(d.icon),d.name);b.dataset.district=d.id;
      b.setAttribute('aria-pressed',String(d.id===selected));districts.append(b);
    }
    const overview=button('mapControl',()=>{selected='';for(const b of districts.children)b.setAttribute('aria-pressed','false');setZoom(0)},'Butun shahar');
    const closer=button('mapControl',()=>setZoom(zoom===0?1.25:Math.min(3,zoom+.25)),'+');
    closer.setAttribute('aria-label','Xaritani yaqinlashtirish');
    const farther=button('mapControl',()=>setZoom(zoom<=1.25?0:zoom-.25),'−');
    farther.setAttribute('aria-label','Xaritani uzoqlashtirish');
    const header=box('mapHeading',box('text',el('strong','',cityName(p)),detail(alias+' shahri · '+p.assets.length+' ta mulk · '+p.trees+' ta ko‘chat')),button('renameCity',renameCity,'Nomini o‘zgartirish'),el('span','liveBadge','● Jonli'));
    view.append(header,viewport,box('mapControls',overview,farther,zoomLabel,closer),districts,detail('Xaritani barmoq bilan suring. Binolar ustidagi tugmalarni bosib hududga kiring.'));
    requestAnimationFrame(()=>{if(view.isConnected)setZoom(0);});
    return view;
  }
  function home(info=''){
    if(!online)p=today(p,dayKey());
    const daily=tasks(p),solo=dailySolo(p);
    const active=solo.find(t=>!p.done.includes(t.id))||daily.find(t=>!p.done.includes(t.id));
    const buy=!p.assets.includes('house')&&p.cash>=500;
    const next=bonusReady(p)?button('primary',claimDaily,'Kunlik mukofot',coin(dailyBonus.reward,true)):buy?button('primary',()=>confirmBuy(market[0]),'Uy sotib olish',coin(500)):
      active?button('primary',()=>begin(active),active.title+' →',coin(active.reward,true)):
      action('Kasblarni ko‘rish →',career);
    const heading=bonusReady(p)?'Kunlik mukofotingiz tayyor!':buy?'Birinchi uyingizga tanga yetadi!':!p.assets.includes('house')?
      'Uy olish uchun '+fmt(500-p.cash)+' tanga kerak':active?'Bugungi vazifalar':'Bugungi mashqlar tugadi';
    const treeTotal=p.trees;
    const view=map();
    const card=box('focus',box('row',el('h2','',heading),el('b','count',solo.filter(t=>p.done.includes(t.id)).length+' / '+solo.length)),next);
    const garden=button('line',park,pill('tree'),text('Shahrim bog‘lari',project(treeTotal).title+' · '+treeTotal+' ta ko‘chat'),'›');
    const main=box('main',view,box('side',card,garden,button('line',()=>begin(daily.find(t=>t.id==='duel')),pill('duel'),
      text('Do‘st bilan bahs',p.rival!==undefined?resultText(p.duel,p.rival):'5 savol · 1 000 tanga'),'›'),
      button('line',collection,pill('rank'),text('Mening mulklarim va yutuqlarim',p.assets.length+' ta mulk · '+achievements(p).filter(a=>a.count>=a.goal).length+' ta nishon'),'›')));
    page('home',profile(),info?message(info):null,main,nav('home'),
      box('hint',detail(cityName(p)+' · '+p.xp+' tajriba · Tangalar faqat o‘yin uchun.')),
      !online?guestNote():null);
    // Defer the full world scan until players actually open the garden or leaderboard.
  }
  function claimDaily(){
    if(!bonusReady(p))return missions();
    send({type:'daily-bonus'},old=>reward({title:'Kunlik mukofot'},old));
  }
  function collection(){
    const list=achievements(p).map(a=>box('line',pill(a.icon),box('text',el('strong','',a.title),detail(a.description+' · '+Math.min(a.count,a.goal)+' / '+a.goal),meter(Math.min(a.count,a.goal),a.goal,a.title)),a.count>=a.goal?icon('check'):'🔒'));
    const assets=market.filter(item=>p.assets.includes(item.id)).map(item=>box('line',pill(item.icon),text(item.name,'+ '+fmt(item.boost)+' tanga / ish'),icon('check')));
    shell('collection','Mulklar va yutuqlar',detail(p.assets.length+' / '+market.length+' ta mulk · '+level(p.xp)+'-daraja'),
      assets.length?wrap(assets):message('Hali mulk yo‘q. Bozordan xarid qiling.'),action('Bozorni ochish',shop),title('Yutuqlar'),wrap(list));
  }
  function missions(){
    const cards=tasks(p).map(t=>{
      const done=p.done.includes(t.id);
      const pending=t.id==='duel'&&p.rival===undefined&&done;
      const b=button('line',()=>begin(t),pill(t.icon),text(t.title,pending?'Natijani solishtirish':t.desc),
        done&&!pending?icon('check'):coin(t.reward,true));
      b.dataset.task=t.id;
      if(done&&!pending&&t.id!=='duel')b.disabled=true;
      return b;
    });
    const solo=dailySolo(p),done=solo.filter(t=>p.done.includes(t.id)).length;
    const bonus=button('line',claimDaily,pill('star'),text('Kunlik bonus',p.done.includes('daily-bonus')?'Mukofot olindi':done===solo.length&&!bonusReady(p)?'Har bir testda kamida 1 ta to‘g‘ri javob kerak':done+' / '+solo.length+' ta mustaqil vazifa'),p.done.includes('daily-bonus')?icon('check'):coin(dailyBonus.reward,true));
    bonus.disabled=!bonusReady(p);
    shell('tasks','Kunlik vazifalar',box('focus',title('Kunlik mukofot'),meter(done,solo.length,'Kunlik vazifa'),bonus),wrap(cards),detail('Har bir mukofot kuniga bir marta beriladi. Vazifalar Moskva vaqti bilan 00:00 da yangilanadi.'));
  }
  function career(){
    const list=professions.map((j,i)=>{
      const is=p.job===i,learned=p.known.includes(i),tried=p.done.includes('job'+i);
      const b=button('line',()=>learned?send({type:'job',job:i},()=>home('Yangi ish joyingiz tayyor.')):begin(lesson(i)),
        pill(j.icon),text(j.name,is?'Hozirgi kasbingiz':learned?'Shu kasbda ishlash':tried?'Ertaga qayta urinib ko‘ring':'5 savoldan kamida 4 tasi to‘g‘ri bo‘lsa ochiladi'),
        is?icon('check'):learned?'→':coin(5000,true));
      b.disabled=is||(!learned&&tried);b.dataset.job=i;return b;
    });
    shell('career','Kasblar',wrap(list),detail('Yangi kasb uchun 5 ta savoldan kamida 4 tasi to‘g‘ri bo‘lishi kerak. Sinov kuniga bir marta.'));
  }
  function shop(){
    const list=market.map(item=>{
      const owned=p.assets.includes(item.id);
      const needJob=item.job!=null&&!p.known.includes(item.job);
      const needItem=item.needs&&!p.assets.includes(item.needs);
      const desc=needJob?professions[item.job].name+' kasbini o‘rganing':needItem?'Avval '+market.find(x=>x.id===item.needs).name+' oling':
        'Har buyurtmaga +'+fmt(item.boost)+' tanga';
      const b=button('line',()=>needJob?career():confirmBuy(item),pill(item.icon),text(item.name,desc),
        owned?icon('check'):needJob||needItem?icon('lock'):coin(item.price));
      b.disabled=owned||Boolean(needItem);b.dataset.item=item.id;return b;
    });
    shell('shop','Shahar bozori',detail('Ish buyurtmasi uchun hozirgi qo‘shimcha daromad +'+fmt(boost(p))+' tanga.'),
      wrap(list),detail('Xaridlar faqat o‘yin tangalari bilan amalga oshiriladi.'));
  }
  function confirmBuy(item){
    const missing=item.price-p.cash;
    page('confirm',profile(),box('panel',pill(item.icon),title(item.name),
      box('row','Narxi',coin(item.price)),box('row','Har buyurtmaga',coin(item.boost,true)),
      missing>0?message('Yana '+fmt(missing)+' tanga kerak.'):detail('Xariddan keyin '+fmt(p.cash-item.price)+' tanga qoladi.'),
      missing>0?action('Vazifalarni bajarish',missions):action('Sotib olish',()=>send({type:'buy',id:item.id},
        ()=>home(item.name+' sotib olindi. Har buyurtmaga yana '+item.boost+' tanga olasiz.'))),plain('Bozorga qaytish',shop)));
  }
function reward(task,old){
    const money=p.cash-old.cash,score=p.scores?.[task.id];
    const failedTraining=task.id?.startsWith('job')&&score&&!p.known.includes(Number(task.id.slice(3)));
    page('reward',profile(),box('panel',pill('check'),title(task.title+' · Yakunlandi'),
      score?box('row','To‘g‘ri javoblar',el('b','count',score.hits+' / '+score.total)):null,
      failedTraining?message('Kasbni ochish uchun kamida 4 ta to‘g‘ri javob kerak. Ertaga qayta urinib ko‘ring.'):null,
      box('row','Mukofot',coin(money,true)),box('row','Tajriba','+'+(p.xp-old.xp)),
      p.trees>old.trees?message('Shahar bog‘iga bitta ko‘chat qo‘shildi.'):null,
      !p.assets.includes('house')&&p.cash>=500?action('Uy sotib olish',()=>confirmBuy(market[0])):action('Vazifalar',missions),
      plain('Shaharga qaytish',home)));
  }
  async function story(task,ai=false){
    let event=eventOf(p.day);
    if(ai){
      pending('AI voqeasi tayyorlanmoqda…');const req=sequence;
      try{event=(await rpc('story')).event}catch{}
      if(req!==sequence)return;
    }
    const buttons=[event.a,event.b].map((label,pick)=>button('line',()=>send({type:'finish',id:'story',pick},
      old=>reward(task,old)),pill(pick?'tree':'star'),text(label,pick?'+20 tajriba va 1 ko‘chat':'+10 tajriba'),coin(pick?100:200,true)));
    page('story',profile(),box('panel',detail(event.ai?'Kun voqeasi · AI':'Kun voqeasi'),title(event.text),
      detail('Bugun nima qilasiz?'),...buttons,!ai?plain('AI voqeasini ko‘rish',()=>story(task,true)):null,plain('Vazifalarga qaytish',missions)));
  }
  function begin(task){
    if(!online&&p.day!==dayKey())return open();
    if(!task)return missions();
    if(task.id!=='duel'&&p.done.includes(task.id))return missions();
    if(task.id==='story')return story(task);
    if(task.id==='duel'&&p.duel!==undefined)return duel();
    quiz(task);
  }
  function quiz(task,second=false){
    const id=task.id,questions=challenges(p,id),training=id.startsWith('job'),match=id==='duel';
    const progressKey='vibe.life.quiz.'+scope+'.'+id+'.'+quizVersion+(id==='work'?p.job:'')+(second?'.2':'');
    if(!questions.length){failed(Error('Topshiriqni ochib bo‘lmadi.'),training?career:missions);return}
    let answers=[];
    try{
      const data=JSON.parse(localStorage.getItem(progressKey));
      if(data?.day===p.day&&Array.isArray(data.answers)&&data.answers.length<=questions.length&&
        data.answers.every(n=>Number.isInteger(n)&&n>=0&&n<3))answers=data.answers;
    }catch{}
    function finish(){
      const move=second?{type:'compare',opponent:answers.reduce((v,a,j)=>v+Number(a===questions[j].correct),0)}:
        {type:'finish',id,answers,quizVersion};
      send(move,old=>{
        try{localStorage.removeItem(progressKey)}catch{}
        if(match)duel();else reward(task,old);
      });
    }
    function next(){
      if(answers.length===questions.length)return finish();
      const i=answers.length,q=questions[i];
      const choices=box('stack');
      const feedback=box('feedback');
      const leave=second?duel:training?career:missions;
      const more=i+1<questions.length;
      const label=second?'Ikkinchi o‘yinchi':task.title;
      const panel=box('panel',box('row',el('strong','',label),el('b','count',(i+1)+' / '+questions.length)),
        meter(i+1,questions.length,'Savollar'),detail('Murakkab daraja · faqat birinchi javob hisoblanadi.'),
        q.passage?el('p','passage',q.passage):null,title(q.prompt),choices,feedback,plain('Orqaga',leave));
      function select(n){
        if(answers.length!==i)return;
        const correct=q.correct===n;
        // First selection is final, even if the player leaves or reloads before advancing.
        answers.push(n);
        try{localStorage.setItem(progressKey,JSON.stringify({day:p.day,answers}))}catch{}
        Array.from(choices.children).forEach((el,k)=>{
          el.disabled=true;
          if(k===n)el.dataset.mark=correct?'right':'wrong';
        });
        const note=message(el('strong','',correct?'To‘g‘ri!':'Noto‘g‘ri.'));
        note.dataset.good=String(correct);
        const current=sequence;let advanced=false;
        const advance=()=>{if(advanced||current!==sequence)return;advanced=true;more?next():finish()};
        const btn=action(more?'Keyingi savol →':'Natijani ko‘rish',advance);
        feedback.append(note,btn);
        btn.scrollIntoView({block:'nearest'});
        if(!correct)setTimeout(advance,1000);
      }
      q.choices.forEach((value,index)=>{
        const answer=button('answer',()=>select(index),el('span','letter','ABC'[index]),String(value));
        answer.dataset.answer=index;choices.append(answer);
      });
      page(second?'second':training?'train':'quiz',panel);
    }
    next();
  }
  function duel(){
    const compared=p.rival!==undefined;
    const body=[pill('duel'),title(compared?resultText(p.duel,p.rival):'Do‘st bilan bahs'),
      box('row','Sizning natijangiz',el('b','',p.duel+' / 5'))];
    if(compared)body.push(box('row','Do‘stingiz',el('b','',p.rival+' / 5')),box('row','Bahs mukofoti',coin(1000,true)));
    if(online){
      const own=el('code','code',code);
      const copy=plain('Nusxalash',async()=>{
        try{await navigator.clipboard.writeText(code);copy.textContent='Nusxalandi!'}
        catch{copy.textContent='Kodni bosib ushlab nusxalang'}
      });
      body.push(detail('Natija kodingizni do‘stingizga bering. U ham bugun 5 savolni yechib, sizning kodingizni kiritishi mumkin.'),
        box('row',own,copy));
      if(!compared){
        const input=el('input','input');
        input.maxLength=10;input.autocomplete='off';input.spellcheck=false;input.placeholder='Do‘stingizning kodi';
        input.setAttribute('aria-label','Do‘stingizning kodi');
        const submit=action('Solishtirish',()=>send({type:'compare',code:input.value.trim().toUpperCase()},duel));
        input.oninput=()=>{submit.disabled=!/^[a-f0-9]{10}$/i.test(input.value.trim())};input.oninput();
        body.push(input,detail('Har biringiz boshqa o‘yinchining kodini kiritib, kuniga bir marta 1 000 tanga olasiz.'),submit);
      }
    }else if(!compared){
      body.push(detail('Telefonni do‘stingizga bering. U ham shu 5 savolga javob bergach, natijalar solishtiriladi.'),
        action('Ikkinchi o‘yinchi boshlaydi',()=>quiz(tasks(p)[5],true)));
    }
    page('duel',profile(),box('panel',...body,plain('Shaharga qaytish',home)));
  }
  function park(selected='mahalla'){
    if(typeof selected!=='string')selected='mahalla';
    const garden=gardens.find(g=>g.id===selected)||gardens[0];
    const counts=gardenCounts(p),mine=counts[garden.id],global=world?.gardens?.[garden.id];
    const trees=mine,plan=project(trees),planted=p.done.includes(gardenDone(garden.id)),unlocked=p.xp>=garden.xp;
    const tabs=box('gardenTabs',...gardens.map(g=>{
      const b=button('tab',()=>park(g.id),icon(g.icon),g.title);
      b.setAttribute('aria-pressed',String(g.id===garden.id));b.dataset.garden=g.id;return b;
    }));
    const total=el('b','',trees+' / '+plan.goal),caption=el('span','','Ko‘chatlaringiz');
    const progress=meter(plan.count,plan.size,'Bog‘ rivoji');
    const detailLine=detail('Keyingi bosqichga '+(plan.goal-trees)+' ta ko‘chat qoldi.');
    const visual=box('map',gardenScene(garden.id,trees,p));visual.dataset.garden=garden.id;
    const messageLine=detail(online&&Number.isFinite(global)?'Barcha o‘yinchilarning umumiy natijasi: '+global+' ta ko‘chat.':garden.description);
    const grow=action(!unlocked?garden.xp+' tajribada ochiladi':planted?'Bugun bu bog‘da ko‘chat ekdingiz':'Ko‘chat ekish · +10 tajriba',
      ()=>send({type:'plant',garden:garden.id},()=>park(garden.id)));
    grow.disabled=!unlocked||planted;
    page('park',title(cityName(p)+' bog‘lari'),tabs,box('panel',visual,title(garden.title),detail(garden.description),
      box('row',caption,total),progress,detailLine,messageLine,grow,plain('Shaharga qaytish',home)));
    if(online&&!world)refreshWorld(error=>{
      if(error){messageLine.textContent='Umumiy natijani hozir olib bo‘lmadi.';return}
      const count=world.gardens?.[garden.id]??mine;messageLine.textContent='Barcha o‘yinchilarning umumiy natijasi: '+count+' ta ko‘chat.';
    });
  }
  function ranking(){
    shell('rank','Shahar reytingi',message('Natijalar yuklanmoqda…'));
    refreshWorld(error=>{
      if(error)return shell('rank','Shahar reytingi',message(error.message),action('Yana urinish',ranking));
      function render(key){
        const list=world[key];
        const tabs=box('tabs');
        const groups=online?[['all','Hamma'],['city',cities[p.city][0]],['country',cities[p.city][1]]]:[['all','Hamma']];
        for(const [id,label] of groups){
          const tab=button('tab',()=>render(id),label);
          tab.setAttribute('aria-pressed',String(id===key));tabs.append(tab);
        }
        const rows=list.top.map(r=>{
          const row=box('line',el('b','place',String(r.place)),portrait(r.face),
            text(r.alias,cities[r.city][0]),el('b','points',fmt(r.xp)));
          if(r.mine)row.dataset.mine='true';
          return row;
        });
        shell('rank','Shahar reytingi',tabs,
          detail(list.count+' ta o‘yinchi · Tajriba bo‘yicha eng yaxshi 10 ta natija'),
          list.mine?message('Siz '+list.mine+'-o‘rindasiz. Tajribangiz — '+fmt(p.xp)+'.'):null,
          rows.length?wrap(rows):message('Hali hech kim reytingga kirmagan.'),!online?guestNote():null);
      }
      render('all');
    });
  }
  function back(){
    if(screen==='busy')return true;
    if(!p||['home','intro','closed'].includes(screen))return false;
    const previous={train:career,quiz:missions,story:missions,confirm:shop,second:duel};
    (previous[screen]||home)();
    return true;
  }
  return {open,back,leave(){sequence++;screen='closed';root.replaceChildren()}};
}

