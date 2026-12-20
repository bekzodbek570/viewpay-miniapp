import test from "node:test";
import assert from "node:assert/strict";
import { telegramWebhookSecret } from "../api/telegram-webhook-owner.js";

process.env.TELEGRAM_BOT_TOKEN = "123456:LOCAL_TEST_ONLY";
const { default: webhookHandler, configureTelegramCallbacks } = await import("../api/webhook.js");

function response() {
  return {
    code: 200,
    body: "",
    status(code) { this.code = code; return this; },
    send(body) { this.body = body; return this; },
  };
}

function update(body) {
  return { method: "POST", headers: {
    "x-telegram-bot-api-secret-token": telegramWebhookSecret(process.env.TELEGRAM_BOT_TOKEN),
  }, body };
}

test("Telegram receives only a request for the original callback message format", async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const requests = [];
  globalThis.fetch = async (input, options) => {
    requests.push([new URL(input).pathname.split("/").at(-1), JSON.parse(options.body)]);
    return Response.json({ ok: true, result: true });
  };
  assert.equal(await configureTelegramCallbacks(), true);
  assert.deepEqual(requests, [["setMySettings", { callback_query_mode: "default" }]]);
  globalThis.fetch = async () => Response.json({ ok: false }, { status: 404 });
  assert.equal(await configureTelegramCallbacks(), false);
});

test("a signed inline channel request replies only to the configured admin, never to the inline chat", async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const requests = [];
  globalThis.fetch = async (input, options) => {
    requests.push([new URL(input).pathname.split("/").at(-1), JSON.parse(options.body)]);
    return Response.json({ ok: true, result: true });
  };
  const query = { id: "local", data: "channel_topic", inline_message_id: "opaque", chat_instance: "local" };
  for (const id of [1234, 8728511614]) {
    const res = response();
    await webhookHandler(update({ callback_query: { ...query, from: { id } } }), res);
    assert.equal(res.code, 200);
  }
  assert.deepEqual(requests.map(([method]) => method), ["answerCallbackQuery", "answerCallbackQuery", "sendMessage"]);
  assert.equal(requests[0][1].show_alert, true);
  assert.equal(requests[1][1].show_alert, undefined);
  assert.equal(requests[2][1].chat_id, "8728511614");
  assert.match(requests[2][1].text, /Post mavzusini yozing/);
});

test("the webhook rejects unsigned admin callbacks before processing them", async () => {
  const res = response();
  await webhookHandler({ method: "POST", headers: {}, body: {
    callback_query: { from: { id: 8728511614 }, data: "channel_ideas" },
  } }, res);
  assert.equal(res.code, 403);
});

test("Telegram webhook sends admin welcome and expected inline menus", async () => {
  const savedFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(String(input));
    assert.equal(url.hostname, "api.telegram.org");
    const method = url.pathname.split("/").at(-1);
    const body = JSON.parse(options.body);
    requests.push({ method, body });
    return new Response(JSON.stringify({
      ok: true,
      result: { message_id: requests.length },
    }), { status: 200 });
  };

  try {
    const adminStart = response();
    await webhookHandler(update({
      message: {
        from: { id: 8728511614, first_name: "Admin" },
        chat: { id: 8728511614, type: "private" },
        text: "/start",
      },
    }), adminStart);
    assert.equal(adminStart.code, 200);
    assert.equal(adminStart.body, "OK");
    const welcome = requests.find(({ method }) => method === "sendMessage").body;
    assert.match(welcome.text, /administrator/);
    const adminButtons = welcome.reply_markup.inline_keyboard.flat().map((button) => button.callback_data);
    assert.ok(adminButtons.includes("design_start"));
    assert.ok(adminButtons.includes("channel_menu"));
    assert.ok(welcome.reply_markup.inline_keyboard.flat().some(button =>
      button.web_app?.url === "https://viewpay-production.up.railway.app/bot?section=dictionary"));

    requests.length = 0;
    const channelMenu = response();
    await webhookHandler(update({
      callback_query: {
        id: "local-callback",
        from: { id: 8728511614 },
        data: "channel_menu",
        message: { chat: { id: 8728511614, type: "private" } },
      },
    }), channelMenu);
    assert.equal(channelMenu.code, 200);
    assert.ok(requests.some(({ method }) => method === "answerCallbackQuery"));
    const channelReply = requests.find(({ method }) => method === "sendMessage").body;
    const channelButtons = channelReply.reply_markup.inline_keyboard.flat().map((button) => button.callback_data);
    assert.ok(channelButtons.includes("channel_topic"));
    assert.ok(channelButtons.includes("channel_news"));
    assert.match(channelReply.text, /matnli post/);
  } finally {
    globalThis.fetch = savedFetch;
  }
});

test("Telegram webhook /start gives non-admin subscription menu", async () => {
  const savedFetch = globalThis.fetch;
  let sentMessage;
  globalThis.fetch = async (_input, options = {}) => {
    sentMessage = JSON.parse(options.body);
    return new Response(JSON.stringify({
      ok: true,
      result: { message_id: 1 },
    }), { status: 200 });
  };

  try {
    const res = response();
    await webhookHandler(update({
      message: {
        from: { id: 12345, first_name: "User" },
        chat: { id: 12345, type: "private" },
        text: "/start",
      },
    }), res);
    assert.equal(res.code, 200);
    assert.match(sentMessage.text, /kanaliga obuna bo‘ling/);
    assert.equal(sentMessage.reply_markup.inline_keyboard.length, 2);
    assert.equal(sentMessage.reply_markup.inline_keyboard[1][0].callback_data, "check_subscription");
  } finally {
    globalThis.fetch = savedFetch;
  }
});

test("The dictionary shortcut follows the member check and keeps the main launch button", async t => {
  const savedFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = savedFetch; });
  for (const status of ["left", "member"]) {
    const sent = [];
    globalThis.fetch = async (input, options) => {
      if (String(input).endsWith("/sendMessage")) sent.push(JSON.parse(options.body));
      return Response.json({ ok: true, result: { status } });
    };
    const res = response();
    await webhookHandler(update({
      callback_query: {
        id: "local", from: { id: 12345 }, data: "check_subscription",
        message: { chat: { id: 12345, type: "private" } },
      },
    }), res);
    assert.equal(res.code, 200);
    if (status === "left") assert.equal(sent.length, 0);
    else {
      const buttons = sent[0].reply_markup.inline_keyboard.flat();
      assert.equal(buttons[0].web_app.url, "https://viewpay-production.up.railway.app");
      assert.match(buttons[1].text, /Inglizcha lug‘at/);
      assert.equal(buttons[1].web_app.url, buttons[0].web_app.url + "/bot?section=dictionary");
      assert.equal(buttons[2].web_app.url, buttons[0].web_app.url + "/bot?section=school");
      assert.equal(buttons[3].web_app.url, buttons[0].web_app.url + "/bot?section=guide");
      assert.equal(buttons[4].web_app.url, buttons[0].web_app.url + "/bot?section=life");
    }
  }
});
