import {websiteServices as services} from './catalog.js';

// These are the same service handlers that the bot menu uses. A web page
// owns the address bar, header and account controls instead of the Mini App.
export function openService(id,user,signIn,router=null){
  const $=key=>document.getElementById(key);
  if(id==='call')document.body.classList.add('w-call');
  const selected=services.find(s=>s[0]===id);
  const title=selected?.[1]||({policy:'Foydalanish shartlari',admin:'Admin paneli',profile:'Profil',invite:'Do‘stlarni taklif qilish',registrations:'Admin paneli'})[id];
  document.title=title+' — VibeGo.uz';
  $('wSection').textContent=title;
  $('wBack').onclick=()=>window.handlePageBack();
  $('home').classList.remove('active');
  const servicePage=$('webAction')||document.createElement('section');
  servicePage.className='page';
  servicePage.id='webAction';
  if(!servicePage.isConnected)$('home').after(servicePage);
  const home=()=>router?router.navigate(''):location.assign('/sayt');
  const sharedGo=router?.baseGo||window.go;
  const adult=new Set(['dating','reels','reelsProfile','suhbat','call','stories']);
  function panel(label,description,button,action){
    sharedGo('webAction');
    servicePage.innerHTML='<h1></h1><p></p><button class="w-primary" type="button"></button>';
    servicePage.children[0].textContent=label;
    servicePage.children[1].textContent=description;
    servicePage.children[2].textContent=button;
    servicePage.children[2].onclick=action;
  }
  function show(){
    if(id==='translator'){
      // Only carry this tab's requested text. Translation still requires a tap.
      try{
        const key='vibe.dictionary.translate';
        const item=JSON.parse(sessionStorage.getItem(key));
        sessionStorage.removeItem(key);
        if(item && typeof item.word==='string' && item.word.length<=64){
          $('translateText').value=item.word;
          $('fromLang').value=item.from;
          $('toLang').value=item.to;
        }
      }catch{}
    }
    const local={rank:window.vpOpenLeaderboard};
    if(id==='ramadan'){
      sharedGo('webAction');servicePage.classList.add('ramadan-page');
      servicePage.textContent='Ramazon taqvimi yuklanmoqda…';
      import('./ramadan.js').then(m=>m.mountRamadan(servicePage)).catch(()=>{servicePage.textContent='Taqvim ochilmadi. Sahifani yangilang.'});
    }else if(id==='ads'){
      sharedGo('webAction'); servicePage.classList.add('w-referral-page');
      servicePage.textContent='Reklamalar yuklanmoqda…';
      import('./ads.js').then(m=>m.mountAds(servicePage,window.VIBE_WEB.account,signIn,{isCurrent:()=>window.VIBE_WEB.id==='ads'&&servicePage.isConnected})).catch(()=>{servicePage.textContent='Reklama ochilmadi. Sahifani yangilang.'});
    }else if(id==='support'){
      sharedGo('webAction'); servicePage.classList.add('w-referral-page');
      servicePage.textContent='Murojaatlar yuklanmoqda…';
      import('./support.js').then(m=>m.mountSupport(servicePage,window.VIBE_WEB.account,signIn)).catch(()=>{servicePage.textContent='Murojaatlar ochilmadi. Sahifani yangilang.'});
    }else if(id==='live'){
      sharedGo('webAction'); servicePage.classList.add('vibe-live-page');
      servicePage.textContent='Jonli efir yuklanmoqda…';
      import('./live.js').then(m=>m.mountLive(servicePage,window.VIBE_WEB.account,signIn)).catch(()=>{servicePage.textContent='Jonli efir ochilmadi. Sahifani yangilang.'});
    }else if(id==='call'){
      sharedGo('webAction');
      servicePage.classList.add('direct-page');
      window.dispatchEvent(new CustomEvent('vibe-direct-ready',{detail:servicePage}));
    }else if(id==='invite'||id==='registrations'){
      sharedGo('webAction');servicePage.classList.add('w-referral-page');
      servicePage.textContent='Yuklanmoqda…';
      import('./referrals.js').then(m=>m.mountReferralPage(servicePage,window.VIBE_WEB.account,id==='registrations')).catch(()=>{servicePage.textContent='Ma’lumot ochilmadi. Sahifani yangilang.'});
    }else if(Object.hasOwn(local,id)){
      panel(title,selected[2],'Ochish',local[id]);
      local[id]();
    }else if(id==='stories'){
      sharedGo('webAction');
      const h=document.createElement('h1');h.textContent=title;
      servicePage.append(h,$('storyStrip'));
      window.loadStories();
      if(new URLSearchParams(location.search).get('compose')==='1'){
        const url=new URL(location.href);url.searchParams.delete('compose');history.replaceState(null,'',url.pathname+url.search+url.hash);
        void window.openStoryCreator();
      }
    }else{
      if(id==='music')document.querySelector('#music > .muted').textContent='Tilni tanlang va ijrochi yoki qo‘shiq nomini qidiring.';
      sharedGo(id);
      if(id==='videos')import('./films.js').then(m=>m.mountFilms($('videos'))).catch(()=>{});
      const init={
        weather:()=>window.wxSetCountry('uz'),namoz:window.loadPrayer,
        books:window.loadBooks,music:window.renderMusicArtists,dating:window.datingInit,reels:window.loadReels,
      };
      init[id]?.();
    }
  }
  function enter(){
    if((selected?.[5]||id==='admin'||id==='profile'||id==='invite'||id==='registrations')&&!user){
      panel(title,'VibeGo hisobingiz orqali kiring. Telegram majburiy emas.','Kirish',()=>signIn());
      signIn();return;
    }
    if(['admin','profile'].includes(id)&&!window.isAdmin()){
      panel(title,'Bu sahifa faqat administrator uchun.','Bosh sahifa',home);
      return;
    }
    if(adult.has(id)&&!window.vpAgeOk()){
      panel(title,'Bu bo‘lim 18 yoshdan kattalar uchun.','Yoshni tasdiqlash',window.vpShowAgeGate);
      const gate=$('vpAge');
      const policy=gate.querySelector('a');
      policy.removeAttribute('onclick');policy.href='/sayt/policy';policy.target='_blank';policy.rel='noopener';
      gate.querySelector('button').onclick=()=>{
        window.vpAgeConfirm();
        if(window.vpAgeOk())show();
      };
      const cancel=document.createElement('button');
      cancel.type='button';cancel.textContent='Bosh sahifaga qaytish';cancel.onclick=home;
      cancel.className='w-cancel';gate.querySelector('.vp-modal-box').append(cancel);
      window.vpShowAgeGate();
    }else show();
  }
  window.go=key=>{
    if(key==='home'){home();return}
    if(key!==id&&services.some(s=>s[0]===key)&&(router||!['serials','videos'].includes(key))){
      if(router)router.navigate(key);else location.assign('/sayt/'+key);return;
    }
    sharedGo(key);
  };
  async function available(){
    if(!selected)return enter();
    try{
      const r=await fetch('/api/site-service-open',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({id}),signal:AbortSignal.timeout(1600)});
      if(r.ok&&(await r.json()).enabled===false){
        if(window.VIBE_WEB.id===id)panel(title,'Bu xizmat saytda vaqtincha o‘chirilgan.','Bosh sahifa',home);
        return;
      }
    }catch{}
    if(window.VIBE_WEB.id===id)enter();
  }
  if(router){
    void available();
  }else if(user){
    // Public, static views can appear while the server checks the current
    // account. Never enable their controls or call the service before that.
    const standalone=window.VIBE_WEB?.account?.standalone;
    const preview=standalone&&['videos','translator'].includes(id)?$(id):null;
    if(preview){preview.inert=true;preview.classList.add('active')}
    // These website views do not use the legacy Telegram wallet.
    const load=standalone&&['call','videos','translator','invite','registrations','support','ads'].includes(id)?Promise.resolve():window.loadUser();
    load.finally(async()=>{
      if(!$('webTop'))return;
      if(!['policy','support','ads'].includes(id))await window.vbInitRegistration();
      if($('webTop')){
        if(!['call','policy'].includes(id))window.dispatchEvent(new Event('vibe-direct-ready'));
        if(preview)preview.inert=false;
        void available();
      }
    });
  }else void available();
  document.body.classList.add('w-ready');
}
