import test from "node:test";
import assert from "node:assert/strict";
import { a1ClaudeChat, a1GenerateImage } from "../api/a1.js";

test("A1 Claude uses its documented gateway and configured model id", async () => {
  const savedFetch = globalThis.fetch;
  const savedKey = process.env.CLAUDE_API_KEY;
  const savedModel = process.env.CLAUDE_MODEL_ID;
  let request;
  process.env.CLAUDE_API_KEY = "test-a1-key";
  process.env.CLAUDE_MODEL_ID = "catalog/claude-sonnet";
  globalThis.fetch = async (input, options) => {
    request = { input: String(input), options };
    return new Response(JSON.stringify({
      choices: [{ message: { content: "Salom" } }],
    }), { status: 200 });
  };

  try {
    const output = await a1ClaudeChat({
      messages: [{ role: "user", content: "Salom" }],
      maxTokens: 300,
    });
    assert.equal(output, "Salom");
    assert.equal(request.input, "https://apia1.com/api/v1/chat/completions");
    assert.equal(request.options.headers.Authorization, "Bearer test-a1-key");
    assert.equal(JSON.parse(request.options.body).model, "catalog/claude-sonnet");
  } finally {
    globalThis.fetch = savedFetch;
    if (savedKey === undefined) delete process.env.CLAUDE_API_KEY;
    else process.env.CLAUDE_API_KEY = savedKey;
    if (savedModel === undefined) delete process.env.CLAUDE_MODEL_ID;
    else process.env.CLAUDE_MODEL_ID = savedModel;
  }
});

test("A1 does not guess the Claude model identifier", async () => {
  const savedKey = process.env.CLAUDE_API_KEY;
  const savedModel = process.env.CLAUDE_MODEL_ID;
  process.env.CLAUDE_API_KEY = "test-a1-key";
  delete process.env.CLAUDE_MODEL_ID;
  try {
    await assert.rejects(
      a1ClaudeChat({ messages: [{ role: "user", content: "Salom" }] }),
      /CLAUDE_MODEL_ID/
    );
  } finally {
    if (savedKey === undefined) delete process.env.CLAUDE_API_KEY;
    else process.env.CLAUDE_API_KEY = savedKey;
    if (savedModel === undefined) delete process.env.CLAUDE_MODEL_ID;
    else process.env.CLAUDE_MODEL_ID = savedModel;
  }
});

test("A1 image generation uses the configured model and vertical aspect ratio", async () => {
  const savedFetch = globalThis.fetch;
  const savedKey = process.env.CLAUDE_API_KEY;
  const savedModel = process.env.A1_IMAGE_MODEL_ID;
  let request;
  process.env.CLAUDE_API_KEY = "test-a1-key";
  process.env.A1_IMAGE_MODEL_ID = "catalog/image-model";
  globalThis.fetch = async (input, options) => {
    request = { input: String(input), body: JSON.parse(options.body) };
    return new Response(JSON.stringify({
      status: "completed",
      output: { image_url: "https://media.example/story.png" },
    }), { status: 200 });
  };

  try {
    assert.equal(
      await a1GenerateImage({ prompt: "Vibe.uz uchun zamonaviy tasvir" }),
      "https://media.example/story.png"
    );
    assert.equal(request.input, "https://apia1.com/api/v1/media");
    assert.equal(request.body.model, "catalog/image-model");
    assert.equal(request.body.input.aspect_ratio, "9:16");
  } finally {
    globalThis.fetch = savedFetch;
    if (savedKey === undefined) delete process.env.CLAUDE_API_KEY;
    else process.env.CLAUDE_API_KEY = savedKey;
    if (savedModel === undefined) delete process.env.A1_IMAGE_MODEL_ID;
    else process.env.A1_IMAGE_MODEL_ID = savedModel;
  }
});
