import express from "express";
import {createSmsRuTrialRoute} from "./api/_lib/sms-ru-route.mjs";
import {startPrivateBackups,backupReady} from "./api/_lib/private-backup.js";
import {createShortIdMigrationWorker} from "./api/_lib/short-id-migration.js";
import {baselineHeaders,safeErrors} from "./api/_lib/request-security.js";
import {createSharedRateLimiter} from "./api/_lib/shared-rate-limit.js";
import { createSiteChat } from "./api/vibe-chat.js";
import { createSiteLive } from "./api/_lib/site-live.js";
import { createLivePush } from "./api/_lib/live-push.js";
import profileHandler, { prepareRegistration, registrationReady } from "./api/profile.js";
import { createTvHandler } from "./tv.js";
import {createSerialMediaHandler} from "./api/_lib/serial-media.js";
import {createRenewtestReleasePublisher} from "./api/_lib/renewtest-release-publisher.mjs";
import siteTranslateHandler from "./api/site-translate.js";
import { installPortal } from "./api/_lib/web-portal.js";
import path from "path";
import { verifyTelegramInitData } from "./api/telegram-auth.js";
import { fileURLToPath } from "url";
import { getDesignPreview } from "./api/design-agent.js";
import {
  isTelegramWebhookOwner,
  telegramWebhookSecret,
  TELEGRAM_WEBHOOK_URL,
} from "./api/telegram-webhook-owner.js";

// Mavjud handlerlar: fayl yo‘q yoki xato bo‘lsa ham server ishga tushadi (faqat o‘sha xizmat 503 qaytaradi)
async function loadHandler(file) {
  try {
    const mod = await import(file);
    if (typeof mod.default !== "function") throw new Error("default export yo‘q");
    return mod.default;
  } catch (e) {
    console.error("Handler yuklanmadi");
    return (req, res) => res.status(503).json({ error: "Bu xizmat hozir ishlamayapti" });
  }
}
const meHandler = await loadHandler("./api/me.js");
const storiesHandler = await loadHandler("./api/stories.js");
const telegramBotWebhook = await loadHandler("./api/webhook.js");
const youtubeHandler = await loadHandler("./api/youtube.js");
const aiHandler = await loadHandler("./api/ai.js");
const aiChatHandler = await loadHandler("./api/ai-chat.js");
const studentExport = await loadHandler("./api/talaba-export.js");
const dictionaryHandler = await loadHandler("./api/dictionary.js");
const schoolHandler = await loadHandler("./api/school.js");
const lifeHandler = await loadHandler("./api/life.js");
const mediaPromosHandler = await loadHandler("./api/media-promos.js");
const mediaPromoBannerHandler = await loadHandler("./api/media-promo-banner.js");
const datingHandler = await loadHandler("./api/dating.js");

