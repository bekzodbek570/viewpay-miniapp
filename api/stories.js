
import { createClient } from "@supabase/supabase-js";
import { createHmac, timingSafeEqual } from "node:crypto";

const ADMIN_ID = "8728511614";

const BOT_TOKEN =
  process.env.TELEGRAM_BOT_TOKEN ||
  process.env.BOT_TOKEN;

const SUPABASE_URL = (process.env.SUPABASE_URL || "")
  .trim()
  .replace(/\/rest\/v1\/?$/i, "")
  .replace(/\/+$/, "");

const SUPABASE_KEY =
  process.env.SUPABASE_SECRET_KEY ||
  process.env.SUPABASE_SERVICE_KEY ||
  process.env.SUPABASE_SERVICE_ROLE_KEY;

let db = null;

function getDb() {
  if (!db) {
    if (!SUPABASE_URL || !SUPABASE_KEY) {
      throw new Error("Supabase sozlamalari topilmadi");
    }

    db = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: false }
    });
  }

  return db;
}

function verifyInitData(initData) {
  if (!initData || !BOT_TOKEN) {
    throw new Error("Telegram orqali qayta kiring");
  }

  const params = new URLSearchParams(initData);
  const hash = params.get("hash");

  if (!hash) {
    throw new Error("Telegram tasdiqlash ma’lumoti topilmadi");
  }

  params.delete("hash");

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");

  // Telegram WebApp initData uchun to'g'ri HMAC tartibi
  const secret = createHmac("sha256", BOT_TOKEN)
    .update("WebAppData")
    .digest();

  const calculated = createHmac("sha256", secret)
    .update(dataCheckString)
    .digest("hex");

  const a = Buffer.from(calculated, "hex");
  const b = Buffer.from(hash, "hex");

  if (
    a.length !== b.length ||
    !timingSafeEqual(a, b)
  ) {
    throw new Error("Telegram tasdiqlashi noto‘g‘ri");
  }

  const authDate = Number(params.get("auth_date") || 0);

  if (
    !authDate ||
    Date.now() / 1000 - authDate > 86400
  ) {
    throw new Error(
      "Telegram sessiyasi eskirgan. Mini App’ni qayta oching"
    );
  }

  const user = JSON.parse(params.get("user") || "{}");

  if (!user.id) {
    throw new Error("Foydalanuvchi aniqlanmadi");
  }

  return {
    id: String(user.id),
    username: user.username || null,
    name:
      [user.first_name, user.last_name]
        .filter(Boolean)
        .join(" ") ||
      user.username ||
      `ID ${user.id}`
  };
}

