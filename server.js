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
import {WebSocketServer} from 'ws';
import {randomBytes as voiceRandom} from 'node:crypto';
// Live mono audio relay. No audio is stored.
const voiceRooms=new Map(Object.entries({
 uz:'O‘zbekiston',msk:'Moskva',dating:'Tanishuv',karaoke:'Karaoke',fun:'Hazil va kulgi',work:'Biznes suhbatlari'
}).map(([id,title])=>[id,{id,title,fixed:true,members:new Map()}]));
const voiceInfo=r=>({id:r.id,title:r.title,private:!!r.private,count:r.members.size});
function voicePrune(){
 const now=Date.now();
 for(const [id,r] of voiceRooms){
  for(const [key,m] of r.members)if(now-m.last>30000){m.socket?.terminate();r.members.delete(key)}
  if(!r.fixed&&!r.members.size)voiceRooms.delete(id);
 }
}
setInterval(voicePrune,10000).unref();
app.post('/api/voice',(req,res)=>{
 res.set('Cache-Control','private, no-store');
 const b=req.body||{};
 const fail=(status,error)=>res.status(status).json({error});
 if(b.action==='list'){
  voicePrune();
  return res.json({rooms:[...voiceRooms.values()].filter(r=>!r.private).map(voiceInfo)});
 }
 const u=typeof b.initData==='string'&&verifyInitData(b.initData);
 if(!u)return fail(401,'Botni Telegramdan qayta oching.');
 const uid=String(u.id);
 if(['join','create'].includes(b.action)){
  voicePrune();
  if(b.action==='create'){
   const title=typeof b.title==='string'?b.title.trim().slice(0,40):'';
   if(!title)return fail(400,'Xonaga nom bering.');
   if(voiceRooms.size>=206)return fail(429,'Hozircha yangi xona ochib bo‘lmaydi.');
   const id=voiceRandom(10).toString('hex');
   voiceRooms.set(id,{id,title,private:b.private===true,members:new Map()});
   b.room=id;
  }
  const r=voiceRooms.get(b.room);
  if(!r)return fail(404,'Xona topilmadi yoki yopilgan.');
  if(r.members.size>=6&&!r.members.has(uid))return fail(409,'Xonada 6 kishi bor. Boshqa xonani tanlang.');
  for(const other of voiceRooms.values()){other.members.get(uid)?.socket?.terminate();other.members.delete(uid)}
  const ticket=voiceRandom(24).toString("hex"),peer=voiceRandom(12).toString('hex');
  r.members.set(uid,{peer,name:String(u.first_name||'Mehmon').slice(0,32),mic:false,last:Date.now(),ticket});
  return res.json({room:voiceInfo(r),peer,ticket});
 }
 const r=voiceRooms.get(b.room),m=r?.members.get(uid);
 if(!m||m.peer!==b.peer||Date.now()-m.last>30000)return fail(410,'Xonaga qayta kiring.');
 if(b.action==='leave'){
  m.socket?.terminate();r.members.delete(uid);voicePrune();return res.json({ok:true});
 }
 const all=[...r.members.values()];
 if(b.action!=='sync')return fail(400,'Noma’lum amal.');
 m.last=Date.now();
 return res.json({members:all.filter(p=>m.last-p.last<=30000).map(({peer,name,mic,socket})=>({peer,name,mic,online:socket?.readyState===1}))});
});

