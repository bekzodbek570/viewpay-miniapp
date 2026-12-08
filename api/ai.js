
import crypto from "crypto";

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const GROQ_API_KEY = process.env.GROQ_API_KEY;

function verify(initData) {
  if (!BOT_TOKEN || !initData) return false;
  const p = new URLSearchParams(initData);
  const hash = p.get("hash");
  p.delete("hash");
  if (!hash) return false;

  const data = [...p.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`).join("\n");

  const secret = crypto.createHmac("sha256", "WebAppData")
    .update(BOT_TOKEN).digest();

  const calculated = crypto.createHmac("sha256", secret)
    .update(data).digest("hex");

  const a = Buffer.from(hash, "hex");
  const b = Buffer.from(calculated, "hex");

  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

  const date = Number(p.get("auth_date"));
  const now = Date.now() / 1000;
  return date && now - date <= 86400 && date <= now + 60;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "POST kerak" });
  }

  if (!GROQ_API_KEY) {
    return res.status(503).json({ error: "AI sozlanmagan" });
  }

  if (!verify(req.body?.initData)) {
    return res.status(403).json({ error: "Telegram tekshiruvi xato" });
  }

  const messages = req.body?.messages;

  if (!Array.isArray(messages) || !messages.length || messages.length > 20) {
    return res.status(400).json({ error: "Xabar noto'g'ri" });
  }

  const safeMessages = messages
    .filter(m => m && ["user", "assistant"].includes(m.role)
      && typeof m.content === "string")
    .map(m => ({
      role: m.role,
      content: m.content.slice(0, 4000)
    }));

  if (!safeMessages.length || safeMessages.at(-1).role !== "user") {
    return res.status(400).json({ error: "Savol yuboring" });
  }

  try {
    const response = await fetch(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${GROQ_API_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: "llama-3.3-70b-versatile",
          messages: [
            {
              role: "system",
              content: "Sen ViewPay AI yordamchisisan. Foydalanuvchi qaysi tilda yozsa, shu tilda javob ber. ViewPay balanslari va to'lovlari haqida ma'lumotni to'qima."
            },
            ...safeMessages
          ],
          temperature: 0.7,
          max_tokens: 800
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return res.status(502).json({
        error: "AI hozir javob bera olmadi. Keyinroq urinib ko'ring."
      });
    }

    return res.status(200).json({
      answer: data.choices?.[0]?.message?.content || "Javob topilmadi."
    });
  } catch (error) {
    console.error("AI error:", error);
    return res.status(502).json({ error: "AI serveriga ulanib bo'lmadi" });
  }
}
