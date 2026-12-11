import crypto from "crypto";

const CATEGORIES = {
  tarjima_kino: "o'zbek tilida tarjima kino",
  uzbek_kino: "o'zbek filmlari yangi kino",
  multik: "o'zbek tilida multik",
  multfilm: "o'zbek tilida multfilm",
};

function verifyTelegram(initData, token) {
  if (!initData || !token) return false;

  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  params.delete("hash");

  if (!hash) return false;

  const checkString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secret = crypto
    .createHmac("sha256", "WebAppData")
    .update(token)
    .digest();

  const calculated = crypto
    .createHmac("sha256", secret)
    .update(checkString)
    .digest("hex");

  const received = Buffer.from(hash, "hex");
  const expected = Buffer.from(calculated, "hex");

  if (
    received.length !== expected.length ||
    !crypto.timingSafeEqual(received, expected)
  ) return false;

  const authDate = Number(params.get("auth_date"));
  const now = Date.now() / 1000;

  return authDate && now - authDate <= 86400 && authDate <= now + 60;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "POST kerak" });
  }

  const { YOUTUBE_API_KEY, TELEGRAM_BOT_TOKEN } = process.env;

  if (!YOUTUBE_API_KEY) {
    return res.status(500).json({ error: "YOUTUBE_API_KEY sozlanmagan" });
  }

  try {
    const { initData, client, category, query } = req.body || {};

    // Telegram foydalanuvchisi avvalgidek tekshiriladi.
    if (initData) {
      if (!verifyTelegram(initData, TELEGRAM_BOT_TOKEN)) {
        return res.status(403).json({ error: "Telegram tekshiruvi xato" });
      }
    } else if (client !== "android") {
      return res.status(401).json({ error: "Ilovadan kirish kerak" });
    }

    let search = "";

    if (category === "youtube") {
      search = String(query || "").trim();
    } else if (CATEGORIES[category]) {
      search = CATEGORIES[category];
    } else {
      search = String(query || "").trim();
    }

    if (search.length < 2 || search.length > 100) {
      return res.status(400).json({ error: "Qidiruv so'rovi noto'g'ri" });
    }

    const url = new URL("https://www.googleapis.com/youtube/v3/search");

    url.search = new URLSearchParams({
      part: "snippet",
      type: "video",
      maxResults: "15",
      order: "relevance",
      safeSearch: "moderate",
      regionCode: "UZ",
      relevanceLanguage: "uz",
      q: search,
      key: YOUTUBE_API_KEY
    }).toString();

    const response = await fetch(url);
    const result = await response.json();

    if (!response.ok) {
      console.error("YouTube API:", result);
      return res.status(502).json({ error: "YouTube qidiruvida xatolik" });
    }

    const videos = (result.items || []).map(item => ({
      videoId: item.id?.videoId,
      title: item.snippet?.title || "",
      description: item.snippet?.description || "",
      channelTitle: item.snippet?.channelTitle || "",
      thumbnail: item.snippet?.thumbnails?.high?.url || "",
      url: `https://www.youtube.com/watch?v=${item.id?.videoId}`
    })).filter(v => v.videoId);

    return res.status(200).json({
      success: true,
      count: videos.length,
      videos
    });

  } catch (error) {
    console.error("YouTube server error:", error);
    return res.status(500).json({ error: "Server xatosi" });
  }
}
