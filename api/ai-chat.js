import {
  DEEPSEEK_CHAT_MODEL,
  deepseekChat,
  deepseekTranscribe,
} from "./deepseek.js";
import { verifyTelegramInitData } from "./telegram-auth.js";
import { configuredProviders, experientialChat, ExperientialError, isExperiential } from "./_lib/experiential.js";

const json = (res, code, body) => res.status(code).json(body);

function decodeDataUrl(value) {
  const match = /^data:([^;]+);base64,([\s\S]+)$/.exec(value || "");
  if (!match) throw new Error("Fayl formati noto‘g‘ri.");
  const buffer = Buffer.from(match[2], "base64");
  if (!buffer.length || buffer.length > 8 * 1024 * 1024) {
    throw new Error("Biriktirma bo‘sh yoki 8 MB dan katta.");
  }
  return { mime: match[1].toLowerCase(), buffer };
}

function cleanHistory(history) {
  if (!Array.isArray(history)) return [];
  return history.slice(-20).map((item) => {
    if (!["user", "assistant"].includes(item?.role) || typeof item.content !== "string") {
      throw new Error("Suhbat tarixi noto‘g‘ri.");
    }
    return { role: item.role, content: item.content.slice(0, 12000) };
  });
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (req.method === "GET") return json(res, 200, { experiential: await configuredProviders() });
    if (req.method !== "POST") return json(res, 405, { error: "Method not allowed" });
    const body = req.body || {};
    if (!verifyTelegramInitData(body.initData)) {
      return json(res, 401, { error: "Telegram orqali tasdiqlanmagan." });
    }
    if (typeof body.message !== "string" || body.message.length > 12000) {
      return json(res, 400, { error: "Xabar juda uzun yoki noto‘g‘ri." });
    }
    const provider = body.provider ?? "deepseek";
    const viaExperiential = isExperiential(provider);
    if (!viaExperiential && provider !== "deepseek" && provider !== "claude") {
      return json(res, 400, { error: "Noma’lum AI modeli." });
    }

    const history = cleanHistory(body.history);
    const attachment = body.attachment;
    let prompt = body.message.trim();
    let image;

    if (attachment?.kind === "audio") {
      if (viaExperiential) return json(res, 400, { error: "Bu modelga matn yoki rasm yuboring." });
      const { mime, buffer } = decodeDataUrl(attachment.data);
      const transcript = await deepseekTranscribe({
        buffer,
        mime,
        filename: attachment.name,
      });
      prompt = [prompt, `Ovozli xabar matni: ${transcript}`].filter(Boolean).join("\n\n");
    } else if (attachment?.kind === "text") {
      const text = String(attachment.text || "").slice(0, 60000);
      if (!text.trim()) throw new Error("Biriktirilgan matnli fayl bo‘sh.");
      prompt = [
        prompt,
        `Biriktirilgan fayl: ${String(attachment.name || "fayl").slice(0, 150)}\n\n${text}`,
      ].filter(Boolean).join("\n\n");
    } else if (attachment?.kind === "image") {
      image = decodeDataUrl(attachment.data);
      if (!image.mime.startsWith("image/")) throw new Error("Faqat rasm fayli yuboring.");
    } else if (attachment) {
      throw new Error("Bu fayl turi qo‘llanmaydi. Rasm, matn yoki mos ovozli fayl yuboring.");
    }

    if (!prompt && !image) return json(res, 400, { error: "Xabar yoki fayl yuboring." });
    const content = [];
    if (prompt) content.push({ type: "text", text: prompt });
    if (image) {
      content.push({
        type: "image_url",
        image_url: {
          url: `data:${image.mime};base64,${image.buffer.toString("base64")}`,
        },
      });
    }
    const messages = [
      ...history,
      { role: "user", content: image ? content : prompt },
    ];
    let reply;
    if (viaExperiential) {
      reply = await experientialChat(provider, messages);
    } else if (provider === "claude") {
      const key = process.env.ANTHROPIC_API_KEY || process.env.CLAUDE_API_KEY;
      if (!key) throw new Error("Claude API kaliti topilmadi. Railway Variables’da ANTHROPIC_API_KEY yoki CLAUDE_API_KEY kiriting.");
      const claudeMessages = messages.map((item) => ({
        role: item.role,
        content: typeof item.content === "string"
          ? item.content
          : item.content.map((part) => part.type === "text"
            ? { type: "text", text: part.text }
            : ({ type: "image", source: {
                type: "base64",
                media_type: part.image_url.url.match(/^data:([^;]+);base64,/)?.[1] || "image/jpeg",
                data: part.image_url.url.split(",")[1] || "",
              } })),
      }));
      const response = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": key,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-5-20250929",
          max_tokens: 2048,
          messages: claudeMessages,
        }),
        signal: AbortSignal.timeout(90000),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        const message = String(result.error?.message || "Claude API so‘rovi bajarilmadi.")
          .replaceAll(key, "[REDACTED]").slice(0, 500);
        throw new Error("Claude API xatosi (" + response.status + "): " + message);
      }
      reply = (result.content || []).filter((part) => part.type === "text").map((part) => part.text).join("\\n").trim();
      if (!reply) throw new Error("Claude bo‘sh javob qaytardi.");
    } else {
      reply = await deepseekChat({
        model: DEEPSEEK_CHAT_MODEL,
        messages,
        temperature: 0.7,
        maxTokens: 2048,
      });
    }
    return json(res, 200, { reply });
  } catch (error) {
    if (error instanceof ExperientialError) return json(res, error.status, { error: error.message });
    console.error("[AI chat] So‘rov bajarilmadi:", error.message);
    return json(res, 500, { error: error.message || "AI so‘rovi bajarilmadi." });
  }
}
