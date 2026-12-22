import {showName} from './name-emoji.js';
import {createCallTones} from './direct-ring.js';

const icon=path=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>';
const icons={
  flip:icon('<path d="M5 7h3l2-2h4l2 2h3a2 2 0 0 1 2 2v10H3V9a2 2 0 0 1 2-2Z"/><path d="M8 13a4 4 0 0 1 7-2l1 2m0-3v3h-3m3 1a4 4 0 0 1-7 2l-1-2m0 3v-3h3"/>'),
  camera:icon('<rect x="2.5" y="6" width="13.5" height="12" rx="3" fill="currentColor" stroke="none"/><path d="m18 10 5-4v12l-5-4Z" fill="currentColor" stroke="none"/>'),
  cameraOff:icon('<path d="m3 3 18 18"/><path d="M16 10V8a2 2 0 0 0-2-2H8m-5 4v6a2 2 0 0 0 2 2h9m4-8 4-3v10l-3-2"/>'),
  speaker:icon('<path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor" stroke="none"/><path d="M16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>'),
  mic:icon('<rect x="9" y="2" width="6" height="13" rx="3" fill="currentColor" stroke="none"/><path d="M5.5 11v1.5a6.5 6.5 0 0 0 13 0V11M12 19v3"/>'),
  micOff:icon('<path d="m3 3 18 18M9 10V5a3 3 0 0 1 6 0v7m-9 0a6 6 0 0 0 6 7m6-7v1m-6 6v3"/>'),
  hang:icon('<path d="M3 16c3-4 15-4 18 0v3l-5 1-1-4H9l-1 4-5-1Z" fill="currentColor" stroke="none"/>'),
  pick:icon('<path d="M5 3h4l2 5-3 2c1 3 3 5 6 6l2-3 5 2v4c0 2-3 3-5 2C8 18 5 15 3 8 2 6 3 3 5 3Z" fill="currentColor" stroke="none"/>'),
  compact:icon('<path d="M8 3v5H3m13 13v-5h5M8 8 3 3m13 13 5 5"/>'),
  expand:icon('<path d="M8 3H3v5m13 13h5v-5M3 3l6 6m12 12-6-6"/>')
};
const control=(id,label,symbol)=>'<button type="button" id="vd'+id+'" class="vd-call-control" aria-label="'+label+'"><i>'+icons[symbol]+'</i><span>'+label+'</span></button>';
export function formatCallElapsed(milliseconds){
  const seconds=Math.max(0,Math.floor((Number.isFinite(milliseconds)?milliseconds:0)/1000));
  const pad=value=>String(value).padStart(2,'0');
  return seconds>=3600?pad(Math.floor(seconds/3600))+':'+pad(Math.floor(seconds/60)%60)+':'+pad(seconds%60):pad(Math.floor(seconds/60))+':'+pad(seconds%60);
}

// Only a browser's own, permission-gated device chooser can select an output.
// Never infer that a speaker/earpiece toggle is possible on a phone.
export function supportsCallOutput(mediaDevices,target){
  return typeof mediaDevices?.selectAudioOutput==='function'&&typeof target?.setSinkId==='function';
}
export async function selectCallOutput(mediaDevices,target,isCurrent=()=>true){
  if(!supportsCallOutput(mediaDevices,target)||!isCurrent())return null;
  const device=await mediaDevices.selectAudioOutput();
  if(!isCurrent()||typeof device?.deviceId!=='string')return null;
  await target.setSinkId(device.deviceId);
  return isCurrent()?device:null;
}

