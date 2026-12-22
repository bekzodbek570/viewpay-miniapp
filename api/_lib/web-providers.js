import {randomBytes} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {prepareRegistration} from '../profile.js';

const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const returnTo=value=>typeof value==='string'&&/^\/sayt(?:\/[a-zA-Z0-9-]{1,32})?(?:#[A-Za-z0-9_-]{1,64})?$/.test(value)?value:'/sayt';
const clean=value=>typeof value==='string'?value.trim().slice(0,128):'';
export const providerOptions=()=>{
  const ready=!!(process.env.SUPABASE_URL&&(process.env.SUPABASE_AUTH_ANON_KEY||process.env.SUPABASE_ANON_KEY||process.env.SUPABASE_PUBLISHABLE_KEY));
  return {google:ready&&process.env.VIBE_AUTH_GOOGLE_ENABLED==='true',email:ready&&process.env.VIBE_AUTH_EMAIL_ENABLED==='true'};
};
// OAuth and email links use server-side PKCE; the Supabase public/anonymous key
// is not confused with the service-role key and no provider session is exposed.
export function createProviders({open=prepareRegistration,now=Date.now,config=providerOptions}={}){
  const flows=new Map();
  function prune(){for(const [id,f] of flows)if(f.until<now())flows.delete(id)}
  async function begin({provider,email,origin,binding,owner,destination}){
    const options=config();prune();
    if(!['google','email'].includes(provider)||!options[provider]||flows.size>=1000)throw Error('Kirish xizmati yoqilmagan.');
    const url=process.env.SUPABASE_URL.trim().replace(/\/rest\/v1\/?$/i,'').replace(/\/+$/,'');
    const publicKey=process.env.SUPABASE_AUTH_ANON_KEY||process.env.SUPABASE_ANON_KEY||process.env.SUPABASE_PUBLISHABLE_KEY;
    const values=new Map(),storage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
    const client=createClient(url,publicKey,{auth:{flowType:'pkce',storage,autoRefreshToken:false,detectSessionInUrl:false,persistSession:true},global:{fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(10000)})}});
    const flow=randomBytes(32).toString('base64url'),redirectTo=origin+'/api/site/auth-callback';
    const item={provider,client,origin,binding,owner,destination:returnTo(destination),until:now()+600000};
    flows.set(flow,item);
    try{
      if(provider==='email'){
        if(typeof email!=='string'||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('Email noto‘g‘ri.');
        const {error}=await client.auth.signInWithOtp({email,options:{emailRedirectTo:redirectTo,shouldCreateUser:true}});
        if(error)throw error;
        return {flow,sent:true};
      }
      const {data,error}=await client.auth.signInWithOAuth({provider:'google',options:{redirectTo,skipBrowserRedirect:true}});
      if(error||!data?.url||new URL(data.url).origin!==new URL(url).origin)throw Error('Google orqali kirish yoqilmagan.');
      return {flow,url:data.url};
    }catch(e){flows.delete(flow);throw e}
  }
  async function finish({flow,code,origin,linkedSession}){
    prune();const item=flows.get(flow);flows.delete(flow);
    if(!item||item.origin!==origin||typeof code!=='string'||code.length>2048||!code)throw Error('Kirish muddati tugadi.');
    if(item.binding&&!await linkedSession(item.binding,item.owner))throw Error('Avvalgi hisobdan chiqilgani uchun bog‘lab bo‘lmadi.');
    const {data,error}=await item.client.auth.exchangeCodeForSession(code);
    if(error||!data?.session?.access_token)throw Error('Kirish tasdiqlanmadi.');
    const {data:verified,error:verifyError}=await item.client.auth.getUser(data.session.access_token),identity=verified?.user;
    if(verifyError||!uuid(identity?.id)||!identity.email_confirmed_at)throw Error('Email tasdiqlanmagan.');
    const {store}=await open(),id=identity.id.toLowerCase(),path='website/identity/providers/'+id;
    let mapping=await store.get(path);
    if(item.owner&&mapping&&String(mapping.user.id)!==String(item.owner.id))throw Error('Email yoki Google boshqa VibeGo hisobiga ulangan.');
    if(!mapping){
      const meta=identity.user_metadata||{},user=item.owner||{id:'vibe_'+id.replaceAll('-',''),first_name:clean(meta.given_name||meta.name)||'VibeGo',last_name:clean(meta.family_name)};
      if(!await store.put(path,{user},false)){
        mapping=await store.get(path);if(!mapping||String(mapping.user.id)!==String(user.id))throw Error('Hisob allaqachon ulangan.');
      }else mapping={user};
    }
    return {user:mapping.user,destination:item.destination,binding:item.binding,provider:item.provider};
  }
  return {begin,finish,prune,options:config};
}