async function cleanExpired() {
  const database = getDb();

  const { data: expired, error: findError } = await database
    .from("viewpay_stories")
    .select("id,media_url")
    .lte("expires_at", new Date().toISOString());

  if (findError) throw findError;

  const paths = (expired || [])
    .map(row => {
      const marker =
        "/storage/v1/object/public/viewpay-stories/";

      const mediaUrl = String(row.media_url || "");
      const at = mediaUrl.indexOf(marker);

      if (at < 0) return null;

      try {
        return decodeURIComponent(
          mediaUrl.slice(at + marker.length)
        );
      } catch {
        return mediaUrl.slice(at + marker.length);
      }
    })
    .filter(Boolean);

  if (paths.length) {
    const { error: storageError } = await database.storage
      .from("viewpay-stories")
      .remove(paths);

    if (storageError) {
      console.error(
        "Expired story media cleanup:",
        storageError.message
      );
    }
  }

  if (expired?.length) {
    const { error } = await database
      .from("viewpay_stories")
      .delete()
      .in("id", expired.map(row => row.id));

    if (error) throw error;
  }
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Method not allowed"
    });
  }

  if (!SUPABASE_URL || !SUPABASE_KEY || !BOT_TOKEN) {
    return res.status(500).json({
      error: "Server sozlamalari yetishmaydi"
    });
  }

  try {
    const database = getDb();
    const body = req.body || {};

    const user = verifyInitData(body.initData);
    const admin = user.id === ADMIN_ID;

    await cleanExpired();

    const action = body.action || "list";

    if (action === "list") {
      const { data: stories, error } = await database
        .from("viewpay_stories")
        .select(
          "id,title,content,media_type,media_url,link_url,created_at,expires_at"
        )
        .gt("expires_at", new Date().toISOString())
        .order("created_at", { ascending: false });

      if (error) throw error;

      const ids = (stories || []).map(s => s.id);

      let likes = {};
      let mine = new Set();
      let viewed = new Set();

      if (ids.length) {
        const { data: likeRows, error: le } = await database
          .from("viewpay_story_likes")
          .select("story_id,telegram_id")
          .in("story_id", ids);

        if (le) throw le;

        for (const row of likeRows || []) {
          likes[row.story_id] =
            (likes[row.story_id] || 0) + 1;

          if (String(row.telegram_id) === user.id) {
            mine.add(row.story_id);
          }
        }

        const { data: viewRows, error: ve } = await database
          .from("viewpay_story_views")
          .select("story_id")
          .eq("telegram_id", user.id)
          .in("story_id", ids);

        if (ve) throw ve;

        for (const row of viewRows || []) {
          viewed.add(row.story_id);
        }
      }

      return res.status(200).json({
        stories: (stories || []).map(s => ({
          ...s,
          likes: likes[s.id] || 0,
          liked: mine.has(s.id),
          viewed: viewed.has(s.id)
        }))
      });
    }

    if (action === "upload") {
      if (!admin) {
        return res.status(403).json({
          error: "Faqat admin media yuklay oladi"
        });
      }

      const mime = String(body.mime_type || "");

      if (
        !(
          mime.startsWith("image/") ||
          mime.startsWith("video/")
        )
      ) {
        return res.status(400).json({
          error: "Faqat rasm yoki video yuklash mumkin"
        });
      }

      const encoded = String(body.base64 || "");

      if (!encoded || encoded.length > 4_200_000) {
        return res.status(413).json({
          error: "Fayl 3 MB dan kichik bo‘lishi kerak"
        });
      }

      const buffer = Buffer.from(encoded, "base64");

      if (
        !buffer.length ||
        buffer.length > 3 * 1024 * 1024
      ) {
        return res.status(413).json({
          error: "Fayl 3 MB dan kichik bo‘lishi kerak"
        });
      }

      const { data: buckets, error: bucketsError } =
        await database.storage.listBuckets();

      if (bucketsError) throw bucketsError;

      if (
        !(buckets || []).some(
          x => x.name === "viewpay-stories"
        )
      ) {
        const { error: bucketError } =
          await database.storage.createBucket(
            "viewpay-stories",
            {
              public: true,
              fileSizeLimit: "3MB",
              allowedMimeTypes: ["image/*", "video/*"]
            }
          );

        if (
          bucketError &&
          !String(bucketError.message || "")
            .toLowerCase()
            .includes("already")
        ) {
          throw bucketError;
        }
      }

      const ext =
        mime.split("/")[1]
          .replace(/[^a-z0-9.+-]/gi, "") || "bin";

      const key = `${user.id}/${Date.now()}-${Math.random()
        .toString(36)
        .slice(2)}.${ext}`;

      const { error: uploadError } = await database.storage
        .from("viewpay-stories")
        .upload(key, buffer, {
          contentType: mime,
          upsert: false
        });

      if (uploadError) throw uploadError;

      const { data: publicData } = database.storage
        .from("viewpay-stories")
        .getPublicUrl(key);

      return res.status(200).json({
        url: publicData.publicUrl,
        path: key
      });
    }

    if (action === "create") {
      if (!admin) {
        return res.status(403).json({
          error: "Faqat admin istorya joylay oladi"
        });
      }

      const title = String(body.title || "")
        .trim()
        .slice(0, 100);

      const content = String(body.content || "")
        .trim()
        .slice(0, 3000);

      const mediaType = [
        "none",
        "image",
        "video"
      ].includes(body.media_type)
        ? body.media_type
        : "none";

      const mediaUrl = String(body.media_url || "").trim();
      const linkUrl = String(body.link_url || "").trim();

      if (!content && !mediaUrl) {
        return res.status(400).json({
          error: "Matn yoki media havolasini kiriting"
        });
      }

      for (const url of [mediaUrl, linkUrl].filter(Boolean)) {
        if (!/^https:\/\//i.test(url)) {
          return res.status(400).json({
            error: "Havola https:// bilan boshlanishi kerak"
          });
        }
      }

      const { data, error } = await database
        .from("viewpay_stories")
        .insert({
          title: title || null,
          content: content || null,
          media_type: mediaType,
          media_url: mediaUrl || null,
          link_url: linkUrl || null,
          created_by: user.id,
          expires_at: new Date(
            Date.now() + 48 * 60 * 60 * 1000
          ).toISOString()
        })
        .select(
          "id,title,content,media_type,media_url,link_url,created_at,expires_at"
        )
        .single();

      if (error) throw error;

      return res.status(200).json({
        story: data
      });
    }

    if (action === "view") {
      const storyId = Number(body.story_id);

      if (!Number.isInteger(storyId) || storyId <= 0) {
        return res.status(400).json({
          error: "Istorya ID noto‘g‘ri"
        });
      }

      const { error } = await database
        .from("viewpay_story_views")
        .upsert(
          {
            story_id: storyId,
            telegram_id: user.id,
            username: user.username,
            display_name: user.name
          },
          {
            onConflict: "story_id,telegram_id",
            ignoreDuplicates: true
          }
        );

      if (error) throw error;

      return res.status(200).json({
        ok: true
      });
    }

    if (action === "like") {
      const storyId = Number(body.story_id);

      if (!Number.isInteger(storyId) || storyId <= 0) {
        return res.status(400).json({
          error: "Istorya ID noto‘g‘ri"
        });
      }

      const { data: existing, error: findError } =
        await database
          .from("viewpay_story_likes")
          .select("story_id")
          .eq("story_id", storyId)
          .eq("telegram_id", user.id)
          .maybeSingle();

      if (findError) throw findError;

      if (existing) {
        const { error } = await database
          .from("viewpay_story_likes")
          .delete()
          .eq("story_id", storyId)
          .eq("telegram_id", user.id);

        if (error) throw error;
      } else {
        const { error } = await database
          .from("viewpay_story_likes")
          .insert({
            story_id: storyId,
            telegram_id: user.id,
            username: user.username,
            display_name: user.name
          });

        if (error) throw error;
      }

      const { count, error } = await database
        .from("viewpay_story_likes")
        .select("story_id", {
          count: "exact",
          head: true
        })
        .eq("story_id", storyId);

      if (error) throw error;

      return res.status(200).json({
        liked: !existing,
        likes: count || 0
      });
    }

    if (action === "comment") {
      const storyId = Number(body.story_id);
      const content = String(body.content || "")
        .trim()
        .slice(0, 1000);

      if (!Number.isInteger(storyId) || storyId <= 0) {
        return res.status(400).json({
          error: "Istorya ID noto‘g‘ri"
        });
      }

      if (!content) {
        return res.status(400).json({
          error: "Kommentariya yozing"
        });
      }

      const { error } = await database
        .from("viewpay_story_comments")
        .insert({
          story_id: storyId,
          telegram_id: user.id,
          username: user.username,
          display_name: user.name,
          content
        });

      if (error) throw error;

      return res.status(200).json({
        ok: true
      });
    }

    if (action === "admin_details") {
      if (!admin) {
        return res.status(403).json({
          error: "Faqat admin ko‘ra oladi"
        });
      }

      const storyId = Number(body.story_id);

      if (!Number.isInteger(storyId) || storyId <= 0) {
        return res.status(400).json({
          error: "Istorya ID noto‘g‘ri"
        });
      }

      const [
        { data: views, error: ve },
        { data: comments, error: ce },
        { data: likes, error: le }
      ] = await Promise.all([
        database
          .from("viewpay_story_views")
          .select(
            "telegram_id,username,display_name,created_at"
          )
          .eq("story_id", storyId)
          .order("created_at", { ascending: false }),

        database
          .from("viewpay_story_comments")
          .select(
            "id,telegram_id,username,display_name,content,created_at"
          )
          .eq("story_id", storyId)
          .order("created_at", { ascending: false }),

        database
          .from("viewpay_story_likes")
          .select(
            "telegram_id,username,display_name,created_at"
          )
          .eq("story_id", storyId)
          .order("created_at", { ascending: false })
      ]);

      if (ve || ce || le) {
        throw ve || ce || le;
      }

      return res.status(200).json({
        views: views || [],
        comments: comments || [],
        likes: likes || []
      });
    }

    if (action === "delete") {
      if (!admin) {
        return res.status(403).json({
          error: "Faqat admin o‘chira oladi"
        });
      }

      const storyId = Number(body.story_id);

      if (!Number.isInteger(storyId) || storyId <= 0) {
        return res.status(400).json({
          error: "Istorya ID noto‘g‘ri"
        });
      }

      const { error } = await database
        .from("viewpay_stories")
        .delete()
        .eq("id", storyId);

      if (error) throw error;

      return res.status(200).json({
        ok: true
      });
    }

    return res.status(400).json({
      error: "Noma’lum amal"
    });
  } catch (error) {
    console.error("Stories API:", error);

    return res.status(400).json({
      error: error.message || "Stories xatosi"
    });
  }
}
