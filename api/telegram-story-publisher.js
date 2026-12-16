const CHANNEL = "@Vibe_uz9";

export function isTelegramStoryPublisherConfigured() {
  const endpoint = process.env.TELEGRAM_STORIES_PUBLISHER_URL;
  if (!endpoint || !process.env.TELEGRAM_STORIES_PUBLISHER_TOKEN) return false;
  try {
    return new URL(endpoint).protocol === "https:";
  } catch {
    return false;
  }
}

export async function publishTelegramStory({ mediaUrl, caption }) {
  const endpoint = process.env.TELEGRAM_STORIES_PUBLISHER_URL;
  const token = process.env.TELEGRAM_STORIES_PUBLISHER_TOKEN;
  if (!endpoint || !token) {
    throw new Error("TDLib/MTProto Stories publisher sozlanmagan; Story joylanmadi.");
  }

  let parsed;
  try {
    parsed = new URL(endpoint);
  } catch {
    throw new Error("TELEGRAM_STORIES_PUBLISHER_URL noto‘g‘ri.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("Stories publisher faqat HTTPS orqali sozlanishi kerak.");
  }
  if (typeof mediaUrl !== "string" || !mediaUrl.startsWith("https://")) {
    throw new Error("Story uchun ishonchli HTTPS media URL yo‘q.");
  }

  const response = await fetch(parsed, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ chat_id: CHANNEL, media_url: mediaUrl, caption }),
    signal: AbortSignal.timeout(120000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.ok !== true) {
    throw new Error(`TDLib/MTProto publisher xatosi (${response.status}).`);
  }
  return result;
}
