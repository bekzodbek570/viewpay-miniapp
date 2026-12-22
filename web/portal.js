import {siteProfile,personalMenu} from './personal.js';
import {mountDirectory} from './directory.js';
import {openService} from './services.js';
import {registration,captureReferral} from './registration.js';
captureReferral();
import {usePasskey,passkeySupported} from './passkey.js';
import {fastRoutes} from './catalog.js';
const $=id=>document.getElementById(id);
let {id}=window.VIBE_WEB;
let account=window.VIBE_WEB.account, signed=account?.initDataUnsafe.user;
const login=$('wAuth');
let personal=siteProfile(account,post);
const profileReady=personal.load();
fetch('/api/public-bot').then(r=>r.ok?r.json():null).then(bot=>{
  if(!/^[a-zA-Z0-9_]{5,32}$/.test(bot?.username||''))return;
  for(const a of document.querySelectorAll('#webTop a[href^="https://t.me/"],#wAuth .w-telegram')){
    a.href='https://t.me/'+bot.username+(a.classList.contains('w-telegram')?'?start=website':'');
  }
}).catch(()=>{});
const drawer=$('wDrawer');
let destination='';
async function post(path,data){
  const bodyText=JSON.stringify(data);
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),19000);
  let res;
  try{
    res=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:bodyText,
      signal:controller.signal,keepalive:path==='/api/site-preferences'&&data.action==='save'&&bodyText.length<10000});
  }catch{throw Error('Ulanish uzildi. Internetni tekshirib, yana urinib ko‘ring.')}
  finally{clearTimeout(timer)}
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
  const externalOptions=$('wExternal');
  if(externalOptions&&!externalOptions.hidden){
    if(signed){$('wPasskeyLink').after(externalOptions);$('wGoogle').textContent='Google hisobini bog‘lash';$('wEmailForm').querySelector('button').textContent='Emailni bog‘lash';}
    else {$('wPasskeyNew').before(externalOptions);$('wGoogle').textContent='Google bilan kirish';$('wEmailForm').querySelector('button').textContent='Kirish havolasini yuborish';}
  }
  login.setAttribute('aria-labelledby',signed?'wName':'wAuthTitle');
  login.showModal();
  if(providers.firebase)void prepareFirebaseGoogle();
  if(!signed)return;
  await profileReady;
  $('wWallet').textContent=personal.premium.active?'✦ Premium faol · V Coin':'Premium va V Coin';
  $('wHandle').textContent=signed.username?'@'+signed.username:'Saytdagi profil';
  try{
    const profile=await post('/api/me',{initData:account.initData});
    $('wMoney').textContent=Number.isFinite(profile.balance_uzs)?new Intl.NumberFormat('uz-UZ').format(profile.balance_uzs)+' so‘m':'—';
    $('wAdmin').hidden=!profile.admin;
  }catch(e){$('wMoney').textContent='—';$('wStatus').textContent=e.message}
}
const sessionChannel='BroadcastChannel' in window?new BroadcastChannel('vibe.session'):null;
function leaveSession(){
  window.dispatchEvent(new Event('site-session-end'));
  location.replace('/sayt');
}
if(sessionChannel)sessionChannel.onmessage=e=>{
  if(e.data==='logout'||e.data==='login')leaveSession();
};
window.addEventListener('pagehide',()=>sessionChannel?.close());
async function signOut(){
  try{
    await post('/api/site/logout',{key:account.initData});
    sessionChannel?.postMessage('logout');
    leaveSession();
  }catch(e){$('wStatus').textContent=e.message}
}
window.vibeSignIn=signIn;
window.vibeSignOut=signOut;

