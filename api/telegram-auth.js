import { verifyTelegramInitData as valid } from "./telegram-init.js";

export function verifyTelegramInitData(initData, botToken = process.env.TELEGRAM_BOT_TOKEN || process.env.BOT_TOKEN) {
  if (!valid(initData, botToken)) return null;
  try {
    const user = JSON.parse(new URLSearchParams(initData).get("user") || "null");
    return Number.isSafeInteger(user?.id) && user.id > 0 ? user : null;
  } catch { return null; }
}
