import test from "node:test";
import assert from "node:assert/strict";
import {
  isTelegramStoryPublisherConfigured,
  publishTelegramStory,
} from "../api/telegram-story-publisher.js";

test("Telegram Stories publisher stays disabled without an HTTPS bridge", async () => {
  const savedUrl = process.env.TELEGRAM_STORIES_PUBLISHER_URL;
  const savedToken = process.env.TELEGRAM_STORIES_PUBLISHER_TOKEN;
  delete process.env.TELEGRAM_STORIES_PUBLISHER_URL;
  delete process.env.TELEGRAM_STORIES_PUBLISHER_TOKEN;
  try {
    assert.equal(isTelegramStoryPublisherConfigured(), false);
    await assert.rejects(
      publishTelegramStory({
        mediaUrl: "https://media.example/story.png",
        caption: "Story",
      }),
      /publisher sozlanmagan/
    );
    process.env.TELEGRAM_STORIES_PUBLISHER_URL = "http://publisher.example";
    process.env.TELEGRAM_STORIES_PUBLISHER_TOKEN = "test-token";
    assert.equal(isTelegramStoryPublisherConfigured(), false);
  } finally {
    if (savedUrl === undefined) delete process.env.TELEGRAM_STORIES_PUBLISHER_URL;
    else process.env.TELEGRAM_STORIES_PUBLISHER_URL = savedUrl;
    if (savedToken === undefined) delete process.env.TELEGRAM_STORIES_PUBLISHER_TOKEN;
    else process.env.TELEGRAM_STORIES_PUBLISHER_TOKEN = savedToken;
  }
});

test("Telegram Stories adapter forwards to the configured HTTPS bridge", async () => {
  const savedUrl = process.env.TELEGRAM_STORIES_PUBLISHER_URL;
  const savedToken = process.env.TELEGRAM_STORIES_PUBLISHER_TOKEN;
  const savedFetch = globalThis.fetch;
  let request;
  process.env.TELEGRAM_STORIES_PUBLISHER_URL = "https://publisher.example/story";
  process.env.TELEGRAM_STORIES_PUBLISHER_TOKEN = "test-token";
  globalThis.fetch = async (input, options) => {
    request = { input: String(input), options };
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  try {
    await publishTelegramStory({
      mediaUrl: "https://media.example/story.png",
      caption: "Sinov Story",
    });
    assert.equal(request.input, "https://publisher.example/story");
    assert.equal(request.options.headers.Authorization, "Bearer test-token");
    assert.deepEqual(JSON.parse(request.options.body), {
      chat_id: "@Vibe_uz9",
      media_url: "https://media.example/story.png",
      caption: "Sinov Story",
    });
  } finally {
    globalThis.fetch = savedFetch;
    if (savedUrl === undefined) delete process.env.TELEGRAM_STORIES_PUBLISHER_URL;
    else process.env.TELEGRAM_STORIES_PUBLISHER_URL = savedUrl;
    if (savedToken === undefined) delete process.env.TELEGRAM_STORIES_PUBLISHER_TOKEN;
    else process.env.TELEGRAM_STORIES_PUBLISHER_TOKEN = savedToken;
  }
});
