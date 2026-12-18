import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createChannelBot } from "../api/_lib/channel-bot.js";
import { makeSuggestions, parseSuggestions } from "../api/_lib/channel-suggestions.js";
import { createChannelStore, privateDiskStore, selectChannelStore } from "../api/_lib/channel-store.js";

const admin = "123456", channel = "@test_channel";
const morning = Date.parse("2026-12-18T07:00:00Z");
const evening = Date.parse("2026-12-18T15:00:00Z");
const valid = JSON.stringify({
  post: "Bugun qaysi kitobni o‘qidingiz?",
  poll: { question: "Nimani tanlaysiz?", options: ["Kitob", "Kino", "Musiqa"] },
  challenge: "Uchta shahar nomini yozing.",
});
const items = parseSuggestions(valid);
const action = (message, prefix) => message.reply_markup.inline_keyboard.flat()
  .find(x => x.callback_data.startsWith("channel_" + prefix)).callback_data;

function harness() {
  const records = new Map(), requests = [], slots = [];
  const store = {
    async put(key, value, replace) {
      if (!replace && records.has(key)) return false;
      records.set(key, structuredClone(value));
      return true;
    },
    async get(key) { return structuredClone(records.get(key)) ?? null; },
    async remove(key) { records.delete(key); },
    async clean() {},
  };
  const env = {
    now: morning, requests, slots, records, store,
    async tg(method, body) {
      requests.push({ method, ...body });
      if (body.chat_id === channel && env.error) throw env.error;
      return { result: { message_id: 65 } };
    },
    clock() { return env.now; },
    async suggest(slot) { slots.push(slot); return items; },
    async custom({ topic }) { return { caption: topic || "Vibe yangiliklari" }; },
    privateMessages() { return requests.filter(r => r.chat_id === admin); },
    publicMessages() { return requests.filter(r => r.chat_id === channel); },
    latest() { return env.privateMessages().at(-1); },
    callback(data, message = env.latest(), user = admin, type = "private") {
      return { callback_query: {
        id: "local", from: { id: user }, data,
        message: { ...message, message_id: 45, chat: { id: admin, type } },
      } };
    },
    message(text) {
      return { message: { text, chat: { id: admin, type: "private" }, from: { id: admin } } };
    },
    bot() { return createChannelBot({ ...env, admin, channel }); },
  };
  return env;
}

test("the verified admin can request ideas and read a preview when Telegram omits the original message", async () => {
  const f = harness(), bot = f.bot();
  await bot.schedule.init();
  await bot.handle(f.message("/kanal"));
  const inline = data => ({ callback_query: {
    id: "inline", data, from: { id: Number(admin) }, inline_message_id: "opaque", chat_instance: "test",
  } });
  await bot.handle(inline(action(f.latest(), "ideas")));
  await bot.idle();
  const suggestions = f.latest();
  assert.match(suggestions.text, /Bugun qaysi kitobni/);
  assert.match(suggestions.text, /Nimani tanlaysiz/);
  assert.match(suggestions.text, /Uchta shahar/);
  await bot.handle(inline(action(suggestions, "pick:")));
  const preview = f.latest();
  assert.equal(preview.method, "sendMessage");
  assert.equal(preview.chat_id, admin);
  assert.ok(f.requests.every(r => !r.show_alert));
  const confirm = action(preview, "send:");
  for (const data of [confirm, action(preview, "skip:"), "channel_pause"]) {
    await bot.handle(inline(data));
    assert.equal(f.requests.at(-1).show_alert, true);
    assert.doesNotMatch(f.requests.at(-1).text, /Faqat administrator/);
  }
  assert.equal(await bot.schedule.enabled(), true);
  assert.equal(f.publicMessages().length, 0);
  await bot.handle(f.callback(confirm, preview));
  assert.equal(f.publicMessages().length, 1);
});

test("a missing or conflicting chat never grants another account access to the channel menu", async () => {
  const f = harness(), bot = f.bot();
  const privateQuery = f.callback("channel_ideas").callback_query;
  const { message, ...withoutMessage } = privateQuery;
  for (const q of [
    { ...withoutMessage, from: { id: 987 }, inline_message_id: "opaque" },
    { ...withoutMessage, from: undefined, inline_message_id: "opaque" },
    withoutMessage,
    { ...privateQuery, from: { id: 987 } },
    { ...privateQuery, message: { chat: { id: 987, type: "private" } }, inline_message_id: "opaque" },
    { ...privateQuery, message: { chat: { id: admin, type: "group" } }, inline_message_id: "opaque" },
  ]) {
    await bot.handle({ callback_query: q });
    await bot.idle();
    assert.equal(f.requests.at(-1).show_alert, true);
  }
  assert.equal(f.slots.length, 0);
  assert.equal(f.privateMessages().length, 0);
  assert.equal(f.publicMessages().length, 0);
});

