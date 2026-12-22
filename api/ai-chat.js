import {allowAI,tooMany} from './_lib/request-security.js';
import {
  DEEPSEEK_CHAT_MODEL,
  deepseekChat,
  deepseekTranscribe,
} from "./deepseek.js";
import { verifyTelegramInitData } from "./telegram-auth.js";
import { TELEGRAM_WEBHOOK_URL } from "./telegram-webhook-owner.js";
import { configuredProviders, experientialChat, ExperientialError, isExperiential } from "./_lib/experiential.js";

const json = (res, code, body) => res.status(code).json(body);

// Older Telegram shortcuts still open this deployment. Only the canonical
// Vibe server holds the provider keys. Never choose a destination from a request.
const legacyDomain = "viewpay-miniapp-production-5c19f623.up.railway.app";
function useMainChat() {
  return process.env.RAILWAY_PUBLIC_DOMAIN === legacyDomain ||
    (!process.env.RAILWAY_PUBLIC_DOMAIN && process.env.RAILWAY_SERVICE_ID === "b79b7d40-480a-46a8-b910-691699fe18c9");
}

async function mainChat(res, request) {
  try {
    const response = await fetch(TELEGRAM_WEBHOOK_URL + "/api/ai-chat", {
      method: request ? "POST" : "GET",
      ...(request && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(request) }),
      redirect: "error",
      signal: AbortSignal.timeout(request ? 120000 : 15000),
    });
    const data = await response.json();
    if (!response.ok && typeof data?.error === "string") {
      return json(res, response.status, { error: data.error, code: data.code });
    }
    if (response.ok && !request && Array.isArray(data?.experiential)) {
      return json(res, 200, { experiential: data.experiential.filter(isExperiential) });
    }
    if (response.ok && request && typeof data?.reply === "string" && data.reply.trim()) {
      return json(res, 200, { reply: data.reply });
    }
  } catch { /* Do not log request data or retry a user's POST. */ }
  return json(res, 502, { error: "AI serveriga ulanib bo‘lmadi. Qayta urinib ko‘ring." });
}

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
    if (req.method === "GET") {
      if (useMainChat()) return mainChat(res);
      return json(res, 200, { experiential: await configuredProviders() });
    }
    if (req.method !== "POST") return json(res, 405, { error: "Method not allowed" });
    const body = req.body || {};
    const account=verifyTelegramInitData(body.initData);
    if (!account) {
      return json(res, 401, { error: "Telegram orqali tasdiqlanmagan." });
    }
    if(!allowAI(account.id))return tooMany(res);
    if (typeof body.message !== "string" || body.message.length > 12000) {
      return json(res, 400, { error: "Xabar juda uzun yoki noto‘g‘ri." });
    }
    const provider = body.provider ?? "deepseek";
    const viaExperiential = isExperiential(provider);
    if (!viaExperiential && (provider !== "deepseek" || body.scope === 'talaba')) {
      return json(res, 400, { error: "Noma’lum AI modeli." });
    }

    const history = cleanHistory(body.history);
    const attachment = body.attachment;
    const student = viaExperiential && body.scope === 'talaba';
    if (useMainChat()) {
      return mainChat(res, { provider, initData: body.initData, message: body.message, history, attachment,
        ...(student && {scope:'talaba', retry:body.retry === true}) });
    }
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
    if (student) {
      // Bound each free attempt and stop work if the Mini App cancels it.
      const controller = new AbortController();
      const abort = () => controller.abort();
      const timer = setTimeout(abort, 40000);
      res.once?.('close', abort);
      try {
        reply = await experientialChat(provider, messages, {
          studentSignal: controller.signal, retry: body.retry === true,
        });
      } finally {
        clearTimeout(timer);
        res.off?.('close', abort);
      }
    } else if (viaExperiential) {
      reply = await experientialChat(provider, messages);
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
    if (error instanceof ExperientialError) return json(res, error.status, { error: error.message, code: error.code });
    console.error("[AI chat] So‘rov bajarilmadi:", error.message);
    return json(res, 500, { error: error.message || "AI so‘rovi bajarilmadi." });
  }
}
