import {calendarDay,dateError,validName} from './birth-date.js';

const $=id=>document.getElementById(id);
const read=key=>{try{return JSON.parse(localStorage.getItem(key))}catch{return null}};
const forget=key=>{try{localStorage.removeItem(key)}catch{}};
const cacheKey=id=>'vibe.member.'+id;
const referralKey='vibe.referral.first',validReferral=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{22}$/.test(value);
function pendingReferral(){
  const item=read(referralKey);
  return item&&item.until>Date.now()&&validReferral(item.code)?item.code:null;
}
export function captureReferral(){
  try{
    const url=new URL(location.href),code=url.searchParams.get('ref');
    if(validReferral(code)&&!pendingReferral())localStorage.setItem(referralKey,JSON.stringify({code,until:Date.now()+7*86400000}));
    if(url.searchParams.has('ref')){url.searchParams.delete('ref');history.replaceState(null,'',url.pathname+url.search+url.hash)}
  }catch{}
}
const oldKey=id=>window.VIBE_WEB?'vibe_profile_v1:web:'+id:'vibe_profile_v1';
const named=p=>validName(p?.first)&&validName(p?.last);
const calendar='<svg class="vb-calendar" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="4"/><path d="M7.5 3v4m9-4v4M3 10h18m-13 4h1m3 0h1m3 0h1m-9 3.5h1m3 0h1"/></svg>';

function digits(form){
  const parts=[...form.querySelectorAll('.vb-part input')];
  for(const [index,field] of parts.entries()){
    field.addEventListener('input',()=>{
      field.value=field.value.replace(/\D/g,'').slice(0,field.maxLength);
      if(field.value.length===field.maxLength)parts[index+1]?.focus();
    });
    field.addEventListener('keydown',event=>{
      if(event.key==='Backspace'&&!field.value&&index>0){
        event.preventDefault();parts[index-1].focus();
      }
    });
    field.addEventListener('paste',event=>{
      const text=event.clipboardData?.getData('text')?.trim()||'';
      const dmy=text.match(/^(\d{1,2})[./-]?(\d{1,2})[./-]?(\d{4})$/);
      const ymd=text.match(/^(\d{4})-(\d\d)-(\d\d)$/);
      if(!dmy&&!ymd)return;
      event.preventDefault();
      const values=ymd?[ymd[3],ymd[2],ymd[1]]:dmy.slice(1);
      parts.forEach((p,i)=>{p.value=values[i].padStart(2,'0')});
      parts[2].focus();
    });
  }
  return ()=>{
    const [day,month,year]=parts.map(input=>input.value);
    return day&&month&&year?year+'-'+month.padStart(2,'0')+'-'+day.padStart(2,'0'):'';
  };
}

function birthday(profile){
  if(!profile.birthdayToday)return;
  const key='vibe.celebrated.'+profile.id;
  const show=()=>{
    if(read(key)===calendarDay()||$('vbBirthday')||!document.body.isConnected)return;
    const d=document.createElement('dialog');
    d.id='vbBirthday';d.className='vb-member vb-party';d.setAttribute('aria-labelledby','vbGreeting');
    d.innerHTML='<div class="vb-cake" aria-hidden="true"><i>🎈</i>🎂<i>🎈</i></div>'+
      '<h2 id="vbGreeting"></h2><p>Yangi yoshingiz quvonch, omad va yaxshi xabarlarga boy bo‘lsin!</p>'+
      '<form method="dialog"><button class="vb-submit">Rahmat!</button></form>';
    d.querySelector('h2').textContent='Tug‘ilgan kuningiz muborak, '+profile.first+'!';
    d.onclose=()=>d.remove();
    document.body.append(d);d.showModal();
    try{localStorage.setItem(key,JSON.stringify(calendarDay()))}catch{}
  };
  if($('vpAge')?.classList.contains('open'))window.addEventListener('vibe-age-confirmed',show,{once:true});
  else show();
}

