/* VibeGo Tanishuv: four persistent navigation surfaces, backed by authenticated dating API. */
(() => {
 'use strict';
 const $=id=>document.getElementById(id);
 const root=$('dating'),oldWizard=$('datingOnboarding'),oldMain=$('datingMainWrap');
 if(!root||!oldWizard||!oldMain)return;
 const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
 const button=(text,fn,cls='vd-btn')=>{const b=node('button',cls,text);b.type='button';b.onclick=fn;return b};
 const icons={discover:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',matches:'<path d="M21 11a9 9 0 0 1-9 9h-1l-6 2 1-5a9 9 0 1 1 15-6Z"/>',saved:'<path d="M6 3h12v18l-6-4-6 4z"/>',profile:'<circle cx="12" cy="7" r="4"/><path d="M4 21c0-5 3-8 8-8s8 3 8 8Z"/>'};
 function icon(k){const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('fill','none');s.setAttribute('stroke','currentColor');s.setAttribute('stroke-width','1.8');s.setAttribute('stroke-linecap','round');s.innerHTML=icons[k];return s}
 const api=(action,body={})=>{if(!tg?.initData)return Promise.reject(Error('Avval VibeGo hisobingizga kiring.'));return fetch('/api/dating',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:tg.initData,action,...body})}).then(async r=>{const d=await r.json();if(!r.ok)throw Error(d.error||'Server xatosi');return d})};
 const defaults={theme:'auto',language:'uz',notifyMessages:true,showOnline:true,showLastSeen:true};
 let photoCleanup=null;let freeIntro=false,intros=[];let me=null,prefs={settings:{...defaults},saved:[],blocked:[],search:null},profiles=[],savedProfiles=[],matches=[],view='list',tab='discover',sort='recent',filter={},draft={},busy=false,seq=0,account='',chatId=null,timer=null,chatGeneration=0;
 const shell=node('div','vd-shell');shell.hidden=true;root.append(shell);
 const top=node('header','vd-top'),bar=node('div','vd-toolbar'),body=node('main','vd-scroll'),nav=node('nav','vd-nav');shell.append(top,bar,body,nav);
 const overlay=node('div','vd-overlay');overlay.hidden=true;root.append(overlay);
 const oldTab=$('vpTabbar');if(oldTab){oldTab.hidden=true;oldTab.style.display='none';}
 const popup=(title,content,footer)=>{overlay.replaceChildren();overlay.hidden=false;const box=node('section','vd-sheet');const head=node('header','vd-sheet-head');head.append(node('b','',title),button('×',closePopup,'vd-icon'));box.append(head,content);if(footer)box.append(footer);overlay.append(box);overlay.onclick=e=>{if(e.target===overlay)closePopup()};return box};
 function closePopup(){overlay.hidden=true;overlay.replaceChildren()}
 function setTheme(){shell.dataset.theme=prefs.settings.theme;overlay.dataset.theme=prefs.settings.theme}
 function applyPrefs(d){prefs={settings:{...defaults,...d.settings},saved:Array.isArray(d.saved)?d.saved:[],blocked:Array.isArray(d.blocked)?d.blocked:[],search:d.search||null,extra:d.extra||{}};setTheme()}
 const label={discover:'Katalog',matches:'Xabarlar',saved:'Saqlangan',profile:'Men'};
 function tabs(){nav.replaceChildren();for(const k of Object.keys(label)){const b=button('',()=>switchTab(k),'vd-tab '+(tab===k?'is-active':''));b.append(icon(k),node('span','',label[k]));nav.append(b)}}
 function title(t='VibeGo Tanishuv',back=null){top.replaceChildren();if(back)top.append(button('‹',back,'vd-icon'));else top.append(button('‹',()=>go('home'),'vd-icon'));top.append(node('strong','vd-brand',t))}
 function introLabel(p){return p.matched?'Suhbatni ochish':freeIntro?'🎁 Bepul yozish':'Suhbat boshlash'}
 function status(text){body.replaceChildren(node('p','vd-empty',text))}
 function setPanel(t,back){if(photoCleanup){photoCleanup();photoCleanup=null}title(t,back);bar.replaceChildren();nav.hidden=true;body.replaceChildren();body.scrollTop=0}
 function show(){oldMain.style.display='none';oldWizard.style.display='none';datingSetWizardLock(false);shell.hidden=false;root.classList.add('vd-ready');nav.hidden=false;tabs();switchTab(tab)}
 function reset(){stopChat();me=null;profiles=[];savedProfiles=[];matches=[];prefs={settings:{...defaults},saved:[],blocked:[],search:null};filter={};closePopup();shell.hidden=true;root.classList.remove('vd-ready');}
 let pending=null;
 async function start(){
  const owner=String(tg?.initDataUnsafe?.user?.id||'');
  if(owner!==account){reset();account=owner;Object.assign(datingWizardData,{name:'',age:'',region:'',district:'',family:'',birthplace:'',birthdate:'',gender:'',consent:false,representativeConsent:false,profilePhoto:false,faceSelfie:false,faceMatchVerified:false});datingProfilePhotoData='';datingSelfieData='';}
  if(pending)return pending;
  if(me){show();return}
  shell.hidden=false;root.classList.add('vd-ready');oldMain.style.display='none';oldWizard.style.display='none';title();nav.hidden=true;status('Profil tekshirilmoqda…');
  const current=account;
  pending=(async()=>{try{
   const r=await api('own_profile');if(current!==account)return;
   if(!r.profile){shell.hidden=true;root.classList.remove('vd-ready');window.vpDatingDoneMem=false;oldMain.style.display='none';oldWizard.style.display='block';datingWizardIndex=0;datingRenderWizard();return}
   me={...r.profile,is_admin:r.is_admin};freeIntro=r.free_intro===true;if(me.is_spam){status('Profilingiz bloklangan. Admin bilan bog‘laning.');return}
   const d=await api('preferences');applyPrefs(d);show();
  }catch(e){status(e.message);body.append(button('Qayta urinish',()=>start()))}finally{pending=null}})();
  return pending;
 }
 // Keep the existing adult consent and face-comparison onboarding. Never use another account's local completion flag.
 window.datingEnsureOnboarding=start;
 window.datingInit=start;
 window.datingTab=(k)=>{if(me)switchTab(k);else if(oldWizard.style.display==='none')start()};
 window.vpTab=k=>switchTab(k);
 window.datingEditProfile=()=>me?edit():start();
 const finish=window.datingFinishOnboarding;
 window.datingFinishOnboarding=async function(){if(datingProfilePhotoData&&datingProfilePhotoData.length>245000){try{const im=await datingImageFromData(datingProfilePhotoData),c=document.createElement('canvas'),scale=Math.min(1,640/Math.max(im.width,im.height));c.width=Math.round(im.width*scale);c.height=Math.round(im.height*scale);c.getContext('2d').drawImage(im,0,0,c.width,c.height);datingProfilePhotoData=c.toDataURL('image/jpeg',.72)}catch{}}await finish();if(window.vpDatingDoneMem===true){me=null;await start()}};
 const regionNames=typeof datingRegions==='undefined'?[]:datingRegions;
 const groups=[
  ['region','Yashash viloyati',regionNames],['district','Tuman / shahar',[]],
  ['family_status','Oilaviy holat',['Birinchi marta oila qurmoqda','Avval oila qurgan','Ajrashgan','Beva']],
  ['birth_region','Tug‘ilgan viloyati',regionNames],['children','Farzandlar',['Farzandsiz','Farzandli']],['education','Ta’lim',['O‘rta','O‘rta maxsus','Bakalavr','Magistr','PhD']],
  ['disability','Nogironlik',['Yo‘q','Jismoniy','Eshitish/ko‘rish','Boshqa']],['prayer','Namozga munosabati',['Besh vaqt','O‘rganyapman','Ba’zan']],['hijab','Hijob',['Ha, doimo','Ba’zan','Hozircha yo‘q']],
  ['madhhab','Mazhab',['Hanafiy','Shofe’iy','Molikiy','Hanbaliy','Ja’fariy']]
 ];
 const ranges=[['age','Yosh',18,99],['height_cm','Bo‘y (sm)',100,230],['weight_kg','Vazn (kg)',30,250]];
 function familyValue(v){return ({never:'Birinchi marta oila qurmoqda',previous:'Avval oila qurgan',divorced:'Ajrashgan'})[v]||v||''}
 function norm(v){return String(v??'').toLocaleLowerCase().replace(/[ʻ‘’']/g,"'")}
 function selectProfiles(list,f){
  return list.filter(p=>{
   for(const [k] of ranges){const a=f[k];if(a?.some(x=>x!==''&&x!==null)){const v=Number(p[k]);if(!v||a[0]!==''&&v<Number(a[0])||a[1]!==''&&v>Number(a[1]))return false}}
   return groups.every(([k])=>{if(!f[k]?.length)return true;let value=k==='region'||k==='district'?p.city:k==='children'?(Number(p.children_count)>0?'Farzandli':'Farzandsiz'):k==='family_status'?familyValue(p[k]):(p[k]??p.extra?.[k]);return f[k].some(v=>norm(value).includes(norm(v)))});
  });
 }
 function activeCount(){return Object.values(filter).filter(v=>Array.isArray(v)&&v.some(x=>x!==''&&x!=null)).length}
 function renderToolbar(){title();bar.replaceChildren();const tools=node('div','vd-tools');for(const [v,t] of [['big','▢'],['list','☰'],['grid','▦']])tools.append(button(t,()=>{view=v;renderCatalog()},'vd-small '+(view===v?'active':'')));top.append(tools);const row=node('div','vd-chips');row.append(button('☷ Filtr'+(activeCount()?' ('+activeCount()+')':''),openFilter,'vd-chip active'),button(sort==='recent'?'↕ Faollik':'↕ Yosh',()=>{sort=sort==='recent'?'age':'recent';renderCatalog()},'vd-chip'));for(const [k] of groups)for(const v of filter[k]||[])row.append(button(v+' ×',()=>{filter[k]=filter[k].filter(x=>x!==v);if(k==='region')filter.district=[];renderCatalog()},'vd-chip active'));if(prefs.search)row.append(button('★ Mening qidiruvim',()=>{filter=structuredClone(prefs.search);renderCatalog()},'vd-chip'));bar.append(row)}
 function renderCatalog(){nav.hidden=false;tabs();renderToolbar();const items=selectProfiles(profiles,filter).sort((a,b)=>sort==='age'?a.age-b.age:(Number(b.is_premium)-Number(a.is_premium)||Date.parse(b.last_seen||0)-Date.parse(a.last_seen||0)));renderCards(items)}
 function showError(e){status(e.message);body.append(button('Qayta urinish',()=>switchTab(tab)))}
 async function switchTab(k){
  if(!me)return start();
  if(!Object.hasOwn(label,k))return;
  stopChat();closePopup();tab=k;const run=++seq;nav.hidden=false;tabs();body.scrollTop=0;bar.replaceChildren();title(k==='discover'?'VibeGo Tanishuv':label[k]);status('Yuklanmoqda…');
  try{
   if(k==='profile'){renderProfile();return}
   if(k==='discover'||k==='saved'){
    const d=await api('discover',{gender:'any',saved_only:k==='saved'});if(run!==seq)return;
    const items=Array.isArray(d.profiles)?d.profiles:[];
    if(k==='discover'){profiles=items;renderCatalog()}else {savedProfiles=items;renderCards(items,true)}
   }else{const [d,r]=await Promise.all([api('matches'),api('intro_list')]);if(run!==seq)return;matches=d.matches||[];intros=r.requests||[];freeIntro=r.free_intro===true;renderMatches()}
  }catch(e){if(run===seq)showError(e)}
 }
 function photo(p,locked=false){const e=node('div','vd-photo'+(locked?' locked':''));if(p.photo_url&&!locked&&(p.photo_url.startsWith('https://')||p.photo_url.startsWith('data:image/jpeg;base64,'))){const im=node('img');im.src=p.photo_url;im.alt='Profil rasmi';im.loading='lazy';e.append(im)}else{e.append(node('span','vd-initial',(p.display_name||'V').charAt(0).toUpperCase()));if(locked)e.append(node('small','vd-lock','🔒 Maxfiy'))}return e}
 function renderCards(items,saved=false){
  body.replaceChildren();if(!items.length){status(saved?'Saqlangan profillar hozircha yo‘q.':'Mos nomzod topilmadi.');return}
  if(!saved){const vips=items.filter(p=>p.is_premium);if(vips.length){body.append(node('h3','vd-vip-head','◆ VIP nomzodlar'));const strip=node('div','vd-vip-strip');for(const p of vips.slice(0,12)){const b=button('',()=>detail(p));b.append(photo(p,!p.photo_unlocked),node('b','',p.display_name+', '+p.age));strip.append(b)}body.append(strip)}}
  const list=node('div','vd-cards '+(saved?'big':view));for(const p of items){const card=node('article','vd-card');const pic=photo(p,!p.photo_unlocked);const info=node('div','vd-card-info');info.append(node('b','',(p.display_name||'Profil')+', '+p.age),node('small','',[p.city,p.occupation].filter(Boolean).join(' · ')||'Manzil kiritilmagan'));if(p.is_premium)info.append(node('small','vd-premium','◆ Premium'));info.append(node('small','vd-status',p.is_online?'● Onlayn':p.matched?'O‘zaro moslik':''));
   const bookmark=button(prefs.saved.includes(p.profile_key)?'★':'☆',async e=>{await toggleBookmark(p);if(saved)await switchTab('saved');else renderCatalog()},'vd-bookmark');bookmark.setAttribute('aria-label','Saqlash');
   pic.onclick=()=>detail(p);info.onclick=()=>detail(p);card.append(pic,info,bookmark);if(saved||view==='big')card.append(button(introLabel(p),()=>request(p),'vd-btn vd-primary'));list.append(card)}
  body.append(list);
 }
 async function toggleBookmark(p){try{applyPrefs(await api('bookmark',{profile_key:p.profile_key,active:!prefs.saved.includes(p.profile_key)}))}catch(e){toast(e.message)}}
 async function request(p){
  if(p.matched&&p.match_id){closePopup();await switchTab('matches');openChat(p.match_id,p.display_name,p.profile_key);return}
  const content=node('div','vd-sheet-scroll'),input=node('textarea');input.placeholder='Salom!';input.maxLength=500;content.append(node('p','vd-muted',freeIntro?'Birinchi yangi suhbat bepul. Nomzod rozilik bersa suhbat ochiladi.':'Yangi suhbat uchun faol Premium kerak. Mavjud suhbatlar bepul.'),input);
  const foot=node('footer','vd-sheet-foot'),send=button('Yuborish',async()=>{if(!input.value.trim())return toast('Xabar yozing');send.disabled=true;try{const r=await api('intro',{profile_key:p.profile_key,message:input.value});freeIntro=r.free_intro===true;closePopup();toast(r.already?'So‘rov avval yuborilgan.':'Xabar suhbat so‘rovi sifatida yuborildi.');renderCatalog()}catch(e){toast(e.message)}finally{send.disabled=false}},'vd-btn vd-primary');foot.append(send);popup(introLabel(p),content,foot)
 }
 function detail(p){
  const content=node('div','vd-sheet-scroll');content.append(photo(p,!p.photo_unlocked));if(p.is_premium)content.append(node('p','vd-vip-head','◆ Premium'));
  content.append(node('h2','',p.display_name+', '+p.age),node('p','vd-muted',p.city||''));if(p.extra?.seeking)content.append(node('h3','vd-label','QIDIRAYOTGANI'),node('p','vd-profile-card',p.extra.seeking));
  for(const [heading,rows] of [['SHAXSIY MA’LUMOTLAR',[['family_status','Oilaviy holat'],['height_cm','Bo‘y'],['weight_kg','Vazn'],['children_count','Farzandlar']]],['TA’LIM VA KASB',[['education','Ta’lim'],['occupation','Kasb']]],['DIYONAT VA TURMUSH TARZI',[['religion','Din'],['prayer','Namoz'],['madhhab','Mazhab'],['hijab','Hijob']]],['O‘ZI HAQIDA',[['bio','O‘zi haqida'],['interests','Qiziqishlar']]]]){
   const g=node('div','vd-detail-group');for(const [k,t] of rows)if(p[k]!==null&&p[k]!==undefined&&p[k]!==''){const row=node('div','vd-detail-row');row.append(node('span','',t),node('b','',k==='family_status'?familyValue(p[k]):String(p[k])));g.append(row)}if(g.children.length)content.append(node('h3','vd-label',heading),g)
  }
  const extraRows=Object.entries({nationality:'Millat',birth_country:'Tug‘ilgan davlat',birth_region:'Tug‘ilgan viloyat',legal_divorce:'Rasmiy ajrim',relocate:'Ko‘chib o‘tish',smoking:'Chekish',housing:'Uy-joy holati',alcohol:'Spirtli ichimlik',disability:'Nogironlik',religious_family:'Diniy oilada ulg‘aygan',languages:'Tillar',offer:'Taklif'}).filter(([k])=>p.extra?.[k]);if(extraRows.length){const g=node('div','vd-detail-group');for(const [k,t] of extraRows){const row=node('div','vd-detail-row');row.append(node('span','',t),node('b','',p.extra[k]));g.append(row)}content.append(node('h3','vd-label','QO‘SHIMCHA MA’LUMOTLAR'),g)}
  content.append(node('p','vd-privacy-note','🔒 Rasm faqat o‘zaro rozilikdan so‘ng ko‘rinadi. Telefon, familiya va aniq manzil yashirin.'),button('Shikoyat qilish',()=>{closePopup();vpReport(p)},'vd-outline'),button('Bloklash',async()=>{if(!confirm('Ushbu profil bilan aloqa bloklansinmi?'))return;try{applyPrefs(await api('block',{profile_key:p.profile_key,active:true}));closePopup();switchTab(tab)}catch(e){toast(e.message)}},'vd-outline'));
  const foot=node('footer','vd-sheet-foot');foot.append(button(prefs.saved.includes(p.profile_key)?'★':'☆',async e=>{await toggleBookmark(p);toast(prefs.saved.includes(p.profile_key)?'Saqlandi':'Olib tashlandi')},'vd-outline'),button('↗',()=>{const text='VibeGo Tanishuv — https://vibego.uz/sayt/dating';if(navigator.share)navigator.share({text}).catch(()=>{});else navigator.clipboard?.writeText(text).then(()=>toast('Havola nusxalandi'))},'vd-outline'),button(introLabel(p),()=>request(p),'vd-btn vd-primary'));popup('Nomzod',content,foot)
 }
 function openFilter(){
  draft=structuredClone(filter);const content=node('div','vd-sheet-scroll'),footer=node('footer','vd-sheet-foot'),showBtn=button('',()=>{filter=structuredClone(draft);closePopup();renderCatalog()},'vd-btn vd-primary');
  function count(){showBtn.textContent='Ko‘rsatish ('+selectProfiles(profiles,draft).length+' ta)'}
  function build(){
   content.replaceChildren();for(const [k,label,lo,hi] of ranges){const g=node('div','vd-filter-group');g.append(node('b','vd-label',label));const row=node('div','vd-two');draft[k]??=['',''];for(let i=0;i<2;i++){const inp=node('input');inp.type='number';inp.min=lo;inp.max=hi;inp.value=draft[k][i]||'';inp.placeholder=i?'Gacha':'Dan';inp.oninput=()=>{draft[k][i]=inp.value;count()};row.append(inp)}g.append(row);content.append(g)}
   for(const [k,label,options] of groups){const g=node('div','vd-filter-group');g.append(node('b','vd-label',label),node('small','vd-muted','Bir nechta tanlash mumkin'));let opt=options;if(k==='district'){opt=[...new Set((draft.region||[]).flatMap(r=>datingDistricts[r]||profiles.filter(p=>norm(p.city).includes(norm(r))).map(p=>String(p.city||'').split(',')[0]).filter(Boolean)))];if(!opt.length)continue}const row=node('div','vd-chip-wrap');const selected=draft[k]||[];row.append(button('Farqi yo‘q',()=>{draft[k]=[];if(k==='region')draft.district=[];build()},'vd-chip '+(!selected.length?'active':'')));for(const v of opt)row.append(button(v,()=>{draft[k]=selected.includes(v)?selected.filter(x=>x!==v):[...selected,v];if(k==='region')draft.district=[];const y=content.scrollTop;build();content.scrollTop=y},'vd-chip '+(selected.includes(v)?'active':'')));g.append(row);content.append(g)}
   content.append(button('★ Bu qidiruvni saqlash',async()=>{try{applyPrefs(await api('preferences',{search:draft}));toast('Qidiruv saqlandi')}catch(e){toast(e.message)}},'vd-outline'));count();
  }
  footer.append(button('Tozalash',()=>{draft={};build()},'vd-outline'),showBtn);popup('Filtr',content,footer);build();
 }
 function menuRow(icon,title,subtitle,fn){const b=button('',fn,'vd-menu-row');b.append(node('i','',icon));const t=node('span');t.append(node('b','',title));if(subtitle)t.append(node('small','',subtitle));b.append(t,node('span','vd-arrow','›'));return b}
 function group(title,children){const g=node('section','vd-group');g.append(node('h3','vd-label',title));const card=node('div','vd-menu');card.append(...children);g.append(card);return g}
 function toggle(title,subtitle,checked,fn){const b=node('label','vd-menu-row'),t=node('span');t.append(node('b','',title),node('small','',subtitle));const i=node('input','vd-switch');i.type='checkbox';i.checked=checked;i.onchange=async()=>{i.disabled=true;try{await fn(i.checked)}catch(e){i.checked=!i.checked;toast(e.message)}finally{i.disabled=false}};b.append(t,i);return b}
 function renderProfile(){
  title('Men');bar.replaceChildren();nav.hidden=false;tabs();body.replaceChildren();
  const card=node('section','vd-profile-card'),head=node('div','vd-profile-head');head.append(photo(me),node('div','vd-profile-name',me.display_name+', '+me.age),button('Tahrirlash',edit,'vd-outline'));card.append(head,node('small','vd-muted',[me.city,me.occupation].filter(Boolean).join(' · ')));
  const fields=['display_name','age','city','family_status','height_cm','weight_kg','education','occupation','bio','interests','photo_url'];const count=fields.filter(k=>me[k]!==null&&me[k]!==undefined&&me[k]!=='').length,pct=Math.round(count/fields.length*100);const line=node('div','vd-progress');const fill=node('i');fill.style.width=pct+'%';line.append(fill);card.append(node('b','vd-label','Profil to‘ldirilgani · '+pct+'%'),line,menuRow('✦','Profil maslahati',count===fields.length?'Profil to‘liq.':'Anketangizdagi ixtiyoriy maydonlarni to‘ldiring.',edit));
  body.append(card,group('PROFIL',[menuRow('✎','Profilni tahrirlash','Anketa va shaxsiy ma’lumotlar',edit),menuRow('☷','Tanishuv talablari','Yosh, bo‘y va hudud',async()=>{await switchTab('discover');openFilter()}),menuRow('★','Saqlanganlar','Saqlangan nomzodlar',()=>switchTab('saved'))]),
   group('MAXFIYLIK',[toggle('Profilni to‘xtatish','Katalogdan vaqtincha yashirish',me.is_active===false,async checked=>{const r=await api('visibility',{visible:!checked});me.is_active=r.visible}),menuRow('🛡','Xavfsizlik markazi','Shaxsiy ma’lumotlarni asrang',safety),menuRow('⊘','Bloklanganlar','Blokdan chiqarish',blocked)]),
   group('SOZLAMALAR',[menuRow('⚙','Umumiy sozlamalar','Mavzu va bildirishnomalar',settings),menuRow('◆','VibeGo Premium','Obuna va V Coin',()=>location.assign('/sayt/premium')),menuRow('✉','Admin bilan bog‘lanish','Savol va shikoyatlar',()=>vpOpenSupport())]));
 }
 function settings(){
  setPanel('Umumiy sozlamalar',renderProfile);const change=async patch=>{applyPrefs(await api('preferences',{patch}))};
  const themes=node('div','vd-chip-wrap');for(const [v,t] of [['light','☀ Yorug‘'],['dark','☾ Qorong‘i'],['auto','Avto']])themes.append(button(t,async()=>{try{await change({theme:v});settings()}catch(e){toast(e.message)}},'vd-chip '+(prefs.settings.theme===v?'active':'')));
  body.append(group('KO‘RINISH',[themes]),group('BILDIRISHNOMALAR',[toggle('Yangi xabarlar','Suhbat bildirishnomalari',prefs.settings.notifyMessages,v=>change({notifyMessages:v}))]),group('MAXFIYLIK',[toggle('Onlayn holatim','Hozir onlaynligim ko‘rinsin',prefs.settings.showOnline,v=>change({showOnline:v})),toggle('Oxirgi faollik','So‘nggi faolligim ko‘rinsin',prefs.settings.showLastSeen,v=>change({showLastSeen:v}))]),group('YORDAM',[menuRow('🛡','Xavfsizlik qoidalari','Maxfiylik',safety),menuRow('✉','Admin bilan bog‘lanish','Yordam',()=>vpOpenSupport())]));
 }
 function safety(){setPanel('Xavfsizlik markazi',renderProfile);body.append(node('p','vd-profile-card','Begona odamga telefon, karta, hujjat va aniq manzilni bermang. Rasm faqat o‘zaro moslikdan so‘ng ochiladi. Xavfli suhbatni bloklang yoki admin bilan bog‘laning.'))}
 function blocked(){setPanel('Bloklanganlar',renderProfile);if(!prefs.blocked.length){status('Bloklangan profillar yo‘q.');return}for(let i=0;i<prefs.blocked.length;i++){const k=prefs.blocked[i];body.append(menuRow('⊘','Bloklangan profil '+(i+1),'Blokdan chiqarish',async()=>{try{applyPrefs(await api('block',{profile_key:k,active:false}));blocked()}catch(e){toast(e.message)}}))}}
 const fields=[['ASOSIY MA’LUMOTLAR',[['height_cm','Bo‘y (sm)','number'],['weight_kg','Vazn (kg)','number'],['display_name','Ism','text']]],['YASHASH MANZILI',[['country','Davlat','text'],['region','Viloyat','region'],['district','Tuman / shahar','district']]],['TUG‘ILGAN JOY',[['birthplace','Tug‘ilgan viloyat yoki shahar','text']]],['OILAVIY HOLAT',[['family_status','Holat',['never','previous','divorced','Beva']],['children_count','Farzandlar soni','number']]],['DIN VA TA’LIM',[['religion','Din','text'],['madhhab','Mazhab',groups.at(-1)[2]],['prayer','Namozga munosabat',groups.find(g=>g[0]==='prayer')[2]],['hijab','Hijob',groups.find(g=>g[0]==='hijab')[2]],['education','Ta’lim',groups.find(g=>g[0]==='education')[2]],['occupation','Kasb','text']]],['O‘ZIM HAQIMDA',[['bio','O‘zim haqimda','textarea'],['interests','Qiziqishlar va qidirayotganingiz','textarea']]]];
 function edit(){
  if(!me)return;setPanel('Profilni tahrirlash',renderProfile);const form=node('form','vd-form');const avatar=node('div','vd-profile-card vd-profile-head');avatar.append(photo(me),node('div','vd-muted','Profil rasmi · nomzodlarga maxfiy'),button('Almashtirish',()=>photoEdit(),'vd-outline'));form.append(avatar);const inputs={},extras={};
  for(const [heading,items] of fields){const section=node('section','vd-edit-section');section.append(node('h3','vd-label',heading));const grid=node('div','vd-edit-grid');for(const [k,t,type] of items){let e;const select=Array.isArray(type)||type==='region'||type==='district';if(select){e=node('select');const opt=node('option','','Tanlanmagan');opt.value='';e.append(opt);const values=Array.isArray(type)?type:type==='region'?regionNames:(datingDistricts[me.region]||[me.district,'Boshqa tuman/shahar'].filter(Boolean));for(const v of [...new Set([...values,me[k]].filter(Boolean))]){const o=node('option','',k==='family_status'?familyValue(v):v);o.value=v;e.append(o)}}else{e=node(type==='textarea'?'textarea':'input');if(type!=='textarea')e.type=type;if(type==='number'){e.min=k==='children_count'?0:k==='height_cm'?100:30;e.max=k==='children_count'?20:k==='height_cm'?230:250}else e.maxLength=k==='bio'?300:k==='interests'?1200:k==='display_name'?40:100}e.value=me[k]??'';inputs[k]=e;const label=node('label',k==='height_cm'||k==='weight_kg'||k==='region'||k==='district'?'half':'');label.append(node('span','',t),e);grid.append(label)}section.append(grid);form.append(section)}
  inputs.region.onchange=()=>{inputs.district.replaceChildren();for(const v of datingDistricts[inputs.region.value]||['Boshqa tuman/shahar']){const o=node('option','',v);o.value=v;inputs.district.append(o)}};
  const extraSections=[
   ['QO‘SHIMCHA SHAXSIY MA’LUMOTLAR',[['nationality','Millat','text'],['last_name','Familiya (maxfiy)','text'],['birth_country','Tug‘ilgan davlat','text'],['birth_region','Tug‘ilgan viloyat','text'],['birth_district','Tug‘ilgan tuman (maxfiy)','text'],['legal_divorce','Rasmiy ajrim',['Ha','Yo‘q','Tegishli emas']]]],
   ['TURMUSH TARZI',[['relocate','Ko‘chib o‘tish',['Ha','Yo‘q','Kelishuvga qarab']],['smoking','Chekish',['Chekmayman','Ba’zan','Chekaman']],['housing','Uy-joy holati','text'],['alcohol','Spirtli ichimlik',['Iste’mol qilmayman','Ba’zan']],['disability','Nogironlik (ixtiyoriy)',['Yo‘q','Jismoniy','Eshitish/ko‘rish','Boshqa']],['religious_family','Diniy oilada ulg‘aygan',['Ha','Yo‘q']]]],
   ['TILLAR VA QIZIQISHLAR',[['languages','Biladigan tillar','text'],['offer','Nimani taklif qila olasiz? (ixtiyoriy)','text'],['offer_note','Qo‘shimcha izoh','text'],['seeking','Qidirayotganingiz','textarea']]]
  ];for(const [heading,items] of extraSections){const section=node('section','vd-edit-section'),grid=node('div','vd-edit-grid');section.append(node('h3','vd-label',heading));for(const [k,t,type] of items){const el=node(Array.isArray(type)?'select':type==='textarea'?'textarea':'input');if(Array.isArray(type)){for(const v of ['Tanlanmagan',...type]){const opt=node('option','',v);opt.value=v==='Tanlanmagan'?'':v;el.append(opt)}}else if(type!=='textarea')el.type='text';el.maxLength=k==='seeking'?350:200;el.value=prefs.extra?.[k]||'';extras[k]=el;const label=node('label');label.append(node('span','',t),el);grid.append(label)}section.append(grid);form.append(section)}
  const share=node('input');share.type='checkbox';share.checked=prefs.extra?.share_public===true;const consent=node('label','vd-privacy-note');consent.append(share,node('span','',' Ixtiyoriy qo‘shimcha ma’lumotlarimni nomzodlarga ko‘rsatishga roziman (familiya va aniq tug‘ilgan tuman bundan mustasno).'));form.append(consent);
  form.append(node('p','vd-privacy-note','🔒 Telefon, familiya va aniq manzil katalogda ko‘rsatilmaydi. Yosh va jinsni o‘zgartirish uchun admin bilan bog‘laning.'));
  const save=node('button','vd-btn vd-primary','Saqlash');save.type='submit';form.append(save);form.onsubmit=async e=>{e.preventDefault();save.disabled=true;try{const p={...me};for(const [k,el] of Object.entries(inputs))p[k]=el.value;p.city=[p.district,p.region,p.country].filter(Boolean).join(', ').slice(0,60)||me.city;const r=await api('profile',{profile:p});me={...me,...r.profile};const extra={share_public:share.checked};for(const [k,el] of Object.entries(extras))extra[k]=el.value;applyPrefs(await api('profile_extra',{extra}));toast('Profil saqlandi');renderProfile()}catch(e){toast(e.message)}finally{save.disabled=false}};body.append(form);
 }
 function photoEdit(){
  setPanel('Profil rasmini almashtirish',edit);const note=node('p','vd-muted','Yangi surat va jonli selfi mahalliy yuz solishtiruvidan o‘tadi. Selfi serverga yuborilmaydi.');const input=node('input');input.type='file';input.accept='image/jpeg,image/png,image/webp';const preview=node('div','vd-profile-card');let stream=null,portrait='',selfie='';const v=node('video');v.autoplay=true;v.playsInline=true;v.muted=true;v.className='vd-camera';const stop=()=>{stream?.getTracks().forEach(t=>t.stop());stream=null}; photoCleanup=stop;const back=()=>{stop();edit()};title('Profil rasmini almashtirish',back);
  async function compress(file){const image=await createImageBitmap(file);const c=document.createElement('canvas'),scale=Math.min(1,640/Math.max(image.width,image.height));c.width=Math.round(image.width*scale);c.height=Math.round(image.height*scale);c.getContext('2d').drawImage(image,0,0,c.width,c.height);image.close();return c.toDataURL('image/jpeg',.72)}
  input.onchange=async()=>{try{if(!input.files[0]||input.files[0].size>8*1024*1024)throw Error('8 MB gacha rasm tanlang');portrait=await compress(input.files[0]);preview.replaceChildren(photo({...me,photo_url:portrait}))}catch(e){toast(e.message)}};
  const camera=button('Kamerani yoqish',async()=>{try{stop();stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:false});v.srcObject=stream}catch(e){toast('Kameraga ruxsat kerak')}}),capture=button('Selfi olish',()=>{if(!v.videoWidth)return toast('Avval kamerani yoqing');const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;c.getContext('2d').drawImage(v,0,0);selfie=c.toDataURL('image/jpeg',.75);stop();toast('Selfi olindi')});
  const save=button('Tekshirish va saqlash',async()=>{if(!portrait||!selfie)return toast('Rasm va selfi kerak');save.disabled=true;try{const fa=await datingLoadFaceApi(),a=await datingGetFaceDescriptor(fa,portrait),b=await datingGetFaceDescriptor(fa,selfie);if(fa.euclideanDistance(a,b)>.58)throw Error('Yuzlar mos kelmadi');const r=await api('profile',{profile:{...me,photo_url:portrait}});me={...me,...r.profile};stop();toast('Rasm saqlandi');edit()}catch(e){toast(e.message)}finally{save.disabled=false}},'vd-btn vd-primary');
  body.append(note,input,preview,v,camera,capture,save);
 }
 function renderMatches(){title('Xabarlar');bar.replaceChildren();const row=node('div','vd-chips');const q=node('input');q.placeholder='Ism bo‘yicha qidirish';let unread=false;const select=button('O‘qilmagan',()=>{unread=!unread;select.classList.toggle('active',unread);paint()},'vd-chip');row.append(q,select);bar.append(row);q.oninput=paint;
  function paint(){body.replaceChildren();const list=matches.filter(m=>norm(m.other_profile.display_name).includes(norm(q.value))&&(!unread||m.unread));for(const req of intros.filter(r=>norm(r.name).includes(norm(q.value)))){const card=node('div','vd-profile-card');card.append(node('b','',req.name),node('p','',req.message));const row=node('div','vd-two');for(const [accept,text] of [[true,'Qabul qilish'],[false,'Rad etish']])row.append(button(text,async()=>{try{const result=await api('intro_accept',{profile_key:req.profile_key,accept});await switchTab('matches');if(result.accepted)openChat(result.match_id,req.name,req.profile_key)}catch(e){toast(e.message)}},accept?'vd-btn vd-primary':'vd-outline'));card.append(row);body.append(card)}if(!list.length&&!intros.length){status('Suhbatlar hozircha yo‘q.');return}const active=[],inactive=[];for(const m of list)(m.last_at&&Date.now()-Date.parse(m.last_at)>14*864e5?inactive:active).push(m);function item(m){const p=m.other_profile,b=menuRow('💬',p.display_name,m.unread?'Yangi xabar':p.is_online?'Onlayn':p.city||'',()=>openChat(m.id,p.display_name,p.profile_key));if(m.unread)b.classList.add('unread');return b}body.append(...active.map(item));if(inactive.length){const d=node('details','vd-inactive');d.append(node('summary','','Nofaol suhbatlar ('+inactive.length+')'),...inactive.map(item));body.append(d)}}
  paint();
 }
 function stopChat(){chatGeneration++;if(timer)clearInterval(timer);timer=null;chatId=null;}
 function openChat(id,name,key){stopChat();chatId=id;const gen=chatGeneration;setPanel(name,()=>switchTab('matches'));const messages=node('section','vd-chat'),compose=node('form','vd-composer'),input=node('input'),send=node('button','vd-btn vd-primary','➤');input.placeholder='Xabar yozing…';input.maxLength=2000;send.type='submit';compose.append(input,send);body.append(messages,compose);
  let reading=false,lastMessage='';
  async function load(mark=true){if(reading||gen!==chatGeneration)return;reading=true;try{const d=await api('chat',{match_id:id});if(gen!==chatGeneration)return;const last=d.messages?.at(-1)?.id||'';if(last!==lastMessage||!messages.children.length){messages.replaceChildren();for(const m of d.messages||[]){const e=node('div','vd-message '+(m.is_mine?'mine':''),m.message);e.append(node('small','',new Date(m.timestamp).toLocaleTimeString('uz-UZ',{hour:'2-digit',minute:'2-digit'})));messages.append(e)}messages.scrollTop=messages.scrollHeight;lastMessage=last;if(mark&&document.visibilityState==='visible')await api('read_match',{match_id:id,last_id:last})}}catch(e){if(gen===chatGeneration)messages.replaceChildren(node('p','vd-muted',e.message))}finally{reading=false}}
  compose.onsubmit=async e=>{e.preventDefault();const message=input.value.trim();if(!message)return;send.disabled=true;try{await api('chat',{match_id:id,message});input.value='';await load()}catch(e){toast(e.message)}finally{send.disabled=false}};
  if(key)top.append(button('⊘',async()=>{if(!confirm('Suhbatdosh bloklansinmi?'))return;try{applyPrefs(await api('block',{profile_key:key,active:true}));switchTab('matches')}catch(e){toast(e.message)}},'vd-icon'));load();timer=setInterval(()=>{if(document.visibilityState==='visible'&&root.classList.contains('active'))load()},6000)
 }
 // On fixed-service entry, legacy go() already calls datingEnsureOnboarding. For mounted PWA, detect the active page.
 const observer=new MutationObserver(()=>{if(root.classList.contains('active')){if(!me&&!pending&&oldWizard.style.display!=='block')start()}else{stopChat();closePopup();if(photoCleanup){photoCleanup();photoCleanup=null}}});
 observer.observe(root,{attributes:true,attributeFilter:['class']});
 if(root.classList.contains('active'))start();
})();