// Replace just the video track. The same MediaStream and audio track are
// retained by the WebRTC sender and encrypted relay. If a single camera
// handset needs the old device released, restore it if opening the new one fails.
export async function rotateVideoTrack(call,capture,isCurrent=()=>!call.closed){
  const stream=call.stream,old=stream?.getVideoTracks()[0];
  if(!old||!isCurrent())return false;
  const before=old.getSettings?.().facingMode||call.facing||'user';
  const after=before==='environment'?'user':'environment',enabled=old.enabled;
  const acquire=async facing=>{
    const incoming=await capture({audio:false,video:{...(call.lowData?callMediaConstraints('video',true).video:{}),facingMode:{exact:facing}}});
    const track=incoming.getVideoTracks()[0];
    for(const t of incoming.getTracks())if(t!==track)t.stop();
    if(!track)throw Error('Kamera topilmadi.');
    return track;
  };
  const install=async(track,facing)=>{
    if(!isCurrent()){track.stop();return false}
    track.enabled=enabled;
    const pc=call.pc;
    const sender=!call.relaying&&pc?.signalingState!=='closed'&&pc?.getSenders?.().find(s=>s.track===old);
    try{if(sender)await sender.replaceTrack(track)}catch(e){if(!call.relaying&&pc.signalingState!=='closed'){track.stop();throw e}}
    if(!isCurrent()){track.stop();return false}
    stream.removeTrack(old);stream.addTrack(track);old.stop();call.facing=track.getSettings?.().facingMode||facing;return true;
  };
  let released=false;
  try{
    let next;
    try{next=await acquire(after)}catch(e){
      if(!['NotReadableError','AbortError'].includes(e?.name)||!isCurrent())throw e;
      old.stop();released=true;next=await acquire(after);
    }
    return await install(next,after);
  }catch(error){
    if(released&&isCurrent()){
      try{await install(await acquire(before),before)}catch{}
    }
    throw error;
  }
}

