
import { createClient } from "@supabase/supabase-js";

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const CHANNEL = "@Bkbloger";
const APP_URL = "https://viewpay-miniapp.vercel.app";

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY
);

async function telegram(method, body) {
  const response = await fetch(
    `https://api.telegram.org/bot${BOT_TOKEN}/${method}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }
  );

  return response.json();
}

async function sendMessage(chatId, text, keyboard) {
  return telegram("sendMessage", {
    chat_id: chatId,
    text,
    reply_markup: keyboard
  });
}

async function checkMember(userId) {
  const result = await telegram("getChatMember", {
    chat_id: CHANNEL,
    user_id: userId
  });

  if (!result.ok) return false;

  return ["member", "administrator", "creator"].includes(
    result.result.status
  );
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).send("Method not allowed");
  }

  if (!BOT_TOKEN) {
    return res.status(500).send("Bot token sozlanmagan");
  }

  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;

  if (
    secret &&
    req.headers["x-telegram-bot-api-secret-token"] !== secret
  ) {
    return res.status(403).send("Forbidden");
  }

  const update = req.body;

  try {
    if (update.message?.text?.startsWith("/start")) {
      const message = update.message;
      const user = message.from;
      const chatId = message.chat.id;

      const parts = message.text.trim().split(/\s+/);
      const payload = parts[1] || "";
      const referrerId = /^\d+$/.test(payload)
        ? Number(payload)
        : null;

      const referral =
        referrerId && referrerId !== user.id
          ? referrerId
          : null;

      const { error } = await supabase
        .from("users")
        .upsert({
          telegram_id: user.id,
          username: user.username || null,
          referred_by: referral
        }, {
          onConflict: "telegram_id",
          ignoreDuplicates: true
        });

      if (error) throw error;

      await sendMessage(
        chatId,
        "👋 ViewPay botiga xush kelibsiz!\n\nDavom etish uchun @Bkbloger kanaliga obuna bo‘ling va obunani tekshiring.",
        {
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
      );
    }

    if (update.callback_query) {
      const query = update.callback_query;
      const userId = query.from.id;
      const chatId = query.message.chat.id;

      if (query.data === "check_subscription") {
        const member = await checkMember(userId);

        if (!member) {
          await telegram("answerCallbackQuery", {
            callback_query_id: query.id,
            text: "Avval @Bkbloger kanaliga obuna bo‘ling!",
            show_alert: true
          });

          return res.status(200).send("OK");
        }

        await telegram("answerCallbackQuery", {
          callback_query_id: query.id,
          text: "Obuna tasdiqlandi!"
        });

        await sendMessage(
          chatId,
          "🎉 Obunangiz tasdiqlandi!\n\nViewPay Mini App'ni ochishingiz mumkin.",
          {
            inline_keyboard: [
              [
                {
                  text: "🚀 ViewPay'ni ochish",
                  web_app: { url: APP_URL }
                }
              ]
            ]
          }
        );
      }
    }

    return res.status(200).send("OK");
  } catch (error) {
    console.error("Webhook error:", error);
    return res.status(500).send("Server error");
  }
}
