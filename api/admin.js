
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

function verifyTelegram(initData, botToken) {
  const params = new URLSearchParams(initData || "");
  const hash = params.get("hash");
  params.delete("hash");

  if (!hash) return null;

  const checkString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secret = crypto
    .createHmac("sha256", "WebAppData")
    .update(botToken)
    .digest();

  const calculated = crypto
    .createHmac("sha256", secret)
    .update(checkString)
    .digest("hex");

  const a = Buffer.from(hash, "hex");
  const b = Buffer.from(calculated, "hex");

  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  const authDate = Number(params.get("auth_date"));
  if (!authDate || Date.now() / 1000 - authDate > 86400) {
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

  const adminId = process.env.ADMIN_TELEGRAM_ID;
  const botToken = process.env.TELEGRAM_BOT_TOKEN;

  if (!adminId || !botToken) {
    return res.status(500).json({ error: "Admin sozlamalari yo‘q" });
  }

  const user = verifyTelegram(req.body?.initData, botToken);

  if (!user?.id || String(user.id) !== String(adminId)) {
    return res.status(403).json({ error: "Ruxsat yo‘q" });
  }

  const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SECRET_KEY
  );

  const { data, error } = await supabase
    .from("users")
    .select("telegram_id, username, balance, created_at")
    .order("created_at", { ascending: false });

  if (error) {
    return res.status(500).json({ error: "Ma'lumotlarni olishda xato" });
  }

  const users = data || [];
  const totalBalance = users.reduce(
    (sum, item) => sum + Number(item.balance || 0),
    0
  );

  return res.status(200).json({
    totalUsers: users.length,
    totalBalance,
    users
  });
}
