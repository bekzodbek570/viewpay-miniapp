import {choices,showName} from './name-emoji.js';
import {premiumAccents,accents,schemes,layouts,serviceNames,icons,defaults,validatePatch} from './preference-model.js';
import {appearance,avatar} from './personal.js';
import {watchClock} from './chorvoq.js';

const $=id=>document.getElementById(id);
const svg=path=>'<svg aria-hidden="true" viewBox="0 0 24 24">'+path+'</svg>';
const tick=svg('<path d="m5 12 4 4 10-10"/>');
const symbols={
  grid:'<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>',
  large:'<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 12h6m-3-3v6"/>',
  list:'<path d="M4 6h1m0 6H4m0 6h1M9 6h11M9 12h11M9 18h11"/>',
  up:'<path d="m6 11 6-6 6 6m-6-6v14"/>',
  down:'<path d="m6 13 6 6 6-6m-6 6V5"/>',
  hide:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  reveal:'<path d="M3 3l18 18M10 5q7-1 12 7l-3 4m-3 2q-8 4-14-6l4-5m3 3a3 3 0 0 0 4 4"/>',
};
const button=(text,action)=>{
  const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=action;return b;
};
function icon(key){
  const node=document.createElement('i');node.className='ws-icon';node.setAttribute('aria-hidden','true');
  const i=icons.indexOf(key);
  if(i<0){node.style.backgroundImage='none';node.innerHTML='<svg><use href="/web/symbols.svg#'+key+'"/></svg>';return node}
  const x=[135,387,642,884][i%4],y=[158,412,659,900,1148,1400][Math.floor(i/4)];
  node.style.backgroundPosition=((x-117)*100/790)+'% '+((y-117)*100/1302)+'%';
  return node;
}
function title(key){
  const b=document.createElement('b');
  b.textContent=({dictionary:'Lug‘at',namoz:'Namoz',call:'Qo‘ng‘iroq',nearby:'Yaqinim',suhbat:'Suhbat',usta:'Usta'})[key]||serviceNames.get(key);
  return b;
}
function photoEditor(change,notice){
  const dialog=$('wsCrop'),canvas=$('wsCanvas'),range=$('wsZoom'),file=$('wsUpload');
  const context=canvas.getContext('2d',{alpha:false}),size=canvas.width;
  let img,x=0,y=0,drag;
  function paint(){
    if(!img)return;
    const scale=size/Math.min(img.naturalWidth,img.naturalHeight)*Number(range.value);
    const w=img.naturalWidth*scale,h=img.naturalHeight*scale;
    x=Math.max((size-w)/2,Math.min(x,(w-size)/2));
    y=Math.max((size-h)/2,Math.min(y,(h-size)/2));
    context.fillStyle='#18273b';context.fillRect(0,0,size,size);
    context.drawImage(img,(size-w)/2+x,(size-h)/2+y,w,h);
  }
  canvas.onpointerdown=e=>{
    canvas.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY};
  };
  canvas.onpointermove=e=>{
    if(e.pointerId!==drag?.id)return;
    const k=size/canvas.getBoundingClientRect().width;
    x+=(e.clientX-drag.x)*k;y+=(e.clientY-drag.y)*k;
    drag.x=e.clientX;drag.y=e.clientY;paint();
  };
  canvas.onlostpointercapture=()=>drag=null;
  range.oninput=paint;
  $('wsChoose').onclick=$('wsPhoto').onclick=()=>file.click();
  file.onchange=async()=>{
    const f=file.files?.[0];file.value='';
    if(!f)return;
    if(f.size>20*1024*1024)return notice('20 MB dan kichik rasmni tanlang.',true);
    if(!/^image\/(jpeg|png|webp|heic|heif|avif|gif)$/i.test(f.type))return notice('JPG, PNG yoki telefoningizdagi suratni tanlang.',true);
    const url=URL.createObjectURL(f);
    try{
      const image=new Image();image.src=url;await image.decode();
      if(!image.naturalWidth||!image.naturalHeight)throw Error();
      img=image;range.value=1;x=y=0;paint();dialog.showModal();
    }catch{notice('Surat ochilmadi. JPG yoki PNG rasmni tanlang.',true)}
    finally{URL.revokeObjectURL(url)}
  };
  $('wsRemove').onclick=()=>change(null);
  $('wsUse').onclick=()=>{
    let output=canvas.toDataURL('image/jpeg',.84);
    if(output.length>=175000)output=canvas.toDataURL('image/jpeg',.62);
    dialog.close();
    if(output.length>=175000)return notice('Rasm juda katta. Boshqa surat tanlang.',true);
    change(output);
  };
  dialog.onclose=()=>{img=null;context.clearRect(0,0,size,size)};
}

