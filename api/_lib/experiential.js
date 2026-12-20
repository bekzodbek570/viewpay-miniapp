// Only these free routes are available in the Mini App. Never retry a paid slug.
const candidates = new Map([
  ["gpt", ["gpt-6-luna:free"]],
  ["flash", [
    "deepseek-flash-latest:free",
    "deepseek-v4.1-flash-1214:free",
    "deepseek-v4.1-flash:free",
    "deepseek-v4.1-flash-1017:free",
  ]],
]);

function apiKey() {
  return process.env.EXPERIENTIAL_API_KEY?.trim() || process.env.EXPLABS_API_KEY?.trim();
}

async function loadRoutes(key) {
  let response, body;
  try {
    response = await fetch("https://api.experientiallabs.ai/v1/models", {
      headers: { Authorization: `Bearer ${key}` },
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
    body = await response.json().catch(() => null);
  } catch {
    throw upstreamError(502);
  }
  if (!response.ok) throw upstreamError(response.status, body?.error?.code);
  if (!Array.isArray(body?.data)) throw upstreamError(502);
  const ids = new Set(body.data.map(item => item?.id));
  const routes = new Map();
  for (const [provider, options] of candidates) {
    const model = options.find(id => ids.has(id));
    if (model) routes.set(provider, model);
  }
  // Only names from the allowlist above may be logged.
  console.info("[Experiential] Free models:", [...routes.values()].join(", ") || "none");
  return routes;
}

// Share one catalog lookup between the menu and chat requests for this key.
let catalog;
function availableRoutes(key, retry=false) {
  if (!catalog || catalog.key !== key || catalog.expires <= Date.now() || (retry && catalog.failed)) {
    const entry = { key, expires: Date.now() + 300000 };
    entry.routes = loadRoutes(key).then(routes => {
      if (routes.size < candidates.size) entry.expires = Date.now() + 15000;
      return routes;
    }).catch(error => {
      entry.expires = Date.now() + 15000;
      entry.failed = error.status === 502;
      throw error;
    });
    catalog = entry;
  }
  return catalog.routes;
}

export async function configuredProviders() {
  const key = apiKey();
  return key ? [...(await availableRoutes(key)).keys()] : [];
}

export function isExperiential(provider) {
  return candidates.has(provider);
}

export class ExperientialError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function upstreamError(status, code) {
  if (["free_tier_requires_payment", "card_required", "model_requires_payment"].includes(code)) {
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

export async function experientialChat(provider, messages, { studentSignal, retry } = {}) {
  if (!isExperiential(provider)) throw new ExperientialError(400, "Noma’lum AI modeli.");
  const key = apiKey();
  if (!key) throw new ExperientialError(503, "Experiential Labs hali ulanmagan.");
  const model = (await availableRoutes(key, retry)).get(provider);
  if (!model) throw new ExperientialError(503, 'Bu model hozir mavjud emas. Boshqa modelni tanlang.', 'MODEL_UNAVAILABLE');

  let response, data;
  try {
    response = await fetch("https://api.experientiallabs.ai/v1/chat/completions", {
      method: "POST",
      redirect: "error",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, messages, max_tokens: 2048, stream: false }),
      signal: studentSignal || AbortSignal.timeout(90000),
    });
    data = await response.json().catch(() => null);
  } catch {
    // Transport errors and provider messages can contain request headers.
    throw upstreamError(502);
  }
  if (!response.ok || data?.error) {
    if ([403, 404].includes(response.status) && catalog?.key === key) catalog = undefined;
    throw upstreamError(response.status, data?.error?.code);
  }
  if (studentSignal && data?.choices?.[0]?.finish_reason === 'length') {
    throw new ExperientialError(502, 'Javob oxirigacha kelmadi. Topshiriqni qisqartirib ko‘ring.', 'INCOMPLETE');
  }
  const reply = data?.choices?.[0]?.message?.content;
  if (typeof reply !== "string" || !reply.trim()) throw upstreamError(502);
  return reply.trim();
}
