import crypto from "crypto";

export default async function telegramWebhook(req,res){
  try{
    const secret=process.env.TELEGRAM_WEBHOOK_SECRET;
    const supplied=req.get("x-telegram-bot-api-secret-token")||"";
    if(!secret||supplied.length!==secret.length||!crypto.timingSafeEqual(Buffer.from(supplied),Buffer.from(secret)))return res.status(401).send("Unauthorized");
    const token=process.env.TELEGRAM_BOT_TOKEN,url=process.env.SUPABASE_URL,key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;
    if(!token||!url||!key)return res.status(500).send("Server configuration missing");
    const root=url.replace(/\/$/,"")+"/rest/v1";
    const headers={apikey:key,Authorization:`Bearer ${key}`,"Content-Type":"application/json"};
    async function db(path,method="GET",data,prefer="return=representation"){
      const r=await fetch(`${root}/${path}`,{method,headers:{...headers,...(prefer?{Prefer:prefer}:{})},...(data!==undefined?{body:JSON.stringify(data)}:{})});
      const raw=await r.text();if(!r.ok)throw new Error(`Supabase ${r.status}: ${raw}`);return raw?JSON.parse(raw):[];
    }
    const enc=x=>encodeURIComponent(String(x));
    const send=async(method,payload)=>{const r=await fetch(`https://api.telegram.org/bot${token}/${method}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});return r.json()};
    const update=req.body||{};
    if(update.message){
      const m=update.message,chat=m.chat,user=m.from;
      if(chat?.type!=="private"||!user?.id)return res.status(200).send("ok");
      const cmd=String(m.text||"").split(/\s+/)[0].toLowerCase();
      if(cmd==="/start"){
        await db("vibe_bot_users?on_conflict=telegram_id","POST",[{telegram_id:String(user.id),chat_id:String(chat.id),username:user.username||null,created_at:new Date().toISOString()}],"resolution=merge-duplicates,return=minimal");
        await send("sendMessage",{chat_id:chat.id,text:"✅ Vibe qo‘ng‘iroq xabarlari yoqildi. Endi Vibe’da sizga qo‘ng‘iroq qilishsa, shu bot orqali bildirishnoma olasiz."});
      }else if(cmd==="/stop"){
        await db(`vibe_bot_users?telegram_id=eq.${enc(user.id)}`,"DELETE",undefined,"return=minimal");
        await send("sendMessage",{chat_id:chat.id,text:"Bildirishnomalar o‘chirildi. Qayta yoqish uchun /start bosing."});
      }
      return res.status(200).send("ok");
    }
    if(update.callback_query){
      const q=update.callback_query,data=String(q.data||""),user=q.from;
      if(data.startsWith("vibe_reject:")){
        const id=data.slice("vibe_reject:".length);
        const rows=await db(`vibe_calls?id=eq.${enc(id)}&callee_id=eq.${enc(user.id)}&status=eq.ringing&select=id`);
        if(rows.length)await db(`vibe_calls?id=eq.${enc(id)}`,"PATCH",{status:"rejected",updated_at:new Date().toISOString()});
        await send("answerCallbackQuery",{callback_query_id:q.id,text:rows.length?"Qo‘ng‘iroq rad etildi":"Bu qo‘ng‘iroq endi faol emas"});
        if(rows.length)await send("editMessageReplyMarkup",{chat_id:q.message.chat.id,message_id:q.message.message_id,reply_markup:{inline_keyboard:[]}});
      }else await send("answerCallbackQuery",{callback_query_id:q.id});
      return res.status(200).send("ok");
    }
    return res.status(200).send("ok");
  }catch(e){console.error("Telegram webhook:",e);return res.status(200).send("ok");}
}
