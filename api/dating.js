import crypto from "crypto";
import {safeJpegData, ImageRejected, ImageBusy} from "./_lib/safe-jpeg.js";
import { datingPreferences, datingDefaults, datingSiteIdentity, normalizeDatingExtra, publicDatingExtra } from "./_lib/dating-preferences.js";

const ownProfileFields=["display_name","age","gender","city","bio","looking_for","photo_url","family_status","height_cm","weight_kg","children_count","education","occupation","religion","madhhab","prayer","hijab","interests","language","marriage_timing","country","region","district","birthplace","birth_date","profile_for","owner_consent","is_active","is_spam","is_premium","premium_until"];
// Ordinary dating profiles have no official identity/marital verification.
const unverified=()=>({verification_status:"unverified",identity_verified:false,marital_status_verified:false});
export const ownDatingDTO=profile=>profile?{...Object.fromEntries(ownProfileFields.filter(k=>Object.hasOwn(profile,k)&&(["string","number","boolean"].includes(typeof profile[k])||profile[k]===null)).map(k=>[k,profile[k]])),...unverified()}:null;
function scalar(value){return ["string","number","boolean"].includes(typeof value)?value:null}
function storedPhoto(value){
  if(typeof value!=="string"||value.length>250000)return "";
  if(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(value))return value;
  // Preserve bounded legacy HTTPS photo references, rejecting credentials,
  // markup/control chars and any scriptable URL scheme.
  if(/["'<>\s]/.test(value))return "";
  try{const url=new URL(value);return url.protocol==="https:"&&!url.username&&!url.password?url.href:""}catch{return ""}
}
export function publicDatingDTO(p,{profileKey,matchedId=null,prefs={},now=Date.now(),adminId="8728511614"}={}){
  const photo=storedPhoto(p.photo_url),id=String(p.telegram_id),matched=(typeof matchedId==="string"&&matchedId.length>0)||Number.isSafeInteger(matchedId);
  const out={...unverified(),profile_key:profileKey,photo_url:matched?photo:"",photo_unlocked:matched,matched,match_id:matched?scalar(matchedId):null,has_photo:!!photo,
    extra:publicDatingExtra(prefs.extra),is_admin:id===adminId,is_premium:id===adminId||p.is_premium===true&&(!p.premium_until||Date.parse(p.premium_until)>now),
    is_online:prefs.settings?.showOnline!==false&&!!p.last_seen&&now-Date.parse(p.last_seen)<90000,
    last_seen:prefs.settings?.showLastSeen!==false?scalar(p.last_seen):null};
  for(const key of ["display_name","age","gender","city","bio","family_status","height_cm","weight_kg","children_count","education","occupation","religion","madhhab","prayer","hijab","interests","profile_for"])out[key]=scalar(p[key]);
  return out;
}


const ADMIN_ID = "8728511614";
export function datingRestBase(value){
  const raw=String(value||'').trim();
  if(!raw)return null;
  try{
    const url=new URL(raw);
    if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)return null;
    url.pathname=url.pathname.replace(/\/+$/,'').replace(/(?:\/rest\/v1)+$/i,'')+'/rest/v1';
    return url.href;
  }catch{return null;}
}
function validateTelegram(initData, botToken) {
  if (!initData || !botToken) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");
  const checkString = [...params.entries()].sort(([a],[b]) => a.localeCompare(b)).map(([key,value]) => `${key}=${value}`).join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const calculated = crypto.createHmac("sha256", secret).update(checkString).digest("hex");
  const a = Buffer.from(calculated, "hex"), b = Buffer.from(hash, "hex");
  if (a.length !== b.length || !crypto.timingSafeEqual(a,b)) return null;
  const authDate = Number(params.get("auth_date") || 0), now = Date.now()/1000;
  if (!authDate || now-authDate>86400 || authDate>now+60) return null;
  try { const user=JSON.parse(params.get("user")||"null"); return user?.id?user:null; } catch { return null; }
}

export default async function handler(req,res) {
  res.setHeader("Cache-Control","no-store");
  if(req.method!=="POST") return res.status(405).json({error:"POST kerak"});
  try {
    const body=typeof req.body==="string"?JSON.parse(req.body||"{}"):req.body||{};
    const botToken=process.env.TELEGRAM_BOT_TOKEN||process.env.BOT_TOKEN, base=datingRestBase(process.env.SUPABASE_URL);
    const serviceKey=[process.env.SUPABASE_SECRET_KEY,process.env.SUPABASE_SERVICE_KEY,process.env.SUPABASE_SERVICE_ROLE_KEY].map(key=>key?.trim()).find(Boolean);
    if(!botToken||!base||!serviceKey) return res.status(500).json({error:"Server sozlamalari yetishmaydi"});
    let user=req.siteNative?null:(String(req.vibeAdminAppUser?.id)===ADMIN_ID?req.vibeAdminAppUser:validateTelegram(body.initData,botToken));
    if(!user&&req.siteViewer?.id&&req.siteActive?.()){
      const viewerId=String(req.siteViewer.id);
      const id=req.siteNative&&/^\d+$/.test(viewerId)?viewerId:await datingSiteIdentity(viewerId);
      if(id)user={id,username:String(req.siteViewer.username||""),standalone:!/^\d+$/.test(id)};
    }
    if(!user?.id) return res.status(401).json({error:"Telegram tekshiruvi xato. Mini App'ni qayta oching."});
    const me=String(user.id), admin=me===ADMIN_ID;
    const headers={apikey:serviceKey,Authorization:`Bearer ${serviceKey}`,"Content-Type":"application/json"};
    async function db(path,method="GET",record,prefer){
      const response=await fetch(`${base}/${path}`,{method,signal:AbortSignal.timeout(7000),redirect:"error",headers:{...headers,...(prefer?{Prefer:prefer}:{})},...(record!==undefined?{body:JSON.stringify(record)}:{})});
      const raw=await response.text();
      if(!response.ok){
        console.error("Dating Supabase failure:",response.status);
        throw new Error("Dating storage unavailable");
      }
      if(!raw)return []; try{return JSON.parse(raw)}catch{return []}
    }
    const enc=v=>encodeURIComponent(String(v));
    const profileKeySecret=crypto.createHash("sha256").update("dating-profile-opaque:"+botToken).digest();
    const makeProfileKey=id=>{const value=String(id),iv=crypto.createHmac("sha256",profileKeySecret).update(value).digest().subarray(0,12),cipher=crypto.createCipheriv("aes-256-gcm",profileKeySecret,iv);const ct=Buffer.concat([cipher.update(value,"utf8"),cipher.final()]);return "v2."+Buffer.concat([iv,cipher.getAuthTag(),ct]).toString("base64url")};
    const readProfileKey=key=>{if(String(key||"").startsWith("v2.")){try{const buf=Buffer.from(String(key).slice(3),"base64url");if(buf.length>110||buf.length<=28)return null;const dec=crypto.createDecipheriv("aes-256-gcm",profileKeySecret,buf.subarray(0,12));dec.setAuthTag(buf.subarray(12,28));return Buffer.concat([dec.update(buf.subarray(28)),dec.final()]).toString("utf8")}catch{return null}}const [payload,sig]=String(key||"").split(".");if(!payload||!sig)return null;const expected=crypto.createHmac("sha256",botToken).update(payload).digest("base64url");const a=Buffer.from(sig),b=Buffer.from(expected);if(a.length!==b.length||!crypto.timingSafeEqual(a,b))return null;try{return Buffer.from(payload,"base64url").toString()}catch{return null}};
    const pair=(a,b)=>a<b?[a,b]:[b,a];
    const action=String(body.admin_action||body.action||"");
    if(action.startsWith("verification_"))return res.status(403).json({code:"DATING_VERIFICATION_UNAVAILABLE",error:"Selfi yoki biometrik tasdiqlash bu versiyada mavjud emas."});
    if(action==="profile"){
      const p=body.profile;
      if(!p||typeof p!=="object"||Array.isArray(p))return res.status(400).json({error:"Profil ma’lumotlarini tekshiring."});
      // Never process or persist selfie, face template, or biometric claims.
      const biometric=["selfie","faceSelfie","selfie_data","face_template","face_descriptor","face_embedding","biometric_data","upload_consent"];
      if(biometric.some(key=>Object.hasOwn(body,key)||Object.hasOwn(p,key)))return res.status(400).json({code:"BIOMETRIC_NOT_ACCEPTED",error:"Bu versiyada faqat oddiy profil rasmi yuboriladi, selfi yubormang."});
      if(Object.hasOwn(body,"profile_data_consent")&&body.profile_data_consent!==true)return res.status(403).json({code:"PROFILE_CONSENT_REQUIRED",error:"Anketa ma’lumotlarini saqlashga rozilik kerak."});
    }

    if(req.siteNative){
      if(Object.hasOwn(body,"admin_action")||action.startsWith("admin_"))return res.status(403).json({error:"Tanishuv admin amali ruxsat etilmagan."});
      if(action==="profile"){
        const p=body.profile||{},old=(await db(`dating_profiles?telegram_id=eq.${enc(me)}&select=profile_for,owner_consent,age,birth_date`))[0];
        if(!old){
          const birth=String(p.birth_date||""),date=new Date(birth+"T00:00:00Z");
          if(!/^\d{4}-\d{2}-\d{2}$/.test(birth)||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==birth)return res.status(400).json({error:"Haqiqiy tug‘ilgan sanani kiriting."});
          const now=new Date(),age=now.getUTCFullYear()-date.getUTCFullYear()-(now.toISOString().slice(5,10)<birth.slice(5,10)?1:0);
          if(age<18||age>99||Number(p.age)!==age||p.profile_for!=="self"||p.owner_consent!==true)return res.status(403).json({error:"18 yoshdan katta shaxsning o‘z roziligi kerak."});
        }else if(!Number.isInteger(Number(old.age))||Number(old.age)<18||Number(old.age)>99)return res.status(403).json({error:"18+ profil kerak."});
      }else if(action!=="own_profile"){
        const p=(await db(`dating_profiles?telegram_id=eq.${enc(me)}&select=age,is_spam`))[0];
        if(!p||!Number.isInteger(Number(p.age))||Number(p.age)<18||Number(p.age)>99||p.is_spam)return res.status(403).json({error:"18+ faol profil kerak."});
      }
    }

    // ADMIN: faqat Telegram ID 8728511614 uchun server tomonda ruxsat.
    if(["admin_list","admin_hide","admin_spam","admin_delete","admin_premium_request","admin_premium_grant","admin_premium_revoke"].includes(action)){
      if(!admin)return res.status(403).json({error:"Bu amal faqat administrator uchun"});
      if(action==="admin_list"){
        const profiles=await db("dating_profiles?select=telegram_id,telegram_username,display_name,age,gender,city,bio,is_active,is_spam,is_premium,premium_requested,premium_until,created_at,last_seen&telegram_id=neq.8728511614&order=created_at.desc&limit=200");
        return res.status(200).json({success:true,profiles});
      }
      const target=String(body.target_id||"");
      if(!target||target===ADMIN_ID)return res.status(400).json({error:"Profil ID noto‘g‘ri yoki admin profilini o‘zgartirib bo‘lmaydi"});
      const exists=await db(`dating_profiles?telegram_id=eq.${enc(target)}&select=telegram_id,is_spam`);
      if(!exists.length)return res.status(404).json({error:"Profil topilmadi"});
      if(action==="admin_hide"){
        const hidden=!!body.hidden;
        await db(`dating_profiles?telegram_id=eq.${enc(target)}`,"PATCH",{is_active:!hidden},"return=minimal");
        return res.status(200).json({success:true,hidden:!hidden});
      }
      if(action==="admin_spam"){
        const isSpam=!!body.is_spam;
        await db(`dating_profiles?telegram_id=eq.${enc(target)}`,"PATCH",{is_spam:isSpam,is_active:isSpam?false:true},"return=minimal");
        return res.status(200).json({success:true,is_spam:isSpam});
      }
      if(action==="admin_premium_request"){
        await db(`dating_profiles?telegram_id=eq.${enc(target)}`,"PATCH",{premium_requested:true},"return=minimal");
        return res.status(200).json({success:true,premium_requested:true,message:"Premium taklifi qayd etildi"});
      }
      if(action==="admin_premium_grant"){
        const days=Math.max(1,Math.min(365,Number(body.days)||30));
        const until=new Date(Date.now()+days*86400000).toISOString();
        await db(`dating_profiles?telegram_id=eq.${enc(target)}`,"PATCH",{is_premium:true,premium_requested:false,premium_until:until},"return=minimal");
        return res.status(200).json({success:true,is_premium:true,premium_until:until});
      }
      if(action==="admin_premium_revoke"){
        await db(`dating_profiles?telegram_id=eq.${enc(target)}`,"PATCH",{is_premium:false,premium_requested:false,premium_until:null},"return=minimal");
        return res.status(200).json({success:true,is_premium:false});
      }
      if(action==="admin_delete"){
        // Bog‘liq like va match yozuvlarini avval olib tashlaymiz.
        const matchRows=await db(`dating_matches?or=(user_one.eq.${enc(target)},user_two.eq.${enc(target)})&select=id`);
        for(const m of matchRows) await db(`dating_messages?match_id=eq.${enc(m.id)}`,"DELETE");
        await db(`dating_matches?or=(user_one.eq.${enc(target)},user_two.eq.${enc(target)})`,"DELETE");
        await db(`dating_likes?or=(from_user.eq.${enc(target)},to_user.eq.${enc(target)})`,"DELETE");
        await db(`dating_profiles?telegram_id=eq.${enc(target)}`,"DELETE");
        return res.status(200).json({success:true,deleted:true});
      }
    }

    if(action==="heartbeat"){
      const now=new Date().toISOString();
      const rows=await db(`dating_profiles?telegram_id=eq.${enc(me)}&select=telegram_id`);
      if(rows.length) await db(`dating_profiles?telegram_id=eq.${enc(me)}`,"PATCH",{last_seen:now},"return=minimal");
      return res.status(200).json({success:true,last_seen:now});
    }

    if(action==="own_profile"){
      const rows=await db(`dating_profiles?telegram_id=eq.${enc(me)}&select=*`);
      const p=rows[0];if(!p)return res.json({success:true,profile:null,...unverified()});
      const safe=ownDatingDTO(p);
      return res.json({success:true,profile:safe,...unverified(),is_admin:admin,free_intro:!await datingPreferences.claimed(me)});
    }
    if(["preferences","bookmark","block","read_match","visibility","profile_extra"].includes(action)){
      const own=await db(`dating_profiles?telegram_id=eq.${enc(me)}&select=telegram_id,is_spam,is_active`);
      if(!own.length||own[0].is_spam)return res.status(403).json({error:"Faol profil kerak"});
      if(action==="visibility"){
        if(typeof body.visible!=="boolean")return res.status(400).json({error:"Noto‘g‘ri tanlov"});
        await db(`dating_profiles?telegram_id=eq.${enc(me)}`,"PATCH",{is_active:body.visible},"return=minimal");
        return res.json({success:true,visible:body.visible});
      }
      let prefs;
      if(action==="profile_extra"){
        if(!body.extra||typeof body.extra!=="object"||JSON.stringify(body.extra).length>4096)return res.status(400).json({error:"Anketa juda uzun"});
        prefs=await datingPreferences.change(me,p=>({...p,extra:normalizeDatingExtra(body.extra)}));
      }else if(action==="preferences"){
        if(body.patch||Object.hasOwn(body,"search")){
          const patch=body.patch||{};
          if(Object.keys(patch).some(k=>!Object.hasOwn(datingDefaults,k)))return res.status(400).json({error:"Noto‘g‘ri sozlama"});
          if(Object.hasOwn(body,"search")&&JSON.stringify(body.search).length>4096)return res.status(400).json({error:"Qidiruv juda uzun"});
          prefs=await datingPreferences.change(me,p=>({...p,settings:{...p.settings,...patch},...(Object.hasOwn(body,"search")?{search:body.search}:{})}));
        }else prefs=await datingPreferences.get(me);
      }else if(action==="read_match"){
        const m=String(body.match_id||"");
        if(!/^[a-zA-Z0-9_-]{1,80}$/.test(m))return res.status(400).json({error:"Suhbat topilmadi"});
        const rows=await db(`dating_matches?id=eq.${enc(m)}&select=id,user_one,user_two`),match=rows[0];
        if(!match||![String(match.user_one),String(match.user_two)].includes(me))return res.status(403).json({error:"Ruxsat yo‘q"});
        const last=String(body.last_id||"");
        if(!/^[a-zA-Z0-9_-]{1,80}$/.test(last)||last.startsWith("intro-"))return res.json({success:true});
        const visible=(await db(`dating_messages?id=eq.${enc(last)}&match_id=eq.${enc(m)}&select=id,timestamp`))[0];
        if(!visible||!Number.isFinite(Date.parse(visible.timestamp)))return res.status(403).json({error:"Xabar topilmadi"});
        const at=visible.timestamp;
        await datingPreferences.change(me,p=>({...p,read:Object.fromEntries(Object.entries({...p.read,[m]:Date.parse(p.read[m]||0)>Date.parse(at)?p.read[m]:at}).slice(-200))}));
        return res.json({success:true,at});
      }else{
        const target=readProfileKey(body.profile_key);
        if(!target||target===me||typeof body.active!=="boolean")return res.status(400).json({error:"Profil kaliti noto‘g‘ri"});
        const field=action==="bookmark"?"saved":"blocked";
        if(body.active){
          const rows=await db(`dating_profiles?telegram_id=eq.${enc(target)}&select=telegram_id`);
          if(!rows.length)return res.status(404).json({error:"Profil topilmadi"});
        }
        prefs=await datingPreferences.change(me,p=>({...p,[field]:body.active?[target,...p[field].filter(x=>x!==target)].slice(0,200):p[field].filter(x=>x!==target)}));
      }
      return res.json({success:true,settings:prefs.settings,saved:prefs.saved.map(makeProfileKey),blocked:prefs.blocked.map(makeProfileKey),search:prefs.search,extra:prefs.extra});
    }
    if(action==="profile"){
      const p=body.profile||{},name=String(p.display_name||"").trim(),age=Number(p.age),gender=String(p.gender||""),city=String(p.city||"").trim(),bio=String(p.bio||"").trim(),looking=String(p.looking_for||"any");
      if(!Number.isInteger(age)||age<18||age>99)return res.status(400).json({error:"Yosh 18 dan 99 gacha bo'lishi kerak"});
      if(name.length<2||name.length>40)return res.status(400).json({error:"Ism kamida 2 ta, ko‘pi bilan 40 ta belgi bo‘lishi kerak"});
      if(city.length<2||city.length>60)return res.status(400).json({error:"Davlat, viloyat va tuman/shaharni tanlang"});
      if(!["male","female"].includes(gender))return res.status(400).json({error:"Jinsni tanlang"});
      if(!["any","men","women"].includes(looking))return res.status(400).json({error:"Tanlov noto'g'ri"});
      if(bio.length>300)return res.status(400).json({error:"Tarjimai hol 300 belgidan oshmasligi kerak"});
      const oldProfile=await db(`dating_profiles?telegram_id=eq.${enc(me)}&select=is_spam,is_active,photo_url,gender,age,birth_date,profile_for,owner_consent`);
      if(req.siteNative&&!oldProfile.length){
        const birth=String(p.birth_date||""),date=new Date(birth+"T00:00:00Z");
        if(!/^\d{4}-\d{2}-\d{2}$/.test(birth)||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==birth)return res.status(400).json({error:"Haqiqiy tug‘ilgan sanani kiriting."});
        const now=new Date(),exactAge=now.getUTCFullYear()-date.getUTCFullYear()-(now.toISOString().slice(5,10)<birth.slice(5,10)?1:0);
        if(exactAge<18||exactAge>99||age!==exactAge||p.profile_for!=="self"||p.owner_consent!==true)return res.status(403).json({error:"18 yoshdan katta shaxsning o‘z roziligi kerak."});
        if(typeof p.photo_url!=="string"||!p.photo_url)return res.status(400).json({code:"PHOTO_REQUIRED",error:"Oddiy profil rasmini tanlang."});
        // Current enrollment does not request religious data. Do not collect
        // additional sensitive fields without a separate consent path.
        if(["religion","madhhab","prayer","hijab"].some(k=>p[k]!=null&&String(p[k]).trim()!==""))return res.status(400).json({code:"SENSITIVE_FIELDS_NOT_ACCEPTED",error:"Bu anketada diniy ma’lumotlar so‘ralmaydi."});
      }
      if(!oldProfile.length&&gender!=="male")return res.status(403).json({error:"Hozircha faqat erkaklar profil ochishi mumkin"});
      if(oldProfile[0]&&(oldProfile[0].gender!==gender||oldProfile[0].age!==age))return res.status(403).json({error:"Yosh va jinsni o‘zgartirish uchun adminga murojaat qiling"});
      if(oldProfile[0]?.is_spam)return res.status(403).json({error:"Profilingiz spam sababli bloklangan"});
      const profileRecord={telegram_id:me,telegram_username:String(user.username||""),display_name:name,age,gender,city,bio,looking_for:looking,is_active:oldProfile.length?oldProfile[0].is_active!==false:true,
        language:String(p.language||"uz").slice(0,8),marriage_timing:String(p.marriage_timing||"").slice(0,20),country:String(p.country||"").slice(0,80),region:String(p.region||"").slice(0,100),district:String(p.district||"").slice(0,100),family_status:String(p.family_status||"").slice(0,40),birthplace:String(p.birthplace||"").slice(0,100),birth_date:oldProfile[0]?.birth_date||p.birth_date||null,profile_for:oldProfile[0]?.profile_for||String(p.profile_for||"self"),owner_consent:oldProfile.length?oldProfile[0].owner_consent===true:p.owner_consent===true,
        photo_url:oldProfile[0]?.photo_url||"",
        height_cm:Number.isInteger(Number(p.height_cm))&&Number(p.height_cm)>=100&&Number(p.height_cm)<=230?Number(p.height_cm):null,
        weight_kg:Number.isInteger(Number(p.weight_kg))&&Number(p.weight_kg)>=30&&Number(p.weight_kg)<=250?Number(p.weight_kg):null,
        children_count:Number.isInteger(Number(p.children_count))?Math.max(0,Math.min(20,Number(p.children_count))):0,
        education:String(p.education||"").slice(0,60),occupation:String(p.occupation||"").slice(0,60),religion:String(p.religion||"").slice(0,40),madhhab:String(p.madhhab||"").slice(0,40),prayer:String(p.prayer||"").slice(0,40),hijab:String(p.hijab||"").slice(0,40),interests:String(p.interests||"").slice(0,1200)};
      if(!["self","relative"].includes(profileRecord.profile_for))return res.status(400).json({error:"Profil kim uchun ekanini tanlang"});
      if(profileRecord.profile_for==="relative"&&!profileRecord.owner_consent)return res.status(403).json({error:"Qarindoshingizning roziligi kerak"});
      if(!oldProfile.length&&profileRecord.birth_date){const birth=new Date(profileRecord.birth_date);const now=new Date(),date=Number.isFinite(birth.getTime())?birth.toISOString().slice(0,10):"";const exactAge=now.getUTCFullYear()-birth.getUTCFullYear()-(now.toISOString().slice(5,10)<date.slice(5,10)?1:0);if(Number.isNaN(birth.getTime())||exactAge<18||exactAge>99)return res.status(400).json({error:"Tug‘ilgan sana bo‘yicha yosh 18+ bo‘lishi kerak"});}
      if(Object.hasOwn(p,"photo_url")&&p.photo_url!==""){
        try{profileRecord.photo_url=await safeJpegData(p.photo_url,250000)}
        catch(error){
          if(error instanceof ImageRejected)return res.status(400).json({error:error.message});
          if(error instanceof ImageBusy)return res.status(503).json({error:error.message});
          throw error;
        }
      }
      let saved;
      if(!oldProfile.length){
        saved=await db("dating_profiles?on_conflict=telegram_id","POST",profileRecord,"resolution=ignore-duplicates,return=representation");
        if(!Array.isArray(saved)||!saved.length)return res.status(409).json({code:"PROFILE_SAVE_CONFLICT",error:"Profil saqlangani tasdiqlanmadi. Qayta tekshirib urinib ko‘ring."});
      }else{
        const {telegram_id,age:immutableAge,gender:immutableGender,birth_date,profile_for,owner_consent,is_active,...patch}=profileRecord;
        // Preserve admin visibility, consent and immutable identity fields.
        // A concurrent delete or block cannot recreate or reactivate a profile.
        if(!Object.hasOwn(p,"photo_url")||p.photo_url==="")delete patch.photo_url;
        const spam=oldProfile[0].is_spam==null?"is.null":"eq.false";
        saved=await db(`dating_profiles?telegram_id=eq.${enc(me)}&age=eq.${age}&gender=eq.${gender}&is_spam=${spam}`,"PATCH",patch,"return=representation");
        if(!Array.isArray(saved)||!saved.length)return res.status(409).json({code:"PROFILE_SAVE_CONFLICT",error:"Profil o‘zgardi. Qayta tekshirib urinib ko‘ring."});
      }
      if(String(saved[0]?.telegram_id)!==me)return res.status(502).json({code:"PROFILE_SAVE_UNCONFIRMED",error:"Profil saqlangani tasdiqlanmadi. Qayta urinib ko‘ring."});
      return res.status(200).json({success:true,profile:ownDatingDTO(saved[0]),...unverified()});
    }

    if(action==="discover"){
      const requestedGender=String(body.gender||"any"),city=String(body.city||"");
      const mineRows=await db(`dating_profiles?telegram_id=eq.${enc(me)}&select=telegram_id,gender,looking_for`),mine=mineRows[0];
      if(!mine)return res.status(400).json({error:"Avval profilingizni saqlang"});
      const params=new URLSearchParams({select:"telegram_id,display_name,age,gender,city,bio,looking_for,is_premium,premium_until,last_seen,photo_url,family_status,height_cm,weight_kg,children_count,education,occupation,religion,madhhab,prayer,hijab,interests,profile_for",is_active:"eq.true",is_spam:"eq.false",telegram_id:`neq.${me}`,limit:"100",order:"last_seen.desc.nullslast"});
      if(req.siteNative){const offset=Number(body.offset||0);if(!Number.isInteger(offset)||offset<0||offset>1000)return res.status(400).json({error:"Sahifa noto‘g‘ri"});params.set("limit","20");params.set("offset",String(offset));}
      if(requestedGender==="male"||requestedGender==="female")params.set("gender",`eq.${requestedGender}`);
      if(city){const safeCity=city.replace(/[,*()]/g,"");params.set("city",`ilike.*${safeCity}*`)}
      const preferences=await datingPreferences.get(me);
      if(body.saved_only===true){
        if(!preferences.saved.length)return res.json({success:true,count:0,profiles:[]});
        params.set("telegram_id","in.("+preferences.saved.map(id=>'"'+id+'"').join(",")+")");
      }
      const profiles=await db(`dating_profiles?${params.toString()}`);
      const matched=await db(`dating_matches?or=(user_one.eq.${enc(me)},user_two.eq.${enc(me)})&select=id,user_one,user_two&limit=200`);
      const matchBy=new Map(matched.filter(m=>[String(m.user_one),String(m.user_two)].includes(me)).map(m=>[String(m.user_one)===me?String(m.user_two):String(m.user_one),m.id]));
      // Raw images are not delivered to unmatched viewers, not merely blurred by CSS.
      const candidatePrefs=new Map();
      for(let i=0;i<profiles.length;i+=8){
        const records=await Promise.all(profiles.slice(i,i+8).map(async p=>[String(p.telegram_id),await datingPreferences.get(String(p.telegram_id))]));
        records.forEach(([id,prefs])=>candidatePrefs.set(id,prefs));
      }

      const compatible=profiles.filter(p=>{
        const seeks=p.looking_for==="any"||(p.looking_for==="men"&&mine.gender==="male")||(p.looking_for==="women"&&mine.gender==="female");
        const soughtByMe=mine.looking_for==="any"||(mine.looking_for==="men"&&p.gender==="male")||(mine.looking_for==="women"&&p.gender==="female");
        return String(p.telegram_id)!==me&&seeks&&soughtByMe&&!preferences.blocked.includes(String(p.telegram_id))&&!candidatePrefs.get(String(p.telegram_id))?.blocked.includes(me);
       }).map(p=>publicDatingDTO(p,{profileKey:makeProfileKey(p.telegram_id),matchedId:matchBy.get(String(p.telegram_id))??null,prefs:candidatePrefs.get(String(p.telegram_id)),adminId:ADMIN_ID}));
      return res.status(200).json({success:true,count:compatible.length,profiles:compatible,...(req.siteNative?{has_more:profiles.length===20&&Number(body.offset||0)<1000}: {})});
    }

    if(action==="intro"||action==="intro_list"||action==="intro_accept"){
      const own=(await db(`dating_profiles?telegram_id=eq.${enc(me)}&select=telegram_id,display_name,is_active,is_spam,is_premium,premium_until,gender,looking_for`))[0];
      if(!own||own.is_spam)return res.status(403).json({error:"Profil kerak"});
      if(action==="intro_list"){
        const prefs=await datingPreferences.get(me);
        const requests=Object.entries(prefs.intros).filter(([id,v])=>v?.status==="pending"&&!prefs.blocked.includes(id)).slice(0,100).map(([id,v])=>({profile_key:makeProfileKey(id),name:v.name,message:v.message,at:v.at}));
        return res.json({success:true,requests,free_intro:!await datingPreferences.claimed(me)});
      }
      const target=readProfileKey(body.profile_key);
      if(!target||target===me)return res.status(400).json({error:"Profil topilmadi"});
      const other=(await db(`dating_profiles?telegram_id=eq.${enc(target)}&is_active=eq.true&is_spam=eq.false&select=telegram_id,display_name,gender,looking_for`))[0];
      if(!other)return res.status(404).json({error:"Profil topilmadi"});
      const seeks=(a,b)=>a.looking_for==="any"||(a.looking_for==="men"&&b.gender==="male")||(a.looking_for==="women"&&b.gender==="female");
      if(action==="intro"&&(!own.is_active||!seeks(own,other)||!seeks(other,own)))return res.status(403).json({error:"Mos nomzod emas"});
      const [mine,peer]=await Promise.all([datingPreferences.get(me),datingPreferences.get(target)]);
      if(mine.blocked.includes(target)||peer.blocked.includes(me))return res.status(403).json({error:"Suhbatga ruxsat yo‘q"});
      const [first,second]=pair(me,target);
      if(action==="intro_accept"){
        const intro=mine.intros[target];if(!intro||intro.status!=="pending")return res.status(404).json({error:"So‘rov topilmadi"});
        if(body.accept!==true){await datingPreferences.change(me,p=>({...p,intros:{...p.intros,[target]:{...intro,status:"declined"}}}));return res.json({success:true,accepted:false})}
        await db("dating_likes?on_conflict=from_user,to_user","POST",{from_user:me,to_user:target},"resolution=ignore-duplicates,return=minimal");
        const rows=await db(`dating_matches?user_one=eq.${enc(first)}&user_two=eq.${enc(second)}&select=id`);
        if(!rows.length)return res.status(409).json({error:"Suhbat hali ochilmadi. Qayta urinib ko‘ring"});
        // Keep submitted introductory text in the request record; do not duplicate on retries.
        await datingPreferences.change(me,p=>({...p,intros:{...p.intros,[target]:{...intro,status:"accepted"}}}));
        return res.json({success:true,accepted:true,match_id:rows[0].id});
      }
      const message=String(body.message||"").trim();if(!message||message.length>500)return res.status(400).json({error:"1–500 belgili xabar yozing"});
      if(peer.intros[me])return res.json({success:true,already:true,free_intro:!await datingPreferences.claimed(me)});
      const premium=admin||own.is_premium===true&&(!own.premium_until||Date.parse(own.premium_until)>Date.now());
      if(!premium&&!await datingPreferences.claimFree(me,target))return res.status(403).json({error:"Birinchi bepul suhbat ishlatilgan. Yangi suhbat uchun Premium kerak."});
      await db("dating_likes?on_conflict=from_user,to_user","POST",{from_user:me,to_user:target},"resolution=ignore-duplicates,return=minimal");
      await datingPreferences.change(target,p=>{if(p.intros[me])return p;if(Object.keys(p.intros).length>=200)throw Error("So‘rovlar qutisi to‘la");return {...p,intros:{...p.intros,[me]:{status:"pending",name:own.display_name,message,at:new Date().toISOString()}}}});
      return res.json({success:true,free_intro:!await datingPreferences.claimed(me)});
    }

    if(action==="like"){
      const target=readProfileKey(body.profile_key);
      if(!target||target===me)return res.status(400).json({error:"Profil kaliti noto'g'ri"});
      const targetRows=await db(`dating_profiles?telegram_id=eq.${enc(target)}&is_active=eq.true&is_spam=eq.false&select=telegram_id`);
      if(!targetRows.length)return res.status(404).json({error:"Profil topilmadi"});
      const [ownPrefs,targetPrefs]=await Promise.all([datingPreferences.get(me),datingPreferences.get(target)]);
      if(ownPrefs.blocked.includes(target)||targetPrefs.blocked.includes(me))return res.status(403).json({error:"Suhbatga ruxsat yo‘q"});
      await db("dating_likes?on_conflict=from_user,to_user","POST",{from_user:me,to_user:target},"resolution=ignore-duplicates,return=minimal");
      const [first,second]=pair(me,target),matches=await db(`dating_matches?user_one=eq.${enc(first)}&user_two=eq.${enc(second)}&select=id,user_one,user_two`);
      return res.status(200).json({success:true,matched:matches.length>0,match:matches[0]?{id:matches[0].id}:null,message:matches.length?"Tabriklaymiz! Sizda Match bor!":"Like yuborildi"});
    }

    if(action==="matches"){
      const rows=(await db(`dating_matches?or=(user_one.eq.${enc(me)},user_two.eq.${enc(me)})&select=id,user_one,user_two&limit=100`)).filter(m=>[String(m.user_one),String(m.user_two)].includes(me));
      if(!rows.length)return res.status(200).json({success:true,matches:[]});
      const ids=[...new Set(rows.map(m=>String(m.user_one)===me?String(m.user_two):String(m.user_one)))];
      const inList="("+ids.map(id=>`"${id.replace(/"/g,"")}"`).join(",")+")";
      const profiles=await db(`dating_profiles?telegram_id=in.${enc(inList)}&select=telegram_id,display_name,age,gender,city,bio,last_seen`),byId=new Map(profiles.map(p=>[String(p.telegram_id),p]));
      const prefs=await datingPreferences.get(me);
      const otherPrefs=new Map(await Promise.all(ids.map(async id=>[id,await datingPreferences.get(id)])));
      const messages=await db(`dating_messages?match_id=in.${enc("("+rows.map(m=>'"'+String(m.id).replace(/"/g,"")+'"').join(",")+")")}&select=match_id,sender_id,timestamp&order=timestamp.desc&limit=300`);
      const latest=new Map();for(const m of messages)if(!latest.has(String(m.match_id)))latest.set(String(m.match_id),m);
      const matches=rows.filter(m=>{const other=String(m.user_one)===me?String(m.user_two):String(m.user_one);return !prefs.blocked.includes(other)&&!otherPrefs.get(other)?.blocked.includes(me)}).map(m=>{const otherId=String(m.user_one)===me?String(m.user_two):String(m.user_one);const profile=byId.get(otherId);const last=latest.get(String(m.id));return{id:m.id,last_at:last?.timestamp||null,unread:!!last&&String(last.sender_id)!==me&&Date.parse(last.timestamp)>Date.parse(prefs.read[String(m.id)]||"1970-01-01"),other_profile:profile?{display_name:profile.display_name,age:profile.age,gender:profile.gender,city:profile.city,bio:profile.bio,profile_key:makeProfileKey(otherId),is_online:otherPrefs.get(otherId)?.settings.showOnline!==false&&!!profile.last_seen&&(Date.now()-new Date(profile.last_seen).getTime()<90000),last_seen:otherPrefs.get(otherId)?.settings.showLastSeen!==false?profile.last_seen||null:null}:null}}).filter(m=>m.other_profile);
      return res.status(200).json({success:true,matches});
    }

    if(action==="chat"){
      const matchId=String(body.match_id||""),message=String(body.message||"").trim();
      if(!matchId)return res.status(400).json({error:"Match ID kerak"});
      if(message.length>2000)return res.status(400).json({error:"Xabar juda uzun"});
      const rows=await db(`dating_matches?id=eq.${enc(matchId)}&select=id,user_one,user_two`),match=rows[0];
      if(!match||(String(match.user_one)!==me&&String(match.user_two)!==me))return res.status(403).json({error:"Bu suhbatga ruxsatingiz yo'q"});
      const other=String(match.user_one)===me?String(match.user_two):String(match.user_one);
      const [ownPrefs,otherPrefs]=await Promise.all([datingPreferences.get(me),datingPreferences.get(other)]);
      if(ownPrefs.blocked.includes(other)||otherPrefs.blocked.includes(me))return res.status(403).json({error:"Suhbatga ruxsat yo‘q"});
      if(message){
        await db("dating_messages","POST",{match_id:matchId,sender_id:me,receiver_id:other,message});
        // Telegram bot notification: recipient must have opened the bot with /start.
        try {
          const senderRows=await db(`dating_profiles?telegram_id=eq.${enc(me)}&select=display_name`);
          const senderName=senderRows[0]?.display_name||"Yangi xabar";
          if(otherPrefs.settings.notifyMessages&&/^\d+$/.test(other))await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`,{
            method:"POST",headers:{"Content-Type":"application/json"},
            body:JSON.stringify({chat_id:other,text:`💬 ${senderName} sizga yangi xabar yubordi. VibeGo ichida ko‘ring.`})
          });
        } catch(notifyError) { console.error("Telegram notification failed",notifyError?.name||"Error"); }
      }
      const rowsMessages=await db(`dating_messages?match_id=eq.${enc(matchId)}&select=id,sender_id,message,timestamp&order=timestamp.asc&limit=100`);
      const messages=rowsMessages.map(m=>({id:m.id,is_mine:String(m.sender_id)===me,message:m.message,timestamp:m.timestamp}));
      for(const [intro,isMine] of [[ownPrefs.intros[other],false],[otherPrefs.intros[me],true]])if(intro?.status==="accepted")messages.push({id:"intro-"+(isMine?"mine":"peer"),is_mine:isMine,message:intro.message,timestamp:intro.at});
      messages.sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
      return res.status(200).json({success:true,messages});
    }
    return res.status(400).json({error:"Tanishuv amali topilmadi"});
  } catch(error) {
    console.error("Dating API failure",error?.name||"Error");
    return res.status(500).json({error:"Tanishuv serverida xato"});
  }
}
