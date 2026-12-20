const groups=[
  ['Sport',/sports?|футбол|спорт|матч|futbol|soccer|football|tennis|fifa|boks|mma|basketball/i],
  ['Yangiliklar',/news|yangilik|xabar|новости|haber/i],
  ['Filmlar',/film|kino|movies|cinema|series|кино/i],
  ['Musiqa',/music|muzik|musiqa|музык/i],
  ['Bolalar',/kids|bolalar|cartoon|детск|мульт/i],
  ['Boshqa',/.*/]
];
const names={UZ:'O‘zbekiston',RU:'Rossiya',KZ:'Qozog‘iston',TJ:'Tojikiston',KG:'Qirg‘iziston',TR:'Turkiya',FR:'Fransiya',DE:'Germaniya',ES:'Ispaniya',QA:'Qatar',US:'AQSH',GB:'Buyuk Britaniya',ZZ:'Boshqa'};
let regions;
try { regions=new Intl.DisplayNames(['uz','ru','en'],{type:'region'}); } catch {}
const country=code=>names[code]??(names[code]=regions?.of(code)||code);
const normalize=s=>s.toLowerCase().replace(/['‘’ʻʼ`]/g,'');
const flag=code=>code==='ZZ'?'🌐':String.fromCodePoint(...[...code].map(c=>127397+c.charCodeAt(0)));

// MTRK controls playback on its own pages. Do not proxy restricted feeds.
const national=[
  ['O‘zbekiston 24','ozbekiston-24','News'],['O‘zbekiston','ozbekiston'],
  ['Sport','sport','Sports'],['Futbol TV','futbol-tv','Sports'],['Yoshlar','yoshlar'],
  ['Bolajon','bolajon','Kids'],['Navo','navo','Music'],['Mahalla','mahalla'],
  ['Kinoteatr','kinoteatr','Movies'],['Toshkent','toshkent'],['Dunyo bo‘ylab','dunyo-boylab'],
  ['Madaniyat va ma’rifat','madaniyat-va-marifat'],['O‘zbekiston tarixi','ozbekiston-tarixi'],
  ['Namangan','namangan'],['Andijon','andijon'],['Farg‘ona','fargona'],['Samarqand','samarqand'],
  ['Buxoro','buxoro'],['Jizzax','jizzax'],['Navoiy','navoiy'],['Qashqadaryo','qashqadaryo'],
  ['Surxondaryo','surxondaryo'],['Sirdaryo','sirdaryo'],['Xorazm','xorazm'],['Qoraqalpog‘iston','qaraqalpaqstan']
].map(([name,slug,group='General'])=>({name,group,country:'UZ',page:'https://mtrk.uz/uz/live/'+slug}));

function describe(c){
  const type=groups.find(([,pattern])=>pattern.test(c.group+' '+c.name))[0];
  const search=normalize([c.name,c.group,type,c.country,country(c.country),c.country==='UZ'?'uzbek uzbekiston':''].join(' '));
  return {...c,type,search};
}
export function readTvList(text){
  if (!text.startsWith('#EXTM3U')) return [];
  const list=[];
  for(const match of text.matchAll(/^#EXTINF:-1 tvg-country="([A-Z]{2})" group-title="([^"]*)",(.+)\r?\n(https:\/\/[^\s]+)/gm)){
    const [,code,group,name,url]=match;
    list.push(describe({name,group,country:code,url}));
  }
  return list;
}
let library;
function loadPlayer(){
  if(window.Hls)return Promise.resolve(window.Hls);
  if(!library) library=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='/web/hls.min.js';
    script.onload=()=>window.Hls?resolve(window.Hls):reject();
    script.onerror=()=>reject();
    document.head.append(script);
  }).catch(()=>{library=null;throw Error('player')});
  return library;
}

export function createTv(root){
  root.innerHTML=`
    <div class="tv-layout">
      <div class="tv-screen">
        <div class="tv-frame">
          <video id="tvPlayer" controls playsinline preload="none"></video>
          <button type="button" class="tv-start" hidden><span aria-hidden="true">▶</span><strong></strong><small>Efirni boshlash</small></button>
        </div>
        <div class="tv-info"><strong id="tvNow" role="status">Kanal tanlang</strong><button type="button" id="tvStop" hidden>To‘xtatish</button></div>
        <div class="tv-message" role="status"></div>
      </div>
      <div class="tv-guide">
        <div class="tv-filters">
          <select id="tvCountries" aria-label="Davlat"><option value="">Barcha davlatlar</option></select>
          <input type="search" id="tvSearch" autocomplete="off" placeholder="Kanal qidirish" aria-label="Kanal qidirish">
        </div>
        <div id="tvCats" aria-label="Yo‘nalishlar"></div>
        <div class="tv-summary"><span></span><button type="button">Yangilash</button></div>
        <div id="tvList"></div>
        <button type="button" id="tvMore" hidden>Yana ko‘rsatish</button>
      </div>
    </div>`;
  const $=s=>root.querySelector(s);
  const video=$('video'), now=$('#tvNow'), stop=$('#tvStop'), start=$('.tv-start'), message=$('.tv-message');
  const select=$('select'), query=$('input'), list=$('#tvList'), more=$('#tvMore'), categories=$('#tvCats');
  const total=$('.tv-summary span'), reload=$('.tv-summary button');
  let all=[],chosen='',rows=[],limit=36,request,lastLoaded=0,player,attempt=0,timer,selected;
  const native=!!video.canPlayType('application/vnd.apple.mpegurl');
  function clear(){
    ++attempt;
    clearTimeout(timer);
    video.onplaying=video.onerror=video.onwaiting=video.onpause=null;
    player?.destroy();player=null;
    video.pause();video.removeAttribute('src');video.load();
    stop.hidden=true;
    message.replaceChildren();
    selected=null;
    for(const row of list.querySelectorAll('[aria-current]'))row.removeAttribute('aria-current');
  }
  function preview(){
    if(selected)return;
    const c=rows.find(item=>item.url);
    start.hidden=!c;
    $('.tv-frame').hidden=!c;
    now.textContent=c?'Ko‘rish uchun kanal tanlang':rows.length?'Kanalni rasmiy saytida oching':'';
    if(c){
      start.querySelector('strong').textContent=c.name;
      start.onclick=()=>play(c);
    }
  }
  function stopPlaying(){clear();preview()}
  stop.onclick=stopPlaying;
  function play(c){
    clear();
    selected=c;
    const id=attempt;
    const current=()=>id===attempt;
    start.hidden=true;stop.hidden=false;$('.tv-frame').hidden=false;
    now.textContent=c.name+' · Ulanmoqda…';
    for(const row of list.children)if(row.dataset.key===String(rows.indexOf(c)))row.setAttribute('aria-current','true');
    const screen=$('.tv-screen');
    if(screen.getBoundingClientRect().top<80)screen.scrollIntoView({block:'start'});
    function fail(){
      if(!current())return;
      clear();
      selected=c;
      now.textContent=c.name;
      message.textContent='Efir ochilmadi. Kanal vaqtincha ishlamayotgan yoki hududingizda cheklangan bo‘lishi mumkin. ';
      const retry=document.createElement('button');
      retry.type='button';retry.textContent='Qayta urinish';retry.onclick=()=>play(c);
      message.append(retry);
      const next=rows.slice(rows.indexOf(c)+1).find(x=>x.url);
      if(next){
        const skip=document.createElement('button');
        skip.type='button';skip.textContent='Keyingi kanal';skip.onclick=()=>play(next);
        message.append(skip);
      }
      stop.hidden=false;
    }
    function wait(){
      clearTimeout(timer);
      timer=setTimeout(fail,18000);
    }
    function run(){
      if(!current())return;
      video.play().catch(err=>{
        if(!current()||err.name==='AbortError')return;
        if(err.name==='NotAllowedError'){clearTimeout(timer);now.textContent=c.name+' · ▶ ni bosing';}
        else fail();
      });
    }
    video.onplaying=()=>{clearTimeout(timer);now.textContent=c.name+' · Jonli efir'};
    video.onwaiting=()=>{if(!video.paused){now.textContent=c.name+' · Yuklanmoqda…';wait()}};
    video.onpause=()=>{clearTimeout(timer);if(current())now.textContent=c.name+' · Pauza'};
    video.onerror=fail;
    wait();
    if(native || /\.(mp4|webm|mov)([?#]|$)/i.test(c.url)){
      video.src=c.url;run();return;
    }
    loadPlayer().then(Hls=>{
      if(!current())return;
      if(!Hls.isSupported())return fail();
      player=new Hls({capLevelToPlayerSize:true,maxBufferLength:18,backBufferLength:12});
      player.on(Hls.Events.ERROR,(_,error)=>{if(error.fatal)fail()});
      player.on(Hls.Events.MANIFEST_PARSED,run);
      player.loadSource(c.url);
      player.attachMedia(video);
    }).catch(fail);
  }

  function draw(){
    const term=normalize(query.value.trim());
    rows=all.filter(c=>(!select.value||c.country===select.value)&&(!chosen||c.type===chosen)&&(!term||c.search.includes(term)));
    total.textContent=rows.length+' ta kanal';
    list.replaceChildren();
    if(!rows.length)list.textContent='Kanal topilmadi. Davlat yoki qidiruvni o‘zgartiring.';
    for(const [index,c] of rows.slice(0,limit).entries()){
      const row=document.createElement(c.page?'a':'button');
      if(c.page){
        row.href=c.page;row.target='_blank';row.rel='noopener noreferrer';
        row.onclick=()=>{stopPlaying()};
      }else{
        row.type='button';row.onclick=()=>play(c);
        if(c===selected)row.setAttribute('aria-current','true');
      }
      row.className='tv-item';row.dataset.key=index;
      const badge=document.createElement('span'),txt=document.createElement('span'),name=document.createElement('strong');
      const detail=document.createElement('small'),icon=document.createElement('span');
      badge.className='tv-flag';badge.textContent=flag(c.country);badge.setAttribute('aria-hidden','true');
      name.textContent=c.name;
      detail.textContent=country(c.country)+(c.type==='Boshqa'?'':' · '+c.type)+(c.page?' · MTRK sayti':'');
      icon.className='tv-icon';icon.textContent=c.page?'↗':'▶';
      txt.append(name,detail);row.append(badge,txt,icon);list.append(row);
    }
    more.hidden=limit>=rows.length;
    preview();
  }
  function filter(){
    limit=36;
    const available=new Set(all.filter(c=>!select.value||c.country===select.value).map(c=>c.type));
    if(!available.has(chosen))chosen='';
    for(const button of categories.children){
      button.hidden=!!button.value&&!available.has(button.value);
      button.setAttribute('aria-pressed',String(button.value===chosen));
    }
    draw();
  }
  for(const label of ['',...groups.map(g=>g[0])]){
    const button=document.createElement('button');
    button.type='button';button.value=label;button.textContent=label||'Hammasi';
    button.onclick=()=>{chosen=label;filter()};
    categories.append(button);
  }
  more.onclick=()=>{limit+=36;draw()};
  select.onchange=filter;query.oninput=filter;
  async function load(){
    if(request)return;
    const ctrl=new AbortController();
    request=ctrl;
    const timeout=setTimeout(()=>ctrl.abort(),15000);
    reload.disabled=true;total.textContent='Kanallar yuklanmoqda…';
    try {
      const r=await fetch('/api/tv',{signal:ctrl.signal,cache:'no-cache'});
      if(!r.ok)throw Error('unavailable');
      const channels=readTvList(await r.text());
      if(!channels.length)throw Error('empty');
      if(ctrl!==request)return;
      const mode=r.headers.get('X-TV-List');
      all=mode==='provider'?channels:[...channels.slice(0,8),...national.map(describe),...channels.slice(8)];
      const current=select.value;
      const priority=['UZ','RU','KZ','TJ','KG','TR'];
      const codes=[...new Set(all.map(c=>c.country))];
      const rank=c=>priority.includes(c)?priority.indexOf(c):10;
      codes.sort((a,b)=>rank(a)-rank(b)||country(a).localeCompare(country(b),'uz'));
      select.replaceChildren(new Option('Barcha davlatlar',''));
      for(const code of codes)select.add(new Option(flag(code)+' '+country(code),code));
      select.value=codes.includes(current)?current:'';
      lastLoaded=Date.now();
      filter();
      if(mode==='backup'||mode==='stale')total.textContent+=' · Zaxira ro‘yxat';
    } catch {
      if(ctrl!==request)return;
      total.textContent='Ro‘yxat yuklanmadi';
      if(!all.length)list.textContent='Internetni tekshirib, «Yangilash»ni bosing.';
    } finally {
      clearTimeout(timeout);
      if(ctrl===request){request=null;reload.disabled=false}
    }
  }
  reload.onclick=load;
  return {
    open(){
      if(!native)loadPlayer().catch(()=>{});
      if(all.length)draw();
      if(!all.length||Date.now()-lastLoaded>300000)load();
    },
    leave(){
      request?.abort();request=null;reload.disabled=false;
      clear();
    }
  };
}