export function mountSettings({personal,signed,signup,signIn,signOut}){
  const status=$('wsNotice'),tabs=[...$('wsTabs').children],picker=$('wsPicker');
  const initialTab=signed?'profile':'look';
  let saved=personal.value(),draft=structuredClone(saved),tab,busy=false;
  const keys=['first','last','photo',...Object.keys(defaults())];
  const changes=()=>Object.fromEntries(keys.filter(k=>JSON.stringify(saved[k])!==JSON.stringify(draft[k])).map(k=>[k,draft[k]]));
  const dirty=()=>!!Object.keys(changes()).length;
  function notice(text='',bad=false){
    status.hidden=!text;status.textContent=text;status.classList.toggle('ws-bad',bad);
  }
  function bar(){
    const changed=dirty();
    $('wsSave').disabled=busy||!!signed&&!changed;
    $('wsSave').textContent=busy?'Saqlanmoqda…':!signed?'Saqlash uchun kirish':'Saqlash';
    $('wsUndo').hidden=!changed;$('wsHome').hidden=changed;
    $('wsUndo').disabled=busy;
  }
  function select(){
    tab=location.hash.slice(1);
    if(!tabs.some(b=>b.dataset.tab===tab))tab=initialTab;
    for(const b of tabs)b.setAttribute('aria-pressed',String(b.dataset.tab===tab));
    for(const s of document.querySelectorAll('#wsPanel [data-page]'))s.hidden=s.dataset.page!==tab;
    $('wsReset').hidden=tab==='profile';
    window.scrollTo(0,0);
  }
  for(const b of tabs)b.onclick=()=>{location.hash=b.dataset.tab};
  window.addEventListener('hashchange',select);
  for(const dialog of [picker,$('wsCrop')])dialog.querySelector('.w-close').onclick=()=>dialog.close();
  function profile(){
    const name=[draft.first,draft.last].filter(Boolean).join(' ').trim()||'Mening profilim';
    const emoji=personal.value().emoji;
    showName($('wsName'),name,emoji);
    $('wsEmoji').hidden=!signed||!personal.premium.active;
    $('wsEmojiValue').textContent=emoji||'Tanlash';
    avatar($('wsImage'),draft.photo,name);
    $('wsSubtitle').textContent=personal.premium.active?'✦ Premium':signed?'Saytdagi profil':'Mehmon';
    $('wsRemove').hidden=!draft.photo;
    $('wsChoose').textContent=draft.photo?'Rasmni almashtirish':'Rasm tanlash';
  }
  for(const [id,key] of [['wsFirst','first'],['wsLast','last']]){
    $(id).oninput=()=>{draft[key]=$(id).value;notice();profile();bar()};
  }
  for(const box of document.querySelectorAll('#wsPanel .ws-account'))box.hidden=!signed;
  $('wsGuest').hidden=!!signed;
  if(signed){
    photoEditor(photo=>{draft.photo=photo;notice();profile();bar()},notice);
    $('wsExit').onclick=()=>{if(!dirty()||confirm('Saqlanmagan o‘zgarishlar bekor qilinadi. Profildan chiqasizmi?'))signOut()};
    $('wsBirth').onclick=async()=>{if(await signup.editDate())notice('Tug‘ilgan sana saqlandi.')};
    $('wsNativePair').onclick=async()=>{
      const output=$('wsNativeCode'),btn=$('wsNativePair');btn.disabled=true;output.hidden=false;
      output.textContent='Ulash kodi olinmoqda…';
      try{
        const r=await fetch('/api/site/native-pair',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({key:window.VIBE_WEB.account.initData})});
        const data=await r.json();if(!r.ok||!data.code)throw Error(data.error||'Kod olinmadi.');
        output.textContent='Android ilovasiga kiriting: '+data.code.match(/.{1,4}/g).join(' ')+' (2 daqiqa). Boshqalarga bermang.';
      }catch(e){output.textContent=e.message||'Qayta urinib ko‘ring.'}finally{btn.disabled=false}
    };

  }else $('wsPhoto').onclick=()=>signIn();

  function editEmoji(){
    if(!signed||!personal.premium.active||busy)return;
    const dialog=$('wsEmojiDialog'),grid=$('wsEmojiGrid'),error=$('wsEmojiError');
    const set=$('wsEmojiSet'),remove=$('wsEmojiRemove'),close=dialog.querySelector('.w-close');
    const current=personal.value().emoji;
    let choice=current,saving=false;
    function preview(){
      showName($('wsEmojiPreview'),[draft.first,draft.last].filter(Boolean).join(' ').trim()||'Profilim',choice);
      for(const b of grid.children)b.setAttribute('aria-pressed',String(b.textContent===choice));
      set.disabled=choice===current||saving;
      remove.hidden=!current;
      error.hidden=true;
    }
    async function save(next){
      if(saving||current===next)return;
      saving=true;error.hidden=true;grid.inert=true;
      close.disabled=set.disabled=remove.disabled=true;
      set.textContent=next?'Saqlanmoqda…':'Saqlash';
      try{
        await personal.setEmoji(next);
        dialog.close();profile();
        notice(next?'Emoji saqlandi.':'Emoji olib tashlandi.');
      }catch(e){error.textContent=e.message;error.hidden=false}
      finally{
        saving=false;grid.inert=false;close.disabled=remove.disabled=false;
        set.textContent='Saqlash';set.disabled=choice===current;
      }
    }
    dialog.oncancel=e=>{if(saving)e.preventDefault()};
    close.onclick=()=>dialog.close();
    set.onclick=()=>save(choice);
    remove.onclick=()=>save(null);
    grid.replaceChildren(...Array.from(choices,([icon,label])=>{
      const b=button(icon,()=>{choice=icon;preview()});
      b.title=label;b.setAttribute('aria-label',label);
      return b;
    }));
    preview();dialog.showModal();
    (grid.querySelector('[aria-pressed=true]')||grid.firstElementChild).focus({preventScroll:true});
  }
  $('wsEmoji').onclick=editEmoji;

  function look(){
    appearance(draft);
    for(const b of document.querySelectorAll('#wsPanel [data-field]')){
      b.setAttribute('aria-pressed',String(draft[b.dataset.field]===b.dataset.value));
    }
    $('wsColorName').textContent=accents[draft.accent][0];
    $('wsHero').setAttribute('aria-checked',String(draft.hero));
    const visible=draft.order.filter(key=>!draft.hidden.includes(key)&&!draft.quick.includes(key));
    const examples=visible.length?visible:draft.quick;
    $('wsExamples').replaceChildren(...examples.slice(0,draft.layout==='grid'?3:2).map(key=>{
      const item=document.createElement('div');item.append(icon(key),title(key));return item;
    }));
  }
  for(const [id,field,items] of [['wsScheme','scheme',schemes],['wsAccent','accent',accents],['wsLayout','layout',layouts]]){
    for(const [key,value] of Object.entries(items)){
      if(field==='accent'&&premiumAccents.includes(key)&&!personal.premium.active)continue;
      const b=button('',()=>{draft[field]=key;notice();look();bar()});
      b.dataset.field=field;b.dataset.value=key;
      if(field==='accent'){
        b.setAttribute('aria-label',value[0]);b.title=value[0];b.style.setProperty('--swatch',value[1]);b.innerHTML=tick;
      }else{
        if(field==='layout')b.innerHTML=svg(symbols[key]);
        else b.append(document.createElement('i'));
        b.append(value);
      }
      if(field==='accent'&&premiumAccents.includes(key))b.classList.add('ws-exclusive');
      $(id).append(b);
    }
  }
  $('wsHero').onclick=()=>{draft.hero=!draft.hero;look();bar();notice()};
  function choose(index){
    $('wsOptions').replaceChildren(...draft.order.map(key=>{
      const pos=draft.quick.indexOf(key);
      const b=button('',()=>{
        if(pos>=0)draft.quick[pos]=draft.quick[index];
        draft.quick[index]=key;
        draft.hidden=draft.hidden.filter(x=>x!==key);
        picker.close();menu();look();bar();notice();
        $('wsQuick').children[index].focus({preventScroll:true});
      });
      b.dataset.key=key;b.setAttribute('aria-pressed',String(index===pos));
      b.append(icon(key),title(key));
      if(pos>=0){const slot=document.createElement('small');slot.textContent=String(pos+1);b.append(slot)}
      return b;
    }));
    picker.showModal();$('wsOptions').scrollTop=0;
  }
  function menu(){
    $('wsQuick').replaceChildren(...draft.quick.map((key,index)=>{
      const b=button('',()=>choose(index));b.dataset.key=key;
      b.setAttribute('aria-label',(index+1)+'-tugma, '+serviceNames.get(key));
      b.append(icon(key),title(key));return b;
    }));
    const keys=draft.order.filter(k=>!draft.quick.includes(k));
    $('wsOrder').replaceChildren(...keys.map((key,i)=>{
      const row=document.createElement('div');row.dataset.key=key;
      const hidden=draft.hidden.includes(key);row.classList.toggle('ws-muted',hidden);
      row.append(icon(key),title(key));
      function control(sym,label,fn,disabled=false){
        const b=button('',()=>{
          fn();menu();bar();look();notice();
          const updated=$('wsOrder').querySelector('[data-key="'+key+'"]');
          updated.querySelector('[data-control="'+sym+'"]:not(:disabled)')?.focus({preventScroll:true});
          updated.scrollIntoView({block:'nearest'});
        });
        b.dataset.control=sym;b.disabled=disabled;b.innerHTML=svg(symbols[sym]);
        b.title=label;b.setAttribute('aria-label',serviceNames.get(key)+' · '+label);
        row.append(b);
      }
      function swap(j){
        const a=draft.order.indexOf(key),b=draft.order.indexOf(keys[j]);
        [draft.order[a],draft.order[b]]=[draft.order[b],draft.order[a]];
      }
      control('up','Yuqoriga',()=>swap(i-1),i===0);
      control('down','Pastga',()=>swap(i+1),i===keys.length-1);
      control(hidden?'reveal':'hide',hidden?'Ko‘rsatish':'Yashirish',()=>{
        draft.hidden=hidden?draft.hidden.filter(k=>k!==key):[...draft.hidden,key];
      });
      return row;
    }));
  }
  function render(){
    $('wsFirst').value=draft.first;$('wsLast').value=draft.last;
    profile();look();menu();bar();
  }
  $('wsReset').onclick=()=>{
    const d=defaults();
    for(const key of tab==='look'?['accent','scheme','layout','hero']:['order','hidden','quick'])draft[key]=d[key];
    render();notice(dirty()?'Dastlabki holat tanlandi. Tasdiqlash uchun saqlang.':'Dastlabki sozlamalar tanlangan.');
  };
  $('wsUndo').onclick=()=>{draft=structuredClone(saved);render();notice()};
  $('wsSave').onclick=async()=>{
    if(!signed)return signIn();
    if(busy)return;
    draft.first=draft.first.trim();draft.last=draft.last.trim();
    const patch=changes();
    if(!Object.keys(patch).length){render();return}
    if(!validatePatch(patch)){
      location.hash='profile';notice('Ism va familiyani kamida ikki harf bilan kiriting.',true);return;
    }
    const areas=[...document.querySelectorAll('#wsPanel [data-page],#wsTabs,#wsReset')];
    busy=true;bar();notice();for(const part of areas)part.inert=true;
    try{
      saved=await personal.save(patch);
      draft=structuredClone(saved);render();notice('O‘zgarishlar saqlandi.');
    }catch(e){notice(e.message,true)}
    finally{busy=false;bar();for(const part of areas)part.inert=false}
  };
  if(personal.error){
    $('wsLoading').textContent=personal.error.message+' ';
    $('wsLoading').append(button('Qayta urinish',()=>location.reload()));return;
  }
  watchClock((_,phase)=>$('wsPanel').dataset.phase=phase.id);
  $('wsLoading').hidden=true;$('wsContent').hidden=false;
  // Carry only the guest's unsaved appearance/menu choices across the one-time
  // login. The newly authenticated owner sees the draft and chooses to save it.
  if(!signed){
    window.addEventListener('site-settings-login',e=>{
      const patch=changes();
      if(dirty()&&validatePatch(patch)){
        try{sessionStorage.setItem('vibe.site.preview.'+e.detail,JSON.stringify(patch))}catch{}
      }
    });
  }else{
    const previewKey='vibe.site.preview.'+signed.id;
    try{
      const patch=JSON.parse(sessionStorage.getItem(previewKey));
      sessionStorage.removeItem(previewKey);
      if(validatePatch(patch)&&Object.keys(patch).every(k=>Object.hasOwn(defaults(),k))){
        Object.assign(draft,patch);
        draft.hidden=draft.hidden.filter(k=>!draft.quick.includes(k));
        if(dirty())notice('Tanlagan ko‘rinishingizni saqlashingiz mumkin.');
      }
    }catch{}
  }
  select();render();
  if(location.hash==='#emoji'&&signed&&personal.premium.active){
    history.replaceState(null,'','#profile');
    editEmoji();
  }
}
