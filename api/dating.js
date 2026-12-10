const crypto = require("crypto");

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY;
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || process.env.BOT_TOKEN;

function verifyTelegram(initData) {
  if (!BOT_TOKEN || !initData) throw new Error("Telegram yoki bot sozlamasi topilmadi");
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) throw new Error("Telegram tasdiqlash ma’lumoti noto‘g‘ri");
  params.delete("hash");

  const pairs = [...params.entries()].sort(([a],[b]) => a.localeCompare(b));
  const checkString = pairs.map(([k,v]) => `${k}=${v}`).join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(BOT_TOKEN).digest();
  const expected = crypto.createHmac("sha256", secret).update(checkString).digest("hex");

  const a = Buffer.from(hash, "hex");
  const b = Buffer.from(expected, "hex");
  if (a.length !== b.length || !crypto.timingSafeEqual(a,b)) {
    throw new Error("Telegram imzosi tasdiqlanmadi");
  }

  const authDate = Number(params.get("auth_date") || 0);
  if (!authDate || Math.abs(Date.now()/1000-authDate) > 86400) {
    throw new Error("Telegram sessiyasi eskirgan. Mini App’ni qayta oching.");
  }

  let user;
  try {
    user = JSON.parse(params.get("user") || "{}");
  } catch {
    user = null;
  }

  if (!user || !user.id) throw new Error("Telegram foydalanuvchisi aniqlanmadi");
  return String(user.id);
}

async function db(path, method = "GET", body) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      "Content-Type": "application/json",
      Prefer: "return=representation"
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });

  const raw = await response.text();
  let data = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {}

  if (!response.ok) {
    throw new Error(data?.message || data?.hint || `Ma’lumotlar bazasi xatosi (${response.status})`);
  }

  return data;
}

function enc(value) {
  return encodeURIComponent(String(value));
}

function pair(a, b) {
  return a < b ? [a, b] : [b, a];
}
