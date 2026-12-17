// Telegram profil rasmini server orqali uzatadi; bot token brauzerga chiqmaydi.
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || process.env.BOT_TOKEN;

module.exports = async function handler(req, res) {
  if (req.method !== "GET") return res.status(405).end();
  if (!BOT_TOKEN) return res.status(503).end("Bot sozlanmagan");
  const userId = String(req.query?.user_id || "");
  if (!/^\d{5,20}$/.test(userId)) return res.status(400).end("ID noto‘g‘ri");
  try {
    const photosResponse = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getUserProfilePhotos?user_id=${userId}&limit=1`);
    const photos = await photosResponse.json();
    const fileId = photos?.result?.photos?.[0]?.slice(-1)?.[0]?.file_id;
    if (!photos.ok || !fileId) return res.status(404).end("Profil rasmi topilmadi");
    const fileResponse = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getFile?file_id=${encodeURIComponent(fileId)}`);
    const fileData = await fileResponse.json();
    const filePath = fileData?.result?.file_path;
    if (!fileData.ok || !filePath) return res.status(404).end("Rasm fayli topilmadi");
    const imageResponse = await fetch(`https://api.telegram.org/file/bot${BOT_TOKEN}/${filePath}`);
    if (!imageResponse.ok) return res.status(502).end("Rasmni yuklab bo‘lmadi");
    res.setHeader("Content-Type", imageResponse.headers.get("content-type") || "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=3600");
    const bytes = Buffer.from(await imageResponse.arrayBuffer());
    return res.status(200).send(bytes);
  } catch (error) {
    console.error("Telegram profile photo proxy error:", error);
    return res.status(502).end("Profil rasmi olinmadi");
  }
};
