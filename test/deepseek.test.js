import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  DEEPSEEK_CHAT_MODEL,
  DEEPSEEK_CODING_MODEL,
  deepseekChat,
  deepseekTranscribe,
} from "../api/deepseek.js";
import { verifyTelegramInitData } from "../api/telegram-auth.js";

function signedInitData(botToken, user, authDate = Math.floor(Date.now() / 1000)) {
  const params = new URLSearchParams({
    auth_date: String(authDate),
    user: JSON.stringify(user),
  });
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = crypto.createHmac("sha256", secret).update(dataCheckString).digest("hex");
  params.set("hash", hash);
  return params.toString();
}

test("uses supported DeepSeek models, JSON format, and server-side key", async () => {
  const savedFetch = globalThis.fetch;
  const savedKey = process.env.DEEPSEEK_API_KEY;
  const requests = [];
  process.env.DEEPSEEK_API_KEY = "test-deepseek-secret";
  globalThis.fetch = async (input, options) => {
    requests.push({ input: String(input), options });
    return new Response(JSON.stringify({
      choices: [{ message: { content: '{"answer":"ok"}' } }],
    }), { status: 200 });
  };

  try {
    const answer = await deepseekChat({
      model: DEEPSEEK_CODING_MODEL,
      messages: [{ role: "user", content: "Review this code." }],
      responseFormat: { type: "json_object" },
    });
    assert.equal(answer, '{"answer":"ok"}');
    assert.equal(requests[0].input, "https://api.deepseek.com/chat/completions");
    assert.equal(requests[0].options.headers.Authorization, "Bearer test-deepseek-secret");
    const body = JSON.parse(requests[0].options.body);
    assert.equal(body.model, "deepseek-v4-pro");
    assert.deepEqual(body.response_format, { type: "json_object" });
    await assert.rejects(
      deepseekChat({ model: "invented-model", messages: [{ role: "user", content: "x" }] }),
      /modeli ruxsat etilmagan/
    );
    assert.equal(DEEPSEEK_CHAT_MODEL, "deepseek-flash");
  } finally {
    globalThis.fetch = savedFetch;
    if (savedKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = savedKey;
  }
});

test("requires DEEPSEEK_API_KEY without making an upstream request", async () => {
  const savedFetch = globalThis.fetch;
  const savedKey = process.env.DEEPSEEK_API_KEY;
  let called = false;
  delete process.env.DEEPSEEK_API_KEY;
  globalThis.fetch = async () => {
    called = true;
    throw new Error("unexpected request");
  };

  try {
    await assert.rejects(
      deepseekChat({ messages: [{ role: "user", content: "hello" }] }),
      /DEEPSEEK_API_KEY/
    );
    assert.equal(called, false);
  } finally {
    globalThis.fetch = savedFetch;
    if (savedKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = savedKey;
  }
});

test("keeps API credentials out of DeepSeek error logs", async () => {
  const savedFetch = globalThis.fetch;
  const savedKey = process.env.DEEPSEEK_API_KEY;
  const savedError = console.error;
  const logs = [];
  process.env.DEEPSEEK_API_KEY = "test-secret-value";
  console.error = (...args) => logs.push(args.map((value) =>
    typeof value === "string" ? value : JSON.stringify(value)
  ).join(" "));
  globalThis.fetch = async () => new Response(JSON.stringify({
    error: { message: "Invalid key: test-secret-value", code: "test-secret-value" },
  }), { status: 401 });

  try {
    await assert.rejects(
      deepseekChat({ messages: [{ role: "user", content: "hello" }] }),
      /DeepSeek API xatosi \(401\)/
    );
    assert.equal(logs.length, 1);
    assert.doesNotMatch(logs[0], /test-secret-value/);
    assert.match(logs[0], /\[REDACTED\]/);
  } finally {
    globalThis.fetch = savedFetch;
    console.error = savedError;
    if (savedKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = savedKey;
  }
});

test("accepts only signed, recent Telegram Mini App initData", () => {
  const token = "test-bot-token";
  const user = { id: 12345, first_name: "Test" };
  assert.deepEqual(
    verifyTelegramInitData(signedInitData(token, user), token),
    user
  );
  assert.equal(verifyTelegramInitData("user=%7B%7D&hash=bad", token), null);
  assert.equal(
    verifyTelegramInitData(signedInitData(token, user, Math.floor(Date.now() / 1000) - 90000), token),
    null
  );
});

test("validates DeepSeek ASR file formats and sends multipart audio", async () => {
  const savedFetch = globalThis.fetch;
  const savedKey = process.env.DEEPSEEK_API_KEY;
  let request;
  process.env.DEEPSEEK_API_KEY = "test-deepseek-key";
  globalThis.fetch = async (input, options) => {
    request = { input: String(input), options };
    return new Response(JSON.stringify({ text: "Salom" }), { status: 200 });
  };

  try {
    await assert.rejects(
      deepseekTranscribe({ buffer: Buffer.from("audio"), mime: "audio/webm" }),
      /OGG\/Opus yoki WAV/
    );
    const text = await deepseekTranscribe({
      buffer: Buffer.from("audio"),
      mime: "audio/ogg",
    });
    assert.equal(text, "Salom");
    assert.equal(request.input, "https://api.deepseek.com/v1/tools/asr");
    assert.match(request.options.body.get("file").type, /audio\/ogg/);
  } finally {
    globalThis.fetch = savedFetch;
    if (savedKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = savedKey;
  }
});
