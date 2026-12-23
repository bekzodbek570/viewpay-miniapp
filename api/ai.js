import {allowAI,tooMany} from './_lib/request-security.js';
import { DEEPSEEK_CHAT_MODEL, deepseekChat } from "./deepseek.js";
import { verifyTelegramInitData } from "./telegram-auth.js";
import siteTranslateHandler from "./site-translate.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  if(req.siteNative===true&&req.siteViewer?.id&&req.vibeLegacyTranslation){req.body=req.vibeLegacyTranslation;return siteTranslateHandler(req,res);}
  try {
    const account=verifyTelegramInitData(req.body?.initData);
    if (!account) {
      return res.status(401).json({ error: "Telegram orqali tasdiqlanmagan." });
    }
    if(!allowAI(account.id))return tooMany(res);
    const messages = req.body?.messages;
    if (!Array.isArray(messages) || messages.length === 0 || messages.length > 12) {
      return res.status(400).json({ error: "AI uchun xabarlar noto‘g‘ri." });
    }
    const cleanMessages = messages.map((item) => {
      if (!["user", "assistant"].includes(item?.role) ||
        typeof item.content !== "string" ||
        !item.content.trim() ||
        item.content.length > 12000) {
        throw new Error("AI xabari bo‘sh yoki juda uzun.");
      }
      return { role: item.role, content: item.content };
    });

    const answer = await deepseekChat({
      model: DEEPSEEK_CHAT_MODEL,
      messages: cleanMessages,
      temperature: 0.7,
      maxTokens: 2048,
    });
    return res.status(200).json({ answer });
  } catch (error) {
    console.error("[AI] So‘rov bajarilmadi:", error.message);
    return res.status(500).json({ error: error.message || "AI so‘rovi bajarilmadi." });
  }
}
