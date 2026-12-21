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
const paperclip=svg('<path d="M21 11 11 21a6 6 0 0 1-8-8L14 2a4 4 0 0 1 6 6L9 19a2 2 0 0 1-3-3L16 6"/>');
const stickers=['😀','😂','😍','🥰','👍','❤️','🔥','👏','🎉','😎','🙏','👋','🤔','😢','💪','🤩'];
const prefix='\u0000VibeGo:';
const maxFile=200*1024*1024,chunkSize=3*1024*1024;
const fileBinding=(id,index)=>'attachment/'+id+'/'+index;
const videoTypes=new Set(['video/mp4','video/webm','video/quicktime','video/ogg']);
function avatarView(el,avatar,fallback='V'){
  el.replaceChildren();
  if(typeof avatar==='string'&&avatar.length<=20000&&avatar.startsWith('data:image/jpeg;base64,/9j/')){
    const img=document.createElement('img');img.src=avatar;img.alt='';img.onerror=()=>el.textContent=fallback;el.append(img);
  }else el.textContent=fallback;
}
async function profilePicture(file){
  if(!file.type.startsWith('image/')||file.size>12*1024*1024)throw Error('12 MB gacha rasm tanlang.');
  const url=URL.createObjectURL(file);
  try{
    const image=new Image();image.src=url;await image.decode();
    if(!image.width||!image.height)throw Error('Rasmni ochib bo‘lmadi.');
    const canvas=document.createElement('canvas'),size=Math.min(image.width,image.height);canvas.width=canvas.height=128;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#19263d';ctx.fillRect(0,0,128,128);ctx.drawImage(image,(image.width-size)/2,(image.height-size)/2,size,size,0,0,128,128);
    for(const quality of [.8,.6,.4,.25]){const data=canvas.toDataURL('image/jpeg',quality);if(data.length<=20000)return data;}
    throw Error('Rasmni kichraytirib bo‘lmadi.');
  }finally{URL.revokeObjectURL(url)}
}
const typed=(kind,data)=>prefix+JSON.stringify({kind,...data});
function unpack(text){try{return text.startsWith(prefix)?JSON.parse(text.slice(prefix.length)):null}catch{return null}}
const arrow=svg('<path d="M20 12H4m7-7-7 7 7 7"/>');
function layout(page){
  page.innerHTML='<div id="vdLobby"><div class="vd-title"><div class="vd-icon">'+phone+'</div><div><h1>Vibe Qo‘ng‘iroq</h1><p id="vdStatus" role="status">Ulanmoqda…</p></div></div>'+
    '<div class="vd-panel"><span class="vd-label">Mening Vibe ID raqamim</span><button type="button" id="vdCopy" aria-label="Vibe ID ni nusxalash" disabled><b id="vdMine">…</b>'+copyIcon+'</button>'+
    '<button id="vdInvite" class="vd-action" disabled>Taklif havolasini nusxalash</button></div>'+
    '<div class="vd-profile"><div id="vdMyAvatar" class="vd-letter vd-avatar">V</div><div><strong>Profil rasmi</strong><small>Suhbatdoshlarga ko‘rinadi</small></div><button id="vdPhoto" type="button" disabled>Rasm qo‘yish</button><button id="vdRemovePhoto" type="button" aria-label="Profil rasmini olib tashlash" hidden>×</button><input id="vdPhotoFile" type="file" accept="image/*" hidden></div>'+
    '<form id="vdFind"><label for="vdWho">Shaxsiy suhbat boshlash</label><div class="vd-row"><input id="vdWho" aria-label="Suhbatdoshning Vibe ID raqami yoki havolasi" autocomplete="off" autocapitalize="characters" maxlength="160" placeholder="Vibe ID yoki havola"><button class="vd-primary" id="vdOpen" disabled>Ochish</button></div></form>'+
    '<div class="vd-privacy">'+lock+'<span>Xabarlar ikki suhbatdosh uchun shifrlanadi. Kalitingiz shu brauzerda saqlanadi. Brauzer ma’lumotlarini o‘chirsangiz, eski xabarlarni ocholmaysiz.</span></div>'+
    '<h2>Suhbatlar</h2><div id="vdPeople"></div></div>'+
    '<div id="vdThread" hidden><div class="vd-row vd-header"><button id="vdBack" class="vd-small" aria-label="Suhbatlarga qaytish">'+arrow+'</button>'+
    '<div id="vdPeerAvatar" class="vd-letter vd-avatar">V</div><div class="vd-user"><strong id="vdName"></strong><small id="vdOnline"></small></div>'+
    '<button id="vdVoice" class="vd-small" aria-label="Ovozli qo‘ng‘iroq">'+phone+'</button>'+
    '<button id="vdVideo" class="vd-small" aria-label="Videoqo‘ng‘iroq">'+camera+'</button></div>'+
    '<div class="vd-badge">'+lock+'<span>Shifrlangan suhbat</span></div>'+
    '<div id="vdHistory"><button id="vdOlder" hidden>Oldingi xabarlar</button><div id="vdMessages" role="log" aria-live="polite"></div></div>'+
    '<div id="vdStickers" hidden aria-label="Stikerlar"></div><form id="vdWrite" class="vd-row"><button type="button" class="vd-small" id="vdAttach" aria-label="Fayl yuborish" title="Fayl yuborish (200 MB gacha)">'+paperclip+'</button><button type="button" class="vd-small" id="vdSticker" aria-label="Stiker yuborish" title="Stikerlar">😊</button><input id="vdFile" type="file" hidden><input id="vdText" aria-label="Xabar" maxlength="4000" placeholder="Xabar yozing…" autocomplete="off"><button id="vdSend" class="vd-primary" aria-label="Yuborish">'+sendIcon+'</button></form></div>';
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
  let selected,version=0,older=null,keys,packets=new Map(),current='',sending=false,fileTarget=null,myAvatar=null,myName='V';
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
  async function fileRequest(action,data){
    const r=await fetch('/api/vibe-chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:account.initData,action,deviceId:device.id,...data})});
    const result=await r.json();if(!r.ok)throw Error(result.error||'Fayl xizmatida xatolik.');return result;
  }
  function controls(){if(page)for(const id of ['vdSend','vdAttach','vdSticker'])$(id).disabled=!online||sending||!selected}
  function status(text){
    if(!page)return;
    $('vdStatus').textContent=text;
    $('vdOpen').disabled=!online;controls();
    $('vdCopy').disabled=$('vdInvite').disabled=$('vdPhoto').disabled=$('vdRemovePhoto').disabled=!online;
    if(selected)availability();
  }
  function availability(){
    controls();
    avatarView($('vdPeerAvatar'),selected?.avatar,selected?.name?.[0]||'V');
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
      const letter=document.createElement('span');letter.className='vd-letter vd-avatar';avatarView(letter,peer.avatar,peer.name[0]?.toUpperCase()||'V');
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
      try{
        const clear=await secret.read(item),content=unpack(clear);
        if(content?.kind==='sticker'&&stickers.includes(content.value)){
          const sticker=document.createElement('span');sticker.className='vd-sticker-art';sticker.textContent=content.value;bubble.classList.add('vd-sticker-bubble');bubble.append(sticker);
        }else if(content?.kind==='file'&&typeof content.name==='string'&&Number.isInteger(content.size)&&content.size>0&&content.size<=maxFile&&typeof content.fileId==='string'&&/^[0-9a-f-]{36}$/.test(content.fileId)){
          const label=document.createElement('span');label.className='vd-file-name';label.textContent='📎 '+content.name;
          const button=document.createElement('button');button.type='button';button.className='vd-download';button.textContent='Yuklab olish · '+(content.size>=1048576?(content.size/1048576).toFixed(1)+' MB':Math.max(1,Math.ceil(content.size/1024))+' KB');
          const to=selected.id;
          async function getFile(progress){
            const {file:meta}=await fileRequest('file-read',{to,from:item.from,nonce:item.nonce});
            if(meta.size!==content.size||meta.count!==Math.ceil(content.size/chunkSize))throw Error('Fayl hajmi mos kelmadi.');
            const parts=[];
            for(let i=0;i<meta.count;i++){
              if(version!==session)throw Error('Suhbat o‘zgardi.');
              const {file}=await fileRequest('file-read',{to,from:item.from,nonce:item.nonce,index:i});
              const data=await secret.readBytes(file,fileBinding(content.fileId,i));
              if(data.byteLength!==Math.min(chunkSize,content.size-i*chunkSize))throw Error('Fayl bo‘lagi noto‘g‘ri.');
              parts.push(data);progress(Math.round((i+1)/meta.count*100));
            }
            return parts;
          }
          button.onclick=async()=>{
            const title=button.textContent;button.disabled=true;
            try{
              const parts=await getFile(p=>button.textContent='Yuklanmoqda · '+p+'%');
              if(version!==session)return;
              const url=URL.createObjectURL(new Blob(parts,{type:'application/octet-stream'}));
              const link=document.createElement('a');link.href=url;link.download=content.name.replace(/[\\/\u0000-\u001f]/g,'_').slice(0,180)||'vibe-file';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
            }catch(e){if(version===session)notice(e.message)}finally{button.textContent=title;button.disabled=false}
          };
          if(videoTypes.has(content.mime)){
            const play=document.createElement('button');play.type='button';play.className='vd-download';play.textContent='▶ Videoni ko‘rish';
            play.onclick=async()=>{
              play.disabled=true;
              try{
                const parts=await getFile(p=>play.textContent='Video yuklanmoqda · '+p+'%');if(version!==session)return;
                const video=document.createElement('video');video.controls=true;video.playsInline=true;video.preload='metadata';
                const url=URL.createObjectURL(new Blob(parts,{type:content.mime}));video.src=url;video.className='vd-file-video';
                const clean=new MutationObserver(()=>{if(!video.isConnected){video.pause();URL.revokeObjectURL(url);clean.disconnect()}});clean.observe($('vdMessages'),{childList:true,subtree:true});
                play.replaceWith(video);
              }catch(e){if(version===session)notice(e.message);play.disabled=false;play.textContent='▶ Videoni ko‘rish'}
            };
            bubble.append(label,play,button);
          }else bubble.append(label,button);
        }else bubble.textContent=clear;
      }catch{bubble.textContent='Xabarni ochib bo‘lmadi.'}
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
    $('vdText').value='';$('vdStickers').hidden=true;$('vdFile').value='';fileTarget=null;$('vdMessages').replaceChildren();$('vdThread').hidden=true;$('vdLobby').hidden=false;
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
      if(current!==id){$('vdText').value='';$('vdStickers').hidden=true;fileTarget=null;}
      current=id;selected=data.peer;keys=secret;older=data.older;
      showName($('vdName'),selected.name,selected.emoji);$('vdName').title=pretty(id);availability();
      $('vdLobby').hidden=true;$('vdThread').hidden=false;
      history.replaceState(null,'',location.pathname+location.search+'#'+id);
      if(contacts.has(id))Object.assign(contacts.get(id),data.peer,{unread:false,avatar:data.peer.avatar||null});
      await render(data.items,true);
    }catch(error){notice(error.message)}
    finally{$('vdOpen').disabled=!online}
  }
  async function refresh(){
    if(!page||!online)return;
    try{
      const {people:list}=await request('contacts');
      for(const row of list)contacts.set(row.id,{...contacts.get(row.id),...row,avatar:row.avatar||null});
      people();
    }catch(e){notice(e.message)}
  }
  if(page){
    $('vdMine').textContent=pretty(device.id);
    function setMyPhoto(avatar){myAvatar=avatar;avatarView($('vdMyAvatar'),avatar,myName[0]||'V');$('vdRemovePhoto').hidden=!avatar;$('vdPhoto').textContent=avatar?'Almashtirish':'Rasm qo‘yish'}
    $('vdPhoto').onclick=()=>$('vdPhotoFile').click();
    $('vdPhotoFile').onchange=async()=>{
      const file=$('vdPhotoFile').files[0];$('vdPhotoFile').value='';if(!file)return;
      $('vdPhoto').disabled=true;
      try{const avatar=await profilePicture(file);const result=await request('avatar',{avatar});setMyPhoto(result.avatar);notice('Profil rasmi saqlandi.')}catch(e){notice(e.message)}finally{$('vdPhoto').disabled=!online}
    };
    $('vdRemovePhoto').onclick=async()=>{try{await request('avatar',{avatar:null});setMyPhoto(null)}catch(e){notice(e.message)}};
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
    async function sendContent(text,file=null){
      const to=current,turn=version,secret=keys;
      if((!text&&!file)||!secret||!online||sending)return false;
      sending=true;controls();
      try{
        let result;
        if(file){
          const fileId=crypto.randomUUID();text=typed('file',{name:file.name.slice(0,180),size:file.size,mime:videoTypes.has(file.type)?file.type:'',fileId});
          const packet=await secret.seal(text);
          if(turn!==version)return false;
          let started=false;
          try{
            const total=Math.ceil(file.size/chunkSize),{count}=await fileRequest('file-start',{to,packet,size:file.size});started=true;
            if(count!==total)throw Error('Fayl hajmi mos kelmadi.');
            for(let index=0;index<count;index++){
              if(turn!==version)throw Error('Suhbat o‘zgardi.');
              const data=await file.slice(index*chunkSize,(index+1)*chunkSize).arrayBuffer();
              const encrypted=await secret.sealBytes(data,fileBinding(fileId,index));
              await fileRequest('file-part',{to,nonce:packet.nonce,index,file:encrypted});
              notice('Fayl yuborilmoqda · '+Math.round((index+1)/count*100)+'%');
            }
            if(turn!==version)throw Error('Suhbat o‘zgardi.');
            result=await fileRequest('file-finish',{to,nonce:packet.nonce});started=false;
          }catch(e){if(started)await fileRequest('file-abort',{to,nonce:packet.nonce}).catch(()=>{});throw e}
        }else{
          const packet=await secret.seal(text);if(turn!==version)return false;result=await request('send',{to,packet});
        }
        if(turn===version)await render([result.packet]);
        return true;
      }catch(e){notice(e.message);return false}
      finally{sending=false;controls()}
    }
    for(const value of stickers){
      const b=document.createElement('button');b.type='button';b.textContent=value;b.setAttribute('aria-label','Stiker '+value);
      b.onclick=async()=>{if(await sendContent(typed('sticker',{value})))$('vdStickers').hidden=true};$('vdStickers').append(b);
    }
    $('vdSticker').onclick=()=>$('vdStickers').hidden=!$('vdStickers').hidden;
    $('vdAttach').onclick=()=>{fileTarget={to:current,turn:version};$('vdFile').click()};
    $('vdFile').onchange=async()=>{
      const file=$('vdFile').files[0],target=fileTarget;$('vdFile').value='';fileTarget=null;
      if(!file||target?.turn!==version||target.to!==current)return;
      if(!file.size||file.size>maxFile)return notice('Fayl hajmi 200 MB dan oshmasligi kerak.');
      notice('Fayl yuborilmoqda…');
      if(await sendContent(null,file))notice('Fayl yuborildi.');
    };
    $('vdWrite').onsubmit=async event=>{
      event.preventDefault();
      const input=$('vdText'),text=input.value.trim(),turn=version;
      if(await sendContent(text)&&turn===version&&input.value.trim()===text)input.value='';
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
        myName=q.me.name||'V';myAvatar=q.me.avatar||null;avatarView($('vdMyAvatar'),myAvatar,myName[0]);$('vdRemovePhoto').hidden=!myAvatar;$('vdPhoto').textContent=myAvatar?'Almashtirish':'Rasm qo‘yish';
        refresh();
        if(current)show(current);
        else if(first&&validCode(pendingPeer))show(pendingPeer);
      }
      first=false;
    }else if(q.event==='message'){
      const id=q.peer.id,unread=id!==current&&q.packet.from!==device.id;
      contacts.set(id,{...q.peer,at:q.packet.at,unread});people();
      if(id===current){
        if(selected.avatar!==q.peer.avatar){selected.avatar=q.peer.avatar;availability()}
        if(selected.emoji!==q.peer.emoji){
          selected.emoji=q.peer.emoji;
          showName($('vdName'),selected.name,selected.emoji);
        }
        await render([q.packet]);
      }
      else if(unread)notice('Yangi shaxsiy xabar',q.peer);
    }else if(q.event==='avatar'&&page){
      if(q.id===device.id){myAvatar=q.avatar;avatarView($('vdMyAvatar'),myAvatar,myName[0]);$('vdRemovePhoto').hidden=!myAvatar;$('vdPhoto').textContent=myAvatar?'Almashtirish':'Rasm qo‘yish'}
      if(contacts.has(q.id)){contacts.get(q.id).avatar=q.avatar;people()}
      if(selected?.id===q.id){selected.avatar=q.avatar;availability()}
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
      $('vdMine').textContent='—';$('vdName').textContent='';avatarView($('vdMyAvatar'),null);avatarView($('vdPeerAvatar'),null);$('vdRemovePhoto').hidden=true;$('vdPhotoFile').value='';
      $('vdWho').value='';$('vdText').value='';$('vdStickers').hidden=true;$('vdFile').value='';fileTarget=null;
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