// Prefer clear speech, limit video to an efficient mobile-friendly size,
// and let the browser's built-in congestion control adapt the actual bitrate.
export const callMediaConstraints=(kind,lowData=false)=>({
  audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:{ideal:1}},
  video:kind==='video'?{facingMode:{ideal:'user'},width:{ideal:lowData?640:1280},height:{ideal:lowData?360:720},frameRate:{ideal:lowData?15:24,max:lowData?20:30}}:false
});
export async function tuneCallSenders(pc,lowData=false){
  if(!pc?.getSenders)return;
  for(const sender of pc.getSenders()){
    if(!sender.track||!sender.getParameters||!sender.setParameters)continue;
    try{
      const p=sender.getParameters();
      if(!p.encodings?.length)continue;
      if(sender.track.kind==='video'){
        p.degradationPreference='maintain-framerate';
        const bitrate=lowData?350000:1200000,fps=lowData?20:30;
        p.encodings=p.encodings.map(e=>({...e,maxBitrate:Math.min(e.maxBitrate||bitrate,bitrate),maxFramerate:Math.min(e.maxFramerate||fps,fps)}));
      }else if(sender.track.kind==='audio')p.encodings=p.encodings.map(e=>({...e,maxBitrate:Math.min(e.maxBitrate||48000,48000)}));
      else continue;
      await sender.setParameters(p);
    }catch{/* Unsupported browser parameters must not interrupt a call. */}
  }
}
// A new ICE generation can arrive before its SDP. Never let a stale
// candidate from the previous network make an otherwise healthy call fail.
export function candidateMatchesDescription(candidate,description){
  if(!description)return false;
  const ufrag=candidate?.usernameFragment;
  if(!ufrag)return true;
  return String(description.sdp||'').split(/\r?\n/).some(line=>line==='a=ice-ufrag:'+ufrag);
}
// The server forwards signalling between the two connected website sessions.
// Media capture starts only after a click on a call or accept button.
export function calls(request,notice,device,send,lowData=()=>false){
  let active;
  const dialog=document.createElement('dialog');
  dialog.className='vd-call';dialog.id='vdCall';dialog.setAttribute('aria-labelledby','vdCaller');
  dialog.innerHTML='<div class="vd-call-body">'+
    '<div class="vd-streams" hidden><canvas id="vdScreen" hidden></canvas><video id="vdRemote" autoplay playsinline></video><video id="vdLocal" muted autoplay playsinline></video></div>'+
    '<button type="button" id="vdResize" class="vd-call-resize" aria-label="Kichraytirish">'+icons.compact+'</button>'+
    '<div class="vd-call-info"><div class="vd-face" aria-hidden="true"></div><h2 id="vdCaller"></h2><p id="vdState" role="status"></p><p id="vdDuration" role="timer" aria-label="Qo‘ng‘iroq davomiyligi" hidden></p><p id="vdCameraNotice" role="status" hidden></p><p id="vdOutputNotice" role="status" hidden></p></div>'+
    '<audio id="vdAudio" autoplay></audio><button type="button" id="vdPlay" hidden>Ovozni yoqish</button><button type="button" id="vdRingEnable" hidden>Jiringlashni yoqish</button>'+
    '<div class="vd-call-controls">'+control('Speaker','Ovoz chiqishi','speaker')+control('Flip','Aylantirish','flip')+control('Camera','Videoni o‘chirish','camera')+control('Mic','Ovozni o‘chirish','mic')+control('Hang','Yakunlash','hang')+control('Pick','Qabul qilish','pick')+'</div></div>';
  document.body.append(dialog);
  const el=id=>dialog.querySelector('#vd'+id);
  const status=(text,phase='connecting')=>{
    if(active)clearInterval(active.clock);
    dialog.dataset.phase=phase;el('State').textContent=text;el('Duration').hidden=true;
  };
  function connected(c){
    if(c!==active)return;
    c.connectedAt??=Date.now();
    status('Ulandi','connected');
    const tick=()=>{if(c===active)el('Duration').textContent=formatCallElapsed(Date.now()-c.connectedAt)};
    tick();el('Duration').hidden=false;c.clock=setInterval(tick,1000);
  }
  const tones=createCallTones(device.id,{onBlocked:blocked=>{el('RingEnable').hidden=!blocked||!active}});
  const unlock=()=>tones.unlock();
  window.addEventListener('pointerdown',unlock,{capture:true,passive:true});
  window.addEventListener('keydown',unlock,{capture:true,passive:true});
  window.addEventListener('pagehide',()=>tones.stop(),{once:true});
  el('RingEnable').onclick=unlock;
  function setControl(id,label,symbol,on){
    const button=el(id);button.setAttribute('aria-label',label);
    button.querySelector('span').textContent=label;button.querySelector('i').innerHTML=icons[symbol];
    if(on!=null)button.setAttribute('aria-pressed',String(on));else button.removeAttribute('aria-pressed');
  }
  const outputTarget=c=>c.relaying?c.context:el(c.kind==='video'?'Remote':'Audio');
  function updateOutput(c){
    const button=el('Speaker'),supported=supportsCallOutput(navigator.mediaDevices,outputTarget(c));
    button.disabled=!supported||!c.stream||!!c.selectingOutput;
    button.title=supported?'Ovoz chiqish qurilmasini tanlash':'Ovoz chiqishini telefon yoki kompyuter sozlamalaridan o‘zgartiring.';
    button.setAttribute('aria-label',button.title);
  }
  function updateMedia(c){
    const audio=c.stream?.getAudioTracks()[0],video=c.stream?.getVideoTracks()[0];
    el('Mic').disabled=!audio;el('Camera').disabled=!video||!!c.switching;el('Flip').disabled=!video||!!c.switching;
    setControl('Mic',audio?.enabled===false?'Ovozni yoqish':'Ovozni o‘chirish',audio?.enabled===false?'micOff':'mic',audio?.enabled!==false);
    setControl('Camera',video?.enabled===false?'Videoni yoqish':'Videoni o‘chirish',video?.enabled===false?'cameraOff':'camera',video?.enabled!==false);
    dialog.dataset.facing=c.facing||'user';
    dialog.classList.toggle('vd-video-off',video?.enabled===false);updateOutput(c);
  }
  function paint(c,waiting){
    const video=c.kind==='video';
    dialog.dataset.kind=c.kind;dialog.classList.toggle('vd-waiting',waiting);
    dialog.classList.remove('vd-has-remote','vd-compact','vd-video-off','vd-has-local');
    dialog.dataset.facing='user';el('Resize').innerHTML=icons.compact;
    el('Resize').setAttribute('aria-label','Kichraytirish');el('CameraNotice').hidden=true;el('OutputNotice').hidden=true;
    el('Remote').hidden=false;el('Screen').hidden=true;
    showName(el('Caller'),c.peer.name,c.peer.emoji);
    const face=dialog.querySelector('.vd-face');face.classList.remove('vd-avatar');
    const initial=Array.from(c.peer.name||'?')[0]?.toUpperCase()||'?';
    face.textContent=initial;
    if(typeof c.peer.avatar==='string'&&c.peer.avatar.startsWith('data:image/jpeg;base64,/9j/')&&c.peer.avatar.length<=20000){
      const img=document.createElement('img');img.alt='';face.classList.add('vd-avatar');face.replaceChildren(img);
      img.onerror=()=>{if(active===c&&img.parentNode===face){face.classList.remove('vd-avatar');face.textContent=initial}};
      img.src=c.peer.avatar;
    }
    dialog.querySelector('.vd-streams').hidden=!video||waiting;
    el('Speaker').hidden=waiting;el('Mic').hidden=waiting;el('Camera').hidden=waiting||!video;el('Flip').hidden=waiting||!video;
    el('Pick').hidden=!waiting;setControl('Hang',waiting?'Rad etish':'Yakunlash','hang');
    updateMedia(c);
    el('Play').hidden=true;
    if(!dialog.open)dialog.showModal();
  }
  function stop(message,tell=true){
    const c=active;if(!c)return;
    tones.stop();active=null;c.closed=true;clearInterval(c.clock);clearTimeout(c.timer);clearTimeout(c.fallback);clearTimeout(c.disconnected);clearTimeout(c.recoverTimer);
    c.relay?.stop();c.context?.close().catch(()=>{});
    if(tell&&c.id)request('end',{id:c.id}).catch(()=>{});
    c.stream?.getTracks().forEach(t=>t.stop());
    c.pc?.close();
    for(const id of ['Remote','Local','Audio']){el(id).pause();el(id).srcObject=null}
    if(dialog.open)dialog.close();
    if(message)notice(message);
  }
  dialog.oncancel=e=>{e.preventDefault();stop()};
  el('Hang').onclick=()=>stop();
  el('Mic').onclick=()=>toggle('audio');
  el('Speaker').onclick=async()=>{
    const c=active;if(!c||!c.stream||c.selectingOutput||!supportsCallOutput(navigator.mediaDevices,outputTarget(c)))return;
    c.selectingOutput=true;updateOutput(c);el('OutputNotice').hidden=true;
    const target=outputTarget(c);
    // Keep the permission-gated chooser in this user gesture. If the call
    // switches transport or ends while it is open, do not apply the selection.
    try{
      const selected=await selectCallOutput(navigator.mediaDevices,target,()=>active===c&&outputTarget(c)===target);
      if(selected&&active===c){c.outputId=selected.deviceId;el('OutputNotice').textContent='Ovoz chiqishi tanlandi.';el('OutputNotice').hidden=false;}
    }catch(error){if(active===c&&error?.name!=='NotAllowedError'){el('OutputNotice').textContent='Ovoz chiqishini o‘zgartirib bo‘lmadi.';el('OutputNotice').hidden=false}}
    finally{c.selectingOutput=false;if(active===c)updateOutput(c)}
  };
  el('Camera').onclick=()=>toggle('video');
  el('Resize').onclick=()=>{
    const compact=dialog.classList.toggle('vd-compact');
    el('Resize').innerHTML=compact?icons.expand:icons.compact;
    el('Resize').setAttribute('aria-label',compact?'Kengaytirish':'Kichraytirish');
  };
  function toggle(kind){
    const c=active,track=c?.stream?.getTracks().find(t=>t.kind===kind);if(!track)return;
    track.enabled=!track.enabled;updateMedia(c);
  }
  el('Flip').onclick=async()=>{
    const c=active;if(!c?.stream||c.switching)return;
    c.switching=true;updateMedia(c);el('CameraNotice').hidden=true;
    try{
      const changed=await rotateVideoTrack(c,options=>navigator.mediaDevices.getUserMedia(options),()=>active===c);
      if(changed&&active===c){
        el('Local').srcObject=null;el('Local').srcObject=c.stream;el('Local').play().catch(()=>{});
      }
    }catch{
      if(active===c){
        el('CameraNotice').textContent='Boshqa kameraga o‘tib bo‘lmadi.';el('CameraNotice').hidden=false;
        if(c.stream.getVideoTracks()[0]?.readyState==='live'){
          el('Local').srcObject=null;el('Local').srcObject=c.stream;el('Local').play().catch(()=>{});
        }
      }
    }finally{c.switching=false;if(active===c)updateMedia(c)}
  };
  function emit(c,signal){
    if(c===active&&c.id)request('signal',{id:c.id,signal}).catch(()=>{if(active===c)stop('Aloqa uzildi.')});
  }
  function warmCallAudio(c){
    // Warm WebAudio on the user's actual tap, but do not open the microphone
    // while ringing: on mobile capture can reroute or attenuate the ringback.
    try{c.context??=new AudioContext();c.context.resume().catch(()=>{});}catch{}
  }
  async function prepare(c){
    if(!navigator.mediaDevices?.getUserMedia)throw Error('Brauzer qo‘ng‘iroqni qo‘llamaydi.');
    status('Qurilma ruxsati kutilmoqda…','connecting');
    warmCallAudio(c);
    c.lowData=!!lowData();
    const stream=await navigator.mediaDevices.getUserMedia(callMediaConstraints(c.kind,c.lowData));
    if(active!==c){stream.getTracks().forEach(t=>t.stop());return false}
    c.stream=stream;c.facing=stream.getVideoTracks()[0]?.getSettings?.().facingMode||'user';
    if(c.kind==='video'){el('Local').srcObject=stream;dialog.classList.add('vd-has-local');el('Local').play().catch(()=>{})}
    updateMedia(c);
    if(!globalThis.RTCPeerConnection)return true;
    const pc=c.pc=new RTCPeerConnection({iceServers:[{urls:['stun:stun.l.google.com:19302','stun:stun1.l.google.com:19302']}]});
    pc.onicecandidate=event=>{if(event.candidate)emit(c,{type:'ice',candidate:event.candidate.toJSON()})};
    pc.onconnectionstatechange=()=>{
      if(active!==c||c.relaying)return;
      if(pc.connectionState==='connected'){
        tones.stop();clearTimeout(c.timer);clearTimeout(c.fallback);clearTimeout(c.disconnected);clearTimeout(c.recoverTimer);
        c.everConnected=true;c.recovering=false;connected(c);void tuneCallSenders(pc,c.lowData);
      }else if(pc.connectionState==='failed'){
        if(c.everConnected)recover(c);else switchPath(c);
      }else if(pc.connectionState==='disconnected'){
        status('Aloqa tiklanmoqda…');clearTimeout(c.disconnected);
        c.disconnected=setTimeout(()=>c.everConnected?recover(c):switchPath(c),1700);
      }
    };
    pc.ontrack=event=>{
      if(active!==c||c.relaying)return;
      const player=el(c.kind==='video'?'Remote':'Audio');
      const stream=event.streams[0]||player.srcObject||new MediaStream();
      if(!event.streams.length)stream.addTrack(event.track);
      player.srcObject=stream;
      const playing=ok=>{if(c===active&&!c.relaying)el('Play').hidden=ok};
      const play=()=>player.play().then(()=>{playing(true);if(c===active&&c.kind==='video'&&player.videoWidth>0)dialog.classList.add('vd-has-remote')},()=>playing(false));
      if(c.kind==='video')player.onloadeddata=()=>{if(c===active&&!c.relaying&&player.videoWidth>0)dialog.classList.add('vd-has-remote')};
      el('Play').onclick=play;play();
    };
    stream.getTracks().forEach(t=>pc.addTrack(t,stream));
    return true;
  }
  async function configureIce(c){
    if(c.iceSetup)return c.iceSetup;
    c.iceSetup=(async()=>{
      try{
        const {iceServers}=await request('ice-config',{id:c.id});
        if(active!==c||c.relaying||!c.pc||!Array.isArray(iceServers)||!iceServers.length)return;
        const config=c.pc.getConfiguration();
        c.pc.setConfiguration({...config,iceServers:[...config.iceServers,...iceServers]});
        c.turnReady=iceServers.some(row=>[row.urls].flat().some(url=>typeof url==='string'&&/^turns?:/.test(url)));
      }catch{/* Older servers/browsers and unconfigured TURN still use the existing path. */}
    })();
    return c.iceSetup;
  }
  async function restartOffer(c){
    if(c!==active||c.relaying||!c.initiator||!c.pc||c.offerInFlight)return;
    const pc=c.pc;
    if(pc.signalingState!=='stable')return;
    c.offerInFlight=true;
    try{
      const offer=await pc.createOffer({iceRestart:true});
      if(active!==c||c.relaying)return;
      await pc.setLocalDescription(offer);
      if(active===c&&!c.relaying)emit(c,pc.localDescription.toJSON());
    }catch{if(active===c&&!c.relaying)switchPath(c)}
    finally{c.offerInFlight=false;}
  }
  function recover(c){
    if(c!==active||c.relaying||c.recovering)return;
    c.recovering=true;status('Aloqa tiklanmoqda…');
    clearTimeout(c.fallback);clearTimeout(c.recoverTimer);
    c.recoverTimer=setTimeout(()=>{if(active===c&&c.recovering)switchPath(c)},9000);
    if(c.initiator)void restartOffer(c);
    else request('restart-ice',{id:c.id}).catch(()=>{if(active===c)switchPath(c)});
  }
  function switchPath(c){
    if(c!==active||c.relaying||c.requested)return;
    c.requested=true;
    request('relay',{id:c.id}).catch(e=>failed(c,e));
  }
  async function activateRelay(c){
    if(c.relaying)return;
    tones.stop();c.relaying=true;clearTimeout(c.fallback);clearTimeout(c.disconnected);clearTimeout(c.timer);clearTimeout(c.recoverTimer);
    status('Aloqa tiklanmoqda…');updateOutput(c);
    c.timer=setTimeout(()=>{if(active===c)stop('Aloqa o‘rnatilmadi.')},16000);
    // Audio routing is optional and must never delay establishing the relay.
    if(c.outputId!=null)void(async()=>{
      if(typeof c.context?.setSinkId==='function'){
        try{await c.context.setSinkId(c.outputId)}catch{if(active===c){el('OutputNotice').textContent='Zaxira aloqa joriy ovoz chiqishidan foydalanadi.';el('OutputNotice').hidden=false}}
      }else if(active===c){el('OutputNotice').textContent='Zaxira aloqa joriy ovoz chiqishidan foydalanadi.';el('OutputNotice').hidden=false}
    })();
    c.pc?.close();el('Play').hidden=true;dialog.classList.remove('vd-has-remote');
    for(const id of ['Remote','Audio']){el(id).pause();el(id).srcObject=null}
    const {relay}=await import('./direct-relay.js');
    if(c!==active)return;
    c.relay=await relay({device,call:c,send,el,
      connected:()=>{if(c===active){clearTimeout(c.timer);connected(c)}},
      videoReady:()=>{if(c===active)dialog.classList.add('vd-has-remote')},
      error:()=>{if(c===active)stop('Ovoz uzatilmadi.')}
    });
    if(c!==active)c.relay?.stop();
  }
  function guard(c,waitingForOffer=false){
    clearTimeout(c.fallback);
    c.fallback=setTimeout(()=>switchPath(c),waitingForOffer?22000:c.turnReady?12000:6500);
    clearTimeout(c.timer);
    c.timer=setTimeout(()=>{if(active===c)stop('Ulanish vaqti tugadi.')},32000);
  }
  function failed(c,e){
    if(active!==c)return;
    const media=['NotAllowedError','NotReadableError','NotFoundError','OverconstrainedError'].includes(e?.name);
    stop(media?'Mikrofon yoki kamerani va brauzer ruxsatini tekshiring.':e.message||'Ulanib bo‘lmadi.');
  }
  async function start(peer,kind){
    if(active)return;
    if(!peer.online)return notice('Suhbatdosh saytda emas. Xabar qoldirishingiz mumkin.');
    tones.stopPreview();tones.unlock();
    const c=active={peer,kind,ice:[],initiator:true};paint(c,false);
    warmCallAudio(c);status('So‘rov yuborilmoqda…','requesting');
    try{
      // Wait for the server to confirm the other side is really being rung.
      // No microphone/camera is requested until the other side accepts.
      const {id}=await request('ring',{to:peer.id,kind});
      if(active!==c){request('end',{id}).catch(()=>{});return}
      c.id=id;
      if(c.earlyEvent?.id===id){await incoming(c.earlyEvent);return;}
      status('Chaqirilmoqda…','ringing');tones.start('outgoing');
    }catch(e){failed(c,e)}
  }
  el('Pick').onclick=async()=>{
    const c=active;if(!c)return;
    tones.stop();paint(c,false);
    try{
      if(!await prepare(c))return;
      status('Ulanmoqda…');guard(c,true);await request('accept',{id:c.id});
    }catch(e){failed(c,e)}
  };
  async function incoming(event){
    if(event.event==='ring'){
      if(active)return;
      active={...event,ice:[],initiator:false};paint(active,true);
      status(event.kind==='video'?'Kiruvchi videoqo‘ng‘iroq':'Kiruvchi ovozli qo‘ng‘iroq','incoming');
      tones.start('incoming');
      return;
    }
    const c=active;if(!c)return;
    if(c.initiator&&!c.id&&['accepted','ended'].includes(event.event)){c.earlyEvent=event;return;}
    if(event.id!==c.id)return;
    if(event.event==='ended'){
      stop(({declined:'Qo‘ng‘iroq rad etildi.',timeout:'Javob berilmadi.',other:'Boshqa oynada qabul qilindi.',disconnected:'Suhbatdosh saytdan chiqdi.'})[event.reason]||'Qo‘ng‘iroq yakunlandi.',false);
      return;
    }
    if(event.event==='accepted'){
      if(c.accepted||!c.initiator)return;
      c.accepted=true;c.preparing=true;tones.stop();status('Ulanmoqda…');
      try{
        if(!await prepare(c)||c!==active)return;
        c.preparing=false;
        if(c.pendingRelay||!c.pc){if(c.pendingRelay)await activateRelay(c);else switchPath(c);return;}
        await configureIce(c);
        if(c!==active||c.relaying)return;guard(c);
        await c.pc.setLocalDescription(await c.pc.createOffer());emit(c,c.pc.localDescription.toJSON());
      }catch(e){failed(c,e)}
      finally{c.preparing=false;}
      return;
    }
    const pc=c.pc;
    try{
      if(event.event==='relay'){if(c.preparing){c.pendingRelay=true;return;}return await activateRelay(c);}
      if(c.relaying)return;
      if(!pc){switchPath(c);return}
      if(event.event==='ice-restart'&&c.initiator&&c.everConnected){
        if(!c.recovering)recover(c);else if(!c.offerInFlight)void restartOffer(c);
      }else if(event.event==='signal'){
        const s=event.signal;
        if(s.type==='ice'){
          if(!c.remotePending&&candidateMatchesDescription(s.candidate,pc.remoteDescription)){
            try{await pc.addIceCandidate(s.candidate)}catch{/* a late candidate is nonfatal */}
          }else if(c.ice.length<128)c.ice.push(s.candidate);
          return;
        }
        c.remotePending=true;
        try{
          if(s.type==='offer'){await configureIce(c);if(c!==active||c.relaying)return;if(!c.everConnected)guard(c);}
          await pc.setRemoteDescription(s);
        }finally{c.remotePending=false;}
        for(const candidate of c.ice.splice(0)){
          if(candidateMatchesDescription(candidate,pc.remoteDescription))try{await pc.addIceCandidate(candidate)}catch{}
        }
        if(s.type==='offer'){
          await pc.setLocalDescription(await pc.createAnswer());emit(c,pc.localDescription.toJSON());
        }
      }
    }catch(e){
      if(event.event==='relay')failed(c,e);
      else if(!c.relaying)switchPath(c);
    }
  }
  // In-flight frames from a previous call are never rendered by the next one.
  function frame(data){active?.relay?.receive(data).catch(()=>{})}
  return {start,incoming,frame,tones,disconnect:()=>{tones.stop();stop('Aloqa uzildi.',false)}};
}

