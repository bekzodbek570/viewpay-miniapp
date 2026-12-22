
const el=(tag,text='',cls='')=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e};
const date=v=>{const n=typeof v==='number'?v:Date.parse(v);return Number.isFinite(n)?new Date(n).toLocaleString('uz-UZ'):'Ma’lum emas'};
const country=v=>{if(typeof v!=='string'||! /^[A-Z]{2}$/.test(v))return 'Ma’lum emas';try{return new Intl.DisplayNames(['uz'],{type:'region'}).of(v)||v}catch{return v}};
const provider={google:'Google',telegram:'Telegram',email:'Email',passkey:'Kirish kaliti',website:'Sayt'};
const signalText={shared_ip:'Bir IP manzildan bir nechta hisob',many_accounts:'Bir IP manzildan ko‘p hisob',rapid_requests:'Juda tez-tez so‘rov yuborilgan',high_activity:'Juda ko‘p faollik',frequent_ip_change:'IP tez-tez o‘zgargan',recently_created:'Yangi hisob',rate_limited:'So‘rovlar chegarasidan oshgan',multiple_ip:'Bir necha IP manzil',rapid_activity:'Tez-tez so‘rov'};
const admin='8728511614';
export function mountModerationPanel(page,account,{endpoint='/api/site-moderation'}={}){
  page.replaceChildren();
  if(String(account?.initDataUnsafe?.user?.id)!==admin){page.append(el('p','Faqat administrator uchun.'));return;}
  const heading=el('h2','Ulangan foydalanuvchilar'),help=el('p','30 kungacha oxirgi IP, ulanish vaqti va taxminiy mamlakat. IP GPS emas va bir xil IP manzildan bir necha odam foydalanishi mumkin. Rossiya IP’si hozir yoki oxirgi 30 kunda ko‘ringan hisoblar uchun VPN/IP istisnosi amal qiladi. VPN tufayli mamlakat o‘zgarishi mumkin, bu VPNning aniq isboti emas. Spam va firibgarlik barcha mamlakatlarda alohida tekshiriladi.','w-mod-explain');
  const status=el('p','Yuklanmoqda…','w-ref-status');status.setAttribute('role','status');
  const cards=el('div','','w-mod-rows'), controls=el('div','','w-mod-controls'),search=el('input');search.type='search';search.placeholder='Vibe ID bo‘yicha qidiring';search.setAttribute('aria-label','Foydalanuvchi Vibe ID');
  const form=el('form','','w-mod-search');form.append(search);
  const make=(label,fn)=>{const b=el('button',label,'w-ref-button');b.type='button';b.onclick=fn;return b};
  const find=el('button','Qidirish','w-ref-button');find.type='submit';form.append(find);
  const refresh=make('Yangilash',()=>load(false)), all=make('Barcha foydalanuvchilar',()=>{search.value='';offset=0;load(false)}), blockedOnly=make('Bloklanganlar',()=>{selected=null;search.value='';scope='blocked';offset=0;load(false)});
  const nav=el('div','','w-ref-pagination');const suspicious=make('⚠ Shubhalilar',()=>{selected=null;search.value='';scope='suspicious';offset=0;load(false)}),networks=make('IP bloklari',()=>{selected=null;search.value='';scope='network';offset=0;load(false)});controls.append(refresh,all,suspicious,blockedOnly,networks);
  page.append(heading,help,form,controls,status,cards,nav);
  let offset=0,loading=false,selected=null,scope='activity';
  async function request(action,extra={}){
    const response=await fetch(endpoint,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...extra,initData:account.initData})});
    const result=await response.json().catch(()=>({}));if(!response.ok||!result.ok)throw Error(result.error||'Ma’lumot olinmadi.');return result;
  }
  function line(label,value){const row=el('div','','w-mod-field');row.append(el('span',label),el('strong',value));return row}
  function confirmChange(item,block){
    const dialog=el('dialog','','w-dialog w-mod-dialog');
    const title=el('h2',block?'Hisobni bloklash':'Hisobni blokdan chiqarish');
    const description=el('p',(item.name||'Vibe foydalanuvchisi')+' · '+item.id+(block?' — hisobidan kirish va himoyalangan amallar to‘xtatiladi.':' — yana hisobiga kirishi mumkin.'));
    const select=el('select');select.setAttribute('aria-label','Bloklash sababi');
    for(const v of ['Spam','Firibgarlik','Haqorat','Soxta profil','Boshqa']){const o=el('option',v);o.value=v;select.append(o)}
    const notice=el('p');notice.setAttribute('role','status');
    const cancel=make('Bekor qilish',()=>dialog.close()),yes=make(block?'Bloklashni tasdiqlash':'Blokdan chiqarish',async()=>{
      yes.disabled=true;cancel.disabled=true;
      try{await request(block?'block':'unblock',{id:item.id,...(block?{reason:select.value}:{})});dialog.close();await load(!!selected)}
      catch(e){notice.textContent=e.message;yes.disabled=false;cancel.disabled=false;}
    });
    if(block)yes.classList.add('w-mod-danger');
    dialog.append(title,description);if(block)dialog.append(el('label','Sabab'),select);dialog.append(notice,yes,cancel);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
  }
  function card(item){
    const card=el('section','','w-mod-card'),top=el('div','','w-mod-top');
    const flagged=Array.isArray(item.signals)&&item.signals.length>0;
    const title=el('h3',item.name||'Vibe foydalanuvchisi'),badge=el('span',item.blocked?'Bloklangan':flagged?'⚠ Shubhali':'Bloklanmagan','w-mod-badge');
    badge.dataset.flagged=String(flagged);card.dataset.flagged=String(flagged&&!item.blocked);
    badge.dataset.blocked=String(Boolean(item.blocked));top.append(title,badge);card.append(top,el('small','Vibe ID: '+item.id));
    const details=el('div','','w-mod-details');
    details.append(line('Kirish usuli',provider[item.provider]||'Ma’lum emas'),line('Oxirgi faollik',date(item.lastSeen)),line('IP manzili',item.ip||'Saqlanmagan'),line('Mamlakat (taxminiy)',country(item.country)));
    if(item.registeredAt)details.append(line('Ro‘yxatdan o‘tgan',date(item.registeredAt)));
    card.append(details);
    if(item.vpnExempt)card.append(el('div',item.manualRussia?'🇷🇺 Rossiya · admin VPN istisnosi':'🇷🇺 Rossiya · VPN/IP istisnosi faol','w-mod-signals'));
    if(item.id!==admin){const b=make(item.manualRussia?'Rossiya istisnosini olib tashlash':'Rossiya VPN istisnosini belgilash',async()=>{if(!window.confirm(item.manualRussia?'Qo‘lda berilgan istisno olib tashlansinmi?':'Bu hisob Rossiyada ekanini bilsangiz, VPN/IP istisnosini berishni tasdiqlang. Spam uchun hisob bloklanishi mumkin.'))return;try{await request(item.manualRussia?'russia-unexempt':'russia-exempt',{id:item.id});await load(!!selected)}catch(e){status.textContent=e.message}});card.append(b)}
    const signals=Array.isArray(item.signals)?item.signals:[], flags=el('div','','w-mod-signals');
    if(signals.length){flags.append(el('b','Tekshirish belgilari'));for(const signal of signals)flags.append(el('span',signalText[signal]||String(signal)));}
    else flags.append(el('span','So‘rov cheklovi bo‘yicha spam signali yo‘q.'));
    card.append(flags);
    if(item.blocked&&item.reason)card.append(el('p','Sabab: '+item.reason));
    if(item.id!==admin){const b=make(item.blocked?'Blokdan chiqarish':'Bloklash',()=>confirmChange(item,!item.blocked));if(!item.blocked)b.classList.add('w-mod-danger');card.append(b);}
    else card.append(el('small','Administrator hisobi'));
    if(item.id!==admin&&item.ip&&!item.vpnExempt){
      if(item.networkBlockedUntil)card.append(el('p','IP bloklangan: '+date(item.networkBlockedUntil)),make('IP blokini olib tashlash',()=>networkChange(item.ip,false,item.id)));
      else{const ipButton=make('IP’ni 24 soatga bloklash',()=>networkChange(item.ip,true,item.id));ipButton.classList.add('w-mod-danger');card.append(ipButton)}
    }
    return card;
  }
  async function networkChange(ip,block,id){
    const text=block?'Bu IP manzil orqali boshqa odamlar ham kirishi mumkin. '+ip+' 24 soatga bloklansinmi?':'IP '+ip+' blokdan chiqarilsinmi?';
    if(!window.confirm(text))return;
    status.textContent='Saqlanmoqda…';
    try{await request(block?'network-block':'network-unblock',{ip,...(block?{id,reason:'Administrator xavfsizlik qarori'}:{})});await load(!!selected);}
    catch(e){status.textContent=e.message;}
  }
  async function load(single){
    if(loading)return;loading=true;refresh.disabled=true;find.disabled=true;all.disabled=true;status.textContent='Yangilanmoqda…';
    try{const data=single&&selected?await request('lookup',{id:selected}):scope==='network'?await request('network-list'):await request('list',{offset,scope});cards.replaceChildren();nav.replaceChildren();
      if(!single&&scope==='network'){
        const blocks=data.blocks||[];for(const b of blocks){const box=el('section','','w-mod-card');box.append(el('h3',b.ip),el('p','Tugash vaqti: '+date(b.until)),el('p',b.reason||''),make('IP blokini olib tashlash',()=>networkChange(b.ip,false)));cards.append(box)}
        if(!blocks.length)cards.append(el('p','Faol IP bloklari yo‘q.'));status.textContent='Faol IP bloklari: '+blocks.length;return;
      }
      const items=single?(data.item?[data.item]:[]):data.items||[];
      for(const item of items)cards.append(card(item));
      if(!items.length)cards.append(el('p','Foydalanuvchi topilmadi yoki hali faollik qayd etilmagan.'));
      if(!single){if(offset>0)nav.append(make('← Oldingi',()=>{offset=Math.max(0,offset-(data.limit||25));load(false)}));if(data.next!=null)nav.append(make('Keyingi →',()=>{offset=data.next;load(false)}));}
      const flags=items.filter(x=>x.signals?.length&&!x.blocked).length;
      status.textContent=(flags?'⚠ Ushbu sahifada '+flags+' ta shubhali hisob. ':'')+'Yangilandi: '+new Date().toLocaleTimeString('uz-UZ');
    }catch(e){status.textContent=e.message}
    finally{loading=false;refresh.disabled=false;find.disabled=false;all.disabled=false}
  }
  form.onsubmit=e=>{e.preventDefault();const id=search.value.trim();if(!id){selected=null;scope='activity';offset=0;load(false);return}selected=id;load(true)};
  refresh.onclick=()=>load(!!selected);
  all.onclick=()=>{selected=null;search.value='';scope='activity';offset=0;load(false)};
  load(false);
  const timer=setInterval(()=>{if(!cards.isConnected){clearInterval(timer);return}if(!document.hidden&&!document.querySelector('.w-mod-dialog[open]'))load(!!selected)},60000);
}
