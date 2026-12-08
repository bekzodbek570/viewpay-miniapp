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

  const calculated = crypto
    .createHmac("sha256", secret)
    .update(dataCheckString)
    .digest("hex");

  const received = Buffer.from(hash || "", "hex");
  const expected = Buffer.from(calculated, "hex");

  if (!hash || received.length !== expected.length ||
      !crypto.timingSafeEqual(received, expected)) {
    return res.status(403).json({ error: "Telegram tekshiruvi xato" });
  }

  const authDate = Number(params.get("auth_date"));
  if (!authDate || Date.now() / 1000 - authDate > 86400) {
    return res.status(403).json({ error: "Ma'lumot eskirgan" });
  }

  let user;
  try {
    user = JSON.parse(params.get("user") || "{}");
  } catch {
    return res.status(400).json({ error: "Foydalanuvchi ma'lumoti xato" });
  }

  if (!user.id) {
    return res.status(400).json({ error: "Foydalanuvchi topilmadi" });
  }

  const countryCode =
    String(req.headers["x-vercel-ip-country"] || "").toUpperCase() || null;

  let countryName = null;
  if (countryCode) {
    try {
      countryName = new Intl.DisplayNames(
        ["uz"], { type: "region" }
      ).of(countryCode) || countryCode;
    } catch {
      countryName = countryCode;
    }
  }

  const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SECRET_KEY
  );

  const { data, error } = await supabase
    .from("users")
    .upsert({
      telegram_id: user.id,
      username: user.username || null,
      country_code: countryCode,
      country_name: countryName
    }, { onConflict: "telegram_id" })
    .select("telegram_id, username, balance, country_code, country_name")
    .single();

  if (error) {
    console.error(error);
    return res.status(500).json({ error: "Ma'lumot saqlanmadi" });
  }

  return res.status(200).json(data);
}
