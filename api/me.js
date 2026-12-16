
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

const ADMIN_ID = "8728511614";

const TELEGRAM_BOT_TOKEN =
  process.env.TELEGRAM_BOT_TOKEN ||
  process.env.BOT_TOKEN;
const CHANNEL = "@Vibe_uz9";
const CHANNEL_URL = "https://t.me/Vibe_uz9";

const SUPABASE_URL = (process.env.SUPABASE_URL || "")
  .trim()
  .replace(/\/rest\/v1\/?$/i, "")
  .replace(/\/+$/, "");

const SUPABASE_KEY =
  process.env.SUPABASE_SECRET_KEY ||
  process.env.SUPABASE_SERVICE_KEY ||
  process.env.SUPABASE_SERVICE_ROLE_KEY;

const EUROPE = new Set([
  "AL","AD","AT","BY","BE","BA","BG","HR","CY","CZ","DK","EE",
  "FI","FR","DE","GR","HU","RU","IS","IE","IT","XK","LV","LI","LT",
  "LU","MT","MD","MC","ME","NL","MK","NO","PL","PT","RO","SM",
  "RS","SK","SI","ES","SE","CH","UA","GB","VA"
]);

const ASIA = new Set([
  "AF","AM","AZ","BH","BD","BT","BN","KH","CN","GE","IN","ID",
  "IR","IQ","IL","JP","JO","KZ","KW","KG","LA","LB","MY","MV",
  "MN","MM","NP","KP","KR","LK","SY","TW","TJ","TH","TL","TR",
  "TM","AE","UZ","VN","YE"
]);

function getTier(code) {
  if (EUROPE.has(code)) return 1;
  if (ASIA.has(code)) return 2;
  return 3;
}

function getCountryName(code) {
  if (!code) return null;
  try {
    return new Intl.DisplayNames(["uz"], {
      type: "region"
    }).of(code) || code;
  } catch {
    return code;
  }
}

function verifyTelegramInitData(initData, token) {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");

  if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) {
    return false;
  }

  params.delete("hash");

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secret = crypto
    .createHmac("sha256", "WebAppData")
    .update(token)
    .digest();

  const calculated = crypto
    .createHmac("sha256", secret)
    .update(dataCheckString)
    .digest("hex");

  const received = Buffer.from(hash, "hex");
  const expected = Buffer.from(calculated, "hex");

  return received.length === expected.length &&
    crypto.timingSafeEqual(received, expected);
}

async function isChannelMember(userId) {
  const response = await fetch(
    `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getChatMember`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: CHANNEL, user_id: userId }),
      signal: AbortSignal.timeout(10000),
    }
  );
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.ok) {
    throw new Error(result.description || "Telegram obuna tekshiruvi xatosi");
  }
  return ["member", "administrator", "creator"].includes(result.result?.status) ||
    (result.result?.status === "restricted" && result.result?.is_member === true);
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "POST kerak" });
  }

  if (!TELEGRAM_BOT_TOKEN || !SUPABASE_URL || !SUPABASE_KEY) {
    console.error("Server environment sozlamalari yetishmaydi");
    return res.status(500).json({
      error: "Server sozlamalari yetishmaydi"
    });
  }

  const { initData } = req.body || {};

  if (typeof initData !== "string" || !initData) {
    return res.status(400).json({
      error: "Telegram ma'lumoti topilmadi"
    });
  }

  if (!verifyTelegramInitData(initData, TELEGRAM_BOT_TOKEN)) {
    return res.status(403).json({
      error: "Telegram tekshiruvi xato"
    });
  }

  const params = new URLSearchParams(initData);
  const authDate = Number(params.get("auth_date"));
  const now = Date.now() / 1000;

  if (!authDate || now - authDate > 86400 ||
      authDate > now + 60) {
    return res.status(403).json({
      error: "Telegram ma'lumoti eskirgan"
    });
  }

  let user;

  try {
    user = JSON.parse(params.get("user") || "{}");
  } catch {
    return res.status(400).json({
      error: "Foydalanuvchi ma'lumoti xato"
    });
  }

  if (!user.id) {
    return res.status(400).json({
      error: "Foydalanuvchi topilmadi"
    });
  }

  const isAdmin = String(user.id) === ADMIN_ID;

  if (!isAdmin) {
    try {
      if (!(await isChannelMember(user.id))) {
        return res.status(403).json({
          code: "CHANNEL_SUBSCRIPTION_REQUIRED",
          error: `Davom etish uchun ${CHANNEL} kanaliga obuna bo‘ling.`,
          channel_url: CHANNEL_URL,
        });
      }
    } catch (error) {
      console.error("Telegram channel membership check failed:", error);
      return res.status(503).json({
        error: "Obunani tekshirib bo‘lmadi. Bot kanal administratori ekanini tekshiring.",
      });
    }
  }

  // Railway/Vercel va boshqa hostinglarda mamlakat sarlavhasi farq qilishi mumkin.
  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
    const { data: previousUser, error: previousUserError } = await supabase
      .from("users").select("country_code,country_name,tier")
      .eq("telegram_id", user.id).maybeSingle();
    if (previousUserError) {
      console.error("Oldingi foydalanuvchi ma’lumotini olishda xato:", previousUserError);
      return res.status(500).json({ error: "Foydalanuvchi ma’lumoti olinmadi" });
    }
    const clientCountryCode = /^[A-Z]{2}$/.test(String(req.body?.countryCode || "").toUpperCase()) ? String(req.body.countryCode).toUpperCase() : null;
    const detectedCountryCode = String(req.headers["x-vercel-ip-country"] || req.headers["cf-ipcountry"] || clientCountryCode || (isAdmin ? "RU" : "")).toUpperCase() || null;
    const countryCode = detectedCountryCode || previousUser?.country_code || null;
    const countryName = detectedCountryCode ? getCountryName(detectedCountryCode) : (previousUser?.country_name || getCountryName(countryCode));
    const tier = countryCode ? getTier(countryCode) : Number(previousUser?.tier || 1);
    const { data, error } = await supabase
      .from("users")
      .upsert({ telegram_id: user.id, username: user.username || null, country_code: countryCode, country_name: countryName, tier }, { onConflict: "telegram_id" })
      .select(`
        telegram_id,
        username,
        balance,
        country_code,
        country_name,
        tier,
        referrals_count,
        referral_earnings,
        created_at
      `)
      .single();

    if (error) {
      console.error("Supabase xatosi:", error);
      return res.status(500).json({
        error: "Ma'lumot saqlanmadi"
      });
    }

    return res.status(200).json({
      ...data,
      created_at: data.created_at || null,
      balance_uzs: Number(data.balance || 0),
      referrals_count: Number(data.referrals_count || 0),
      referral_earnings: Number(data.referral_earnings || 0),
      admin: isAdmin
    });

  } catch (error) {
    console.error("API xatosi:", error);
    return res.status(500).json({
      error: "Server ichki xatosi"
    });
  }
}
