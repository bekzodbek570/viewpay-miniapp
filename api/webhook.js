import { createClient } from "@supabase/supabase-js";
import {
  closeCodeDraft,
  closeDesignDraft,
  createOrUpdateDesignDraft,
  mergeCodeDraft,
  mergeDesignDraft,
} from "./design-agent.js";
import { createChannelPost } from "./channel-agent.js";
import {
  createBotReply,
  createVibeContent,
  saveVibeDraft,
} from "./vibe-publications.js";
import {
  isTelegramStoryPublisherConfigured,
  publishTelegramStory,
} from "./telegram-story-publisher.js";

// ======================================
// ENVIRONMENT
// ======================================

const BOT_TOKEN =
  process.env.TELEGRAM_BOT_TOKEN || process.env.BOT_TOKEN;

// Supabase URL manzilini avtomatik tozalash
const SUPABASE_URL = (process.env.SUPABASE_URL || "")
  .trim()
  .replace(/\/rest\/v1\/?$/i, "")
  .replace(/\/+$/, "");

const SUPABASE_KEY =
  process.env.SUPABASE_SECRET_KEY ||
  process.env.SUPABASE_SERVICE_KEY ||
  process.env.SUPABASE_SERVICE_ROLE_KEY;

const APP_URL = (
  process.env.APP_URL ||
  (process.env.RAILWAY_PUBLIC_DOMAIN
    ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`
    : "")
).replace(/\/+$/, "");

const CHANNEL = "@Vibe_uz9";
const CHANNEL_URL = "https://t.me/Vibe_uz9";
const ADMIN_ID = "8728511614";
const assistantJobs = new Set();
const assistantHistory = new Map();
const channelJobs = new Set();
const awaitingChannelTopic = new Set();
const awaitingContentKind = new Map();
const userReplyJobs = new Set();

const db =
  SUPABASE_URL && SUPABASE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_KEY)
    : null;

// ======================================
// TELEGRAM API
// ======================================

async function tg(method, body) {
  const r = await fetch(
    `https://api.telegram.org/bot${BOT_TOKEN}/${method}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }
  );

  const d = await r.json();

  if (!r.ok || !d.ok) {
    throw new Error(d.description || "Telegram API xatosi");
  }

  return d;
}

async function send(chat_id, text, reply_markup) {
  return tg("sendMessage", {
    chat_id,
    text,
    ...(reply_markup ? { reply_markup } : {}),
    disable_web_page_preview: true,
  });
}

async function isChannelMember(userId) {
  const member = await tg("getChatMember", {
    chat_id: CHANNEL,
    user_id: userId,
  });
  return ["member", "administrator", "creator"].includes(member.result?.status) ||
    (member.result?.status === "restricted" && member.result?.is_member === true);
}

function subscriptionKeyboard() {
  return {
    inline_keyboard: [
      [{ text: "📢 Kanalga obuna bo‘lish", url: CHANNEL_URL }],
      [{ text: "✅ Obunani tekshirish", callback_data: "check_subscription" }],
    ],
  };
}

async function publishChannelPost(chatId, {
  topic,
  includeRepositoryNews = false,
  kind = "post",
  news = false,
}) {
  if (channelJobs.has(ADMIN_ID)) {
    return send(chatId, "⏳ AI kontenti tayyorlanmoqda. Biroz kutib turing.");
  }
  channelJobs.add(ADMIN_ID);
  try {
    await send(chatId, "✍️ AI kontent tayyorlayapti...");
  } catch (error) {
    channelJobs.delete(ADMIN_ID);
    throw error;
  }

  const generate = includeRepositoryNews
    ? createChannelPost({ topic, includeRepositoryNews }).then(({ caption }) => ({
        title: "GitHub yangiliklari",
        caption,
        sources: [],
        imageUrl: null,
      }))
    : createVibeContent({ kind, topic, news });

  void generate
    .then(async (content) => {
      const status = ["ad_material", "collaboration"].includes(kind) ? "draft" : "pending";
      const draftId = await saveVibeDraft(db, {
        kind: includeRepositoryNews ? "post" : kind,
        payload: content,
        status,
      });
      if (content.imageUrl) {
        await tg("sendPhoto", {
          chat_id: chatId,
          photo: content.imageUrl,
          caption: content.title || "Vibe.uz Story tasviri",
        });
      }

      const buttons = status === "pending" && (kind !== "story" || content.imageUrl)
        ? [[{ text: "✅ Kanalga joylash", callback_data: `vibe_publish:${draftId}` }]]
        : [];
      buttons.push([{ text: "🗑 Draftni bekor qilish", callback_data: `vibe_cancel:${draftId}` }]);
      await send(
        chatId,
        `📝 AI draft tayyor (${kind}).\n\n${content.caption}\n\n` +
          (kind === "story" && !content.imageUrl
            ? "\nRasm hali yaratilmagan; A1_IMAGE_MODEL_ID va A1 API ruxsatini sozlang."
            : "") +
          (kind === "collaboration"
            ? "\n\nBu taklif faqat draft. Hamkor kanalga avtomatik yuborilmaydi."
            : ""),
        { inline_keyboard: buttons }
      );
    })
    .catch(async (error) => {
      console.error("AI publication draft failed:", error);
      await send(chatId, `❌ AI kontent tayyorlanmadi: ${error.message}`)
        .catch((sendError) => console.error("Could not notify admin about AI draft failure:", sendError));
    })
    .finally(() => channelJobs.delete(ADMIN_ID));
}

