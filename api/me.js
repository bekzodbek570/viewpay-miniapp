
import crypto from "crypto";
import { createClient } from "@supabase/supabase-js";

const ADMIN_ID = "8728511614";

const EUROPE = new Set([
  "AL","AD","AT","BY","BE","BA","BG","HR","CY","CZ",
  "DK","EE","FI","FR","DE","GR","HU","IS","IE","IT",
  "XK","LV","LI","LT","LU","MT","MD","MC","ME","NL",
  "MK","NO","PL","PT","RO","RU","SM","RS","SK","SI",
  "ES","SE","CH","UA","GB","VA"
]);

const ASIA = new Set([
  "AF","AM","AZ","BH","BD","BT","BN","KH","CN","GE",
  "IN","ID","IR","IQ","IL","JP","JO","KZ","KW","KG",
  "LA","LB","MY","MV","MN","MM","NP","KP","KR","LK",
  "SY","TW","TJ","TH","TL","TR","TM","AE","UZ","VN","YE"
]);

function getTier(code) {
  if (EUROPE.has(code)) return 1;
  if (ASIA.has(code)) return 2;
  return 3;
}

function getCountryName(code) {
  if (!code) return null;

  try {
    return new Intl.DisplayNames(
      ["uz"],
      { type: "region" }
    ).of(code) || code;
  } catch {
    return code;
  }
}

function getClientIP(req) {
  const forwarded = req.headers["x-forwarded-for"];

  if (forwarded) {
    return String(forwarded).split(",")[0].trim();
  }

  return String(req.headers["x-real-ip"] || "").trim();
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({
      error: "POST kerak"
    });
  }

  const {
    TELEGRAM_BOT_TOKEN,
    SUPABASE_URL,
    SUPABASE_SECRET_KEY,
    IPAPI_KEY
  } = process.env;

  if (
    !TELEGRAM_BOT_TOKEN ||
    !SUPABASE_URL ||
    !SUPABASE_SECRET_KEY
  ) {
    return res.status(500).json({
      error: "Server sozlamalari yetishmaydi"
    });
  }

  const { initData } = req.body || {};

  if (!initData) {
    return res.status(400).json({
      error: "Telegram ma'lumoti topilmadi"
    });
  }

  // Telegram Mini App ma'lumotini tekshirish
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  params.delete("hash");

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secret = crypto
    .createHmac("sha256", "WebAppData")
    .update(TELEGRAM_BOT_TOKEN)
    .digest();

  const calculated = crypto
    .createHmac("sha256", secret)
    .update(dataCheckString)
    .digest("hex");

  const received = Buffer.from(hash || "", "hex");
  const expected = Buffer.from(calculated, "hex");

  if (
    !hash ||
    received.length !== expected.length ||
    !crypto.timingSafeEqual(received, expected)
  ) {
    return res.status(403).json({
      error: "Telegram tekshiruvi xato"
    });
  }

  // Telegram ma'lumotining amal qilish muddatini tekshirish
  const authDate = Number(params.get("auth_date"));

  if (
    !authDate ||
    Date.now() / 1000 - authDate > 86400 ||
    authDate > Date.now() / 1000 + 60
  ) {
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

  // VPN / Proxy / Tor himoyasi
  // Admin uchun vaqtinchalik istisno
  if (!isAdmin) {
    if (!IPAPI_KEY) {
      return res.status(503).json({
        error: "IP tekshiruv kaliti sozlanmagan"
      });
    }

    const clientIP = getClientIP(req);

    if (!clientIP) {
      return res.status(503).json({
        error: "IP manzilni aniqlab bo'lmadi"
      });
    }

    try {
      const ipResponse = await fetch(
        `https://api.ipapi.is/?q=${encodeURIComponent(clientIP)}`,
        {
          headers: {
            Authorization: `Bearer ${IPAPI_KEY}`
          },
          signal: AbortSignal.timeout(7000)
        }
      );

      if (!ipResponse.ok) {
        throw new Error("IP tekshiruv xatosi");
      }

      const ipData = await ipResponse.json();

      if (ipData.error) {
        throw new Error("IP tekshiruv natijasi xato");
      }

      const isBlocked =
        Boolean(ipData.is_vpn) ||
        Boolean(ipData.is_proxy) ||
        Boolean(ipData.is_tor);

      if (isBlocked) {
        return res.status(403).json({
          blocked: true,
          fake_location: true,
          error: "Soxta joylashuv aniqlandi!",
          message: "VPN yoki Proxy aniqlandi. VPN'ni o'chirib qayta kiring."
        });
      }
    } catch (error) {
      console.error("IP tekshiruv:", error);

      return res.status(503).json({
        blocked: false,
        verification_error: true,
        error: "Joylashuvni tekshirish vaqtincha ishlamayapti. Qayta urinib ko'ring."
      });
    }
  }

  // Mamlakatni aniqlash
  const countryCode = String(
    req.headers["x-vercel-ip-country"] || ""
  ).toUpperCase() || null;

  const countryName = getCountryName(countryCode);
  const tier = countryCode ? getTier(countryCode) : null;

  // Supabase bazasi
  const supabase = createClient(
    SUPABASE_URL,
    SUPABASE_SECRET_KEY
  );

  const { data, error } = await supabase
    .from("users")
    .upsert({
      telegram_id: user.id,
      username: user.username || null,
      country_code: countryCode,
      country_name: countryName,
      tier
    }, {
      onConflict: "telegram_id"
    })
    .select(`
      telegram_id,
      username,
      balance,
      country_code,
      country_name,
      tier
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
    admin: isAdmin
  });
}
