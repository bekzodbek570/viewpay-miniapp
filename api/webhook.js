
import { createClient } from "@supabase/supabase-js";

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const CHANNEL = "@Bkbloger";
const APP_URL = "https://viewpay-miniapp.vercel.app";

const db = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY
);

async function tg(method, body) {
  const r = await fetch(
    `https://api.telegram.org/bot${BOT_TOKEN}/${method}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store"
    }
  );

  const d = await r.json();

  if (!r.ok || !d.ok) {
    throw new Error(d.description || "Telegram API xatosi");
  }

  return d;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).send("Method not allowed");
  }

  if (
    !BOT_TOKEN ||
    !process.env.SUPABASE_URL ||
    !process.env.SUPABASE_SECRET_KEY
  ) {
    return res.status(500).send("Server sozlamalari yetishmaydi");
  }

  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;

  if (
    secret &&
    req.headers["x-telegram-bot-api-secret-token"] !== secret
  ) {
    return res.status(403).send("Forbidden");
  }

  const u = req.body || {};

  try {
    if (u.message?.text?.startsWith("/start")) {
      const m = u.message;
      const parts = m.text.trim().split(/\s+/);
      const payload = parts[1] || "";

      const referrerId = /^\d+$/.test(payload)
        ? Number(payload)
        : null;

      const { error } = await db.rpc("register_viewpay_user", {
        p_telegram_id: m.from.id,
        p_username: m.from.username || null,
        p_referrer_id: referrerId
      });

      if (error) throw error;

      await tg("sendMessage", {
        chat_id: m.chat.id,
        text:
          "👋 ViewPay botiga xush kelibsiz!\n\n" +
          "Davom etish uchun @Bkbloger kanaliga obuna bo‘ling va tekshiring.",
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: "📢 Kanalga obuna bo‘lish",
                url: "https://t.me/Bkbloger"
              }
            ],
            [
              {
                text: "✅ Obunani tekshirish",
                callback_data: "check_subscription"
              }
            ]
          ]
        }
      });
    }

    if (u.callback_query?.data === "check_subscription") {
      const q = u.callback_query;

      const member = await tg("getChatMember", {
        chat_id: CHANNEL,
        user_id: q.from.id
      });

      if (
        !["member", "administrator", "creator"].includes(
          member.result?.status
        )
      ) {
        await tg("answerCallbackQuery", {
          callback_query_id: q.id,
          text: "Avval @Bkbloger kanaliga obuna bo‘ling!",
          show_alert: true
        });
      } else {
        await tg("answerCallbackQuery", {
          callback_query_id: q.id,
          text: "Obuna tasdiqlandi!"
        });

        await tg("sendMessage", {
          chat_id: q.message.chat.id,
          text: "🎉 Obunangiz tasdiqlandi! ViewPay Mini App'ni oching.",
          reply_markup: {
            inline_keyboard: [
              [
                {
                  text: "🚀 ViewPay'ni ochish",
                  web_app: { url: APP_URL }
                }
              ]
            ]
          }
        });
      }
    }

    return res.status(200).send("OK");
  } catch (e) {
    console.error("Webhook error:", e);
    return res.status(500).send("Webhook processing failed");
  }
}
