import {mountDirectory} from './directory.js';
import {openService} from './services.js';
import {registration} from './registration.js';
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
    if('BroadcastChannel' in window){
      const channel=new BroadcastChannel('vibe.session');
      channel.postMessage('logout');channel.close();
    }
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
    else if(['talaba','translator','ai','school'].includes(id)&&result.account&&window.enterWebProfile){
      account=result.account;signed=account.initDataUnsafe.user;
      $('wLogin').querySelector('span').textContent=signed.first_name||'Profil';
      login.close();b.disabled=false;
      window.enterWebProfile(account);
      window.toast('Profilga kirdingiz. Davom etishingiz mumkin.');
    }else location.reload();
  }catch(error){$('wStatus').textContent=error.message;b.disabled=false}
};
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});


async function startDirect(page=null){
  if(!account||!signed)return;
  try{
    const {openDirect}=await import('./direct.js');
    await openDirect({account,page});
  }catch{
    if(page)page.textContent='Suhbat ochilmadi. Sahifani yangilab ko‘ring.';
  }
}
window.addEventListener('vibe-direct-ready',e=>startDirect(e.detail||null));
if(id){
  openService(id,signed,signIn);
}else{
  if(signed)registration({account:()=>account,auth:()=>account.initData}).start().then(()=>startDirect());
  const status=document.createElement('span');
  status.id='wNetwork';
  const connection=()=>{
    status.textContent=navigator.onLine?'Tarmoqda':'Oflayn';
    status.classList.toggle('offline',!navigator.onLine);
  };
  window.addEventListener('online',connection);
  window.addEventListener('offline',connection);
  $('wLogin').before(status);
  $('wLogin').setAttribute('aria-label',signed?'Profil':'Kirish');
  connection();
  const heading=document.createElement('div'), saved=$('wSaved').cloneNode(true);
  heading.className='bot-heading';
  saved.id='wSavedInline';
  const title=$('wTitle');
  title.replaceWith(heading);
  heading.append(title,saved);
  const navigate=mountDirectory({
    userId:signed?.id,
    makeControl(key,auth){
      const link=document.createElement('a');
      link.href='/sayt/'+key;
      if(auth&&!signed)link.onclick=e=>{e.preventDefault();signIn(key)};
      return link;
    },
    shortcuts:()=>!login.open,
    reset:()=>{location.hash='xizmatlar'},
    onView(view){
      saved.href=view==='#saqlangan'?'#xizmatlar':'#saqlangan';
      saved.lastChild.textContent=view==='#saqlangan'?'Xizmatlar':'Saqlangan';
      for(const [key,hash] of [['wMain',''],['wSaved','#saqlangan'],['wList','#xizmatlar']]){
        if(view===hash)$(key).setAttribute('aria-current','page');
        else $(key).removeAttribute('aria-current');
      }
    },
  });
  const followHash=()=>navigate(location.hash);
  window.addEventListener('hashchange',followHash);
  followHash();
}
