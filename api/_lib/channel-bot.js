import { randomBytes, randomInt } from "node:crypto";
import { createChannelPost } from "../channel-agent.js";
import { makeSuggestions } from "./channel-suggestions.js";
import { createSchedule, timeSlot } from "./channel-schedule.js";

const button = (text, action) => ({ text, callback_data: "channel_" + action });
const keyboard = (...rows) => ({ inline_keyboard: rows });
const names = { post: "📝 Post", poll: "📊 So‘rovnoma", challenge: "🎯 O‘yin" };
const topicPrompt = "Post mavzusini yozing. Avval tayyor matnni sizga ko‘rsataman. Bekor qilish uchun /bekor yuboring.";
const ageLimit = 7 * 86400000;
const privateRequests = new Set(["menu", "ideas", "topic", "news"]);
const draftAction = /^(pick|send|back|skip):([0-9a-f]{10,20})(?::([0-2]))?$/;

function describe(item) {
  if (item.type !== "poll") return item.text;
  return [item.question, ...item.options.map(text => "• " + text)].join("\n");
}

function overview(channel, id, items) {
  const sections = items.map((item, i) => (i + 1) + ". " + names[item.type] + "\n" + describe(item));
  return {
    text: ["💡 " + channel + " uchun takliflar", ...sections,
      "Bittasini tanlang. Kanalga faqat siz tasdiqlagan variant chiqadi."].join("\n\n"),
    reply_markup: keyboard(
      items.map((item, i) => button(names[item.type], "pick:" + id + ":" + i)),
      [button("🔄 Yangi takliflar", "ideas"), button("✖️ O‘tkazib yuborish", "skip:" + id)],
    ),
  };
}

function preview(channel, id, items, index) {
  const item = items[index];
  const controls = [button("✖️ Bekor qilish", "skip:" + id)];
  if (items.length > 1) controls.unshift(button("← Takliflar", "back:" + id));
  return {
    text: names[item.type] + " · " + channel + "\n\n" + describe(item),
    reply_markup: keyboard([button("✅ Kanalga joylash", "send:" + id + ":" + index)], controls),
  };
}