export function registration({account,auth,onChange=()=>{}}){
  let member,pending;
  const context=()=>account()?.initDataUnsafe?.user||{};
  function remember(p){
    // A public name and avatar are the only profile fields cached in this WebView.
    const visible={first:p.first,last:p.last,photo:p.photo||null};
    member={...visible,id:p.id,registered:p.registered};
    try{localStorage.setItem(cacheKey(p.id),JSON.stringify(visible));forget(oldKey(p.id))}catch{}
    if(window.VIBE_WEB&&p.registered)forget(referralKey);
    onChange(visible);
  }
  async function request(action,fields={}){
    const initData=await auth();
    if(!initData)throw new Error('Telegram botidan qayta kiring.');
    if(window.VIBE_WEB&&action==='save'&&pendingReferral())fields={...fields,referral:pendingReferral()};
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),18000);
    try{
      const response=await fetch('/api/profile',{method:'POST',cache:'no-store',
        headers:{'Content-Type':'application/json'},signal:controller.signal,
        body:JSON.stringify({action,...fields,initData,minutesEast:-new Date().getTimezoneOffset()})});
      const data=await response.json().catch(()=>({}));
      if(window.VIBE_WEB&&data.code==='WEB_SESSION_EXPIRED')location.reload();
      if(!response.ok||!data.ok)throw new Error(data.error||'Profil yuklanmadi. Qayta urinib ko‘ring.');
      return data;
    }catch(error){
      if(error.name==='AbortError'||error instanceof TypeError)throw new Error('Tarmoq javob bermadi. Qayta urinib ko‘ring.');
      throw error;
    }finally{clearTimeout(timer)}
  }
  function dialog(){
    const d=document.createElement('dialog');
    d.id='vbReg';d.className='vb-member';d.setAttribute('aria-labelledby','vbRegTitle');
    d.oncancel=e=>e.preventDefault();
    d.innerHTML='<h2 id="vbRegTitle" class="vb-wait">Profil tekshirilmoqda…</h2>';
    document.body.append(d);
    d.showModal();
    return d;
  }
  function form(d,source,mode,finish){
    const old=named(source),editing=mode!=='start';
    const askName=mode==='name'||!old;
    const askDate=mode!=='name'||!member?.registered;
    const user=context();
    const title=mode==='name'?'Ism va familiya':mode==='date'?'Sanani o‘zgartirish':old?'Tug‘ilgan sanangiz':'VibeGo.uz’ga xush kelibsiz!';
    const label=editing?'Saqlash':old?'Sanani saqlash':'Ro‘yxatdan o‘tish';
    d.oncancel=event=>{event.preventDefault();if(editing&&!$('vbSubmit').disabled)finish()};
    d.innerHTML='<form id="vbRegForm" novalidate autocomplete="off">'+
      '<div class="vb-stamp">'+calendar+'<span>VibeGo<em>.uz</em></span></div>'+
      '<h2 id="vbRegTitle">'+title+'</h2>'+
      (!askName&&old?'<div class="vb-self"><strong id="vbSelf"></strong>'+(editing?'':'<button type="button" id="vbRename">O‘zgartirish</button>')+'</div>':'')+
      '<div id="vbNames"'+(askName?'':' hidden')+'>'+
      '<label for="vbFirst">Ism</label><input id="vbFirst" name="first" autocomplete="given-name" maxlength="40" required placeholder="Ismingiz">'+
      '<label for="vbLast">Familiya</label><input id="vbLast" name="last" autocomplete="family-name" maxlength="40" required placeholder="Familiyangiz"></div>'+
      (askDate?'<fieldset><legend>Tug‘ilgan sana</legend><div class="vb-parts">'+
        ['Kun','Oy','Yil'].map((name,i)=>'<label class="vb-part">'+name+'<input id="'+['vbDay','vbMonth','vbYear'][i]+'" type="text" inputmode="numeric" enterkeyhint="'+(i===2?'done':'next')+'" maxlength="'+(i===2?4:2)+'" placeholder="'+['15','05','2002'][i]+'" autocomplete="off" required></label>').join('')+
        '</div></fieldset><p class="vb-private"><svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none"><rect x="4" y="10" width="16" height="12" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3M12 14v4"/></svg><span>Sana 18 yosh talabini tekshirish va sizni tabriklash uchun kerak. Sanangiz va yoshingiz boshqalarga ko‘rinmaydi.</span></p>':'')+
      (askName?'<p class="vb-public">Ism va familiyangiz ro‘yxatda ko‘rinishi mumkin.</p>':'')+
      '<div id="vbRegErr" role="alert"></div><button class="vb-submit vb-reg-go" id="vbSubmit" type="submit">'+label+'</button>'+
      (editing?'<button class="vb-back" id="vbCancel" type="button">Bekor qilish</button>':'')+'</form>';
    const first=$('vbFirst'),last=$('vbLast'),submit=$('vbSubmit'),err=$('vbRegErr');
    first.value=source?.first||user.first_name||'';last.value=source?.last||user.last_name||'';
    if($('vbSelf'))$('vbSelf').textContent=first.value+' '+last.value;
    if($('vbRename'))$('vbRename').onclick=()=>{
      $('vbNames').hidden=false;$('vbSelf').parentNode.hidden=true;first.focus();
    };
    if($('vbCancel'))$('vbCancel').onclick=()=>finish();
    const getDate=digits(d);
    $('vbRegForm').onsubmit=async event=>{
      event.preventDefault();
      if(submit.disabled)return;
      err.textContent='';
      if(!validName(first.value)||!validName(last.value)){
        $('vbNames').hidden=false;
        err.textContent='Ism va familiyani kamida ikki harf bilan kiriting.';
        (!validName(first.value)?first:last).focus();return;
      }
      const fields={first:first.value.trim(),last:last.value.trim()};
      if(askDate){
        fields.birthDate=getDate();
        const problem=dateError(fields.birthDate);
        if(problem){err.textContent=problem;return}
      }
      if(!editing&&source?.photo)fields.photo_url=source.photo;
      submit.disabled=true;submit.textContent='Saqlanmoqda…';
      if($('vbCancel'))$('vbCancel').disabled=true;
      try{
        const profile=await request('save',fields);
        if(!profile.registered)throw new Error('Sana saqlanmadi. Qayta urinib ko‘ring.');
        remember(profile);
        finish(profile);
      }catch(error){
        err.textContent=error.message;
        submit.disabled=false;submit.textContent=label;
        if($('vbCancel'))$('vbCancel').disabled=false;
      }
    };
  }
  function open(mode){
    if(pending)return pending;
    // A signed-in website visitor should not see a blocking verification
    // dialog on every navigation. The server still decides whether the
    // visitor is registered before the route can finish opening.
    let d=mode==='start'&&window.VIBE_WEB&&context().id?null:dialog();
    const ensureDialog=()=>d??=dialog();
    pending=new Promise(resolve=>{
      function finish(profile){
        if(d){d.close();d.remove()}pending=null;resolve(profile);
        if(profile)birthday(profile);
      }
      async function load(){
        try{
          const id=context().id;
          const launch=account()?.initData||(!window.VIBE_WEB&&window.readTelegramLaunchData?.());
          // An unsigned /bot visit may see the form, but can never save a profile.
          if(!launch&&!window.VIBE_WEB){
            form(d,{},'start',finish);
            const note=document.createElement('p');
            note.className='vb-telegram';
            note.innerHTML='Saqlash uchun <a href="https://t.me/ViewPayUz_Bot">Telegram botidan kiring</a>.';
            $('vbRegTitle').after(note);
            return;
          }
          const p=await request('get');
          if(d&&!d.isConnected)return;
          if(p.registered){
            remember(p);
            if(mode==='start'){finish(p);return}
          }
          const cached=read(cacheKey(p.id))||read(oldKey(p.id));
          const identity={first:context().first_name,last:context().last_name};
          const source=named(p)?p:named(cached)&&(!id||String(id)===String(p.id))?cached:window.VIBE_WEB&&typeof id==='string'&&id.startsWith('vibe_')&&named(identity)?identity:{};
          form(ensureDialog(),source,p.registered?mode:'start',finish);
        }catch(error){
          ensureDialog();
          d.innerHTML='<h2 id="vbRegTitle">Profil ochilmadi</h2><p role="alert"></p><button class="vb-submit" type="button">Qayta urinish</button>';
          d.querySelector('p').textContent=error.message;
          d.querySelector('button').onclick=()=>{d.querySelector('button').disabled=true;load()};
        }
      }
      load();
    });
    return pending;
  }
  return {
    start:()=>open('start'),
    current:()=>member||read(cacheKey(context().id)),
    editName:()=>open('name'),editDate:()=>open('date'),
    async photo(photo){
      const p=await request('save',{photo_url:photo});
      remember(p);
    },
    clear(){
      const id=member?.id||context().id;
      forget(cacheKey(id));forget(oldKey(id));member=null;
    },
    async remove(){await request('remove');this.clear()},
  };
}
