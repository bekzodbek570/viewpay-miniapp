import crypto from "crypto";

function validateInitData(initData, botToken) {
  const params = new URLSearchParams(initData || "");
  const hash = params.get("hash");
  if (!hash) return null;

  params.delete("hash");

  const check = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");

  const secret = crypto
    .createHmac("sha256", "WebAppData")
    .update(botToken)
    .digest();

  const calculated = crypto
    .createHmac("sha256", secret)
    .update(check)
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
    return JSON.parse(params.get("user") || "null");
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

    const user = validateInitData(body.initData, botToken);

    if (!user?.id) {
      return res.status(401).json({
        error: "Telegram tekshiruvi xato"
      });
    }

    const me = String(user.id);
    const base = supabaseUrl.replace(/\/$/, "") + "/rest/v1";

    const headers = {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json"
    };

    async function get(url) {
      const r = await fetch(url, { headers });
      if (!r.ok) throw new Error(await r.text());
      return r.json();
    }

    async function post(table, record, prefer = "return=representation") {
      const r = await fetch(`${base}/${table}`, {
        method: "POST",
        headers: { ...headers, Prefer: prefer },
        body: JSON.stringify(record)
      });

      if (!r.ok) throw new Error(await r.text());

      const t = await r.text();
      return t ? JSON.parse(t) : [];
    }

    const action = String(body.action || "");

    // 1. PROFIL SAQLASH
    if (action === "profile") {
      const p = body.profile || {};
      const age = Number(p.age);
      const name = String(p.display_name || "").trim();
      const city = String(p.city || "").trim();
      const gender = String(p.gender || "");
      const looking = String(p.looking_for || "any");
      const bio = String(p.bio || "").trim();

      if (!Number.isInteger(age) || age < 18 || age > 99) {
        return res.status(400).json({ error: "Yosh 18 dan 99 gacha bo‘lishi kerak" });
      }

      if (!["male", "female"].includes(gender)) {
        return res.status(400).json({ error: "Jinsni tanlang" });
      }

      if (!["any", "men", "women"].includes(looking)) {
        return res.status(400).json({ error: "Tanlov noto‘g‘ri" });
      }

      if (name.length < 2 || name.length > 40 ||
          city.length < 2 || city.length > 60 || bio.length > 300) {
        return res.status(400).json({ error: "Profil ma’lumotlarini tekshiring" });
      }

      const saved = await post("dating_profiles", {
        telegram_id: me,
        display_name: name,
        age,
        gender,
        city,
        bio,
        looking_for: looking,
        is_active: true
      }, "resolution=merge-duplicates,return=representation");

      return res.status(200).json({
        success: true,
        profile: saved[0] || null
      });
    }

    // 2. TANISHUV PROFILLARI
    if (action === "discover") {
      const gender = String(body.gender || "any");
      const city = String(body.city || "").trim();

      const mineRows = await get(
        `${base}/dating_profiles?telegram_id=eq.${encodeURIComponent(me)}&select=gender,looking_for`
      );

      const mine = mineRows[0];

      if (!mine) {
        return res.status(400).json({ error: "Avval profilingizni saqlang" });
      }

      const params = new URLSearchParams({
        select: "telegram_id,display_name,age,gender,city,bio,looking_for",
        is_active: "eq.true",
        telegram_id: `neq.${me}`,
        order: "created_at.desc",
        limit: "100"
      });

      if (gender === "male" || gender === "female") {
        params.set("gender", `eq.${gender}`);
      }

      if (city) {
        params.set("city", `ilike.*${city.replace(/[,*()]/g, "")}*`);
      }

      const profiles = await get(`${base}/dating_profiles?${params}`);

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
        return res.status(400).json({ error: "Profil ID noto‘g‘ri" });
      }

      const targetRows = await get(
        `${base}/dating_profiles?telegram_id=eq.${encodeURIComponent(target)}&is_active=eq.true&select=telegram_id`
      );

      if (!targetRows.length) {
        return res.status(404).json({ error: "Profil topilmadi" });
      }

      await post("dating_likes", {
        from_user: me,
        to_user: target
      }, "resolution=ignore-duplicates,return=minimal");

      const first = me < target ? me : target;
      const second = me < target ? target : me;

      const matches = await get(
        `${base}/dating_matches?user_one=eq.${encodeURIComponent(first)}&user_two=eq.${encodeURIComponent(second)}&select=id`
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

    // 4. MATCHLAR RO‘YXATI
    if (action === "matches") {
      const rows = await get(
        `${base}/dating_matches?or=(user_one.eq.${encodeURIComponent(me)},user_two.eq.${encodeURIComponent(me)})&select=id,user_one,user_two&order=created_at.desc&limit=100`
      );

      if (!rows.length) {
        return res.status(200).json({ success: true, matches: [] });
      }

      const ids = [...new Set(rows.map(m =>
        String(m.user_one) === me
          ? String(m.user_two)
          : String(m.user_one)
      ))];

      const inList = "(" + ids.map(x =>
        `"${x.replace(/"/g, "")}"`
      ).join(",") + ")";

      const profiles = await get(
        `${base}/dating_profiles?telegram_id=in.${encodeURIComponent(inList)}&select=telegram_id,display_name,age,gender,city,bio`
      );

      const byId = new Map(
        profiles.map(p => [String(p.telegram_id), p])
      );

      const matches = rows.map(m => {
        const id = String(m.user_one) === me
          ? String(m.user_two)
          : String(m.user_one);

        return {
          id: m.id,
          other_profile: byId.get(id) || null
        };
      }).filter(x => x.other_profile);

      return res.status(200).json({ success: true, matches });
    }

    // 5. SHAXSIY CHAT
    if (action === "chat") {
      const matchId = String(body.match_id || "");
      const message = String(body.message || "").trim();

      if (!matchId) {
        return res.status(400).json({ error: "Match ID kerak" });
      }

      if (message.length > 2000) {
        return res.status(400).json({ error: "Xabar juda uzun" });
      }

      const rows = await get(
        `${base}/dating_matches?id=eq.${encodeURIComponent(matchId)}&select=id,user_one,user_two`
      );

      const match = rows[0];

      if (!match ||
          (String(match.user_one) !== me && String(match.user_two) !== me)) {
        return res.status(403).json({
          error: "Bu suhbatga ruxsatingiz yo‘q"
        });
      }

      if (message) {
        const other = String(match.user_one) === me
          ? String(match.user_two)
          : String(match.user_one);

        await post("dating_messages", {
          match_id: matchId,
          sender_id: me,
          receiver_id: other,
          message
        });
      }

      const messages = await get(
        `${base}/dating_messages?match_id=eq.${encodeURIComponent(matchId)}&select=id,sender_id,receiver_id,message,created_at&order=created_at.asc&limit=100`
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
      error: "Tanishuv serverida xato"
    });
  }
}
