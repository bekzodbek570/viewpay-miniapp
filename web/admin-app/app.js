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
  const {stories=[]}=await legacy('stories','list');if(token!==run)return;
  if(!stories.length)target.append(el('p','Faol hikoyalar yo‘q.'));
  for(const s of stories){
    const row=el('article'),stats=el('div');row.append(el('h3',s.title||'Hikoya'),el('p',s.content||''),el('small','Amal qilish: '+format(s.expires_at)+' · '+Number(s.likes||0)+' ta yoqdi'));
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
    else if(tab==='dating')await datingPage(content,token);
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
