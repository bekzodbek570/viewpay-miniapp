import { createHmac } from "node:crypto";

export const TELEGRAM_WEBHOOK_DOMAIN = "viewpay-production.up.railway.app";
export const TELEGRAM_WEBHOOK_URL = `https://${TELEGRAM_WEBHOOK_DOMAIN}`;

// The setter and receiver must share a secret even when no override is set.
export function telegramWebhookSecret(token) {
  return process.env.TELEGRAM_WEBHOOK_SECRET ||
    createHmac("sha256", token).update("vibe-telegram-webhook-v1").digest("hex");
}

function hostname(value) {
  const input = String(value || "").trim();
  if (!input) return "";
  try {
    return new URL(input.includes("://") ? input : `https://${input}`).hostname.toLowerCase();
  } catch {
    return "";
  }
}

export function isTelegramWebhookOwner(railwayPublicDomain, appUrl) {
  const railwayDomain = String(railwayPublicDomain || "").trim();
  const domain = railwayDomain ? hostname(railwayDomain) : hostname(appUrl);
  return domain === TELEGRAM_WEBHOOK_DOMAIN;
}
