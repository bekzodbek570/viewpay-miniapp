import {showName} from './name-emoji.js';
// The server forwards signalling between the two connected website sessions.
// Media capture starts only after a click on a call or accept button.
export function calls(request,notice,device,send){
  let active;
  const dialog=document.createElement('dialog');
  dialog.className='vd-call';dialog.id='vdCall';dialog.setAttribute('aria-labelledby','vdCaller');
  dialog.innerHTML='<div class="vd-call-body"><div class="vd-face" aria-hidden="true"></div>'+
    '<h2 id="vdCaller"></h2><p id="vdState" role="status"></p>'+
    '<div class="vd-streams" hidden><canvas id="vdScreen" hidden></canvas><video id="vdRemote" autoplay playsinline></video><video id="vdLocal" muted autoplay playsinline></video></div>'+
    '<audio id="vdAudio" autoplay></audio><button id="vdPlay" hidden>Ovozni yoqish</button>'+
    '<div class="vd-options"><button id="vdMic">Mikrofon</button><button id="vdCamera">Kamera</button></div>'+
    '<div class="vd-actions"><button id="vdHang"></button><button id="vdPick">Qabul qilish</button></div></div>';
  document.body.append(dialog);
  const el=id=>dialog.querySelector('#vd'+id);
  const status=text=>el('State').textContent=text;
  function paint(c,waiting){
    const video=c.kind==='video';
    showName(el('Caller'),c.peer.name,c.peer.emoji);
    const face=dialog.querySelector('.vd-face');face.textContent=c.peer.name.slice(0,1).toUpperCase();
    if(typeof c.peer.avatar==='string'&&c.peer.avatar.startsWith('data:image/jpeg;base64,/9j/')&&c.peer.avatar.length<=20000){const img=document.createElement('img');img.src=c.peer.avatar;img.alt='';face.classList.add('vd-avatar');face.replaceChildren(img)}
    dialog.querySelector('.vd-streams').hidden=!video||waiting;
    el('Mic').hidden=waiting;el('Camera').hidden=waiting||!video;
    el('Mic').textContent='Mikrofonni o‘chirish';el('Camera').textContent='Kamerani o‘chirish';
    el('Pick').hidden=!waiting;el('Hang').textContent=waiting?'Rad etish':'Yakunlash';
    el('Play').hidden=true;
    if(!dialog.open)dialog.showModal();
  }
  function stop(message,tell=true){
    const c=active;if(!c)return;
    active=null;c.closed=true;clearTimeout(c.timer);clearTimeout(c.fallback);clearTimeout(c.disconnected);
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
  el('Mic').onclick=()=>toggle('audio','Mic','Mikrofonni');
  el('Camera').onclick=()=>toggle('video','Camera','Kamerani');
  function toggle(kind,id,label){
    const track=active?.stream?.getTracks().find(t=>t.kind===kind);if(!track)return;
    track.enabled=!track.enabled;
    el(id).textContent=label+(track.enabled?' o‘chirish':' yoqish');
  }
  function emit(c,signal){
    if(c===active&&c.id)request('signal',{id:c.id,signal}).catch(()=>{if(active===c)stop('Aloqa uzildi.')});
  }
  async function prepare(c){
    if(!navigator.mediaDevices?.getUserMedia)throw Error('Brauzer qo‘ng‘iroqni qo‘llamaydi.');
    status('Qurilma ruxsati kutilmoqda…');
    // Unlock playback while this user gesture is still active on mobile.
    try{
      c.context=new AudioContext();
      c.context.resume().catch(()=>{});
    }catch{}
    const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:c.kind==='video'?{facingMode:'user'}:false});
    if(active!==c){stream.getTracks().forEach(t=>t.stop());return false}
    c.stream=stream;
    if(c.kind==='video')el('Local').srcObject=stream;
    if(!globalThis.RTCPeerConnection)return true;
    const pc=c.pc=new RTCPeerConnection({iceServers:[{urls:['stun:stun.l.google.com:19302','stun:stun1.l.google.com:19302']}]});
    pc.onicecandidate=event=>{if(event.candidate)emit(c,{type:'ice',candidate:event.candidate.toJSON()})};
    pc.onconnectionstatechange=()=>{
      if(active!==c||c.relaying)return;
      if(pc.connectionState==='connected'){
        clearTimeout(c.timer);clearTimeout(c.fallback);clearTimeout(c.disconnected);status('Ulandi');
      }else if(pc.connectionState==='failed')switchPath(c);
      else if(pc.connectionState==='disconnected'){
        status('Aloqa tiklanmoqda…');clearTimeout(c.disconnected);
        c.disconnected=setTimeout(()=>switchPath(c),6000);
      }
    };
    pc.ontrack=event=>{
      if(active!==c||c.relaying)return;
      const player=el(c.kind==='video'?'Remote':'Audio');
      const stream=event.streams[0]||player.srcObject||new MediaStream();
      if(!event.streams.length)stream.addTrack(event.track);
      player.srcObject=stream;
      const playing=ok=>{if(c===active&&!c.relaying)el('Play').hidden=ok};
      const play=()=>player.play().then(()=>playing(true),()=>playing(false));
      el('Play').onclick=play;play();
    };
    stream.getTracks().forEach(t=>pc.addTrack(t,stream));
    return true;
  }
  function switchPath(c){
    if(c!==active||c.relaying||c.requested)return;
    c.requested=true;
    request('relay',{id:c.id}).catch(e=>failed(c,e));
  }
  async function activateRelay(c){
    if(c.relaying)return;
    c.relaying=true;clearTimeout(c.fallback);clearTimeout(c.disconnected);clearTimeout(c.timer);
    status('Aloqa tiklanmoqda…');
    c.timer=setTimeout(()=>{if(active===c)stop('Aloqa o‘rnatilmadi.')},16000);
    c.pc?.close();el('Play').hidden=true;
    for(const id of ['Remote','Audio']){el(id).pause();el(id).srcObject=null}
    const {relay}=await import('./direct-relay.js');
    if(c!==active)return;
    c.relay=await relay({device,call:c,send,el,
      connected:()=>{if(c===active){clearTimeout(c.timer);status('Ulandi')}},
      error:()=>{if(c===active)stop('Ovoz uzatilmadi.')}
    });
    if(c!==active)c.relay?.stop();
  }
  function guard(c){
    c.fallback=setTimeout(()=>switchPath(c),6500);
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
    const c=active={peer,kind,ice:[]};paint(c,false);
    try{
      if(!await prepare(c))return;
      const {id}=await request('ring',{to:peer.id,kind});
      if(active!==c){request('end',{id}).catch(()=>{});return}
      c.id=id;status('Javob kutilmoqda…');
    }catch(e){failed(c,e)}
  }
  el('Pick').onclick=async()=>{
    const c=active;if(!c)return;
    paint(c,false);
    try{
      if(!await prepare(c))return;
      status('Ulanmoqda…');guard(c);await request('accept',{id:c.id});
    }catch(e){failed(c,e)}
  };
  async function incoming(event){
    if(event.event==='ring'){
      if(active)return;
      active={...event,ice:[]};paint(active,true);
      status(event.kind==='video'?'Kiruvchi videoqo‘ng‘iroq':'Kiruvchi ovozli qo‘ng‘iroq');
      return;
    }
    const c=active;if(!c||event.id!==c.id)return;
    if(event.event==='ended'){
      stop(({declined:'Qo‘ng‘iroq rad etildi.',timeout:'Javob berilmadi.',other:'Boshqa oynada qabul qilindi.',disconnected:'Suhbatdosh saytdan chiqdi.'})[event.reason]||'Qo‘ng‘iroq yakunlandi.',false);
      return;
    }
    const pc=c.pc;
    try{
      if(event.event==='relay')return await activateRelay(c);
      if(c.relaying)return;
      if(!pc){switchPath(c);return}
      if(event.event==='accepted'){
        status('Ulanmoqda…');guard(c);
        await pc.setLocalDescription(await pc.createOffer());emit(c,pc.localDescription.toJSON());
      }else if(event.event==='signal'){
        const s=event.signal;
        if(s.type==='ice'){
          if(pc.remoteDescription)await pc.addIceCandidate(s.candidate);
          else c.ice.push(s.candidate);
          return;
        }
        await pc.setRemoteDescription(s);
        for(const candidate of c.ice.splice(0))await pc.addIceCandidate(candidate);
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
  return {start,incoming,frame,disconnect:()=>stop('Aloqa uzildi.',false)};
}
