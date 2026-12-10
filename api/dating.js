import crypto from "crypto";

const ADMIN_ID = "8728511614";

function validateTelegram(initData, botToken) {
  if (!initData || !botToken) return null;

  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;

  params.delete("hash");

  const checkString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secret = crypto
    .createHmac("sha256", "WebAppData")
    .update(botToken)
    .digest();

  const calculated = crypto
    .createHmac("sha256", secret)
    .update(checkString)
    .digest("hex");

  const a = Buffer.from(calculated, "hex");
  const b = Buffer.from(hash, "hex");

  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  const authDate = Number(params.get("auth_date") || 0);
  const now = Date.now() / 1000;

  if (!authDate || now - authDate > 86400 || authDate > now + 60) {
    return null;
  }

  try {
    const user = JSON.parse(params.get("user") || "null");
    return user?.id ? user : null;
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({ error: "POST kerak" });
  }

  try {
    const body =
      typeof req.body === "string"
        ? JSON.parse(req.body || "{}")
        : req.body || {};

    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const supabaseUrl = process.env.SUPABASE_URL;
    const serviceKey =
      process.env.SUPABASE_SECRET_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!botToken || !supabaseUrl || !serviceKey) {
      return res.status(500).json({
        error: "Server sozlamalari yetishmaydi"
      });
    }

    const user = validateTelegram(body.initData, botToken);

    if (!user?.id) {
      return res.status(401).json({
        error: "Telegram tekshiruvi xato"
      });
    }

    const me = String(user.id);
    const admin = me === ADMIN_ID;
    const base = supabaseUrl.replace(/\/$/, "") + "/rest/v1";

    const headers = {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json"
    };

    async function db(path, method = "GET", record, prefer) {
      const response = await fetch(`${base}/${path}`, {
        method,
        headers: {
          ...headers,
          ...(prefer ? { Prefer: prefer } : {})
        },
        ...(record !== undefined
          ? { body: JSON.stringify(record) }
          : {})
      });

      const raw = await response.text();

      if (!response.ok) {
        console.error("Supabase:", response.status, raw);
        throw new Error(`Supabase xatosi: ${response.status}`);
      }

      if (!raw) return [];

      try {
        return JSON.parse(raw);
      } catch {
        return [];
      }
    }

    const enc = v => encodeURIComponent(String(v));

    const makeProfileKey = id => {
      const payload = Buffer.from(String(id)).toString("base64url");
      const sig = crypto
        .createHmac("sha256", botToken)
        .update(payload)
        .digest("base64url");

      return payload + "." + sig;
    };

    const readProfileKey = key => {
      const [payload, sig] = String(key || "").split(".");
      if (!payload || !sig) return null;

      const expected = crypto
        .createHmac("sha256", botToken)
        .update(payload)
        .digest("base64url");

      const a = Buffer.from(sig);
      const b = Buffer.from(expected);

      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return null;
      }

      try {
        return Buffer.from(payload, "base64url").toString();
      } catch {
        return null;
      }
    };

    const pair = (a, b) => a < b ? [a, b] : [b, a];
    const action = String(body.admin_action || body.action || "");

    // ADMIN PANEL
    const adminActions = [
      "admin_list",
      "admin_hide",
      "admin_spam",
      "admin_delete",
      "admin_premium_request",
      "admin_premium_grant",
      "admin_premium_revoke"
    ];

    if (adminActions.includes(action)) {
      if (!admin) {
        return res.status(403).json({
          error: "Faqat administrator uchun"
        });
      }

      if (action === "admin_list") {
        const profiles = await db(
          "dating_profiles?select=telegram_id,telegram_username,display_name,age,gender,city,bio,is_active,is_spam,is_premium,premium_requested,premium_until,created_at,last_seen&telegram_id=neq.8728511614&order=created_at.desc&limit=200"
        );

        return res.status(200).json({
          success: true,
          profiles
        });
      }

      const target = String(body.target_id || "");

      if (!target || target === ADMIN_ID) {
        return res.status(400).json({
          error: "Profil ID noto‘g‘ri"
        });
      }

      const exists = await db(
        `dating_profiles?telegram_id=eq.${enc(target)}&select=telegram_id,is_spam`
      );

      if (!exists.length) {
        return res.status(404).json({
          error: "Profil topilmadi"
        });
      }

      if (action === "admin_hide") {
        const hidden = !!body.hidden;

        await db(
          `dating_profiles?telegram_id=eq.${enc(target)}`,
          "PATCH",
          { is_active: !hidden },
          "return=minimal"
        );

        return res.status(200).json({
          success: true,
          hidden
        });
      }

      if (action === "admin_spam") {
        const isSpam = !!body.is_spam;

        await db(
          `dating_profiles?telegram_id=eq.${enc(target)}`,
          "PATCH",
          {
            is_spam: isSpam,
            is_active: !isSpam
          },
          "return=minimal"
        );

        return res.status(200).json({
          success: true,
          is_spam: isSpam
        });
      }

      if (action === "admin_premium_request") {
        await db(
          `dating_profiles?telegram_id=eq.${enc(target)}`,
          "PATCH",
          { premium_requested: true },
          "return=minimal"
        );

        return res.status(200).json({
          success: true,
          premium_requested: true
        });
      }

      if (action === "admin_premium_grant") {
        const days = Math.max(
          1,
          Math.min(365, Number(body.days) || 30)
        );

        const until = new Date(
          Date.now() + days * 86400000
        ).toISOString();

        await db(
          `dating_profiles?telegram_id=eq.${enc(target)}`,
          "PATCH",
          {
            is_premium: true,
            premium_requested: false,
            premium_until: until
          },
          "return=minimal"
        );

        return res.status(200).json({
          success: true,
          is_premium: true,
          premium_until: until
        });
      }

      if (action === "admin_premium_revoke") {
        await db(
          `dating_profiles?telegram_id=eq.${enc(target)}`,
          "PATCH",
          {
            is_premium: false,
            premium_requested: false,
            premium_until: null
          },
          "return=minimal"
        );

        return res.status(200).json({
          success: true,
          is_premium: false
        });
      }

      if (action === "admin_delete") {
        const matchRows = await db(
          `dating_matches?or=(user_one.eq.${enc(target)},user_two.eq.${enc(target)})&select=id`
        );

        for (const match of matchRows) {
          await db(
            `dating_messages?match_id=eq.${enc(match.id)}`,
            "DELETE"
          );
        }

        await db(
          `dating_matches?or=(user_one.eq.${enc(target)},user_two.eq.${enc(target)})`,
          "DELETE"
        );

        await db(
          `dating_likes?or=(from_user.eq.${enc(target)},to_user.eq.${enc(target)})`,
          "DELETE"
        );

        await db(
          `dating_profiles?telegram_id=eq.${enc(target)}`,
          "DELETE"
        );

        return res.status(200).json({
          success: true,
          deleted: true
        });
      }
    }

    // ONLINE HEARTBEAT
    if (action === "heartbeat") {
      const now = new Date().toISOString();

      const rows = await db(
        `dating_profiles?telegram_id=eq.${enc(me)}&select=telegram_id`
      );

      if (rows.length) {
        await db(
          `dating_profiles?telegram_id=eq.${enc(me)}`,
          "PATCH",
          { last_seen: now },
          "return=minimal"
        );
      }

      return res.status(200).json({
        success: true,
        last_seen: now
      });
    }

    // PROFIL SAQLASH
    if (action === "profile") {
      const p = body.profile || {};

      const name = String(p.display_name || "").trim();
      const age = Number(p.age);
      const gender = String(p.gender || "");
      const city = String(p.city || "").trim();
      const bio = String(p.bio || "").trim();
      const looking = String(p.looking_for || "any");

      if (!Number.isInteger(age) || age < 18 || age > 99) {
        return res.status(400).json({
          error: "Yosh 18 dan 99 gacha bo‘lishi kerak"
        });
      }

      if (!["male", "female"].includes(gender)) {
        return res.status(400).json({
          error: "Jinsni tanlang"
        });
      }

      if (!["any", "men", "women"].includes(looking)) {
        return res.status(400).json({
          error: "Tanlov noto‘g‘ri"
        });
      }

      if (
        name.length < 2 ||
        name.length > 40 ||
        city.length < 2 ||
        city.length > 60 ||
        bio.length > 300
      ) {
        return res.status(400).json({
          error: "Profil ma'lumotlarini tekshiring"
        });
      }

      const oldProfile = await db(
        `dating_profiles?telegram_id=eq.${enc(me)}&select=is_spam`
      );

      if (oldProfile[0]?.is_spam) {
        return res.status(403).json({
          error: "Profilingiz spam sababli bloklangan"
        });
      }

      const saved = await db(
        "dating_profiles?on_conflict=telegram_id",
        "POST",
        {
          telegram_id: me,
          telegram_username: String(user.username || ""),
          display_name: name,
          age,
          gender,
          city,
          bio,
          looking_for: looking,
          is_active: true
        },
        "resolution=merge-duplicates,return=representation"
      );

      return res.status(200).json({
        success: true,
        profile: saved[0] || null
      });
    }

    // TANISHUV PROFILLARI
    if (action === "discover") {
      const requestedGender = String(body.gender || "any");
      const city = String(body.city || "");

      const mineRows = await db(
        `dating_profiles?telegram_id=eq.${enc(me)}&select=telegram_id,gender,looking_for`
      );

      const mine = mineRows[0];

      if (!mine) {
        return res.status(400).json({
          error: "Avval profilingizni saqlang"
        });
      }

      const params = new URLSearchParams({
        select: "telegram_id,display_name,age,gender,city,bio,looking_for,is_premium,last_seen",
        is_active: "eq.true",
        is_spam: "eq.false",
        telegram_id: `neq.${me}`,
        limit: "100"
      });

      if (
        requestedGender === "male" ||
        requestedGender === "female"
      ) {
        params.set("gender", `eq.${requestedGender}`);
      }

      if (city) {
        const safeCity = city.replace(/[,*()]/g, "");
        params.set("city", `ilike.*${safeCity}*`);
      }

      const profiles = await db(
        `dating_profiles?${params.toString()}`
      );

      const compatible = profiles
        .filter(p => {
          const seeks =
            p.looking_for === "any" ||
            (p.looking_for === "men" && mine.gender === "male") ||
            (p.looking_for === "women" && mine.gender === "female");

          const soughtByMe =
            mine.looking_for === "any" ||
            (mine.looking_for === "men" && p.gender === "male") ||
            (mine.looking_for === "women" && p.gender === "female");

          return seeks && soughtByMe;
        })
        .map(p => ({
          profile_key: makeProfileKey(p.telegram_id),
          display_name: p.display_name,
          age: p.age,
          gender: p.gender,
          city: p.city,
          bio: p.bio,
          is_admin: String(p.telegram_id) === ADMIN_ID,
          is_premium:
            String(p.telegram_id) !== ADMIN_ID && !!p.is_premium,
          is_online:
            !!p.last_seen &&
            Date.now() - new Date(p.last_seen).getTime() < 90000,
          last_seen: p.last_seen || null
        }));

      return res.status(200).json({
        success: true,
        count: compatible.length,
        profiles: compatible.slice(0, 30)
      });
    }

    // LIKE
    if (action === "like") {
      const target = readProfileKey(body.profile_key);

      if (!target || target === me) {
        return res.status(400).json({
          error: "Profil kaliti noto‘g‘ri"
        });
      }

      const targetRows = await db(
        `dating_profiles?telegram_id=eq.${enc(target)}&is_active=eq.true&is_spam=eq.false&select=telegram_id`
      );

      if (!targetRows.length) {
        return res.status(404).json({
          error: "Profil topilmadi"
        });
      }

      await db(
        "dating_likes?on_conflict=from_user,to_user",
        "POST",
        {
          from_user: me,
          to_user: target
        },
        "resolution=ignore-duplicates,return=minimal"
      );

      const [first, second] = pair(me, target);

      const matches = await db(
        `dating_matches?user_one=eq.${enc(first)}&user_two=eq.${enc(second)}&select=id,user_one,user_two`
      );

      return res.status(200).json({
        success: true,
        matched: matches.length > 0,
        match: matches[0] || null,
        message: matches.length
          ? "Tabriklaymiz! Sizda Match bor!"
          : "Like yuborildi"
      });
    }

    // MATCHLAR
    if (action === "matches") {
      const rows = await db(
        `dating_matches?or=(user_one.eq.${enc(me)},user_two.eq.${enc(me)})&select=id,user_one,user_two&limit=100`
      );

      if (!rows.length) {
        return res.status(200).json({
          success: true,
          matches: []
        });
      }

      const ids = [
        ...new Set(
          rows.map(m =>
            String(m.user_one) === me
              ? String(m.user_two)
              : String(m.user_one)
          )
        )
      ];

      const inList =
        "(" +
        ids.map(id => `"${id.replace(/"/g, "")}"`).join(",") +
        ")";

      const profiles = await db(
        `dating_profiles?telegram_id=in.${enc(inList)}&select=telegram_id,display_name,age,gender,city,bio,last_seen`
      );

      const byId = new Map(
        profiles.map(p => [String(p.telegram_id), p])
      );

      const matches = rows
        .map(m => {
          const otherId =
            String(m.user_one) === me
              ? String(m.user_two)
              : String(m.user_one);

          const profile = byId.get(otherId);

          return {
            id: m.id,
            other_profile: profile
              ? {
                  display_name: profile.display_name,
                  age: profile.age,
                  gender: profile.gender,
                  city: profile.city,
                  bio: profile.bio,
                  is_online:
                    !!profile.last_seen &&
                    Date.now() - new Date(profile.last_seen).getTime() < 90000,
                  last_seen: profile.last_seen || null
                }
              : null
          };
        })
        .filter(m => m.other_profile);

      return res.status(200).json({
        success: true,
        matches
      });
    }

    // CHAT VA TELEGRAM BILDIRISHNOMASI
    if (action === "chat") {
      const matchId = String(body.match_id || "");
      const message = String(body.message || "").trim();

      if (!matchId) {
        return res.status(400).json({
          error: "Match ID kerak"
        });
      }

      if (message.length > 2000) {
        return res.status(400).json({
          error: "Xabar juda uzun"
        });
      }

      const rows = await db(
        `dating_matches?id=eq.${enc(matchId)}&select=id,user_one,user_two`
      );

      const match = rows[0];

      if (
        !match ||
        (
          String(match.user_one) !== me &&
          String(match.user_two) !== me
        )
      ) {
        return res.status(403).json({
          error: "Bu suhbatga ruxsatingiz yo‘q"
        });
      }

      const other =
        String(match.user_one) === me
          ? String(match.user_two)
          : String(match.user_one);

      if (message) {
        await db(
          "dating_messages",
          "POST",
          {
            match_id: matchId,
            sender_id: me,
            receiver_id: other,
            message
          }
        );

        try {
          const senderRows = await db(
            `dating_profiles?telegram_id=eq.${enc(me)}&select=display_name`
          );

          const senderName =
            senderRows[0]?.display_name || "Yangi xabar";

          const safeText =
            message.length > 500
              ? message.slice(0, 500) + "…"
              : message;

          const notify = await fetch(
            `https://api.telegram.org/bot${botToken}/sendMessage`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                chat_id: other,
                text:
                  `💬 ${senderName} sizga yangi xabar yubordi:\n\n` +
                  safeText
              })
            }
          );

          if (!notify.ok) {
            console.error(
              "Telegram notification error:",
              await notify.text()
            );
          }
        } catch (notifyError) {
          console.error(
            "Telegram notification failed:",
            notifyError
          );
        }
      }

      const rowsMessages = await db(
        `dating_messages?match_id=eq.${enc(matchId)}&select=id,sender_id,message,timestamp&order=timestamp.asc&limit=100`
      );

      const messages = rowsMessages.map(m => ({
        id: m.id,
        is_mine: String(m.sender_id) === me,
        message: m.message,
        timestamp: m.timestamp
      }));

      return res.status(200).json({
        success: true,
        messages
      });
    }

    return res.status(400).json({
      error: "Tanishuv amali topilmadi"
    });

  } catch (error) {
    console.error("Dating API:", error);

    return res.status(500).json({
      error: error.message || "Tanishuv serverida xato"
    });
  }
}
