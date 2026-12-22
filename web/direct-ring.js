const maxBytes=10*1024*1024;
const patterns={
  outgoing:{length:4,notes:[[0,.9,425]]}
};
// VibeGo's original polyphonic ringtone: a warm plucked synth, a soft
// bass and bright bell over two major-seventh chords. No streamed music,
// external requests or copyrighted recording. A clear pause separates repeats.
const pitch=midi=>440*Math.pow(2,(midi-69)/12);
function musicalRing(sampleRate){
  const out=new Float32Array(Math.round(sampleRate*3));
  const tau=2*Math.PI;
  function voice(start,stop,note,level,style){
    const from=Math.round(start*sampleRate),end=Math.min(out.length,Math.round(stop*sampleRate));
    const hz=pitch(note),dur=(end-from)/sampleRate;
    for(let i=from;i<end;i++){
      const t=(i-from)/sampleRate,p=tau*hz*t;
      const edge=Math.max(0,Math.min(1,t/.012,(dur-t)/.065));
      let sample;
      if(style==='bell'){
        sample=(Math.sin(p+.32*Math.sin(p*2.01)*Math.exp(-t*7))+.22*Math.sin(p*2.004)+.07*Math.sin(p*3.013))*Math.exp(-t*5);
      }else if(style==='bass'){
        sample=(Math.sin(p)+.16*Math.sin(2*p))*Math.exp(-t*2.8);
      }else{
        sample=(Math.sin(p)+.40*Math.sin(p*1.003)+.14*Math.sin(2*p)+.055*Math.sin(3*p))*Math.exp(-t*2.6)/1.6;
      }
      out[i]+=level*edge*sample;
    }
  }
  // Two flowing, distinct phrases with a brief syncopation and a final resolve.
  const melody=[[0,76],[.23,79],[.48,83],[.76,81],[1.08,79],[1.44,74],[1.68,78],[1.92,81],[2.16,83],[2.34,79]];
  for(const [t,n] of melody){
    voice(t,Math.min(2.6,t+.47),n,.29,'bell');
    voice(t+.008,Math.min(2.6,t+.36),n-12,.12,'pluck');
    if(t+.14<2.6)voice(t+.14,Math.min(2.6,t+.45),n,.044,'bell');
  }
  // Gmaj7 then Dadd9, voiced in different octaves for clarity on phone speakers.
  for(const [t,notes,bass,end] of [[0,[55,59,62,66],43,1.35],[1.44,[57,62,66,69],50,2.6]]){
    voice(t,end,bass,.15,'bass');
    notes.forEach((n,j)=>voice(t+j*.04,end,n,.065,'pluck'));
    voice(t+.72,Math.min(end,t+1.16),bass+12,.075,'bass');
  }
  let peak=0;for(const x of out)peak=Math.max(peak,Math.abs(x));
  // Compress transients and raise the sustained mid-frequency sound, so small
  // phone speakers reproduce a noticeably clearer ringtone without clipping.
  const scale=peak>0?3.2/peak:1,norm=Math.tanh(3.2);
  for(let i=0;i<out.length;i++)out[i]=.94*Math.tanh(out[i]*scale)/norm;
  return out;
}
export function toneSamples(kind,sampleRate=22050){
  if(kind==='message'){
    const out=new Float32Array(Math.round(sampleRate*.72));
    for(const [start,hz] of [[0,659.255],[.115,987.767]]){
      const from=Math.round(start*sampleRate),len=Math.round(.54*sampleRate);
      for(let i=0;i<len&&from+i<out.length;i++){
        const t=i/sampleRate,env=Math.max(0,Math.min(1,t/.012,(.54-t)/.05))*Math.exp(-t*8);
        out[from+i]+=.30*env*(Math.sin(2*Math.PI*hz*t)+.18*Math.sin(4*Math.PI*hz*t));
      }
    }
    return out;
  }
  if(kind==='classic'){
    const out=new Float32Array(Math.round(sampleRate*3));
    for(const [offset,hz] of [[0,880],[.18,1174.66],[.40,880],[1.35,880],[1.53,1174.66],[1.75,880]]){
      const start=Math.round(offset*sampleRate),len=Math.round(.36*sampleRate);
      for(let i=0;i<len&&start+i<out.length;i++){
        const t=i/sampleRate,env=Math.max(0,Math.min(1,t/.01,(.36-t)/.035))*Math.exp(-t*1.2);
        out[start+i]+=.68*env*(Math.sin(2*Math.PI*hz*t)+.18*Math.sin(4*Math.PI*hz*t));
      }
    }
    let peak=0;for(const x of out)peak=Math.max(peak,Math.abs(x));
    if(peak)for(let i=0;i<out.length;i++)out[i]=.94*Math.tanh(out[i]*2.1/peak)/Math.tanh(2.1);
    return out;
  }
  if(kind!=='outgoing')return musicalRing(sampleRate);
  const pattern=patterns.outgoing,out=new Float32Array(Math.round(sampleRate*pattern.length));
  for(const [start,duration,hz] of pattern.notes){
    const from=Math.round(start*sampleRate),length=Math.round(duration*sampleRate);
    for(let i=0;i<length&&from+i<out.length;i++){
      const t=i/sampleRate,env=Math.min(1,t/.025,(duration-t)/.04);
      out[from+i]=.77*Math.max(0,env)*(Math.sin(2*Math.PI*hz*t)+.12*Math.sin(4*Math.PI*hz*t));
    }
  }
  return out;
}
function dbAccess(scope,mode,data){
  return new Promise((resolve,reject)=>{
    if(!globalThis.indexedDB)return reject(Error('Qurilmada xotira mavjud emas.'));
    const open=indexedDB.open('vibego-call-tones',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('tones');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result,tx=db.transaction('tones',mode==='read'?'readonly':'readwrite'),store=tx.objectStore('tones');
      const req=mode==='read'?store.get(scope):data?store.put(data,scope):store.delete(scope);
      tx.oncomplete=()=>{db.close();resolve(req.result)};
      tx.onerror=tx.onabort=()=>{db.close();reject(tx.error||Error('Saqlanmadi.'))};
    };
  });
}
const gainCache=new WeakMap();
export function customToneGain(buffer,volume=1){
  if(typeof buffer?.getChannelData!=='function')return volume*.9;
  if(gainCache.has(buffer))return gainCache.get(buffer)*volume;
  let peak=0,sum=0,count=0;
  for(let channel=0;channel<Math.min(buffer.numberOfChannels||1,2);channel++){
    const data=buffer.getChannelData(channel),limit=Math.min(data.length,Math.round((buffer.sampleRate||48000)*30));
    for(let i=0;i<limit;i++){const x=Math.abs(data[i]);peak=Math.max(peak,x);sum+=x*x;count++;}
  }
  if(!peak||!count)return volume;
  const rms=Math.sqrt(sum/count),amplify=Math.min(8,.94/peak,.30/Math.max(rms,.001));
  const safe=Math.max(.02,amplify);gainCache.set(buffer,safe);return safe*volume;
}
const volumeValue=value=>Number.isFinite(value)?Math.min(1,Math.max(0,value)):1;
function loadPreferences(scope){
  try{return JSON.parse(globalThis.localStorage?.getItem('vibego.sound.'+scope)||'{}')||{}}catch{return {}}
}
export function createCallTones(scope,{contextFactory=()=>new (globalThis.AudioContext||globalThis.webkitAudioContext)(),read=()=>dbAccess(scope,'read'),write=data=>dbAccess(scope,'write',data),
  readMessage=()=>dbAccess('message:'+scope,'read'),writeMessage=data=>dbAccess('message:'+scope,'write',data),
  readOutgoing=()=>dbAccess('outgoing:'+scope,'read'),writeOutgoing=data=>dbAccess('outgoing:'+scope,'write',data),
  readPreferences=()=>loadPreferences(scope),writePreferences=data=>globalThis.localStorage?.setItem('vibego.sound.'+scope,JSON.stringify(data)),
  onBlocked=()=>{},schedule=setTimeout,cancel=clearTimeout}={}){
  let ctx,source,gain,mode=null,custom=null,label='',customMessage=null,messageLabel='',customOutgoing=null,outgoingLabel='',previewTimer,loading,messageLoading,outgoingLoading;
  const savedPrefs=readPreferences()||{};
  let prefs={calls:savedPrefs.calls!==false,messages:savedPrefs.messages!==false,ringVolume:volumeValue(savedPrefs.ringVolume),outgoingVolume:volumeValue(savedPrefs.outgoingVolume),incomingTone:savedPrefs.incomingTone==='melody'?'melody':'classic'};
  const buffers=new Map();
  function stopSource(){
    if(source){try{source.stop()}catch{}try{source.disconnect()}catch{}source=null}
    if(gain){try{gain.disconnect()}catch{}gain=null}
  }
  function stop(){mode=null;cancel(previewTimer);stopSource();onBlocked(false)}
  function builtIn(kind){
    if(buffers.has(kind))return buffers.get(kind);
    const samples=toneSamples(kind,ctx.sampleRate),buffer=ctx.createBuffer(1,samples.length,ctx.sampleRate);
    buffer.copyToChannel(samples,0);buffers.set(kind,buffer);return buffer;
  }
  function play(){
    if(!mode)return;
    const message=mode==='message'||mode==='message-preview';
    if((mode==='incoming'&&!prefs.calls)||(mode==='message'&&!prefs.messages)){onBlocked(false);return}
    if(!ctx||ctx.state!=='running'){if(!message)onBlocked(true);return}
    onBlocked(false);
    if(source)return;
    try{
      const outgoing=mode==='outgoing'||mode==='outgoing-preview',incoming=!outgoing&&!message;
      const chosen=message?customMessage:incoming?custom:customOutgoing;
      const buffer=chosen||builtIn(message?'message':incoming?(prefs.incomingTone==='classic'?'classic':'incoming'):'outgoing');
      source=ctx.createBufferSource();gain=ctx.createGain();
      const volume=message ? .85 : outgoing ? prefs.outgoingVolume : prefs.ringVolume;
      gain.gain.value=chosen?customToneGain(chosen,volume):volume;
      source.buffer=buffer;source.loop=!message;
      if(!message&&chosen)source.loopEnd=Math.min(30,chosen.duration);
      source.connect(gain);gain.connect(ctx.destination);
      if(message)source.start(0,0,Math.min(4,buffer.duration));else source.start();
    }catch{stopSource();onBlocked(true)}
  }
  function getContext(){
    if(!ctx){ctx=contextFactory();ctx.onstatechange=()=>{if(mode){if(ctx.state==='running')play();else onBlocked(true)}};}
    return ctx;
  }
  function unlock(){
    try{
      const c=getContext();
      if(c.state==='running'){play();return}
      Promise.resolve(c.resume()).then(play).catch(()=>{if(mode)onBlocked(true)});
    }catch{if(mode)onBlocked(true)}
  }
  function start(kind){
    if(!['incoming','outgoing','preview','outgoing-preview','message','message-preview'].includes(kind))return;
    if((kind==='preview'||kind==='outgoing-preview'||kind==='message-preview'||kind==='message')&&mode&&['incoming','outgoing'].includes(mode))return;
    // Do not play a delayed notification when the user eventually taps the page.
    if(kind==='message'&&(!prefs.messages||!ctx||ctx.state!=='running'||mode==='message'||mode==='preview'||mode==='outgoing-preview'||mode==='message-preview'))return;
    stop();mode=kind;unlock();play();
    const duration=kind==='preview'||kind==='outgoing-preview'?6000:(kind==='message'||kind==='message-preview')?Math.min(4000,Math.ceil((customMessage?.duration||.72)*1000))+100:0;
    if(duration)previewTimer=schedule(()=>{if(mode===kind)stop()},duration);
  }
  async function decode(file){
    const c=getContext();
    const decoded=await c.decodeAudioData(await file.arrayBuffer());
    if(!Number.isFinite(decoded.duration)||decoded.duration<.1||decoded.duration>600)throw Error('10 daqiqagacha bo‘lgan audio tanlang.');
    return decoded;
  }
  async function restore(){
    try{
      const saved=await read();
      if(saved?.file&&saved.file.size<=maxBytes){const next=await decode(saved.file);custom=next;label=String(saved.name||'Tanlangan audio')}
    }catch{}
    return label;
  }
  loading=restore();
  messageLoading=(async()=>{try{const saved=await readMessage();if(saved?.file&&saved.file.size<=maxBytes){customMessage=await decode(saved.file);messageLabel=String(saved.name||'Tanlangan audio')}}catch{}return messageLabel})();
  outgoingLoading=(async()=>{try{const saved=await readOutgoing();if(saved?.file&&saved.file.size<=maxBytes){customOutgoing=await decode(saved.file);outgoingLabel=String(saved.name||'Tanlangan audio')}}catch{}return outgoingLabel})();
  async function setOutgoingFile(file){
    await outgoingLoading;
    if(!file?.size||file.size>maxBytes||(!/^audio\//.test(file.type||'')&&!/\.(mp3|wav|m4a|aac|ogg|opus|flac)$/i.test(file.name||'')))throw Error('MP3 yoki boshqa audio: 10 MB gacha.');
    const next=await decode(file),name=String(file.name||'Tanlangan audio').slice(0,100);
    await writeOutgoing({file,name});customOutgoing=next;outgoingLabel=name;return outgoingLabel;
  }
  async function resetOutgoing(){await outgoingLoading;await writeOutgoing(null);customOutgoing=null;outgoingLabel='';}
  async function setFile(file){
    await loading;
    if(!file?.size||file.size>maxBytes||(!/^audio\//.test(file.type||'')&&!/\.(mp3|wav|m4a|aac|ogg|opus|flac)$/i.test(file.name||'')))throw Error('MP3 yoki boshqa audio: 10 MB gacha.');
    const next=await decode(file),name=String(file.name||'Tanlangan audio').slice(0,100);
    await write({file,name});custom=next;label=name;
    return label;
  }
  async function reset(){await loading;await write(null);custom=null;label='';}
  async function setMessageFile(file){
    await messageLoading;
    if(!file?.size||file.size>maxBytes||(!/^audio\//.test(file.type||'')&&!/\.(mp3|wav|m4a|aac|ogg|opus|flac)$/i.test(file.name||'')))throw Error('MP3 yoki boshqa audio: 10 MB gacha.');
    const next=await decode(file),name=String(file.name||'Tanlangan audio').slice(0,100);
    await writeMessage({file,name});customMessage=next;messageLabel=name;return messageLabel;
  }
  async function resetMessage(){await messageLoading;await writeMessage(null);customMessage=null;messageLabel='';}
  function setPreference(name,value){
    if(name==='incomingTone'){if(!['classic','melody'].includes(value))return}else if(['ringVolume','outgoingVolume'].includes(name)){if(!Number.isFinite(value))return;value=volumeValue(value)}else if(!['calls','messages'].includes(name)||typeof value!=='boolean')return;
    const next={...prefs,[name]:value};writePreferences(next);prefs=next;
    if(name==='incomingTone'&&mode==='preview'){stopSource();play();}
    if(!value&&((name==='calls'&&mode==='incoming')||(name==='messages'&&mode==='message')))stopSource();
    if(gain&&name==='ringVolume'&&['incoming','preview'].includes(mode))gain.gain.value=custom?customToneGain(custom,value):value;
    if(gain&&name==='outgoingVolume'&&['outgoing','outgoing-preview'].includes(mode))gain.gain.value=customOutgoing?customToneGain(customOutgoing,value):value;
  }
  return {start,stop,unlock,setFile,reset,setMessageFile,resetMessage,setOutgoingFile,resetOutgoing,setPreference,preferences:()=>({...prefs}),
    ready:()=>Promise.all([loading,messageLoading,outgoingLoading]),selected:()=>label,selectedMessage:()=>messageLabel,selectedOutgoing:()=>outgoingLabel,
    stopPreview:()=>{if(['preview','outgoing-preview','message-preview'].includes(mode))stop()}};
}
export function mountRingtoneSettings(root,tones){
  if(!root)return;
  root.innerHTML='<h3>Bildirishnomalar va ovozlar</h3>'+
    '<div class="vd-sound-section"><h4>Xabarlar</h4><label class="vd-check vd-sound-toggle"><span>Shaxsiy xabar bildirishnomalari</span><input id="vdMessageOn" type="checkbox" role="switch"></label><p id="vdMessageLabel" role="status">VibeGo · Xabar ohangi</p>'+
    '<div class="vd-ring-buttons"><button type="button" class="vd-action" id="vdMessagePreview">▶ Eshitish</button><button type="button" class="vd-action" id="vdMessageChoose">Musiqa tanlash</button><button type="button" class="vd-action" id="vdMessageReset">Standart</button></div><input id="vdMessageFile" type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac,.flac" hidden></div>'+
    '<div class="vd-sound-section"><h4>Kiruvchi qo‘ng‘iroq</h4><label class="vd-check vd-sound-toggle"><span>Kiruvchi qo‘ng‘iroq ovozi</span><input id="vdCallOn" type="checkbox" role="switch"></label><label class="vd-tone-volume">Ovoz balandligi <span id="vdRingVolumeValue">100%</span><input id="vdRingVolume" type="range" min="0" max="100" value="100" aria-label="Kiruvchi qo‘ng‘iroq ovozi balandligi"></label><p id="vdRingLabel" role="status">Baland telefon ohangi</p><label for="vdIncomingTone">Standart ohang</label><select id="vdIncomingTone"><option value="classic">Baland telefon ohangi</option><option value="melody">VibeGo kuyi</option></select>'+
    '<div class="vd-ring-buttons"><button type="button" class="vd-action" id="vdRingPreview">▶ Eshitish</button><button type="button" class="vd-action" id="vdRingChoose">Musiqa tanlash</button><button type="button" class="vd-action" id="vdRingReset">Standart</button></div><input id="vdRingFile" type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac,.flac" hidden></div>'+
    '<div class="vd-sound-section"><h4>Chiquvchi qo‘ng‘iroq · chaqiruv signali</h4><small>Faqat sizga, suhbatdosh javob berguncha eshitiladi.</small><label class="vd-tone-volume">Ovoz balandligi <span id="vdOutgoingVolumeValue">100%</span><input id="vdOutgoingVolume" type="range" min="0" max="100" value="100" aria-label="Chaqiruv signali ovozi balandligi"></label><p id="vdOutgoingLabel" role="status">Oddiy telefon chaqiruv signali</p><div class="vd-ring-buttons"><button type="button" class="vd-action" id="vdOutgoingPreview">▶ Eshitish</button><button type="button" class="vd-action" id="vdOutgoingChoose">Musiqa tanlash</button><button type="button" class="vd-action" id="vdOutgoingReset">Standart</button></div><input id="vdOutgoingFile" type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac,.flac" hidden></div>'+
    '<small>Har bir hisobning sozlamasi shu qurilmada alohida saqlanadi. Audio 10 MB gacha. Xabar ohangi 4 soniyagacha. Sayt yopiq bo‘lganda ovoz kafolatlanmaydi.</small>';
  const get=id=>root.querySelector('#'+id);
  const refresh=()=>{
    get('vdRingLabel').textContent=tones.selected()||(tones.preferences().incomingTone==='classic'?'Baland telefon ohangi':'VibeGo kuyi');
    get('vdMessageLabel').textContent=tones.selectedMessage()||'VibeGo · Xabar ohangi';
    const prefs=tones.preferences();
    get('vdCallOn').checked=prefs.calls;get('vdMessageOn').checked=prefs.messages;get('vdIncomingTone').value=prefs.incomingTone;
    get('vdOutgoingLabel').textContent=tones.selectedOutgoing()||'Oddiy telefon chaqiruv signali';
    for(const [id,key] of [['vdRingVolume','ringVolume'],['vdOutgoingVolume','outgoingVolume']]){const value=Math.round(prefs[key]*100);get(id).value=value;get(id+'Value').textContent=value+'%';}
  };
  refresh();tones.ready().then(refresh);
  const bind=(prefix,mode,save,reset)=>{
    const label=get(prefix+'Label'),file=get(prefix+'File');
    get(prefix+'Preview').onclick=()=>tones.start(mode);
    get(prefix+'Choose').onclick=()=>{tones.stopPreview();file.click()};
    file.onchange=async()=>{if(!file.files[0])return;try{label.textContent='Audio saqlanmoqda…';await save(file.files[0]);refresh()}catch(e){label.textContent=e.message||'Audio ochilmadi.'}finally{file.value=''}};
    get(prefix+'Reset').onclick=async()=>{tones.stopPreview();try{await reset();refresh()}catch{label.textContent='Saqlab bo‘lmadi.'}};
  };
  bind('vdRing','preview',tones.setFile,tones.reset);
  get('vdIncomingTone').onchange=async()=>{try{tones.stopPreview();tones.setPreference('incomingTone',get('vdIncomingTone').value);await tones.reset();refresh()}catch{refresh()}};
  bind('vdMessage','message-preview',tones.setMessageFile,tones.resetMessage);
  bind('vdOutgoing','outgoing-preview',tones.setOutgoingFile,tones.resetOutgoing);
  for(const [id,key] of [['vdRingVolume','ringVolume'],['vdOutgoingVolume','outgoingVolume']]){get(id).oninput=()=>{try{tones.setPreference(key,Number(get(id).value)/100);get(id+'Value').textContent=get(id).value+'%'}catch{refresh()}};}
  for(const [id,key,label] of [['vdCallOn','calls','vdRingLabel'],['vdMessageOn','messages','vdMessageLabel']]){
    get(id).onchange=()=>{try{tones.setPreference(key,get(id).checked)}catch{refresh();get(label).textContent='Sozlama saqlanmadi.'}};
  }
}
