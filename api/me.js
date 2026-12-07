
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "POST kerak" });
  }

  const { initData } = req.body || {};

  if (!initData || !process.env.TELEGRAM_BOT_TOKEN) {
    return res.status(400).json({ error: "Ma'lumot yetishmaydi" });
  }

  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  params.delete("hash");

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secret = crypto
    .createHmac("sha256", "WebAppData")
    .update(process.env.TELEGRAM_BOT_TOKEN)
    .digest();

  const calculatedHash = crypto
    .createHmac("sha256", secret)
    .update(dataCheckString)
    .digest("hex");

  if (!hash || hash !== calculatedHash) {
    return res.status(403).json({ error: "Telegram tekshiruvi xato" });
  }

  const authDate = Number(params.get("auth_date"));
  if (!authDate || Date.now() / 1000 - authDate > 86400) {
    return res.status(403).json({ error: "Ma'lumot eskirgan" });
  }

  const user = JSON.parse(params.get("user") || "{}");

  if (!user.id) {
    return res.status(400).json({ error: "Foydalanuvchi topilmadi" });
  }

  const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SECRET_KEY
  );

  const { data, error } = await supabase
    .from("users")
    .upsert({
      telegram_id: user.id,
      username: user.username || null
    }, { onConflict: "telegram_id" })
    .select("telegram_id, username, balance")
    .single();

  if (error) {
    return res.status(500).json({ error: "Ma'lumot saqlanmadi" });
  }

  return res.status(200).json({ user: data });
}
