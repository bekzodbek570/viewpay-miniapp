export const DEEPSEEK_API_BASE = "https://api.deepseek.com";
export const DEEPSEEK_CHAT_MODEL = "deepseek-flash";
export const DEEPSEEK_CODING_MODEL = "deepseek-v4-pro";

const ALLOWED_MODELS = new Set([DEEPSEEK_CHAT_MODEL, DEEPSEEK_CODING_MODEL]);

function safeMessage(value, key) {
  const message = String(value || "Noma’lum DeepSeek API xatosi")
    .replaceAll(key, "[REDACTED]")
    .replace(/Bearer\s+\S+/gi, "Bearer [REDACTED]")
    .slice(0, 1000);
  return message;
}

async function requestJson(path, options) {
  const key = process.env.DEEPSEEK_API_KEY;
  if (!key) throw new Error("Railway Variables’da DEEPSEEK_API_KEY sozlanmagan.");

  let response;
  try {
    response = await fetch(`${DEEPSEEK_API_BASE}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${key}`,
        ...options.headers,
      },
      signal: options.signal || AbortSignal.timeout(90000),
    });
  } catch (error) {
    const message = safeMessage(error.message, key);
    console.error("[DeepSeek] Ulanish xatosi", { path, message });
    throw new Error("DeepSeek API’ga ulanib bo‘lmadi. Keyinroq qayta urinib ko‘ring.");
  }

  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = safeMessage(result.error?.message || result.message, key);
    const rawCode = result.error?.code || result.code;
    console.error("[DeepSeek] API so‘rovi xatosi", {
      path,
      status: response.status,
      code: rawCode == null ? null : safeMessage(rawCode, key),
      message,
    });
    throw new Error(`DeepSeek API xatosi (${response.status}): ${message}`);
  }
  return result;
}

export async function deepseekChat({
  model = DEEPSEEK_CHAT_MODEL,
  messages,
  maxTokens = 2048,
  temperature = 0.7,
  responseFormat,
}) {
  if (!ALLOWED_MODELS.has(model)) throw new Error("DeepSeek modeli ruxsat etilmagan.");
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new Error("DeepSeek uchun suhbat xabarlari kiritilmagan.");
  }

  const result = await requestJson("/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages,
      max_tokens: maxTokens,
      temperature,
      ...(responseFormat ? { response_format: responseFormat } : {}),
      stream: false,
    }),
  });
  const content = result.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("DeepSeek bo‘sh javob qaytardi.");
  }
  return content;
}

export async function deepseekTranscribe({ buffer, mime, filename }) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error("Ovozli fayl bo‘sh yoki noto‘g‘ri.");
  }
  if (buffer.length > 8 * 1024 * 1024) {
    throw new Error("DeepSeek ovozli xabarlar uchun 8 MB gacha fayl qabul qiladi.");
  }
  if (!["audio/ogg", "audio/wav", "audio/x-wav", "audio/wave"].includes(mime)) {
    throw new Error("DeepSeek ASR faqat OGG/Opus yoki WAV formatini qabul qiladi.");
  }

  const form = new FormData();
  const extension = mime === "audio/ogg" ? "ogg" : "wav";
  form.append(
    "file",
    new Blob([buffer], { type: mime }),
    filename || `voice.${extension}`
  );
  const result = await requestJson("/v1/tools/asr", {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(10 * 60 * 1000),
  });
  if (typeof result.text !== "string" || !result.text.trim()) {
    throw new Error("DeepSeek ovozdan matn ajrata olmadi.");
  }
  return result.text.trim();
}
