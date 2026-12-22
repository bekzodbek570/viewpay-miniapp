const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
const labels={pending:'Ko‘rib chiqilmoqda',quoted:'Narx taklif qilindi',accepted:'To‘lov tasdiqlanishi kutilmoqda',active:'E’lon qilingan',expired:'Muddati tugagan',rejected:'Rad etilgan',cancelled:'Bekor qilingan',stopped:'To‘xtatilgan'};
const dt=v=>new Date(v).toLocaleDateString('uz-UZ');
const categories={service:'Xizmat',product:'Mahsulot',business:'Biznes',job:'Ish e’loni',realestate:'Uy-joy',education:'Ta’lim',event:'Tadbir',other:'Boshqa'};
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
function details(card,item,admin=false){
 if(item.category)card.append(el('small',categories[item.category]||'Boshqa'));
 if(item.company)card.append(el('p','Tashkilot: '+item.company));
 if(item.priceText)card.append(el('p','Narx: '+item.priceText));
 if(item.address)card.append(el('p','Manzil: '+item.address));
 if(item.advertiserName)card.append(el('p','Reklama egasi: '+item.advertiserName));
 if(item.phone&&/^\+?[0-9]{7,15}$/.test(item.phone)){
   const a=el('a','☎ '+item.phone,'ad-link');a.href='tel:'+item.phone;card.append(a);
 }
 if(typeof item.chatId==='string'&&/^[0-9A-HJKMNP-TV-Z]{16}$/.test(item.chatId)){
   if(admin){card.append(el('small','Vibe ID: '+item.chatId.match(/.{4}/g).join('-')));}
   else{const a=el('a','💬 Reklama egasiga yozish','ad-chat');a.href='/sayt/call#'+item.chatId;card.append(a);}
 }
}
function publicCard(item){
 const card=el('article',undefined,'ad-card');
 card.append(el('small','REKLAMA · Homiylik','ad-badge'),el('h3',item.title),el('p',item.description));
 details(card,item);const a=external(item.url,'Batafsil ↗');if(a)card.append(a);return card;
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
 const type=field(form,'Reklama turi','select');
 for(const [key,value] of Object.entries(categories)){const option=el('option',value);option.value=key;type.append(option);}
 const title=field(form,'Sarlavha'),company=field(form,'Tashkilot yoki do‘kon nomi (ixtiyoriy)'),description=field(form,'Batafsil reklama matni','textarea'),price=field(form,'Mahsulot yoki xizmat narxi (ixtiyoriy)'),address=field(form,'Manzil (ixtiyoriy)'),phone=field(form,'Reklama egasining telefon raqami (ixtiyoriy)','input','tel'),advertiser=field(form,'Reklama egasining Vibe ID, @taxallusi yoki taklif havolasi'),url=field(form,'Sayt yoki ijtimoiy tarmoq havolasi (ixtiyoriy)','input','url'),days=field(form,'Reklama muddati','select');
 title.required=description.required=advertiser.required=true;title.maxLength=80;company.maxLength=100;description.maxLength=600;description.rows=4;price.maxLength=70;address.maxLength=180;phone.maxLength=28;phone.placeholder='+998 yoki +7 …';advertiser.maxLength=160;advertiser.placeholder='XXXX-XXXX-XXXX-XXXX yoki @taxallus';url.maxLength=500;url.placeholder='https://…';
 form.append(el('small','Reklama egasi oldindan VibeGo chat profilini ochgan bo‘lishi kerak. Telefon va Vibe ID ommaga ko‘rinadi.'));
 const consent=field(form,'Reklama egasi ko‘rsatilgan kontaktlar ommaga chiqishiga rozi','input','checkbox');consent.required=true;
 for(const count of [1,3,7,30]){const opt=el('option',count+' kun');opt.value=String(count);days.append(opt);}days.value='7';
 const send=el('button','Reklamani e’lon qilish','gold');send.type='submit';form.append(send);
 form.onsubmit=async e=>{
   e.preventDefault();if(send.disabled)return;
   if(!consent.checked||!confirm('Reklama va uning egasining kontaktlari barcha VibeGo foydalanuvchilariga ko‘rsatilsinmi?'))return;
   send.disabled=true;
   try{await call('create',{title:title.value,description:description.value.replace(/\s+/g,' '),category:type.value,company:company.value,priceText:price.value,address:address.value,phone:phone.value,advertiser:advertiser.value,contactConsent:consent.checked,url:url.value,days:Number(days.value)});if(live()){form.reset();days.value='7';await load(0);status.textContent='Reklama e’lon qilindi.';}}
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
     details(card,item,true);if(item.expiresAt)card.append(el('p','Amal qilish: '+dt(item.expiresAt)));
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