test("/taklif is a private admin shortcut and never publishes to the channel", async () => {
  const f = harness(), bot = f.bot();
  const { message } = f.message("/taklif");
  assert.equal(await bot.handle({ message: { ...message, from: { id: 987 } } }), false);
  assert.equal(await bot.handle({ message: { ...message, chat: { id: admin, type: "group" } } }), false);
  assert.equal(f.requests.length, 0);
  assert.equal(await bot.handle({ message }), true);
  await bot.idle();
  assert.equal(f.slots.length, 1);
  assert.equal(f.latest().reply_markup.inline_keyboard[0].length, 3);
  assert.equal(f.publicMessages().length, 0);
});

test("Moscow 10:00 and 18:00 send only private drafts, even with concurrent instances and restarts", async () => {
  const f = harness(), a = f.bot(), b = f.bot();
  await Promise.all([a.schedule.init(), b.schedule.init()]);
  f.now = morning - 5 * 60000;
  await a.schedule.tick();
  assert.equal(f.slots.length, 0);
  f.now += 60000;
  await a.schedule.tick();
  assert.equal(f.slots[0].morning, true);
  assert.equal(f.requests.length, 0);
  f.now = morning;
  await Promise.all([a.schedule.tick(), b.schedule.tick(), a.schedule.tick()]);
  f.now += 60000;
  await f.bot().schedule.tick();
  assert.equal(f.privateMessages().length, 1);
  assert.match(f.latest().text, /Bugun qaysi kitobni/);
  assert.match(f.latest().text, /Nimani tanlaysiz/);
  assert.match(f.latest().text, /Uchta shahar/);
  f.now = evening - 1;
  await b.schedule.tick();
  assert.equal(f.privateMessages().length, 1);
  f.now = evening;
  await b.schedule.tick();
  assert.equal(f.slots.at(-1).morning, false);
  assert.equal(f.slots.at(-1).index, f.slots[0].index + 1);
  assert.equal(f.privateMessages().length, 2);
  assert.equal(f.publicMessages().length, 0);
  f.now = evening + 86400000 + 16 * 60000;
  await b.schedule.tick();
  assert.equal(f.privateMessages().length, 2);
});

test("a poll is published only on the admin's preview confirmation, at most once", async () => {
  const f = harness(), bot = f.bot();
  await bot.schedule.init();
  await bot.schedule.tick();
  const original = f.latest();
  const poll = original.reply_markup.inline_keyboard[0][1].callback_data;
  await bot.handle(f.callback(poll));
  const preview = f.latest();
  const send = action(preview, "send:");
  await bot.handle(f.callback(send, preview, "987"));
  await bot.handle(f.callback(send, preview, admin, "group"));
  await bot.handle(f.callback(send, original));
  await bot.handle(f.callback(send, { ...preview, text: "different" }));
  assert.equal(f.publicMessages().length, 0);
  await Promise.all([bot, f.bot()].map(worker => worker.handle(f.callback(send, preview))));
  await f.bot().handle(f.callback(send, preview));
  assert.deepEqual(f.publicMessages(), [{
    method: "sendPoll", chat_id: channel, question: items[1].question, is_anonymous: true,
    type: "regular", options: items[1].options.map(text => ({ text })),
  }]);
});

test("switching previews, cancelling, pausing and resuming cannot publish a draft", async () => {
  const f = harness(), bot = f.bot();
  await bot.schedule.init();
  await bot.handle(f.message("/kanal"));
  await bot.handle(f.callback(action(f.latest(), "ideas")));
  await bot.idle();
  await bot.handle(f.callback(action(f.latest(), "pick:")));
  const preview = f.latest();
  await bot.handle(f.callback(action(preview, "back:")));
  await bot.handle(f.callback(action(f.latest(), "skip:")));
  await bot.handle(f.callback(action(preview, "send:"), preview));
  await bot.handle(f.callback("channel_pause"));
  assert.equal(await f.bot().schedule.enabled(), false);
  const count = f.requests.length;
  await f.bot().schedule.tick();
  assert.equal(f.requests.length, count);
  await bot.handle(f.callback("channel_resume"));
  assert.equal(await f.bot().schedule.enabled(), true);
  assert.equal(f.publicMessages().length, 0);
});

