const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
const labels={pending:'Ko‘rib chiqilmoqda',quoted:'Narx taklif qilindi',accepted:'To‘lov tasdiqlanishi kutilmoqda',active:'E’lon qilingan',expired:'Muddati tugagan',rejected:'Rad etilgan',cancelled:'Bekor qilingan',stopped:'To‘xtatilgan'};
const dt=v=>new Date(v).toLocaleDateString('uz-UZ');
function button(label,fn,primary=false){const b=el('button',label,primary?'w-primary gold':'');b.type='button';b.onclick=fn;return b;}
function field(form,label,tag='input',type='text'){
 const wrapper=el('label',label,'ad-field'),input=el(tag);if(tag==='input')input.type=type;
 wrapper.append(input);form.append(wrapper);return input;
}
function external(url,label){
 try{const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password)return null;
 const a=el('a',label,'ad-link');a.href=u.href;a.target='_blank';a.rel='noopener noreferrer sponsored';return a;
 }catch{return null;}
}
function publicCard(item){
 const card=el('article',undefined,'ad-card');
 card.append(el('small','REKLAMA · Homiylik','ad-badge'),el('h3',item.title),el('p',item.description));
 const a=external(item.url,'Batafsil ↗');if(a)card.append(a);return card;
}
async function publicItems(){
 const r=await fetch('/api/site-ads-public',{cache:'no-store',signal:AbortSignal.timeout(6000)});
 if(!r.ok)throw Error('Reklamalar yuklanmadi.');
 return (await r.json()).items||[];
}
export async function mountHomeAd(target){
 if(!target||target.dataset.loading)return;
 target.dataset.loading='1';
 try{
   const items=await publicItems();
   if(!target.isConnected)return;
   target.hidden=true;target.replaceChildren();if(!items.length)return;
   target.replaceChildren(publicCard(items[Math.floor(Math.random()*items.length)]));target.hidden=false;
 }catch{}finally{delete target.dataset.loading;}
}
export async function mountAds(target,account,signIn,config={}){
 const admin=config.admin===true,live=config.isCurrent||(()=>target.isConnected);
 target.replaceChildren(el('h1',admin?'Reklamalar':'📣 VibeGo Reklama'));
 const status=el('p');status.setAttribute('role','status');
 if(!admin){
   // Visitors, signed in or not, see only active ads. No form, no login
   // prompt, no account API, no advertising management controls.
   const listings=el('section');
   target.append(listings);
   listings.append(el('h2','Faol reklamalar'));
   try{
     const items=await publicItems();
     if(live())listings.replaceChildren(el('h2','Faol reklamalar'),...(items.length?items.map(publicCard):[el('p','Hozircha faol reklama yo‘q.')]));
   }catch{if(live())listings.append(el('p','Reklamalar yuklanmadi.'),button('Qayta urinish',()=>mountAds(target,account,signIn,config)));}
   return;
 }
 target.append(el('p','Reklamani faqat administrator joylaydi. Faol reklama bosh sahifada va Reklama bo‘limida ko‘rinadi.'),status);
 const call=config.call;
 const orders=el('section');
 const showError=e=>{if(live())status.textContent=e.message||'So‘rov bajarilmadi.'};
 function guarded(label,action,primary=false){
   const b=button(label,async()=>{if(b.disabled)return;b.disabled=true;try{await action()}catch(e){showError(e)}finally{b.disabled=false}},primary);
   return b;
 }
 const form=el('form',undefined,'ad-card');
 form.append(el('h2','Yangi reklama joylash'));
 const title=field(form,'Sarlavha'),description=field(form,'Qisqa e’lon matni','textarea'),url=field(form,'Sayt yoki ijtimoiy tarmoq havolasi (ixtiyoriy)','input','url'),days=field(form,'Reklama muddati','select');
 title.required=description.required=true;title.maxLength=80;description.maxLength=300;description.rows=3;url.maxLength=500;url.placeholder='https://…';
 for(const count of [1,3,7,30]){const opt=el('option',count+' kun');opt.value=String(count);days.append(opt);}days.value='7';
 const send=el('button','Reklamani e’lon qilish','gold');send.type='submit';form.append(send);
 form.onsubmit=async e=>{
   e.preventDefault();if(send.disabled)return;
   if(!confirm('Reklama barcha VibeGo foydalanuvchilariga ko‘rsatilsinmi?'))return;
   send.disabled=true;
   try{await call('create',{title:title.value,description:description.value.replace(/\s+/g,' '),url:url.value,days:Number(days.value)});if(live()){form.reset();days.value='7';await load(0);status.textContent='Reklama e’lon qilindi.';}}
   catch(e){showError(e)}finally{send.disabled=false;}
 };
 target.append(form,orders);
 async function load(at=0){
   const data=await call('list',{offset:at});if(!live())return;
   orders.replaceChildren(el('h2','Joylangan reklamalar'),guarded('Yangilash',()=>load(at)));
   if(!data.items?.length)orders.append(el('p','Hozircha reklama yo‘q.'));
   for(const item of data.items||[]){
     const card=el('article',undefined,'ad-card');
     card.append(el('h3',item.title),el('p',item.description),el('small',(labels[item.status]||item.status)+' · '+item.days+' kun · '+dt(item.createdAt)));
     if(item.expiresAt)card.append(el('p','Amal qilish: '+dt(item.expiresAt)));
     if(item.url){const a=external(item.url,item.url);if(a)card.append(a);}
     const change=(label,action,confirmText)=>guarded(label,async()=>{
       if(!confirm(confirmText))return;
       await call(action,{id:item.id});await load(at);status.textContent='Reklama yangilandi.';
     });
     if(item.status==='active')card.append(change('Reklamani to‘xtatish','stop','Reklama ommaga ko‘rinmasinmi?'));
     if(['pending','quoted','accepted'].includes(item.status))card.append(change('Eski buyurtmani yopish','reject','Eski buyurtma yopilsinmi?'));
     orders.append(card);
   }
   if(at)orders.append(guarded('← Oldingi',()=>load(Math.max(0,at-10))));
   if(data.nextOffset!=null)orders.append(guarded('Keyingi →',()=>load(data.nextOffset)));
 }
 try{await load();}catch(e){showError(e);orders.append(guarded('Qayta urinish',()=>load()));}
}
