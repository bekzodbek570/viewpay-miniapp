import {createHash,randomBytes} from 'node:crypto';
import {WebSocketServer} from 'ws';
import {prepareRegistration} from '../profile.js';
import {directAdminKey} from './direct-permissions.js';
import {createRateGuard} from './request-security.js';
import {liveGiftCatalog,WalletError} from './site-premium.js';

// A deliberately small peer-to-peer pilot. This server relays signalling only,
// never live audio/video data, stores no recordings, and obtains no TURN creds.
export const liveLimits=Object.freeze({viewers:4,durationMs:600000,connections:32});
const socialLimits=Object.freeze({comments:40,commentLength:180,commentInterval:2500,heartInterval:750,hearts:5000,activities:128});
// Do not accept client-supplied names, HTML, invisible direction controls, or
// private account identifiers in the public room. Only the authenticated
// display name and freshly assigned anonymous comment ID leave the server.
const cleanText=(value,max)=>typeof value==='string'?Array.from(value.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu,' ').replace(/\s+/gu,' ').trim()).slice(0,max).join(''):'';
const safeName=user=>cleanText(user?.first_name,32)||'Tomoshabin';
const token=()=>randomBytes(24).toString('base64url');
const digest=value=>createHash('sha256').update(value).digest('hex');
const validToken=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{32}$/.test(s);
function description(value,type){
  if(value?.type!==type||typeof value.sdp!=='string'||value.sdp.length<4||Buffer.byteLength(value.sdp)>24000||!/^v=0\r?\n/.test(value.sdp))return null;
  // Only media reception by viewers; no reverse media or data channels.
  const s=value.sdp;
  if(/^m=(?!audio |video )/m.test(s)||type==='answer'&&/^a=(?:sendrecv|sendonly)\r?$/m.test(s)||type==='offer'&&/^a=(?:sendrecv|recvonly)\r?$/m.test(s))return null;
  const sections=s.split(/\r?\nm=/).slice(1);
  const direction=type==='offer'?'sendonly':'recvonly';
  if(!sections.length||sections.length>2||sections.some(section=>{
    const directions=section.match(/^a=(?:sendrecv|sendonly|recvonly|inactive)\r?$/gm)||[];
    return directions.length!==1||!['a='+direction,'a=inactive'].includes(directions[0].trim());
  }))return null;
  return {type,sdp:s};
}
const safeActive=(c,cookie=null)=>{try{return !!c?.active?.(cookie)}catch{return false}};
export function createSiteLive({open=prepareRegistration,ownerId='8728511614',ownerEmail=()=>process.env.VIBE_ADMIN_GOOGLE_EMAIL||'',now=Date.now,limits=liveLimits,sendLiveGift=null,onStart=null}={}){
  const hub=new WebSocketServer({noServer:true,perMessageDeflate:false,maxPayload:32768});
  const tickets=new Map(),clients=new Set();
  const permit=createRateGuard({now,perKey:8,global:320,maxKeys:512});
  const giftPermit=createRateGuard({now,perKey:8,global:80,maxKeys:256});
  const giftInFlight=new Set(),giftKinds=new Map(liveGiftCatalog.map(g=>[g.id,g]));
  const giftsEnabled=typeof sendLiveGift==='function';
  let stream=null;
  async function owner(id){
    if(id===String(ownerId))return true;
    const email=String(ownerEmail()||'').trim().toLowerCase();
    if(!email)return false;
    const {store}=await open();
    return (await store.get(directAdminKey(id)))?.emailHash===digest(email);
  }
  async function connect(req,res){
    res.setHeader('Cache-Control','private, no-store');
    const id=String(req.siteViewer?.id||'');
    if(!/^(?:[1-9]\d{0,14}|vibe_[a-f0-9]{32})$/.test(id)||!req.siteSessionRef||!req.siteActive?.())return res.status(403).json({error:'Avval VibeGo hisobingizga kiring.'});
    if(req.body?.action!=='connect')return res.status(400).json({error:'Sahifani yangilang.'});
    if(!permit(id))return res.status(429).json({error:'Biroz kutib qayta urining.'});
    for(const [key,value] of tickets)if(value.expires<=now()||!safeActive(value))tickets.delete(key);
    if(tickets.size>=128)return res.status(503).json({error:'Jonli efir xizmati hozir band.'});
    let admin;
    try{admin=await owner(id)}catch{return res.status(503).json({error:'Hisobni tekshirib bo‘lmadi.'})}
    if(!req.siteActive())return res.status(403).json({error:'Saytga qayta kiring.'});
    if(tickets.size>=128)return res.status(503).json({error:'Jonli efir xizmati hozir band.'});
    const key=token();
    tickets.set(key,{id,admin,name:safeName(req.siteViewer),active:req.siteActive,native:req.siteNative===true,socketActive:req.siteSocketActive||null,expires:now()+20000});
    return res.json({ticket:key});
  }
  function send(client,message){
    if(client?.ws.readyState!==1||!safeActive(client))return;
    if(client.ws.bufferedAmount>131072)return client.ws.terminate();
    client.ws.send(JSON.stringify(message));
  }
  function participant(c){return !!stream&&(stream.host===c||[...stream.peers.values()].some(p=>p.client===c));}
  function social(event){if(!stream)return;send(stream.host,event);for(const p of stream.peers.values())send(p.client,event);}
  function snapshot(c){if(stream&&participant(c))send(c,{event:'social',comments:stream.comments,commentsEnabled:stream.commentsEnabled,hearts:stream.hearts});}
  function publicStatus(_req,res){
    prune();res.setHeader('Cache-Control','public, max-age=3');
    return res.json(stream?{live:true,startedAt:stream.startedAt,endsAt:stream.endsAt}:{live:false});
  }
  function activity(c){
    // Keep counters per authenticated account across brief disconnect/rejoin,
    // not per tab. Old spectators expire; the map can never grow unbounded.
    const t=now();for(const [id,a] of stream.activities)if(t-a.at>60000)stream.activities.delete(id);
    let a=stream.activities.get(c.id);if(!a){if(stream.activities.size>=socialLimits.activities)return null;a={at:t,comment:-Infinity,heart:-Infinity};stream.activities.set(c.id,a);}
    a.at=t;return a;
  }
  function state(c){
    return {event:'state',live:stream?{id:stream.id,startedAt:stream.startedAt,endsAt:stream.endsAt,count:stream.peers.size,viewers:[...stream.peers.values()].filter(p=>p.hostReady&&p.viewerReady).length}:null,
      viewerLimit:limits.viewers,durationMs:limits.durationMs,hosting:stream?.host===c,watching:!!stream&&[...stream.peers.values()].some(p=>p.client===c)};
  }
  function publish(){for(const c of clients)send(c,state(c))}
  function end(reason){
    if(!stream)return;
    const current=stream;stream=null;
    for(const p of current.peers.values())send(p.client,{event:'ended',reason});
    send(current.host,{event:'ended',reason});
    publish();
  }
  function prune(){if(stream&&(stream.endsAt<=now()||!safeActive(stream.host)||stream.host.ws.readyState!==1))end(stream.endsAt<=now()?'time-limit':'disconnected')}
  function drop(c,reason='left'){
    if(stream?.host===c){end(reason);return;}
    if(!stream)return;
    for(const [peer,p] of stream.peers)if(p.client===c){
      stream.peers.delete(peer);send(stream.host,{event:'viewer-left',peer});send(c,{event:'left',reason});publish();break;
    }
  }
  function fail(c,error){send(c,{event:'error',error})}
  async function gift(c,q){
    const nonce=typeof q.nonce==='string'&&/^[a-f0-9]{32,64}$/.test(q.nonce)?q.nonce:null;
    const kind=giftKinds.get(q.giftId);
    const reject=(error,retryable=false)=>send(c,{event:'gift-error',nonce,error,retryable});
    if(!giftsEnabled||!nonce||!kind||!validToken(q.id)||q.confirm!==true||c.admin)return reject('Sovg‘a amalini tekshiring.');
    if(!giftPermit(c.id)||giftInFlight.has(c.id)||giftInFlight.size>=32)return reject('Sovg‘a hisoblanmoqda yoki limitga yetildi. Biroz kuting.',true);
    const valid=()=>safeActive(c)&&c.ws.readyState===1;
    async function authorize({sender,streamId}){
      prune();const current=stream;
      if(!valid()||sender!==c.id||streamId!==q.id||current?.id!==streamId||current.host===c||!current.host.admin||![...current.peers.values()].some(p=>p.client===c&&p.hostReady&&p.viewerReady))return false;
      const verified=await owner(current.host.id).catch(()=>false);prune();
      return verified===true&&valid()&&stream===current&&safeActive(current.host)&&current.host.ws.readyState===1&&[...current.peers.values()].some(p=>p.client===c&&p.hostReady&&p.viewerReady);
    }
    giftInFlight.add(c.id);
    try{
      // A retry can recover a previously committed receipt, even after the
      // room closes. The wallet's authorize callback forbids any new debit
      // outside a valid current viewer seat with confirmed media readiness and verified broadcaster.
      const result=await sendLiveGift({sender:c.id,streamId:q.id,giftId:kind.id,nonce,valid,authorize});
      const receipt=result?.gift;
      if(!receipt||receipt.giftId!==nonce||receipt.sender!==c.id||receipt.streamId!==q.id||receipt.kind!==kind.id||receipt.cost!==kind.cost||!Number.isSafeInteger(receipt.balanceAfter)||receipt.balanceAfter<0||typeof result.replayed!=='boolean')return reject('Sovg‘a tasdiqlanmadi. Natijani qayta tekshiring.',true);
      // No balance, IDs or request nonce are ever included in a room event.
      if(!result.replayed&&stream?.id===q.id){social({event:'gift',gift:{kind:kind.id,name:c.name,emoji:kind.emoji,label:kind.label,cost:kind.cost}});}
      send(c,{event:'gift-receipt',nonce,kind:kind.id,cost:kind.cost,balanceAfter:receipt.balanceAfter,replayed:result.replayed});
    }catch(error){
      const code=error instanceof WalletError?error.code:503,message=String(error?.message||'');
      if(code===402||code===409&&message==='V Coin yetarli emas.')return reject('V Coin yetarli emas.');
      if(code===400||code===403&&['Sovg‘a faqat faol LIVE tomoshabiniga ruxsat etiladi.','Avval ro‘yxatdan o‘ting.','Administrator o‘z LIVE efiriga sovg‘a jo‘natmaydi.'].includes(message))return reject('Sovg‘a yuborilmadi. Faol efirga qo‘shiling va hisobni tekshiring.');
      return reject('Sovg‘a holatini tasdiqlab bo‘lmadi. Shu amalni qayta tekshiring.',true);
    }finally{giftInFlight.delete(c.id);}
  }
  async function handle(c,q){
    prune();
    if(q.action==='status'){send(c,state(c));return}
    if(q.action==='gift')return gift(c,q);
    if(q.action==='start'){
      if(!c.admin)return fail(c,'Faqat administrator efir boshlashi mumkin.');
      let verified;try{verified=await owner(c.id)}catch{return fail(c,'Administrator hisobini tekshirib bo‘lmadi.');}
      if(!verified||!safeActive(c)||c.ws.readyState!==1)return fail(c,'Faqat administrator efir boshlashi mumkin.');
      prune();if(stream)return fail(c,'Jonli efir allaqachon ketmoqda.');
      const startedAt=now();stream={id:token(),host:c,startedAt,endsAt:startedAt+limits.durationMs,peers:new Map(),comments:[],commentsEnabled:true,hearts:0,activities:new Map()};
      send(c,{event:'started',id:stream.id});snapshot(c);publish();
      const event={id:stream.id,startedAt:stream.startedAt,endsAt:stream.endsAt};
      if(typeof onStart==='function')void Promise.resolve().then(()=>onStart(event)).catch(()=>{});return;
    }
    if(q.action==='end'){
      if(!c.admin||stream?.host!==c)return fail(c,'Bu efirni tugatish huquqingiz yo‘q.');
      end('finished');return;
    }
    if(q.action==='watch'){
      if(!stream||stream.id!==q.id)return fail(c,'Efir tugagan yoki hali boshlanmagan.');
      if(stream.host===c)return fail(c,'Siz efir olib boryapsiz.');
      if([...stream.peers.values()].some(p=>p.client.id===c.id))return fail(c,'Bu hisob boshqa oynada efirni ko‘ryapti.');
      if(stream.peers.size>=limits.viewers)return fail(c,'Tomoshabinlar uchun sinov joylari to‘ldi. Birozdan keyin qayta urining.');
      const peer=token();stream.peers.set(peer,{client:c,offer:false,answer:false,hostReady:false,viewerReady:false});
      send(c,{event:'watching',peer});snapshot(c);send(stream.host,{event:'viewer-joined',peer});publish();return;
    }
    if(q.action==='leave'){if(stream?.host===c)return fail(c,'Efirni tugatish tugmasini bosing.');drop(c);return}
    if(q.action==='media-ready'||q.action==='media-stopped'){
      if(!stream||!validToken(q.peer))return;const p=stream.peers.get(q.peer);if(!p||!p.offer||!p.answer)return;
      const field=stream.host===c?'hostReady':p.client===c?'viewerReady':null;if(!field)return fail(c,'Video ulanishiga ruxsat yo‘q.');
      const next=q.action==='media-ready';if(p[field]!==next){p[field]=next;publish();}return;
    }
    if(['comment','heart','remove-comment','set-comments'].includes(q.action)){
      // An authenticated lobby visitor cannot interact until occupying a
      // viewer slot. Room IDs also prevent delayed actions crossing broadcasts.
      if(!stream||q.id!==stream.id||!participant(c))return fail(c,'Avval jonli efirga qo‘shiling.');
      const host=stream.host===c&&c.admin;
      if(q.action==='remove-comment'||q.action==='set-comments'){
        if(!host)return fail(c,'Izohlarni faqat administrator boshqaradi.');
        if(q.action==='set-comments'){
          if(typeof q.enabled!=='boolean')return fail(c,'Noto‘g‘ri amal.');
          stream.commentsEnabled=q.enabled;social({event:'comments-enabled',enabled:q.enabled});return;
        }
        if(!validToken(q.commentId))return;const index=stream.comments.findIndex(x=>x.id===q.commentId);
        if(index!==-1){stream.comments.splice(index,1);social({event:'comment-removed',id:q.commentId});}return;
      }
      if(q.action==='heart'&&host)return;
      const a=activity(c);if(!a)return fail(c,'Efirda hozir faollik ko‘p. Biroz kuting.');
      const t=now();
      if(q.action==='heart'){
        if(t-a.heart<socialLimits.heartInterval||stream.hearts>=socialLimits.hearts)return;
        a.heart=t;stream.hearts++;social({event:'heart',hearts:stream.hearts});return;
      }
      if(!stream.commentsEnabled&&!host)return fail(c,'Administrator izohlarni vaqtincha o‘chirdi.');
      if(t-a.comment<socialLimits.commentInterval)return fail(c,'Izohlar orasida bir necha soniya kuting.');
      if(typeof q.text!=='string'||Array.from(q.text).length>socialLimits.commentLength)return fail(c,'Izoh 180 belgidan oshmasligi kerak.');
      const text=cleanText(q.text,socialLimits.commentLength);if(!text)return fail(c,'Izoh matnini yozing.');
      a.comment=t;const comment={id:token(),name:host?'Administrator':c.name,text,host};
      stream.comments.push(comment);const removed=stream.comments.length>socialLimits.comments?stream.comments.shift().id:null;
      social({event:'comment',comment,removed});send(c,{event:'comment-accepted'});return;
    }
    if(q.action==='offer'||q.action==='answer'||q.action==='reject'){
      if(!stream||!validToken(q.peer))return fail(c,'Efir yakunlangan.');
      const p=stream.peers.get(q.peer);if(!p)return;
      if(q.action==='offer'&&stream.host===c&&!p.offer){
        const sdp=description(q.description,'offer');if(!sdp)return fail(c,'Video ulanish ma’lumoti noto‘g‘ri.');
        p.offer=true;send(p.client,{event:'offer',peer:q.peer,description:sdp});return;
      }
      if(q.action==='answer'&&p.client===c&&p.offer&&!p.answer){
        const sdp=description(q.description,'answer');if(!sdp)return fail(c,'Video ulanish ma’lumoti noto‘g‘ri.');
        p.answer=true;send(stream.host,{event:'answer',peer:q.peer,description:sdp});return;
      }
      if(q.action==='reject'&&(stream.host===c||p.client===c)){drop(p.client,'network');return;}
      return fail(c,'Video ulanishiga ruxsat yo‘q.');
    }
    fail(c,'Noma’lum amal.');
  }
  function upgrade(req,socket,head){
    const host=req.headers.host,origin=req.headers.origin;
    const local=/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host||'');
    const native=/^Bearer [A-Za-z0-9_-]{43}$/.test(req.headers.authorization||'')&&!req.headers.cookie&&!origin&&(host==='vibego.uz'||host==='www.vibego.uz'||local);
    const browser=!!req.headers.cookie&&!!origin&&(origin==='https://'+host||local&&origin==='http://'+host)&&!req.headers.authorization;
    if((!native&&!browser)||hub.clients.size>=limits.connections+12)return socket.destroy();
    hub.handleUpgrade(req,socket,head,ws=>hub.emit('connection',ws,req));
  }
  hub.on('connection',(ws,req)=>{
    let c=null,budget=24,last=now();
    const handshake=setTimeout(()=>ws.terminate(),8000);handshake.unref();
    ws.on('error',()=>ws.terminate());
    ws.on('pong',()=>{if(c)c.alive=true});
    ws.on('close',()=>{clearTimeout(handshake);if(c){clients.delete(c);drop(c,'disconnected')}});
    ws.on('message',(raw,binary)=>{
      if(binary)return ws.close(4008);
      let q;try{q=JSON.parse(raw.toString())}catch{return ws.close(4008)}
      if(!q||typeof q!=='object'||Array.isArray(q))return ws.close(4008);
      if(!c){
        const ticket=validToken(q.ticket)&&tickets.get(q.ticket);
        if(!ticket||ticket.expires<=now()||!(ticket.native?ticket.socketActive?.(req.headers)===true:!!req.headers.cookie&&!req.headers.authorization&&safeActive(ticket,req.headers.cookie)))return ws.close(4001);
        tickets.delete(q.ticket);
        if(!ticket.admin&&clients.size>=limits.connections)return ws.close(4008);
        // Reserve one authenticated connection for the real owner even when
        // ordinary viewers have filled the spectator lobby.
        if(ticket.admin&&clients.size>=limits.connections+1)return ws.close(4008);
        if([...clients].filter(x=>x.id===ticket.id).length>=2)return ws.close(4008);
        clearTimeout(handshake);c={...ticket,ws,alive:true};clients.add(c);
        send(c,{event:'ready',admin:c.admin,gifts:giftsEnabled?liveGiftCatalog:[]});prune();send(c,state(c));return;
      }
      if(!safeActive(c))return ws.close(4001);
      const t=now();budget=Math.min(24,budget+Math.max(0,t-last)/1500);last=t;budget-=q.action==='heart'?0.25:q.action==='status'||q.action==='media-ready'||q.action==='media-stopped'?0.5:1;
      if(budget<0)return ws.close(4008);
      void handle(c,q).catch(()=>fail(c,'Efir amali bajarilmadi.'));
    });
  });
  const timer=setInterval(()=>{
    prune();
    for(const [key,item] of tickets)if(item.expires<=now()||!safeActive(item))tickets.delete(key);
    for(const c of clients){
      if(!safeActive(c)){drop(c,'disconnected');c.ws.close(4001);continue;}
      if(!c.alive){c.ws.terminate();continue;}
      c.alive=false;c.ws.ping();
    }
  },5000);timer.unref();
  return {connect,upgrade,publicStatus,close(){clearInterval(timer);end('disconnected');for(const ws of hub.clients)ws.terminate();hub.close()}};
}
