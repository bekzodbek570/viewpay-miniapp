import crypto from "crypto";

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
    const body = typeof req.body === "string"
      ? JSON.parse(req.body || "{}")
      : (req.body || {});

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
        error: "Telegram tekshiruvi xato. Mini App'ni qayta oching."
      });
    }

    const me = String(user.id);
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
        throw new Error(`Ma'lumotlar bazasi xatosi: ${response.status}`);
      }

      if (!raw) return [];

      try {
        return JSON.parse(raw);
      } catch {
        return [];
      }
    }

    function pair(a, b) {
      return a < b ? [a, b] : [b, a];
    }

    const action = String(body.action || "");

    // 1. PROFIL SAQLASH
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
          error: "Yosh 18 dan 99 gacha bo'lishi kerak"
        });
      }

      if (!["male", "female"].includes(gender)) {
        return res.status(400).json({ error: "Jinsni tanlang" });
      }

      if (!["any", "men", "women"].includes(looking)) {
        return res.status(400).json({ error: "Tanlov noto'g'ri" });
      }

      if (
        name.length < 2 || name.length > 40 ||
        city.length < 2 || city.length > 60 ||
        bio.length > 300
      ) {
        return res.status(400).json({
          error: "Profil ma'lumotlarini tekshiring"
        });
      }

      const saved = await db(
        "dating_profiles?on_conflict=telegram_id",
        "POST",
        {
          telegram_id: me,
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

    // 2. TANISHISH: MOS PROFILLARNI TOPISH
    if (action === "discover") {
      const requestedGender = String(body.gender || "any");
      const city = String(body.city || "").trim();

      const mineRows = await db(
        `dating_profiles?telegram_id=eq.${encodeURIComponent(me)}&select=telegram_id,gender,looking_for`
      );

      const mine = mineRows[0];

      if (!mine) {
        return res.status(400).json({
          error: "Avval profilingizni saqlang"
        });
      }

      const params = new URLSearchParams({
        select: "telegram_id,display_name,age,gender,city,bio,looking_for",
        is_active: "eq.true",
        telegram_id: `neq.${me}`,
        limit: "100"
      });

      if (requestedGender === "male" || requestedGender === "female") {
        params.set("gender", `eq.${requestedGender}`);
      }

      if (city) {
        const safeCity = city.replace(/[,*()]/g, "");
        params.set("city", `ilike.*${safeCity}*`);
      }

      const profiles = await db(
        `dating_profiles?${params.toString()}`
      );

      const compatible = profiles.filter(p => {
        const seeks =
          p.looking_for === "any" ||
          (p.looking_for === "men" && mine.gender === "male") ||
          (p.looking_for === "women" && mine.gender === "female");

        const soughtByMe =
          mine.looking_for === "any" ||
          (mine.looking_for === "men" && p.gender === "male") ||
          (mine.looking_for === "women" && p.gender === "female");

        return seeks && soughtByMe;
      });

      return res.status(200).json({
        success: true,
        count: compatible.length,
        profiles: compatible.slice(0, 30)
      });
    }

    // 3. LIKE VA MATCH
    if (action === "like") {
      const target = String(body.target_id || "");

      if (!target || target === me) {
        return res.status(400).json({
          error: "Profil ID noto'g'ri"
        });
      }

      const targetRows = await db(
        `dating_profiles?telegram_id=eq.${encodeURIComponent(target)}&is_active=eq.true&select=telegram_id`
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
        `dating_matches?user_one=eq.${encodeURIComponent(first)}&user_two=eq.${encodeURIComponent(second)}&select=id,user_one,user_two`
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

    // 4. MATCHLAR RO'YXATI
    if (action === "matches") {
      const rows = await db(
        `dating_matches?or=(user_one.eq.${encodeURIComponent(me)},user_two.eq.${encodeURIComponent(me)})&select=id,user_one,user_two&limit=100`
      );

      if (!rows.length) {
        return res.status(200).json({
          success: true,
          matches: []
        });
      }

      const ids = [...new Set(rows.map(m =>
        String(m.user_one) === me
          ? String(m.user_two)
          : String(m.user_one)
      ))];

      const inList = "(" + ids.map(id =>
        `"${id.replace(/"/g, "")}"`
      ).join(",") + ")";

      const profiles = await db(
        `dating_profiles?telegram_id=in.${encodeURIComponent(inList)}&select=telegram_id,display_name,age,gender,city,bio`
      );

      const byId = new Map(
        profiles.map(p => [String(p.telegram_id), p])
      );

      const matches = rows.map(m => {
        const otherId = String(m.user_one) === me
          ? String(m.user_two)
          : String(m.user_one);

        return {
          id: m.id,
          other_profile: byId.get(otherId) || null
        };
      }).filter(m => m.other_profile);

      return res.status(200).json({
        success: true,
        matches
      });
    }

    // 5. SHAXSIY CHAT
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
        `dating_matches?id=eq.${encodeURIComponent(matchId)}&select=id,user_one,user_two`
      );

      const match = rows[0];

      if (
        !match ||
        (String(match.user_one) !== me &&
         String(match.user_two) !== me)
      ) {
        return res.status(403).json({
          error: "Bu suhbatga ruxsatingiz yo'q"
        });
      }

      const other = String(match.user_one) === me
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
      }

      const messages = await db(
        `dating_messages?match_id=eq.${encodeURIComponent(matchId)}&select=id,sender_id,receiver_id,message,timestamp&order=timestamp.asc&limit=100`
      );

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
