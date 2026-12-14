import test from "node:test";
import assert from "node:assert/strict";
import { createChannelPost, parsePost } from "../api/channel-agent.js";

test("parses a short Uzbek channel post and image prompt", () => {
  assert.deepEqual(
    parsePost(JSON.stringify({
      caption: "Vibe.uz yangiliklari",
      image_prompt: "Vertical editorial illustration",
    })),
    {
      caption: "Vibe.uz yangiliklari",
      imagePrompt: "Vertical editorial illustration",
    }
  );
});

test("rejects incomplete or oversized channel post output", () => {
  assert.throws(() => parsePost('{"caption":"Yangilik"}'), /matn yoki rasm tavsifi/);
  assert.throws(
    () => parsePost(JSON.stringify({
      caption: "x".repeat(1025),
      image_prompt: "Vertical image",
    })),
    /caption limitidan oshdi/
  );
});

test("generates a vertical image and caption from the configured OpenAI models", async () => {
  const savedFetch = globalThis.fetch;
  const savedEnv = {
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    OPENAI_IMAGE_MODEL: process.env.OPENAI_IMAGE_MODEL,
  };
  const requests = [];
  process.env.OPENAI_API_KEY = "test-openai-key";
  process.env.OPENAI_IMAGE_MODEL = "test-image-model";
  globalThis.fetch = async (input, options) => {
    const url = new URL(String(input));
    requests.push({ url, body: JSON.parse(options.body) });
    const result = url.pathname.endsWith("/chat/completions")
      ? {
          choices: [{
            message: {
              content: JSON.stringify({
                caption: "Vibe.uz yangiliklari",
                image_prompt: "Editorial portrait illustration",
              }),
            },
          }],
        }
      : { data: [{ b64_json: Buffer.from("image-data").toString("base64") }] };
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    const post = await createChannelPost({ topic: "Texnologiya yangiliklari" });
    assert.equal(post.caption, "Vibe.uz yangiliklari");
    assert.equal(post.image.toString(), "image-data");
    assert.equal(requests[1].body.model, "test-image-model");
    assert.equal(requests[1].body.size, "1024x1536");
    assert.match(requests[0].body.messages[1].content, /Texnologiya yangiliklari/);
  } finally {
    globalThis.fetch = savedFetch;
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