const app = express();
app.disable("x-powered-by");
app.use(baselineHeaders);
// Disabled by default; authenticate the one-time operator before reading the
// exact raw APK body. All normal JSON/form request handling stays unchanged.
app.post("/api/native/renewtest-publish",createRenewtestReleasePublisher({open:prepareRegistration,ready:registrationReady}));
// First check is before body parsing, so oversized image floods cannot
// repeatedly allocate request buffers before their shared quota is checked.
const sharedRate=createSharedRateLimiter();
app.use((req,res,next)=>sharedRate.edge(req,res,next).catch(next));
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || process.env.BOT_TOKEN;
const SB = process.env.SUPABASE_URL;
const SB_KEY = process.env.SUPABASE_SERVICE_KEY;
const REASONS = ["spam", "haqorat", "firibgarlik", "yolgon_profil", "boshqa"];
const APP_URL =
  (process.env.APP_URL ||
  (process.env.RAILWAY_PUBLIC_DOMAIN
    ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`
    : "")).replace(/\/+$/, "");

app.use("/api/youtube",express.json({limit:"16kb"}),express.urlencoded({extended:false,limit:"16kb"}));
app.use("/api/ai-chat",express.json({limit:"12mb"}),express.urlencoded({extended:false,limit:"12mb"}));
app.use("/api/ai",express.json({limit:"850kb"}),express.urlencoded({extended:false,limit:"850kb"}));
app.use("/api/site-translate",express.json({limit:"64kb"}));
app.use("/api/nearby-places",express.json({limit:"1kb"}));
app.use("/api/site-ads",express.json({limit:"4kb"}));
app.use("/api/site-support",express.json({limit:"8kb"}));
app.use("/api/site-service-open",express.json({limit:"1kb"}));
app.use("/api/site-moderation",express.json({limit:"6kb"}));
app.use("/admin-app/api/stories",express.json({limit:"4300kb"}),express.urlencoded({extended:true,limit:"4300kb"}));
app.use("/admin-app/api/dating",express.json({limit:"16kb"}),express.urlencoded({extended:true,limit:"16kb"}));
app.use("/admin-app/api",express.json({limit:"16kb"}));
app.use("/api/site-premium",express.json({limit:"6kb"}));
app.use("/api/site-live",express.json({limit:"4kb"}));
app.use("/api/voice",express.json({limit:"16kb"}));
app.use("/api/site-live-push",express.json({limit:"6kb"}));
app.use("/api/stories",express.json({limit:"4300kb"}),express.urlencoded({extended:true,limit:"4300kb"}));
app.use("/api/site-premium-file",express.json({limit:"650kb"}));
app.use("/api/site-feed",express.json({limit:"1450kb"}),express.urlencoded({extended:true,limit:"1450kb"}));
app.use("/api/site-reels",express.json({limit:"5500kb"}),express.urlencoded({extended:true,limit:"5500kb"}));
app.use("/api/site",express.json({limit:"18kb"}),express.urlencoded({extended:true,limit:"18kb"}));
app.use("/api/native",express.json({limit:"18kb"}),express.urlencoded({extended:true,limit:"18kb"}));
app.use("/api/profile",express.json({limit:"512kb"}),express.urlencoded({extended:true,limit:"512kb"}));
app.use("/api/dating",express.json({limit:"512kb"}),express.urlencoded({extended:true,limit:"512kb"}));
app.use("/api/site-preferences",express.json({limit:"512kb"}),express.urlencoded({extended:true,limit:"512kb"}));
const smsRuTrial=createSmsRuTrialRoute({apiId:process.env.SMS_RU_API_ID,ownerPhone:process.env.SMS_RU_TEST_PHONE,access:process.env.SMS_RU_TRIAL_ACCESS});
app.post("/api/native-sms-trial",express.json({limit:"1kb"}),(req,res,next)=>sharedRate.credentials(req,res,next).catch(next),smsRuTrial||((_req,res)=>res.status(404).json({error:"Sinov yopiq."})));
app.use("/api/vibe-chat",express.json({limit:"4300kb"}),express.urlencoded({extended:true,limit:"4300kb"}));
app.use("/api/school",express.json({limit:"18kb"}));
app.use("/api/life",express.json({limit:"18kb"}));
app.use("/api/talaba-export",express.json({limit:"700kb"}));
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));
app.use((req,res,next)=>sharedRate.credentials(req,res,next).catch(next));
const {nameEmoji,sendLiveGift} = installPortal(app,{sharedRate});
const siteChat = createSiteChat({nameEmoji,sharedRate});
const livePush = createLivePush();
const siteLive = createSiteLive({sendLiveGift,onStart:stream=>livePush.notify(stream)});
app.post("/api/site-live",siteLive.connect);
app.get("/api/site-live/status",siteLive.publicStatus);
app.post("/api/site-live-push",livePush.handler);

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
  const secret = telegramWebhookSecret(BOT_TOKEN);

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
    const webhookBody = {
      url: `${TELEGRAM_WEBHOOK_URL}/api/webhook`,
      secret_token: secret,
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

    webhookReady = true;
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

      console.log("Telegram webhook configured");
      return;
    } catch (e) {
      console.error("Telegram setup failed");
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

let webhookReady = false, callbackModeReady = false, channelSchedule;
async function startChannelSchedule() {
  if (!BOT_TOKEN || !isTelegramWebhookOwner(process.env.RAILWAY_PUBLIC_DOMAIN, APP_URL)) return;
  const { channelBot, checkChannelAccess, configureTelegramCallbacks } = await import("./api/webhook.js");
  channelSchedule = channelBot.schedule;
  channelSchedule.start();
  callbackModeReady = await configureTelegramCallbacks();
  await checkChannelAccess();
}

// Health
let shortIdMigrationWorker=null;
app.get("/health", (req, res) => res.json({
  shortIdMigrationState:shortIdMigrationWorker?.status()||"waiting",
  ok: true,
  registrationReady: registrationReady(),
  backupReady: backupReady(),
  telegramConfigured: Boolean(BOT_TOKEN),
  publicUrlConfigured: Boolean(APP_URL),
  channelSchedulerReady: Boolean(webhookReady && channelSchedule?.ready),
  telegramCallbackModeReady: webhookReady && callbackModeReady,
}));

// Profil: hamma uchun ro‘yxat (Telegram ID yo‘q)
import {createVoiceRooms} from './api/_lib/voice-rooms.js';
import {createVoiceAvatar} from './api/_lib/voice-avatar.js';
const voice=createVoiceRooms({verifyInitData,avatarFor:createVoiceAvatar(prepareRegistration)});
app.post('/api/voice',voice.handle);
function attachVoice(server){
 server.on('upgrade',(req,socket,head)=>{
  if(req.url==='/api/site-direct')return siteChat.upgrade(req,socket,head);
  if(req.url==='/api/site-live-stream')return siteLive.upgrade(req,socket,head);
  if(req.url!=='/api/voice-stream')return socket.destroy();
  return voice.upgrade(req,socket,head);
 });
}

// City-only, voluntary presence. No device coordinates or permanent records.
const nearbyMembers=new Map();
const nearbyCities=['Moskva','Sankt-Peterburg','Qozon','Yekaterinburg','Novosibirsk','Toshkent','Samarqand','Buxoro','Andijon','Namangan','Farg‘ona'];
function pruneNearby(){
 for(const [id,m] of nearbyMembers)if(m.until<=Date.now())nearbyMembers.delete(id);
}
setInterval(pruneNearby,60000).unref();
app.post('/api/nearby-members',(req,res)=>{
 res.set('Cache-Control','private, no-store');
 const {initData,city,action,consent}=req.body||{};
 const user=typeof initData==='string'&&verifyInitData(initData);
 if(!user)return res.status(401).json({error:'Botni Telegram orqali qayta oching.'});
 if(!nearbyCities.includes(city)||!['list','join','leave'].includes(action))return res.sendStatus(400);
 pruneNearby();
 if(action==='join'){
  if(consent!==true||!/^[a-zA-Z0-9_]{5,32}$/.test(user.username||''))return res.status(400).json({error:'Telegram profilingizga username qo‘ying va rozilikni belgilang.'});
  nearbyMembers.set(user.id,{city,name:user.username,until:Date.now()+3600000});
 }
 if(action==='leave')nearbyMembers.delete(user.id);
 const names=[];
 for(const [id,m] of nearbyMembers)if(id!==user.id&&m.city===city)names.push(m.name);
 res.json({mine:nearbyMembers.get(user.id)||null,names:names.slice(-100)});
});

app.get("/api/profile", profileHandler);
app.post("/api/profile", profileHandler);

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

app.get("/api/tv", createTvHandler());
app.get("/web/hls.min.js", (_req, res) => {
  res.set("Cache-Control", "public, max-age=86400");
  res.sendFile(path.join(__dirname, "node_modules/hls.js/dist/hls.min.js"));
});

// ---- Mavjud endpointlaringiz ----
app.post("/api/me", meHandler);
// Vibe chat va qo‘ng‘iroq (api/vibe-chat.js to‘liq boshqaradi)
app.post("/api/vibe-chat", siteChat.connect);
// Vibe Tanishuv: profil saqlash va boshqa tanishuv API amallari
app.post("/api/dating", datingHandler);
app.post("/api/stories", storiesHandler);
// Read-only access for episodes uploaded before automatic publishing.
app.post("/api/serial-media",createSerialMediaHandler({
 authenticate:(req,initData)=>req.siteViewer||(typeof initData==="string"&&verifyInitData(initData)),
 openFiles:async()=>{
  const {createClient}=await import("@supabase/supabase-js");
  const storage=createClient((SB||"").replace(/\/rest\/v1\/?$/,""),process.env.SUPABASE_SECRET_KEY||SB_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}}).storage;
  const files=storage.from("vibe-serial-media");
  return {list:(category,options)=>files.list(category,options),createSignedUrl:(name,seconds)=>files.createSignedUrl(name,seconds)};
 }
}));
app.post("/api/site-translate",siteTranslateHandler);

app.post("/api/youtube", youtubeHandler);
app.post("/api/ai", aiHandler);
app.get("/api/ai-chat", aiChatHandler);
app.post("/api/ai-chat", aiChatHandler);
app.post("/api/talaba-export", studentExport);
app.get("/api/dictionary", dictionaryHandler);
app.post("/api/school",schoolHandler);
app.post("/api/life",lifeHandler);
const studentFiles = new Set(["app.js","catalog.js","universities.js","style.css","work.js"]);
app.get("/talaba/:file", (req,res,next)=>{
  const {file}=req.params;
  if(studentFiles.has(file)){
    res.setHeader("Cache-Control","no-cache");
    return res.sendFile(path.join(__dirname,"talaba",file));
  }
  if(file==="pdf.min.mjs"||file==="pdf.worker.min.mjs"){
    res.type("application/javascript");
    return res.sendFile(path.join(__dirname,"node_modules/pdfjs-dist/legacy/build",file));
  }
  next();
});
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
    console.error("Design preview error:");
    res.status(403).json({ error: "Preview ochilmadi yoki muddati tugagan." });
  }
});

// Public introduction for social profiles, without Telegram account data.
app.get('/vibe',(req,res)=>res.type('html').send(`<!doctype html>
<html lang="uz"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>VibeGo.uz — Moskvadagi o‘zbeklar uchun Telegram bot</title>
<meta name="description" content="O‘zbek oshxonalari va masjidlarni xaritadan qidiring, ruscha tarjima qiling va vatandoshlar bilan ovozli suhbatlashing.">
<meta property="og:title" content="VibeGo.uz · Moskvada o‘zbek oshxonasini qidiryapsizmi?">
<meta property="og:description" content="Metro nomini yozing, yaqin joylarni toping. Telegramda ovozli suhbatga ham qo‘shiling.">
<meta property="og:type" content="website"><meta name="theme-color" content="#071429">
<style>
*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 85% 2%,#123c53,transparent 55%),#071429;color:#f6f9ff;font:16px/1.5 system-ui,sans-serif}
main{max-width:570px;margin:auto;padding:clamp(22px,6vh,60px) 22px 40px}header{color:#ffdc89;font-weight:850;font-size:25px}h1{font-size:clamp(31px,7vw,46px);line-height:1.09;letter-spacing:-.04em;margin:28px 0 16px}
p,small{color:#c1d5e7}a,button{display:block;width:100%;border-radius:16px;text-decoration:none;text-align:center;padding:15px 10px;font:700 17px system-ui}
a{background:#ffdb87;color:#0a1a33;margin:24px 0}article{display:flex;align-items:center;gap:15px;padding:14px;background:#11263d;border:1px solid #2e4a66;border-radius:18px;margin:10px 0}i{font-style:normal;font-size:28px}small{display:block;font-size:14px}
button{color:#85ecd8;background:none;border:1px solid #396676;margin-top:22px;cursor:pointer}
</style></head>
<body><main><header>▶ VibeGo.uz</header><h1>Yaqin atrofda o‘zbek oshxonasi bormi?</h1>
<p>Telegramda «Vibe Yaqinim»ni oching. Metro nomini yozing va «O‘zbek oshxonalari»ni bosing. Natijalar bot ichidagi xaritada chiqadi.</p>
<a href="https://t.me/ViewPayUz_Bot">Telegramda botni ochish →</a>
<article><i>📍</i><div><b>Vibe Yaqinim</b><small>Masjid, halol do‘kon va sartarosh qidiring.</small></div></article>
<article><i>🎙️</i><div><b>Vibe Suhbat</b><small>«Moskva» xonasida suhbatga qo‘shiling yoki tinglang.</small></div></article>
<article><i>💬</i><div><b>Tarjimon</b><small>O‘zbekcha gapni rus tiliga tarjima qiling.</small></div></article>
<button id="share">Do‘stga ulashish ↗</button>
<script>document.getElementById('share').onclick=async function(){
 const url='https://t.me/ViewPayUz_Bot';
 try{if(navigator.share){await navigator.share({text:'VibeGo — yaqin o‘zbek oshxonalarini xaritadan toping.',url});return}
 await navigator.clipboard.writeText(url);this.textContent='Havola nusxalandi'}catch(e){if(e.name!=='AbortError')this.textContent=url}
}</script></main></body></html>`));

// Public privacy policy, available without signing in.
app.get("/privacy", (_req,res)=>{res.setHeader("Cache-Control","no-cache");res.sendFile(path.join(__dirname,"privacy.html"));});

// Faqat ruxsat etilgan ochiq fayllar (server.js, .env, api/ kodlari ochilmaydi)
const PUBLIC_FILES = new Set(["books.json", "manifest.json", "sw.js", "icon-192.png", "icon-512.png"]);
app.get("/:file", (req, res, next) => {
  if (!PUBLIC_FILES.has(req.params.file)) return next();
  res.sendFile(path.join(__dirname, req.params.file));
});

// One VibeGo.uz story per Moscow calendar day, shared by every Mini App user.
const storyTopics=[
 ["usta","Usta kerakmi?","E’londa shahar, ish hajmi va muddatni yozing. Masalan, «Moskva, 60 m² devorni bo‘yash, 3 kun».","E’lon tayyorlash"],
 ["translator","Bugungi ruscha ibora","«Когда можно приступить к работе?» — «Ishni qachon boshlash mumkin?»","Tarjimonni ochish"],
 ["games","Bir daqiqa tanaffus","Tosh, qaychi, qog‘oz o‘yinida ketma-ket uch marta yuta olasizmi?","O‘ynash"],
 ["books","Bugun 5 sahifa","Kuniga 5 sahifa o‘qisangiz, bir haftada 35 sahifa bo‘ladi. Hozir birinchi sahifadan boshlang.","Kitob tanlash"],
 ["ai","AI bilan e’lon yozing","Shunday so‘rab ko‘ring — «Men bo‘yoqchiman. Xizmatlarim haqida 3 jumlalik ruscha e’lon yoz».","AI xizmatlari"],
 ["weather","Ertaga nima kiyasiz?","Ko‘chaga chiqishdan oldin haroratni va yog‘ingarchilikni tekshiring.","Ob-havo"],
 ["namoz","Shaharni tekshiring","Namoz jadvalini ochib, turgan shahringizni tanlang. Qibla yo‘nalishini ham shu yerda topasiz.","Jadvalni ochish"],
 ["translator","Narxni kelishamiz","«Сколько стоит квадратный метр?» — «Bir kvadrat metri qancha turadi?»","Tarjima qilish"],
 ["usta","Ish qidiryapsizmi?","Mutaxassisligingiz, tajribangiz va qaysi hududda ishlay olishingizni birinchi qatorda yozing.","Vibe Usta"],
 ["games","Birinchi yurish","Bugun birinchi yurishda qog‘ozni tanlang. Raqib nima chiqaradi?","O‘yinni ochish"],
 ["ai","Ruscha xabar kerakmi?","AI yordamchidan «Ertaga soat 9 da kelaman degan gapni rus tilida muloyim yoz» deb so‘rang.","AI yordamchi"],
 ["books","O‘qiganingiz yodingizdami?","Bir bobni o‘qing. Kitobni yopib, asosiy fikrini uchta gap bilan aytib ko‘ring.","Kitoblar"],
 ["translator","Uchrashuv joyi","«Пришлите, пожалуйста, адрес» — «Iltimos, manzilni yuboring».","Tarjimon"],
 ["usta","Ish hajmini yozing","Devorning eni 4 metr, balandligi 3 metr bo‘lsa, yuzasi 12 m². E’londa eshik va derazalar maydonini ham hisobga oling.","E’lon tayyorlash"]
];
const storyDay=86400000;
function storyForDate(now){
 const day=Math.floor((now+10800000)/storyDay);
 const [section,headline,content,button]=storyTopics[day%storyTopics.length];
 const date=new Date(day*storyDay).toISOString().slice(0,10);
 return {date,section,headline,content,button,title:"VibeGo.uz",link_url:TELEGRAM_WEBHOOK_URL+"/#daily-"+date,expires_at:new Date((day+2)*storyDay-10800000).toISOString()};
}
let dailyState=null,publishing=false;
async function publishDaily(){
 const today=storyForDate(Date.now());
 if(publishing||dailyState?.date===today.date||process.env.VIBE_AUTO_STORY==="off"||!isTelegramWebhookOwner(process.env.RAILWAY_PUBLIC_DOMAIN,APP_URL))return;
 publishing=true;
 try{
  const {createClient}=await import("@supabase/supabase-js");
  const db=createClient((SB||"").replace(/\/rest\/v1\/?$/,""),process.env.SUPABASE_SECRET_KEY||SB_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
  const existing=await db.from("viewpay_stories").select("id,created_at").eq("link_url",today.link_url).limit(1);
  if(existing.error)throw existing.error;
  let row=existing.data[0];
  if(!row){
   const now=Date.now();
   const saved=await db.from("viewpay_stories").insert({title:today.title,content:today.headline+"\n"+today.content,created_by:"8728511614",media_type:"none",link_url:today.link_url,expires_at:new Date(now+2*storyDay).toISOString()}).select("id,created_at").single();
   if(saved.error)throw saved.error;
   row=saved.data;
  }
  dailyState={date:today.date,id:row.id};
 }catch(e){console.warn("Daily story unavailable",e?.code||"configuration");}
 finally{publishing=false}
}
app.get("/api/story-today",(req,res)=>{
 res.set("Cache-Control","no-store");
 if(process.env.VIBE_AUTO_STORY==="off")return res.json({stories:[]});
 const now=Date.now(),today=storyForDate(now);
 res.json({published:dailyState?.date===today.date,stories:[today,storyForDate(now-storyDay),storyForDate(now-2*storyDay)]});
});
function startDaily(){
 const tick=()=>{publishDaily().catch(()=>{});const untilTomorrow=storyDay-((Date.now()+10800000)%storyDay);setTimeout(tick,Math.min(300000,untilTomorrow+100)).unref()};
 tick();
}

app.use((req, res) => res.status(404).json({ error: "Topilmadi" }));
app.use(safeErrors);
const PORT = process.env.PORT || 3000;
const voiceHttp=app.listen(PORT, "0.0.0.0", () => {
  console.log("VibeGo.uz server running on port " + PORT + " (Node " + process.versions.node + ")");
  prepareRegistration().then(()=>{
    if(registrationReady()){shortIdMigrationWorker=createShortIdMigrationWorker({open:prepareRegistration});shortIdMigrationWorker.start();}
  }).catch(() => console.warn("[Profil] Private storage check failed"));
  configureTelegram();
  startChannelSchedule().catch(() => console.warn("[Kanal] Scheduler startup failed"));
  startDaily();
  startPrivateBackups();
  import("./api/youtube.js").then(m=>m.startSerialUpdates()).catch(()=>console.warn("[Seriallar] Yangilash ishga tushmadi"));
});

attachVoice(voiceHttp);



