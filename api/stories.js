import { createClient } from "@supabase/supabase-js";
import { createHmac, timingSafeEqual } from "node:crypto";

const ADMIN_ID = "8728511614";

const db = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY,
  { auth: { persistSession: false } }
);

function verifyInitData(initData) {
  if (!initData || !process.env.TELEGRAM_BOT_TOKEN) {
    throw new Error("Telegram orqali qayta kiring");
  }

  const params = new URLSearchParams(initData);
  const hash = params.get("hash");

  if (!hash) throw new Error("Tasdiqlash ma’lumoti topilmadi");

  params.delete("hash");

  const checkString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");

  const secret = createHmac("sha256", "WebAppData")
    .update(process.env.TELEGRAM_BOT_TOKEN)
    .digest();

  const calculated = createHmac("sha256", secret)
    .update(checkString)
    .digest("hex");

  const a = Buffer.from(calculated, "hex");
  const b = Buffer.from(hash, "hex");

  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new Error("Telegram tasdiqlashi noto‘g‘ri");
  }

  const authDate = Number(params.get("auth_date") || 0);

  if (!authDate || Date.now() / 1000 - authDate > 86400) {
    throw new Error("Mini App’ni qayta oching");
  }

  const user = JSON.parse(params.get("user") || "{}");

  if (!user.id) throw new Error("Foydalanuvchi aniqlanmadi");

  return {
    id: String(user.id),
    username: user.username || null,
    name: [user.first_name, user.last_name]
      .filter(Boolean).join(" ") || user.username || `ID ${user.id}`
  };
}

async function cleanExpired() {
  const { error } = await db
    .from("viewpay_stories")
    .delete()
    .lte("expires_at", new Date().toISOString());

  if (error) throw error;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (
    !process.env.SUPABASE_URL ||
    !process.env.SUPABASE_SECRET_KEY ||
    !process.env.TELEGRAM_BOT_TOKEN
  ) {
    return res.status(500).json({ error: "Server sozlamalari yetishmaydi" });
  }

  try {
    const body = req.body || {};
    const user = verifyInitData(body.initData);
    const admin = user.id === ADMIN_ID;

    await cleanExpired();

    const action = body.action || "list";

    if (action === "list") {
      const { data, error } = await db
        .from("viewpay_stories")
        .select("id,title,content,media_type,media_url,link_url,created_at,expires_at")
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false });

      if (error) throw error;

      const ids = (data || []).map(s => s.id);
      let likes = {};
      let mine = new Set();
      let viewed = new Set();

      if (ids.length) {
        const { data: likeRows, error: le } = await db
          .from("viewpay_story_likes")
          .select("story_id,telegram_id")
          .in("story_id", ids);

        if (le) throw le;

        for (const row of likeRows || []) {
          likes[row.story_id] = (likes[row.story_id] || 0) + 1;
          if (row.telegram_id === user.id) mine.add(row.story_id);
        }

        const { data: viewRows, error: ve } = await db
          .from("viewpay_story_views")
          .select("story_id")
          .eq("telegram_id", user.id)
          .in("story_id", ids);

        if (ve) throw ve;
        for (const row of viewRows || []) viewed.add(row.story_id);
      }

      return res.status(200).json({
        stories: (data || []).map(s => ({
          ...s,
          likes: likes[s.id] || 0,
          liked: mine.has(s.id),
          viewed: viewed.has(s.id)
        }))
      });
    }

    if (action === "create") {
      if (!admin) {
        return res.status(403).json({ error: "Faqat admin istorya joylay oladi" });
      }

      const title = String(body.title || "").trim().slice(0, 100);
      const content = String(body.content || "").trim().slice(0, 3000);
      const mediaType = ["none", "image", "video"].includes(body.media_type)
        ? body.media_type : "none";
      const mediaUrl = String(body.media_url || "").trim();
      const linkUrl = String(body.link_url || "").trim();

      if (!content && !mediaUrl) {
        return res.status(400).json({ error: "Matn yoki media havolasini kiriting" });
      }

      for (const url of [mediaUrl, linkUrl].filter(Boolean)) {
        if (!/^https:\/\//i.test(url)) {
          return res.status(400).json({ error: "Havola https:// bilan boshlanishi kerak" });
        }
      }

      const { data, error } = await db
        .from("viewpay_stories")
        .insert({
          title: title || null,
          content: content || null,
          media_type: mediaType,
          media_url: mediaUrl || null,
          link_url: linkUrl || null,
          created_by: user.id,
          expires_at: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString()
        })
        .select()
        .single();

      if (error) throw error;
      return res.status(200).json({ story: data });
    }

    if (action === "view") {
      const { error } = await db
        .from("viewpay_story_views")
        .upsert({
          story_id: Number(body.story_id),
          telegram_id: user.id,
          username: user.username,
          display_name: user.name
        }, { onConflict: "story_id,telegram_id", ignoreDuplicates: true });

      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    if (action === "like") {
      const storyId = Number(body.story_id);

      const { data: existing, error: findError } = await db
        .from("viewpay_story_likes")
        .select("story_id")
        .eq("story_id", storyId)
        .eq("telegram_id", user.id)
        .maybeSingle();

      if (findError) throw findError;

      if (existing) {
        const { error } = await db
          .from("viewpay_story_likes")
          .delete()
          .eq("story_id", storyId)
          .eq("telegram_id", user.id);
        if (error) throw error;
      } else {
        const { error } = await db
          .from("viewpay_story_likes")
          .insert({
            story_id: storyId,
            telegram_id: user.id,
            username: user.username,
            display_name: user.name
          });
        if (error) throw error;
      }

      const { count, error } = await db
        .from("viewpay_story_likes")
        .select("story_id", { count: "exact", head: true })
        .eq("story_id", storyId);

      if (error) throw error;
      return res.status(200).json({ liked: !existing, likes: count || 0 });
    }

    if (action === "comment") {
      const content = String(body.content || "").trim().slice(0, 1000);

      if (!content) {
        return res.status(400).json({ error: "Kommentariya yozing" });
      }

      const { error } = await db
        .from("viewpay_story_comments")
        .insert({
          story_id: Number(body.story_id),
          telegram_id: user.id,
          username: user.username,
          display_name: user.name,
          content
        });

      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    if (action === "admin_details") {
      if (!admin) {
        return res.status(403).json({ error: "Faqat admin ko‘ra oladi" });
      }

      const id = Number(body.story_id);

      const [v, c, l] = await Promise.all([
        db.from("viewpay_story_views")
          .select("*").eq("story_id", id).order("created_at", { ascending: false }),
        db.from("viewpay_story_comments")
          .select("*").eq("story_id", id).order("created_at", { ascending: false }),
        db.from("viewpay_story_likes")
          .select("*").eq("story_id", id).order("created_at", { ascending: false })
      ]);

      if (v.error || c.error || l.error) {
        throw v.error || c.error || l.error;
      }

      return res.status(200).json({
        views: v.data || [],
        comments: c.data || [],
        likes: l.data || []
      });
    }

    if (action === "delete") {
      if (!admin) {
        return res.status(403).json({ error: "Faqat admin o‘chira oladi" });
      }

      const { error } = await db
        .from("viewpay_stories")
        .delete()
        .eq("id", Number(body.story_id));

      if (error) throw error;
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: "Noma’lum amal" });

  } catch (error) {
    console.error("Stories API:", error);
    return res.status(400).json({ error: error.message || "Stories xatosi" });
  }
}
