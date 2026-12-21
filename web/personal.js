import {showName} from './name-emoji.js';
import {accents,defaults,orderFor,validQuick,isList,validatePatch} from './preference-model.js';

const $=id=>document.getElementById(id);
const read=key=>{try{return JSON.parse(localStorage.getItem(key))}catch{return null}};
const write=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value))}catch{}};
const siteKey=user=>'site.'+(user?.id||'guest');

export function avatar(node,photo,name){
  node.hidden=false;
  node.textContent=name.trim().split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase()||'V';
  if(photo){
    const img=new Image();
    img.alt='';img.referrerPolicy='no-referrer';
    img.onerror=()=>img.remove();img.src=photo;node.append(img);
  }
}
export function appearance(p){
  const body=document.body;
  body.dataset.scheme=p.scheme;
  body.dataset.layout=p.layout;
  body.dataset.accent=p.accent;
  body.classList.toggle('ws-search-only',!p.hero);
  const [,bright,ink]=accents[p.accent]||accents.gold;
  body.style.setProperty('--ws-bright',bright);
  body.style.setProperty('--ws-ink',ink);
  const meta=document.querySelector('meta[name="theme-color"]');
  if(meta)meta.content=getComputedStyle(body).getPropertyValue('--site-bg').trim();
}
function identity(user,p){
  if(!user)return;
  const name=[p.first,p.last].filter(Boolean).join(' ')||'Profilim';
  showName($('wLabel'),p.first||'Profil',p.emoji);
  $('wLogin').classList.add('ws-signed');
  $('wLogin').setAttribute('aria-label','Profil · '+name);
  showName($('wName'),name,p.emoji);
  for(const id of ['wAvatar','wMeAvatar'])avatar($(id),p.photo,name);
}
export function siteProfile(account,post){
  const user=account?.initDataUnsafe?.user;
  const scope=siteKey(user);
  // Only the already-cached public name/photo for this authenticated
  // account may be used for a preview. Entitlements remain server-only.
  const cached=user?read('vibe.member.'+user.id):null;
  const visualKey='vibe.appearance.'+scope;
  const visualFields=['scheme','accent','layout','hero','order','hidden'];
  const visualOnly=settings=>Object.fromEntries(visualFields.filter(k=>Object.hasOwn(settings||{},k)).map(k=>[k,settings[k]]));
  const cachedVisual=user?visualOnly(read(visualKey)):{};
  let custom=validatePatch(cachedVisual)?cachedVisual:{},registration={
    first:typeof cached?.first==='string'?cached.first:'',
    last:typeof cached?.last==='string'?cached.last:'',
    photo:typeof cached?.photo==='string'?cached.photo:null
  },error=null,premium={active:false},emoji=null;
  function entitlement(data){
    premium=data.premium||{active:false};
    if(Object.hasOwn(data,'emoji'))emoji=data.emoji;
    if(!premium.active)emoji=null;
    document.body.classList.toggle('ws-premium',premium.active);
  }
  function prior(field){
    // Use existing shortcuts once, without ever writing into the Mini App's keys.
    return read('vibe.'+field+'.'+scope)??read('vibe.'+field+'.'+(user?.id||'guest'));
  }
  function value(){
    const initial=defaults(),quick=prior('quick'),saved=prior('saved');
    return {...initial,
      first:registration.first||user?.first_name||'',
      last:registration.last||user?.last_name||'',photo:registration.photo||null,
      saved:isList(saved)?saved:[],quick:validQuick(quick)?quick:initial.quick,
      ...custom,order:orderFor(custom.order),emoji:premium.active?emoji:null};
  }
  function apply(){
    const p=value();appearance(p);identity(user,p);
    for(const key of ['quick','saved'])write('vibe.'+key+'.'+scope,p[key]);
  }
  function request(action,patch){
    return post('/api/site-preferences',{action,initData:account.initData,patch});
  }
  async function load(){
    appearance(value());identity(user,value());
    if(!user){apply();return}
    try{
      const data=await request('get');
      custom=data.settings;entitlement(data);write(visualKey,visualOnly(custom));error=null;
    }catch(e){error=e}
    apply();
  }
  async function save(patch,render=true){
    if(!user)throw Error('Avval saytga kiring.');
    const data=await request('save',patch);
    custom=data.settings;entitlement(data);write(visualKey,visualOnly(custom));
    error=null;if(render)apply();
    return value();
  }
  async function setEmoji(choice){
    const data=await post('/api/site-preferences',{action:'emoji',initData:account.initData,emoji:choice});
    entitlement(data);
    identity(user,value());
  }
  return {scope,value,load,save,apply,entitlement,setEmoji,get premium(){return premium},
    get error(){return error},
    registered(profile){registration=profile||{};identity(user,value())},
  };
}

// The native directory still owns search, categories, favourites and the
// four-slot editor. Only the website decorates the resulting cards.
export function personalMenu(profile,signed){
  const grid=$('wGrid');
  const status=document.createElement('p');
  status.id='wsSync';status.hidden=true;status.setAttribute('role','status');
  $('wQuick').before(status);
  let timer,queue=Promise.resolve();
  function save(key){
    if(!signed)return;
    const items=read('vibe.'+key+'.'+profile.scope);
    if(!items)return;
    clearTimeout(timer);
    status.hidden=true;
    queue=queue.then(()=>profile.save({[key]:items},false)).catch(()=>{
      status.hidden=false;status.textContent='O‘zgarish faqat shu brauzerda saqlandi. Qayta urining.';
      timer=setTimeout(()=>status.hidden=true,7000);
    });
  }
  // Delegated handlers fire after the built-in controls have saved their data.
  grid.addEventListener('click',e=>{if(e.target.closest('.w-pin'))save('saved')});
  $('wEditDialog').addEventListener('click',e=>{if(e.target.closest('#wApply'))save('quick')});
  return ()=>{
    $('wReset').hidden=false;
    if($('wQuick').hidden)return;
    const p=profile.value();
    const cards=new Map([...grid.children].map(c=>[c.querySelector('[data-service]').dataset.service,c]));
    for(const key of p.order){
      const card=cards.get(key);
      if(!card)continue;
      if(p.hidden.includes(key))card.remove();
      else grid.append(card);
    }
    if(!grid.children.length){
      const empty=$('wEmpty');
      empty.hidden=false;
      empty.querySelector('h3').textContent='Xizmatlar yashirilgan';
      empty.querySelector('p').textContent='Xizmatlarni qidiruv orqali topishingiz yoki menyuga qaytarishingiz mumkin.';
      const a=document.createElement('a');a.href='/sayt/settings#menu';a.textContent='Menyuni sozlash';
      empty.querySelector('p').append(document.createElement('br'),a);
      empty.querySelector('button').hidden=true;
    }
  };
}
