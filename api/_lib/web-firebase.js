import {createHash} from 'node:crypto';
import {prepareRegistration} from '../profile.js';

const trim = value => typeof value==='string' ? value.trim() : '';
export function firebasePublicConfig(env=process.env){
  if(env.VIBE_AUTH_FIREBASE_ENABLED!=='true')return null;
  const projectId=trim(env.VIBE_AUTH_FIREBASE_PROJECT_ID),apiKey=trim(env.VIBE_AUTH_FIREBASE_API_KEY),authDomain=trim(env.VIBE_AUTH_FIREBASE_AUTH_DOMAIN),appId=trim(env.VIBE_AUTH_FIREBASE_APP_ID);
  if(!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)||!/^[A-Za-z0-9_-]{20,100}$/.test(apiKey)||authDomain!==projectId+'.firebaseapp.com'||!/^1:[0-9]+:web:[a-f0-9]+$/.test(appId))return null;
  return {projectId,apiKey,authDomain,appId};
}
const text=value=>trim(value).slice(0,128);
async function verifyOfficial(token,projectId){
  const [{getApps,initializeApp},{getAuth}]=await Promise.all([import('firebase-admin/app'),import('firebase-admin/auth')]);
  const name='vibego-auth-'+projectId;
  const app=getApps().find(v=>v.name===name)||initializeApp({projectId},name);
  return getAuth(app).verifyIdToken(token);
}
async function verifyGoogleOfficial(token,audience){const {OAuth2Client}=await import('google-auth-library');return (await new OAuth2Client().verifyIdToken({idToken:token,audience})).getPayload();}
export function createFirebaseAuth({config=firebasePublicConfig,verify=verifyOfficial,verifyGoogle=verifyGoogleOfficial,now=Date.now,open=prepareRegistration}={}){
  async function identity(token){
    const cfg=config();
    if(!cfg||typeof token!=='string'||token.length>8192||!/^[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+$/.test(token))throw Error('Invalid credentials');
    const c=await verify(token,cfg.projectId),t=Math.floor(now()/1000),subjects=c?.firebase?.identities?.['google.com'];
    if(c?.aud!==cfg.projectId||c.iss!=='https://securetoken.google.com/'+cfg.projectId||typeof c.sub!=='string'||!c.sub||!Number.isSafeInteger(c.exp)||c.exp<=t||!Number.isSafeInteger(c.auth_time)||c.auth_time>t+30||c.auth_time<t-300||c.email_verified!==true||!text(c.email)||c.firebase?.sign_in_provider!=='google.com'||!Array.isArray(subjects)||subjects.length!==1||typeof subjects[0]!=='string'||!/^\d{1,100}$/.test(subjects[0]))throw Error('Invalid credentials');
    const hash=createHash('sha256').update('vibego/firebase/google/v1\0'+subjects[0]).digest('hex');
    const names=text(c.name).split(/\s+/u);
    return {email:text(c.email).toLowerCase(),path:'website/identity/firebase-google/'+hash,user:{id:'vibe_'+hash.slice(0,32),first_name:text(c.given_name)||names[0]||'VibeGo',last_name:text(c.family_name)||names.slice(1).join(' ')}};
  }
  function nativeClientId(){const id=trim(process.env.VIBE_AUTH_GOOGLE_WEB_CLIENT_ID);return /^\d+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(id)?id:null;}
  async function nativeIdentity(token,nonce){
    const audience=nativeClientId();if(!config()||!audience||typeof token!=='string'||token.length>8192||!/^[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+\.[-_A-Za-z0-9]+$/.test(token)||! /^[a-f0-9]{64}$/.test(nonce))throw Error('Invalid credentials');
    const c=await verifyGoogle(token,audience),t=Math.floor(now()/1000);
    if(!c||c.aud!==audience||!['accounts.google.com','https://accounts.google.com'].includes(c.iss)||c.nonce!==nonce||c.email_verified!==true||!text(c.email)||typeof c.sub!=='string'||!/^\d{1,100}$/.test(c.sub)||!Number.isSafeInteger(c.iat)||c.iat<t-300||c.iat>t+30||!Number.isSafeInteger(c.exp)||c.exp<=t)throw Error('Invalid credentials');
    const hash=createHash('sha256').update('vibego/firebase/google/v1\0'+c.sub).digest('hex'),names=text(c.name).split(/\s+/u);
    return {email:text(c.email).toLowerCase(),path:'website/identity/firebase-google/'+hash,user:{id:'vibe_'+hash.slice(0,32),first_name:text(c.given_name)||names[0]||'VibeGo',last_name:text(c.family_name)||names.slice(1).join(' ')}};
  }
  async function resolve(verified,owner=null){
    const {store}=await open();
    let mapping=await store.get(verified.path);
    if(!mapping){
      const user=owner||verified.user;
      if(await store.put(verified.path,{user},false))mapping={user};
      else mapping=await store.get(verified.path);
    }
    if(!mapping?.user?.id)throw Error('Identity conflict');
    if(owner&&String(mapping.user.id)!==String(owner.id))throw Error('Identity linked to another account');
    // Only the verified Google identity matching the server's owner email can
    // grant the direct-chat administrator exception. Never use client flags.
    const expected=trim(process.env.VIBE_ADMIN_GOOGLE_EMAIL).toLowerCase();
    if(expected&&verified.email===expected){
      const key='direct/admin-owner/'+createHash('sha256').update(String(mapping.user.id)).digest('hex');
      const emailHash=createHash('sha256').update(expected).digest('hex');
      if(!await store.put(key,{emailHash},true))throw Error('Admin identity storage unavailable');
    }
    return mapping.user;
  }
  return {config,identity,nativeClientId,nativeIdentity,resolve};
}
