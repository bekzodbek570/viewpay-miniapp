import { createClient } from "@supabase/supabase-js";
import { createVibeContent, saveVibeDraft } from "./vibe-publications.js";

const ADMIN_ID = "8728511614";
const CHANNEL = "@Vibe_uz9";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST kerak" });

  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ error: "Ruxsat yo‘q" });
  }
  if (process.env.VIBE_AI_DRAFTS_ENABLED !== "true") {
    return res.status(200).json({ success: true, skipped: "AI draft jadvali o‘chiq" });
  }
  const kind = process.env.VIBE_AI_SCHEDULED_KIND || "post";
  if (!["post", "story"].includes(kind)) {
    return res.status(503).json({ error: "VIBE_AI_SCHEDULED_KIND faqat post yoki story bo‘lishi mumkin" });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey =
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  const botToken = process.env.TELEGRAM_BOT_TOKEN || process.env.BOT_TOKEN;
  if (!supabaseUrl || !supabaseKey || !botToken) {
    return res.status(503).json({ error: "Supabase yoki Telegram sozlamalari yetishmaydi" });
  }

  try {
    const db = createClient(supabaseUrl, supabaseKey);
    const content = await createVibeContent({
      kind,
      news: true,
      topic: process.env.VIBE_AI_NEWS_QUERY || "O‘zbekiston yangiliklari",
    });
    if (kind === "story" && !content.imageUrl) {
      throw new Error("Jadvaldagi Story uchun A1_IMAGE_MODEL_ID va A1 API kaliti kerak.");
    }
    if (content.imageUrl) {
      const photoResponse = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: ADMIN_ID,
          photo: content.imageUrl,
          caption: content.title || "Vibe.uz Story tasviri",
        }),
        signal: AbortSignal.timeout(20000),
      });
      const photoResult = await photoResponse.json().catch(() => ({}));
      if (!photoResponse.ok || !photoResult.ok) {
        throw new Error(photoResult.description || `Telegram xatosi (${photoResponse.status}).`);
      }
    }
    const draftId = await saveVibeDraft(db, { kind, payload: content });
    const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: ADMIN_ID,
        text: `🗓 Jadval asosida AI ${kind === "story" ? "Story" : "post"} drafti tayyor.\n\n${content.caption}\n\n${CHANNEL} kanaliga faqat admin tasdiqlagandan keyin joylanadi.`,
        reply_markup: {
          inline_keyboard: [
            [{ text: "✅ Kanalga joylash", callback_data: `vibe_publish:${draftId}` }],
            [{ text: "🗑 Draftni bekor qilish", callback_data: `vibe_cancel:${draftId}` }],
          ],
        },
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(20000),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok) {
      throw new Error(result.description || `Telegram xatosi (${response.status}).`);
    }
    return res.status(200).json({ success: true, draft_id: draftId });
  } catch (error) {
    console.error("Vibe AI scheduled draft failed:", error.message);
    return res.status(500).json({ error: error.message || "AI draft yaratilmadi" });
  }
}
