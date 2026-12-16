import { createClient } from "@supabase/supabase-js";

export default async function handler(req,res) {
  if (req.method !== "GET") return res.status(405).json({error:"GET kerak"});
  const rawUrl=process.env.SUPABASE_URL;
  const url=rawUrl ? rawUrl.trim().replace(/\\/rest\\/v1\\/?$/i, "").replace(/\\/+$/, "") : "";
  const key=process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
  if(!url || !key) return res.status(500).json({error:"Supabase sozlamalari yetishmaydi"});
  const db=createClient(url,key);
  const {data,error}=await db.from("media_promo_queue")
    .select("id,media_id,promo_text,scheduled_at,media_catalog!inner(title,description,poster_url,category,content_type,content_url)")
    .eq("status","approved")
    .eq("media_catalog.is_published",true)
    .or(`scheduled_at.is.null,scheduled_at.lte.${new Date().toISOString()}`)
    .order("created_at",{ascending:false}).limit(6);
  if(error){console.error("media promo banner:",error);return res.status(500).json({error:"Reklamalarni olishda xato"});}
  const items=(data||[]).filter(x=>x.media_catalog).map(x=>({
    id:x.id,mediaId:x.media_id,title:x.media_catalog.title,
    description:x.promo_text || x.media_catalog.description || "",
    posterUrl:x.media_catalog.poster_url || "",
    category:x.media_catalog.category || "Reklama",
    contentUrl:x.media_catalog.content_url || ""
  }));
  return res.status(200).json({success:true,items});
}