function channelContentMenu(chatId) {
  return send(chatId, `📢 ${CHANNEL} uchun AI kontent turini tanlang:`, {
    inline_keyboard: [
      [{ text: "✍️ Mavzu bo‘yicha post", callback_data: "channel_topic" }],
      [{ text: "📰 Internet yangiliklari", callback_data: "channel_news" }],
      [{ text: "🖼 Rasmli Story drafti", callback_data: "channel_story" }],
      [{ text: "📣 Reklama materiali", callback_data: "channel_ad" }],
      [{ text: "🤝 Hamkorlik taklifi", callback_data: "channel_collab" }],
      [{ text: "📦 GitHub yangiliklari", callback_data: "channel_github_news" }],
    ],
  });
}

function playerName(u) {
  return (
    [u.first_name, u.last_name].filter(Boolean).join(" ") ||
    u.username ||
    `O'yinchi ${u.id}`
  );
}

// ======================================
// MAFIA DATABASE
// ======================================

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
    .update({
      state,
      status,
      updated_at: new Date().toISOString(),
    })
    .eq("id", game.id);

  if (error) throw error;

  game.state = state;
  game.status = status;
}

function lobbyKeyboard(gameId) {
  return {
    inline_keyboard: [
      [
        {
          text: "🙋‍♂️ O'yinga qo'shilish",
          callback_data: `mf:${gameId}:join`,
        },
      ],
      [
        {
          text: "🎬 O'yinni boshlash",
          callback_data: `mf:${gameId}:start`,
        },
      ],
    ],
  };
}

function targetKeyboard(gameId, action, players) {
  return {
    inline_keyboard: players.map((p) => [
      {
        text: p.name,
        callback_data: `mf:${gameId}:${action}:${p.id}`,
      },
    ]),
  };
}

// ======================================
// MAFIA COMMAND
// ======================================

