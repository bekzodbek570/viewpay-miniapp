import test from "node:test";
import assert from "node:assert/strict";
import { assistantChat } from "../api/ai-provider.js";

test("falls back to DeepSeek when the configured A1 model call fails", async () => {
  const savedFetch = globalThis.fetch;
  const saved = {
    key: process.env.CLAUDE_API_KEY,
    model: process.env.CLAUDE_MODEL_ID,
    deepseekKey: process.env.DEEPSEEK_API_KEY,
  };
  const urls = [];
  process.env.CLAUDE_API_KEY = "test-a1-key";
  process.env.CLAUDE_MODEL_ID = "anthropic/claude-sonnet-test";
  process.env.DEEPSEEK_API_KEY = "test-deepseek-key";
  globalThis.fetch = async (input) => {
    urls.push(String(input));
    if (String(input).startsWith("https://apia1.com")) {
      return new Response(JSON.stringify({ error: { message: "provider unavailable" } }), {
        status: 503,
      });
    }
    return new Response(JSON.stringify({
      choices: [{ message: { content: "Zaxira javob" } }],
    }), { status: 200 });
  };

  try {
    assert.equal(
      await assistantChat({ messages: [{ role: "user", content: "Salom" }] }),
      "Zaxira javob"
    );
    assert.deepEqual(urls, [
      "https://apia1.com/api/v1/chat/completions",
      "https://api.deepseek.com/chat/completions",
    ]);
  } finally {
    globalThis.fetch = savedFetch;
    if (saved.key === undefined) delete process.env.CLAUDE_API_KEY;
    else process.env.CLAUDE_API_KEY = saved.key;
    if (saved.model === undefined) delete process.env.CLAUDE_MODEL_ID;
    else process.env.CLAUDE_MODEL_ID = saved.model;
    if (saved.deepseekKey === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = saved.deepseekKey;
  }
});
