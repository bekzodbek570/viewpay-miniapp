import {services,categories} from './catalog.js';
const $=id=>document.getElementById(id);
const {id}=window.VIBE_WEB;
let account=window.VIBE_WEB.account, signed=account?.initDataUnsafe.user;
const login=$('wAuth');
fetch('/api/public-bot').then(r=>r.ok?r.json():null).then(bot=>{
  if(!/^[a-zA-Z0-9_]{5,32}$/.test(bot?.username||''))return;
  for(const a of document.querySelectorAll('#webTop a[href^="https://t.me/"],#wAuth .w-telegram')){
    a.href='https://t.me/'+bot.username+(a.classList.contains('w-telegram')?'?start=website':'');
  }
}).catch(()=>{});
const drawer=$('wDrawer');
const mark='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v16L12 17l-6.5 4Z"/></svg>';
let destination='';
async function post(path,data){
  const res=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const body=await res.json().catch(()=>({}));
  if(!res.ok){
    if(body.code==='WEB_SESSION_EXPIRED') location.reload();
    throw new Error(body.error||'Qayta urinib ko‘ring.');
  }
  return body;
}
function toggleMenu(show){
  drawer.hidden=!show;
  $('wBurger').setAttribute('aria-expanded',String(show));
}
$('wBurger').onclick=()=>toggleMenu(drawer.hidden);
document.addEventListener('keydown',e=>{if(e.key==='Escape')toggleMenu(false)});
document.addEventListener('click',e=>{if(!e.target.closest('#wBurger'))toggleMenu(false)});

async function signIn(next=''){
  destination=next;
  $('wStatus').textContent='';
  $('wMe').hidden=!signed;
  $('wIn').hidden=!!signed;
  login.setAttribute('aria-labelledby',signed?'wName':'wAuthTitle');
  login.showModal();
  if(!signed)return;
  $('wName').textContent=[signed.first_name,signed.last_name].filter(Boolean).join(' ')||'Profilim';
  $('wHandle').textContent=signed.username?'@'+signed.username:'Telegram profili';
  try{
    const profile=await post('/api/me',{initData:account.initData});
    $('wMoney').textContent=new Intl.NumberFormat('uz-UZ').format(profile.balance_uzs)+' so‘m';
    $('wAdmin').hidden=!profile.admin;
  }catch(e){$('wMoney').textContent='—';$('wStatus').textContent=e.message}
}
async function signOut(){
  try{
    await post('/api/site/logout',{key:account.initData});
    location.replace('/sayt');
  }catch(e){$('wStatus').textContent=e.message}
}
window.vibeSignIn=signIn;
window.vibeSignOut=signOut;
if(signed)$('wLogin').querySelector('span').textContent=signed.first_name||'Profil';
$('wLogin').onclick=()=>signIn();
$('wLogout').onclick=signOut;
login.querySelector('.w-close').onclick=()=>login.close();
login.onclick=e=>{if(e.target===login){
  const r=login.getBoundingClientRect();
  if(e.clientY<r.top||e.clientY>r.bottom||e.clientX<r.left||e.clientX>r.right)login.close();
}};
$('wLoginForm').onsubmit=async e=>{
  e.preventDefault();
  const code=$('wCode').value.replace(/[\s-]/g,'').trim();
  if(!/^[a-f0-9]{12}$/i.test(code)){
    $('wStatus').textContent='Bot bergan 12 belgili kodni kiriting.';return;
  }
  const b=e.target.querySelector('button');
  b.disabled=true;
  $('wStatus').textContent='Tekshirilmoqda…';
  try{
    const result=await post('/api/site/login',{code});
    $('wCode').value='';
    if(destination)location.assign('/sayt/'+destination);
    else if(['talaba','translator','ai'].includes(id)&&result.account&&window.enterWebProfile){
      account=result.account;signed=account.initDataUnsafe.user;
      $('wLogin').querySelector('span').textContent=signed.first_name||'Profil';
      login.close();b.disabled=false;
      window.enterWebProfile(account);
      window.toast('Profilga kirdingiz. Davom etishingiz mumkin.');
    }else location.reload();
  }catch(error){$('wStatus').textContent=error.message;b.disabled=false}
};
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});