async function mafiaCommand(message) {
  const chatId = message.chat.id;

  if (!db) {
    return send(chatId, "❌ Mafia uchun Supabase ulanishi mavjud emas.");
  }

  if (message.chat.type === "private") {
    return send(
      chatId,
      "Mafia o'yini guruhda o'ynaladi. Botni guruhga qo'shing va /mafia yozing."
    );
  }

  const active = await getActiveGame(chatId);

  if (active) {
    return send(chatId, "Bu guruhda allaqachon faol Mafia o'yini bor.");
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
    .insert({
      chat_id: chatId,
      status: "lobby",
      state: initialState,
    })
    .select("*")
    .single();

  if (error) throw error;

  const sent = await send(
    chatId,
    `🕵️ MAFIA O'YINI\n\nO'yinga qo'shilish uchun tugmani bosing.\nKamida 5 nafar o'yinchi kerak.\n\nBoshlovchi: ${host.name}\nO'yinchilar: 1`,
    lobbyKeyboard(data.id)
  );

  initialState.message_id = sent.result.message_id;

  await saveGame(data, initialState, "lobby");
}

// ======================================
// MAFIA JOIN
// ======================================

async function joinGame(q, game) {
  const s = game.state;

  if (game.status !== "lobby") {
    return tg("answerCallbackQuery", {
      callback_query_id: q.id,
      text: "O'yin allaqachon boshlangan.",
      show_alert: true,
    });
  }

  if (s.players.some((p) => p.id === q.from.id)) {
    return tg("answerCallbackQuery", {
      callback_query_id: q.id,
      text: "Siz allaqachon ro'yxatdasiz.",
    });
  }

  s.players.push({
    id: q.from.id,
    name: playerName(q.from),
    username: q.from.username || null,
    role: null,
    alive: true,
  });

  await saveGame(game, s, "lobby");

  await tg("answerCallbackQuery", {
    callback_query_id: q.id,
    text: "O'yinga qo'shildingiz!",
  });

  return tg("editMessageText", {
    chat_id: game.chat_id,
    message_id: s.message_id,
    text:
      `🕵️ MAFIA O'YINI\n\n` +
      `Boshlovchi: ${s.players[0].name}\n` +
      `O'yinchilar (${s.players.length}):\n` +
      s.players.map((p, i) => `${i + 1}. ${p.name}`).join("\n"),
    reply_markup: lobbyKeyboard(game.id),
  });
}

// ======================================
// MAFIA START
// ======================================

async function startGame(q, game) {
  const s = game.state;

  if (q.from.id !== s.host_id) {
    return tg("answerCallbackQuery", {
      callback_query_id: q.id,
      text: "Faqat boshlovchi boshlashi mumkin.",
      show_alert: true,
    });
  }

  if (s.players.length < 5) {
    return tg("answerCallbackQuery", {
      callback_query_id: q.id,
      text: "Boshlash uchun kamida 5 kishi kerak.",
      show_alert: true,
    });
  }

  const shuffled = [...s.players].sort(
    () => Math.random() - 0.5
  );

  const roles = [
    "mafia",
    "doctor",
    "commissioner",
    ...Array(shuffled.length - 3).fill("civilian"),
  ];

  shuffled.forEach((p, i) => {
    p.role = roles[i];
  });

  s.players = shuffled;
  s.phase = "night";
  s.round = 1;
  s.night = {
    mafia_target: null,
    doctor_target: null,
    commissioner_target: null,
  };
  s.votes = {};

  await saveGame(game, s, "night");

  await tg("answerCallbackQuery", {
    callback_query_id: q.id,
    text: "O'yin boshlandi!",
  });

  await tg("editMessageText", {
    chat_id: game.chat_id,
    message_id: s.message_id,
    text: "🌙 1-kecha boshlandi. Rollaringiz shaxsiy xabarda yuborildi.",
  });

  for (const p of s.players) {
    const roleText = {
      mafia: "🔪 Siz MAFIYA. Kechasi bitta o'yinchini tanlang.",
      doctor: "🩺 Siz DOKTOR. Kechasi bir kishini qutqaring.",
      commissioner: "🕵️ Siz KOMISSAR. Bir kishini tekshiring.",
      civilian: "👨‍🌾 Siz TINCH AHOLI.",
    }[p.role];

    try {
      await send(p.id, `🎭 Sizning rolingiz:\n${roleText}`);
    } catch {
      await send(
        game.chat_id,
        `⚠️ ${p.name}: botga shaxsiy /start yuboring.`
      );
    }
  }

  return promptNight(game);
}

// ======================================
// MAFIA NIGHT
// ======================================

async function promptNight(game) {
  const s = game.state;
  const alive = s.players.filter((p) => p.alive);

  const mafia = s.players.find(
    (p) => p.role === "mafia" && p.alive
  );

  const doctor = s.players.find(
    (p) => p.role === "doctor" && p.alive
  );

  const commissioner = s.players.find(
    (p) => p.role === "commissioner" && p.alive
  );

  for (const [p, action, text] of [
    [mafia, "mafia", "🔪 Kimni yo'q qilmoqchisiz?"],
    [doctor, "doctor", "🩺 Kimni qutqarasiz?"],
    [commissioner, "commissioner", "🕵️ Kimni tekshirasiz?"],
  ]) {
    if (p) {
      try {
        await send(
          p.id,
          text,
          targetKeyboard(
            game.id,
            action,
            alive.filter(
              (x) => x.id !== p.id || action === "doctor"
            )
          )
        );
      } catch {
        await send(
          game.chat_id,
          `⚠️ ${p.name} botga /start yuborishi kerak.`
        );
      }
    }
  }

  return resolveNightIfReady(game);
}

// ======================================
// MAFIA NIGHT RESULT
// ======================================

async function resolveNightIfReady(game) {
  const s = game.state;

  const mafia = s.players.find(
    (p) => p.role === "mafia" && p.alive
  );

  const doctor = s.players.find(
    (p) => p.role === "doctor" && p.alive
  );

  const commissioner = s.players.find(
    (p) => p.role === "commissioner" && p.alive
  );

  if (
    (mafia && !s.night.mafia_target) ||
    (doctor && !s.night.doctor_target) ||
    (commissioner && !s.night.commissioner_target)
  ) {
    return;
  }

  const killedId = s.night.mafia_target;

  const saved =
    killedId && killedId === s.night.doctor_target;

  const killed =
    !saved && killedId
      ? s.players.find(
          (p) => p.id === killedId && p.alive
        )
      : null;

  if (killed) killed.alive = false;

  const commissionerTarget = s.players.find(
    (p) => p.id === s.night.commissioner_target
  );

  const result = saved
    ? "🩺 Doktor mafiyaning nishonini qutqardi."
    : killed
      ? `☠️ ${killed.name} o'yindan chiqdi.`
      : "🌙 Bu kecha hech kimga hujum bo'lmadi.";

  if (commissionerTarget && commissioner) {
    try {
      await send(
        commissioner.id,
        `🔎 Tekshiruv natijasi: ${commissionerTarget.name} — ${
          commissionerTarget.role === "mafia"
            ? "MAFIYA"
            : "MAFIYA EMAS"
        }.`
      );
    } catch {}
  }

  const winner = getWinner(s.players);

  if (winner) {
    s.phase = "finished";
    await saveGame(game, s, "finished");

    return send(
      game.chat_id,
      `${result}\n\n🏆 ${winner}\n\nYangi o'yin uchun /mafia yozing.`
    );
  }

  s.phase = "day";
  s.votes = {};

  await saveGame(game, s, "day");

  const alive = s.players.filter((p) => p.alive);

  return send(
    game.chat_id,
    `${result}\n\n☀️ ${s.round}-kun boshlandi!\n` +
      `Tirik o'yinchilar:\n` +
      alive.map((p) => `• ${p.name}`).join("\n") +
      "\n\nMuhokama qiling va ovoz bering:",
    targetKeyboard(game.id, "vote", alive)
  );
}

// ======================================
// MAFIA WINNER
// ======================================

function getWinner(players) {
  const mafia = players.filter(
    (p) => p.alive && p.role === "mafia"
  ).length;

  const others = players.filter(
    (p) => p.alive && p.role !== "mafia"
  ).length;

  if (mafia === 0) {
    return "Tinch aholi g'alaba qozondi!";
  }

  if (mafia >= others) {
    return "Mafiya g'alaba qozondi!";
  }

  return null;
}

// ======================================
// MAFIA CALLBACK
// ======================================

async function handleMafiaCallback(q) {
  if (!db) {
    return tg("answerCallbackQuery", {
      callback_query_id: q.id,
      text: "Supabase ulanmagan.",
      show_alert: true,
    });
  }

  const parts = q.data.split(":");
  const gameId = Number(parts[1]);
  const action = parts[2];
  const targetId = parts[3]
    ? Number(parts[3])
    : null;

  const { data: game, error } = await db
    .from("mafia_games")
    .select("*")
    .eq("id", gameId)
    .single();

  if (error || !game) {
    return tg("answerCallbackQuery", {
      callback_query_id: q.id,
      text: "O'yin topilmadi.",
      show_alert: true,
    });
  }

  if (action === "join") {
    return joinGame(q, game);
  }

  if (action === "start") {
    return startGame(q, game);
  }

  const s = game.state;

  const actor = s.players.find(
    (p) => p.id === q.from.id && p.alive
  );

  const target = s.players.find(
    (p) => p.id === targetId && p.alive
  );

  if (!actor || !target) {
    return tg("answerCallbackQuery", {
      callback_query_id: q.id,
      text: "Siz yoki tanlangan o'yinchi faol o'yinda yo'q.",
      show_alert: true,
    });
  }

  if (
    ["mafia", "doctor", "commissioner"].includes(action)
  ) {
    if (
      game.status !== "night" ||
      actor.role !== action
    ) {
      return tg("answerCallbackQuery", {
        callback_query_id: q.id,
        text: "Bu amal hozir mavjud emas.",
        show_alert: true,
      });
    }

    const key = `${action}_target`;

    if (s.night[key]) {
      return tg("answerCallbackQuery", {
        callback_query_id: q.id,
        text: "Tanlov allaqachon yuborilgan.",
      });
    }

    s.night[key] = targetId;

    await saveGame(game, s, "night");

    await tg("answerCallbackQuery", {
      callback_query_id: q.id,
      text: "Tanlov qabul qilindi.",
    });

    return resolveNightIfReady(game);
  }

  if (action === "vote") {
    if (
      game.status !== "day" ||
      actor.id === target.id
    ) {
      return tg("answerCallbackQuery", {
        callback_query_id: q.id,
        text: "Hozir ovoz berib bo'lmaydi.",
        show_alert: true,
      });
    }

    if (s.votes[String(actor.id)]) {
      return tg("answerCallbackQuery", {
        callback_query_id: q.id,
        text: "Siz allaqachon ovoz bergansiz.",
      });
    }

    s.votes[String(actor.id)] = targetId;

    await saveGame(game, s, "day");

    await tg("answerCallbackQuery", {
      callback_query_id: q.id,
      text: "Ovozingiz qabul qilindi.",
    });

    const alive = s.players.filter((p) => p.alive);

    if (Object.keys(s.votes).length < alive.length) {
      return send(
        game.chat_id,
        `🗳 Ovozlar: ${Object.keys(s.votes).length}/${alive.length}`
      );
    }

    const counts = {};

    Object.values(s.votes).forEach((id) => {
      counts[id] = (counts[id] || 0) + 1;
    });

    const max = Math.max(...Object.values(counts));

    const leaders = Object.keys(counts).filter(
      (id) => counts[id] === max
    );

    let result;

    if (leaders.length === 1) {
      const out = s.players.find(
        (p) =>
          p.id === Number(leaders[0]) &&
          p.alive
      );

      if (out) {
        out.alive = false;

        const roleName = {
          mafia: "MAFIYA",
          doctor: "DOKTOR",
          commissioner: "KOMISSAR",
          civilian: "TINCH AHOLI",
        }[out.role];

        result =
          `⚖️ ${out.name} o'yindan chiqarildi.\n` +
          `Uning roli: ${roleName}.`;
      }
    } else {
      result = "⚖️ Ovozlar teng bo'ldi.";
    }

    const winner = getWinner(s.players);

    if (winner) {
      s.phase = "finished";
      await saveGame(game, s, "finished");

      return send(
        game.chat_id,
        `${result}\n\n🏆 ${winner}\n\nYangi o'yin uchun /mafia yozing.`
      );
    }

    s.round += 1;
    s.phase = "night";
    s.votes = {};

    s.night = {
      mafia_target: null,
      doctor_target: null,
      commissioner_target: null,
    };

    await saveGame(game, s, "night");

    await send(
      game.chat_id,
      `${result}\n\n🌙 ${s.round}-kecha boshlandi.`
    );

    return promptNight(game);
  }
}

// ======================================
// MAFIA HELP
// ======================================

async function mafiaHelp(chatId) {
  return send(
    chatId,
    "📜 MAFIA QOIDALARI\n\n" +
      "1. Guruhda /mafia yozib o'yin oching.\n" +
      "2. Kamida 5 kishi qo'shilsin.\n" +
      "3. Boshlovchi o'yinni boshlaydi.\n" +
      "4. Mafiya kechasi bir kishini tanlaydi.\n" +
      "5. Doktor bir kishini qutqaradi.\n" +
      "6. Komissar bir kishini tekshiradi.\n" +
      "7. Kunduzi hamma ovoz beradi.\n\n" +
      "Rollar shaxsiy xabarda yuboriladi. Botga /start yuborish kerak."
  );
}

// ======================================
// MAIN WEBHOOK
// ======================================

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).send("Method not allowed");
  }

  // FAQAT BOT TOKEN MAJBURIY.
  // SUPABASE YO'Q BO'LSA HAM /START ISHLAYDI.

  if (!BOT_TOKEN) {
    console.error("TELEGRAM_BOT_TOKEN yoki BOT_TOKEN mavjud emas");
    return res.status(500).send("Bot token mavjud emas");
  }

  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;

  if (
    secret &&
    req.headers["x-telegram-bot-api-secret-token"] !== secret
  ) {
    return res.status(403).send("Forbidden");
  }

  const u = req.body || {};

  try {
    // ==================================
    // START — BIRINCHI TELEGRAM JAVOBI
    // ==================================

    if (
      u.message?.text &&
      /^\/start(?:@\w+)?(?:\s|$)/i.test(u.message.text)
    ) {
      const m = u.message;
      const isAdmin = String(m.from?.id || "") === ADMIN_ID;

      // 1. Avval foydalanuvchiga javob
      await send(
        m.chat.id,
        isAdmin
          ? "👋 Xush kelibsiz, administrator!\n\nAI yordamchi, kanal posti yoki ish panelini tanlang."
          : `👋 ViewPay botiga xush kelibsiz!\n\nDavom etish uchun ${CHANNEL} kanaliga obuna bo‘ling va tekshiring.`,
        isAdmin
          ? {
              inline_keyboard: [
                [
                  {
                    text: "💬 AI bilan suhbat / xato tuzatish",
                    callback_data: "design_start",
                  },
                ],
                [{ text: "📢 AI kanal posti", callback_data: "channel_menu" }],
                [
                  {
                    text: "🛡 Ish paneli",
                    web_app: { url: APP_URL },
                  },
                ],
              ],
            }
          : {
              ...subscriptionKeyboard(),
            }
      );

      // 2. Endi Supabase amallari.
      // Ularning xatosi Telegram javobini bekor qilmaydi.

      if (db) {
        const parts = m.text.trim().split(/\s+/);
        const payload = parts[1] || "";

        const referrerId = /^\d+$/.test(payload)
          ? Number(payload)
          : null;

        try {
          const { error } = await db.rpc(
            "register_viewpay_user",
            {
              p_telegram_id: m.from.id,
              p_username: m.from.username || null,
              p_referrer_id: referrerId,
            }
          );

          if (error) {
            console.error("Register user error:", error);
          }
        } catch (e) {
          console.error("Register exception:", e);
        }

        if (m.chat.type === "private") {
          try {
            const { error } = await db
              .from("vibe_bot_users")
              .upsert(
                {
                  telegram_id: String(m.from.id),
                  chat_id: m.chat.id,
                  updated_at: new Date().toISOString(),
                },
                { onConflict: "telegram_id" }
              );

            if (error) {
              console.error("Vibe bot user error:", error);
            }
          } catch (e) {
            console.error("Vibe save exception:", e);
          }

          try {
            const { error } = await db
              .from("youtube_subscribers")
              .upsert(
                {
                  chat_id: m.chat.id,
                  telegram_id: m.from.id,
                  enabled: true,
                },
                { onConflict: "chat_id" }
              );

            if (error) {
              console.error("YouTube subscriber error:", error);
            }
          } catch (e) {
            console.error("YouTube save exception:", e);
          }
        }
      } else {
        console.error(
          "Supabase sozlamalari yo'q. /start javobi yuborildi."
        );
      }

      return res.status(200).send("OK");
    }

    const privateMessage = u.message?.chat?.type === "private";
    const privateCallback = u.callback_query?.message?.chat?.type === "private";
    const privateUserId = u.message?.from?.id || u.callback_query?.from?.id;
    if (
      (privateMessage || privateCallback) &&
      String(privateUserId || "") !== ADMIN_ID &&
      u.callback_query?.data !== "check_subscription"
    ) {
      try {
        if (!(await isChannelMember(privateUserId))) {
          if (privateMessage) {
            await send(
              u.message.chat.id,
              `🔒 Botdan foydalanish uchun avval ${CHANNEL} kanaliga obuna bo‘ling.`,
              subscriptionKeyboard()
            );
          } else {
            await tg("answerCallbackQuery", {
              callback_query_id: u.callback_query.id,
              text: `Avval ${CHANNEL} kanaliga obuna bo‘ling.`,
              show_alert: true,
            });
          }
          return res.status(200).send("OK");
        }
      } catch (error) {
        console.error("Subscription gate failed:", error);
        if (privateMessage) {
          await send(u.message.chat.id, "❌ Obunani hozir tekshirib bo‘lmadi. Keyinroq urinib ko‘ring.");
        } else {
          await tg("answerCallbackQuery", {
            callback_query_id: u.callback_query.id,
            text: "Obunani tekshirishda xatolik. Qayta urinib ko‘ring.",
            show_alert: true,
          });
        }
        return res.status(200).send("OK");
      }
    }

    // ==================================
    // MAFIA COMMAND
    // ==================================

    if (
      u.message?.chat?.type === "private" &&
      String(u.message.from?.id || "") === ADMIN_ID &&
      /^\/kanal(?:@\w+)?(?:\s|$)/i.test(u.message.text || "")
    ) {
      await channelContentMenu(u.message.chat.id);
      return res.status(200).send("OK");
    }

    if (
      u.message?.chat?.type === "private" &&
      String(u.message.from?.id || "") === ADMIN_ID &&
      awaitingChannelTopic.has(ADMIN_ID) &&
      typeof u.message.text === "string" &&
      u.message.text.trim() &&
      !u.message.text.trim().startsWith("/")
    ) {
      awaitingChannelTopic.delete(ADMIN_ID);
      const kind = awaitingContentKind.get(ADMIN_ID) || "post";
      awaitingContentKind.delete(ADMIN_ID);
      await publishChannelPost(u.message.chat.id, {
        topic: u.message.text,
        kind,
      });
      return res.status(200).send("OK");
    }

    if (
      u.message?.text &&
      /^\/mafia(?:@\w+)?(?:\s|$)/i.test(u.message.text)
    ) {
      await mafiaCommand(u.message);
    }

    if (
      u.message?.text &&
      /^\/mafiahelp(?:@\w+)?(?:\s|$)/i.test(u.message.text)
    ) {
      await mafiaHelp(u.message.chat.id);
    }

    if (
      u.message?.chat?.type === "private" &&
      String(u.message.from?.id || "") !== ADMIN_ID &&
      typeof u.message.text === "string" &&
      u.message.text.trim() &&
      !u.message.text.trim().startsWith("/")
    ) {
      const chatId = u.message.chat.id;
      const userId = String(u.message.from.id);
      if (userReplyJobs.has(userId)) {
        await send(chatId, "⏳ Savolingiz ustida ishlayapman. Birozdan so‘ng qayta yozing.");
      } else {
        userReplyJobs.add(userId);
        await send(chatId, "🤖 Savolingizga javob tayyorlayapman...");
        void createBotReply(u.message.text)
          .then((answer) => send(chatId, answer))
          .catch(async (error) => {
            console.error("Vibe user AI reply failed:", error);
            await send(chatId, "Kechirasiz, hozir javob bera olmadim. Keyinroq qayta urinib ko‘ring.")
              .catch((sendError) => console.error("Could not notify user about AI failure:", sendError));
          })
          .finally(() => userReplyJobs.delete(userId));
      }
      return res.status(200).send("OK");
    }

    if (
      u.message?.chat?.type === "private" &&
      String(u.message.from?.id || "") === ADMIN_ID &&
      typeof u.message.text === "string" &&
      u.message.text.trim() &&
      !u.message.text.trim().startsWith("/")
    ) {
      const chatId = u.message.chat.id;
      if (assistantJobs.has(ADMIN_ID)) {
        await send(chatId, "⏳ Hozirgi so‘rovingiz ustida ishlayapman. Tugagach, keyingisini yuboring.");
      } else {
        assistantJobs.add(ADMIN_ID);
        try {
          await send(chatId, "💬 Xabaringizni ko‘rib chiqyapman...");
        } catch (error) {
          assistantJobs.delete(ADMIN_ID);
          throw error;
        }
        const history = assistantHistory.get(ADMIN_ID) || [];
        history.push({ role: "user", content: u.message.text.trim().slice(0, 2000) });
        void createOrUpdateDesignDraft({
          adminId: ADMIN_ID,
          request: u.message.text,
          history,
        })
          .then((draft) => {
            const answer = draft.answer || "";
            if (draft.kind === "reply") {
              history.push({ role: "assistant", content: answer });
              assistantHistory.set(ADMIN_ID, history.slice(-16));
              return send(chatId, answer);
            }
            const buttons = draft.kind === "design"
              ? [
                  [{ text: "👀 Preview ko‘rish", web_app: { url: draft.previewUrl } }],
                  [{ text: "❌ Bekor qilish", callback_data: `design_close:${draft.number}` }],
                  [{ text: "GitHub PR’ni ko‘rish", url: draft.url }],
                ]
              : [
                  [{ text: "👀 Kodni PR’da ko‘rish", url: draft.url }],
                  [{ text: "❌ Bekor qilish", callback_data: `code_close:${draft.number}` }],
                ];
            history.push({
              role: "assistant",
              content: `${answer}\nDraft PR: ${draft.url}`,
            });
            assistantHistory.set(ADMIN_ID, history.slice(-16));
            return send(
              chatId,
              draft.kind === "design"
                ? `🎨 Dizayn preview tayyor.\n\n${answer}\nSo‘rov: ${draft.summary}\n\nGitHub tekshiruvlari muvaffaqiyatli o‘tsa, o‘zgarish avtomatik production’ga chiqadi.`
                : `🧩 Kod o‘zgarishi PR’da tayyor.\n\n${answer}\nFayllar: ${draft.files.join(", ")}\n\nGitHub testlari muvaffaqiyatli o‘tsa, o‘zgarish avtomatik main’ga qo‘shilib deploy bo‘ladi.`,
              { inline_keyboard: buttons }
            );
          })
          .catch((error) => {
            console.error("AI design request failed:", error);
            return send(chatId, `❌ AI yordamchi so‘rovni bajara olmadi: ${error.message}`)
              .catch((sendError) => console.error("Could not notify admin about AI assistant failure:", sendError));
          })
          .finally(() => assistantJobs.delete(ADMIN_ID));
      }
      return res.status(200).send("OK");
    }

    // ==================================
    // SUBSCRIPTION CHECK
    // ==================================

    if (
      u.callback_query?.data === "design_start" ||
      u.callback_query?.data === "open_admin_panel"
    ) {
      const q = u.callback_query;

      if (String(q.from.id) !== ADMIN_ID) {
        await tg("answerCallbackQuery", {
          callback_query_id: q.id,
          text: "Bu panel faqat administrator uchun.",
          show_alert: true,
        });
      } else {
        await tg("answerCallbackQuery", {
          callback_query_id: q.id,
          text: q.data === "design_start" ? "Dizayn yordamchisi tayyor." : "Ish paneli ochilmoqda.",
        });

        if (q.data === "open_admin_panel") {
          await send(q.message.chat.id, "🛡 ViewPay ish paneli.", {
            inline_keyboard: [[{ text: "Ish panelini ochish", web_app: { url: APP_URL } }]],
          });
        } else {
          await send(
            q.message.chat.id,
            "🤖 AI yordamchi tayyor. Shu chatga oddiy xabar yuboring: savol bering, bot xatosi yoki log matnini yuboring, yoxud o‘zgarish so‘rang.\n\nOddiy savollarga javob beraman. Dizayn previewi yoki kod PR’i tayyorlayman; ruxsat etilgan o‘zgarishlar GitHub testlari muvaffaqiyatli tugagach avtomatik production’ga chiqadi. Maxfiy kalitlar, autentifikatsiya, to‘lov va pul yechish qoidalari hamda deploy sozlamalari AI tomonidan o‘zgartirilmaydi."
          );
        }
      }
    }

    if (
      [
        "channel_menu",
        "channel_topic",
        "channel_news",
        "channel_story",
        "channel_ad",
        "channel_collab",
        "channel_github_news",
      ].includes(
        u.callback_query?.data || ""
      )
    ) {
      const q = u.callback_query;
      if (String(q.from.id) !== ADMIN_ID) {
        await tg("answerCallbackQuery", {
          callback_query_id: q.id,
          text: "Bu amal faqat administrator uchun.",
          show_alert: true,
        });
      } else {
        await tg("answerCallbackQuery", {
          callback_query_id: q.id,
          text: ["channel_news", "channel_story", "channel_github_news"].includes(q.data)
            ? "AI draft tayyorlanmoqda."
            : "Kanal paneli ochildi.",
        });
        if (q.data === "channel_menu") {
          await channelContentMenu(q.message.chat.id);
        } else if (q.data === "channel_topic") {
          awaitingChannelTopic.add(ADMIN_ID);
          awaitingContentKind.set(ADMIN_ID, "post");
          await send(q.message.chat.id, "Post uchun mavzuni yuboring. AI matnli draft tayyorlaydi; kanalga joylash admin tasdig‘ini kutadi.");
        } else if (q.data === "channel_ad" || q.data === "channel_collab") {
          awaitingChannelTopic.add(ADMIN_ID);
          awaitingContentKind.set(ADMIN_ID, q.data === "channel_ad" ? "ad_material" : "collaboration");
          await send(
            q.message.chat.id,
            q.data === "channel_ad"
              ? "Bot yoki kanal reklama materiali uchun mavzu/auditoriyani yuboring."
              : "Hamkor kanal yoki taklif tafsilotlarini yuboring. Taklif draft bo‘lib qoladi va tashqariga yuborilmaydi."
          );
        } else if (q.data === "channel_story") {
          await publishChannelPost(q.message.chat.id, { kind: "story", news: true });
        } else if (q.data === "channel_github_news") {
          await publishChannelPost(q.message.chat.id, { includeRepositoryNews: true });
        } else {
          await publishChannelPost(q.message.chat.id, { kind: "post", news: true });
        }
      }
    }

    if (/^vibe_(publish|cancel):[0-9a-f-]{36}$/i.test(u.callback_query?.data || "")) {
      const q = u.callback_query;
      if (String(q.from.id) !== ADMIN_ID) {
        await tg("answerCallbackQuery", {
          callback_query_id: q.id,
          text: "Bu amal faqat administrator uchun.",
          show_alert: true,
        });
      } else if (!db) {
        await tg("answerCallbackQuery", {
          callback_query_id: q.id,
          text: "Supabase sozlanmagan; draft holati o‘zgartirilmadi.",
          show_alert: true,
        });
      } else {
        const [, action, draftId] = q.data.match(/^vibe_(publish|cancel):([0-9a-f-]{36})$/i);
        try {
          const { data: draft, error: readError } = await db
            .from("vibe_ai_drafts")
            .select("id, kind, status, payload")
            .eq("id", draftId)
            .maybeSingle();
          if (readError) throw readError;
          if (!draft || !["pending", "draft"].includes(draft.status)) {
            throw new Error("Draft topilmadi yoki avval ishlatilgan.");
          }
          if (action === "cancel") {
            const { data: cancelled, error } = await db
              .from("vibe_ai_drafts")
              .update({ status: "cancelled", updated_at: new Date().toISOString() })
              .eq("id", draftId)
              .in("status", ["pending", "draft"])
              .select("id")
              .maybeSingle();
            if (error) throw error;
            if (!cancelled) throw new Error("Draft avval ishlatilgan.");
            await tg("answerCallbackQuery", { callback_query_id: q.id, text: "Draft bekor qilindi." });
            await send(q.message.chat.id, "🗑 Draft bekor qilindi. Hech narsa joylanmadi.");
          } else {
            if (!["post", "story"].includes(draft.kind)) {
              throw new Error("Faqat kanal posti yoki Story joylash mumkin.");
            }
            if (draft.kind === "story") {
              if (!draft.payload.imageUrl) throw new Error("Story rasm draftida yo‘q.");
              if (!isTelegramStoryPublisherConfigured()) {
                throw new Error("TDLib/MTProto publisher sozlanmagan; Story drafti saqlanib qoldi.");
              }
            }
            const { data: claimed, error: claimError } = await db
              .from("vibe_ai_drafts")
              .update({ status: "publishing", updated_at: new Date().toISOString() })
              .eq("id", draftId)
              .eq("status", "pending")
              .select("id")
              .maybeSingle();
            if (claimError) throw claimError;
            if (!claimed) throw new Error("Draft allaqachon tasdiqlangan yoki bekor qilingan.");

            try {
              let publishedUrl = "";
              if (draft.kind === "story") {
                await publishTelegramStory({
                  mediaUrl: draft.payload.imageUrl,
                  caption: draft.payload.caption,
                });
              } else {
                const result = await tg("sendMessage", {
                  chat_id: CHANNEL,
                  text: draft.payload.caption,
                  disable_web_page_preview: true,
                });
                const messageId = result.result?.message_id;
                if (messageId) publishedUrl = ` https://t.me/${CHANNEL.slice(1)}/${messageId}`;
              }
              const { error: updateError } = await db
                .from("vibe_ai_drafts")
                .update({ status: "published", updated_at: new Date().toISOString() })
                .eq("id", draftId);
              if (updateError) throw updateError;
              await tg("answerCallbackQuery", { callback_query_id: q.id, text: "Admin tasdig‘i qabul qilindi." });
              await send(
                q.message.chat.id,
                draft.kind === "story"
                  ? `✅ Story publisher so‘rovi yuborildi: ${CHANNEL}`
                  : `✅ Post joylandi: ${CHANNEL}${publishedUrl}`
              );
            } catch (publishError) {
              await db
                .from("vibe_ai_drafts")
                .update({ status: "failed", updated_at: new Date().toISOString() })
                .eq("id", draftId);
              throw publishError;
            }
          }
        } catch (error) {
          console.error("Vibe draft action failed:", error);
          await tg("answerCallbackQuery", {
            callback_query_id: q.id,
            text: error.message || "Draft amali bajarilmadi.",
            show_alert: true,
          });
        }
      }
    }

    if (/^(design|code)_(merge|close):\d+$/.test(u.callback_query?.data || "")) {
      const q = u.callback_query;
      if (String(q.from.id) !== ADMIN_ID) {
        await tg("answerCallbackQuery", {
          callback_query_id: q.id,
          text: "Bu amal faqat administrator uchun.",
          show_alert: true,
        });
      } else {
        const [, kind, action, number] = q.data.match(/^(design|code)_(merge|close):(\d+)$/);
        try {
          if (action === "merge") {
            if (kind === "design") await mergeDesignDraft(number);
            else await mergeCodeDraft(number);
            await tg("answerCallbackQuery", {
              callback_query_id: q.id,
              text: kind === "design" ? "Dizayn tasdiqlandi." : "Kod tasdiqlandi.",
            });
            await send(
              q.message.chat.id,
              kind === "design"
                ? "✅ Dizayn tasdiqlandi va asosiy branch’ga qo‘shildi. Railway deploy’idan so‘ng foydalanuvchilar yangi ko‘rinishni ko‘radi."
                : "✅ Kod tasdiqlandi va asosiy branch’ga qo‘shildi. Railway deploy’idan so‘ng bot/Mini App yangilangan kodni ishlatadi."
            );
          } else {
            if (kind === "design") await closeDesignDraft(number);
            else await closeCodeDraft(number);
            await tg("answerCallbackQuery", {
              callback_query_id: q.id,
              text: `${kind === "design" ? "Dizayn" : "Kod"} drafti bekor qilindi.`,
            });
            await send(q.message.chat.id, "Draft bekor qilindi. Sayt yoki bot kodi o‘zgarmadi.");
          }
        } catch (error) {
          console.error("AI design approval failed:", error);
          await tg("answerCallbackQuery", {
            callback_query_id: q.id,
            text: error.message || "Amal bajarilmadi.",
            show_alert: true,
          });
        }
      }
    }

    if (u.callback_query?.data === "check_subscription") {
      const q = u.callback_query;

      try {
        if (!(await isChannelMember(q.from.id))) {
          await tg("answerCallbackQuery", {
            callback_query_id: q.id,
            text: `Avval ${CHANNEL} kanaliga obuna bo‘ling!`,
            show_alert: true,
          });
        } else {
          await tg("answerCallbackQuery", {
            callback_query_id: q.id,
            text: "Obuna tasdiqlandi!",
          });

          await send(
            q.message.chat.id,
            "🎉 Obunangiz tasdiqlandi! ViewPay Mini App'ni oching.",
            {
              inline_keyboard: [
                [
                  {
                    text: "🚀 ViewPay'ni ochish",
                    web_app: { url: APP_URL },
                  },
                ],
              ],
            }
          );
        }
      } catch (e) {
        console.error("Subscription error:", e);

        await tg("answerCallbackQuery", {
          callback_query_id: q.id,
          text: "Tekshirishda xatolik. Qayta urinib ko'ring.",
          show_alert: true,
        });
      }
    }

    // ==================================
    // MAFIA CALLBACK
    // ==================================

    if (u.callback_query?.data?.startsWith("mf:")) {
      await handleMafiaCallback(u.callback_query);
    }

    return res.status(200).send("OK");
  } catch (e) {
    console.error("Webhook error:", e);
    return res.status(500).send("Webhook processing failed");
  }
}
