export const TELEGRAM_WEBHOOK_DOMAIN = "viewpay-production.up.railway.app";
export const TELEGRAM_WEBHOOK_URL = `https://${TELEGRAM_WEBHOOK_DOMAIN}`;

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
