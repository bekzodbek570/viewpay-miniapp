import crypto from "crypto";
function validateTelegram(initData, botToken) {
  if (!initData || !botToken) return null;
  const params = new URLSearchParams(initData), hash = params.get("hash");
  if (!hash) return null; params.delete("hash");
  const check = [...params.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${k}=${v}`).join("\n");
  const secret=crypto.createHmac("sha256","WebAppData").update(botToken).digest();
  const expected=crypto.createHmac("sha256",secret).update(check).digest("hex");
  const a=Buffer.from(expected,"hex"),b=Buffer.from(hash,"hex");
  if(a.length!==b.length||!crypto.timingSafeEqual(a,b))return null;
  const authDate=Number(params.get("auth_date")||0),now=Date.now()/1000;
  if(!authDate||now-authDate>86400||authDate>now+60)return null;
  try{const user=JSON.parse(params.get("user")||"null");return user?.id?user:null}catch{return null}
}
export default async function handler(req,res){
 res.setHeader("Cache-Control","no-store");
 if(req.method!=="POST")return res.status(405).json({error:"POST kerak"});
 try{
  const body=typeof req.body==="string"?JSON.parse(req.body||"{}"):req.body||{};
  const token=process.env.TELEGRAM_BOT_TOKEN,url=process.env.SUPABASE_URL,key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!token||!url||!key)return res.status(500).json({error:"Server sozlamalari yetishmaydi"});
  const user=validateTelegram(body.initData,token);if(!user)return res.status(401).json({error:"Telegram tekshiruvi xato. Mini App'ni qayta oching."});
  const me=String(user.id),root=url.replace(/\/$/,"")+"/rest/v1";
  const headers={apikey:key,Authorization:`Bearer ${key}`,"Content-Type":"application/json"};
  async function db(path,method="GET",data,prefer="return=representation"){
   const r=await fetch(`${root}/${path}`,{method,headers:{...headers,...(prefer?{Prefer:prefer}:{})},...(data!==undefined?{body:JSON.stringify(data)}:{})});
   const raw=await r.text();if(!r.ok){console.error("Vibe Chat DB error:",r.status,raw);throw new Error(`Ma'lumotlar bazasi xatosi (${r.status})`)}return raw?JSON.parse(raw):[];
  }
  const enc=x=>encodeURIComponent(String(x));
  const username=String(user.username||"").replace(/^@/,"").toLowerCase();
  await db("vibe_users?on_conflict=telegram_id","POST",[{telegram_id:me,username:username||null,display_name:String([user.first_name,user.last_name].filter(Boolean).join(" ")||username||"Vibe foydalanuvchisi").slice(0,80),updated_at:new Date().toISOString()}],"resolution=merge-duplicates,return=minimal");
  const action=String(body.action||"");
  if(action==="me"){const rows=await db(`vibe_users?telegram_id=eq.${enc(me)}&select=telegram_id,username,display_name`);return res.status(200).json({success:true,me:rows[0]||null})}
  if(action==="search"){
   const q=String(body.username||"").replace(/^@/,"").trim().toLowerCase();if(q.length<3)return res.status(400).json({error:"Kamida 3 ta belgi kiriting"});
   const rows=await db(`vibe_users?username=ilike.${enc(q)}&telegram_id=neq.${enc(me)}&select=telegram_id,username,display_name&limit=10`);return res.status(200).json({success:true,users:rows});
  }
  if(action==="start"){
   const target=String(body.target_id||"");if(!target||target===me)return res.status(400).json({error:"Foydalanuvchi noto'g'ri"});
   const found=await db(`vibe_users?telegram_id=eq.${enc(target)}&select=telegram_id`);if(!found.length)return res.status(404).json({error:"Foydalanuvchi topilmadi. U Vibe.uz'ni kamida bir marta ochgan bo'lishi kerak."});
   const mine=await db(`vibe_members?user_id=eq.${enc(me)}&select=conversation_id`),theirs=await db(`vibe_members?user_id=eq.${enc(target)}&select=conversation_id`),theirIds=new Set(theirs.map(x=>x.conversation_id));let conversationId=mine.find(x=>theirIds.has(x.conversation_id))?.conversation_id;
   if(!conversationId){const created=await db("vibe_conversations","POST",[{kind:"direct",created_by:me}]);conversationId=created[0]?.id;if(!conversationId)throw new Error("Suhbat yaratilmadi");await db("vibe_members","POST",[{conversation_id:conversationId,user_id:me},{conversation_id:conversationId,user_id:target}]);}
   return res.status(200).json({success:true,conversation_id:conversationId});
  }
  if(action==="list"){
   const memberships=await db(`vibe_members?user_id=eq.${enc(me)}&select=conversation_id`),ids=memberships.map(x=>x.conversation_id);if(!ids.length)return res.status(200).json({success:true,chats:[]});
   const inList=`(${ids.map(x=>`"${String(x).replace(/"/g,"")}"`).join(",")})`,members=await db(`vibe_members?conversation_id=in.${enc(inList)}&user_id=neq.${enc(me)}&select=conversation_id,user_id`),otherIds=[...new Set(members.map(x=>x.user_id))];
   const users=otherIds.length?await db(`vibe_users?telegram_id=in.${enc("("+otherIds.join(",")+")")}&select=telegram_id,username,display_name`):[],messages=await db(`vibe_messages?conversation_id=in.${enc(inList)}&select=conversation_id,body,created_at,sender_id&order=created_at.desc&limit=100`);
   const chats=ids.map(id=>{const member=members.find(x=>x.conversation_id===id),person=users.find(x=>x.telegram_id===member?.user_id),last=messages.find(x=>x.conversation_id===id);return{conversation_id:id,person:person||null,last_message:last||null}});chats.sort((a,b)=>(b.last_message?.created_at||"").localeCompare(a.last_message?.created_at||""));return res.status(200).json({success:true,chats});
  }
  if(action==="messages"){
   const id=String(body.conversation_id||""),membership=await db(`vibe_members?conversation_id=eq.${enc(id)}&user_id=eq.${enc(me)}&select=user_id`);if(!membership.length)return res.status(403).json({error:"Bu suhbatga ruxsatingiz yo'q"});
   const rows=await db(`vibe_messages?conversation_id=eq.${enc(id)}&select=id,sender_id,body,created_at&order=created_at.asc&limit=100`);return res.status(200).json({success:true,messages:rows});
  }
  if(action==="send"){
   const id=String(body.conversation_id||""),message=String(body.message||"").trim();if(!message||message.length>4000)return res.status(400).json({error:"Xabar 1–4000 belgi bo'lishi kerak"});
   const membership=await db(`vibe_members?conversation_id=eq.${enc(id)}&user_id=eq.${enc(me)}&select=user_id`);if(!membership.length)return res.status(403).json({error:"Bu suhbatga ruxsatingiz yo'q"});
   const saved=await db("vibe_messages","POST",[{conversation_id:id,sender_id:me,body:message}]);return res.status(200).json({success:true,message:saved[0]||null});
  }
  // Call signaling. Telegram identity is always taken from validated initData, never from client fields.
  if(action.startsWith("call_")){
   const callId=String(body.call_id||"");
   if(action==="call_create"){
    const target=String(body.target_id||""),type=body.call_type==="video"?"video":"audio";if(!/^\d{5,15}$/.test(target)||target===me)return res.status(400).json({error:"Qabul qiluvchi ID noto'g'ri"});
    const exists=await db(`vibe_users?telegram_id=eq.${enc(target)}&select=telegram_id`);if(!exists.length)return res.status(404).json({error:"Bu foydalanuvchi Vibe’ni hali ochmagan"});
    const active=await db(`vibe_calls?or=(and(caller_id.eq.${enc(me)},status.in.(ringing,accepted)),and(callee_id.eq.${enc(me)},status.in.(ringing,accepted)))&select=id&limit=1`);if(active.length)return res.status(409).json({error:"Sizda boshqa faol qo‘ng‘iroq bor"});
    const rows=await db("vibe_calls","POST",[{caller_id:me,callee_id:target,call_type:type,status:"ringing",ice_candidates:[]}]);
    const call=rows[0];
    const subscribers=await db(`vibe_bot_users?telegram_id=eq.${enc(target)}&select=chat_id`);
    if(!subscribers.length){await db(`vibe_calls?id=eq.${enc(call.id)}`,"PATCH",{status:"ended",updated_at:new Date().toISOString()});return res.status(409).json({error:"Bu foydalanuvchi @ViewPayUzBot botini hali /start qilmagan"});}
    const webUrl=process.env.VIBE_WEBAPP_URL||(process.env.RAILWAY_PUBLIC_DOMAIN?`https://${process.env.RAILWAY_PUBLIC_DOMAIN}`:null);
    if(!webUrl){await db(`vibe_calls?id=eq.${enc(call.id)}`,"PATCH",{status:"ended",updated_at:new Date().toISOString()});return res.status(500).json({error:"VIBE_WEBAPP_URL serverda sozlanmagan"});}
    const callerRows=await db(`vibe_users?telegram_id=eq.${enc(me)}&select=display_name`);
    const callerName=callerRows[0]?.display_name||"Vibe foydalanuvchisi";
    const tgSend=await fetch(`https://api.telegram.org/bot${token}/sendMessage`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:subscribers[0].chat_id,text:`📞 ${callerName} sizga Vibe’da ${type==="video"?"video":"ovozli"} qo‘ng‘iroq qilyapti.\n\nQo‘ng‘iroqqa ulanish uchun Vibe’ni oching:`,reply_markup:{inline_keyboard:[[{text:"📲 Vibe’da qabul qilish",web_app:{url:webUrl}}],[{text:"❌ Rad etish",callback_data:`vibe_reject:${call.id}`}]]}})});
    const tgResult=await tgSend.json();
    if(!tgResult.ok){await db(`vibe_calls?id=eq.${enc(call.id)}`,"PATCH",{status:"ended",updated_at:new Date().toISOString()});return res.status(409).json({error:"Telegram xabar yubormadi. Qabul qiluvchi botni /start qilganini tekshiring."});}
    return res.status(200).json({success:true,call});
   }
   if(action==="call_incoming"){
    const rows=await db(`vibe_calls?callee_id=eq.${enc(me)}&status=eq.ringing&select=*&order=created_at.desc&limit=1`);return res.status(200).json({success:true,call:rows[0]||null});
   }
   if(!callId)return res.status(400).json({error:"Qo‘ng‘iroq ID kerak"});
   const rows=await db(`vibe_calls?id=eq.${enc(callId)}&select=*`),call=rows[0];if(!call)return res.status(404).json({error:"Qo‘ng‘iroq topilmadi"});if(call.caller_id!==me&&call.callee_id!==me)return res.status(403).json({error:"Bu qo‘ng‘iroqqa ruxsat yo‘q"});
   if(action==="call_state")return res.status(200).json({success:true,call});
   if(action==="call_offer"){
    if(call.caller_id!==me)return res.status(403).json({error:"Faqat qo‘ng‘iroq qiluvchi taklif yuboradi"});await db(`vibe_calls?id=eq.${enc(callId)}`,"PATCH",{offer:body.offer,updated_at:new Date().toISOString()});return res.status(200).json({success:true});
   }
   if(action==="call_accept"){
    if(call.callee_id!==me||call.status!=="ringing")return res.status(409).json({error:"Qo‘ng‘iroqni qabul qilib bo‘lmaydi"});await db(`vibe_calls?id=eq.${enc(callId)}`,"PATCH",{status:"accepted",updated_at:new Date().toISOString()});return res.status(200).json({success:true});
   }
   if(action==="call_answer"){
    if(call.callee_id!==me)return res.status(403).json({error:"Faqat qabul qiluvchi javob beradi"});await db(`vibe_calls?id=eq.${enc(callId)}`,"PATCH",{answer:body.answer,status:"accepted",updated_at:new Date().toISOString()});return res.status(200).json({success:true});
   }
   if(action==="call_ice"){
    const candidate=body.candidate;if(!candidate||typeof candidate!=="object")return res.status(400).json({error:"ICE candidate noto‘g‘ri"});const current=Array.isArray(call.ice_candidates)?call.ice_candidates:[];if(current.length<80)current.push({from:me,candidate});await db(`vibe_calls?id=eq.${enc(callId)}`,"PATCH",{ice_candidates:current,updated_at:new Date().toISOString()});return res.status(200).json({success:true});
   }
   if(action==="call_end"){
    const status=body.status==="rejected"?"rejected":"ended";await db(`vibe_calls?id=eq.${enc(callId)}`,"PATCH",{status,updated_at:new Date().toISOString()});return res.status(200).json({success:true});
   }
  }
  return res.status(400).json({error:"Noma'lum amal"});
 }catch(e){console.error("Vibe Chat:",e);return res.status(500).json({error:e.message||"Server xatosi"})}
}
