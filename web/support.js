const labels={support:'Yordam',spam:'Spam',inappropriate:'Nomaqbul kontent',other:'Boshqa'};
const el=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e};
const button=(text,action)=>{const b=el('button',text);b.type='button';b.className='w-primary';b.onclick=action;return b};
const row=(...nodes)=>{const e=el('div');e.style.cssText='display:flex;flex-wrap:wrap;gap:.55rem;align-items:center;margin:.55rem 0';e.append(...nodes);return e;};
function select(options,aria){
 const s=el('select');s.setAttribute('aria-label',aria);for(const [id,title] of Object.entries(options)){const o=el('option',title);o.value=id;s.append(o);}return s;
}
const date=v=>v?new Date(v).toLocaleString('uz-UZ'):'';
export async function mountSupport(target,account,signIn,config={}){
 const admin=config.admin===true, signed=!!account;
 const live=config.isCurrent||(()=>target.isConnected);
 target.replaceChildren(el('h1',admin?'Murojaatlar':'Adminga yozish'));
 const status=el('p');status.setAttribute('role','status');
 target.append(el('p',admin?'Yordam so‘rovlari va shikoyatlarga shu yerdan javob bering.':'Murojaatlaringiz faqat sizga va administratorga ko‘rinadi. Parol yoki tasdiqlash kodini yozmang.'),status);
 const content=el('section');target.append(content);
 if(!signed){status.textContent='Murojaat yuborish uchun hisobingizga kiring.';content.append(button('Kirish',signIn));return;}
 const call=config.call||async function(action,extra={}){
   const r=await fetch('/api/site-support',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({action,...extra,initData:account.initData})});
   const data=await r.json().catch(()=>({}));if(!r.ok)throw Error(data.error||'Murojaat ochilmadi.');return data;
 };
 let generation=0,offset=0;
 const category=select({'':'Barcha turlar',...labels},'Murojaat turi');
 const state=select({'':'Barcha holatlar',open:'Ochiq',resolved:'Yopilgan'},'Holat');
 const unread=el('input');unread.type='checkbox';
 const unreadLabel=el('label');unreadLabel.append(unread,document.createTextNode(' Faqat o‘qilmagan'));
 const error=e=>{if(live())status.textContent=e.message||'So‘rov bajarilmadi.'};
 function form(action,options){
   const form=el('form'),input=el('textarea');
   input.required=true;input.maxLength=1000;input.rows=4;
   input.placeholder=action==='create'?'Murojaatingizni yozing':'Javob yozing';input.setAttribute('aria-label',input.placeholder);
   input.style.cssText='display:block;width:100%;margin:.6rem 0;';
   const cat=action==='create'?select(labels,'Murojaat turi'):null;
   const send=el('button',action==='create'?'Murojaat yuborish':'Yuborish');send.type='submit';send.className='w-primary';
   if(cat)form.append(cat);
   form.append(input,send);
   form.onsubmit=async e=>{
     e.preventDefault();if(!input.value.trim()||send.disabled)return;
     send.disabled=true;status.textContent='Yuborilmoqda…';
     try{
       const {ticket}=await call(action,{...options,text:input.value,...(cat?{category:cat.value}:{})});
       if(!live())return;
       status.textContent='';await detail(ticket.id,ticket);
     }catch(e){error(e);}finally{send.disabled=false;}
   };
   return form;
 }
 async function list(at=0){
   const n=++generation;offset=at;status.textContent='Yuklanmoqda…';
   try{
     const data=await call('list',{offset:at,...(admin?{category:category.value||null,status:state.value||null,unreadOnly:unread.checked}:{})});
     if(!live()||n!==generation)return;
     status.textContent='';
     const controls=row(button('Yangilash',()=>list(at)));
     if(admin)controls.prepend(category,state,unreadLabel);
     const previous=el('section'),title=el('h2',admin?'Kelgan murojaatlar':'Murojaatlarim');previous.append(title);
     if(!data.tickets?.length)previous.append(el('p','Bu sahifada murojaat yo‘q.'));
     for(const t of data.tickets||[]){
       const card=el('article');
       const open=button((t.unread?'● Yangi · ':'')+(labels[t.category]||'Murojaat')+' · '+(t.status==='resolved'?'Yopilgan':'Ochiq'),()=>detail(t.id));
       card.append(open,el('small',(admin?' Hisob: '+t.ownerId+' · ':' ')+date(t.updatedAt)),el('p',t.messages?.at(-1)?.text?.slice(0,160)||''));
       previous.append(card);
     }
     if(at||data.nextOffset!==null)previous.append(row(...(at?[button('← Oldingi',()=>list(Math.max(0,at-12)))]:[]),...(data.nextOffset!==null?[button('Keyingi →',()=>list(data.nextOffset))]:[])));
     content.replaceChildren(controls,...(admin?[]:[form('create',{})]),previous);
   }catch(e){if(n===generation)error(e);}
 }
 async function detail(id,supplied){
   const n=++generation;status.textContent='Yuklanmoqda…';
   try{
     let t=supplied||(await call('get',{id})).ticket;
     if(!live()||n!==generation)return;
     if(t.unread)t=(await call('read',{id})).ticket;
     if(!live()||n!==generation)return;
     status.textContent='';
     const menu=row(button('← Ro‘yxat',()=>list(offset)),button('Yangilash',()=>detail(id)));
     const header=el('h2',(labels[t.category]||'Murojaat')+' · '+(t.status==='resolved'?'Yopilgan':'Ochiq'));
     const chat=el('section');
     if(admin)chat.append(el('p','Hisob ID: '+t.ownerId));
     for(const m of t.messages){
       const entry=el('article');
       entry.append(el('b',m.from==='admin'?'Administrator':'Foydalanuvchi'),el('small',' · '+date(m.at)));
       const paragraph=el('p',m.text);paragraph.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;';entry.append(paragraph);chat.append(entry);
     }
     if(admin)menu.append(button(t.status==='resolved'?'Qayta ochish':'Murojaatni yopish',async()=>{
       if(!confirm(t.status==='resolved'?'Murojaat qayta ochilsinmi?':'Murojaat yopilsinmi?'))return;
       try{const r=await call(t.status==='resolved'?'reopen':'resolve',{id});await detail(id,r.ticket);}catch(e){error(e);}
     }));
     content.replaceChildren(menu,header,chat,...(t.status==='open'?[form('reply',{id})]:[]));
   }catch(e){if(n===generation)error(e);}
 }
 category.onchange=state.onchange=unread.onchange=()=>list(0);
 await list();
}
