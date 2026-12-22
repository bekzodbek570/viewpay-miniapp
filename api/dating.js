import crypto from "crypto";

const ADMIN_ID = "8728511614";
export function datingRestBase(value){
  const raw=String(value||'').trim();
  if(!raw)return null;
  try{
    const url=new URL(raw);
    if(!['https:','http:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)return null;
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
    const user=String(req.vibeAdminAppUser?.id)===ADMIN_ID?req.vibeAdminAppUser:validateTelegram(body.initData,botToken);
    if(!user?.id) return res.status(401).json({error:"Telegram tekshiruvi xato. Mini App'ni qayta oching."});
    const me=String(user.id), admin=me===ADMIN_ID;
    const headers={apikey:serviceKey,Authorization:`Bearer ${serviceKey}`,"Content-Type":"application/json"};
    async function db(path,method="GET",record,prefer){
      const response=await fetch(`${base}/${path}`,{method,headers:{...headers,...(prefer?{Prefer:prefer}:{})},...(record!==undefined?{body:JSON.stringify(record)}:{})});
      const raw=await response.text();
      if(!response.ok){
        console.error("Supabase:",response.status,raw);
        let detail="";
        try{const parsed=JSON.parse(raw);detail=String(parsed.message||parsed.details||parsed.hint||"").slice(0,240)}catch{}
        throw new Error(detail?`Ma’lumotlar bazasi xatosi (${response.status}): ${detail}`:`Ma'lumotlar bazasi xatosi: ${response.status}`);
      }
      if(!raw)return []; try{return JSON.parse(raw)}catch{return []}
    }
    const enc=v=>encodeURIComponent(String(v));
    const makeProfileKey=id=>{const payload=Buffer.from(String(id)).toString("base64url");const sig=crypto.createHmac("sha256",botToken).update(payload).digest("base64url");return payload+"."+sig};
    const readProfileKey=key=>{const [payload,sig]=String(key||"").split(".");if(!payload||!sig)return null;const expected=crypto.createHmac("sha256",botToken).update(payload).digest("base64url");const a=Buffer.from(sig),b=Buffer.from(expected);if(a.length!==b.length||!crypto.timingSafeEqual(a,b))return null;try{return Buffer.from(payload,"base64url").toString()}catch{return null}};
    const pair=(a,b)=>a<b?[a,b]:[b,a];
    const action=String(body.admin_action||body.action||"");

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

    if(action==="profile"){
      const p=body.profile||{},name=String(p.display_name||"").trim(),age=Number(p.age),gender=String(p.gender||""),city=String(p.city||"").trim(),bio=String(p.bio||"").trim(),looking=String(p.looking_for||"any");
      if(!Number.isInteger(age)||age<18||age>99)return res.status(400).json({error:"Yosh 18 dan 99 gacha bo'lishi kerak"});
      if(name.length<2||name.length>40)return res.status(400).json({error:"Ism kamida 2 ta, ko‘pi bilan 40 ta belgi bo‘lishi kerak"});
      if(city.length<2||city.length>60)return res.status(400).json({error:"Davlat, viloyat va tuman/shaharni tanlang"});
      if(gender!=="male")return res.status(403).json({error:"Hozircha faqat erkaklar profil ochishi mumkin"});
      if(!["any","men","women"].includes(looking))return res.status(400).json({error:"Tanlov noto'g'ri"});
      if(bio.length>300)return res.status(400).json({error:"Tarjimai hol 300 belgidan oshmasligi kerak"});
      const oldProfile=await db(`dating_profiles?telegram_id=eq.${enc(me)}&select=is_spam`);
      if(oldProfile[0]?.is_spam)return res.status(403).json({error:"Profilingiz spam sababli bloklangan"});
      const profileRecord={telegram_id:me,telegram_username:String(user.username||""),display_name:name,age,gender,city,bio,looking_for:looking,is_active:true,
        language:String(p.language||"uz").slice(0,8),marriage_timing:String(p.marriage_timing||"").slice(0,20),country:String(p.country||"").slice(0,80),region:String(p.region||"").slice(0,100),district:String(p.district||"").slice(0,100),family_status:String(p.family_status||"").slice(0,40),birthplace:String(p.birthplace||"").slice(0,100),birth_date:p.birth_date||null,profile_for:String(p.profile_for||"self"),owner_consent:p.owner_consent===true,
        photo_url:String(p.photo_url||"").startsWith("https://")?String(p.photo_url).slice(0,1000):"",
        height_cm:Number.isInteger(Number(p.height_cm))&&Number(p.height_cm)>=100&&Number(p.height_cm)<=230?Number(p.height_cm):null,
        weight_kg:Number.isInteger(Number(p.weight_kg))&&Number(p.weight_kg)>=30&&Number(p.weight_kg)<=250?Number(p.weight_kg):null,
        children_count:Number.isInteger(Number(p.children_count))?Math.max(0,Math.min(20,Number(p.children_count))):0,
        education:String(p.education||"").slice(0,60),occupation:String(p.occupation||"").slice(0,60),religion:String(p.religion||"").slice(0,40),madhhab:String(p.madhhab||"").slice(0,40),prayer:String(p.prayer||"").slice(0,40),hijab:String(p.hijab||"").slice(0,40),interests:String(p.interests||"").slice(0,1200)};
      if(!["self","relative"].includes(profileRecord.profile_for))return res.status(400).json({error:"Profil kim uchun ekanini tanlang"});
      if(profileRecord.profile_for==="relative"&&!profileRecord.owner_consent)return res.status(403).json({error:"Qarindoshingizning roziligi kerak"});
      if(profileRecord.birth_date){const birth=new Date(profileRecord.birth_date);const exactAge=Math.floor((Date.now()-birth.getTime())/31557600000);if(Number.isNaN(birth.getTime())||exactAge<18||exactAge>99)return res.status(400).json({error:"Tug‘ilgan sana bo‘yicha yosh 18+ bo‘lishi kerak"});}
      const saved=await db("dating_profiles?on_conflict=telegram_id","POST",profileRecord,"resolution=merge-duplicates,return=representation");
      return res.status(200).json({success:true,profile:saved[0]||null});
    }

    if(action==="discover"){
      const requestedGender=String(body.gender||"any"),city=String(body.city||"");
      const mineRows=await db(`dating_profiles?telegram_id=eq.${enc(me)}&select=telegram_id,gender,looking_for`),mine=mineRows[0];
      if(!mine)return res.status(400).json({error:"Avval profilingizni saqlang"});
      const params=new URLSearchParams({select:"telegram_id,display_name,age,gender,city,bio,looking_for,is_premium,last_seen,photo_url,family_status,height_cm,weight_kg,children_count,education,occupation,religion,madhhab,prayer,hijab,interests,profile_for",is_active:"eq.true",is_spam:"eq.false",telegram_id:`neq.${me}`,limit:"100"});
      if(requestedGender==="male"||requestedGender==="female")params.set("gender",`eq.${requestedGender}`);
      if(city){const safeCity=city.replace(/[,*()]/g,"");params.set("city",`ilike.*${safeCity}*`)}
      const profiles=await db(`dating_profiles?${params.toString()}`);
      const compatible=profiles.filter(p=>{
        const seeks=p.looking_for==="any"||(p.looking_for==="men"&&mine.gender==="male")||(p.looking_for==="women"&&mine.gender==="female");
        const soughtByMe=mine.looking_for==="any"||(mine.looking_for==="men"&&p.gender==="male")||(mine.looking_for==="women"&&p.gender==="female");
        return seeks&&soughtByMe;
      }).map(p=>({profile_key:makeProfileKey(p.telegram_id),display_name:p.display_name,age:p.age,gender:p.gender,city:p.city,bio:p.bio,photo_url:p.photo_url||"",family_status:p.family_status,height_cm:p.height_cm,weight_kg:p.weight_kg,children_count:p.children_count,education:p.education,occupation:p.occupation,religion:p.religion,madhhab:p.madhhab,prayer:p.prayer,hijab:p.hijab,interests:p.interests,profile_for:p.profile_for,is_admin:String(p.telegram_id)===ADMIN_ID,is_premium:String(p.telegram_id)===ADMIN_ID||!!p.is_premium,is_online:!!p.last_seen&&(Date.now()-new Date(p.last_seen).getTime()<90000),last_seen:p.last_seen||null}));
      return res.status(200).json({success:true,count:compatible.length,profiles:compatible.slice(0,30)});
    }

    if(action==="like"){
      const target=readProfileKey(body.profile_key);
      if(!target||target===me)return res.status(400).json({error:"Profil kaliti noto'g'ri"});
      const targetRows=await db(`dating_profiles?telegram_id=eq.${enc(target)}&is_active=eq.true&is_spam=eq.false&select=telegram_id`);
      if(!targetRows.length)return res.status(404).json({error:"Profil topilmadi"});
      await db("dating_likes?on_conflict=from_user,to_user","POST",{from_user:me,to_user:target},"resolution=ignore-duplicates,return=minimal");
      const [first,second]=pair(me,target),matches=await db(`dating_matches?user_one=eq.${enc(first)}&user_two=eq.${enc(second)}&select=id,user_one,user_two`);
      return res.status(200).json({success:true,matched:matches.length>0,match:matches[0]||null,message:matches.length?"Tabriklaymiz! Sizda Match bor!":"Like yuborildi"});
    }

    if(action==="matches"){
      const rows=await db(`dating_matches?or=(user_one.eq.${enc(me)},user_two.eq.${enc(me)})&select=id,user_one,user_two&limit=100`);
      if(!rows.length)return res.status(200).json({success:true,matches:[]});
      const ids=[...new Set(rows.map(m=>String(m.user_one)===me?String(m.user_two):String(m.user_one)))];
      const inList="("+ids.map(id=>`"${id.replace(/"/g,"")}"`).join(",")+")";
      const profiles=await db(`dating_profiles?telegram_id=in.${enc(inList)}&select=telegram_id,display_name,age,gender,city,bio,last_seen`),byId=new Map(profiles.map(p=>[String(p.telegram_id),p]));
      const matches=rows.map(m=>{const otherId=String(m.user_one)===me?String(m.user_two):String(m.user_one);const profile=byId.get(otherId);return{id:m.id,other_profile:profile?{display_name:profile.display_name,age:profile.age,gender:profile.gender,city:profile.city,bio:profile.bio,is_online:!!profile.last_seen&&(Date.now()-new Date(profile.last_seen).getTime()<90000),last_seen:profile.last_seen||null}:null}}).filter(m=>m.other_profile);
      return res.status(200).json({success:true,matches});
    }

    if(action==="chat"){
      const matchId=String(body.match_id||""),message=String(body.message||"").trim();
      if(!matchId)return res.status(400).json({error:"Match ID kerak"});
      if(message.length>2000)return res.status(400).json({error:"Xabar juda uzun"});
      const rows=await db(`dating_matches?id=eq.${enc(matchId)}&select=id,user_one,user_two`),match=rows[0];
      if(!match||(String(match.user_one)!==me&&String(match.user_two)!==me))return res.status(403).json({error:"Bu suhbatga ruxsatingiz yo'q"});
      const other=String(match.user_one)===me?String(match.user_two):String(match.user_one);
      if(message){
        await db("dating_messages","POST",{match_id:matchId,sender_id:me,receiver_id:other,message});
        // Telegram bot notification: recipient must have opened the bot with /start.
        try {
          const senderRows=await db(`dating_profiles?telegram_id=eq.${enc(me)}&select=display_name`);
          const senderName=senderRows[0]?.display_name||"Yangi xabar";
          const safeText=message.length>500?message.slice(0,500)+"…":message;
          await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`,{
            method:"POST",headers:{"Content-Type":"application/json"},
            body:JSON.stringify({chat_id:other,text:`💬 ${senderName} sizga yangi xabar yubordi:\n\n${safeText}`})
          });
        } catch(notifyError) { console.error("Telegram notification failed:",notifyError); }
      }
      const rowsMessages=await db(`dating_messages?match_id=eq.${enc(matchId)}&select=id,sender_id,message,timestamp&order=timestamp.asc&limit=100`);
      const messages=rowsMessages.map(m=>({id:m.id,is_mine:String(m.sender_id)===me,message:m.message,timestamp:m.timestamp}));
      return res.status(200).json({success:true,messages});
    }
    return res.status(400).json({error:"Tanishuv amali topilmadi"});
  } catch(error) {
    console.error("Dating API:",error);
    return res.status(500).json({error:error.message||"Tanishuv serverida xato"});
  }
}
