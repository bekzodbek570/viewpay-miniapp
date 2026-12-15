import test from "node:test";
import assert from "node:assert/strict";
import { createChannelPost, parsePost } from "../api/channel-agent.js";

test("parses a short Uzbek text-only channel post", () => {
  assert.deepEqual(
    parsePost(JSON.stringify({ caption: "Vibe.uz yangiliklari" })),
    { caption: "Vibe.uz yangiliklari" }
  );
});

test("rejects empty or oversized channel post output", () => {
  assert.throws(() => parsePost('{"caption":"  "}'), /matn qaytmadi/);
  assert.throws(
    () => parsePost(JSON.stringify({ caption: "x".repeat(3501) })),
    /xabar limitidan oshdi/
  );
});

test("generates a text-only post with the official DeepSeek model", async () => {
  const savedFetch = globalThis.fetch;
  const savedKey = process.env.DEEPSEEK_API_KEY;
  const requests = [];
  process.env.DEEPSEEK_API_KEY = "test-deepseek-key";
  globalThis.fetch = async (input, options) => {
    const url = new URL(String(input));
    requests.push({ url, body: JSON.parse(options.body), headers: options.headers });
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ caption: "Vibe.uz yangiliklari" }) } }],
    }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    const post = await createChannelPost({ topic: "Texnologiya yangiliklari" });
    assert.deepEqual(post, { caption: "Vibe.uz yangiliklari" });
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url.href, "https://api.deepseek.com/chat/completions");
    assert.equal(requests[0].body.model, "deepseek-flash");
    assert.match(requests[0].body.messages[1].content, /Texnologiya yangiliklari/);
    assert.equal(requests[0].headers.Authorization, "Bearer test-deepseek-key");
  } finally {
    globalThis.fetch = savedFetch;
    if (savedKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = savedKey;
  }
});
