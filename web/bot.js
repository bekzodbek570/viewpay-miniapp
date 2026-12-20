import {mountDirectory} from './directory.js';

const $=id=>document.getElementById(id);
const home=$('home');
// The subscription screen may have already replaced the Mini App.
if(home && $('botDirectory') && !window.VIBE_WEB)mountBot();

function mountBot(){
  const shell=$('botDirectory');
  const menu=home.querySelector('.main-menu');
  const controls=new Map([...menu.querySelectorAll('button[data-bot-service]')].map(b=>[b.dataset.botService,b]));
  const tools=$('botTools').content;
  const header=document.querySelector('body > header');
  const brand=tools.getElementById('botBrand'), profile=tools.getElementById('botProfile');
  const burger=tools.getElementById('botBurger'), drawer=tools.getElementById('botDrawer');
  const stories=tools.getElementById('stories');
  const saved=$('botSaved'), status=$('headerStatus');
  const app=window.Telegram?.WebApp;
  const onHome=()=>home.classList.contains('active');
  let view='',previousScroll=0;
  const navigate=mountDirectory({
    userId:app?.initDataUnsafe?.user?.id,
    makeControl(key){
      // Keep native button handlers, including the settings, call and rank dialogs.
      let button=controls.get(key);
      if(!button){
        button=document.createElement('button');
        button.onclick=()=>{
          window.go(key);
          if(key==='reels')window.loadReels();
        };
        controls.set(key,button);
      }
      button.type='button';
      return button;
    },
    shortcuts:()=>onHome()&&drawer.hidden&&!document.querySelector('#vbReg,.vp-modal.open,.vq-overlay[style*="flex"],#newYearIntro,#vpLeaderboard.show'),
    reset:()=>navigate('#xizmatlar'),
    onView(next){
      view=next;
      const active=next==='#saqlangan';
      saved.setAttribute('aria-pressed',String(active));
      saved.querySelector('span').textContent=active?'Xizmatlar':'Saqlangan';
      for(const b of drawer.querySelectorAll('[data-view]')){
        if(b.dataset.view===view)b.setAttribute('aria-current','page');
        else b.removeAttribute('aria-current');
      }
    },
    afterDraw(){
      const lang=window.vpGetLang();
      if(lang!=='uz'){
        const texts=document.createTreeWalker(shell,NodeFilter.SHOW_TEXT);
        while(texts.nextNode())window.vpTranslateNode(texts.currentNode,lang);
      }
    }
  });
  const title=$('wTitle');
  const heading=document.createElement('div');
  heading.className='bot-heading';
  title.replaceWith(heading);
  heading.append(title,saved);
  saved.onclick=()=>navigate(view==='#saqlangan'?'#xizmatlar':'#saqlangan');
  navigate('',false);

  // The old entry remains functional until all shared menu modules have loaded.
  menu.remove();
  home.querySelector('.hm-banner').remove();
  header.id='botTop';
  header.querySelector('.brand').replaceWith(brand);
  status.parentNode.classList.add('bot-actions');
  status.after(profile,burger);
  header.append(drawer);
  const name=$('homeUserName');
  if(name.textContent==='Telegram foydalanuvchisi')name.textContent='Profil';
  const avatar=document.createElement('span');
  avatar.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7.5" r="4.3"/><path d="M4.6 21a7.4 6 0 0 1 14.8 0"/></svg>';
  profile.append(avatar);
  // Keep the original account fields mounted for profile refreshes.
  const details=document.createElement('span');
  details.hidden=true;
  details.append($('homeUserPhoto'),$('homeUserFallback'));
  drawer.prepend(details);
  drawer.prepend(name,$('rankBadge'));
  stories.append(home.querySelector('.story-section'));
  home.after(stories);
  profile.onclick=()=>window.nsOpen();
  brand.onclick=()=>{
    if($('vpLeaderboard')?.classList.contains('show'))window.vpCloseLeaderboard();
    if(!onHome())window.go('home');
    navigate('');
  };
  function toggle(open){
    drawer.hidden=!open;
    burger.setAttribute('aria-expanded',String(open));
    burger.setAttribute('aria-label',open?'Menyuni yopish':'Menyuni ochish');
  }
  burger.onclick=()=>toggle(drawer.hidden);
  drawer.addEventListener('click',e=>{
    const button=e.target.closest('button');
    if(!button)return;
    toggle(false);
    if(button.hasAttribute('data-view'))navigate(button.dataset.view);
    else if(button.dataset.action==='settings')window.nsOpen();
    else if(button.dataset.action==='language')window.vpOpenLang();
    else if(button.dataset.action)window.go(button.dataset.action);
  });
  document.addEventListener('click',e=>{
    if(!drawer.hidden&&!drawer.contains(e.target)&&!burger.contains(e.target))toggle(false);
  });
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!drawer.hidden){toggle(false);burger.focus()}
  });
  // Returning from a service keeps the current category, query and scroll offset.
  home.addEventListener('click',e=>{
    if(e.target.closest('.w-open')&&!e.target.closest('[data-service="call"],[data-service="settings"],[data-service="rank"]')){
      previousScroll=window.scrollY;
      $('wQuery').blur();
    }
  },true);
  const track=new MutationObserver(()=>{
    if(!onHome()){toggle(false);return}
    if(previousScroll)window.scrollTo(0,previousScroll);
    previousScroll=0;
  });
  track.observe(home,{attributes:true,attributeFilter:['class']});
  document.body.classList.add('w-bot');
  shell.hidden=false;
  const shortcut=new URLSearchParams(location.search).get('section');
  if(onHome() && ['dictionary','guide','tv'].includes(shortcut))window.go(shortcut);
}
