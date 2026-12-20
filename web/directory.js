import {services,categories} from './catalog.js';
const $=id=>document.getElementById(id);
const mark='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v16L12 17l-6.5 4Z"/></svg>';

// The menu uses real links on the website, and in-app controls in Telegram.
// Only the website owns location.hash. Telegram keeps its launch parameters.
export function mountDirectory({userId,makeControl,shortcuts,reset,onView,afterDraw}){
  const months=['yanvar','fevral','mart','aprel','may','iyun','iyul','avgust','sentabr','oktabr','noyabr','dekabr'];
  const days=['Yakshanba','Dushanba','Seshanba','Chorshanba','Payshanba','Juma','Shanba'];
  const date=new Date();
  $('wToday').textContent=days[date.getDay()]+', '+date.getDate()+' '+months[date.getMonth()];
  const grid=$('wGrid'),search=$('wQuery'),tabs=$('wTabs');
  const storage='vibe.saved.'+(userId||'guest');
  let saved=new Set(),category=categories[0],onlySaved=false;
  try{saved=new Set(JSON.parse(localStorage.getItem(storage)||'[]'))}catch{}
  const norm=s=>s.toLowerCase().replace(/['‘’ʻʼ\x60]/g,'').trim();
  const keywords={ai:'deepseek gpt chatgpt sun’iy intellekt',videos:'kino film kinozal',music:'musiqa muzika qo‘shiq mp3',tv:'televizor televizion sport online tv',talaba:'universitet o‘qish mustaqil ish kurs test slayd',translator:'tarjima til',suhbat:'chat ovoz',call:'aloqa telefon',nearby:'masjid oshxona xarita',namoz:'azon masjid',books:'kitob o‘qish badiiy',stories:'story istorya',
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
  function draw(){
    const term=norm(search.value);
    grid.replaceChildren();
    $('wClear').hidden=!term;
    $('wTitle').textContent=onlySaved?'Saqlangan':term?'Qidiruv natijalari':'Xizmatlar';
    Array.from(tabs.children).forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.category===category)));
    const filtered=services.filter(([key,title,desc,section])=>{
      const text=norm([title,desc,section,keywords[key]].join(' '));
      return (!onlySaved||saved.has(key))&&(category===categories[0]||category===section)&&term.split(/\s+/).every(t=>text.includes(t));
    });
    for(const [key,title,desc,,hue,auth] of filtered){
      const card=document.createElement('article');
      card.className='w-card w-'+hue;
      const link=makeControl(key,auth);
      link.classList.add('w-open');
      link.dataset.service=key;
      link.innerHTML='<span class="w-pic"><svg aria-hidden="true" viewBox="0 0 40 40"><use href="/web/symbols.svg#'+key+'"/></svg></span><b>'+title+'</b><small>'+desc+'</small>';
      const pin=document.createElement('button');pin.type='button';pin.className='w-pin';pin.innerHTML=mark;
      markSaved(pin,key,title);
      pin.onclick=()=>{
        if(saved.has(key))saved.delete(key);else saved.add(key);
        try{localStorage.setItem(storage,JSON.stringify([...saved]))}catch{}
        if(onlySaved)draw();else markSaved(pin,key,title);
      };
      card.append(link,pin);grid.append(card);
    }
    const empty=$('wEmpty');
    empty.hidden=!!filtered.length;
    empty.querySelector('h3').textContent=onlySaved&&!saved.size?'Hali xizmat saqlanmadi':'Xizmat topilmadi';
    empty.querySelector('p').textContent=onlySaved&&!saved.size?'Kerakli xizmatdagi xatcho‘p belgisini bosing.':'Boshqa so‘z yoki toifani tanlang.';
    afterDraw?.();
  }
  function navigate(view='',scroll=true){
    onlySaved=view==='#saqlangan';
    onView(view);
    search.value='';category=categories[0];tabs.scrollLeft=0;draw();
    if(!scroll)return;
    if(view==='#xizmatlar'||onlySaved)$('xizmatlar').scrollIntoView();
    else window.scrollTo(0,0);
  }
  $('wReset').onclick=()=>{if(onlySaved)reset();else navigate()};
  $('wClear').onclick=()=>{search.value='';draw();search.focus()};
  search.addEventListener('input',draw);
  $('wSearch').onsubmit=e=>{
    e.preventDefault();
    if(grid.children.length===1)grid.querySelector('.w-open').click();
    else{search.blur();$('xizmatlar').scrollIntoView({behavior:'smooth'})}
  };
  document.addEventListener('keydown',e=>{
    if(!shortcuts()||e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.key==='/'&&document.activeElement!==search){e.preventDefault();search.focus()}
    if(e.key==='Escape'&&document.activeElement===search){search.value='';search.blur();draw()}
  });
  return navigate;
}
