import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import aiHandler from "../api/ai.js";
import aiChatHandler from "../api/ai-chat.js";

const BOT_TOKEN = "endpoint-test-bot-token";

function initData() {
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    user: JSON.stringify({ id: 12345, first_name: "Test" }),
  });
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(BOT_TOKEN).digest();
  params.set(
    "hash",
    crypto.createHmac("sha256", secret).update(dataCheckString).digest("hex")
  );
  return params.toString();
}

function response() {
  return {
    code: 200,
    headers: {},
    setHeader(name, value) { this.headers[name] = value; return this; },
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test("AI text endpoint requires Telegram verification and returns DeepSeek answer", async () => {
  const savedFetch = globalThis.fetch;
  const savedToken = process.env.TELEGRAM_BOT_TOKEN;
  const savedKey = process.env.DEEPSEEK_API_KEY;
  let requestBody;
  process.env.TELEGRAM_BOT_TOKEN = BOT_TOKEN;
  process.env.DEEPSEEK_API_KEY = "test-deepseek-key";
  globalThis.fetch = async (input, options) => {
    assert.equal(String(input), "https://api.deepseek.com/chat/completions");
    requestBody = JSON.parse(options.body);
    return new Response(JSON.stringify({
      choices: [{ message: { content: "Tarjima tayyor." } }],
    }), { status: 200 });
  };

  try {
    const denied = response();
    await aiHandler({ method: "POST", body: { initData: "invalid" } }, denied);
    assert.equal(denied.code, 401);

    const res = response();
    await aiHandler({
      method: "POST",
      body: {
        initData: initData(),
        messages: [{ role: "user", content: "Translate this." }],
      },
    }, res);
    assert.equal(res.code, 200);
    assert.equal(res.body.answer, "Tarjima tayyor.");
    assert.equal(requestBody.model, "deepseek-flash");
  } finally {
    globalThis.fetch = savedFetch;
    if (savedToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = savedToken;
    if (savedKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = savedKey;
  }
});

test("AI chat endpoint forwards authenticated image prompts to DeepSeek vision", async () => {
  const savedFetch = globalThis.fetch;
  const savedToken = process.env.TELEGRAM_BOT_TOKEN;
  const savedKey = process.env.DEEPSEEK_API_KEY;
  let requestBody;
  process.env.TELEGRAM_BOT_TOKEN = BOT_TOKEN;
  process.env.DEEPSEEK_API_KEY = "test-deepseek-key";
  globalThis.fetch = async (_input, options) => {
    requestBody = JSON.parse(options.body);
    return new Response(JSON.stringify({
      choices: [{ message: { content: "Bu rasmda sinov bor." } }],
    }), { status: 200 });
  };

  try {
    const res = response();
    await aiChatHandler({
      method: "POST",
      body: {
        initData: initData(),
        message: "Rasmni tushuntir.",
        attachment: {
          kind: "image",
          name: "test.png",
          data: `data:image/png;base64,${Buffer.from("image").toString("base64")}`,
        },
      },
    }, res);
    assert.equal(res.code, 200);
    assert.equal(res.body.reply, "Bu rasmda sinov bor.");
    assert.equal(requestBody.model, "deepseek-flash");
    assert.equal(requestBody.messages[0].content[1].type, "image_url");
  } finally {
    globalThis.fetch = savedFetch;
    if (savedToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = savedToken;
    if (savedKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = savedKey;
  }
});