$('wLogin').onclick=()=>signIn();
$('wLogout').onclick=signOut;
login.querySelector('.w-close').onclick=()=>login.close();
login.onclick=e=>{if(e.target===login){
  const r=login.getBoundingClientRect();
  if(e.clientY<r.top||e.clientY>r.bottom||e.clientX<r.left||e.clientX>r.right)login.close();
}};
function resumeLogin(result){
  sessionChannel?.postMessage('login');
  if(id==='settings'&&result.account)window.dispatchEvent(new CustomEvent('site-settings-login',{detail:result.account.initDataUnsafe.user.id}));
  if(destination){
    const target=new URL('/sayt/'+destination,location.origin);
    if(location.pathname===target.pathname&&location.search===target.search)location.reload();
    else location.assign(target);
  }else if(!window.VIBE_WEB.shell&&['talaba','translator','ai','school'].includes(id)&&result.account&&window.enterWebProfile){
    account=result.account;signed=account.initDataUnsafe.user;
    personal=siteProfile(account,post);attachExports(personal.load());login.close();window.enterWebProfile(account);
    window.toast('Profilga kirdingiz. Davom etishingiz mumkin.');
  }else location.reload();
}
async function passkey(register,link=false){
  const buttons=['wPasskeyNew','wPasskeyLogin','wPasskeyLink'].map($);
  buttons.forEach(b=>b.disabled=true);$('wStatus').textContent='Qurilmadagi tasdiqlashni yakunlang…';
  try{
    const result=await usePasskey(post,{register,key:link?account?.initData:undefined});
    if(result.linked){$('wStatus').textContent='Kirish kaliti saqlandi. Endi Telegram kodisiz kirishingiz mumkin.';return;}
    resumeLogin(result);
  }catch(error){$('wStatus').textContent=error.message}
  finally{buttons.forEach(b=>b.disabled=false)}
}
$('wPasskeyNew').onclick=()=>passkey(true);
$('wPasskeyLogin').onclick=()=>passkey(false);
$('wPasskeyLink').onclick=()=>passkey(true,true);
const providers=window.VIBE_WEB.providers||{};
$('wExternal').hidden=!providers.email&&!providers.google;$('wGoogle').hidden=!providers.google;$('wEmailForm').hidden=!providers.email;
async function external(provider){
  const b=provider==='google'?$('wGoogle'):$('wEmailForm').querySelector('button');b.disabled=true;$('wStatus').textContent='Ulanmoqda…';
  try{const result=await post('/api/site/auth-'+provider,{email:provider==='email'?$('wEmail').value.trim():undefined,destination:destination?'/sayt/'+destination:location.pathname+location.hash,key:signed?account.initData:undefined});
    if(result.url){location.assign(result.url);return}
    if(result.sent)$('wStatus').textContent='Emailga kirish havolasi yuborildi. Uni shu brauzerda oching.';
  }catch(e){$('wStatus').textContent=e.message}finally{b.disabled=false}
}
let firebaseGoogle=null,firebaseLoading=null;
async function prepareFirebaseGoogle(){
  if(!providers.firebase||firebaseGoogle)return firebaseGoogle;
  if(!firebaseLoading){
    $('wGoogle').disabled=true;
    firebaseLoading=import('./firebase-google.js').then(m=>firebaseGoogle=m.initGoogleSignIn(providers.firebase))
      .catch(()=>{if(login.open)$('wStatus').textContent='Google kirishi yuklanmadi. Qayta urinib ko‘ring.';return null})
      .finally(()=>{firebaseLoading=null;$('wGoogle').disabled=false});
  }
  return firebaseLoading;
}
async function firebaseSignIn(){
  if(!firebaseGoogle){
    if(await prepareFirebaseGoogle())$('wStatus').textContent='Google tayyor. Tugmani yana bosing.';
    return;
  }
  const b=$('wGoogle');b.disabled=true;$('wStatus').textContent='Google hisobingizni tanlang…';
  try{
    // Open the popup directly in the user’s click handler before any network request.
    const token=await firebaseGoogle();
    const result=await post('/api/site/auth-firebase',{idToken:token,link:!!signed,key:signed?account.initData:undefined});
    if(result.linked){$('wStatus').textContent='Google hisobingiz bog‘landi. Keyingi safar shu Gmail bilan kiring.';return}
    resumeLogin(result);
  }catch(error){$('wStatus').textContent=error.message}
  finally{b.disabled=false}
}
if(providers.firebase){
  $('wPasskeyNew').hidden=true;
  const legacy=$('wTelegramLogin');
  legacy.querySelector('summary').textContent='Oldingi VibeGo hisobim bor';
  legacy.insertBefore($('wPasskeyLogin'),legacy.children[1]);
  legacy.insertBefore($('wPasskeyInfo'),legacy.children[2]);
  $('wAuthTitle').nextElementSibling.textContent='O‘z Google hisobingiz bilan kiring. SMS kerak emas.';
  $('wGoogle').classList.add('w-primary');
}
$('wGoogle').onclick=()=>providers.firebase?firebaseSignIn():external('google');$('wEmailForm').onsubmit=e=>{e.preventDefault();external('email')};
if(new URLSearchParams(location.search).get('vibe_auth')==='failed'){
  history.replaceState(null,'',location.pathname+location.hash);signIn();$('wStatus').textContent='Kirish tasdiqlanmadi. Qayta urinib ko‘ring.';
}
if(!passkeySupported()){
  for(const id of ['wPasskeyNew','wPasskeyLogin','wPasskeyLink'])$(id).disabled=true;
  $('wPasskeyInfo').textContent='Qurilmangizda kirish kaliti ishlamadi. Zamonaviy Chrome yoki Safari orqali urinib ko‘ring.';
}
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
    $('wCode').value='';resumeLogin(result);b.disabled=false;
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
const mountedExports=new Set();
function attachExports(ready,source=id){
  if(!signed||!['ai','talaba'].includes(source))return;
  ready.then(async()=>{
    if(!personal.premium.active||mountedExports.has(source))return;
    mountedExports.add(source);
    try{(await import('./premium-files.js')).mountPremiumFiles(source,account)}
    catch(e){mountedExports.delete(source);throw e}
  }).catch(()=>{});
}
if(window.VIBE_WEB.shell){
  mountUnified();
}else if(id&&!['settings','feed','premium'].includes(id)){
  attachExports(profileReady);
  window.addEventListener('vibe-direct-ready',()=>personal.registered(window.vbGetProfile?.()));
  openService(id,signed,signIn);
}else{
  const signup=registration({account:()=>account,auth:()=>account.initData,onChange:p=>personal.registered(p)});
  const ready=signed?signup.start():Promise.resolve();
  if(signed)ready.then(()=>startDirect());
  if(id==='premium'){
    Promise.all([profileReady,ready,import('./premium.js')]).then(([, ,page])=>
      page.mountPremium({account,signIn,post,personal})
    ).catch(()=>{$('wpLoad').hidden=false;$('wpLoad').textContent='Hamyon ochilmadi. Sahifani yangilang.'});
  }else if(id==='feed'){
    $('wFeed').setAttribute('aria-current','page');
    $('wNavFeed').setAttribute('aria-current','page');
    Promise.all([profileReady,ready,import('./feed.js')]).then(([, ,page])=>
      page.mountFeed({account,signIn,post,premium:personal.premium.active})
    ).catch(()=>{$('wfStatus').hidden=false;$('wfStatus').textContent='Lenta ochilmadi. Sahifani yangilang.'});
  }else if(id==='settings'){
    $('wSettings').setAttribute('aria-current','page');
    if(signed)post('/api/me',{initData:account.initData}).then(me=>{
      if(me.admin)for(const link of document.querySelectorAll('.ws-admin'))link.hidden=false;
    }).catch(()=>{});
    Promise.all([profileReady,ready,import('./settings.js')]).then(([, ,page])=>
      page.mountSettings({personal,signed,signup,signIn,signOut})
    ).catch(()=>{$('wsLoading').textContent='Sozlamalar ochilmadi. Sahifani yangilang.'});
  }else{
    // Render the directory immediately, not after two network requests.
    // Keep controls inert until registration and preferences are checked.
    const main=document.querySelector('main');
    main.inert=true;
    const refresh=mountHome();
    Promise.all([profileReady,ready]).then(()=>{
      refresh();main.inert=false;
    });
  }
}
function mountHome(){
  const entry=document.createElement('a');
  entry.id='wDaily';entry.href='/sayt/premium';
  const label=document.createElement('strong');label.textContent='✦ Premium';
  const task=document.createElement('span');task.textContent='Kunlik topshiriqlar · V Coin →';
  entry.append(label,task);$('wHero').after(entry);
  const invite=document.createElement('a');invite.id='wInvite';invite.href='/sayt/invite';invite.className='w-invite-entry';
  const gift=document.createElement('strong');gift.textContent='🎁 Do‘stlarni taklif qiling';
  const detail=document.createElement('span');detail.textContent='Shaxsiy havola va takliflar soni →';invite.append(gift,detail);entry.after(invite);
  $('wNavHome').setAttribute('aria-current','page');
  const status=document.createElement('span');
  status.id='wNetwork';
  const connection=()=>{
    status.textContent=navigator.onLine?'Tarmoqda':'Oflayn';
    status.classList.toggle('offline',!navigator.onLine);
  };
  window.addEventListener('online',connection);
  window.addEventListener('offline',connection);
  $('wLogin').before(status);
  if(!signed)$('wLogin').setAttribute('aria-label','Kirish');
  connection();
  const heading=document.createElement('div'), saved=$('wSaved').cloneNode(true);
  heading.className='bot-heading';
  saved.id='wSavedInline';
  const title=$('wTitle');
  title.replaceWith(heading);
  heading.append(title,saved);
  const navigate=mountDirectory({
    userId:personal.scope,
    afterDraw:personalMenu(personal,signed),
    makeControl(key,auth){
      const link=document.createElement('a');
      link.href='/sayt/'+key;
      if(auth&&!signed&&key!=='settings')link.onclick=e=>{e.preventDefault();signIn(key)};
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
  const followHash=()=>{if(!window.VIBE_WEB.shell||!window.VIBE_WEB.id)navigate(location.hash)};
  window.addEventListener('hashchange',followHash);
  if(window.VIBE_WEB.shell&&window.VIBE_WEB.id)navigate('',false);else followHash();
  return ()=>navigate.refreshPreferences();
}

function mountUnified(){
  const surface=$('wHomeSurface'),main=surface.querySelector('main'),baseGo=window.go;
  let admitted=false,turn=0;
  const refresh=mountHome();
    // Vibe Life is popular. Warm its small modules and the current player's save
    // while the home view finishes its normal profile checks; don't block other services.
  if(!id){
      const warm=()=>{
        for(const file of ['life.js','life-game.js','life-art.js','practice.js']){
          const href=new URL('./'+file,import.meta.url).href;
          if(!document.querySelector('link[href="'+href+'"]')){
            const link=document.createElement('link');link.rel='modulepreload';link.href=href;document.head.append(link);
          }
        }
        import('./life.js').then(m=>m.prefetchLife(account)).catch(()=>{});
      };
      if('requestIdleCallback' in window)window.requestIdleCallback(warm,{timeout:1500});
      else setTimeout(warm,100);
    }

  const supported=key=>key===''||fastRoutes.includes(key);
  const serverCheck=signed?(async()=>{
    if(account.standalone){
      // These two independent requests use the same verified website
      // account. Never block profile verification behind legacy wallet data.
      await Promise.all([window.loadUser(),window.vbInitRegistration()]);
    }else{
      // Telegram-linked sessions retain the existing channel gate.
      await window.loadUser();
      if(!$('webTop'))return false;
      await window.vbInitRegistration();
    }
    personal.registered(window.vbGetProfile?.());
    return !!$('webTop');
  })():Promise.resolve(true);
  const ready=Promise.all([profileReady,serverCheck]).then(([,ok])=>{
    if(!ok)return false;
    admitted=true;document.body.classList.add('w-ready');refresh();main.inert=false;
    // Private preview only; not even an additional request for other visitors.
    if(String(signed?.id)==='8728511614'){
      import('./personal-connection.js').then(m=>m.mountPersonalConnection({anchor:$('wDaily'),account})).catch(()=>{});
    }
    if(signed)startDirect();
    return true;
  });
  const path=key=>'/sayt'+(key?'/'+key:'');
  function parse(url){
    const m=url.pathname.match(/^\/sayt(?:\/([a-z]+))?\/?$/);
    return m&&supported(m[1]||'')?m[1]||'':null;
  }
  function show(key,hash='',push=true){
    if(!supported(key)){location.assign(path(key)+hash);return}
    const generation=++turn;
    if(push&&location.pathname+location.hash!==path(key)+hash)history.pushState(null,'',path(key)+hash);
    id=key;window.VIBE_WEB.id=key;
    document.body.classList.toggle('w-home',!key);
    $('wSub').hidden=!key;
    if(!key){
      surface.hidden=false;baseGo('wHomeSurface');
      document.title='VibeGo.uz — Hammasi bir joyda!';
      window.go=next=>next==='home'?show(''):supported(next)?show(next):location.assign(path(next));
      window.dispatchEvent(new Event('hashchange'));
      if(admitted){main.inert=false;return}
    }
    function enter(){
      if(generation!==turn||!$('webTop'))return;
      if(key){
        surface.hidden=true;
        const target=$(key);if(target)target.inert=false;
        openService(key,signed,signIn,{baseGo,navigate:show});
        attachExports(profileReady,key);
      }
    }
    if(admitted)enter();
    else{
      if(key){
        surface.hidden=true;
        const target=$(key);
        if(target){document.querySelectorAll('.page').forEach(p=>p.classList.toggle('active',p===target));target.inert=true}
        $('wSection').textContent=document.querySelector('[data-service="'+key+'"]')?.title?.split(' · ')[0]||'VibeGo';
      }
      ready.then(ok=>{if(ok)enter()});
    }
  }
  document.addEventListener('click',e=>{
    if(e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
    const link=e.target.closest('a[href]');
    if(!link||link.target||link.hasAttribute('download'))return;
    const url=new URL(link.href,location.href);if(url.origin!==location.origin||url.search)return;
    const key=parse(url);if(key===null)return;
    e.preventDefault();show(key,url.hash);
  });
  window.addEventListener('popstate',()=>{
    const url=new URL(location.href),key=parse(url);
    if(key===null)location.reload();else show(key,url.hash,false);
  });
  show(id,location.hash,false);
}


