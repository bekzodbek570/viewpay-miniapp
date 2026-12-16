import { createClient } from "@supabase/supabase-js";

const esc = value => String(value || "").replace(/[&<>"']/g,c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

export default async function handler(req,res) {
  if (req.method !== "GET" && req.method !== "POST") return res.status(405).json({error:"GET yoki POST kerak"});
  const secret = process.env.MEDIA_PROMO_CRON_SECRET || process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({error:"Ruxsat yo‘q"});
  const token = process.env.TELEGRAM_BOT_TOKEN || process.env.BOT_TOKEN;
  const chatId = process.env.MEDIA_PROMO_CHAT_ID || process.env.TELEGRAM_CHAT_ID;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  const username = String(process.env.VIEWPAY_BOT_USERNAME || "").replace(/^@/,"");
  if (!token || !chatId || !url || !key || !username) return res.status(500).json({error:"MEDIA_PROMO_CHAT_ID, VIEWPAY_BOT_USERNAME, Telegram yoki Supabase sozlamalari yetishmaydi"});
  const db = createClient(url,key);
  const {data:items,error} = await db.from("media_promo_queue")
    .select("id,media_id,promo_text,media_catalog!inner(title,description,poster_url,category,content_type,content_url)")
    .eq("status","approved").eq("media_catalog.is_published",true).or(`scheduled_at.is.null,scheduled_at.lte.${new Date().toISOString()}`)
    .order("created_at",{ascending:true}).limit(10);
  if (error) return res.status(500).json({error:"Navbatni olishda xato",detail:error.message});
  let sent=0, failed=0;
  for (const item of items || []) {
    const { data: claimed, error: claimError } = await db.from("media_promo_queue")
      .update({ status:"sending", updated_at:new Date().toISOString() })
      .eq("id",item.id).eq("status","approved").select("id").maybeSingle();
    if (claimError || !claimed) continue;
    const media = item.media_catalog;
    if (!media) {
      await db.from("media_promo_queue").update({status:"approved"}).eq("id",item.id).eq("status","sending");
      failed++; continue;
    }
    const text = item.promo_text || [
      "🎬 <b>"+esc(media.title)+"</b>",
      media.category ? "📂 "+esc(media.category) : "",
      media.description ? "\n"+esc(media.description.slice(0,1800)) : "",
      "\n🍿 Yangi kino va seriallar — ViewPay’da!"
    ].filter(Boolean).join("\n");
    const payload = {
      chat_id:chatId, text, parse_mode:"HTML",
      reply_markup:{inline_keyboard:[[{text:"▶️ ViewPay’da ko‘rish",url:`https://t.me/${username}?start=media_${item.media_id}`}]]},
      disable_web_page_preview:false
    };
    if (media.poster_url) payload.photo = media.poster_url;
    let response;
    if (payload.photo) {
      const {photo,...rest}=payload;
      const form = new FormData();
      form.append("chat_id",chatId); form.append("photo",photo); form.append("caption",text);
      form.append("parse_mode","HTML"); form.append("reply_markup",JSON.stringify(rest.reply_markup));
      response = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`,{method:"POST",body:form});
    } else {
      response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
    }
    const result = await response.json().catch(()=>({}));
    if (!response.ok || !result.ok) {
      await db.from("media_promo_queue").update({status:"approved",updated_at:new Date().toISOString()}).eq("id",item.id).eq("status","sending");
      failed++; console.error("Media promo Telegram error:",result); continue;
    }
    const {error:updateError} = await db.from("media_promo_queue").update({
      status:"sent",sent_at:new Date().toISOString(),telegram_message_id:result.result?.message_id || null,updated_at:new Date().toISOString()
    }).eq("id",item.id).eq("status","sending");
    if (updateError) { failed++; console.error("Media promo status update:",updateError); } else sent++;
  }
  return res.status(200).json({success:true,sent,failed,checked:(items||[]).length});
}
