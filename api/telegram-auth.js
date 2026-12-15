import crypto from "node:crypto";

export function verifyTelegramInitData(initData, botToken = process.env.TELEGRAM_BOT_TOKEN || process.env.BOT_TOKEN) {
  if (typeof initData !== "string" || !initData || !botToken) return null;

  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!/^[a-f\d]{64}$/i.test(hash || "")) return null;
  params.delete("hash");

  const checkString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const calculated = crypto.createHmac("sha256", secret).update(checkString).digest();
  const received = Buffer.from(hash, "hex");
  if (
    received.length !== calculated.length ||
    !crypto.timingSafeEqual(received, calculated)
  ) return null;

  const authDate = Number(params.get("auth_date"));
  const now = Date.now() / 1000;
  if (!authDate || now - authDate > 86400 || authDate > now + 60) return null;

  try {
    const user = JSON.parse(params.get("user") || "null");
    return user && typeof user.id === "number" ? user : null;
  } catch {
    return null;
  }
}
