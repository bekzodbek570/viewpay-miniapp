
    // START — AVVAL JAVOB, KEYIN SUPABASE
    if (u.message?.text?.startsWith("/start")) {
      const m = u.message;

      // 1. Foydalanuvchiga darhol javob beramiz
      await send(
        m.chat.id,
        "👋 ViewPay botiga xush kelibsiz!\n\n" +
        "Davom etish uchun @Bkbloger kanaliga obuna bo'ling.",
        {
          inline_keyboard: [
            [
              {
                text: "📢 Kanalga obuna bo'lish",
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

      // 2. Supabase amallari alohida bajariladi
      const parts = m.text.trim().split(/\s+/);
      const payload = parts[1] || "";

      const referrerId = /^\d+$/.test(payload)
        ? Number(payload)
        : null;

      try {
        const { error } = await db.rpc("register_viewpay_user", {
          p_telegram_id: m.from.id,
          p_username: m.from.username || null,
          p_referrer_id: referrerId
        });

        if (error) {
          console.error("Register user error:", error);
        }
      } catch (e) {
        console.error("Register exception:", e);
      }

      // 3. Vibe bot foydalanuvchisi
      if (m.chat.type === "private") {
        try {
          const { error } = await db
            .from("vibe_bot_users")
            .upsert(
              {
                telegram_id: String(m.from.id),
                chat_id: m.chat.id,
                updated_at: new Date().toISOString()
              },
              { onConflict: "telegram_id" }
            );

          if (error) console.error("Vibe user error:", error);
        } catch (e) {
          console.error("Vibe exception:", e);
        }

        // 4. YouTube obunachisi
        try {
          const { error } = await db
            .from("youtube_subscribers")
            .upsert(
              {
                chat_id: m.chat.id,
                telegram_id: m.from.id,
                enabled: true
              },
              { onConflict: "chat_id" }
            );

          if (error) console.error("YouTube error:", error);
        } catch (e) {
          console.error("YouTube exception:", e);
        }
      }

      return res.status(200).send("OK");
    }
