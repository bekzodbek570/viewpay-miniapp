import test from "node:test";
import assert from "node:assert/strict";

process.env.TELEGRAM_BOT_TOKEN = "123456:LOCAL_TEST_ONLY";
const { default: webhookHandler } = await import("../api/webhook.js");

function response() {
  return {
    code: 200,
    body: "",
    status(code) { this.code = code; return this; },
    send(body) { this.body = body; return this; },
  };
}

function update(body) {
  return { method: "POST", headers: {}, body };
}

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

test("subscribed non-admin receives a response to a private message", async () => {
  const savedFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (input, options = {}) => {
    const method = new URL(String(input)).pathname.split("/").at(-1);
    requests.push({ method, body: JSON.parse(options.body) });
    return new Response(JSON.stringify({
      ok: true,
      result: method === "getChatMember" ? { status: "member" } : { message_id: 1 },
    }), { status: 200 });
  };

  try {
    const res = response();
    await webhookHandler(update({
      message: {
        from: { id: 12345 },
        chat: { id: 12345, type: "private" },
        text: "Salom",
      },
    }), res);
    assert.equal(res.code, 200);
    assert.deepEqual(requests.map(({ method }) => method), ["getChatMember", "sendMessage"]);
    assert.match(requests[1].body.text, /administrator/);
  } finally {
    globalThis.fetch = savedFetch;
  }
});

test("admin message reaches the configured AI and sends its reply", async () => {
  const savedFetch = globalThis.fetch;
  const savedKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = "local-test-key";
  const requests = [];
  let resolveReply;
  const replySent = new Promise((resolve) => { resolveReply = resolve; });
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(String(input));
    const body = JSON.parse(options.body);
    requests.push({ url, body });
    if (url.hostname === "api.deepseek.com") {
      return new Response(JSON.stringify({
        choices: [{ message: { content: JSON.stringify({ kind: "reply", answer: "Salom!" }) } }],
      }), { status: 200 });
    }
    assert.equal(url.hostname, "api.telegram.org");
    if (body.text === "Salom!") resolveReply();
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 });
  };

  try {
    const res = response();
    await webhookHandler(update({
      message: {
        from: { id: 8728511614 },
        chat: { id: 8728511614, type: "private" },
        text: "Salom",
      },
    }), res);
    await Promise.race([
      replySent,
      new Promise((_, reject) => {
        const timer = setTimeout(() => reject(new Error("AI reply was not sent")), 1000);
        timer.unref();
      }),
    ]);
    assert.equal(res.code, 200);
    const aiRequest = requests.find(({ url }) => url.hostname === "api.deepseek.com");
    assert.equal(aiRequest.body.model, "deepseek-flash");
    assert.ok(requests.some(({ body }) => body.text === "Salom!"));
  } finally {
    globalThis.fetch = savedFetch;
    if (savedKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = savedKey;
  }
});
