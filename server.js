import express from "express";
import path from "path";
import { verifyTelegramInitData } from "./api/telegram-auth.js";
import { fileURLToPath } from "url";
import { getDesignPreview } from "./api/design-agent.js";
import {
  isTelegramWebhookOwner,
  TELEGRAM_WEBHOOK_URL,
} from "./api/telegram-webhook-owner.js";

// Mavjud handlerlar: fayl yo‘q yoki xato bo‘lsa ham server ishga tushadi (faqat o‘sha xizmat 503 qaytaradi)
async function loadHandler(file) {
  try {
    const mod = await import(file);
    if (typeof mod.default !== "function") throw new Error("default export yo‘q");
    return mod.default;
  } catch (e) {
    console.error("Handler yuklanmadi:", file, "-", e.message);
    return (req, res) => res.status(503).json({ error: "Bu xizmat hozir ishlamayapti" });
  }
}
const meHandler = await loadHandler("./api/me.js");
const vibeChatHandler = await loadHandler("./api/vibe-chat.js");
const storiesHandler = await loadHandler("./api/stories.js");
const telegramBotWebhook = await loadHandler("./api/webhook.js");
const youtubeHandler = await loadHandler("./api/youtube.js");
const aiHandler = await loadHandler("./api/ai.js");
const aiChatHandler = await loadHandler("./api/ai-chat.js");
const mediaPromosHandler = await loadHandler("./api/media-promos.js");
const mediaPromoBannerHandler = await loadHandler("./api/media-promo-banner.js");
const datingHandler = await loadHandler("./api/dating.js");

const app = express();
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || process.env.BOT_TOKEN;
const SB = process.env.SUPABASE_URL;
const SB_KEY = process.env.SUPABASE_SERVICE_KEY;
const TV_SOURCE = process.env.TV_PLAYLIST_URL;
const REASONS = ["spam", "haqorat", "firibgarlik", "yolgon_profil", "boshqa"];
const APP_URL =
  (process.env.APP_URL ||
  (process.env.RAILWAY_PUBLIC_DOMAIN
    ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`
    : "")).replace(/\/+$/, "");

app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));

async function configureTelegram() {
  if (!BOT_TOKEN) {
    console.warn("TELEGRAM_BOT_TOKEN/BOT_TOKEN sozlanmagan; Telegram avtomatik sozlanmadi");
    return;
  }

  if (!isTelegramWebhookOwner(process.env.RAILWAY_PUBLIC_DOMAIN, APP_URL)) {
    console.log("Telegram webhook boshqa Railway servisida boshqariladi; sozlash o‘tkazib yuborildi");
    return;
  }

  const api = `https://api.telegram.org/bot${BOT_TOKEN}`;
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
    const webhookBody = {
      url: `${TELEGRAM_WEBHOOK_URL}/api/webhook`,
      ...(secret ? { secret_token: secret } : {}),
      drop_pending_updates: false,
    };
    const webhookResponse = await fetch(`${api}/setWebhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(webhookBody),
    });
    const webhookResult = await webhookResponse.json();
    if (!webhookResponse.ok || !webhookResult.ok) {
      throw new Error(webhookResult.description || "setWebhook xatosi");
    }

    const menuResponse = await fetch(`${api}/setChatMenuButton`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        menu_button: {
          type: "web_app",
          text: "ViewPay",
          web_app: { url: TELEGRAM_WEBHOOK_URL },
        },
      }),
    });
    const menuResult = await menuResponse.json();
    if (!menuResponse.ok || !menuResult.ok) {
      throw new Error(menuResult.description || "setChatMenuButton xatosi");
    }

      console.log("Telegram webhook va bosh menyu bot konfiguratsiyasiga ulandi:", TELEGRAM_WEBHOOK_URL);
      return;
    } catch (e) {
      console.error(`Telegram sozlash urinishi ${attempt}/3 xatosi:`, e.message);
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 3000 * attempt));
    }
  }
}

// ---- Yordamchilar ----
const sbHeaders = (extra = {}) => ({
  apikey: SB_KEY,
  Authorization: "Bearer " + SB_KEY,
  "Content-Type": "application/json",
  ...extra,
});

// Telegram WebApp initData imzosini tekshiradi. Qaytaradi: Telegram user yoki null.
function verifyInitData(initData) {
  return verifyTelegramInitData(initData, BOT_TOKEN);
}

const clean = (s) => String(s || "").trim().slice(0, 40);
const nameOk = (s) => /^[\p{L}][\p{L}'‘’\- ]{1,39}$/u.test(s);

// ---- Yangi endpointlar ----

// Resolve the public handle from Telegram, never from a visitor's URL.
let publicBot = null;
let refreshAt = 0;
let lookup;
async function readPublicBot() {
  if (!BOT_TOKEN) return null;
  if (lookup) return lookup;
  if (Date.now() < refreshAt) return publicBot;
  lookup = (async () => {
    try {
      const response = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getMe`, {
        signal: AbortSignal.timeout(4500),
      });
      const { ok, result } = await response.json();
      if (!ok || !result?.is_bot || !/^[a-zA-Z0-9_]{5,32}$/.test(result.username || "")) throw new Error();
      publicBot = { username: result.username, groups: result.can_join_groups === true };
      refreshAt = Date.now() + 3600000;
    } catch {
      refreshAt = Date.now() + 30000;
    }
    return publicBot;
  })();
  try { return await lookup; } finally { lookup = null; }
}
app.get("/api/public-bot", async (_req, res) => {
  const bot = await readPublicBot();
  if (!bot) return res.status(503).json({ error: "Bot havolasi hozircha mavjud emas" });
  res.setHeader("Cache-Control", "public, max-age=300");
  res.json(bot);
});