// All messages except the explicit, confirmed publication go to the configured admin.
export function createChannelBot({
  admin, channel, tg, store, suggest = makeSuggestions, custom = createChannelPost, clock = Date.now,
}) {
  const isAdmin = user => String(user?.id ?? "") === admin;
  const isAdminChat = chat => chat?.type === "private" && String(chat.id) === admin;
  const send = payload => tg("sendMessage", {
    chat_id: admin, disable_web_page_preview: true,
    ...(typeof payload === "string" ? { text: payload } : payload),
  });
  const edit = (q, payload) => tg("editMessageText", {
    chat_id: admin, message_id: q.message.message_id, disable_web_page_preview: true,
    ...payload,
  });
  const schedule = createSchedule({
    store, suggest, clock, deliver: (id, packet) => send(overview(channel, id, packet.items)),
  });
  let awaitingTopic = 0, pending, lastIndex;

  async function menu() {
    const active = await schedule.enabled().catch(() => true);
    const status = active ? "Har kuni 10:00 va 18:00 da (Moskva vaqti) takliflar shu chatga keladi."
      : "Kundalik takliflar to‘xtatilgan.";
    await send({
      text: "📢 " + channel + "\n\n" + status +
        (store.localOnly ? "\nServer yangilanganda eski takliflar va tanaffus sozlamasi saqlanmasligi mumkin." : "") +
        "\n\nAI matnli post, so‘rovnoma va o‘yin tayyorlaydi. Tanlagan variantingizni ko‘rib, keyin kanalga joylaysiz.",
      reply_markup: keyboard(
        [button("💡 Hozir 3 ta taklif", "ideas")],
        [button("✍️ Mavzu bo‘yicha post", "topic")],
        [button("📰 Vibe.uz yangiliklari", "news")],
        [active ? button("⏸ Kundalik takliflarni to‘xtatish", "pause") : button("▶️ Takliflarni yoqish", "resume")],
      ),
    });
  }

  // Keep the webhook responsive while AI requests run on the Railway service.
  async function prepare(customOptions) {
    if (pending) return send("⏳ Taklif tayyorlanyapti. Biroz kuting.");
    pending = (async () => {
      try {
        await send("⏳ Tayyorlayapman. Avval natijani shu yerda ko‘rasiz.");
        const id = randomBytes(10).toString("hex");
        let items;
        if (customOptions) {
          const { caption } = await custom(customOptions);
          items = [{ type: "post", text: caption }];
        } else {
          const slot = timeSlot(clock());
          lastIndex = (lastIndex ?? slot.index) + randomInt(1, 14);
          items = await suggest({ ...slot, index: lastIndex });
        }
        if (!await store.put("draft/" + id, { created: clock(), items })) throw new Error("Duplicate draft");
        await send(items.length === 1 ? preview(channel, id, items, 0) : overview(channel, id, items));
      } catch {
        await send("Taklifni tayyorlab bo‘lmadi. /kanal orqali qayta urinib ko‘ring.").catch(() => {});
      }
    })().finally(() => { pending = undefined; });
  }

  async function finish(q, id, text) {
    await store.remove("draft/" + id).catch(() => {});
    await edit(q, { text, reply_markup: keyboard() }).catch(() => send(text).catch(() => {}));
  }

  async function act(q, action, id, index) {
    const packet = await store.get("draft/" + id);
    if (!packet || clock() - packet.created >= ageLimit || await store.get("closed/" + id)) {
      return send("Bu taklif yopilgan yoki muddati tugagan. Yangi takliflar uchun /kanal yuboring.");
    }
    const { items } = packet;
    // Never edit an inline message whose chat we cannot establish. Deliver a
    // fresh preview only to the configured admin's private chat instead.
    const show = payload => q.message ? edit(q, payload) : send(payload);
    if (action === "back") return show(overview(channel, id, items));
    if (action === "pick" && items[index]) return show(preview(channel, id, items, index));
    const item = items[index];
    if (action === "send") {
      const displayed = q.message.reply_markup?.inline_keyboard?.flat().some(b => b.callback_data === q.data);
      if (!item || !displayed || q.message.text !== preview(channel, id, items, index).text) {
        return send("Avval taklifni tanlang va ko‘rib chiqing.");
      }
    } else if (action !== "skip") return;
    // A single atomic claim covers every variant of this packet, even across restarts.
    const key = "closed/" + id;
    if (!await store.put(key, { action, at: clock() })) return;
    if (action === "skip") return finish(q, id, "Taklif bekor qilindi. Kanalga hech narsa yuborilmadi.");
    let result;
    try {
      result = item.type === "poll"
        ? await tg("sendPoll", {
            chat_id: channel, question: item.question, is_anonymous: true, type: "regular",
            options: item.options.map(text => ({ text })),
          })
        : await tg("sendMessage", { chat_id: channel, text: item.text, disable_web_page_preview: true });
    } catch (error) {
      if (error.telegramRejected) {
        await store.remove(key);
        return send("Telegram postni qabul qilmadi. Botning kanalga yozish huquqini tekshirib, yana urinib ko‘ring.");
      }
      return finish(q, id, "Telegram javobi kelmadi. Takror joylamaslik uchun " + channel + " kanalini tekshiring.");
    }
    const link = result.result?.message_id ? "\nhttps://t.me/" + channel.slice(1) + "/" + result.result.message_id : "";
    return finish(q, id, "✅ " + channel + " kanaliga joylandi." + link);
  }

  async function handle(update) {
    const q = update.callback_query, m = update.message;
    if (q?.data?.startsWith("channel_")) {
      const cmd = q.data.slice(8);
      const match = draftAction.exec(cmd);
      const senderOK = isAdmin(q.from);
      const privateChat = isAdminChat(q.message?.chat);
      // Telegram can send inline_message_id without message. Only private
      // draft requests may use this path. Publishing, cancelling and schedule
      // changes always need the actual admin chat from the signed update.
      const inlineOnly = !q.message && typeof q.inline_message_id === "string" && q.inline_message_id.length > 0;
      const previewOnly = privateRequests.has(cmd) || match?.[1] === "pick" || match?.[1] === "back";
      const allowed = senderOK && (privateChat || (inlineOnly && previewOnly));
      const denied = senderOK
        ? "Asl xabarni tasdiqlab bo‘lmadi. Bot bilan shaxsiy chatda /kanal yuboring."
        : "Faqat administrator uchun.";
      await tg("answerCallbackQuery", {
        callback_query_id: q.id, ...(!allowed ? { text: denied, show_alert: true } : {}),
      }).catch(() => {});
      if (!allowed) {
        console.warn("[Kanal] Button rejected", senderOK ? "private context required" : "not admin");
        return true;
      }
      if (inlineOnly) console.info("[Kanal] Private draft request via inline callback");
      awaitingTopic = 0;
      if (cmd === "menu") await menu();
      else if (cmd === "topic") {
        await send({ text: topicPrompt, reply_markup: { force_reply: true } });
        awaitingTopic = clock() + 15 * 60000;
      } else if (cmd === "news") await prepare({ includeRepositoryNews: true });
      else if (cmd === "ideas") await prepare();
      else if (cmd === "pause" || cmd === "resume") {
        await schedule.pause(cmd === "pause");
        await menu();
      } else if (match) await act(q, match[1], match[2], Number(match[3]));
      return true;
    }
    if (q?.data === "design_start" && isAdmin(q.from)) awaitingTopic = 0;
    if (!isAdminChat(m?.chat) || !isAdmin(m.from)) return false;
    const text = m.text?.trim();
    if (!text) return false;
    if (text.startsWith("/")) awaitingTopic = 0;
    if (/^\/kanal(?:@\w+)?(?:\s|$)/i.test(text)) await menu();
    else if (/^\/taklif(?:@\w+)?$/i.test(text)) await prepare();
    else if (text === "/bekor") await send("Mavzu kiritish bekor qilindi.");
    else if (!text.startsWith("/") && (awaitingTopic > clock() ||
      (m.reply_to_message?.from?.is_bot && m.reply_to_message.text === topicPrompt))) {
      awaitingTopic = 0;
      await prepare({ topic: text });
    } else return false;
    return true;
  }

  return {
    schedule,
    idle: () => pending,
    async handle(update) {
      try { return await handle(update); }
      catch {
        console.warn("[Kanal] Private action failed");
        await send("Amal bajarilmadi. /kanal orqali qayta urinib ko‘ring.").catch(() => {});
        return true;
      }
    },
  };
}
