import {mediaKeys} from './direct-keys.js';

// When a network cannot negotiate a direct WebRTC connection, keep the same
// approved stream. Only encrypted audio and small video frames leave this tab.
export async function relay({device,call,send,el,connected,error,videoReady=()=>{}}){
  const {stream,context,peer,id,kind}=call;
  if(!context?.audioWorklet)throw Error('Bu brauzerda ovoz ulanmayapti.');
  const [keys]=await Promise.all([mediaKeys(device,peer,id),context.audioWorklet.addModule('/web/direct-audio.js')]);
  if(call.closed)return;
  const source=context.createMediaStreamSource(stream),encoder=new AudioWorkletNode(context,'vibe-speech');
  let done=false,ready=false,playAt=0,videoTimer,encoding=false,drawing=false;
  const latest=[0,0,0];
  const screen=el('Screen');
  const post=async(type,data)=>{
    try{
      const packet=await keys.encode(type,data);
      if(!done)send(packet);
    }catch{if(!done)error()}
  };
  encoder.port.onmessage=e=>{if(!done)post(1,e.data)};
  source.connect(encoder);encoder.connect(context.destination);
  if(context.state!=='running'){
    el('Play').hidden=false;
    el('Play').onclick=()=>context.resume().then(()=>{el('Play').hidden=true}).catch(()=>{});
    context.resume().then(()=>{el('Play').hidden=true}).catch(()=>{});
  }
  if(kind==='video'){
    const local=el('Local'),canvas=document.createElement('canvas'),pen=canvas.getContext('2d');
    el('Remote').hidden=true;screen.hidden=false;
    videoTimer=setInterval(()=>{
      if(done||encoding||!local.videoWidth||!local.videoHeight)return;
      const scale=320/Math.max(local.videoWidth,local.videoHeight);
      canvas.width=Math.round(local.videoWidth*scale);canvas.height=Math.round(local.videoHeight*scale);
      if(stream.getVideoTracks()[0]?.enabled)pen.drawImage(local,0,0,canvas.width,canvas.height);
      else pen.fillRect(0,0,canvas.width,canvas.height);
      encoding=true;
      canvas.toBlob(async blob=>{
        try{if(!done&&blob&&blob.size<=16384)await post(2,await blob.arrayBuffer())}
        finally{encoding=false}
      },'image/jpeg',0.45);
    },160);
  }
  async function receive(data){
    if(done)return;
    const frame=await keys.decode(data);
    if(done||frame.seq<=latest[frame.kind])return;
    latest[frame.kind]=frame.seq;
    if(frame.kind===1&&frame.content.byteLength===1280){
      const samples=new Int16Array(frame.content);
      const now=context.currentTime;
      if(playAt-now>0.28)return;
      const block=context.createBuffer(1,samples.length,16000);
      const waveform=block.getChannelData(0);
      for(let i=0;i<samples.length;i++)waveform[i]=samples[i]/32768;
      const player=context.createBufferSource();
      player.buffer=block;player.connect(context.destination);
      if(playAt<now+0.005)playAt=now+0.055;
      player.start(playAt);playAt+=block.duration;
      if(!ready){ready=true;connected()}
    }else if(frame.kind===2&&kind==='video'&&!drawing){
      drawing=true;
      try{
        const image=await createImageBitmap(new Blob([frame.content],{type:'image/jpeg'}));
        try{
          if(!done&&image.width<=320&&image.height<=320){
            screen.width=image.width;screen.height=image.height;
            screen.getContext('2d').drawImage(image,0,0);videoReady();
          }
        }finally{image.close()}
      }finally{drawing=false}
    }
  }
  function stop(){
    done=true;clearInterval(videoTimer);
    encoder.port.onmessage=null;source.disconnect();encoder.disconnect();
    screen.hidden=true;screen.width=0;el('Remote').hidden=false;
  }
  return {receive,stop};
}
