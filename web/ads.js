const el=(tag,text,cls)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
const labels={pending:'Ko‘rib chiqilmoqda',quoted:'Narx taklif qilindi',accepted:'To‘lov tasdiqlanishi kutilmoqda',active:'E’lon qilingan',expired:'Muddati tugagan',rejected:'Rad etilgan',cancelled:'Bekor qilingan',stopped:'To‘xtatilgan'};
const money=n=>Number(n).toLocaleString('uz-UZ')+' so‘m';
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
 target.append(el('p',admin?'Buyurtmalarni tekshiring, narx belgilang. To‘lovni haqiqatan olgandan keyingina reklamani e’lon qiling.':'Mahsulot yoki xizmatingizni VibeGo’da reklama qiling. Narx administrator bilan kelishiladi.'),status);
 const call=config.call||(async(action,extra={})=>{
   const r=await fetch('/api/site-ads',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({action,...extra,initData:account?.initData})});
   const data=await r.json().catch(()=>({}));if(!r.ok)throw Error(data.error||'So‘rov bajarilmadi.');return data;
 });
 const listings=el('section'),orders=el('section');let offset=0;
 if(!admin){
   target.append(listings);
   listings.append(el('h2','Faol reklamalar'));
   publicItems().then(items=>{if(live())listings.replaceChildren(el('h2','Faol reklamalar'),...(items.length?items.map(publicCard):[el('p','Hozircha faol reklama yo‘q.')]))}).catch(()=>{if(live())listings.append(el('p','Reklamalar yuklanmadi.'));});
 }
 if(!admin&&!account){target.append(el('p','Reklama buyurtmasini berish uchun hisobingizga kiring.'),button('Kirish',()=>signIn('ads'),true));return;}
 const showError=e=>{if(live())status.textContent=e.message||'So‘rov bajarilmadi.'};
 function guarded(label,action,primary=false){
   const b=button(label,async()=>{if(b.disabled)return;b.disabled=true;try{await action()}catch(e){showError(e)}finally{b.disabled=false}},primary);
   return b;
 }
 if(!admin){
   const form=el('form',undefined,'ad-card');
   form.append(el('h2','Reklama buyurtmasi'));
   const title=field(form,'Sarlavha'),description=field(form,'Qisqa e’lon matni','textarea'),url=field(form,'Sayt yoki ijtimoiy tarmoq havolasi (ixtiyoriy)','input','url'),days=field(form,'Reklama muddati','select');
   title.required=description.required=true;title.maxLength=80;description.maxLength=300;description.rows=3;url.maxLength=500;url.placeholder='https://…';
   for(const count of [1,3,7,30]){const opt=el('option',count+' kun');opt.value=String(count);days.append(opt);}days.value='7';
   const send=el('button','Buyurtma yuborish','w-primary gold');send.type='submit';form.append(send);
   form.onsubmit=async e=>{
     e.preventDefault();if(send.disabled)return;send.disabled=true;
     try{await call('create',{title:title.value,description:description.value.replace(/\s+/g,' '),url:url.value,days:Number(days.value)});if(live()){form.reset();days.value='7';await load(0);status.textContent='Buyurtma yuborildi. Admin narxni belgilaydi.';}}
     catch(e){showError(e)}finally{send.disabled=false;}
   };
   target.append(form);
 }
 target.append(orders);
 async function load(at=0){
   const data=await call('list',{offset:at});if(!live())return;offset=at;
   orders.replaceChildren(el('h2',admin?'Reklama buyurtmalari':'Buyurtmalarim'),guarded('Yangilash',()=>load(at)));
   if(!data.items?.length)orders.append(el('p','Hozircha buyurtma yo‘q.'));
   for(const item of data.items||[]){
     const card=el('article',undefined,'ad-card');
     card.append(el('h3',item.title),el('p',item.description),el('small',(labels[item.status]||item.status)+' · '+item.days+' kun · '+dt(item.createdAt)));
     if(admin)card.append(el('p','Hisob: '+item.owner));
     if(item.price!=null)card.append(el('p','Narx: '+money(item.price)));
     if(item.note)card.append(el('p','Admin izohi: '+item.note));
     if(item.expiresAt)card.append(el('p','Amal qilish: '+dt(item.expiresAt)));
     if(item.url){const a=external(item.url,item.url);if(a)card.append(a);}
     const change=(label,action,extra={},confirmText=null)=>guarded(label,async()=>{
       if(confirmText&&!confirm(confirmText))return;
       await call(action,{id:item.id,...extra});await load(at);status.textContent='Buyurtma yangilandi.';
     },action==='publish'||action==='accept');
     if(admin&&['pending','quoted'].includes(item.status)){
       const form=el('form'),price=field(form,'Narx (UZS)','input','number'),note=field(form,'Mijozga izoh (ixtiyoriy)');
       price.min='1000';price.max='1000000000';price.step='1';price.required=true;price.value=item.price||'';note.maxLength=300;note.value=item.note||'';
       const save=el('button','Narx taklif qilish','gold');save.type='submit';form.append(save);
       form.onsubmit=async e=>{e.preventDefault();if(save.disabled)return;save.disabled=true;try{await call('quote',{id:item.id,price:Number(price.value),note:note.value});await load(at);status.textContent='Narx taklifi yuborildi.';}catch(e){showError(e)}finally{save.disabled=false;}};
       card.append(form);
     }
     if(admin&&item.status==='accepted')card.append(change('To‘lov olindi — E’lon qilish','publish',{paymentVerified:true},'To‘lov haqiqatan qabul qilinganini va e’lon matni/havolasi xavfsizligini tasdiqlaysizmi?'));
     if(admin&&item.status==='active')card.append(change('Reklamani to‘xtatish','stop',{},'Reklama ommaga ko‘rinmasinmi?'));
     if(!admin&&item.status==='quoted')card.append(change('Narxga roziman','accept',{price:item.price},'Narx '+money(item.price)+'. Hozir pul yechilmaydi. Rozimisiz?'));
     if(!admin&&item.status==='accepted'){const a=el('a','To‘lov bo‘yicha adminga yozish','ad-link');a.href='/sayt/support';card.append(a);}
     if(['pending','quoted','accepted'].includes(item.status))card.append(change(admin?'Rad etish':'Bekor qilish',admin?'reject':'cancel',{},'Buyurtmani yopasizmi?'));
     orders.append(card);
   }
   if(at)orders.append(guarded('← Oldingi',()=>load(Math.max(0,at-10))));
   if(data.nextOffset!=null)orders.append(guarded('Keyingi →',()=>load(data.nextOffset)));
 }
 try{await load(offset);}catch(e){showError(e);orders.append(guarded('Qayta urinish',()=>load(offset)));}
}
