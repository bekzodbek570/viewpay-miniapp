
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

function verifyTelegram(initData, token) {
  const params = new URLSearchParams(initData || "");
  const hash = params.get("hash");
  params.delete("hash");

  if (!hash) return null;

  const check = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");

  const secret = crypto
    .createHmac("sha256", "WebAppData")
    .update(token)
    .digest();

  const calculated = crypto
    .createHmac("sha256", secret)
    .update(check)
    .digest("hex");

  const a = Buffer.from(hash, "hex");
  const b = Buffer.from(calculated, "hex");

  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  const authDate = Number(params.get("auth_date"));
  const now = Date.now() / 1000;

  if (!authDate || now - authDate > 86400 || authDate > now + 60) {
    return null;
  }

  try {
    return JSON.parse(params.get("user") || "{}");
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "POST kerak" });
  }

  const {
    TELEGRAM_BOT_TOKEN,
    SUPABASE_URL,
    SUPABASE_SECRET_KEY
  } = process.env;

  if (!TELEGRAM_BOT_TOKEN || !SUPABASE_URL || !SUPABASE_SECRET_KEY) {
    return res.status(500).json({
      error: "Server sozlamalari yetishmaydi"
    });
  }

  const user = verifyTelegram(req.body?.initData, TELEGRAM_BOT_TOKEN);

  if (!user?.id) {
    return res.status(403).json({
      error: "Telegram tekshiruvi xato"
    });
  }

  const amount = Number(req.body?.amount);
  const details = String(req.body?.details || "").trim();

  if (!Number.isSafeInteger(amount) || amount < 500000) {
    return res.status(400).json({
      error: "Minimal pul yechish 500 000 so‘m"
    });
  }

  if (details.length < 5 || details.length > 200) {
    return res.status(400).json({
      error: "To‘lov rekvizitini to‘g‘ri kiriting"
    });
  }

  const db = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY);

  const { data, error } = await db.rpc(
    "request_viewpay_withdrawal",
    {
      p_telegram_id: user.id,
      p_amount: amount,
      p_details: details
    }
  );

  if (error) {
    console.error("Withdraw error:", error);

    return res.status(400).json({
      error: "Pul yechish so‘rovi bajarilmadi"
    });
  }

  return res.status(200).json({
    success: true,
    message: "Pul yechish so‘rovi administratorga yuborildi",
    data
  });
}
