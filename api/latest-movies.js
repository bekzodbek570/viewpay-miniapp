const { createClient } = require("@supabase/supabase-js");

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({
      success: false,
      error: "Faqat GET so'rovi mumkin"
    });
  }

  try {
    const url = process.env.SUPABASE_URL;
    const key =
      process.env.SUPABASE_SECRET_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !key) {
      return res.status(500).json({
        success: false,
        error: "Supabase sozlamalari topilmadi"
      });
    }

    const db = createClient(url, key);

    const requestedLimit = Number(req.query?.limit || 20);
    const limit = Math.min(
      Math.max(Number.isFinite(requestedLimit) ? requestedLimit : 20, 1),
      50
    );

    const { data, error } = await db
      .from("media_catalog")
      .select(
        "id,title,description,poster_url,language,category,content_type,content_url,created_at"
      )
      .eq("is_published", true)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      console.error("latest-movies Supabase error:", error);
      return res.status(500).json({
        success: false,
        error: "Kontentlarni olishda xatolik"
      });
    }

    return res.status(200).json({
      success: true,
      count: data.length,
      items: data
    });
  } catch (error) {
    console.error("latest-movies error:", error);

    return res.status(500).json({
      success: false,
      error: "Server xatosi"
    });
  }
};
