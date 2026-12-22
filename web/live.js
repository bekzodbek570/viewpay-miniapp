const iceServers=[{urls:['stun:stun.l.google.com:19302','stun:stun1.l.google.com:19302']}];
// Let the camera supply its natural framing; requesting a forced 9:16 capture can crop a landscape sensor.
export const liveCaptureOptions={audio:{echoCancellation:true,noiseSuppression:true,channelCount:{ideal:1}},video:{facingMode:{ideal:'user'},width:{ideal:640},height:{ideal:640},resizeMode:{ideal:'none'},frameRate:{ideal:12,max:15}}};
function gather(pc,ms=6500){
  if(pc.iceGatheringState==='complete')return Promise.resolve();
  return new Promise(resolve=>{
    const finish=()=>{clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',changed);resolve()};
    const changed=()=>{if(pc.iceGatheringState==='complete'||pc.signalingState==='closed')finish()};
    const timer=setTimeout(finish,ms);pc.addEventListener('icegatheringstatechange',changed);
  });
}
async function tune(pc){
  for(const s of pc.getSenders())try{
    const p=s.getParameters();if(!p.encodings?.length)continue;
    p.encodings=p.encodings.map(e=>({...e,maxBitrate:s.track.kind==='video'?300000:32000,...(s.track.kind==='video'?{maxFramerate:15}:{})}));await s.setParameters(p);
  }catch{}
}
const el=(tag,cls,value)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(value)node.textContent=value;return node};
export function mountLive(target,account,signIn){
  if(!account?.initData){target.textContent='Jonli efirni ko‘rish uchun VibeGo hisobingizga kiring.';signIn?.('live');return;}
  if(!document.getElementById('vibe-live-style')){
    const css=el('link');css.id='vibe-live-style';css.rel='stylesheet';css.href='/web/live.css';document.head.append(css);
  }
  const wrap=el('section','live-wrap'),card=el('article','live-card');
  const stage=el('section','live-stage');stage.setAttribute('aria-label','Jonli video');
  const heading=el('h1','live-heading','VibeGo LIVE');
  const label=el('div','live-label','Ulanmoqda…');label.setAttribute('role','status');
  const video=el('video','live-video');video.controls=false;video.playsInline=true;video.hidden=true;video.disablePictureInPicture=true;
  const poster=el('div','live-poster');poster.append(el('div','live-logo','◉'),el('h2','','Jonli efir'),el('p','','Administrator bilan jonli muloqot'));
  const stageTop=el('header','live-stage-top');
  const profile=el('div','live-profile');const avatar=el('span','live-avatar','V');avatar.setAttribute('aria-hidden','true');
  const names=el('div','live-names');names.append(el('strong','','VibeGo'),el('small','','Administrator'));profile.append(avatar,names,label);
  const count=el('span','live-viewers','◉ 0');count.setAttribute('aria-label','Ulangan tomoshabinlar');stageTop.append(profile,count);
  const controls=el('div','live-overlay-controls');
  const stop=el('button','live-icon live-danger','✕');stop.setAttribute('aria-label','Efirni tugatish');
  const leave=el('button','live-icon','✕');leave.setAttribute('aria-label','Tomoshani to‘xtatish');
  const audible=el('button','live-icon','🔈');audible.setAttribute('aria-label','Ovozni boshqarish');
  controls.append(audible,stop,leave);
  for(const node of [stop,leave,audible]){node.type='button';node.hidden=true;}
  const floats=el('div','live-heart-floats');floats.setAttribute('aria-hidden','true');
  const interaction=el('section','live-interaction');interaction.hidden=true;
  const comments=el('div','live-comments');comments.setAttribute('role','log');comments.setAttribute('aria-label','Jonli izohlar');comments.setAttribute('aria-live','polite');
  const empty=el('p','live-empty','Hozircha izohlar yo‘q');comments.append(empty);
  const reactions=el('aside','live-reactions');
  const heart=el('button','live-heart','♥');heart.type='button';heart.setAttribute('aria-label','Yurak yuborish');
  const hearts=el('span','live-heart-count','0');hearts.setAttribute('aria-label','Jami yuraklar');
  const giftBtn=el('button','live-gift','🎁');giftBtn.type='button';giftBtn.hidden=true;giftBtn.setAttribute('aria-label','V Coin bilan virtual sovg‘a yuborish');reactions.append(giftBtn,heart,hearts);
  const form=el('form','live-composer');const input=el('input','live-input');input.type='text';input.placeholder='Izoh yozing…';input.maxLength=180;input.autocomplete='off';input.setAttribute('aria-label','Jonli efirga izoh yozish');
  const submit=el('button','live-send','➤');submit.type='submit';submit.setAttribute('aria-label','Izohni yuborish');form.append(input,submit);
  const moderation=el('button','live-moderation','Izohlarni yopish');moderation.type='button';moderation.hidden=true;
  interaction.append(comments,reactions,form,moderation);
  const cta=el('div','live-stage-cta');
  const start=el('button','live-primary','◉ Jonli efirni boshlash');
  const watch=el('button','live-primary','▶ Tomosha qilish');const retry=el('button','live-secondary','Qayta ulanish');
  for(const button of [start,watch,retry]){button.type='button';button.hidden=true;cta.append(button);}
  const message=el('p','live-message');message.setAttribute('role','alert');
  const giftToast=el('div','live-gift-toast');giftToast.hidden=true;giftToast.setAttribute('role','status');stage.append(giftToast);
  const giftRetry=el('button','live-gift-retry','Sovg‘a natijasini tekshirish');giftRetry.type='button';giftRetry.hidden=true;
  const stats=el('p','live-stats','Sinov rejimi');const note=el('p','live-note','Bu 10 daqiqalik P2P sinov efiri: video saqlanmaydi. Tarmoq manzili boshqa ishtirokchiga ko‘rinishi, ayrim tarmoqlarda video ulanmasligi mumkin. Izohlar barcha efir ishtirokchilariga ko‘rinadi, efir yakunida o‘chadi.');
  const warning=el('p','live-note','Efirni boshlash kamera va mikrofonni tomoshabinlarga uzatadi. Faqat ommaga ko‘rsatishga ruxsat bergan odamlar va joylarni tasvirga oling.');warning.hidden=true;
  stage.append(video,poster,stageTop,controls,floats,interaction,cta);
  const giftDialog=el('dialog','live-gift-dialog');giftDialog.setAttribute('aria-label','Virtual sovg‘alar');
  const giftTitle=el('h2','','Virtual sovg‘alar'),giftInfo=el('p','live-gift-info','V Coin balansingizdan sarflanadi. Sovg‘alar real pulsiz virtual belgilar.');
  const giftChoices=el('div','live-gift-choices');const giftConfirm=el('button','live-gift-confirm','Tasdiqlash'),giftClose=el('button','live-gift-close','Bekor qilish');
  giftConfirm.type=giftClose.type='button';giftConfirm.disabled=true;giftDialog.append(giftTitle,giftInfo,giftChoices,giftConfirm,giftClose);
  const pushContainer=el('div','live-push-container');
  card.append(stage,message,giftRetry,stats,warning,note,pushContainer);wrap.append(heading,card,giftDialog);target.replaceChildren(wrap);
  import('./live-push.js').then(m=>m.mountLivePush(pushContainer,account)).catch(()=>{});
  let ws=null,admin=false,ready=false,dead=false,live=null,hosting=false,watching=false,pending=false,camera=null;
  let viewer=null,requestTimer=null,remainingTimer=null,connectGeneration=0;
  let viewerLimit=4,durationMs=600000,heartTotal=0,commentsEnabled=true,lastHeart=0,lastComment=0,commentPending=false,sentText='';
  const peers=new Map(),commentRows=new Map();
  const giftStorageKey='vibe.liveGift:'+String(account.initDataUnsafe?.user?.id||'session');
  let catalog=[],selectedGift=null,pendingGift=null,giftBusy=false,giftTimeout=null,giftToastTimer=null;
  try{const item=JSON.parse(localStorage.getItem(giftStorageKey)||'null');if(item&&typeof item.id==='string'&&/^[A-Za-z0-9_-]{32}$/.test(item.id)&&typeof item.kind==='string'&&/^[a-z]{3,20}$/.test(item.kind)&&typeof item.nonce==='string'&&/^[a-f0-9]{32,64}$/.test(item.nonce))pendingGift=item;}catch{}
  const clearGiftBusy=()=>{clearTimeout(giftTimeout);giftTimeout=null;giftBusy=false;};
  function rememberGift(item){const previous=pendingGift;pendingGift=item;try{if(item)localStorage.setItem(giftStorageKey,JSON.stringify(item));else if(JSON.parse(localStorage.getItem(giftStorageKey)||'null')?.nonce===previous?.nonce)localStorage.removeItem(giftStorageKey);}catch{}}
  function readOtherPending(){try{const item=JSON.parse(localStorage.getItem(giftStorageKey)||'null');if(item&&/^[A-Za-z0-9_-]{32}$/.test(item.id)&&/^[a-z]{3,20}$/.test(item.kind)&&/^[a-f0-9]{32,64}$/.test(item.nonce)&&!pendingGift)pendingGift=item;}catch{}}
  function giftNotice(data){
    const kind=catalog.find(g=>g.id===data?.kind);if(!kind||typeof data.name!=='string')return;
    giftToast.replaceChildren(el('span','live-gift-toast-emoji',kind.emoji),el('span','live-gift-toast-text',data.name+' · '+kind.label+' ('+kind.cost+' VC)'));
    giftToast.hidden=false;clearTimeout(giftToastTimer);giftToastTimer=setTimeout(()=>{giftToast.hidden=true;},2400);
  }
  function openGifts(){
    readOtherPending();if(pendingGift){err('Oldingi sovg‘a natijasini avval tekshiring.');render();return;}
    if(!watching||!viewer?.mediaReady||!live||!catalog.length||giftBusy)return;
    selectedGift=null;giftConfirm.disabled=true;giftConfirm.textContent='Tasdiqlash';giftInfo.textContent='Sovg‘ani tanlang. V Coin balansingizdan yechiladi; real pul emas.';
    giftChoices.replaceChildren(...catalog.map(kind=>{
      const button=el('button','live-gift-choice');button.type='button';button.setAttribute('aria-pressed','false');
      button.append(el('span','live-gift-emoji',kind.emoji),el('strong','',kind.label),el('small','',kind.cost+' VC'));
      button.onclick=()=>{selectedGift=kind;for(const b of giftChoices.children)b.setAttribute('aria-pressed',String(b===button));giftInfo.textContent=kind.label+' sovg‘asi · '+kind.cost+' V Coin balansingizdan sarflanadi.';giftConfirm.textContent=kind.cost+' VC sarflashni tasdiqlash';giftConfirm.disabled=false;};return button;
    }));
    if(typeof giftDialog.showModal==='function')giftDialog.showModal();else giftDialog.setAttribute('open','');
  }
  function closeGiftDialog(){if(typeof giftDialog.close==='function'){if(giftDialog.open)giftDialog.close();}else giftDialog.removeAttribute('open');}
  function transmitGift(){
    if(!ready||giftBusy||!pendingGift)return;
    if(!catalog.some(g=>g.id===pendingGift.kind)){err('Sovg‘alar xizmati hozir ishlamayapti.');return;}
    giftBusy=true;err('V Coin amali tekshirilmoqda…');render();
    if(!send({action:'gift',id:pendingGift.id,giftId:pendingGift.kind,nonce:pendingGift.nonce,confirm:true})){clearGiftBusy();render();return;}
    giftTimeout=setTimeout(()=>{clearGiftBusy();err('Natija hali tasdiqlanmadi. Shu sovg‘ani qayta tekshiring.');render();},12000);
  }
  giftBtn.onclick=openGifts;giftClose.onclick=closeGiftDialog;
  giftConfirm.onclick=()=>{
    readOtherPending();if(pendingGift){closeGiftDialog();err('Oldingi sovg‘a natijasini avval tekshiring.');render();return;}
    if(!selectedGift||pendingGift||!watching||!viewer?.mediaReady||!live||giftBusy)return;
    if(!globalThis.crypto?.getRandomValues){err('Xavfsiz sovg‘a yuborish bu brauzerda ishlamaydi.');closeGiftDialog();return;}
    const nonce=Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>b.toString(16).padStart(2,'0')).join('');
    rememberGift({id:live.id,kind:selectedGift.id,nonce});closeGiftDialog();transmitGift();
  };
  giftRetry.onclick=transmitGift;

  const err=text=>{message.textContent=text||''};
  function render(){
    label.textContent=!ready?'OFLAYN':hosting||live?'● LIVE':'KUTILMOQDA';
    label.classList.toggle('on',!!live&&ready);warning.hidden=!admin||hosting;
    start.hidden=!(ready&&admin&&!live&&!pending);stop.hidden=!hosting;watch.hidden=!(ready&&live&&!hosting&&!watching&&!pending);
    watch.disabled=!!live&&live.count>=viewerLimit;watch.textContent=watch.disabled?'Tomoshabinlar uchun joy qolmadi':'▶ Tomosha qilish';
    leave.hidden=!watching;retry.hidden=ready||pending;audible.hidden=!(watching&&video.srcObject);
    audible.textContent=video.paused?'▶':video.muted?'🔇':'🔈';audible.setAttribute('aria-label',video.paused?'Videoni ochish':video.muted?'Ovozni yoqish':'Ovozni o‘chirish');
    poster.hidden=!video.hidden;poster.querySelector('p').textContent=!ready?'Jonli xizmatga ulaning':pending?'Ulanmoqda…':live?'Administrator hozir jonli':admin?'Boshlashda kamera va mikrofon tomoshabinlarga uzatiladi.':'Administrator bilan jonli muloqot';
    interaction.hidden=!(hosting||watching);heart.hidden=hosting;heart.disabled=!watching||!live;hearts.textContent=String(heartTotal);
    comments.setAttribute('aria-live',interaction.hidden?'off':'polite');empty.hidden=commentRows.size>0;
    giftBtn.hidden=!watching||!viewer?.mediaReady||!catalog.length;giftBtn.disabled=giftBusy||!!pendingGift;giftRetry.hidden=!pendingGift;giftRetry.disabled=!ready||giftBusy;giftRetry.textContent=giftBusy?'Sovg‘a tekshirilmoqda…':'Sovg‘a natijasini tekshirish';
    count.textContent='◉ '+(live?.viewers||0);count.setAttribute('aria-label',(live?.viewers||0)+' ta ulangan tomoshabin');
    moderation.hidden=!hosting;moderation.textContent=commentsEnabled?'Izohlarni yopish':'Izohlarni yoqish';
    input.disabled=!(hosting||watching)||!commentsEnabled&&!hosting;submit.disabled=input.disabled||commentPending;
    input.placeholder=!commentsEnabled&&!hosting?'Izohlar yopilgan':'Izoh yozing…';
    const limit=Math.round(durationMs/60000);
    stats.textContent=live?(live.viewers+' ulangan · '+live.count+' / '+viewerLimit+' joy band · '+Math.max(0,Math.ceil((live.endsAt-Date.now())/60000))+' daqiqa qoldi'):
      ('Sinov: '+viewerLimit+' ta bir vaqtdagi tomoshabin · '+limit+' daqiqa');
  }
  function clearSocial(){
    commentRows.clear();comments.replaceChildren(empty);empty.hidden=false;floats.replaceChildren();clearTimeout(giftToastTimer);giftToast.hidden=true;closeGiftDialog();heartTotal=0;commentsEnabled=true;input.value='';lastHeart=0;lastComment=0;commentPending=false;sentText='';
  }
  function removeComment(id){const row=commentRows.get(id);if(row){row.remove();commentRows.delete(id);}empty.hidden=commentRows.size>0;}
  function addComment(comment){
    if(!comment||typeof comment.id!=='string'||typeof comment.name!=='string'||typeof comment.text!=='string'||commentRows.has(comment.id))return;
    const nearBottom=comments.scrollHeight-comments.scrollTop-comments.clientHeight<60;
    const row=el('div','live-comment'),body=el('div','live-comment-body');
    const name=el('strong',comment.host?'live-comment-admin':'live-comment-name',comment.host?'Administrator ✓':comment.name+' · Tomoshabin');const content=el('span','live-comment-text',comment.text);body.append(name,content);row.append(body);
    if(hosting){const del=el('button','live-delete','×');del.type='button';del.setAttribute('aria-label','Izohni o‘chirish');del.onclick=()=>live&&send({action:'remove-comment',id:live.id,commentId:comment.id});row.append(del);}
    comments.append(row);commentRows.set(comment.id,row);while(commentRows.size>40)removeComment(commentRows.keys().next().value);
    empty.hidden=true;if(nearBottom)comments.scrollTop=comments.scrollHeight;
  }
  function animateHeart(){
    if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
    if(floats.childElementCount>=8)floats.firstElementChild?.remove();const floating=el('span','live-floating-heart','♥');
    floating.style.setProperty('--drift',(Math.round(Math.random()*28)-14)+'px');floats.append(floating);setTimeout(()=>floating.remove(),1400);
  }
  function send(q){if(ws?.readyState!==1||!ready)return false;try{ws.send(JSON.stringify(q));return true}catch{return false}}
  function clearRequest(){clearTimeout(requestTimer);requestTimer=null;pending=false;}
  function clearVideo(){video.pause();video.srcObject=null;video.hidden=true;audible.hidden=true;}
  function closePeer(item){if(!item)return;clearTimeout(item.timer);try{item.pc.close()}catch{}}
  function stopCamera(){
    for(const p of peers.values())closePeer(p);peers.clear();
    const old=camera;camera=null;if(old)for(const t of old.getTracks()){t.onended=null;t.stop();}
    hosting=false;clearVideo();
  }
  function stopViewer(){closePeer(viewer);viewer=null;watching=false;if(!hosting)clearVideo()}
  function stopAll(){clearRequest();stopViewer();stopCamera();clearSocial();}
  function makePeer(peer,host){
    const pc=new RTCPeerConnection({iceServers}),item={pc,peer,timer:null,mediaReady:false};
    const reject=()=>{
      if(pc.signalingState==='closed')return;
      if(host){if(peers.get(peer)!==item)return;peers.delete(peer);}
      else{if(viewer!==item)return;stopViewer();err('Bevosita video ulanmagan. Boshqa internet tarmog‘ida qayta urinib ko‘ring.');render();}
      send({action:'reject',peer});closePeer(item);
    };
    pc.onconnectionstatechange=()=>{
      if(pc.connectionState==='connected'){clearTimeout(item.timer);if(host)send({action:'media-ready',peer});}
      else if(host)send({action:'media-stopped',peer});
      if(!host&&viewer===item&&pc.connectionState==='disconnected'){item.mediaReady=false;send({action:'media-stopped',peer});render();}
      else if(!host&&viewer===item&&pc.connectionState==='connected'&&!video.paused){item.mediaReady=true;send({action:'media-ready',peer});render();}
      if(pc.connectionState==='failed')reject();
      if(pc.connectionState==='disconnected'){
        clearTimeout(item.timer);item.timer=setTimeout(()=>{if(pc.connectionState!=='connected')reject()},12000);
      }
    };
    pc.oniceconnectionstatechange=()=>{if(pc.iceConnectionState==='failed')reject()};
    if(host)pc.ontrack=reject; // viewers must never send media back
    item.reject=reject;item.timer=setTimeout(reject,25000);return item;
  }
  async function offer(peer){
    if(!hosting||!camera||peers.has(peer))return;
    let item;
    try{
      item=makePeer(peer,true);peers.set(peer,item);
      for(const track of camera.getTracks())item.pc.addTransceiver(track,{direction:'sendonly',streams:[camera]});
      await item.pc.setLocalDescription(await item.pc.createOffer());await tune(item.pc);await gather(item.pc);
      if(holding(item,peer)&&!send({action:'offer',peer,description:{type:item.pc.localDescription.type,sdp:item.pc.localDescription.sdp}}))item.reject();
    }catch{if(item)item.reject();else send({action:'reject',peer})}
  }
  const holding=(item,peer)=>hosting&&peers.get(peer)===item&&item.pc.signalingState!=='closed';
  async function answer(peer,description){
    if(!watching||viewer?.peer!==peer)return;
    const item=viewer;
    try{
      const output=new MediaStream();video.srcObject=output;video.hidden=false;video.muted=false;render();
      item.pc.ontrack=ev=>{if(viewer!==item)return;if(!output.getTracks().includes(ev.track))output.addTrack(ev.track);
        video.play().catch(()=>{audible.hidden=false});};
      await item.pc.setRemoteDescription(description);
      // Do not open the viewer's camera or microphone, even for an invalid offer.
      for(const transceiver of item.pc.getTransceivers())transceiver.direction='recvonly';
      await item.pc.setLocalDescription(await item.pc.createAnswer());await gather(item.pc);
      if(viewer===item&&!send({action:'answer',peer,description:{type:item.pc.localDescription.type,sdp:item.pc.localDescription.sdp}}))item.reject();
    }catch{item.reject()}
  }
  function resetViewer(reason){clearRequest();stopViewer();clearSocial();if(reason==='network')err('Video ulanmagan. Boshqa internet tarmog‘ida qayta urinib ko‘ring.');render()}
  function handle(data){
    if(data.event==='ready'){admin=!!data.admin;ready=true;pending=false;catalog=Array.isArray(data.gifts)?data.gifts.filter(g=>g&&/^[a-z]{3,20}$/.test(g.id)&&typeof g.label==='string'&&typeof g.emoji==='string'&&Number.isSafeInteger(g.cost)&&g.cost>0).slice(0,12):[];err(pendingGift?'Oldingi V Coin sovg‘asi natijasini tekshiring.':'');render();return;}
    if(data.event==='state'){
      if(live&&live.id!==data.live?.id)clearSocial();
      live=data.live;viewerLimit=data.viewerLimit;durationMs=data.durationMs;
      if(!data.hosting&&hosting){clearRequest();stopCamera()}
      if(!data.watching&&watching){clearRequest();stopViewer()}
      render();return;
    }
    if(data.event==='started'){clearRequest();clearSocial();hosting=true;render();return;}
    if(data.event==='watching'){
      clearRequest();clearSocial();watching=true;err('Videoga ulanmoqda…');
      try{viewer=makePeer(data.peer,false)}catch{send({action:'reject',peer:data.peer});resetViewer('network');}
      render();return;
    }
    if(data.event==='social'){if(!hosting&&!watching)return;commentsEnabled=data.commentsEnabled===true;heartTotal=Number(data.hearts)||0;for(const comment of Array.isArray(data.comments)?data.comments:[])addComment(comment);comments.scrollTop=comments.scrollHeight;render();return;}
    if(data.event==='comment'){if(!hosting&&!watching)return;if(data.removed)removeComment(data.removed);addComment(data.comment);return;}
    if(data.event==='comment-removed'){removeComment(data.id);return;}
    if(data.event==='comments-enabled'){commentsEnabled=data.enabled===true;render();return;}
    if(data.event==='heart'){if(!hosting&&!watching)return;heartTotal=Number(data.hearts)||0;hearts.textContent=String(heartTotal);animateHeart();return;}
    if(data.event==='comment-accepted'){if(input.value.trim()===sentText)input.value='';sentText='';commentPending=false;err('');render();return;}
    if(data.event==='gift'){if(hosting||watching)giftNotice(data.gift);return;}
    if(data.event==='gift-receipt'){if(!pendingGift||data.nonce!==pendingGift.nonce)return;clearGiftBusy();rememberGift(null);err('Sovg‘a tasdiqlandi · '+data.cost+' VC sarflandi. Qolgan balans: '+data.balanceAfter+' VC');render();return;}
    if(data.event==='gift-error'){if(!pendingGift||data.nonce!==pendingGift.nonce)return;clearGiftBusy();if(!data.retryable)rememberGift(null);err(data.error||'Sovg‘a holatini tekshiring.');render();return;}
    if(data.event==='viewer-joined'){void offer(data.peer);return;}
    if(data.event==='viewer-left'){const p=peers.get(data.peer);if(p){peers.delete(data.peer);closePeer(p)}return;}
    if(data.event==='offer'){void answer(data.peer,data.description);return;}
    if(data.event==='answer'){
      const p=peers.get(data.peer);if(p&&holding(p,data.peer))p.pc.setRemoteDescription(data.description).catch(p.reject);return;
    }
    if(data.event==='left'){resetViewer(data.reason);return;}
    if(data.event==='ended'){
      stopAll();live=null;err(data.reason==='time-limit'?'10 daqiqalik sinov efiri yakunlandi.':'Efir yakunlandi.');render();return;
    }
    if(data.event==='error'){if(commentPending){commentPending=false;sentText='';}if(pending){clearRequest();if(!hosting)stopCamera();}err(data.error||'Bajarib bo‘lmadi.');render();}
  }
  async function connect(){
    if(dead||pending||ready)return;
    const generation=++connectGeneration;pending=true;retry.hidden=true;label.textContent='Ulanmoqda…';err('');
    try{
      const response=await fetch('/api/site-live',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',credentials:'same-origin',body:JSON.stringify({action:'connect',initData:account.initData}),signal:AbortSignal.timeout(8000)});
      const data=await response.json();if(!response.ok||!data.ticket)throw Error(data.error||'Xizmatga ulanish imkoni bo‘lmadi.');
      if(dead||generation!==connectGeneration)return;
      ws=new WebSocket((location.protocol==='https:'?'wss:':'ws:')+'//'+location.host+'/api/site-live-stream');
      const socket=ws;
      const deadline=setTimeout(()=>{if(ws===socket&&!ready)socket.close()},10000);
      socket.onopen=()=>socket.send(JSON.stringify({ticket:data.ticket}));
      socket.onmessage=event=>{if(dead||ws!==socket)return;try{handle(JSON.parse(event.data))}catch{err('Video ma’lumoti noto‘g‘ri.')}};
      socket.onerror=()=>{clearTimeout(deadline);socket.close()};
      socket.onclose=()=>{clearTimeout(deadline);if(ws!==socket||dead)return;ws=null;ready=false;live=null;admin=false;clearGiftBusy();stopAll();err(pendingGift?'Ulanish uzildi. Qayta ulang va sovg‘a natijasini tekshiring.':'Ulanish uzildi. Qayta ulanishni bosing.');render();};
    }catch(error){if(!dead&&generation===connectGeneration){pending=false;ready=false;err(error.message||'Ulanish bajarilmadi.');render();}}
  }
  start.onclick=async()=>{
    if(!ready||!admin||live||pending)return;
    if(!window.RTCPeerConnection||!navigator.mediaDevices?.getUserMedia){err('Bu brauzer kamerali jonli efirni qo‘llamaydi. Chrome yoki Safari’da oching.');return;}
    pending=true;render();err('Kamera va mikrofon ruxsatini kutmoqda…');
    try{
      const stream=await navigator.mediaDevices.getUserMedia(liveCaptureOptions);
      if(dead||!pending||!ready){stream.getTracks().forEach(t=>t.stop());return;}
      camera=stream;video.srcObject=camera;video.muted=true;video.hidden=false;video.play().catch(()=>{});render();
      camera.getTracks().forEach(t=>{t.onended=()=>{if(hosting){send({action:'end'});stopAll();render()}};});
      if(!send({action:'start'}))throw Error('Efirni boshlash imkoni bo‘lmadi.');
      err('');requestTimer=setTimeout(()=>{if(!hosting){stopAll();send({action:'end'});err('Efirni boshlash tasdiqlanmadi.');render()}},8000);
    }catch(error){stopAll();err(error.name==='NotAllowedError'?'Kamera yoki mikrofon ruxsati berilmadi.':'Kamera yoki mikrofonni ishga tushirib bo‘lmadi.');render();}
  };
  stop.onclick=()=>{send({action:'end'});stopAll();render()};
  watch.onclick=()=>{
    if(!ready||!live||pending||watching||hosting||live.count>=viewerLimit)return;
    if(!window.RTCPeerConnection){err('Bu brauzer jonli efirni qo‘llamaydi.');return;}
    pending=true;err('Tomosha uchun ulanish so‘ralmoqda…');render();
    if(!send({action:'watch',id:live.id})){clearRequest();render();return;}
    requestTimer=setTimeout(()=>{send({action:'leave'});resetViewer('network')},8000);
  };
  leave.onclick=()=>{send({action:'leave'});resetViewer();err('Tomosha to‘xtatildi.');};
  audible.onclick=()=>{if(video.paused){video.play().catch(()=>err('Video ijrosini brauzer blokladi.'));}else video.muted=!video.muted;render();};
  video.addEventListener('playing',()=>{if(watching&&viewer){viewer.mediaReady=true;err('');send({action:'media-ready',peer:viewer.peer});render();}});
  video.addEventListener('pause',()=>{if(watching&&viewer){viewer.mediaReady=false;send({action:'media-stopped',peer:viewer.peer});render();}});
  heart.onclick=()=>{const t=Date.now();if(!watching||!live||t-lastHeart<800)return;lastHeart=t;send({action:'heart',id:live.id});};
  form.onsubmit=event=>{event.preventDefault();const text=input.value.trim(),t=Date.now();if(!text||!live||!hosting&&!watching||!commentsEnabled&&!hosting||commentPending)return;
    if(t-lastComment<2500){err('Izohlar orasida bir necha soniya kuting.');return;}
    if(send({action:'comment',id:live.id,text})){lastComment=t;commentPending=true;sentText=text;render();}
  };
  moderation.onclick=()=>{if(hosting&&live)send({action:'set-comments',id:live.id,enabled:!commentsEnabled});};
  retry.onclick=connect;
  const dispose=()=>{if(dead)return;dead=true;++connectGeneration;if(hosting)send({action:'end'});else if(watching)send({action:'leave'});stopAll();clearGiftBusy();clearInterval(remainingTimer);try{ws?.close()}catch{}window.removeEventListener('pagehide',dispose);};
  window.addEventListener('pagehide',dispose,{once:true});
  window.addEventListener('pageshow',event=>{if(event.persisted&&dead)location.reload()});
  remainingTimer=setInterval(()=>{
    if(!target.isConnected){dispose();return;}
    // The local clock may differ; it is only a display. The server enforces the limit.
    if(live)render();
  },5000);
  render();void connect();
  return dispose;
}
