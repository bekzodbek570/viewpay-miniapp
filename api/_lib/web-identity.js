import {randomBytes,createHash} from 'node:crypto';
import {generateRegistrationOptions,verifyRegistrationResponse,generateAuthenticationOptions,verifyAuthenticationResponse} from '@simplewebauthn/server';
import {prepareRegistration} from '../profile.js';

const digest=value=>createHash('sha256').update(value).digest();
const key=id=>'website/identity/passkeys/'+digest(id).toString('hex');
const handle=id=>digest('VibeGo account/'+String(id));
const credentialId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{16,1400}$/.test(id);
const validUser=user=>Number.isSafeInteger(user?.id)&&user.id>0||typeof user?.id==='string'&&/^vibe_[a-f0-9]{32}$/.test(user.id);
const publicUser=user=>({id:user.id,...Object.fromEntries(['first_name','last_name','username'].filter(k=>typeof user[k]==='string').map(k=>[k,user[k].slice(0,128)]))});
export function passkeyOrigin(req){
  const host=req.get('host'),origin=req.get('origin');
  if(['vibego.uz','www.vibego.uz'].includes(host)&&origin==='https://'+host)return {rpID:'vibego.uz',origin};
  if(/^localhost(?::\d+)?$/.test(host)&&origin==='http://'+host)return {rpID:'localhost',origin};
  return null;
}
export function createPasskeys({open=prepareRegistration,now=Date.now}={}){
  const flows=new Map(),serial=new Map();
  function prune(){for(const [id,f] of flows)if(f.until<=now())flows.delete(id)}
  async function begin({register,user,binding,site}){
    prune();if(!site||flows.size>=2000)throw Error('Kirish vaqtincha band.');
    const flow=randomBytes(32).toString('base64url');
    const owner=register?(user?publicUser(user):{id:'vibe_'+randomBytes(16).toString('hex'),first_name:'VibeGo'}):null;
    if(owner&&!validUser(owner))throw Error('Hisob noto‘g‘ri.');
    const options=register?await generateRegistrationOptions({rpName:'VibeGo.uz',rpID:site.rpID,
      userName:owner.username||('VibeGo '+String(owner.id).slice(-8)),userDisplayName:[owner.first_name,owner.last_name].filter(Boolean).join(' ')||'VibeGo',
      userID:handle(owner.id),attestationType:'none',timeout:120000,
      authenticatorSelection:{residentKey:'required',userVerification:'required'},supportedAlgorithmIDs:[-7,-257]}):
      await generateAuthenticationOptions({rpID:site.rpID,userVerification:'required',timeout:120000});
    flows.set(flow,{register,owner,binding,site,challenge:options.challenge,until:now()+180000});
    return {flow,options};
  }
  async function finish({flow,response,binding,site}){
    prune();const f=flows.get(flow);flows.delete(flow);
    if(!f||f.binding!==binding||f.site.origin!==site?.origin||f.site.rpID!==site?.rpID||!credentialId(response?.id))throw Error('Kirish muddati tugadi.');
    const {store}=await open();
    if(f.register){
      const verified=await verifyRegistrationResponse({response,expectedChallenge:f.challenge,expectedOrigin:f.site.origin,expectedRPID:f.site.rpID,requireUserVerification:true,supportedAlgorithmIDs:[-7,-257]});
      if(!verified.verified||!verified.registrationInfo)throw Error('Qurilma tasdiqlanmadi.');
      const {credential}=verified.registrationInfo;
      if(!credentialId(credential.id)||credential.id!==response.id)throw Error('Qurilma kaliti noto‘g‘ri.');
      const saved={user:f.owner,id:credential.id,publicKey:Buffer.from(credential.publicKey).toString('base64url'),counter:credential.counter,createdAt:now()};
      if(!await store.put(key(credential.id),saved,false))throw Error('Bu kalit allaqachon boshqa hisobga ulangan.');
      return f.owner;
    }
    const id=response.id,prior=serial.get(id)||Promise.resolve();
    const next=prior.catch(()=>{}).then(async()=>{
      const saved=await store.get(key(id));
      if(!saved||saved.id!==id||!validUser(saved.user))throw Error('Kirish kaliti topilmadi.');
      if(response.response?.userHandle!=null&&response.response.userHandle!==handle(saved.user.id).toString('base64url'))throw Error('Hisob mos kelmadi.');
      const verification=await verifyAuthenticationResponse({response,expectedChallenge:f.challenge,expectedOrigin:f.site.origin,expectedRPID:f.site.rpID,
        credential:{id:saved.id,publicKey:Buffer.from(saved.publicKey,'base64url'),counter:saved.counter},requireUserVerification:true});
      if(!verification.verified)throw Error('Tasdiqlanmadi.');
      const counter=verification.authenticationInfo.newCounter;
      if(counter!==saved.counter&&!await store.put(key(id),{...saved,counter},true))throw Error('Qayta urinib ko‘ring.');
      return publicUser(saved.user);
    });
    serial.set(id,next);try{return await next}finally{if(serial.get(id)===next)serial.delete(id)}
  }
  return {begin,finish,prune};
}
