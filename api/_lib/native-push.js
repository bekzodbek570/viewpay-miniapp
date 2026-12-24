import {randomBytes,createCipheriv,createDecipheriv,createHash} from 'node:crypto';
import {validCode} from '../../web/direct-keys.js';
import {Notice} from './direct-messages.js';
const tokenOK=t=>typeof t==='string'&&t.length>=32&&t.length<=4096&&/^[A-Za-z0-9_:\-]+$/.test(t);
const sessionOK=s=>typeof s==='string'&&/^website\/sessions\/[0-9a-f]{64}$/.test(s);
const callIdOK=id=>typeof id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id);
const callScope=ref=>createHash('sha256').update('vibe-call-push:'+ref).digest('hex');
const devicePath=id=>'direct/native-push/'+id;
const storageKey=()=>{try{const k=Buffer.from(process.env.VIBE_NATIVE_PUSH_STORAGE_KEY||'','base64url');return k.length===32?k:null}catch{return null}};
export function createNativePush({open,now=Date.now,key=storageKey,configured=()=>!!process.env.VIBE_NATIVE_FCM_SERVICE_ACCOUNT,send=null}={}){
 let senderPromise;
 const enabled=()=>!!key()&&configured();
 async function sender(){
  if(send)return send;
  if(!senderPromise)senderPromise=(async()=>{
   const [{initializeApp,cert,getApps},{getMessaging}]=await Promise.all([import('firebase-admin/app'),import('firebase-admin/messaging')]);
   const account=JSON.parse(process.env.VIBE_NATIVE_FCM_SERVICE_ACCOUNT||'{}');
   if(account.type!=='service_account'||account.project_id!=='vibego-auth')throw Error('FCM credential invalid');
   const app=getApps().find(a=>a.name==='vibe-native-fcm')||initializeApp({credential:cert(account),projectId:account.project_id},'vibe-native-fcm');
   return payload=>getMessaging(app).send(payload);
  })().catch(e=>{senderPromise=null;throw e});
  return senderPromise;
 }
 // Compute the tag only after final() has finished.
 function encrypt(token,id,sessionRef){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(),iv);cipher.setAAD(Buffer.from(id+'\n'+sessionRef));const box=Buffer.concat([cipher.update(token,'utf8'),cipher.final()]);return {iv:iv.toString('base64url'),tag:cipher.getAuthTag().toString('base64url'),box:box.toString('base64url')};}
 function decrypt(row,id){const c=createDecipheriv('aes-256-gcm',key(),Buffer.from(row.iv,'base64url'));c.setAAD(Buffer.from(id+'\n'+row.sessionRef));c.setAuthTag(Buffer.from(row.tag,'base64url'));return Buffer.concat([c.update(Buffer.from(row.box,'base64url')),c.final()]).toString('utf8');}
 async function register(c,q){
  if(!c.native||!c.active()||!validCode(c.me.id)||!sessionOK(c.sessionRef))throw new Notice('Android hisobini ulang.');
  const {store}=await open(),path=devicePath(c.me.id),old=await store.get(path);
  if(q.action==='push-unregister'){
   if(old?.owner===String(c.me.owner)&&old.sessionRef===c.sessionRef)await store.remove(path);
   return {enabled:false};
  }
  if(!enabled())throw new Notice('Fon bildirishnomalari hali sozlanmagan.');
  if(q.consent!==true||!tokenOK(q.token))throw new Notice('Android bildirishnomalariga ruxsat bering.');
  if(old&&old.owner!==String(c.me.owner))throw new Notice('Qurilma hisobi mos kelmadi.');
  const session=await store.get(c.sessionRef);
  if(!session||session.until<=now()||!c.active())throw new Notice('Ilovaga qayta kiring.');
  const data={owner:String(c.me.owner),sessionRef:c.sessionRef,expiresAt:session.until,callPush:q.call_push===true,...encrypt(q.token,c.me.id,c.sessionRef)};
  if(!await store.put(path,data,true))throw Error('Cannot save push device');return {enabled:true};
 }
 async function callDevice(peer,accountActive=null){
  if(!enabled()||!validCode(peer?.id))return null;
  try{
   const {store}=await open(),path=devicePath(peer.id),row=await store.get(path);
   if(!row||row.callPush!==true||row.owner!==String(peer.owner)||!sessionOK(row.sessionRef))return null;
   const session=await store.get(row.sessionRef);
   if(!session||row.expiresAt<=now()||session.until<=now())return null;
   if(accountActive&&await accountActive(String(peer.owner))!==true)return null;
   const token=decrypt(row,peer.id);
   return tokenOK(token)?{store,path,row,token}:null;
  }catch{return null;}
 }
 async function hasCallDevice(peer,accountActive=null){return !!await callDevice(peer,accountActive);}
 async function notifyCall(peer,{id,expiresAt},kind='call',accountActive=null,stillCurrent=()=>true){
  if(!['call','call_end'].includes(kind)||!callIdOK(id)||!Number.isSafeInteger(expiresAt)||expiresAt<=now()||expiresAt>now()+120000)return false;
  const target=await callDevice(peer,accountActive);if(!target)return false;
  const {store,path,row,token}=target;
  try{
   const deliver=await sender();
   // Revalidate registration and revocation after asynchronous credential setup.
   const current=await callDevice(peer,accountActive);
   if(!current||current.row.sessionRef!==row.sessionRef||current.row.box!==row.box||!stillCurrent()||expiresAt<=now())return false;
   const ttl=Math.max(1,Math.min(60000,expiresAt-now()));
   await deliver({token,android:{priority:'high',ttl},data:{kind,call_id:id,expires_at:String(expiresAt),recipient_scope:callScope(row.sessionRef)}});
   return true;
  }catch(e){if(e?.code==='messaging/registration-token-not-registered'){try{const current=await store.get(path);if(current?.box===row.box)await store.remove(path)}catch{}}return false;}
 }
 async function notify(peer,kind='message',accountActive=null){
  if(!enabled()||!validCode(peer?.id)||!['message','file'].includes(kind))return false;
  const {store}=await open(),path=devicePath(peer.id),row=await store.get(path);
  if(!row||row.owner!==String(peer.owner)||!sessionOK(row.sessionRef))return false;
  const session=await store.get(row.sessionRef);
  if(!session||row.expiresAt<=now()||session.until<=now()){return false;}
  try{const token=decrypt(row,peer.id);if(!tokenOK(token))return false;
   if(accountActive&&await accountActive(String(peer.owner))!==true)return false;
   const deliver=await sender();if(accountActive&&await accountActive(String(peer.owner))!==true)return false;await deliver({token,notification:{title:'VibeGo',body:kind==='file'?'Yangi shifrlangan fayl keldi':'Yangi shifrlangan xabar keldi'},android:{priority:'high',ttl:300000,notification:{channelId:'vibego_messages',tag:'vibego-messages'}},data:{kind:'message'}});return true;
  }catch(e){if(e?.code==='messaging/registration-token-not-registered'){const current=await store.get(path);if(current?.box===row.box)await store.remove(path);}return false;}
 }
 return {register,notify,enabled,hasCallDevice,notifyCall};
}
