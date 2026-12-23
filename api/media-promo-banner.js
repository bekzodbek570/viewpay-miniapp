import { createClient } from "@supabase/supabase-js";

export default async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).json({ error: "GET kerak" });
  const url = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "").replace(/\/rest\/v1$/i, "");
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return res.status(500).json({ error: "Supabase sozlamalari yetishmaydi" });
  try {
    const db = createClient(url, key, {auth: {persistSession: false, autoRefreshToken: false}});
    const { data, error } = await db.from("media_catalog")
      .select("id,title,description,poster_url,category,content_type,content_url,created_at")
      .eq("is_published", true)
      .order("created_at", { ascending: false })
      .limit(6);
    if (error) {
      console.error("automatic media promo:", error);
      return res.status(500).json({ error: "Yangi kinolarni olishda xato" });
    }
    const items = (data || []).map(x => ({
      id: x.id, mediaId: x.id, title: x.title || "Yangi kino",
      description: x.description || "VibeGo’da yangi qo‘shildi. Tomosha qilish uchun bosing.",
      posterUrl: x.poster_url || "", category: x.category || x.content_type || "Kino",
      contentUrl: x.content_url || ""
    }));
    return res.status(200).json({ success: true, automatic: true, items });
  } catch (e) {
    console.error("automatic media promo error:", e);
    return res.status(500).json({ error: "Server xatosi" });
  }
}
