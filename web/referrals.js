// All account and contest data is loaded from the authenticated website API.
const node=(tag,text,className)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(className)e.className=className;return e};
const count=n=>new Intl.NumberFormat('uz-UZ').format(n);
const date=value=>{const time=Date.parse(value);return Number.isFinite(time)?new Intl.DateTimeFormat('uz-UZ',{dateStyle:'medium',timeStyle:'short'}).format(time):'Sana saqlanmagan'};
const source={google:'Google',email:'Email',passkey:'Kirish kaliti',website:'Sayt',telegram:'Telegram'};
const prizes=[300000,200000,100000];
export function mountReferralReport(page,account,admin=false,{endpoint='/api/site-referrals'}={}){
  page.replaceChildren();
  const heading=node('h1',admin?'Admin paneli · Ro‘yxat va takliflar':'Do‘stlarni taklif qiling');
  const status=node('p','Yuklanmoqda…','w-ref-status');status.setAttribute('role','status');
  const content=node('div',null,'w-ref-content'),refresh=node('button','Yangilash','w-ref-button');refresh.type='button';
  page.append(heading,status,content,refresh);
  let pageOffset=0,loading=false;
  async function request(action,offset=0){
    const res=await fetch(endpoint,{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({action,offset,initData:account?.initData})});
    const body=await res.json().catch(()=>({}));if(!res.ok||!body.ok)throw Error(body.error||'Ma’lumot olinmadi.');return body;
  }
  function card(label,value){const box=node('div',null,'w-ref-stat');box.append(node('b',value),node('span',label));return box}
  function makeButton(text,fn){const b=node('button',text,'w-ref-button');b.type='button';b.onclick=fn;return b}
  function invite(data){
    const stats=node('div',null,'w-ref-stats');stats.append(card('Ro‘yxatdan o‘tgan takliflaringiz',count(data.count)+(data.truncated?'+':'')));
    const link=new URL('/sayt',location.origin);link.searchParams.set('ref',data.code);
    const input=node('input');input.type='url';input.readOnly=true;input.value=link.href;input.setAttribute('aria-label','Shaxsiy taklif havolasi');
    const copy=makeButton('Havolani nusxalash',async()=>{try{await navigator.clipboard.writeText(link.href);status.textContent='Havola nusxalandi.'}catch{input.focus();input.select();status.textContent='Havolani tanlab nusxalang.'}});
    const share=makeButton('Do‘stga ulashish',async()=>{
      if(navigator.share){try{await navigator.share({title:'VibeGo.uz',text:'VibeGo’ga sizni ham taklif qilaman!',url:link.href})}catch(e){if(e.name!=='AbortError')copy.click()}}else copy.click();
    });
    content.append(stats,node('h2','Sizning shaxsiy havolangiz'),input,copy,share,
      node('p','Taklif havolasidan kirgan, avval ro‘yxatdan o‘tmagan va ro‘yxatdan o‘tishni yakunlagan yangi hisoblar bir martadan sanaladi. O‘z hisobingiz hisobga olinmaydi.'));
  }
  function adminPanel(data){
    const stats=node('div',null,'w-ref-stats');
    stats.append(card('Ro‘yxatdan o‘tganlar',count(data.total)+(data.totalTruncated?'+':'')),card('Taklifdan ro‘yxatdan o‘tganlar',count(data.referrals)+(data.rankingTruncated?'+':'')));
    content.append(stats,node('h2','Takliflar reytingi · Top 100'),node('p','Mukofot rejasi: 1-o‘rin 300 000, 2-o‘rin 200 000, 3-o‘rin 100 000 so‘m. To‘lov va g‘olibni tasdiqlash administrator tomonidan; hisoblar bo‘yicha reyting.'));
    if(data.rankingTruncated||data.totalTruncated)content.append(node('p','Hisobot chegarasiga yetildi. Ko‘rsatilgan sonlar minimal qiymatlar.'));
    const rank=node('div',null,'w-ref-list');
    for(const [index,r] of data.ranking.entries()){
      const place=data.ranking.findIndex(x=>x.count===r.count)+1,tie=data.ranking.filter(x=>x.count===r.count).length>1;
      const row=node('div',null,'w-ref-row'),left=node('div');left.append(node('b',place+'. '+r.name),node('small','Vibe ID: '+r.id));
      const right=node('div');right.append(node('b',count(r.count)+(r.truncated?'+':'')+' ta'),node('small',place<=3?(tie?'Teng — tasdiq kerak':count(prizes[place-1])+' so‘m · reja'):''));
      row.append(left,right);rank.append(row);
    }
    if(!data.ranking.length)rank.append(node('p','Hali taklif orqali yangi ro‘yxatdan o‘tgan hisob yo‘q.'));
    content.append(rank,node('h2','Ro‘yxatdan o‘tganlar'));
    const members=node('div',null,'w-ref-list');
    for(const m of data.members){
      const row=node('div',null,'w-ref-row'),left=node('div');left.append(node('b',m.name),node('small','Vibe ID: '+m.id),node('small','Takliflari: '+count(m.invited||0)+' ta'));
      const right=node('div');right.append(node('b',source[m.source]||'Sayt'),node('small',date(m.registeredAt)));
      row.append(left,right);members.append(row);
    }
    if(!data.members.length)members.append(node('p','Ro‘yxatda hali hisoblar yo‘q.'));
    content.append(members);
    const nav=node('div',null,'w-ref-pagination');
    if(data.offset>0)nav.append(makeButton('← Oldingi',()=>{pageOffset=Math.max(0,data.offset-50);load()}));
    if(data.next!=null)nav.append(makeButton('Keyingi →',()=>{pageOffset=data.next;load()}));content.append(nav);
  }
  async function load(){
    if(loading)return;loading=true;refresh.disabled=true;status.textContent='Ma’lumot yangilanmoqda…';
    try{const data=await request(admin?'admin':'invite',pageOffset);content.replaceChildren();if(admin)adminPanel(data);else invite(data);status.textContent='Yangilandi: '+new Date().toLocaleTimeString('uz-UZ')}
    catch(e){status.textContent=e.message}
    finally{loading=false;refresh.disabled=false}
  }
  refresh.onclick=load;load();
}

export function mountReferralPage(page,account,admin=false){
  if(!admin)return mountReferralReport(page,account,false);
  page.replaceChildren();
  const heading=node('h1','VibeGo · Admin paneli'), tabs=node('div',null,'w-mod-tabs'), body=node('div',null,'w-mod-body');
  const safety=node('button','Foydalanuvchilar va spam','w-ref-button'), ranking=node('button','Takliflar reytingi','w-ref-button');
  for(const b of [safety,ranking])b.type='button';
  tabs.append(safety,ranking);page.append(heading,tabs,body);
  let generation=0;
  async function show(which){
    const current=++generation;
    safety.setAttribute('aria-pressed',String(which==='safety'));
    ranking.setAttribute('aria-pressed',String(which==='ranking'));
    body.replaceChildren();
    if(which==='ranking'){mountReferralReport(body,account,true);return;}
    body.append(node('p','Yuklanmoqda…'));
    try{const m=await import('./moderation.js');if(current===generation)m.mountModerationPanel(body,account)}
    catch{if(current===generation)body.textContent='Xavfsizlik paneli ochilmadi. Sahifani yangilang.'}
  }
  safety.onclick=()=>show('safety');ranking.onclick=()=>show('ranking');show('safety');
}
