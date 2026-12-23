import {WebSocketServer} from 'ws';
import {randomBytes as voiceRandom} from 'node:crypto';
export function createVoiceRooms({verifyInitData,now=Date.now}={}){
// Live mono audio relay. No audio is stored.
const voiceRooms=new Map(Object.entries({
 uz:'O‘zbekiston',msk:'Moskva',dating:'Tanishuv',fun:'Hazil va kulgi',work:'Biznes suhbatlari'
}).map(([id,title])=>[id,{id,title,fixed:true,members:new Map()}]));
const voiceInfo=r=>({id:r.id,title:r.title,private:!!r.private,count:r.members.size});
function voicePrune(){
 const at=now();
 for(const [id,r] of voiceRooms){
  for(const [key,m] of r.members)if(at-m.last>30000||(m.active&&!m.active())){m.socket?.terminate();r.members.delete(key)}
  if(!r.fixed&&!r.members.size)voiceRooms.delete(id);
 }
}
const timer=setInterval(voicePrune,10000);timer.unref();
function handle(req,res){
 res.set('Cache-Control','private, no-store');
 const b=req.body||{};
 const fail=(status,error)=>res.status(status).json({error});
 if(b.action==='list'){
  voicePrune();
  return res.json({rooms:[...voiceRooms.values()].filter(r=>!r.private).map(voiceInfo)});
 }
 const u=req.siteViewer||(typeof b.initData==='string'&&verifyInitData(b.initData));
 if(!u)return fail(401,'VibeGo hisobingizga qayta kiring.');
 const uid=String(u.id);
 if(['join','create'].includes(b.action)){
  voicePrune();
  if(b.action==='create'){
   const title=typeof b.title==='string'?b.title.trim().slice(0,40):'';
   if(!title)return fail(400,'Xonaga nom bering.');
   if(voiceRooms.size>=206)return fail(429,'Hozircha yangi xona ochib bo‘lmaydi.');
   const id=voiceRandom(10).toString('hex');
   voiceRooms.set(id,{id,title,private:b.private===true,members:new Map()});
   b.room=id;
  }
  const r=voiceRooms.get(b.room);
  if(!r)return fail(404,'Xona topilmadi yoki yopilgan.');
  if(r.members.size>=6&&!r.members.has(uid))return fail(409,'Xonada 6 kishi bor. Boshqa xonani tanlang.');
  for(const other of voiceRooms.values()){other.members.get(uid)?.socket?.terminate();other.members.delete(uid)}
  const ticket=voiceRandom(24).toString("hex"),peer=voiceRandom(12).toString('hex');
  const active=req.siteActive||null,host=req.get('host');
  const socketActive=req.siteSocketActive||(active?headers=>!!headers.cookie&&(headers.origin==='https://'+host||(/^localhost(:\d+)?$|^127\.0\.0\.1(:\d+)?$/.test(host)&&headers.origin==='http://'+host))&&active(headers.cookie):null);
  r.members.set(uid,{peer,name:String(u.first_name||'Mehmon').slice(0,32),mic:false,last:now(),ticket,active,socketActive});
  return res.json({room:voiceInfo(r),peer,ticket});
 }
 const r=voiceRooms.get(b.room),m=r?.members.get(uid);
 if(!m||m.peer!==b.peer||now()-m.last>30000||(m.active&&!m.active()))return fail(410,'Xonaga qayta kiring.');
 if(b.action==='leave'){
  m.socket?.terminate();r.members.delete(uid);voicePrune();return res.json({ok:true});
 }
 const all=[...r.members.values()].filter(p=>!p.active||p.active());
 if(b.action!=='sync')return fail(400,'Noma’lum amal.');
 m.last=now();
 return res.json({members:all.filter(p=>m.last-p.last<=30000).map(({peer,name,mic,socket})=>({peer,name,mic,online:socket?.readyState===1}))});
}

 const hub=new WebSocketServer({noServer:true,maxPayload:4096,perMessageDeflate:false});
 hub.on('connection',(ws,request)=>{
  let r,m,key,at=0,budget=16000;
  const timer=setTimeout(()=>ws.terminate(),8000);
  ws.on('error',()=>ws.terminate());
  ws.on('close',()=>{
   clearTimeout(timer);
   if(m&&m.socket===ws){m.socket=null;m.mic=false}
  });
  ws.on('message',(buf,binary)=>{
   if(!m){
    if(binary)return ws.terminate();
    let hello;
    try{hello=JSON.parse(buf.toString())}catch{return ws.terminate()}
    r=voiceRooms.get(hello?.room);
    if(!r)return ws.terminate();
    const pair=[...r.members].find(([,x])=>x.ticket===hello.ticket);
    if(!pair||pair[1].socket||(pair[1].active&&!pair[1].active())||(pair[1].socketActive&&!pair[1].socketActive(request.headers)))return ws.terminate();
    [key,m]=pair;m.socket=ws;clearTimeout(timer);ws.send("ready");return;
   }
   if(r.members.get(key)!==m||now()-m.last>30000||(m.active&&!m.active()))return ws.terminate();
   if(!binary){
    const cmd=buf.toString();
    m.mic=cmd==='mic';
    return;
   }
   if(!m.mic||!buf.length||buf.length%2)return;
   const stamp=now();
   budget=Math.min(16000,budget+(stamp-at)*36);at=stamp;
   if(budget<buf.length)return;
   budget-=buf.length;
   const packet=Buffer.concat([Buffer.from(m.peer,'hex'),buf]);
   for(const dest of r.members.values()){
    const out=dest.socket;
    if(dest!==m&&out?.readyState===1&&out.bufferedAmount<48000&&stamp-dest.last<=30000&&(!dest.active||dest.active()))out.send(packet,{binary:true});
   }
  });
 });
 return {handle,upgrade(req,socket,head){hub.handleUpgrade(req,socket,head,ws=>hub.emit('connection',ws,req));},close(){clearInterval(timer);for(const ws of hub.clients)ws.terminate();hub.close();}};
}
