export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "GET kerak" });
  }

  const {
    CRON_SECRET,
    TELEGRAM_BOT_TOKEN,
    TELEGRAM_CHAT_ID,
    SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY,
    YOUTUBE_CHANNEL_IDS
  } = process.env;

  if (
    !CRON_SECRET ||
    req.headers.authorization !== `Bearer ${CRON_SECRET}`
  ) {
    return res.status(401).json({ error: "Ruxsat yo‘q" });
  }

  if (
    !TELEGRAM_BOT_TOKEN ||
    !TELEGRAM_CHAT_ID ||
    !SUPABASE_URL ||
    !SUPABASE_SERVICE_ROLE_KEY ||
    !YOUTUBE_CHANNEL_IDS
  ) {
    return res.status(500).json({ error: "Environment sozlamalari yetishmaydi" });
  }

  const headers = {
    apikey: SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
    "Content-Type": "application/json",
    Prefer: "return=representation"
  };

  const channels = YOUTUBE_CHANNEL_IDS
    .split(",")
    .map(x => x.trim())
    .filter(x => x.startsWith("UC"));

  let sent = 0;

  try {
    for (const channelId of channels) {
      const feedUrl =
        "https://www.youtube.com/feeds/videos.xml?channel_id=" +
        encodeURIComponent(channelId);

      const response = await fetch(feedUrl);
      if (!response.ok) continue;

      const xml = await response.text();
      const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];

      for (const entry of entries) {
        const get = tag => {
          const match = entry.match(
            new RegExp(`<${tag}[^>]*>([\\\\s\\\\S]*?)</${tag}>`)
          );
          return match ? match[1] : "";
        };

        const videoId = get("yt:videoId");
        const title = get("title")
          .replace(/&amp;/g, "&")
          .replace(/&quot;/g, '"')
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&apos;/g, "'");

        const published = get("published");

        if (!videoId) continue;

        // Yangi videoni bazaga bir marta yozamiz
        const saved = await fetch(
          `${SUPABASE_URL}/rest/v1/youtube_seen_videos`,
          {
            method: "POST",
            headers,
            body: JSON.stringify({
              video_id: videoId,
              channel_id: channelId,
              title,
              published_at: published || null
            })
          }
        );

        // Oldin saqlangan video bo‘lsa, qayta xabar yubormaymiz
        if (saved.status === 409) continue;
        if (!saved.ok) {
          console.error("Supabase xatosi:", await saved.text());
          continue;
        }

        const rows = await saved.json();
        if (!rows.length) continue;

        const message =
          "🔔 <b>Yangi YouTube video!</b>\n\n" +
          "🎬 " + escapeHtml(title) + "\n\n" +
          "▶️ <a href=\"https://www.youtube.com/watch?v=" +
          videoId + "\">Videoni ko‘rish</a>";

        const telegram = await fetch(
          `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chat_id: TELEGRAM_CHAT_ID,
              text: message,
              parse_mode: "HTML",
              disable_web_page_preview: false
            })
          }
        );

        if (telegram.ok) {
          sent++;
        } else {
          console.error("Telegram xatosi:", await telegram.text());
        }
      }
    }

    return res.status(200).json({
      success: true,
      notifications_sent: sent
    });

  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Server xatosi" });
  }
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}
