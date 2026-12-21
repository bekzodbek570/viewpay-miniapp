import {showName} from './name-emoji.js';
import {deviceFor,channelKeys,parseCode,validCode,pretty} from './direct-keys.js';
import {calls} from './direct-rtc.js';

const $=id=>document.getElementById(id);
const svg=path=>'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>';
const phone=svg('<path d="M7.5 3H5C3 3 2 4 2.5 6.5 4 14 10 20 17.5 21.5 20 22 21 21 21 19v-2.5l-5-2-2 2c-2.5-1.3-5.2-4-6.5-6.5l2-2Z"/>');
const camera=svg('<rect x="2" y="5" width="13.5" height="14" rx="3"/><path d="m15.5 10 6-4v12l-6-4"/>');
const lock=svg('<rect x="4" y="10" width="16" height="12" rx="3"/><path d="M7 10V7a5 5 0 0 1 10 0v3M12 14v4"/>');
const copyIcon=svg('<rect x="8" y="8" width="13" height="13" rx="3"/><path d="M16 5V4a2 2 0 0 0-2-2H5a3 3 0 0 0-3 3v9a2 2 0 0 0 2 2h1"/>');
const sendIcon=svg('<path d="M3 3 22 12 3 21l3-9zm3 9h15"/>');
const arrow=svg('<path d="M20 12H4m7-7-7 7 7 7"/>');
function layout(page){
  page.innerHTML='<div id="vdLobby"><div class="vd-title"><div class="vd-icon">'+phone+'</div><div><h1>Vibe Qo‘ng‘iroq</h1><p id="vdStatus" role="status">Ulanmoqda…</p></div></div>'+
    '<div class="vd-panel"><span class="vd-label">Mening Vibe ID raqamim</span><button type="button" id="vdCopy" aria-label="Vibe ID ni nusxalash" disabled><b id="vdMine">…</b>'+copyIcon+'</button>'+
    '<button id="vdInvite" class="vd-action" disabled>Taklif havolasini nusxalash</button></div>'+
    '<form id="vdFind"><label for="vdWho">Shaxsiy suhbat boshlash</label><div class="vd-row"><input id="vdWho" aria-label="Suhbatdoshning Vibe ID raqami yoki havolasi" autocomplete="off" autocapitalize="characters" maxlength="160" placeholder="Vibe ID yoki havola"><button class="vd-primary" id="vdOpen" disabled>Ochish</button></div></form>'+
    '<div class="vd-privacy">'+lock+'<span>Xabarlar ikki suhbatdosh uchun shifrlanadi. Kalitingiz shu brauzerda saqlanadi. Brauzer ma’lumotlarini o‘chirsangiz, eski xabarlarni ocholmaysiz.</span></div>'+
    '<h2>Suhbatlar</h2><div id="vdPeople"></div></div>'+
    '<div id="vdThread" hidden><div class="vd-row vd-header"><button id="vdBack" class="vd-small" aria-label="Suhbatlarga qaytish">'+arrow+'</button>'+
    '<div class="vd-user"><strong id="vdName"></strong><small id="vdOnline"></small></div>'+
    '<button id="vdVoice" class="vd-small" aria-label="Ovozli qo‘ng‘iroq">'+phone+'</button>'+
    '<button id="vdVideo" class="vd-small" aria-label="Videoqo‘ng‘iroq">'+camera+'</button></div>'+
    '<div class="vd-badge">'+lock+'<span>Shifrlangan suhbat</span></div>'+
    '<div id="vdHistory"><button id="vdOlder" hidden>Oldingi xabarlar</button><div id="vdMessages" role="log" aria-live="polite"></div></div>'+
    '<form id="vdWrite" class="vd-row"><input id="vdText" aria-label="Xabar" maxlength="4000" placeholder="Xabar yozing…" autocomplete="off"><button id="vdSend" class="vd-primary" aria-label="Yuborish">'+sendIcon+'</button></form></div>';
}
async function copy(text,notice){
  try{await navigator.clipboard.writeText(text);notice('Nusxalandi.')}
  catch{window.prompt('Nusxalash uchun matnni tanlang',text)}
}
export async function openDirect({account,page}){
  if(!account?.initDataUnsafe?.user?.id)return;
  const css=document.createElement('link');css.rel='stylesheet';css.href='/web/direct.css';document.head.append(css);
  if(page)layout(page);
  let device;
  try{device=await deviceFor(account.initDataUnsafe.user.id,!!page)}
  catch{if(page)$('vdStatus').textContent='Shaxsiy kalit saqlanmadi. Brauzer xotirasini tekshiring.';return}
  if(!device)return;
  const tip=document.createElement('div');tip.className='vd-toast';tip.hidden=true;tip.setAttribute('role','status');document.body.append(tip);
  let timer;
  function notice(text,peer){
    clearTimeout(timer);
    tip.textContent=text;tip.hidden=false;
    if(peer){
      const a=document.createElement('a');a.textContent='Ochish';a.href='/sayt/call#'+peer.id;
      if(page)a.onclick=e=>{e.preventDefault();tip.hidden=true;show(peer.id)};
      tip.append(a);
    }
    timer=setTimeout(()=>tip.hidden=true,4800);
  }
  let ws,online=false,seq=0,retry,stopped=false,delay=900;
  const pending=new Map(),contacts=new Map();
  let selected,version=0,older=null,keys,packets=new Map(),current='';
  const pendingPeer=parseCode(location.hash);
  function request(action,data={}){
    return new Promise((resolve,reject)=>{
      if(!online||ws?.readyState!==1)return reject(Error('Saytga ulanishni kuting.'));
      const id=++seq;
      const timer=setTimeout(()=>{pending.delete(id);reject(Error('Javob kelmadi. Qayta urinib ko‘ring.'))},20000);
      pending.set(id,{resolve,reject,timer});
      ws.send(JSON.stringify({...data,seq:id,action}));
    });
  }
  const rtc=calls(request,notice,device,packet=>{
    if(online&&ws.readyState===1&&ws.bufferedAmount<64000)ws.send(packet);
  });
  function status(text){
    if(!page)return;
    $('vdStatus').textContent=text;
    $('vdOpen').disabled=!online;$('vdSend').disabled=!online;
    $('vdCopy').disabled=$('vdInvite').disabled=!online;
    if(selected)availability();
  }
  function availability(){
    const connected=online&&selected?.online;
    $('vdOnline').textContent=!online?'Ulanmoqda…':connected?'Saytda':'Oflayn';
    $('vdOnline').classList.toggle('on',!!connected);
    for(const id of ['vdVoice','vdVideo'])$(id).setAttribute('aria-disabled',String(!connected));
  }
  function people(){
    if(!page)return;
    const list=$('vdPeople');list.replaceChildren();
    if(!contacts.size){list.textContent='Suhbatdoshga Vibe ID yoki taklif havolangizni bering.';return}
    for(const peer of [...contacts.values()].sort((a,b)=>b.at-a.at)){
      const b=document.createElement('button');b.type='button';b.className='vd-person';
      const letter=document.createElement('span');letter.className='vd-letter';letter.textContent=peer.name[0]?.toUpperCase()||'V';
      const info=document.createElement('span'),name=document.createElement('strong'),meta=document.createElement('small');
      showName(name,peer.name,peer.emoji);meta.textContent=pretty(peer.id);info.append(name,meta);
      b.append(letter,info);
      if(peer.unread){const tag=document.createElement('b');tag.textContent='Yangi';b.append(tag)}
      b.onclick=()=>show(peer.id);list.append(b);
    }
  }
  async function render(items,reset=false,prepend=false){
    if(!page||!keys||!selected)return;
    const session=version,secret=keys;
    const html=document.createDocumentFragment(),list=$('vdMessages'),scroll=$('vdHistory');
    const before=scroll.scrollHeight;
    if(reset){packets=new Map();list.replaceChildren()}
    for(const item of items){
      if(session!==version)return;
      const ref=item.from+'/'+item.nonce;
      if(packets.has(ref))continue;
      packets.set(ref,true);
      const bubble=document.createElement('div');bubble.className=item.from===device.id?'vd-bubble mine':'vd-bubble';
      try{bubble.textContent=await secret.read(item)}catch{bubble.textContent='Xabarni ochib bo‘lmadi.'}
      const time=document.createElement('time');time.textContent=new Date(item.at).toLocaleTimeString('uz-UZ',{hour:'2-digit',minute:'2-digit'});
      bubble.append(time);html.append(bubble);
    }
    if(session!==version)return;
    if(prepend){list.prepend(html);scroll.scrollTop+=scroll.scrollHeight-before}
    else{list.append(html);scroll.scrollTop=scroll.scrollHeight}
    $('vdOlder').hidden=older===null;
  }
  function lobby(){
    version++;selected=null;keys=null;current='';
    $('vdText').value='';$('vdMessages').replaceChildren();$('vdThread').hidden=true;$('vdLobby').hidden=false;
    history.replaceState(null,'',location.pathname+location.search);refresh();
  }
  async function show(input){
    const id=parseCode(input);
    if(!validCode(id))return notice('Vibe ID yoki taklif havolasini tekshiring.');
    if(id===device.id)return notice('O‘zingizning ID raqamingizni kiritdingiz.');
    const turn=++version;
    $('vdOpen').disabled=true;
    try{
      const data=await request('open',{to:id});
      if(data.peer.id!==id)throw Error('Vibe ID mos kelmadi.');
      const secret=await channelKeys(device,data.peer);
      if(turn!==version)return;
      if(current!==id)$('vdText').value='';
      current=id;selected=data.peer;keys=secret;older=data.older;
      showName($('vdName'),selected.name,selected.emoji);$('vdName').title=pretty(id);availability();
      $('vdLobby').hidden=true;$('vdThread').hidden=false;
      history.replaceState(null,'',location.pathname+location.search+'#'+id);
      if(contacts.has(id))contacts.get(id).unread=false;
      await render(data.items,true);
    }catch(error){notice(error.message)}
    finally{$('vdOpen').disabled=!online}
  }
  async function refresh(){
    if(!page||!online)return;
    try{
      const {people:list}=await request('contacts');
      for(const row of list)contacts.set(row.id,{...contacts.get(row.id),...row});
      people();
    }catch(e){notice(e.message)}
  }
  if(page){
    $('vdMine').textContent=pretty(device.id);
    $('vdCopy').onclick=()=>copy(pretty(device.id),notice);
    $('vdInvite').onclick=()=>copy(location.origin+'/sayt/call#'+device.id,notice);
    $('vdFind').onsubmit=e=>{e.preventDefault();show($('vdWho').value)};
    $('vdBack').onclick=lobby;
    const back=$('wBack'),original=back.onclick;
    back.onclick=()=>selected?lobby():original();
    $('vdVoice').onclick=()=>rtc.start(selected,'audio');
    $('vdVideo').onclick=()=>rtc.start(selected,'video');
    $('vdOlder').onclick=async()=>{
      const turn=version;$('vdOlder').disabled=true;
      try{
        const data=await request('older',{to:current,part:older});
        if(turn===version){older=data.older;await render(data.items,false,true)}
      }catch(e){notice(e.message)}finally{$('vdOlder').disabled=false}
    };
    $('vdWrite').onsubmit=async event=>{
      event.preventDefault();
      const input=$('vdText'),text=input.value.trim(),to=current,turn=version;
      if(!text||!keys||$('vdSend').disabled)return;
      $('vdSend').disabled=true;
      try{
        const packet=await keys.seal(text);
        const result=await request('send',{to,packet});
        if(turn===version){
          if(input.value.trim()===text)input.value='';
          await render([result.packet]);
        }
      }catch(e){notice(e.message)}
      finally{$('vdSend').disabled=!online}
    };
    window.addEventListener('hashchange',()=>{if(location.hash)show(location.hash);else lobby()});
  }
  let first=true;
  async function receive(q){
    if(q.seq){
      const waiting=pending.get(q.seq);
      if(waiting){pending.delete(q.seq);clearTimeout(waiting.timer);q.error?waiting.reject(Error(q.error)):waiting.resolve(q.result)}
    }else if(q.event==='ready'){
      online=true;delay=900;status('Tarmoqda');
      if(page){
        refresh();
        if(current)show(current);
        else if(first&&validCode(pendingPeer))show(pendingPeer);
      }
      first=false;
    }else if(q.event==='message'){
      const id=q.peer.id,unread=id!==current&&q.packet.from!==device.id;
      contacts.set(id,{...q.peer,at:q.packet.at,unread});people();
      if(id===current){
        if(selected.emoji!==q.peer.emoji){
          selected.emoji=q.peer.emoji;
          showName($('vdName'),selected.name,selected.emoji);
        }
        await render([q.packet]);
      }
      else if(unread)notice('Yangi shaxsiy xabar',q.peer);
    }else if(q.event==='presence'){
      if(selected?.id===q.id){selected.online=q.online;availability()}
    }else await rtc.incoming(q);
  }
  function reconnect(){
    if(stopped)return;
    clearTimeout(retry);retry=setTimeout(connect,delay);delay=Math.min(30000,delay*2);
  }
  function disconnect(){
    online=false;
    for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('Aloqa uzildi.'))}
    pending.clear();rtc.disconnect();status('Qayta ulanmoqda…');
  }
  function clearPrivateView(){
    stopped=true;clearTimeout(retry);version++;selected=null;keys=null;current='';
    contacts.clear();packets.clear();tip.hidden=true;
    if(page){
      $('vdMine').textContent='—';$('vdName').textContent='';
      $('vdWho').value='';$('vdText').value='';
      $('vdMessages').replaceChildren();$('vdPeople').replaceChildren();
      $('vdThread').hidden=true;$('vdLobby').hidden=false;
    }
  }
  function expired(){
    clearPrivateView();
    if(page)location.reload();
  }
  async function connect(){
    try{
      const r=await fetch('/api/vibe-chat',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({initData:account.initData,action:'connect',publicKey:device.publicKey})});
      const data=await r.json();
      if(!r.ok||!data.ticket){
        if(r.status===401)return expired();
        if(r.status<500)clearPrivateView();
        throw Error(data.error||'Qayta kiring.');
      }
      if(stopped)return;
      const socket=ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/api/site-direct');
      socket.binaryType='arraybuffer';
      socket.onopen=()=>socket.send(JSON.stringify({ticket:data.ticket}));
      socket.onmessage=e=>{
        if(socket!==ws||stopped)return;
        if(e.data instanceof ArrayBuffer)return rtc.frame(e.data);
        receive(JSON.parse(e.data)).catch(()=>notice('Xabarni ochib bo‘lmadi.'));
      };
      socket.onclose=e=>{
        if(socket!==ws||stopped)return;
        disconnect();
        if(e.code===4001){clearPrivateView();status('Saytga qayta kiring.');return}
        reconnect();
      };
    }catch(e){status(e.message);reconnect()}
  }
  // The website toolbar owns the session channel, including on pages with no chat.
  function leave(){
    clearPrivateView();disconnect();ws?.close();
    window.removeEventListener('site-session-end',leave);
    window.removeEventListener('pagehide',leave);
  }
  window.addEventListener('site-session-end',leave);
  window.addEventListener('pagehide',leave);
  await connect();
}
