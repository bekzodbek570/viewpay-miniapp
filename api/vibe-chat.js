import {randomBytes,randomUUID} from 'node:crypto';
import {WebSocketServer} from 'ws';
import {prepareRegistration} from './profile.js';
import {createMessages,Notice,publicCard} from './_lib/direct-messages.js';

const emit=(client,data)=>{
  if(client?.ws.readyState===1&&client.active())client.ws.send(JSON.stringify(data));
};
const safeError=e=>e instanceof Notice?e.message:'Xizmat javob bermadi. Qayta urinib ko‘ring.';

// A single-use ticket is issued only by the authenticated website. Neither
// Telegram launches nor a user-supplied ID can open the signalling channel.
export function createSiteChat({open=prepareRegistration,ringMs=35000,nameEmoji=async()=>null}={}){
  const messages=createMessages(open);
  const tickets=new Map(),online=new Map(),calls=new Map();
  const hub=new WebSocketServer({noServer:true,perMessageDeflate:false,maxPayload:65536});
  const sockets=id=>[...(online.get(id)||[])].filter(c=>c.ws.readyState===1&&c.active());
  const broadcast=(id,event)=>sockets(id).forEach(c=>emit(c,event));
  const card=async p=>({...publicCard(p),emoji:await nameEmoji(p.owner),online:sockets(p.id).length>0});
  async function connect(req,res){
    res.setHeader('Cache-Control','private, no-store');
    if(!req.siteViewer||!req.siteActive?.())return res.status(403).json({error:'Qo‘ng‘iroq va shaxsiy chat faqat VibeGo.uz saytida ishlaydi.'});
    if(req.body?.action!=='connect')return res.status(400).json({error:'Sahifani yangilang.'});
    try{
      const me=await messages.enroll(req.siteViewer,req.body.publicKey);
      if(!req.siteActive())return res.status(401).json({error:'Saytga qayta kiring.'});
      const ticket=randomBytes(32).toString('base64url');
      tickets.set(ticket,{me,active:req.siteActive,expires:Date.now()+30000});
      return res.json({ticket,me:publicCard(me)});
    }catch(error){return res.status(error instanceof Notice?400:503).json({error:safeError(error)})}
  }
  function upgrade(req,socket,head){
    const host=req.headers.host,origin=req.headers.origin;
    const local=/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host);
    if(!req.headers.cookie||!origin||!(origin==='https://'+host||local&&origin==='http://'+host))return socket.destroy();
    hub.handleUpgrade(req,socket,head,ws=>hub.emit('connection',ws,req));
  }
  function finish(call,reason){
    if(calls.get(call.caller.me.owner)!==call)return;
    clearTimeout(call.timer);
    calls.delete(call.caller.me.owner);calls.delete(call.peer.owner);
    const event={event:'ended',id:call.id,reason};
    emit(call.caller,event);
    if(call.callee)emit(call.callee,event);else broadcast(call.peer.id,event);
  }
  function presence(id){
    const event={event:'presence',id,online:sockets(id).length>0};
    for(const group of online.values())for(const c of group)if(c.watching===id)emit(c,event);
  }
  async function handle(c,q){
    const me=c.me;
    if(q.action==='contacts'){
      const people=await messages.contacts(me,(owner,id)=>nameEmoji(owner||c.peers.get(id)?.owner||sockets(id)[0]?.me.owner));
      return {people};
    }
    if(['open','send','older','ring'].includes(q.action)){
      let peer=c.peers.get(q.to);
      if(!peer){
        if(c.peers.size>=500)c.peers.clear();
        peer=await messages.resolve(me,q.to);c.peers.set(peer.id,peer);
      }
      if(!c.active()||c.ws.readyState!==1)throw new Notice('Qayta ulaning.');
      if(q.action==='open'){
        c.watching=peer.id;
        const [data,profile]=await Promise.all([messages.history(me,peer),card(peer)]);
        return {...data,peer:profile};
      }
      if(q.action==='older')return messages.history(me,peer,q.part);
      if(q.action==='send'){
        const [packet,sender,recipient]=await Promise.all([messages.send(me,peer,q.packet),card(me),card(peer)]);
        broadcast(peer.id,{event:'message',packet,peer:sender});
        broadcast(me.id,{event:'message',packet,peer:recipient});
        return {packet};
      }
      const caller=await card(me);
      if(!c.active()||c.ws.readyState!==1)throw new Notice('Qayta ulaning.');
      if(calls.has(me.owner)||calls.has(peer.owner))throw new Notice('Hozir boshqa qo‘ng‘iroq davom etyapti.');
      if(!sockets(peer.id).length)throw new Notice('Suhbatdosh hozir saytda emas. Xabar qoldirishingiz mumkin.');
      if(c.lastRing&&Date.now()-c.lastRing<2500)throw new Notice('Birozdan keyin qayta qo‘ng‘iroq qiling.');
      c.lastRing=Date.now();
      const call={id:randomUUID(),caller:c,peer,kind:q.kind==='video'?'video':'audio'};
      call.timer=setTimeout(()=>finish(call,'timeout'),ringMs);call.timer.unref();
      calls.set(me.owner,call);calls.set(peer.owner,call);
      broadcast(peer.id,{event:'ring',id:call.id,kind:call.kind,peer:caller});
      return {id:call.id};
    }
    const call=calls.get(me.owner);
    if(!call||call.id!==q.id)throw new Notice('Qo‘ng‘iroq tugagan.');
    if(q.action==='accept'&&call.peer.id===me.id&&!call.callee){
      call.callee=c;clearTimeout(call.timer);
      for(const tab of sockets(me.id))if(tab!==c)emit(tab,{event:'ended',id:call.id,reason:'other'});
      emit(call.caller,{event:'accepted',id:call.id});return {};
    }
    const participant=c===call.caller||c===call.callee;
    if(q.action==='end'&&(participant||(!call.callee&&call.peer.id===me.id))){
      finish(call,!participant?'declined':'ended');return {};
    }
    if(q.action==='relay'&&participant&&call.callee){
      if(!call.relay){
        call.relay=true;
        const event={event:'relay',id:call.id};
        emit(call.caller,event);emit(call.callee,event);
      }
      return {};
    }
    if(q.action==='signal'&&participant&&call.callee){
      const other=c===call.caller?call.callee:call.caller;
      const signal=q.signal;
      if(signal?.type==='ice'&&typeof signal.candidate?.candidate==='string'||
         signal?.type===(c===call.caller?'offer':'answer')&&typeof signal.sdp==='string'){
        emit(other,{event:'signal',id:call.id,signal});return {};
      }
    }
    throw new Notice('Bu amalni bajarib bo‘lmadi.');
  }
  hub.on('connection',(ws,req)=>{
    let c,credits=80,last=Date.now(),mediaTime=last,mediaBudget=180000;
    const timeout=setTimeout(()=>ws.terminate(),8000);timeout.unref();
    ws.on('error',()=>ws.terminate());
    ws.on('pong',()=>{if(c)c.alive=true});
    ws.on('close',()=>{
      clearTimeout(timeout);
      if(!c)return;
      const group=online.get(c.me.id);
      group?.delete(c);if(!group?.size)online.delete(c.me.id);
      const call=calls.get(c.me.owner);
      if(call&&(call.caller===c||call.callee===c||(!call.callee&&call.peer.id===c.me.id&&!group?.size)))finish(call,'disconnected');
      presence(c.me.id);
    });
    ws.on('message',async(raw,binary)=>{
      // Only a connected, accepted pair may forward encrypted live media.
      // No client-supplied recipient or room is accepted for binary frames.
      if(binary){
        if(!c||!c.active())return ws.close(4001);
        const call=calls.get(c.me.owner);
        if(!call?.relay||!call.callee)return;
        const peer=c===call.caller?call.callee:c===call.callee?call.caller:null;
        if(!peer||peer.ws.readyState!==1||!peer.active())return;
        if(raw.length<30||raw.length>16413||raw[0]!==1&&!(raw[0]===2&&call.kind==='video'))return;
        const now=Date.now();
        mediaBudget=Math.min(180000,mediaBudget+(now-mediaTime)*140);
        mediaTime=now;mediaBudget-=raw.length+256;
        if(mediaBudget<0)return ws.close(4008);
        if(peer.ws.bufferedAmount<96000)peer.ws.send(raw,{binary:true});
        return;
      }
      let q;
      try{q=JSON.parse(raw.toString())}catch{return ws.terminate()}
      if(!q||typeof q!=='object')return ws.terminate();
      if(!c){
        const login=tickets.get(q.ticket);
        if(!login||login.expires<Date.now()||!login.active(req.headers.cookie))return ws.close(4001);
        tickets.delete(q.ticket);clearTimeout(timeout);
        c={me:login.me,ws,active:login.active,peers:new Map(),alive:true};
        if(!online.has(c.me.id))online.set(c.me.id,new Set());
        online.get(c.me.id).add(c);emit(c,{event:'ready',me:publicCard(c.me)});presence(c.me.id);
        return;
      }
      if(!c.active())return ws.close(4001);
      const now=Date.now();
      credits=Math.min(80,credits+(now-last)/100);last=now;
      credits-=q.action==='signal'?0.25:q.action==='send'?4:2;
      if(credits<0||!Number.isSafeInteger(q.seq))return ws.close(4008);
      try{const result=await handle(c,q);emit(c,{seq:q.seq,result})}
      catch(e){emit(c,{seq:q.seq,error:safeError(e)})}
    });
  });
  const clean=setInterval(()=>{
    for(const [key,item] of tickets)if(item.expires<Date.now()||!item.active())tickets.delete(key);
    for(const group of online.values())for(const c of group){
      if(!c.active()){c.ws.close(4001);continue}
      if(!c.alive){c.ws.terminate();continue}
      c.alive=false;c.ws.ping();
    }
  },15000);
  clean.unref();
  return {connect,upgrade,close(){clearInterval(clean);for(const ws of hub.clients)ws.terminate();hub.close()}};
}
