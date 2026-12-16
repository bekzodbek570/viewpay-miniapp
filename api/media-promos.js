import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

const ADMIN_ID = "8728511614";

function verifyTelegram(initData, botToken) {
  const params = new URLSearchParams(initData || "");
  const hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");
  const check = [...params.entries()].sort(([a],[b]) => a.localeCompare(b))
    .map(([k,v]) => `${k}=${v}`).join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const calculated = crypto.createHmac("sha256", secret).update(check).digest("hex");
  const a = Buffer.from(hash, "hex"), b = Buffer.from(calculated, "hex");
  if (a.length !== b.length || !crypto.timingSafeEqual(a,b)) return null;
  const authDate = Number(params.get("auth_date"));
  const now = Date.now()/1000;
  if (!authDate || now-authDate > 86400 || authDate > now+60) return null;
  try { return JSON.parse(params.get("user") || "{}"); } catch { return null; }
}

export default async function handler(req,res) {
  if (!["GET","POST"].includes(req.method)) return res.status(405).json({error:"GET yoki POST kerak"});
  const token = process.env.TELEGRAM_BOT_TOKEN || process.env.BOT_TOKEN;
  const rawUrl = process.env.SUPABASE_URL;
  const url = rawUrl ? rawUrl.trim().replace(/\\/rest\\/v1\\/?$/i, "").replace(/\\/+$/, "") : "";
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
  if (!token || !url || !key) return res.status(500).json({error:"Server sozlamalari yetishmaydi"});
  const user = verifyTelegram(req.method === "GET" ? req.query?.initData : req.body?.initData, token);
  if (String(user?.id || "") !== ADMIN_ID) return res.status(403).json({error:"Admin ruxsati yo‘q"});
  const db = createClient(url,key);

  if (req.method === "GET") {
    const {data,error} = await db.from("media_promo_queue")
      .select("id,media_id,promo_text,status,scheduled_at,sent_at,created_at,media_catalog(id,title,description,poster_url,category,content_type,content_url)")
      .order("created_at",{ascending:false}).limit(100);
    if (error) return res.status(500).json({error:"Promo navbatini olishda xato",detail:error.message});
    const {data:catalog,error:catalogError} = await db.from("media_catalog")
      .select("id,title,description,poster_url,category,content_type,content_url")
      .eq("is_published",true).order("created_at",{ascending:false}).limit(100);
    if (catalogError) return res.status(500).json({error:"Katalogni olishda xato",detail:catalogError.message});
    return res.status(200).json({success:true,items:data || [],catalog:catalog || []});
  }

  const {action,mediaId,promoText,scheduledAt,queueId} = req.body || {};
  if (action === "create") {
    if (!mediaId) return res.status(400).json({error:"mediaId kerak"});
    const {data:media,error:mediaError} = await db.from("media_catalog")
      .select("id,title,description,poster_url,category,content_type,content_url")
      .eq("id",mediaId).maybeSingle();
    if (mediaError || !media) return res.status(404).json({error:"Katalog elementi topilmadi"});
    const {data,error} = await db.from("media_promo_queue").upsert({
      media_id:media.id, promo_text:String(promoText || "").trim().slice(0,3500) || null,
      status:"pending", scheduled_at:scheduledAt || null, created_by:String(user.id), updated_at:new Date().toISOString()
    },{onConflict:"media_id"}).select().single();
    if (error) return res.status(500).json({error:"Promo yaratilmadi",detail:error.message});
    return res.status(200).json({success:true,item:data});
  }

  if (action === "approve" || action === "reject") {
    if (!queueId) return res.status(400).json({error:"queueId kerak"});
    const {data,error} = await db.from("media_promo_queue")
      .update({status:action === "approve" ? "approved" : "rejected",updated_at:new Date().toISOString()})
      .eq("id",queueId).in("status",["pending","rejected"]).select().maybeSingle();
    if (error) return res.status(500).json({error:"Holat yangilanmadi",detail:error.message});
    if (!data) return res.status(404).json({error:"Kutilayotgan promo topilmadi"});
    return res.status(200).json({success:true,item:data});
  }
  return res.status(400).json({error:"Noto‘g‘ri action"});
}