function attachVoice(server){
 const hub=new WebSocketServer({noServer:true,maxPayload:4096,perMessageDeflate:false});
 server.on('upgrade',(req,socket,head)=>{
  if(req.url!=='/api/voice-stream')return socket.destroy();
  hub.handleUpgrade(req,socket,head,ws=>hub.emit('connection',ws));
 });
 hub.on('connection',ws=>{
  let r,m,key,at=0,budget=16000;
  function sendLyrics(text){
   m.caption=text;
   for(const dest of r.members.values())if(dest!==m&&dest.socket?.readyState===1)dest.socket.send(text);
  }
  const timer=setTimeout(()=>ws.terminate(),8000);
  ws.on('error',()=>ws.terminate());
  ws.on('close',()=>{
   clearTimeout(timer);
   if(m&&m.socket===ws){if(m.song)sendLyrics('lyric["",""]');m.socket=null;m.mic=false;m.song=false}
  });
  ws.on('message',(buf,binary)=>{
   if(!m){
    if(binary)return ws.terminate();
    let hello;
    try{hello=JSON.parse(buf.toString())}catch{return ws.terminate()}
    r=voiceRooms.get(hello?.room);
    if(!r)return ws.terminate();
    const pair=[...r.members].find(([,x])=>x.ticket===hello.ticket);
    if(!pair||pair[1].socket)return ws.terminate();
    [key,m]=pair;m.socket=ws;clearTimeout(timer);
    ws.send('ready');for(const x of r.members.values())if(x.song&&x.caption)ws.send(x.caption);return;
   }
   if(r.members.get(key)!==m||Date.now()-m.last>30000)return ws.terminate();
   if(!binary){
    const cmd=buf.toString();
    if(cmd==='song'&&r.id==='karaoke'){
     if([...r.members.values()].some(x=>x!==m&&x.song))return ws.send('busy');
     m.song=true;ws.send('play');
    }else if(cmd==='endSong'){
     if(m.song)sendLyrics('lyric["",""]');m.song=false;
    }else if(cmd.startsWith('lyric')&&m.song){
     if(Date.now()-(m.lastLine||0)<65)return;
     m.lastLine=Date.now();
     try{
      const lines=JSON.parse(cmd.slice(5));
      if(Array.isArray(lines)&&lines.length===2&&lines.every(l=>typeof l==='string'&&l.length<=160))sendLyrics(cmd);
     }catch{}
    }
    else m.mic=cmd==='mic';
    return;
   }
   if((!m.mic&&!m.song)||!buf.length||buf.length%2)return;
   const now=Date.now();
   budget=Math.min(16000,budget+(now-at)*36);at=now;
   if(budget<buf.length)return;
   budget-=buf.length;
   const packet=Buffer.concat([Buffer.from(m.peer,'hex'),buf]);
   for(const dest of r.members.values()){
    const out=dest.socket;
    if(dest!==m&&out?.readyState===1&&out.bufferedAmount<48000&&now-dest.last<=30000)out.send(packet,{binary:true});
   }
  });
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

// Public introduction for social profiles, without Telegram account data.
app.get('/vibe',(req,res)=>res.type('html').send(`<!doctype html>
<html lang="uz"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Vibe.uz — Moskvadagi o‘zbeklar uchun Telegram bot</title>
<meta name="description" content="O‘zbek oshxonalari va masjidlarni xaritadan qidiring, ruscha tarjima qiling va vatandoshlar bilan ovozli suhbatlashing.">
<meta property="og:title" content="Vibe.uz · Moskvada o‘zbek oshxonasini qidiryapsizmi?">
<meta property="og:description" content="Metro nomini yozing, yaqin joylarni toping. Telegramda ovozli suhbatga ham qo‘shiling.">
<meta property="og:type" content="website"><meta name="theme-color" content="#071429">
<style>
*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 85% 2%,#123c53,transparent 55%),#071429;color:#f6f9ff;font:16px/1.5 system-ui,sans-serif}
main{max-width:570px;margin:auto;padding:clamp(22px,6vh,60px) 22px 40px}header{color:#ffdc89;font-weight:850;font-size:25px}h1{font-size:clamp(31px,7vw,46px);line-height:1.09;letter-spacing:-.04em;margin:28px 0 16px}
p,small{color:#c1d5e7}a,button{display:block;width:100%;border-radius:16px;text-decoration:none;text-align:center;padding:15px 10px;font:700 17px system-ui}
a{background:#ffdb87;color:#0a1a33;margin:24px 0}article{display:flex;align-items:center;gap:15px;padding:14px;background:#11263d;border:1px solid #2e4a66;border-radius:18px;margin:10px 0}i{font-style:normal;font-size:28px}small{display:block;font-size:14px}
button{color:#85ecd8;background:none;border:1px solid #396676;margin-top:22px;cursor:pointer}
</style></head>
<body><main><header>▶ Vibe.uz</header><h1>Yaqin atrofda o‘zbek oshxonasi bormi?</h1>
<p>Telegramda «Vibe Yaqinim»ni oching. Metro nomini yozing va «O‘zbek oshxonalari»ni bosing. Natijalar bot ichidagi xaritada chiqadi.</p>
<a href="https://t.me/ViewPayUz_Bot">Telegramda botni ochish →</a>
<article><i>📍</i><div><b>Vibe Yaqinim</b><small>Masjid, halol do‘kon va sartarosh qidiring.</small></div></article>
<article><i>🎙️</i><div><b>Vibe Suhbat</b><small>«Moskva» xonasida suhbatga qo‘shiling yoki tinglang.</small></div></article>
<article><i>💬</i><div><b>Tarjimon</b><small>O‘zbekcha gapni rus tiliga tarjima qiling.</small></div></article>
<button id="share">Do‘stga ulashish ↗</button>
<script>document.getElementById('share').onclick=async function(){
 const url='https://t.me/ViewPayUz_Bot';
 try{if(navigator.share){await navigator.share({text:'Vibe.uz — yaqin o‘zbek oshxonalarini xaritadan toping.',url});return}
 await navigator.clipboard.writeText(url);this.textContent='Havola nusxalandi'}catch(e){if(e.name!=='AbortError')this.textContent=url}
}</script></main></body></html>`));

app.get('/karaoke',(_req,res)=>res.set('Cache-Control','no-store').type('html').send("<!doctype html><html lang=\"uz\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Karaoke · Vibe.uz</title>\n<style>*{box-sizing:border-box}body{margin:0;background:#071529;color:white;font:16px system-ui}main{max-width:520px;margin:auto;padding:16px}h1{font-size:26px;margin:6px 0 16px}select,button,input{width:100%;font:inherit;padding:14px;border:1px solid #536695;border-radius:16px;background:#172b49;color:white}button{background:#ffda80;color:#111830;font-weight:bold;margin:10px 0}article{background:radial-gradient(ellipse at top,#453886,#152342);border-radius:24px;padding:24px 12px;text-align:center;margin:14px 0}#current{font-size:clamp(23px,6vw,32px);font-weight:bold;color:#ffdd85;margin:18px 0 8px}#next{color:#d0daff;min-height:26px}small{color:#91ecde}progress{width:100%;accent-color:#69eacf;height:7px}p{line-height:1.55;color:#c2d0eb;white-space:pre-line}#all{user-select:text}#status{font-size:14px}</style><style>#artists{display:grid;grid-template-columns:1fr 1fr;gap:8px}#artists b{grid-column:1/-1;color:#ffdd85;margin-top:8px}#artists button{background:#173256;color:#fff;border:1px solid #41668d;margin:0;padding:13px 4px;font-size:15px}#artists button.chosen{border-color:#ffdd85;color:#ffdd85}#player iframe{width:100%;aspect-ratio:16/9;border:none;border-radius:14px}#player{scroll-margin:12px}summary{cursor:pointer;padding:18px 0;color:#91ecde}</style></head>\n<body><main><h1>🎙 Karaoke</h1>\n<small>O‘ZBEKCHA VIDEO KARAOKE</small>\n<div id=\"player\"></div>\n<div id=\"artists\">\n<b>Yulduz Usmonova</b>\n<button data-song=\"pnCVHXyDNY0\">Moskovlarga ketdi</button><button data-song=\"iMTjSb30kN8\">Tut qo‘limdan</button>\n<b>Ozodbek Nazarbekov</b>\n<button data-song=\"ty-GsFMuHDA\">Gul</button><button data-song=\"7Jjku32vdqQ\">Sarson</button>\n<b>Ummon</b>\n<button data-song=\"Y7W8wEAIaj8\">Kechirgin</button><button data-song=\"E21XibL8ttE\">Xumorim</button>\n</div><p>Qo‘shiqni tanlang va video ichida ▶ ni bosing. Matn videoda ko‘rsatiladi. YouTube hisobga kirishni so‘rashi mumkin.</p>\n<details id=\"practice\"><summary>Boshqa kuylar · YouTube’siz</summary><select id=\"pick\"  aria-label=\"Qo‘shiq\"><option value=\"3\">Tug‘ilgan kun</option><option value=\"4\">Jingle Bells · O‘zbekcha</option><option value=\"0\">Tun chiroqlari</option><option value=\"1\">Do‘stlar davrasi</option></select>\n<article><small id=\"clock\">KUYLASHGA TAYYOR</small><div id=\"current\">Bugun bayram seniki</div><div id=\"next\">Bu kuy ham seniki</div><progress id=\"progress\" value=\"0\" max=\"1\"></progress></article>\n<button id=\"play\">▶ Musiqani boshlash</button>\n<div id=\"status\" role=\"status\">Bu yerda mikrofon kerak emas. Ovoz faqat sizga eshitiladi.</div>\n<h3>Qo‘shiq matni</h3><p id=\"all\"></p></details></main>\n<script>\nfunction kClassic(ctx,n){\n const birthday=n===3,b=60/(birthday?104:124),bar=birthday?3:4;\n const melody=birthday?[\n [[55,55,57,55,60,59],[0,.65,1,2,3,4],'Bugun bayram seniki'],\n [[55,55,57,55,62,60],[0,.65,1,2,3,4],'Bu kuy ham seniki'],\n [[55,55,67,64,60,59,57],[0,.65,1,2,3,4,5],'Har kuning bo‘lsin bahor'],\n [[65,65,64,60,62,60],[0,.65,1,2,3,4],'Baxt bo‘lsin senga yor']\n ]:[\n [[64,64,64,64,64,64],[0,1,2,4,5,6],'Qor yog‘ar, qor yog‘ar'],\n [[64,67,60,62,64],[0,1,2,3,4],'Shahar oppoq qor'],\n [[65,65,65,65,65,64,64,64,64],[0,1,2,3,4,5,6,6.5,7],'Derazadan boq, azizim'],\n [[64,62,62,64,62,67],[0,1,2,3,4,6],'Qishning zavqi bor!'],\n [[64,64,64,64,64,64],[0,1,2,4,5,6],'Qor yog‘ar, qor yog‘ar'],\n [[64,67,60,62,64],[0,1,2,3,4],'Yulduzlar chaqnar'],\n [[65,65,65,65,65,64,64,64,64],[0,1,2,3,4,5,6,6.5,7],'Do‘stlar bilan bu oqshomda'],\n [[67,67,65,62,60],[0,1,2,3,4],'Qo‘shiqlar yangrar!']\n ];\n const chords=birthday?[60,55,55,60,60,53,55,60]:[60,60,60,60,53,60,55,55,60,60,60,60,53,60,55,60];\n const rate=24000,total=bar*(2+chords.length*2),buf=ctx.createBuffer(1,Math.ceil(rate*(total*b+1)),rate),a=buf.getChannelData(0);\n function hit(t,p,d,v,bright=0){\n  const w=Math.PI*2*440*2**((p-69)/12)/rate,start=Math.round(t*b*rate),length=Math.round(d*b*rate);\n  for(let i=0;i<length&&start+i<a.length;i++){\n   const x=i/length,y=i*w;\n   a[start+i]+=v*Math.min(i/110,1)*Math.exp(-2.6*x)*(1-x*x)*(Math.sin(y)+.28*Math.sin(2*y)+bright*Math.sin(3.01*y)*Math.exp(-7*x));\n  }\n }\n for(let i=0;i<total;i++){\n  const root=i<bar?60:chords[Math.floor((i-bar)/bar)%chords.length];\n  if(i%bar===0)hit(i,root-12,bar,.32);\n  hit(i,root+[0,4,7,12][i%bar],1.3,.16);\n  hit(i+.5,root+7,.65,.1);\n  if(i%bar===1)hit(i,90,.16,.09);\n }\n const rows=[];\n for(let j=0;j<melody.length*2;j++){\n  const [notes,times,text]=melody[j%melody.length],start=bar*(1+2*j)-(birthday?1:0);\n  rows.push([start*b,text]);\n  notes.forEach((p,i)=>hit(start+times[i],p+(j>=melody.length?12:0),Math.min(3,(times[i+1]??2*bar)-times[i]+.28),.36,.42));\n }\n buf.cues=rows;return buf;\n}\nconst kSongs=[\n [96,[57,53,60,55],['Tun chiroqlari yonar','Yo‘llar seni eslatar','Olisdagi azizim','Qo‘shig‘im senga yetar','Oy ham bizga hamrohim','Yulduzlarda nigohim','Tongda ko‘risharmiz biz','Kutgin meni, bahorim']],\n [120,[60,55,57,53],['Bugun shahar uyg‘onar','Har ko‘chada kuy yangrar','Do‘stlar keling davraga','Birga aytaylik yana','Qarsak chaling, jo‘ralar','Dilda quvonch jo‘sh urar','Kuyga to‘lsin bu kecha','O‘ynaylik tong otguncha']]\n];\nfunction kTune(ctx,n){\n if(n===3||n===4)return kClassic(ctx,n);\n const [bpm,roots]=kSongs[n],beat=60/bpm,rate=22050;\n const buf=ctx.createBuffer(1,Math.ceil(rate*beat*72),rate),a=buf.getChannelData(0);\n function note(t,m,len,v){\n  const w=2*Math.PI*440*2**((m-69)/12)/rate,start=Math.round(t*rate);\n  for(let i=0;i<len*rate&&start+i<a.length;i++){\n   const env=Math.min(i/160,1)*Math.exp(-4*i/(len*rate))*(1-i/(len*rate));\n   a[start+i]+=v*env*(Math.sin(i*w)+.24*Math.sin(i*w*2));\n  }\n }\n for(let bar=0;bar<18;bar++){\n  const root=roots[(bar+3)%4],third=root===57?3:4;\n  for(let j=0;j<8;j++){\n   const t=(bar*4+j/2)*beat;\n   note(t,root+[0,7,12,third,7,12,third+12,7][j],beat*1.6,.24);\n   if(j%4===0){note(t,root-12,beat*2,.4);note(t,35,.23,.26)}\n   if(j%2===1)note(t,101,.07,.07);\n   if(j%4===2)note(t,64,.1,.15);\n  }\n }\n return buf;\n}\n\nconst el=id=>document.getElementById(id);\nlet ctx,source,timer,rows,track;\nfunction stop(){\n clearInterval(timer);\n if(source){source.onended=null;source.stop();source.disconnect();source=null}\n el('play').textContent='▶ Musiqani boshlash';\n el('clock').textContent='KUYLASHGA TAYYOR';el('progress').value=0;\n if(rows){el('current').textContent=rows[0][1];el('next').textContent=rows[1][1]}\n}\nfunction choose(){\n stop();const n=Number(el('pick').value);\n const preview={createBuffer:(c,len,rate)=>({duration:len/rate,getChannelData:()=>new Float32Array(len)})};\n track=kTune(preview,n);\n rows=track.cues||kSongs[n][2].map((w,i)=>[(4+8*i)*60/kSongs[n][0],w]);\n el('all').textContent=rows.map(r=>r[1]).join('\\n');stop()\n}\nel('pick').onchange=choose;\nel('play').onclick=async()=>{\n if(source)return stop();\n try{\n  ctx??=new (window.AudioContext||window.webkitAudioContext)();\n  await ctx.resume();\n  if(source)return;\n  const buf=kTune(ctx,Number(el('pick').value));\n  const node=source=ctx.createBufferSource();node.buffer=buf;node.connect(ctx.destination);\n  node.onended=()=>{if(source===node)stop()};\n  const start=ctx.currentTime;node.start();\n  el('play').textContent='■ To‘xtatish';el('status').textContent='Sariq satrni kuylang. Pastda keyingi satr ko‘rinadi.';\n  function tick(){\n   const t=ctx.currentTime-start;let i=0;while(i<rows.length&&rows[i][0]<=t)i++;\n   el('progress').value=t/buf.duration;\n   el('clock').textContent=i?Math.floor(t)+' / '+Math.round(buf.duration)+' s':'Boshlashga '+Math.ceil(rows[0][0]-t)+' s';\n   el('current').textContent=rows[Math.max(0,i-1)][1];el('next').textContent=rows[Math.max(1,i)]?.[1]||'♫';\n  }\n  tick();timer=setInterval(tick,100)\n }catch{stop();el('status').textContent='Ovoz ochilmadi. Ovoz balandligini tekshirib, yana bosing.'}\n};\nconst player=el('player');\nfor(const button of document.querySelectorAll('[data-song]')){\n button.onclick=()=>{\n  stop();el('practice').open=false;\n  for(const item of document.querySelectorAll('[data-song]'))item.classList.toggle('chosen',item===button);\n  const frame=document.createElement('iframe');\n  frame.title=button.textContent+' · Karaoke';\n  frame.allow='autoplay; encrypted-media; fullscreen; picture-in-picture';\n  frame.allowFullscreen=true;frame.referrerPolicy='strict-origin-when-cross-origin';\n  frame.src='https://www.youtube.com/embed/'+button.dataset.song+'?playsinline=1&rel=0&autoplay=1';\n  player.replaceChildren(frame);player.scrollIntoView({block:'start'});\n };\n}\nel('practice').ontoggle=()=>{if(el('practice').open)player.replaceChildren();else stop()};\nwindow.addEventListener('pagehide',()=>{stop();player.replaceChildren()});choose();\n</script></body></html>\n"));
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

// One Vibe.uz story per Moscow calendar day, shared by every Mini App user.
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
 return {date,section,headline,content,button,title:"Vibe.uz",link_url:TELEGRAM_WEBHOOK_URL+"/#daily-"+date,expires_at:new Date((day+2)*storyDay-10800000).toISOString()};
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
const PORT = process.env.PORT || 3000;
const voiceHttp=app.listen(PORT, "0.0.0.0", () => {
  console.log("Vibe.uz server running on port " + PORT);
  configureTelegram();
  startDaily();
});

attachVoice(voiceHttp);