test("manual topic and repository news also wait for an explicit publish button", async () => {
  const f = harness(), bot = f.bot();
  await bot.handle(f.callback("channel_topic"));
  await bot.handle(f.message("Yangi film haqida"));
  await bot.idle();
  assert.equal(f.publicMessages().length, 0);
  const preview = f.latest();
  await bot.handle(f.callback(action(preview, "send:")));
  assert.equal(f.publicMessages()[0].text, "Yangi film haqida");
  await bot.handle(f.callback("channel_news"));
  await bot.idle();
  assert.match(f.latest().text, /Vibe yangiliklari/);
  assert.equal(f.publicMessages().length, 1);
  f.now += 8 * 86400000;
  await bot.handle(f.callback(action(f.latest(), "send:")));
  assert.equal(f.publicMessages().length, 1);
});

test("an ambiguous Telegram timeout never causes a second public send", async () => {
  const f = harness(), bot = f.bot();
  await bot.schedule.init();
  await bot.schedule.tick();
  await bot.handle(f.callback(action(f.latest(), "pick:")));
  const approval = f.callback(action(f.latest(), "send:"));
  f.error = new Error("timeout");
  await bot.handle(approval);
  await f.bot().handle(approval);
  assert.equal(f.publicMessages().length, 1);
});

test("only the two free routes are tried, with unique prepared alternatives on quota or bad output", async () => {
  const seen = [];
  const chat = async key => { seen.push(key); return key === "flash" ? valid : "bad"; };
  assert.deepEqual(await makeSuggestions({ index: 1, morning: true, chat }), items);
  assert.deepEqual(seen, ["gpt", "flash"]);
  seen.length = 0;
  await makeSuggestions({ index: 1, morning: false, chat });
  assert.deepEqual(seen, ["flash"]);
  const fallback = new Set();
  for (let index = 0; index < 14; index++) {
    const packet = await makeSuggestions({ index, morning: true, chat: async () => { throw new Error("quota"); } });
    const [post, poll, game] = packet;
    assert.deepEqual(parseSuggestions(JSON.stringify({ post: post.text, poll, challenge: game.text })), packet);
    fallback.add(post.text);
  }
  assert.equal(fallback.size, 14);
  assert.throws(() => parseSuggestions(valid.replace("Kino", "Kitob")));
  assert.throws(() => parseSuggestions(valid.replace("Uchta", "https://example.org")));
});

test("storage never treats a permissions error as a successful claim and refuses public buckets", async () => {
  const files = {
    async upload(path, data, opts) {
      assert.equal(opts.upsert, false);
      return { error: path === "closed/1.json" ? { statusCode: "409" } : { statusCode: "403" } };
    },
  };
  const bucket = { name: "vibe-channel-private", public: false };
  const store = createChannelStore({ listBuckets: async () => ({ data: [bucket] }), from: () => files });
  assert.equal(await store.put("closed/1", {}), false);
  await assert.rejects(store.put("closed/2", {}));
  const open = createChannelStore({ listBuckets: async () => ({ data: [{ ...bucket, public: true }] }) });
  await assert.rejects(open.get("draft/1"), /private bucket/);
});

test("single-instance fallback survives an SDK failure without replaying a previous slot", async t => {
  const root = await mkdtemp(join(tmpdir(), "channel-test-"));
  t.after(() => rm(root, { force: true, recursive: true }));
  const f = harness();
  const bad = { async get() { throw Object.assign(new Error(), { name: "StorageUnknownError" }); } };
  f.store = selectChannelStore([bad], () => privateDiskStore(root));
  f.now = morning + 60000;
  const bot = f.bot();
  await bot.schedule.init();
  assert.equal(f.store.localOnly, true);
  await bot.schedule.tick();
  assert.equal(f.privateMessages().length, 0);
  f.now = evening - 240000;
  await bot.schedule.tick();
  f.now = evening;
  await bot.schedule.tick();
  assert.equal(f.privateMessages().length, 1);
  await bot.handle(f.callback(action(f.latest(), "pick:")));
  const confirm = f.callback(action(f.latest(), "send:"));
  await Promise.all([bot, f.bot()].map(b => b.handle(confirm)));
  assert.equal(f.publicMessages().length, 1);
  await bot.schedule.pause(true);
  assert.equal((await privateDiskStore(root).get("schedule")).paused, true);
  await assert.rejects(f.store.get("../private"));
});

test("a persisted pause is respected after storage initialization and across multiple workers", async () => {
  const f = harness();
  await f.store.put("schedule", { paused: true });
  const diskNever = () => { throw new Error("unexpected local fallback"); };
  f.store = selectChannelStore([f.store], diskNever);
  const bot = f.bot();
  await bot.schedule.init();
  await bot.schedule.tick();
  assert.equal(f.store.localOnly, false);
  assert.equal(f.requests.length, 0);
  assert.equal(await bot.schedule.enabled(), false);
});