// Health
app.get("/health", (req, res) => res.json({
  ok: true,
  telegramConfigured: Boolean(BOT_TOKEN),
  publicUrlConfigured: Boolean(APP_URL),
}));

// Profil: hamma uchun ro‘yxat (Telegram ID yo‘q)
app.get("/api/profile", async (req, res) => {
  if (!SB || !SB_KEY) return res.status(503).json({ error: "Server sozlanmagan" });
  const r = await fetch(SB + "/rest/v1/profiles?select=first,last,photo_url&order=updated_at.desc&limit=200", { headers: sbHeaders() });
  if (!r.ok) return res.status(502).json({ error: "Ma’lumot olinmadi" });
  res.json({ ok: true, items: await r.json() });
});

// Profil saqlash: faqat Telegram imzosi bilan
app.post("/api/profile", async (req, res) => {
  if (!SB || !SB_KEY) return res.status(503).json({ error: "Server sozlanmagan" });
  const body = req.body || {};
  const tgUser = verifyInitData(body.initData);
  if (!tgUser || !tgUser.id) return res.status(401).json({ error: "Telegram orqali tasdiqlanmagan" });
  const f = clean(body.first), l = clean(body.last);
  if (!nameOk(f) || !nameOk(l)) return res.status(400).json({ error: "Ism va familiya noto‘g‘ri" });
  const photo = typeof body.photo_url === "string" && body.photo_url.length < 300000 ? body.photo_url : null;
  const row = { tg_id: String(tgUser.id), first: f, last: l, photo_url: photo, updated_at: new Date().toISOString() };
  const r = await fetch(SB + "/rest/v1/profiles?on_conflict=tg_id", {
    method: "POST",
    headers: sbHeaders({ Prefer: "resolution=merge-duplicates,return=minimal" }),
    body: JSON.stringify(row),
  });
  if (!r.ok) return res.status(502).json({ error: "Saqlanmadi" });
  res.json({ ok: true });
});

// Shikoyat
app.post("/api/report", async (req, res) => {
  if (!SB || !SB_KEY) return res.status(503).json({ error: "Server sozlanmagan" });
  const b = req.body || {};
  const me = verifyInitData(b.initData);
  if (!me || !me.id) return res.status(401).json({ error: "Telegram orqali tasdiqlanmagan" });
  const target = String(b.targetId || "").replace(/\D/g, "");
  if (!/^\d{5,15}$/.test(target) || target === String(me.id)) return res.status(400).json({ error: "Noto‘g‘ri nishon" });
  const reason = REASONS.includes(b.reason) ? b.reason : "boshqa";
  const note = String(b.note || "").slice(0, 300);
  const r = await fetch(SB + "/rest/v1/reports", {
    method: "POST",
    headers: sbHeaders({ Prefer: "return=minimal" }),
    body: JSON.stringify({ reporter_id: String(me.id), target_id: target, reason, note }),
  });
  if (!r.ok) return res.status(502).json({ error: "Saqlanmadi" });
  res.json({ ok: true });
});

// TV: M3U proksi
app.get("/api/tv", async (req, res) => {
  if (!TV_SOURCE) return res.status(503).json({ error: "TV_PLAYLIST_URL sozlanmagan" });
  let parsed;
  try { parsed = new URL(TV_SOURCE); } catch (e) { return res.status(500).json({ error: "TV_PLAYLIST_URL noto‘g‘ri URL" }); }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return res.status(400).json({ error: "Faqat HTTP/HTTPS M3U manbasi qo‘llanadi" });
  try {
    const up = await fetch(parsed.toString(), {
      headers: { Accept: "application/vnd.apple.mpegurl, audio/x-mpegurl, text/plain, */*" },
      signal: AbortSignal.timeout(20000),
    });
    if (!up.ok) return res.status(502).json({ error: "M3U manbasi javob bermadi (" + up.status + ")" });
    const playlist = await up.text();
    if (!playlist.trim().startsWith("#EXTM3U")) return res.status(502).json({ error: "Manba M3U formatida emas yoki bo‘sh" });
    res.setHeader("Content-Type", "application/vnd.apple.mpegurl; charset=utf-8");
    res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
    res.send(playlist);
  } catch (e) {
    res.status(502).json({ error: "M3U manbasiga ulanib bo‘lmadi: " + (e.message || "network error") });
  }
});

