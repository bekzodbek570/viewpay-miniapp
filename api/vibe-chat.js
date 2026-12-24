import {randomBytes,randomUUID} from 'node:crypto';
import {WebSocketServer} from 'ws';
import {prepareRegistration} from './profile.js';
import {createMessages,Notice,publicCard} from './_lib/direct-messages.js';
import {createDirectPermissions} from './_lib/direct-permissions.js';
import {createDirectSettings} from './_lib/direct-settings.js';
import {createShortVibeIds,optionalShortVibeId} from './_lib/short-vibe-id.js';
import {createTurnIceProvider} from './_lib/call-turn.js';
import {createNativePush} from './_lib/native-push.js';

const emit=(client,data)=>{
  if(client?.ws.readyState===1&&client.active())client.ws.send(JSON.stringify(data));
};
const safeError=e=>e instanceof Notice?e.message:'Xizmat javob bermadi. Qayta urinib ko‘ring.';

// A single-use ticket is issued only by the authenticated website. Neither
// Telegram launches nor a user-supplied ID can open the signalling channel.
export function createSiteChat({open=prepareRegistration,ringMs=35000,nameEmoji=async()=>null,turnIce=createTurnIceProvider(),nativePush=createNativePush({open}),shortIds=createShortVibeIds(open),sharedRate=null}={}){
  const messages=createMessages(open),permissions=createDirectPermissions(open),preferences=createDirectSettings(open);
  const tickets=new Map(),online=new Map(),calls=new Map(),fileLimits=new Map(),lookupLimits=new Map();
  const hub=new WebSocketServer({noServer:true,perMessageDeflate:false,maxPayload:65536});
  const sockets=id=>[...(online.get(id)||[])].filter(c=>c.ws.readyState===1&&c.active());
  const broadcast=(id,event)=>sockets(id).forEach(c=>emit(c,event));
  const broadcastOwner=(owner,event)=>{for(const group of online.values())for(const c of group)if(String(c.me.owner)===String(owner))emit(c,event)};
  const card=async p=>({...publicCard(p),emoji:await nameEmoji(p.owner),online:sockets(p.id).length>0});
  async function connect(req,res){
    res.setHeader('Cache-Control','private, no-store');
    if(!req.siteViewer||!req.siteActive?.())return res.status(403).json({error:'Qo‘ng‘iroq va shaxsiy chat faqat VibeGo.uz saytida ishlaydi.'});
    if(['file-start','file-part','file-finish','file-abort','file-read'].includes(req.body?.action))return fileAction(req,res);
    if(req.body?.action!=='connect')return res.status(400).json({error:'Sahifani yangilang.'});
    try{
      const me=await messages.enroll(req.siteViewer,req.body.publicKey);
      const vibeId=await optionalShortVibeId(shortIds,()=>shortIds.bindDevice(me,{native:req.siteNative===true}));
      if(!req.siteActive())return res.status(401).json({error:'Saytga qayta kiring.'});
      const ticket=randomBytes(32).toString('base64url');
      tickets.set(ticket,{me,active:req.siteActive,fresh:req.siteSessionFresh,sessionRef:req.siteSessionRef,revoke:req.siteSessionRevoke,native:req.siteNative===true,socketActive:req.siteSocketActive,expires:Date.now()+30000});
      return res.json({ticket,me:{...publicCard(me),...(vibeId?{vibeId}:{})}});
    }catch(error){return res.status(error instanceof Notice?400:503).json({error:safeError(error)})}
  }
  async function fileAction(req,res){
    const {action,deviceId,to,packet,file,from,nonce,size,index}=req.body;
    const client=sockets(deviceId).find(c=>c.me.owner===String(req.siteViewer.id)&&(req.siteNative?c.native&&c.sessionRef===req.siteSessionRef&&req.siteSocketActive?.(req.headers)&&c.active():!c.native&&c.active(req.headers.cookie)));
    if(!client)return res.status(403).json({error:'Chatga qayta ulaning.'});
    const now=Date.now(),id=client.me.owner;
    let limit=fileLimits.get(id);
    if(!limit||limit.until<now){limit={until:now+600000,uploads:0,reads:0,uploadBytes:0,parts:0,readParts:0,active:0};fileLimits.set(id,limit)}
    if(action==='file-start'&&(!Number.isSafeInteger(size)||size<1||size>200*1024*1024))return res.status(400).json({error:'Fayl 200 MB dan oshmasligi kerak.'});
    if(limit.active>=4||(action==='file-start'&&(++limit.uploads>4||(limit.uploadBytes+=size)>400*1024*1024))||(action==='file-part'&&++limit.parts>280)||(action==='file-read'&&(index==null?++limit.reads>30:++limit.readParts>300)))return res.status(429).json({error:'Birozdan keyin qayta urinib ko‘ring.'});
    limit.active++;
    try{
      let peer=client.peers.get(to);if(!peer){peer=await messages.resolve(client.me,to);if(client.peers.size>=500)client.peers.clear();client.peers.set(to,peer)}
      if(!client.active(req.headers.cookie))return res.status(401).json({error:'Saytga qayta kiring.'});
      if(action==='file-read'){
        const result=await messages.fileRead(client.me,peer,from,nonce,index);
        if(!client.active(req.headers.cookie))return res.status(401).json({error:'Saytga qayta kiring.'});
        return res.json({file:result});
      }
      if(action!=='file-abort')await permissions.requireAllowed(client.me,peer);
      if(action==='file-start')return res.json(await messages.fileStart(client.me,peer,packet,size));
      if(action==='file-part')return res.json(await messages.filePart(client.me,peer,nonce,index,file));
      if(action==='file-abort')return res.json(await messages.fileAbort(client.me,peer,nonce));
      const result=await messages.fileFinish(client.me,peer,nonce);
      const [sender,recipient]=await Promise.all([card(client.me),card(peer)]);
      broadcast(peer.id,{event:'message',packet:result,peer:sender});
      if(!sockets(peer.id).some(s=>s.native))nativePush.notify(peer,'file').catch(()=>{});
      broadcast(client.me.id,{event:'message',packet:result,peer:recipient});
      return res.json({packet:result});
    }catch(error){return res.status(error instanceof Notice?400:503).json({error:safeError(error)})}finally{limit.active--}
  }
  function upgrade(req,socket,head){
    const host=req.headers.host,origin=req.headers.origin;
    const local=/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host);
    const native=!req.headers.cookie&&!origin&&(/^(vibego\.uz|www\.vibego\.uz)$/.test(host)||local)&&/^Bearer [A-Za-z0-9_-]{43}$/.test(req.headers.authorization||'');
    if(!native&&(!req.headers.cookie||!origin||!(origin==='https://'+host||local&&origin==='http://'+host)))return socket.destroy();
    hub.handleUpgrade(req,socket,head,ws=>hub.emit('connection',ws,req));
  }
  // Only a scoped FCM token belonging to this exact recipient device is eligible.
  const pushGate=()=>null;
  function cancelRingPush(call){
    if(!call.pushCapable)return;
    void nativePush.notifyCall(call.peer,{id:call.id,expiresAt:Date.now()+60000},'call_end',pushGate(call)).catch(()=>{});
  }
  function ringEvent(call){return {event:'ring',id:call.id,kind:call.kind,peer:call.callerCard,expires_at:call.expiresAt};}
  function finish(call,reason){
    if(calls.get(call.caller.me.owner)!==call)return;
    clearTimeout(call.timer);
    calls.delete(call.caller.me.owner);calls.delete(call.peer.owner);
    cancelRingPush(call);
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
    if(c.native&&!['contacts','contact-requests','contact-invite','contact-accept','contact-deny','contact-revoke','find-handle','find-vibe-id','open','older','send','read-receipt','profile','ring','accept','end','relay','push-register','push-unregister','call-pending'].includes(q.action))throw new Notice('Bu amal Android sinovida hali mavjud emas.');
    if(['push-register','push-unregister'].includes(q.action))return nativePush.register(c,q);
    if(q.action==='call-pending'){
      const invite=calls.get(me.owner);
      return {pending:invite&&invite.peer.id===me.id&&!invite.callee&&invite.expiresAt>Date.now()&&invite.caller.active()?ringEvent(invite):null};
    }
    if(q.action==='settings-get')return {settings:await preferences.get(me.owner)};
    if(q.action==='settings-save'){
      const settings=await preferences.patch(me.owner,q.patch);
      broadcastOwner(me.owner,{event:'settings-changed',settings});
      return {settings};
    }
    if(q.action==='active-devices'){
      const devices=[];
      for(const group of online.values())for(const session of group)if(String(session.me.owner)===String(me.owner)&&session.active()&&session.ws.readyState===1){
        devices.push({id:session.me.id,platform:session.platform,connectedAt:session.connectedAt,current:session===c,sessionId:session.connectionId,canEnd:session!==c&&!!c.sessionRef&&!!session.sessionRef&&session.sessionRef!==c.sessionRef&&typeof session.revoke==='function'});
      }
      return {devices:devices.slice(0,50)};
    }
    if(q.action==='end-device'){
      let target;
      for(const group of online.values())for(const session of group)if(String(session.me.owner)===String(me.owner)&&session.connectionId===q.sessionId&&session!==c&&session.active()&&session.sessionRef&&c.sessionRef&&session.sessionRef!==c.sessionRef&&typeof session.revoke==='function')target=session;
      if(!target)throw new Notice('Bu ulanishni yakunlab bo‘lmaydi.');
      await target.revoke();
      for(const group of online.values())for(const session of group)if(String(session.me.owner)===String(me.owner)&&session.sessionRef===target.sessionRef)session.ws.close(4001);
      return {ok:true};
    }
    if(q.action==='avatar'){
      const saved=await messages.updateAvatar(me,q.avatar);
      for(const client of sockets(me.id)){
        client.me=saved;emit(client,{event:'avatar',id:me.id,avatar:saved.avatar||null});
      }
      for(const group of online.values())for(const client of group)if(client.peers.has(me.id)){
        client.peers.set(me.id,saved);emit(client,{event:'avatar',id:me.id,avatar:saved.avatar||null});
      }
      return {avatar:saved.avatar||null};
    }
    if(q.action==='profile'){if(q.to&&q.to!==me.id){if(!c.peers.has(q.to))throw new Notice('Avval suhbatni oching.');const peer=await messages.resolve(me,q.to);if(await permissions.state(me,peer)!=='allowed')return {profile:{id:peer.id,name:peer.name,avatar:peer.avatar||null}};}return {profile:await messages.getProfile(me,q.to)};}
    if(q.action==='profile-save'){
      const saved=await messages.updateProfile(me,q.details);
      for(const client of sockets(me.id))client.me=saved;
      for(const group of online.values())for(const client of group)if(client.peers.has(me.id))client.peers.set(me.id,saved);
      return {profile:await messages.getProfile(saved)};
    }
    if(q.action==='find-vibe-id'){
      if(!shortIds.enabled()||!c.active())throw new Notice('Bu qidiruv hozir mavjud emas.');
      let target;try{target=await shortIds.lookup(me,q.vibeId);}catch{throw new Notice('Qidiruvni keyinroq takrorlang.');}
      if(!target)return {id:null,vibeId:null};
      if(!c.active())throw new Notice('Qayta ulaning.');
      c.shortDiscovered??=new Set();
      if(c.shortDiscovered.size>=100)c.shortDiscovered.clear();
      c.shortDiscovered.add(target.id);
      return target;
    }
    if(q.action==='find-handle'){
      const id=String(me.owner),now=Date.now();let limit=lookupLimits.get(id);
      if(!limit||limit.until<now){
        if(lookupLimits.size>=5000)throw new Notice('Qidiruv band. Keyinroq urinib ko‘ring.');
        limit={until:now+60000,count:0};lookupLimits.set(id,limit);
      }
      if(++limit.count>10)throw new Notice('Bir daqiqadan keyin qayta qidiring.');
      const target=await messages.findHandle(me,q.handle);
      // Exact opt-in alias, never a browsable user directory or phone lookup.
      return {id:target?.id||null};
    }
    if(q.action==='contact-requests')return {requests:await permissions.incoming(me)};
    if(['contact-invite','contact-accept','contact-deny','contact-revoke'].includes(q.action)){
      const peer=await messages.resolve(me,q.to);
      if(!c.active())throw new Notice('Qayta ulaning.');
      if(q.action==='contact-invite'){
        const state=await permissions.state(me,peer);
        if(state==='none'&&!((await preferences.get(peer.owner)).allowRequests))throw new Notice('Bu foydalanuvchi yangi suhbat so‘rovlarini o‘chirgan.');
        const result=await permissions.invite(me,peer);
        if(result.created)broadcastOwner(peer.owner,{event:'contact-request',peer:{id:me.id,name:me.name}});
        return result;
      }
      const state=q.action==='contact-revoke'?await permissions.revoke(me,peer):await permissions.answer(me,peer,q.action==='contact-accept');
      if(state==='allowed')await messages.remember(me,peer);
      if(q.action==='contact-revoke'){
        const call=calls.get(me.owner);
        if(call&&[call.caller.me.owner,call.peer.owner].map(String).includes(String(peer.owner)))finish(call,'declined');
      }
      broadcastOwner(peer.owner,{event:'contact-change',peer:{id:me.id},state:state==='allowed'?'allowed':'denied'});
      broadcastOwner(me.owner,{event:'contact-change',peer:{id:peer.id},state});
      return {state};
    }
    if(q.action==='contacts'){
      const people=await messages.contacts(me,(owner,id)=>nameEmoji(owner||c.peers.get(id)?.owner||sockets(id)[0]?.me.owner),q.previews===true,q.recover===true);
      return {people};
    }
    if(['open','send','older','ring','read-receipt'].includes(q.action)){
      let peer=c.peers.get(q.to);
      if(!peer||q.action==='open'||q.action==='ring'){
        if(c.peers.size>=500)c.peers.clear();
        peer=await messages.resolve(me,q.to);c.peers.set(peer.id,peer);
      }
      if(!c.active()||c.ws.readyState!==1)throw new Notice('Qayta ulaning.');
      if(q.action==='open'){
        c.watching=peer.id;
        // Never gate the caller's own existing encrypted history on the optional short ID.
        // Preserve long-ID opens exactly. A newly short-discovered, empty, unapproved
        // conversation does not create an inbox item before the existing consent gate.
        const [data,profile,permission]=await Promise.all([messages.history(me,peer),card(peer),permissions.state(me,peer)]);
        if(!c.shortDiscovered?.has(peer.id)||permission==='allowed'||data.items.length||data.older!==null)await messages.remember(me,peer);
        return {...data,peer:profile,permission,...(permission==='allowed'?await messages.readReceipts(me,peer).catch(()=>({myRead:null,peerRead:null})):{})};
      }
      if(q.action==='older')return messages.history(me,peer,q.part);
      await permissions.requireAllowed(me,peer);
      if(q.action==='read-receipt'){
        const result=await messages.markRead(me,peer,q.nonce,q.part);
        if(result.changed)broadcast(peer.id,{event:'read-receipt',peer:me.id,receipt:result.receipt});
        return {receipt:result.receipt};
      }
      if(q.action==='send'){
        const [packet,sender,recipient]=await Promise.all([messages.send(me,peer,q.packet),card(me),card(peer)]);
        broadcast(peer.id,{event:'message',packet,peer:sender});
        if(!sockets(peer.id).some(s=>s.native))nativePush.notify(peer).catch(()=>{});
        broadcast(me.id,{event:'message',packet,peer:recipient});
        return {packet};
      }
      if(!(await preferences.get(peer.owner)).allowCalls)throw new Notice('Suhbatdosh qo‘ng‘iroqlarni o‘chirgan.');
      const caller=await card(me);
      if(!c.active()||c.ws.readyState!==1)throw new Notice('Qayta ulaning.');
      if(calls.has(me.owner)||calls.has(peer.owner))throw new Notice('Hozir boshqa qo‘ng‘iroq davom etyapti.');
      if(c.lastRing&&Date.now()-c.lastRing<2500)throw new Notice('Birozdan keyin qayta qo‘ng‘iroq qiling.');
      c.lastRing=Date.now();
      if(sharedRate){
        const quota=await sharedRate.socketCall(me.owner,peer.owner);
        if(!quota.allowed)throw new Notice(quota.unavailable?'Xavfsizlik tekshiruvi vaqtincha ishlamayapti.':'Birozdan keyin qayta qo‘ng‘iroq qiling.');
      }
      const pushCapable=typeof nativePush.hasCallDevice==='function'&&await nativePush.hasCallDevice(peer,null);
      // These awaits may overlap with another call attempt, recheck before reserving.
      if(!c.active()||c.ws.readyState!==1)throw new Notice('Qayta ulaning.');
      if(calls.has(me.owner)||calls.has(peer.owner))throw new Notice('Hozir boshqa qo‘ng‘iroq davom etyapti.');
      if(!sockets(peer.id).length&&!pushCapable)throw new Notice('Suhbatdosh hozir saytda emas. Xabar qoldirishingiz mumkin.');
      const call={id:randomUUID(),caller:c,peer,callerCard:caller,pushCapable,expiresAt:Date.now()+ringMs,kind:q.kind==='video'?'video':'audio'};
      call.timer=setTimeout(()=>finish(call,'timeout'),ringMs);call.timer.unref();
      calls.set(me.owner,call);calls.set(peer.owner,call);
      broadcast(peer.id,ringEvent(call));
      if(pushCapable){
        const current=()=>calls.get(me.owner)===call&&!call.callee&&c.active()&&c.ws.readyState===1;
        // The callee may have no socket; successful FCM is a delivery request, not proof of ringing.
        const push=nativePush.notifyCall(peer,{id:call.id,expiresAt:call.expiresAt},'call',pushGate(call),current).catch(()=>false);
        void push.then(delivered=>{if(!delivered&&current()&&!sockets(peer.id).length)finish(call,'unreachable');});
      }
      return {id:call.id};
    }
    const call=calls.get(me.owner);
    if(!call||call.id!==q.id)throw new Notice('Qo‘ng‘iroq tugagan.');
    if(q.action==='accept'&&call.peer.id===me.id&&!call.callee){
      call.callee=c;clearTimeout(call.timer);cancelRingPush(call);
      for(const tab of sockets(me.id))if(tab!==c)emit(tab,{event:'ended',id:call.id,reason:'other'});
      emit(call.caller,{event:'accepted',id:call.id});return {};
    }
    const participant=c===call.caller||c===call.callee;
    if(q.action==='end'&&(participant||(!call.callee&&call.peer.id===me.id))){
      finish(call,!participant?'declined':'ended');return {};
    }
    if(q.action==='ice-config'&&participant&&call.callee){
      // A call can request one credential set per authenticated participant.
      // No TURN API keys or secrets are ever returned, only short-lived credentials.
      call.iceConfig??=new Map();
      if(!call.iceConfig.has(c.me.id))call.iceConfig.set(c.me.id,Promise.resolve().then(()=>turnIce()).catch(()=>[]));
      const iceServers=await call.iceConfig.get(c.me.id);
      if(calls.get(me.owner)!==call||!c.active())throw new Notice('Qo‘ng‘iroq tugagan.');
      return {iceServers};
    }
    if(q.action==='restart-ice'&&c===call.callee&&call.caller&&call.callee&&!call.relay){
      if(!call.lastRestart||Date.now()-call.lastRestart>8000){
        call.lastRestart=Date.now();
        emit(call.caller,{event:'ice-restart',id:call.id});
      }
      return {};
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
    let c,joining=false,credits=80,last=Date.now(),mediaTime=last,mediaBudget=180000;
    const timeout=setTimeout(()=>ws.terminate(),8000);timeout.unref();
    ws.on('error',()=>ws.terminate());
    ws.on('pong',()=>{if(c)c.alive=true});
    ws.on('close',()=>{
      clearTimeout(timeout);
      if(!c)return;
      const group=online.get(c.me.id);
      group?.delete(c);if(!group?.size)online.delete(c.me.id);
      const call=calls.get(c.me.owner);
      if(call&&(call.caller===c||call.callee===c||(!call.callee&&!call.pushCapable&&call.peer.id===c.me.id&&!group?.size)))finish(call,'disconnected');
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
        if(joining)return ws.close(4001);
        const login=tickets.get(q.ticket);
        if(!login||login.expires<Date.now()||!(login.native?login.socketActive?.(req.headers):login.active(req.headers.cookie)&&!!req.headers.cookie))return ws.close(4001);
        tickets.delete(q.ticket);joining=true;
        try{if(login.fresh&&!await login.fresh())return ws.close(4001)}catch{return ws.close(4001)}
        if(ws.readyState!==1)return;
        if(!login.active())return ws.close(4001);
        clearTimeout(timeout);
        const ua=String(req.headers['user-agent']||'');
        const platform=/Android/i.test(ua)?'Android':/iPhone|iPad/i.test(ua)?'iPhone / iPad':/Windows/i.test(ua)?'Windows':/Macintosh/i.test(ua)?'macOS':/Linux/i.test(ua)?'Linux':'Brauzer';
        c={me:login.me,ws,native:login.native,active:login.active,fresh:login.fresh,peers:new Map(),alive:true,platform,connectedAt:Date.now(),connectionId:randomUUID(),sessionRef:login.sessionRef,revoke:login.revoke};
        if(!online.has(c.me.id))online.set(c.me.id,new Set());
        online.get(c.me.id).add(c);emit(c,{event:'ready',me:publicCard(c.me)});presence(c.me.id);
        // A push may have woken a disconnected Android device. Replay only that
        // device's still-live, unaccepted invite, after authenticated WS setup.
        const invite=calls.get(c.me.owner);
        if(invite&&invite.peer.id===c.me.id&&!invite.callee&&invite.expiresAt>Date.now()&&invite.caller.active())emit(c,ringEvent(invite));

        return;
      }
      if(!c.active())return ws.close(4001);
      const now=Date.now();
      credits=Math.min(80,credits+(now-last)/100);last=now;
      credits-=q.action==='signal'?0.25:q.action==='send'?4:2;
      if(credits<0||!Number.isSafeInteger(q.seq))return ws.close(4008);
      try{
        if(q.action!=='signal'&&c.fresh&&!await c.fresh())return ws.close(4001);
        if(q.action==='send'&&sharedRate){
          const quota=await sharedRate.socketSend(c.me.owner);
          if(!quota.allowed)return emit(c,{seq:q.seq,error:quota.unavailable?'Xavfsizlik tekshiruvi vaqtincha ishlamayapti.':'Birozdan keyin qayta urinib ko‘ring.'});
        }
        if(!c.active())return ws.close(4001);
        const result=await handle(c,q);emit(c,{seq:q.seq,result})}
      catch(e){emit(c,{seq:q.seq,error:safeError(e)})}
    });
  });
  const clean=setInterval(()=>{
    messages.cleanFiles().catch(()=>{});
    for(const [id,limit] of fileLimits)if(limit.until<Date.now())fileLimits.delete(id);
    for(const [id,limit] of lookupLimits)if(limit.until<Date.now())lookupLimits.delete(id);
    for(const [key,item] of tickets)if(item.expires<Date.now()||!item.active())tickets.delete(key);
    for(const group of online.values())for(const c of group){
      if(!c.active()){c.ws.close(4001);continue}
      if(c.fresh&&!c.refreshing){
        c.refreshing=true;
        Promise.resolve().then(()=>c.fresh()).then(ok=>{if(!ok)c.ws.close(4001)},()=>c.ws.close(4001)).finally(()=>{c.refreshing=false});
      }
      if(!c.alive){c.ws.terminate();continue}
      c.alive=false;c.ws.ping();
    }
  },15000);
  clean.unref();
  return {connect,upgrade,close(){clearInterval(clean);for(const ws of hub.clients)ws.terminate();hub.close()}};
}


