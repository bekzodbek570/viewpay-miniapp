
import crypto from "crypto";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({
      error: "POST kerak"
    });
  }

  const {
    TELEGRAM_BOT_TOKEN,
    YOUTUBE_API_KEY
  } = process.env;

  if (!TELEGRAM_BOT_TOKEN || !YOUTUBE_API_KEY) {
    return res.status(500).json({
      error: "YouTube API sozlamalari topilmadi"
    });
  }

  // Telegram foydalanuvchisini tekshirish
  const { initData, query } = req.body || {};

  if (!initData) {
    return res.status(401).json({
      error: "Telegram orqali kirish kerak"
    });
  }

  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  params.delete("hash");

  const checkString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secret = crypto
    .createHmac("sha256", "WebAppData")
    .update(TELEGRAM_BOT_TOKEN)
    .digest();

  const calculated = crypto
    .createHmac("sha256", secret)
    .update(checkString)
    .digest("hex");

  const received = Buffer.from(hash || "", "hex");
  const expected = Buffer.from(calculated, "hex");

  if (
    !hash ||
    received.length !== expected.length ||
    !crypto.timingSafeEqual(received, expected)
  ) {
    return res.status(403).json({
      error: "Telegram tekshiruvi xato"
    });
  }

  const authDate = Number(params.get("auth_date"));

  if (
    !authDate ||
    Date.now() / 1000 - authDate > 86400 ||
    authDate > Date.now() / 1000 + 60
  ) {
    return res.status(403).json({
      error: "Telegram ma'lumoti eskirgan"
    });
  }

  // Qidiruv so'rovini tekshirish
  const search = String(query || "").trim();

  if (search.length < 2 || search.length > 100) {
    return res.status(400).json({
      error: "Qidiruv 2-100 belgi bo'lishi kerak"
    });
  }

  try {
    const url = new URL(
      "https://www.googleapis.com/youtube/v3/search"
    );

    url.search = new URLSearchParams({
      part: "snippet",
      type: "video",
      maxResults: "15",
      q: search,
      safeSearch: "moderate",
      key: YOUTUBE_API_KEY
    }).toString();

    const response = await fetch(url);

    const result = await response.json();

    if (!response.ok) {
      console.error("YouTube API:", result);

      return res.status(502).json({
        error: "YouTube qidiruvida xatolik yuz berdi"
      });
    }

    const videos = (result.items || []).map(item => ({
      videoId: item.id?.videoId,
      title: item.snippet?.title || "",
      description: item.snippet?.description || "",
      channelTitle: item.snippet?.channelTitle || "",
      thumbnail:
        item.snippet?.thumbnails?.high?.url ||
        item.snippet?.thumbnails?.medium?.url ||
        item.snippet?.thumbnails?.default?.url ||
        ""
    })).filter(video => video.videoId);

    return res.status(200).json({
      success: true,
      videos
    });

  } catch (error) {
    console.error("YouTube server error:", error);

    return res.status(500).json({
      error: "Server xatosi"
    });
  }
}