// ---- Mavjud endpointlaringiz ----
app.post("/api/me", meHandler);
// Vibe chat va qo‘ng‘iroq (api/vibe-chat.js to‘liq boshqaradi)
app.post("/api/vibe-chat", vibeChatHandler);
// Vibe Tanishuv: profil saqlash va boshqa tanishuv API amallari
app.post("/api/dating", datingHandler);
app.post("/api/stories", storiesHandler);
// Direct video library. Files never pass through the Railway JSON body.
app.post("/api/serial-media", async (req,res)=>{
 res.set("Cache-Control","private, no-store");
 const {initData,action,category,title,size,name}=req.body||{};
 const user=typeof initData==="string"&&verifyInitData(initData);
 if(!user)return res.status(401).json({error:"Botni Telegramdan qayta oching."});
 if(!["uz","tr","ru"].includes(category)||!["list","prepare","play"].includes(action))return res.sendStatus(400);
 if(action==="prepare"&&String(user.id)!=="8728511614")return res.sendStatus(403);
 try{
  const {createClient}=await import("@supabase/supabase-js");
  const storage=createClient((SB||"").replace(/\/rest\/v1\/?$/,""),process.env.SUPABASE_SECRET_KEY||SB_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}}).storage;
  const bucket="vibe-serial-media";
  const files=storage.from(bucket);
  const pattern=/^[a-f0-9]{32}-[a-zA-Z0-9_-]+\.mp4$/;
  if(action==="prepare"){
   if(typeof title!=="string"||!title.trim()||title.length>90||!Number.isSafeInteger(size)||size<=0||size>52428800)return res.status(400).json({error:"Nom va 50 MB gacha MP4 fayl kerak."});
   const info=await storage.getBucket(bucket);
   if(!info.data){
    const made=await storage.createBucket(bucket,{public:false,allowedMimeTypes:["video/mp4"],fileSizeLimit:52428800});
    if(made.error)throw made.error;
   }else if(info.data.public)throw Error("bucket");
   const {randomBytes}=await import("node:crypto");
   const key=category+"/"+randomBytes(16).toString("hex")+"-"+Buffer.from(title.trim()).toString("base64url")+".mp4";
   const {data,error}=await files.createSignedUploadUrl(key);
   if(error||!data?.signedUrl)throw Error("upload");
   return res.json({url:data.signedUrl});
  }
  if(action==="play"){
   if(typeof name!=="string"||name.length>440||!pattern.test(name))return res.sendStatus(400);
   const {data,error}=await files.createSignedUrl(category+"/"+name,14400);
   if(error||!data?.signedUrl)throw Error("play");
   return res.json({url:data.signedUrl});
  }
  const {data,error}=await files.list(category,{limit:100,sortBy:{column:"created_at",order:"desc"}});
  if(error)throw error;
  return res.json({items:data.filter(f=>pattern.test(f.name)).map(f=>({name:f.name,title:Buffer.from(f.name.slice(33,-4),"base64url").toString()}))});
 }catch{
  return res.status(503).json({error:"Video ombori bilan bog‘lanib bo‘lmadi."});
 }
});

app.post("/api/youtube", youtubeHandler);
app.post("/api/ai", aiHandler);
app.post("/api/ai-chat", aiChatHandler);
// Admin tasdiqlaydigan media reklamalari
app.all("/api/media-promos", mediaPromosHandler);
app.get("/api/media-promo-banner", mediaPromoBannerHandler);
// Telegram bot webhook (setWebhook shu manzilga yo‘naltiriladi)
app.post("/api/webhook", telegramBotWebhook);

// Bosh sahifa va statik fayllar
app.get("/design-preview/:number", async (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
  try {
    const html = await getDesignPreview(
      req.params.number,
      req.query.expires,
      req.query.sig
    );
    const banner = `<div style="position:fixed;z-index:2147483647;inset:0 0 auto;background:#f5d37a;color:#1b1b1b;padding:10px 14px;text-align:center;font:600 14px Arial;box-shadow:0 2px 12px #0005">👀 Dizayn preview — production hali o‘zgarmagan. Tasdiqlash uchun botga qayting.</div><div style="height:42px"></div>`;
    const previewHtml = html
      .replace("</head>", '<base href="/">\n</head>')
      .replace("<body>", `<body>${banner}`);
    res.type("html").send(previewHtml);
  } catch (e) {
    console.error("Design preview error:", e.message);
    res.status(403).json({ error: "Preview ochilmadi yoki muddati tugagan." });
  }
});

app.get("/", (req, res) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  res.sendFile(path.join(__dirname, "index.html"));
});
// Faqat ruxsat etilgan ochiq fayllar (server.js, .env, api/ kodlari ochilmaydi)
const PUBLIC_FILES = new Set(["books.json", "manifest.json", "sw.js", "icon-192.png", "icon-512.png"]);
app.get("/:file", (req, res, next) => {
  if (!PUBLIC_FILES.has(req.params.file)) return next();
  res.sendFile(path.join(__dirname, req.params.file));
});
app.use((req, res) => res.status(404).json({ error: "Topilmadi" }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, "0.0.0.0", () => {
  console.log("Vibe.uz server running on port " + PORT);
  configureTelegram();
});
