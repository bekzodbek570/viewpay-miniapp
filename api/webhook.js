import { createClient } from "@supabase/supabase-js";

// Muhit o‘zgaruvchilari: ikkala nomdan biri yetarli
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || process.env.BOT_TOKEN;
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_KEY;
const APP_URL = process.env.APP_URL || "https://viewpay-miniapp-production-758d2782.up.railway.app";
const CHANNEL = "@Bkbloger";
const db = SUPABASE_URL && SUPABASE_KEY ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;

async function tg(method, body) {
  const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const d = await r.json();
  if (!r.ok || !d.ok) throw new Error(d.description || "Telegram API xatosi");
  return d;
}

const mention = (p) => (p.username ? `@${p.username}` : p.name);
const playerName = (u) =>
  [u.first_name, u.last_name].filter(Boolean).join(" ") || u.username || `O'yinchi ${u.id}`;

async function send(chat_id, text, reply_markup) {
  return tg("sendMessage", {
    chat_id,
    text,
    ...(reply_markup ? { reply_markup } : {}),
    disable_web_page_preview: true,
  });
}

async function getActiveGame(chatId) {
  const { data, error } = await db
    .from("mafia_games")
    .select("*")
    .eq("chat_id", chatId)
    .in("status", ["lobby", "night", "day"])
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function saveGame(game, state, status = game.status) {
  const { error } = await db
    .from("mafia_games")
    .update({ state, status, updated_at: new Date().toISOString() })
    .eq("id", game.id);
  if (error) throw error;
  game.state = state;
  game.status = status;
}

function lobbyKeyboard(gameId) {
  return {
    inline_keyboard: [
      [{ text: "🙋‍♂️ O‘yinga qo‘shilish", callback_data: `mf:${gameId}:join` }],
      [{ text: "🎬 O‘yinni boshlash", callback_data: `mf:${gameId}:start` }],
    ],
  };
}

function targetKeyboard(gameId, action, players) {
  return {
    inline_keyboard: players.map((p) => [{
      text: p.name,
      callback_data: `mf:${gameId}:${action}:${p.id}`,
    }]),
  };
}

async function mafiaCommand(message) {
  const chatId = message.chat.id;
  if (message.chat.type === "private") {
    return send(chatId, "Mafia o‘yini guruhda o‘ynaladi. Botni guruhga qo‘shing va guruhda /mafia buyrug‘ini yuboring.");
  }

  const active = await getActiveGame(chatId);
  if (active) {
    return send(chatId, "Bu guruhda allaqachon faol Mafia o‘yini bor. Avval uni yakunlang.");
  }

  const host = {
    id: message.from.id,
    name: playerName(message.from),
    username: message.from.username || null,
    role: null,
    alive: true,
  };
  const initialState = {
    host_id: message.from.id,
    players: [host],
    phase: "lobby",
    round: 0,
    votes: {},
    night: {},
    message_id: null,
  };

  const { data, error } = await db
    .from("mafia_games")
    .insert({ chat_id: chatId, status: "lobby", state: initialState })
    .select("*")
    .single();
  if (error) throw error;

  const sent = await send(
    chatId,
    "🕵️ MAFIA O‘YINI\n\nO‘yinga qo‘shilish uchun tugmani bosing.\nKamida 5 nafar o‘yinchi kerak.\n\nBoshlovchi: " + host.name + "\nO‘yinchilar: 1",
    lobbyKeyboard(data.id)
  );
  initialState.message_id = sent.result.message_id;
  await saveGame(data, initialState, "lobby");
}

async function joinGame(q, game) {
  const s = game.state;
  if (game.status !== "lobby") {
    return tg("answerCallbackQuery", { callback_query_id: q.id, text: "O‘yin allaqachon boshlangan.", show_alert: true });
  }
  if (s.players.some((p) => p.id === q.from.id)) {
    return tg("answerCallbackQuery", { callback_query_id: q.id, text: "Siz allaqachon ro‘yxatdasiz." });
  }
  s.players.push({
    id: q.from.id,
    name: playerName(q.from),
    username: q.from.username || null,
    role: null,
    alive: true,
  });
  await saveGame(game, s, "lobby");
  await tg("answerCallbackQuery", { callback_query_id: q.id, text: "O‘yinga qo‘shildingiz!" });
  await tg("editMessageText", {
    chat_id: game.chat_id,
    message_id: s.message_id,
    text: `🕵️ MAFIA O‘YINI\n\nO‘yinga qo‘shilish uchun tugmani bosing.\nKamida 5 nafar o‘yinchi kerak.\n\nBoshlovchi: ${s.players[0].name}\nO‘yinchilar (${s.players.length}):\n${s.players.map((p, i) => `${i + 1}. ${p.name}`).join("\n")}`,
    reply_markup: lobbyKeyboard(game.id),
  });
}

async function startGame(q, game) {
  const s = game.state;
  if (q.from.id !== s.host_id) {
    return tg("answerCallbackQuery", { callback_query_id: q.id, text: "Faqat o‘yinni ochgan odam boshlashi mumkin.", show_alert: true });
  }
  if (s.players.length < 5) {
    return tg("answerCallbackQuery", { callback_query_id: q.id, text: "Boshlash uchun kamida 5 nafar o‘yinchi kerak.", show_alert: true });
  }

  const shuffled = [...s.players].sort(() => Math.random() - 0.5);
  const roles = ["mafia", "doctor", "commissioner", ...Array(shuffled.length - 3).fill("civilian")];
  shuffled.forEach((p, i) => { p.role = roles[i]; });
  s.players = shuffled;
  s.phase = "night";
  s.round = 1;
  s.night = { mafia_target: null, doctor_target: null, commissioner_target: null };
  s.votes = {};
  await saveGame(game, s, "night");
  await tg("answerCallbackQuery", { callback_query_id: q.id, text: "O‘yin boshlandi!" });

  await tg("editMessageText", {
    chat_id: game.chat_id,
    message_id: s.message_id,
    text: "🌙 1-kecha boshlandi. Rollaringiz shaxsiy xabarda yuborildi. Guruhda /mafiahelp buyrug‘i orqali qoidalarni ko‘rishingiz mumkin.",
  });

  for (const p of s.players) {
    const roleText = {
      mafia: "🔪 Siz — MAFIYA. Kechasi bitta o‘yinchini tanlang.",
      doctor: "🩺 Siz — DOKTOR. Kechasi bir o‘yinchini qutqarish uchun tanlang.",
      commissioner: "🕵️ Siz — KOMISSAR. Kechasi bir o‘yinchini tekshiring.",
      civilian: "👨‍🌾 Siz — TINCH AHOLI. Kunduzi muhokama qilib, mafiyani toping.",
    }[p.role];
    try {
      await send(p.id, `🎭 Sizning rolingiz: ${roleText}`);
    } catch (e) {
      // O‘yinchi rol va amal xabarlarini olishi uchun avval botga shaxsiy /start yuborishi kerak.
      await send(game.chat_id, `⚠️ ${p.name}: botga shaxsiy xabar yuboring va /start bosing, aks holda rolingizni ololmaysiz.`);
    }
  }
  await promptNight(game);
}

async function promptNight(game) {
  const s = game.state;
  const alive = s.players.filter((p) => p.alive);
  const mafia = s.players.find((p) => p.role === "mafia" && p.alive);
  const doctor = s.players.find((p) => p.role === "doctor" && p.alive);
  const commissioner = s.players.find((p) => p.role === "commissioner" && p.alive);

  for (const [p, action, text] of [
    [mafia, "mafia", "🔪 Mafiya: kimni yo‘q qilmoqchisiz?"],
    [doctor, "doctor", "🩺 Doktor: kimni qutqarasiz?"],
    [commissioner, "commissioner", "🕵️ Komissar: kimni tekshirasiz?"],
  ]) {
    if (p) {
      try {
        await send(p.id, text, targetKeyboard(game.id, action, alive.filter((x) => x.id !== p.id || action === "doctor")));
      } catch (e) {
        await send(game.chat_id, `⚠️ ${p.name} bot bilan shaxsiy chatni ochmagan. Botga /start yuborishi kerak.`);
      }
    }
  }
  await resolveNightIfReady(game);
}

async function resolveNightIfReady(game) {
  const s = game.state;
  const mafia = s.players.find((p) => p.role === "mafia" && p.alive);
  const doctor = s.players.find((p) => p.role === "doctor" && p.alive);
  const commissioner = s.players.find((p) => p.role === "commissioner" && p.alive);
  if ((mafia && !s.night.mafia_target) || (doctor && !s.night.doctor_target) || (commissioner && !s.night.commissioner_target)) return;

  const killedId = s.night.mafia_target;
  const saved = killedId && killedId === s.night.doctor_target;
  const killed = !saved && killedId ? s.players.find((p) => p.id === killedId && p.alive) : null;
  if (killed) killed.alive = false;

  const commissionerTarget = s.players.find((p) => p.id === s.night.commissioner_target);
  const result = saved
    ? "🩺 Doktor mafiyaning nishonini qutqardi. Bu kecha hech kim o‘lmadi."
    : killed
      ? `☠️ Kechasi ${killed.name} o‘yindan chiqdi.`
      : "🌙 Bu kecha hech kimga hujum bo‘lmadi.";
  if (commissionerTarget && commissioner) {
    try {
      await send(commissioner.id, `🔎 Tekshiruv natijasi: ${commissionerTarget.name} — ${commissionerTarget.role === "mafia" ? "MAFIYA" : "mafiya emas"}.`);
    } catch (e) {}
  }

  const winner = getWinner(s.players);
  if (winner) {
    s.phase = "finished";
    await saveGame(game, s, "finished");
    return send(game.chat_id, `${result}\n\n🏆 ${winner}\n\nO‘yin tugadi. Yangi o‘yin uchun /mafia yozing.`);
  }

  s.phase = "day";
  s.votes = {};
  await saveGame(game, s, "day");
  const alive = s.players.filter((p) => p.alive);
  await send(
    game.chat_id,
    `${result}\n\n☀️ ${s.round}-kun boshlandi!\nTirik o‘yinchilar:\n${alive.map((p) => `• ${p.name}`).join("\n")}\n\nMuhokama qiling va ovoz bering:`,
    targetKeyboard(game.id, "vote", alive)
  );
}

function getWinner(players) {
  const mafia = players.filter((p) => p.alive && p.role === "mafia").length;
  const others = players.filter((p) => p.alive && p.role !== "mafia").length;
  if (mafia === 0) return "Tinch aholi g‘alaba qozondi!";
  if (mafia >= others) return "Mafiya g‘alaba qozondi!";
  return null;
}

async function handleMafiaCallback(q) {
  const parts = q.data.split(":");
  const gameId = Number(parts[1]);
  const action = parts[2];
  const targetId = parts[3] ? Number(parts[3]) : null;
  const { data: game, error } = await db.from("mafia_games").select("*").eq("id", gameId).single();
  if (error || !game) {
    return tg("answerCallbackQuery", { callback_query_id: q.id, text: "O‘yin topilmadi.", show_alert: true });
  }

  if (action === "join") return joinGame(q, game);
  if (action === "start") return startGame(q, game);

  const s = game.state;
  const actor = s.players.find((p) => p.id === q.from.id && p.alive);
  const target = s.players.find((p) => p.id === targetId && p.alive);
  if (!actor || !target) {
    return tg("answerCallbackQuery", { callback_query_id: q.id, text: "Siz yoki tanlangan o‘yinchi faol o‘yinda yo‘q.", show_alert: true });
  }

  if (["mafia", "doctor", "commissioner"].includes(action)) {
    if (game.status !== "night" || actor.role !== action) {
      return tg("answerCallbackQuery", { callback_query_id: q.id, text: "Bu amal hozir siz uchun mavjud emas.", show_alert: true });
    }
    const key = `${action}_target`;
    if (s.night[key]) {
      return tg("answerCallbackQuery", { callback_query_id: q.id, text: "Siz tanlovni allaqachon yuborgansiz.", show_alert: true });
    }
    s.night[key] = targetId;
    await saveGame(game, s, "night");
    await tg("answerCallbackQuery", { callback_query_id: q.id, text: "Tanlov qabul qilindi." });
    return resolveNightIfReady(game);
  }

  if (action === "vote") {
    if (game.status !== "day" || actor.id === target.id) {
      return tg("answerCallbackQuery", { callback_query_id: q.id, text: "Hozir ovoz berib bo‘lmaydi yoki o‘zingizga ovoz bera olmaysiz.", show_alert: true });
    }
    if (s.votes[String(actor.id)]) {
      return tg("answerCallbackQuery", { callback_query_id: q.id, text: "Siz allaqachon ovoz bergansiz.", show_alert: true });
    }
    s.votes[String(actor.id)] = targetId;
    await saveGame(game, s, "day");
    await tg("answerCallbackQuery", { callback_query_id: q.id, text: "Ovozingiz qabul qilindi." });

    const alive = s.players.filter((p) => p.alive);
    if (Object.keys(s.votes).length < alive.length) {
      return send(game.chat_id, `🗳 Ovozlar: ${Object.keys(s.votes).length}/${alive.length}`);
    }

    const counts = {};
    Object.values(s.votes).forEach((id) => { counts[id] = (counts[id] || 0) + 1; });
    const max = Math.max(...Object.values(counts));
    const leaders = Object.keys(counts).filter((id) => counts[id] === max);
    let result;
    if (leaders.length === 1) {
      const out = s.players.find((p) => p.id === Number(leaders[0]) && p.alive);
      if (out) {
        out.alive = false;
        const roleName = { mafia: "MAFIYA", doctor: "DOKTOR", commissioner: "KOMISSAR", civilian: "TINCH AHOLI" }[out.role];
        result = `⚖️ Ovoz berish natijasi: ${out.name} o‘yindan chiqarildi. Uning roli: ${roleName}.`;
      }
    } else {
      result = "⚖️ Ovozlar teng bo‘ldi. Hech kim chiqarilmadi.";
    }

    const winner = getWinner(s.players);
    if (winner) {
      s.phase = "finished";
      await saveGame(game, s, "finished");
      return send(game.chat_id, `${result}\n\n🏆 ${winner}\n\nO‘yin tugadi. Yangi o‘yin uchun /mafia yozing.`);
    }

    s.round += 1;
    s.phase = "night";
    s.votes = {};
    s.night = { mafia_target: null, doctor_target: null, commissioner_target: null };
    await saveGame(game, s, "night");
    await send(game.chat_id, `${result}\n\n🌙 ${s.round}-kecha boshlandi.`);
    return promptNight(game);
  }
}

async function mafiaHelp(chatId) {
  return send(
    chatId,
    "📜 MAFIA QOIDALARI\n\n1. Guruhda /mafia yozib o‘yin oching.\n2. Kamida 5 kishi qo‘shilsin.\n3. Boshlovchi o‘yinni boshlaydi.\n4. MAFIYA kechasi bir kishini tanlaydi.\n5. DOKTOR bir kishini qutqaradi.\n6. KOMISSAR bir kishini tekshiradi.\n7. Kunduzi hamma ovoz beradi.\n8. Mafiya yo‘q qilinsa tinch aholi, mafiyalar soni qolganlarga tenglashsa mafiya yutadi.\n\nRollar bot orqali shaxsiy xabarda yuboriladi. Har bir o‘yinchi avval botga /start yuborishi kerak."
  );
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).send("Method not allowed");
  if (!BOT_TOKEN || !db) {
    return res.status(500).send("Server sozlamalari yetishmaydi");
  }

  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (secret && req.headers["x-telegram-bot-api-secret-token"] !== secret) {
    return res.status(403).send("Forbidden");
  }

  const u = req.body || {};
  try {
    if (u.message?.text?.startsWith("/start")) {
      const m = u.message;
      const parts = m.text.trim().split(/\s+/);
      const payload = parts[1] || "";
      const referrerId = /^\d+$/.test(payload) ? Number(payload) : null;
      const { error } = await db.rpc("register_viewpay_user", {
        p_telegram_id: m.from.id,
        p_username: m.from.username || null,
        p_referrer_id: referrerId,
      });
      if (error) throw error;

      // Vibe qo‘ng‘iroq bildirishnomalari uchun: foydalanuvchi bot chat_id si
      if (m.chat.type === "private") {
        const { error: botUserError } = await db
          .from("vibe_bot_users")
          .upsert({ telegram_id: String(m.from.id), chat_id: m.chat.id, updated_at: new Date().toISOString() }, { onConflict: "telegram_id" });
        if (botUserError) console.error("vibe_bot_users save error:", botUserError);
      }

      // YouTube yangi video bildirishnomalariga shaxsiy chatni obuna qilish
      if (m.chat.type === "private") {
        const { error: subscriberError } = await db
          .from("youtube_subscribers")
          .upsert({ chat_id: m.chat.id, telegram_id: m.from.id, enabled: true }, { onConflict: "chat_id" });
        if (subscriberError) {
          console.error("YouTube subscriber save error:", subscriberError);
          throw subscriberError;
        }
      }

      await tg("sendMessage", {
        chat_id: m.chat.id,
        text: "👋 ViewPay botiga xush kelibsiz!\n\nDavom etish uchun @Bkbloger kanaliga obuna bo‘ling va tekshiring.",
        reply_markup: {
          inline_keyboard: [
            [{ text: "📢 Kanalga obuna bo‘lish", url: "https://t.me/Bkbloger" }],
            [{ text: "✅ Obunani tekshirish", callback_data: "check_subscription" }],
          ],
        },
      });
    }

    if (u.message?.text && /^\/mafia(?:@\w+)?(?:\s|$)/i.test(u.message.text)) {
      await mafiaCommand(u.message);
    }

    if (u.message?.text && /^\/mafiahelp(?:@\w+)?(?:\s|$)/i.test(u.message.text)) {
      await mafiaHelp(u.message.chat.id);
    }

    if (u.callback_query?.data === "check_subscription") {
      const q = u.callback_query;
      const member = await tg("getChatMember", { chat_id: CHANNEL, user_id: q.from.id });
      if (!["member", "administrator", "creator"].includes(member.result?.status)) {
        await tg("answerCallbackQuery", {
          callback_query_id: q.id,
          text: "Avval @Bkbloger kanaliga obuna bo‘ling!",
          show_alert: true,
        });
      } else {
        await tg("answerCallbackQuery", { callback_query_id: q.id, text: "Obuna tasdiqlandi!" });
        await tg("sendMessage", {
          chat_id: q.message.chat.id,
          text: "🎉 Obunangiz tasdiqlandi! ViewPay Mini App'ni oching.",
          reply_markup: {
            inline_keyboard: [[{ text: "🚀 ViewPay'ni ochish", web_app: { url: APP_URL } }]],
          },
        });
      }
    }

    if (u.callback_query?.data?.startsWith("mf:")) {
      await handleMafiaCallback(u.callback_query);
    }

    return res.status(200).send("OK");
  } catch (e) {
    console.error("Webhook error:", e);
    return res.status(500).send("Webhook processing failed");
  }
}
