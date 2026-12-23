import {mountChorvoq} from './chorvoq.js';
import {websiteServices,botServices,categories} from './catalog.js';
import {defaultWebsiteOrder} from './preference-model.js';
const $=id=>document.getElementById(id);
const mark='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v16L12 17l-6.5 4Z"/></svg>';


// Centres of the 24 pictograms in the 1024 × 1536 transparent sprite.
const positions={
  ai:[135,158],talaba:[387,160],tv:[642,155],music:[884,159],
  life:[144,412],videos:[392,406],translator:[634,409],dictionary:[890,414],
  school:[140,659],books:[386,661],weather:[638,648],namoz:[884,657],
  games:[139,900],guide:[391,891],suhbat:[639,892],nearby:[889,892],
  dating:[141,1148],call:[389,1145],usta:[635,1143],rank:[889,1144],
  serials:[137,1400],stories:[388,1398],reels:[635,1396],settings:[887,1394],
};
const order=defaultWebsiteOrder,botOrder=Object.keys(positions);
// The website header owns the settings shortcut. Keep its direct route but never duplicate it in the directory.
const listed=(key,bot=false)=>bot||key!=='settings';

const lookup=new Map(websiteServices.map(service=>[service[0],service]));
const defaults=['ai','talaba','tv','music'];
const labels={invite:'Do‘st taklif qilish',dictionary:'Lug‘at',namoz:'Namoz',call:'Qo‘ng‘iroq',nearby:'Yaqinim',suhbat:'Suhbat',usta:'Usta'};
export function shortcutsFor(keys,bot=false){
  if(Array.isArray(keys)){
    const allowed=new Set((bot?botServices:websiteServices).filter(([k])=>listed(k,bot)).map(s=>s[0])),used=new Set(keys.filter(k=>allowed.has(k)));
    keys=keys.map(k=>{if(allowed.has(k)||!bot&&k!=='settings')return k;const replacement=defaults.find(v=>!used.has(v));used.add(replacement);return replacement});
  }
  return Array.isArray(keys)&&keys.length===4&&new Set(keys).size===4&&keys.every(k=>lookup.has(k))?[...keys]:[...defaults];
}
// The native app uses the very same public website catalog, without downloading executable code.
export function nativeDirectoryManifest(){
  return {schema:1,order:order.filter(k=>listed(k)),quick:[...defaults],categories:[...categories],
    seriesCategories:[['uz','O‘zbek seriallari'],['tr','Turk seriallari'],['ru','Rus seriallari']],
    services:websiteServices.filter(([k])=>listed(k)).map(([key,title,desc,category,accent,auth])=>({key,title,label:labels[key]||title,desc,category,accent,requiresLogin:!!auth,position:positions[key]||null}))};
}
function picture(key){
  const [x,y]=positions[key]||[];
  if(key==='ads')return '<span class="w-pic" aria-hidden="true">📣</span>';
  if(key==='support')return '<span class="w-pic" aria-hidden="true">💬</span>';
  if(!x)return '<span class="w-pic"><svg viewBox="0 0 40 40"><use href="/web/symbols.svg#'+key+'"/></svg></span>';
  const position=(x-117)*100/(1024-234)+'% '+(y-117)*100/(1536-234)+'%';
  return '<span class="w-pic" aria-hidden="true"><i style="background-position:'+position+'"></i></span>';
}
// The public catalog can be painted in the initial response while the
// application modules and account checks load. No account data or actions.
export function directoryPreview(template){
  const card=(key,quick)=>{
    const [,title,,,hue]=lookup.get(key);
    return '<article class="'+(quick?'w-fast':'w-card')+' w-'+hue+'"><span class="w-open">'+picture(key)+'<b>'+(labels[key]||title)+'</b></span>'+(quick?'':'<span class="w-pin">'+mark+'</span>')+'</article>';
  };
  return template.replace('<main class="w-wrap">','<main class="w-wrap" inert><section id="wHomeStories" aria-label="Hikoyalar"><div class="w-home-story-fallback"><a class="story-bubble" href="/sayt/stories?compose=1"><span class="story-my-wrap"><span class="story-ring"><span class="story-initial">+</span></span></span><small>Mening hikoyam</small></a><a class="w-story-more" href="/sayt/stories">Hikoyalar ›</a></div></section>')
    .replace('<h1>Bugun nima <em>qilamiz?</em></h1>','<h1>Hammasi <em>bir joyda!</em></h1>')
    .replace('class="w-hero" id="wHero"','class="w-hero w-no-search" id="wHero"')
    .replace(/<form class="w-search"[^>]*>[\s\S]*?<\/form>/,'')
    .replace('id="wShortcuts"></div>','id="wShortcuts">'+defaults.map(k=>card(k,true)).join('')+'</div>')
    .replace('id="wGrid" aria-live="polite"></div>','id="wGrid" aria-live="polite">'+order.filter(k=>listed(k)&&!defaults.includes(k)).map(k=>card(k,false)).join('')+'</div>');
}
function button(label){
  const b=document.createElement('button');
  b.type='button';
  b.textContent=label;
  return b;
}
function mountEditor(ordered,getQuick,apply){
  const dialog=$('wEditDialog'),slots=$('wSlots'),options=$('wOptions');
  let draft,index=0;
  function refresh(){
    slots.replaceChildren();
    draft.forEach((key,i)=>{
      const [,title,,,hue]=lookup.get(key);
      const slot=button('');
      slot.className='w-'+hue;
      slot.innerHTML=picture(key)+'<b>'+(labels[key]||title)+'</b>';
      slot.setAttribute('aria-pressed',String(i===index));
      slot.onclick=()=>{index=i;refresh();slots.children[i].focus({preventScroll:true})};
      slots.append(slot);
    });
    for(const choice of options.children){
      const slot=draft.indexOf(choice.dataset.key);
      choice.lastChild.textContent=slot<0?'':slot+1;
      choice.setAttribute('aria-pressed',String(slot===index));
    }
  }
  for(const [key,title,,,hue] of ordered){
    const option=button('');
    option.dataset.key=key;
    option.className='w-'+hue;
    option.innerHTML=picture(key)+'<span>'+title+'</span><b></b>';
    option.onclick=()=>{
      const previous=draft.indexOf(key);
      if(previous>=0)draft[previous]=draft[index];
      draft[index]=key;
      refresh();
    };
    options.append(option);
  }
  $('wEdit').onclick=()=>{
    draft=[...getQuick()];index=0;refresh();
    dialog.showModal();options.scrollTop=0;
  };
  $('wApply').onclick=()=>{apply(draft);dialog.close()};
  $('wDefaults').onclick=()=>{draft=[...defaults];index=0;refresh()};
}
// The menu uses real links on the website, and in-app controls in Telegram.
// Only the website owns location.hash. Telegram keeps its launch parameters.
export function mountDirectory({userId,bot=false,makeControl,shortcuts,reset,onView,afterDraw}){

  const catalogOrder=bot?botOrder:order;
  const ordered=[...(bot?botServices:websiteServices)].filter(([k])=>listed(k,bot)).sort((a,b)=>catalogOrder.indexOf(a[0])-catalogOrder.indexOf(b[0]));
  mountChorvoq($('wHero'),$('wToday'),$('wScene'),$('wTimeDialog'));
  const storageKey='vibe.quick.'+(userId||'guest');
  let quick=shortcutsFor();
  try{quick=shortcutsFor(JSON.parse(localStorage.getItem(storageKey)),bot)}catch{}
  mountEditor(ordered,()=>quick,draft=>{
    quick=shortcutsFor(draft,bot);
    try{localStorage.setItem(storageKey,JSON.stringify(quick))}catch{}
    draw();
  });
  for(const picker of [$('wEditDialog'),$('wTimeDialog')]){
    picker.querySelector('.w-close').onclick=()=>picker.close();
    picker.onclick=event=>{
      if(event.target!==picker)return;
      const r=picker.getBoundingClientRect();
      if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)picker.close();
    };
  }
  const quickGrid=$('wShortcuts');
  const grid=$('wGrid'),search=$('wQuery'),tabs=$('wTabs');
  const storage='vibe.saved.'+(userId||'guest');
  let saved=new Set(),category=categories[0],onlySaved=false;
  try{saved=new Set(JSON.parse(localStorage.getItem(storage)||'[]'))}catch{}
  const norm=s=>s.toLowerCase().replace(/['‘’ʻʼ\x60]/g,'').trim();
  const keywords={ai:'deepseek gpt chatgpt sun’iy intellekt',videos:'kino film kinozal',music:'musiqa muzika qo‘shiq mp3',tv:'televizor televizion sport online tv',talaba:'universitet o‘qish mustaqil ish kurs test slayd',translator:'tarjima til',suhbat:'chat ovoz',call:'aloqa telefon chat sms xabar video audio suhbat vibe id',nearby:'masjid oshxona xarita',namoz:'azon masjid',books:'kitob o‘qish badiiy',stories:'story istorya',
    dictionary:'ingliz tili english definition definitions dictionary vocabulary word meaning talaffuz so‘zlar iboralar ta’rif misollar tarjima o‘zbekcha inglizcha',
    life:'vibe city hayot shahar uy mashina biznes o‘yin kasb tanga bilim bahsi',
    guide:'yordamchi id karta pasport konsullik rossiya moskva migratsiya patent snils inn o‘zbekiston haydovchi guvohnoma nikoh tug‘ilganlik nafaqa pensiya soliq jarima my.gov.uz',
    school:'o‘quvchi savol test maktab matematika rus ingliz ona tili fizika kimyo biologiya geografiya tarix mashq reyting'};
  for(const name of categories){
    const button=document.createElement('button');button.textContent=name;button.dataset.category=name;button.type='button';
    button.onclick=()=>{category=name;draw()};tabs.append(button);
  }
  function markSaved(button,key,title){
    const on=saved.has(key);
    button.setAttribute('aria-pressed',String(on));
    button.setAttribute('aria-label',title+(on?'ni saqlanganlardan olib tashlash':'ni saqlash'));
    button.title=on?'Saqlanganlardan olib tashlash':'Saqlash';
  }

  function control([key,title,desc,,hue,auth],isQuick=false){
    const link=makeControl(key,auth);
    link.classList.add('w-open');
    link.dataset.service=key;
    link.title=title+' · '+desc;
    link.setAttribute('aria-label',title);
    link.innerHTML=picture(key)+'<b>'+(labels[key]||title)+'</b>';
    const card=document.createElement('article');
    card.className=(isQuick?'w-fast':'w-card')+' w-'+hue;
    card.append(link);
    if(isQuick)return card;
    const pin=document.createElement('button');pin.type='button';pin.className='w-pin';pin.innerHTML=mark;
    markSaved(pin,key,title);
    pin.onclick=()=>{
      if(saved.has(key))saved.delete(key);else saved.add(key);
      try{localStorage.setItem(storage,JSON.stringify([...saved]))}catch{}
      if(onlySaved)draw();else markSaved(pin,key,title);
    };

    card.append(pin);return card;
  }
  function draw(){
    const term=norm(search?.value||'');
    grid.replaceChildren();
    if(search)$('wClear').hidden=!term;
    $('wTitle').textContent=onlySaved?'Saqlangan':term?'Qidiruv natijalari':'Xizmatlar';
    Array.from(tabs.children).forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.category===category)));

    // A native Telegram button must belong to exactly one list at a time.
    const all=!term&&!onlySaved&&category===categories[0];
    $('wQuick').hidden=!all;
    quickGrid.replaceChildren();
    if(all)for(const key of quick)quickGrid.append(control(lookup.get(key),true));
    const filtered=ordered.filter(([key,title,desc,section])=>{
      if(all&&quick.includes(key))return false;
      const text=norm([title,labels[key],desc,section,keywords[key]].join(' '));
      return (!onlySaved||saved.has(key))&&(category===categories[0]||category===section)&&term.split(/\s+/).every(t=>text.includes(t));
    });
    for(const item of filtered)grid.append(control(item));
    const empty=$('wEmpty');
    empty.hidden=!!filtered.length;
    const noSaved=onlySaved&&!ordered.some(([id])=>saved.has(id));
    empty.querySelector('h3').textContent=noSaved?'Hali xizmat saqlanmadi':'Xizmat topilmadi';
    empty.querySelector('p').textContent=noSaved?'Kerakli xizmatdagi xatcho‘p belgisini bosing.':search?'Boshqa so‘z yoki toifani tanlang.':'Boshqa toifani tanlang.';
    afterDraw?.();
  }
  function navigate(view='',scroll=true){
    onlySaved=view==='#saqlangan';
    onView(view);
    if(search)search.value='';category=categories[0];tabs.scrollLeft=0;draw();
    if(!scroll)return;
    if(view==='#xizmatlar'||onlySaved)$('xizmatlar').scrollIntoView();
    else window.scrollTo(0,0);
  }
  $('wReset').onclick=()=>{if(onlySaved)reset();else navigate()};
  if(search){
    $('wClear').onclick=()=>{search.value='';draw();search.focus()};
    search.addEventListener('input',draw);
    $('wSearch').onsubmit=e=>{
      e.preventDefault();
      if(grid.children.length===1)grid.querySelector('.w-open').click();
      else{search.blur();$('xizmatlar').scrollIntoView({behavior:'smooth'})}
    };
    document.addEventListener('keydown',e=>{
      if(document.querySelector(".w-picker[open]")||!shortcuts()||e.altKey||e.ctrlKey||e.metaKey)return;
      if(e.key==='/'&&document.activeElement!==search){e.preventDefault();search.focus()}
      if(e.key==='Escape'&&document.activeElement===search){search.value='';search.blur();draw()}
    });
  }
  navigate.refreshPreferences=()=>{
    try{quick=shortcutsFor(JSON.parse(localStorage.getItem(storageKey)),bot)}catch{}
    try{saved=new Set(JSON.parse(localStorage.getItem(storage)||'[]'))}catch{}
    draw();
  };
  return navigate;
}
