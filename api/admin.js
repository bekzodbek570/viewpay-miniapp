import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

const ADMIN_ID = "8728511614";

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

  const user = verifyTelegram(
    req.body?.initData,
    TELEGRAM_BOT_TOKEN
  );

  if (!user?.id || String(user.id) !== ADMIN_ID) {
    return res.status(403).json({
      error: "Admin ruxsati yo‘q"
    });
  }

  const db = createClient(
    SUPABASE_URL,
    SUPABASE_SECRET_KEY
  );

  // Foydalanuvchilar
  const { data: users, error: usersError } = await db
    .from("users")
    .select("telegram_id, username, balance, created_at")
    .order("created_at", { ascending: false })
    .limit(500);

  if (usersError) {
    console.error("Users error:", usersError);
    return res.status(500).json({
      error: "Foydalanuvchilarni olishda xato"
    });
  }

  // Oxirgi faolliklar
  const { data: activity, error: activityError } = await db
    .from("viewpay_activity_logs")
    .select("telegram_id, action, details, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (activityError) {
    console.error("Activity error:", activityError);
    return res.status(500).json({
      error: "Faollik tarixini olishda xato"
    });
  }

  const userList = users || [];
  const activityList = activity || [];

  const totalBalance = userList.reduce(
    (sum, item) => sum + Number(item.balance || 0),
    0
  );

  return res.status(200).json({
    success: true,
    totalUsers: userList.length,
    totalBalance,
    totalActivity: activityList.length,
    users: userList,
    activity: activityList
  });
}