function home(){
  const months=['yanvar','fevral','mart','aprel','may','iyun','iyul','avgust','sentabr','oktabr','noyabr','dekabr'];
  const days=['Yakshanba','Dushanba','Seshanba','Chorshanba','Payshanba','Juma','Shanba'];
  const date=new Date();
  $('wToday').textContent=days[date.getDay()]+', '+date.getDate()+' '+months[date.getMonth()];
  const grid=$('wGrid'),search=$('wQuery'),tabs=$('wTabs');
  const storage='vibe.saved.'+(signed?.id||'guest');
  let saved=new Set(),category=categories[0],onlySaved=false;
  try{saved=new Set(JSON.parse(localStorage.getItem(storage)||'[]'))}catch{}
  const norm=s=>s.toLowerCase().replace(/['‘’ʻʼ\x60]/g,'').trim();
  const keywords={ai:'deepseek gpt chatgpt sun’iy intellekt',videos:'kino film kinozal',music:'musiqa muzika qo‘shiq mp3',tv:'televizor televizion sport online tv',talaba:'universitet o‘qish mustaqil ish kurs test slayd',translator:'tarjima lug‘at til',suhbat:'chat ovoz',call:'aloqa telefon',nearby:'masjid oshxona xarita',namoz:'azon masjid',books:'kitob o‘qish badiiy',stories:'story istorya'};
  for(const name of categories){
    const button=document.createElement('button');button.textContent=name;button.type='button';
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
    Array.from(tabs.children).forEach(b=>b.setAttribute('aria-pressed',String(b.textContent===category)));
    const filtered=services.filter(([key,title,desc,section])=>{
      const text=norm([title,desc,section,keywords[key]].join(' '));
      return (!onlySaved||saved.has(key))&&(category===categories[0]||category===section)&&term.split(/\s+/).every(t=>text.includes(t));
    });
    for(const [key,title,desc,,hue,auth] of filtered){
      const card=document.createElement('article');
      card.className='w-card w-'+hue;
      const link=document.createElement('a');
      link.href='/sayt/'+key;
      link.dataset.service=key;
      link.innerHTML='<span class="w-pic"><svg aria-hidden="true" viewBox="0 0 40 40"><use href="/web/symbols.svg#'+key+'"/></svg></span><b>'+title+'</b><small>'+desc+'</small>';
      if(auth&&!signed)link.onclick=e=>{e.preventDefault();signIn(key)};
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
  }
  function navigate(){
    onlySaved=location.hash==='#saqlangan';
    for(const [key,hash] of [['wMain',''],['wSaved','#saqlangan'],['wList','#xizmatlar']]){
      if(location.hash===hash)$(key).setAttribute('aria-current','page');
      else $(key).removeAttribute('aria-current');
    }
    search.value='';category=categories[0];draw();
    if(location.hash==='#xizmatlar'||onlySaved)$('xizmatlar').scrollIntoView();
    else window.scrollTo(0,0);
  }
  $('wReset').onclick=()=>{if(onlySaved)location.hash='xizmatlar';else navigate()};
  $('wClear').onclick=()=>{search.value='';draw();search.focus()};
  search.addEventListener('input',draw);
  $('wSearch').onsubmit=e=>{
    e.preventDefault();
    if(grid.children.length===1)grid.querySelector('a').click();
    else{search.blur();$('xizmatlar').scrollIntoView({behavior:'smooth'})}
  };
  document.addEventListener('keydown',e=>{
    if(login.open||e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.key==='/'&&document.activeElement!==search){e.preventDefault();search.focus()}
    if(e.key==='Escape'&&document.activeElement===search){search.value='';search.blur();draw()}
  });
  window.addEventListener('hashchange',navigate);
  navigate();
}
if(id){
  const {openService}=await import('./services.js');
  openService(id,signed,signIn);
}else home();
