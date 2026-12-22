const maxBytes=10*1024*1024;
const patterns={
  outgoing:{length:4,notes:[[0,.9,425]]},
  incoming:{length:3,notes:[[0,.28,440],[.31,.28,554],[.62,.28,659],[.93,.36,554],[1.45,.28,440],[1.76,.28,554],[2.07,.42,659]]}
};
export function toneSamples(kind,sampleRate=22050){
  const pattern=patterns[kind]||patterns.incoming,out=new Float32Array(Math.round(sampleRate*pattern.length));
  for(const [start,duration,hz] of pattern.notes){
    const from=Math.round(start*sampleRate),length=Math.round(duration*sampleRate);
    for(let i=0;i<length&&from+i<out.length;i++){
      const t=i/sampleRate,env=Math.min(1,t/.025,(duration-t)/.04);
      out[from+i]=.32*Math.max(0,env)*(Math.sin(2*Math.PI*hz*t)+.18*Math.sin(4*Math.PI*hz*t));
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
export function createCallTones(scope,{contextFactory=()=>new (globalThis.AudioContext||globalThis.webkitAudioContext)(),read=()=>dbAccess(scope,'read'),write=data=>dbAccess(scope,'write',data),onBlocked=()=>{},schedule=setTimeout,cancel=clearTimeout}={}){
  let ctx,source,gain,mode=null,custom=null,label='',previewTimer,loading;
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
    if(!mode||!ctx||ctx.state!=='running'){if(mode)onBlocked(true);return}
    onBlocked(false);
    if(source)return;
    try{
      const incoming=mode!=='outgoing';
      const buffer=incoming&&custom?custom:builtIn(incoming?'incoming':'outgoing');
      source=ctx.createBufferSource();gain=ctx.createGain();gain.gain.value=incoming&&custom?0.45:0.65;
      source.buffer=buffer;source.loop=true;
      if(incoming&&custom)source.loopEnd=Math.min(30,custom.duration);
      source.connect(gain);gain.connect(ctx.destination);source.start();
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
    if(!['incoming','outgoing','preview'].includes(kind))return;
    if(kind==='preview'&&mode&&mode!=='preview')return;
    stop();mode=kind;unlock();play();
    if(kind==='preview')previewTimer=schedule(()=>{if(mode==='preview')stop()},6000);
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
  async function setFile(file){
    await loading;
    if(!file?.size||file.size>maxBytes||(!/^audio\//.test(file.type||'')&&!/\.(mp3|wav|m4a|aac|ogg|opus|flac)$/i.test(file.name||'')))throw Error('MP3 yoki boshqa audio: 10 MB gacha.');
    const next=await decode(file),name=String(file.name||'Tanlangan audio').slice(0,100);
    await write({file,name});custom=next;label=name;
    return label;
  }
  async function reset(){await loading;await write(null);custom=null;label='';}
  return {start,stop,unlock,setFile,reset,ready:()=>loading,selected:()=>label,stopPreview:()=>{if(mode==='preview')stop()}};
}
export function mountRingtoneSettings(root,tones){
  if(!root)return;
  root.innerHTML='<h3>Qo‘ng‘iroq ovozi</h3><p id="vdRingLabel">Standart jiringlash</p><div class="vd-ring-buttons"><button type="button" class="vd-action" id="vdRingPreview">▶ Eshitish</button><button type="button" class="vd-action" id="vdRingChoose">Telefondan tanlash</button><button type="button" class="vd-action" id="vdRingReset">Standartga qaytarish</button></div><input id="vdRingFile" type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac,.flac" hidden><small>Audio faqat shu telefonda saqlanadi. 10 MB gacha.</small>';
  const get=id=>root.querySelector('#'+id),label=get('vdRingLabel'),file=get('vdRingFile');
  const refresh=()=>label.textContent=tones.selected()||'Standart jiringlash';
  tones.ready().then(refresh);
  get('vdRingPreview').onclick=()=>tones.start('preview');
  get('vdRingChoose').onclick=()=>{tones.stopPreview();file.click()};
  file.onchange=async()=>{if(!file.files[0])return;try{label.textContent='Audio saqlanmoqda…';await tones.setFile(file.files[0]);refresh()}catch(e){label.textContent=e.message||'Audio ochilmadi.'}finally{file.value=''}};
  get('vdRingReset').onclick=async()=>{tones.stopPreview();try{await tones.reset();refresh()}catch{label.textContent='Saqlab bo‘lmadi.'}};
}
