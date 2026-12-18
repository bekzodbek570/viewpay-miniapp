// Only these free routes are available in the Mini App. Never retry a paid slug.
const routes = new Map([
  ["gpt", "gpt-6-luna:free"],
  ["flash", "deepseek-v4.1-flash-1017:free"],
]);

function apiKey() {
  return process.env.EXPERIENTIAL_API_KEY?.trim() || process.env.EXPLABS_API_KEY?.trim();
}

export function configuredProviders() {
  return apiKey() ? [...routes.keys()] : [];
}

export function isExperiential(provider) {
  return routes.has(provider);
}

export class ExperientialError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function upstreamError(status, code) {
  if (code === "free_tier_requires_payment") {
    return new ExperientialError(503, "Experiential Labs’da bepul tarifni faollashtirish uchun kartani tasdiqlash kerak.");
  }
  if (code === "free_limit_reached") {
    return new ExperientialError(429, "Bepul limit tugadi. Limit yangilangach qayta urinib ko‘ring.");
  }
  if (status === 429) return new ExperientialError(429, "So‘rovlar ko‘paydi. Bir daqiqadan so‘ng qayta urinib ko‘ring.");
  if (status === 401) return new ExperientialError(503, "Experiential Labs API kalitini qabul qilmadi.");
  if ([402, 403, 404].includes(status)) {
    return new ExperientialError(503, "Bu model uchun bepul kirish mavjud emas. Boshqa modelni tanlang.");
  }
  if ([400, 413, 422].includes(status)) {
    return new ExperientialError(400, "Xabarni qisqartiring yoki biriktirmasiz yuborib ko‘ring.");
  }
  return new ExperientialError(502, "Experiential Labs javob bermadi. Keyinroq qayta urinib ko‘ring.");
}

export async function experientialChat(provider, messages) {
  const model = routes.get(provider);
  if (!model) throw new ExperientialError(400, "Noma’lum AI modeli.");
  const key = apiKey();
  if (!key) throw new ExperientialError(503, "Experiential Labs hali ulanmagan.");

  let response, data;
  try {
    response = await fetch("https://api.experientiallabs.ai/v1/chat/completions", {
      method: "POST",
      redirect: "error",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, messages, max_tokens: 2048, stream: false }),
      signal: AbortSignal.timeout(90000),
    });
    data = await response.json().catch(() => null);
  } catch {
    // Transport errors and provider messages can contain request headers.
    throw upstreamError(502);
  }
  if (!response.ok || data?.error) throw upstreamError(response.status, data?.error?.code);
  const reply = data?.choices?.[0]?.message?.content;
  if (typeof reply !== "string" || !reply.trim()) throw upstreamError(502);
  return reply.trim();
}
