const A1_API_BASE = "https://apia1.com/api/v1";

function redact(value, key) {
  return String(value || "A1 API xatosi")
    .replaceAll(key, "[REDACTED]")
    .replace(/Bearer\s+\S+/gi, "Bearer [REDACTED]")
    .slice(0, 1000);
}

async function request(path, { method = "GET", body, timeout = 90000 } = {}) {
  const key = process.env.CLAUDE_API_KEY;
  if (!key) throw new Error("Railway Variables’da CLAUDE_API_KEY sozlanmagan.");

  let response;
  try {
    response = await fetch(`${A1_API_BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(timeout),
    });
  } catch (error) {
    console.error("[A1] Ulanish xatosi:", redact(error.message, key));
    throw new Error("A1 API’ga ulanib bo‘lmadi.");
  }

  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = redact(result.error?.message || result.message, key);
    console.error("[A1] API so‘rovi xatosi:", response.status, message);
    throw new Error(`A1 API xatosi (${response.status}): ${message}`);
  }
  return result;
}

export async function a1ClaudeChat({
  messages,
  maxTokens = 2048,
  temperature = 0.7,
  responseFormat,
}) {
  const model = process.env.CLAUDE_MODEL_ID?.trim();
  if (!model || !/claude/i.test(model) || !/sonnet/i.test(model)) {
    throw new Error(
      "A1 katalogidagi Claude Sonnet model ID’sini Railway’da CLAUDE_MODEL_ID sifatida sozlang."
    );
  }
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new Error("A1 uchun suhbat xabarlari kiritilmagan.");
  }

  const result = await request("/chat/completions", {
    method: "POST",
    body: {
      model,
      messages,
      max_tokens: maxTokens,
      temperature,
      ...(responseFormat ? { response_format: responseFormat } : {}),
      stream: false,
    },
  });
  const content = result.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("A1 Claude bo‘sh javob qaytardi.");
  }
  return content;
}

function findMediaUrl(value) {
  if (typeof value === "string" && /^https:\/\/\S+$/i.test(value)) return value;
  if (!value || typeof value !== "object") return null;
  for (const key of ["url", "image_url", "media_url", "download_url"]) {
    const found = findMediaUrl(value[key]);
    if (found) return found;
  }
  for (const key of ["output", "result", "data", "images", "image"]) {
    const found = findMediaUrl(value[key]);
    if (found) return found;
  }
  return null;
}

export async function a1GenerateImage({ prompt }) {
  const model = process.env.A1_IMAGE_MODEL_ID?.trim();
  if (!model) {
    throw new Error(
      "A1 rasm modeli sozlanmagan. Model katalogidan tanlab A1_IMAGE_MODEL_ID ni kiriting."
    );
  }
  if (typeof prompt !== "string" || !prompt.trim()) {
    throw new Error("Rasm yaratish uchun prompt kiritilmagan.");
  }

  let result = await request("/media", {
    method: "POST",
    body: {
      model,
      input: { prompt: prompt.trim().slice(0, 2000), aspect_ratio: "9:16" },
    },
    timeout: 120000,
  });

  const id = result.id || result.data?.id || result.task_id;
  if (id && !findMediaUrl(result)) {
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const status = String(result.status || result.data?.status || "").toLowerCase();
      if (["failed", "error"].includes(status)) {
        throw new Error("A1 rasm yaratishni yakunlay olmadi.");
      }
      if (["completed", "succeeded", "success"].includes(status)) break;
      await new Promise((resolve) => setTimeout(resolve, 2000));
      result = await request(`/media/${encodeURIComponent(id)}`, { timeout: 30000 });
    }
  }

  const mediaUrl = findMediaUrl(result);
  if (!mediaUrl) throw new Error("A1 rasm natijasida HTTPS media URL topilmadi.");
  return mediaUrl;
}
