import crypto from "crypto";

const CATEGORIES = {
  tarjima_kino: "o'zbek tilida tarjima kino",
  uzbek_kino: "o'zbek filmlari yangi kino",
  multik: "o'zbek tilida multik",
  multfilm: "o'zbek tilida multfilm",
};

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

  try {
    const {
      initData,
      category,
      query
    } = req.body || {};

    // Telegram foydalanuvchisini tekshirish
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
    const now = Date.now() / 1000;

    if (
      !authDate ||
      now - authDate > 86400 ||
      authDate > now + 60
    ) {
      return res.status(403).json({
        error: "Telegram ma'lumoti eskirgan"
      });
    }

    // Kategoriya va qidiruvni aniqlash
    let search = "";

    if (category === "youtube") {
      search = String(query || "").trim();

      if (search.length > 100) {
        return res.status(400).json({
          error: "Qidiruv 100 belgidan oshmasligi kerak"
        });
      }
    } else if (CATEGORIES[category]) {
      search = CATEGORIES[category];
    } else {
      // Eski qidiruv funksiyasi bilan moslik
      search = String(query || "").trim();

      if (search.length < 2 || search.length > 100) {
        return res.status(400).json({
          error: "Noto'g'ri qidiruv so'rovi"
        });
      }
    }

    // YouTube API
    const url = new URL(
      "https://www.googleapis.com/youtube/v3/search"
    );

    const youtubeParams = {
      part: "snippet",
      type: "video",
      maxResults: "15",
      order: "date",
      safeSearch: "moderate",
      key: YOUTUBE_API_KEY
    };

    if (search) {
      youtubeParams.q = search;
    }

    url.search = new URLSearchParams(
      youtubeParams
    ).toString();

    const response = await fetch(url);
    const result = await response.json();

    if (!response.ok) {
      console.error("YouTube API:", result);

      return res.status(502).json({
        error: "YouTube qidiruvida xatolik"
      });
    }

    const videos = (result.items || [])
      .map(item => ({
        videoId: item.id?.videoId,
        title: item.snippet?.title || "",
        description: item.snippet?.description || "",
        channelTitle: item.snippet?.channelTitle || "",
        channelId: item.snippet?.channelId || "",
        publishedAt: item.snippet?.publishedAt || "",
        thumbnail:
          item.snippet?.thumbnails?.high?.url ||
          item.snippet?.thumbnails?.medium?.url ||
          item.snippet?.thumbnails?.default?.url ||
          "",
        url: `https://www.youtube.com/watch?v=${item.id?.videoId}`
      }))
      .filter(video => video.videoId);

    return res.status(200).json({
      success: true,
      category: category || "youtube",
      count: videos.length,
      videos
    });

  } catch (error) {
    console.error("YouTube server error:", error);

    return res.status(500).json({
      error: "Server xatosi"
    });
  }
}
