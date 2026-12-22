const $=id=>document.getElementById(id);
const el=(tag,value,cls)=>{const a=document.createElement(tag);if(value!==undefined)a.textContent=value;if(cls)a.className=cls;return a;};
const button=(text,action,cls='')=>{const b=el('button',text,cls);b.type='button';b.onclick=action;return b;};
const format=x=>{const y=Date.parse(x);return Number.isFinite(y)?new Date(y).toLocaleString('uz-UZ'):'—';};
const safeUrl=x=>{try{return new URL(x).protocol==='https:'}catch{return false}};
const actions=(...buttons)=>{const row=el('div',undefined,'actions');row.append(...buttons);return row;};
const message=el('p','','note');message.setAttribute('role','status');
const status=text=>{message.textContent=text;};
let account=null, installEvent=null, run=0;
const panel=$('panel'), nav=[...document.querySelectorAll('nav button')];
async function send(path,action,extra={}){
  const res=await fetch(path,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...extra,initData:account?.initData})});
  const data=await res.json().catch(()=>({}));if(!res.ok)throw Error(data.error||'Ma’lumot olinmadi.');return data;
}
const legacy=(service,action,extra)=>send('/admin-app/api/'+service,action,extra);
function task(b,fn){
  return async()=>{
    if(b.disabled)return;
    const active=run;b.disabled=true;
    try{await fn(active)}catch(e){if(active===run)status(e.message||'Amal bajarilmadi.')}
    finally{b.disabled=false}
  };
}
function control(text,fn,cls){
  const b=button(text,null,cls);b.onclick=task(b,fn);return b;
}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;});
window.addEventListener('appinstalled',()=>{$('install').hidden=true;$('installHelp').hidden=true;});
if(matchMedia('(display-mode: standalone)').matches||navigator.standalone)$('install').hidden=true;
$('install').onclick=async()=>{
  if(installEvent){const e=installEvent;installEvent=null;await e.prompt();return;}
  $('installHelp').hidden=false;$('installHelp').textContent='Chrome menyusi ⋮ → “Ilovani o‘rnatish” yoki “Bosh ekranga qo‘shish”. iPhone Safari’da: Ulashish → “Bosh ekranga qo‘shish”.';
};
navigator.serviceWorker?.register('/admin-app/sw.js',{scope:'/admin-app/'}).catch(()=>{});
function field(form,label,tag='input',type='text'){
  const wrap=el('label',label),input=el(tag);if(tag==='input')input.type=type;wrap.append(input);form.append(wrap);return input;
}
function heading(target,title,help){
  target.append(el('h2',title));if(help)target.append(el('p',help,'meta'));
}
async function storyPage(target,token){
  heading(target,'Hikoyalar','48 soatlik faol hikoyalarni boshqaring.');
  const form=el('form'),fields=el('fieldset'),drawer=el('details',undefined,'form');drawer.append(el('summary','Yangi hikoya joylash'),form);form.append(fields);target.append(drawer);
  const title=field(fields,'Sarlavha'),content=field(fields,'Matn','textarea'),url=field(fields,'HTTPS havola','input','url'),file=field(fields,'Rasm yoki video (3 MB gacha)','input','file');
  title.maxLength=100;content.maxLength=3000;file.accept='image/jpeg,image/png,image/webp,video/mp4,video/webm';
  const save=el('button','Joylash','gold');save.type='submit';fields.append(save);
  form.onsubmit=async e=>{
    e.preventDefault();if(fields.disabled)return;
    const chosen=file.files[0];if(!content.value.trim()&&!chosen){status('Matn yoki media kiriting.');return;}
    if(chosen&&(chosen.size>3*1024*1024||!file.accept.split(',').includes(chosen.type))){status('3 MB gacha mos rasm yoki video tanlang.');return;}
    if(url.value&&!safeUrl(url.value)){status('HTTPS havola kiriting.');return;}
    if(!confirm('Hikoya hammaga e’lon qilinsinmi?'))return;
    fields.disabled=true;
    try{
      let upload=null;
      if(chosen){
        const encoded=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result).split(',')[1]);r.onerror=()=>reject(Error('Media o‘qilmadi.'));r.readAsDataURL(chosen);});
        upload=await legacy('stories','upload',{mime_type:chosen.type,base64:encoded});
      }
      await legacy('stories','create',{title:title.value,content:content.value,link_url:url.value,media_type:chosen?(chosen.type.startsWith('image/')?'image':'video'):'none',media_url:upload?.url||''});
      if(token===run){await show('stories');status('Hikoya e’lon qilindi.');}
    }catch(error){if(token===run)status(error.message);}finally{fields.disabled=false;}
  };
  const {stories=[],legacyUnavailable,personalUnavailable}=await legacy('stories','list');if(token!==run)return;
  if(legacyUnavailable||personalUnavailable)target.append(el('p','Hikoyalarning bir qismi yuklanmadi. Yangilab ko‘ring.','note'));
  target.append(button('Yangilash',()=>show('stories')));
  if(!stories.length)target.append(el('p','Faol hikoyalar yo‘q.'));
  for(const s of stories){
    const row=el('article'),stats=el('div');row.append(el('h3',s.title||'Hikoya'),el('p',s.content||''),el('small','Amal qilish: '+format(s.expires_at)+' · '+Number(s.likes||0)+' ta yoqdi'));
    if(s.media_url&&safeUrl(s.media_url)&&['image','video'].includes(s.media_type)){
      const media=el(s.media_type==='image'?'img':'video');media.src=s.media_url;media.style.cssText='display:block;max-width:100%;max-height:300px;object-fit:contain;';
      if(s.media_type==='image'){media.alt='Hikoya rasmi';media.loading='lazy'}else{media.preload='metadata';media.controls=true;media.playsInline=true;}
      media.onerror=()=>{media.replaceWith(button('Media havolasini yangilash',()=>show('stories')))};row.append(media);
    }
    row.append(actions(control('Ko‘rishlar va fikrlar',async n=>{
      const d=await legacy('stories','admin_details',{story_id:s.id});if(n!==run)return;
      stats.replaceChildren(el('b','Ko‘rishlar: '+(d.views?.length||0)+' · Yoqdi: '+(d.likes?.length||0)+' · Izohlar: '+(d.comments?.length||0)));
      const list=el('ul');for(const c of (d.comments||[]).slice(0,100))list.append(el('li',(c.display_name||'Foydalanuvchi')+': '+c.content));stats.append(list);
    }),control('O‘chirish',async n=>{if(!confirm('Bu hikoya butunlay o‘chirilsinmi?'))return;await legacy('stories','delete',{story_id:s.id});if(n===run){row.remove();status('Hikoya o‘chirildi.');}},'danger')),stats);
    target.append(row);
  }
}
async function datingPage(target,token){
  heading(target,'Tanishuv','Profil holati, spam va Tanishuv Premium boshqaruvi.');
  const {profiles=[]}=await legacy('dating','admin_list');if(token!==run)return;
  target.append(el('p',profiles.length+' ta so‘nggi profil','meta'));
  for(const p of profiles){
    const row=el('article');row.append(el('h3',p.display_name||'Foydalanuvchi'),el('p',[p.city,p.age&&p.age+' yosh',String(p.telegram_id)].filter(Boolean).join(' · '),'meta'),
      el('small',[p.is_active?'Faol':'Yashirilgan',p.is_spam?'Spam':'',p.is_premium?'Premium':''].filter(Boolean).join(' · ')));
    const change=(title,action,params={},cls='')=>control(title,async n=>{
      if(!confirm(title+'?'))return;
      await legacy('dating',action,{target_id:String(p.telegram_id),...params});
      if(n===run){await show('dating');status('Profil yangilandi.');}
    },cls);
    row.append(actions(change(p.is_active?'Yashirish':'Faollashtirish','admin_hide',{hidden:!!p.is_active}),change(p.is_spam?'Spamdan chiqarish':'Spam deb belgilash','admin_spam',{is_spam:!p.is_spam}),
      ...(p.is_premium?[change('Tanishuv Premiumni bekor qilish','admin_premium_revoke')]:[...(p.premium_requested?[]:[change('Premium taklifini qayd etish','admin_premium_request')]),change('30 kunlik Tanishuv Premium berish','admin_premium_grant',{days:30})]),change('Profilni butunlay o‘chirish','admin_delete',{},'danger')));
    target.append(row);
  }
}
let activeFilmUpload=null;
const filmCategories=['O‘zbek kino','Tarjima kino','Multfilm','Hujjatli film','Boshqa'];
async function fileFingerprint(file){
 const sample=64*1024;
 const first=new Uint8Array(await file.slice(0,sample).arrayBuffer());
 const last=new Uint8Array(await file.slice(Math.max(0,file.size-sample)).arrayBuffer());
 const combined=new Uint8Array(first.length+last.length);
 combined.set(first);combined.set(last,first.length);
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',combined));
 return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
}
function directPut(url,body,signal,onProgress){
 if(new URL(url).protocol!=='https:')return Promise.reject(Error('Yuklash manzili noto‘g‘ri.'));
 return new Promise((resolve,reject)=>{
   if(signal.aborted){reject(Error('Yuklash to‘xtatildi.'));return;}
   const req=new XMLHttpRequest();
   req.open('PUT',url);req.timeout=180000;
   const cancel=()=>req.abort();signal.addEventListener('abort',cancel,{once:true});
   const clean=()=>signal.removeEventListener('abort',cancel);
   req.upload.onprogress=e=>onProgress(e.loaded);
   req.onload=()=>{clean();if(req.status>=200&&req.status<300)resolve();else reject(Error(req.status===413?'Ombor bu fayl hajmini qabul qilmadi.':'Video qismi yuklanmadi. Qayta urinib ko‘ring.'));};
   req.onerror=req.ontimeout=()=>{clean();reject(Error('Tarmoq uzildi. Xuddi shu faylni qayta tanlab davom eting.'));};
   req.onabort=()=>{clean();reject(Error('Yuklash to‘xtatildi.'));};
   req.send(body);
 });
}
async function filmsPage(target,token){
 heading(target,'Kinolar','Videoni telefondan yuklang. Qoralama faqat sizga ko‘rinadi.');
 const data=await send('/admin-app/api/films','list');
 if(token!==run)return;
 const call=(action,body)=>send('/admin-app/api/films',action,body);
 const cap=data.maxBytes>=1e9?'5 GB':'50 MB';
 const quota=data.quotaBytes>=1e9?'20 GB':'200 MB';
 const total=data.items.reduce((t,x)=>t+(x.bytes||x.pendingSize||0),0);
 const bytes=n=>n>=1e9?(n/1e9).toFixed(2)+' GB':(n/1e6).toFixed(1)+' MB';
 target.append(el('p','MP4 · Bitta film '+cap+' gacha · Ajratilgan joy: '+bytes(total)+' / '+quota+'.'));
 const eventLine=el('p');eventLine.setAttribute('role','status');target.append(eventLine);
 const form=el('form'), name=el('input'), desc=el('textarea'), category=el('select');
 name.required=true;name.maxLength=120;name.placeholder='Film nomi';name.setAttribute('aria-label','Film nomi');
 desc.maxLength=700;desc.placeholder='Qisqa tavsif';desc.setAttribute('aria-label','Film tavsifi');
 category.setAttribute('aria-label','Film turi');for(const c of filmCategories){const o=el('option',c);o.value=c;category.append(o);}
 let editing=null;
 const saveBtn=el('button','Qoralama yaratish');saveBtn.type='submit';form.append(name,desc,category,saveBtn);target.append(form);
 form.onsubmit=async e=>{
   e.preventDefault();saveBtn.disabled=true;
   try{await call(editing?'edit':'create',{id:editing||undefined,title:name.value,description:desc.value,category:category.value});await show('films');}
   catch(e){eventLine.textContent=e.message;}finally{saveBtn.disabled=false;}
 };
 for(const film of data.items){
   const row=el('article');row.className='item';
   const line=el('p');line.setAttribute('role','status');
   row.append(el('h3',film.title),el('p',film.category+' · '+(film.published?'E’lon qilingan':'Qoralama')+(film.bytes?' · '+bytes(film.bytes):'')),el('p',film.description),line);
   function action(label,fn){
     return button(label,async ev=>{try{await fn();}catch(e){line.textContent=e.message;}});
   }
   row.append(action('Tahrirlash',()=>{editing=film.id;name.value=film.title;desc.value=film.description;category.value=film.category;saveBtn.textContent='O‘zgarishni saqlash';name.focus();}));
   if(!film.bytes){
     const file=el('input');file.type='file';file.accept='video/mp4,.mp4';file.setAttribute('aria-label','MP4 filmni tanlash');
     const bar=el('progress');bar.max=100;bar.value=0;bar.hidden=true;bar.setAttribute('aria-label','Yuklash jarayoni');
     const pause=action('Vaqtincha to‘xtatish',()=>{activeFilmUpload?.abort()});pause.hidden=true;
     const upload=action(film.uploadPending?'Davom ettirish':'Videoni yuklash',async()=>{
       if(activeFilmUpload)throw Error('Boshqa video yuklanmoqda.');
       const selected=file.files[0];if(!selected)throw Error('Telefondan MP4 faylni tanlang.');
       if(selected.size<=16||selected.size>data.maxBytes)throw Error('MP4 fayl '+cap+' dan oshmasin.');
       const head=new Uint8Array(await selected.slice(0,12).arrayBuffer());
       if(String.fromCharCode(...head.slice(4,8))!=='ftyp')throw Error('Fayl MP4 formatida emas.');
       const control=new AbortController();activeFilmUpload=control;upload.disabled=true;pause.hidden=false;bar.hidden=false;
       const progress=n=>{bar.value=Math.min(100,Math.floor(n/selected.size*100));line.textContent='Yuklanmoqda: '+bar.value+'%';};
       try{
         const plan=await call('prepare-upload',{id:film.id,bytes:selected.size,fingerprint:await fileFingerprint(selected)});
         if(plan.mode==='multipart'){
           if(!plan.completed){
             const existing=new Set(plan.parts);
             for(let offset=0,i=1;offset<selected.size;offset+=plan.partBytes,i++){
               if(control.signal.aborted)throw Error('Yuklash to‘xtatildi. Shu MP4 bilan davom ettirishingiz mumkin.');
               const last=Math.min(offset+plan.partBytes,selected.size);
               if(existing.has(i)){progress(last);continue;}
               const {url}=await call('part-url',{id:film.id,part:i});
               await directPut(url,selected.slice(offset,last),control.signal,n=>progress(offset+n));
               progress(last);
             }
           }
           await call('complete-multipart',{id:film.id});
         }else{
           const formData=new FormData();formData.append('cacheControl','0');formData.append('',selected.slice(0,selected.size,'video/mp4'),'film.mp4');
           await directPut(plan.url,formData,control.signal,progress);
           await call('finish-upload',{id:film.id});
         }
         if(token===run)await show('films');
       }finally{activeFilmUpload=null;upload.disabled=false;pause.hidden=true;}
     });
     row.append(file,upload,pause,bar);
     if(film.uploadPending&&film.storage==='s3')row.append(action('Yuklashni bekor qilish',async()=>{
       if(activeFilmUpload)throw Error('Avval yuklashni to‘xtating.');
       if(!confirm('Yuklangan qismlar o‘chirilsinmi?'))return;
       await call('cancel-upload',{id:film.id});await show('films');
     }));
     if(film.uploadPending&&film.storage!=='s3')row.append(action('Yuklangan faylni tekshirish',async()=>{await call('finish-upload',{id:film.id});await show('films');}));
   }else if(!film.published){
     const rights=el('input');rights.type='checkbox';
     const label=el('label');label.append(rights,document.createTextNode(' Bu filmni tarqatish huquqim bor.'));
     row.append(label,action('E’lon qilish',async()=>{
       if(!rights.checked)throw Error('Tarqatish huquqini tasdiqlang.');
       if(!confirm('Film VibeGo foydalanuvchilariga ko‘rinsinmi?'))return;
       await call('publish',{id:film.id,rights:true});await show('films');
     }));
   }
   if(film.published)row.append(action('Yashirish',async()=>{await call('hide',{id:film.id});await show('films');}));
   else row.append(action('O‘chirish',async()=>{
     if(!confirm('Qoralama va video butunlay o‘chirilsinmi?'))return;
     await call('remove',{id:film.id});await show('films');
   }));
   target.append(row);
 }
}
async function usersPage(target,token){
 heading(target,'Foydalanuvchilar','Sayt va Telegram bo‘yicha hisoblar. Bitta hisob ikki manbada uchrasa, umumiy hisobga bir marta kiradi.');
 const stats=el('div'),form=el('form'), filters=el('select'),id=el('input'),go=el('button','Qidirish'), list=el('div'), msg=el('p');
 const labels={all:'Barcha hisoblar',website:'Sayt: profil tugallangan',telegram:'Telegram: profil tugallangan',unknown:'Profil manbasi noma’lum',starts:'Botga /start berganlar',legacy:'Telegram arxivi'};
 for(const [key,label] of Object.entries(labels)){const opt=el('option',label);opt.value=key;filters.append(opt);}
 filters.setAttribute('aria-label','Manba');
 id.placeholder='Hisob ID';id.maxLength=37;id.setAttribute('aria-label','Hisob ID');
 go.type='submit';form.append(filters,id,go);msg.setAttribute('role','status');
 target.append(stats,form,msg,list);
 const fmt=x=>x?format(x):'Qayd etilmagan';
 let request=0;
 async function read(offset=0){
   const current=++request;
   msg.textContent='Yuklanmoqda…';
   try{
     const data=await send('/admin-app/api/users','list',{offset,filter:filters.value,id:id.value.trim()});
     if(token!==run||current!==request)return;
     const c=data.counts||{};
     const totals=[
       ['Noyob hisoblar',c.accounts],['Tugallangan profillar',c.completed],
       ['Saytda ro‘yxatdan o‘tgan',c.website],['Telegram Mini App’da ro‘yxatdan o‘tgan',c.telegram],
       ['Manbasi noma’lum eski profillar',c.unknown],['Botga /start bergan noyob hisoblar',c.starts],
       ['Profilni tugatgan va botga ham kirgan',c.overlap],['Telegram arxividagi hisoblar',c.legacy]
     ];
     stats.replaceChildren(...totals.map(([key,n])=>el('p',key+': '+(n??'Manba mavjud emas'))));
     if(data.partial)stats.append(el('p','Hisob qisman: ayrim manbalar olinmadi yoki 2 500 yozuvlik tekshiruv chegarasi bor.'));
     stats.append(el('small','/start bosish ro‘yxatdan o‘tish degani emas. IP faqat saytda oxirgi 30 kunda qayd etilganda ko‘rinadi.'));
     list.replaceChildren();msg.textContent=data.items.length?'':'Hisob topilmadi.';
     for(const row of data.items){
       const card=el('article',undefined,'item');
       const source={website:'Sayt',telegram:'Telegram Mini App',unknown:'Manba noma’lum'}[row.source];
       card.append(el('h3',row.name||(row.username?'@'+row.username:'Ism qayd etilmagan')),el('p','Hisob ID: '+row.id));
       if(row.name&&row.username)card.append(el('p','Telegram: @'+row.username));
       if(row.completed)card.append(el('p','Ro‘yxatdan o‘tish: '+(source||'Manba noma’lum')+' · '+fmt(row.registeredAt)));
       else card.append(el('p','VibeGo profili tugallangani qayd etilmagan.'));
       if(row.botStart)card.append(el('p','Botdagi so‘nggi /start: '+fmt(row.botLast)));
       if(row.legacy)card.append(el('p','Telegram arxivi: '+fmt(row.legacyDate)));
       card.append(el('p',row.ip?'Saytda qayd etilgan IP: '+row.ip+(row.country?' · '+row.country+' (taxminiy)':''):'IP: '+(row.botStart?'Telegram bot IP bermaydi; saytda qayd etilmagan.':'Saytda qayd etilmagan.')));
       if(row.lastSeen)card.append(el('p','Saytdagi oxirgi faollik: '+fmt(row.lastSeen)));
       list.append(card);
     }
     if(offset)list.append(button('← Oldingi',()=>read(Math.max(0,offset-25))));
     if(data.next!==null)list.append(button('Keyingi →',()=>read(data.next)));
   }catch(e){if(token===run&&current===request)msg.textContent=e.message;}
 }
 form.onsubmit=e=>{e.preventDefault();void read();};filters.onchange=()=>read();
 await read();
}
async function servicesPage(target,token){
 heading(target,'Xizmatlar','Bu sozlamalar faqat VibeGo saytiga ta’sir qiladi. Telegram botidagi bo‘limlar o‘zgarmaydi.');
 const {items}=await send('/admin-app/api/service-controls','list');
 if(run!==token)return;
 for(const svc of items){
   const item=el('article',undefined,'item');
   const label=el('h3',svc.label);
   const detail=el('small',svc.enabled?'Yoqilgan':'Vaqtincha o‘chirilgan');
   const message=el('p');message.setAttribute('role','status');
   const change=button(svc.enabled?'O‘chirish':'Yoqish',async()=>{
     if(change.disabled)return;
     const enabled=!svc.enabled;
     if(!enabled&&!confirm(svc.label+' saytda vaqtincha o‘chirilsinmi?'))return;
     change.disabled=true;
     try{
       const reply=await send('/admin-app/api/service-controls','set',{id:svc.id,enabled});
       if(token!==run)return;
       const next=reply.items.find(x=>x.id===svc.id);
       if(!next)throw Error('Yangi holat tasdiqlanmadi.');
       svc.enabled=next.enabled;
       detail.textContent=svc.enabled?'Yoqilgan':'Vaqtincha o‘chirilgan';
       change.textContent=svc.enabled?'O‘chirish':'Yoqish';
       message.textContent='Saqlandi.';
     }catch(e){if(token===run)message.textContent=e.message;}finally{change.disabled=false;}
   });
   item.append(label,actions(detail,change),message);target.append(item);
 }
}
async function statsPage(target,token){
 heading(target,'Bugungi faollik','Soatlar Toshkent vaqti bilan. Statistika faqat hisoblash yoqilgandan keyingi sayt tashriflarini qamrab oladi.');
 const data=await send('/admin-app/api/stats','today');if(token!==run)return;
 target.append(el('p',data.date),el('p','Sahifa ochilishlari: '+data.opens),el('p','Faol ro‘yxatdan o‘tgan noyob hisoblar: '+(data.active===null?'Qayd etilmagan':data.active+(data.activeAtLeast?'+':''))));
 if(!data.firstAt)target.append(el('p','Bugun hali kuzatilgan faollik yo‘q.'));
 const list=el('ul');for(const svc of data.items)list.append(el('li',svc.label+': '+svc.opens));target.append(list);
 target.append(button('Yangilash',()=>show('stats')));
}
async function premiumPage(target,token){
  heading(target,'Premium va V Coin','Saytdagi amaldagi Premium tariflari. O‘zgarish foydalanuvchilarga ko‘rinadi.');
  const {plans,revision}=await send('/admin-app/api/premium','plans');if(token!==run)return;
  if(!Array.isArray(plans)||!plans.length)throw Error('Tariflar topilmadi.');
  const form=el('form'),inputs=plans.map(p=>{const f=field(form,p.months+' oy · V Coin','input','number');f.min='1';f.max='100000000';f.step='1';f.required=true;f.value=p.price;return f;});
  const submit=el('button','Tariflarni saqlash','gold');submit.type='submit';form.append(submit);target.append(form);
  form.onsubmit=e=>{
    e.preventDefault();void task(submit,async n=>{
      const prices=inputs.map(i=>Number(i.value));
      if(!prices.every(p=>Number.isSafeInteger(p)&&p>0&&p<=100000000))throw Error('Narxlarni tekshiring.');
      if(!confirm('Yangi Premium tariflari saqlansinmi?'))return;
      await send('/admin-app/api/premium','prices',{revision,prices});
      if(n===run){await show('premium');status('Tariflar saqlandi.');}
    })();
  };
}
async function overviewPage(target,token){
  heading(target,'Umumiy holat','Saytning joriy holati va mavjud boshqaruv ma’lumotlari.');
  const requests=await Promise.allSettled([
    fetch('/health',{cache:'no-store'}).then(async r=>{if(!r.ok)throw Error('Health');return r.json();}),
    send('/admin-app/api/referrals','admin',{offset:0}),
    send('/admin-app/api/moderation','list',{offset:0,scope:'blocked'}),
  ]);
  if(token!==run)return;
  const [health,referrals,blocked]=requests.map(r=>r.status==='fulfilled'?r.value:null);
  const rows=[
    ['Sayt serveri',health?.ok?'Ishlayapti':'Holatni tekshirib bo‘lmadi'],
    ['Telegram ulanishi',health?health.telegramConfigured?'Sozlangan':'Sozlanmagan':'Ma’lum emas'],
    ['Ro‘yxatdan o‘tgan hisoblar',referrals?(String(referrals.total)+(referrals.totalTruncated?'+':'')):'Ma’lum emas'],
    ['Taklif orqali ro‘yxatdan o‘tganlar',referrals?(String(referrals.referrals)+(referrals.rankingTruncated?'+':'')):'Ma’lum emas'],
    ['Bloklangan hisoblar',blocked?.items?(String(blocked.items.length)+(blocked.next!=null?'+':'')):'Ma’lum emas']
  ];
  for(const [label,value] of rows){
    const row=el('article');row.append(el('small',label),el('h3',value));target.append(row);
  }
  target.append(button('Yangilash',()=>show('overview')));
}
async function show(tab){
  history.replaceState(null,'','#'+tab);const token=++run;
  for(const b of nav)b.setAttribute('aria-pressed',String(b.dataset.tab===tab));
  const content=el('div');panel.replaceChildren(message,content);status('Yuklanmoqda…');
  try{
    if(tab==='overview')await overviewPage(content,token);
    else if(tab==='safety'){const m=await import('/web/moderation.js');if(token===run)m.mountModerationPanel(content,account,{endpoint:'/admin-app/api/moderation'});}
    else if(tab==='referrals'){const m=await import('/web/referrals.js');if(token===run)m.mountReferralReport(content,account,true,{endpoint:'/admin-app/api/referrals'});}
    else if(tab==='stories')await storyPage(content,token);
    else if(tab==='live'){content.append(el('h2','Jonli efir'),el('p','Efirni faqat egasi boshlaydi. VibeGo saytiga o‘tib o‘sha Google hisobingiz bilan kiring. Joriy sinov: 4 tomoshabin, 10 daqiqa.'));const link=el('a','Jonli efirni ochish →');link.href='/sayt/live';content.append(link);}
    else if(tab==='dating')await datingPage(content,token);
    else if(tab==='stats')await statsPage(content,token);
    else if(tab==='services')await servicesPage(content,token);
    else if(tab==='ads'){const m=await import('/web/ads.js');if(token===run)await m.mountAds(content,account,()=>{},{admin:true,isCurrent:()=>token===run,call:(action,extra)=>send('/admin-app/api/ads',action,extra)});}
    else if(tab==='support'){const m=await import('/web/support.js');if(token===run)await m.mountSupport(content,account,()=>{},{admin:true,isCurrent:()=>token===run,call:(action,extra)=>send('/admin-app/api/support',action,extra)});}
    else if(tab==='users')await usersPage(content,token);
    else if(tab==='films')await filmsPage(content,token);
    else if(tab==='premium')await premiumPage(content,token);
    if(token===run)status('');
  }catch(e){if(token===run){status(e.message||'Bo‘lim ochilmadi.');content.append(button('Qayta urinish',()=>show(tab)));}}
}
for(const b of nav)b.onclick=()=>show(b.dataset.tab);
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
async function setupGoogle(){
  try{
    const response=await fetch('/admin-app/api/google-config',{cache:'no-store'});
    if(!response.ok)return;
    const {config}=await response.json();if(!config)return;
    const {initGoogleSignIn}=await import('/web/firebase-google.js');
    const verifyGoogle=initGoogleSignIn(config);
    const google=$('google');google.hidden=false;
    google.onclick=async()=>{
      google.disabled=true;$('access').textContent='Google hisobi tekshirilmoqda…';
      try{
        const idToken=await verifyGoogle();
        const response=await fetch('/admin-app/api/google-session',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({idToken})});
        const data=await response.json().catch(()=>({}));
        if(!response.ok)throw Error(data.error||'Google orqali kirib bo‘lmadi.');
        await open();
      }catch(e){$('access').textContent=e.message;}finally{google.disabled=false;}
    };
  }catch{$('access').textContent='Google kirishi yuklanmadi. Sahifani yangilang.';}
}
async function open(){
  try{
    const response=await fetch('/admin-app/api/session',{credentials:'same-origin',cache:'no-store'});
    const data=await response.json().catch(()=>({}));
    if(!response.ok||!data.account){
      $('access').textContent=data.error||'Administrator hisobi tekshirilmadi.';
      $('signin').hidden=false;
      void setupGoogle();
      return;
    }
    account=data.account;$('gate').hidden=true;$('workspace').hidden=false;
    const tab=location.hash.slice(1);await show(nav.some(b=>b.dataset.tab===tab)?tab:'overview');
  }catch{$('access').textContent='Ulanish uzildi. Sahifani yangilang.';}
}
void open();
