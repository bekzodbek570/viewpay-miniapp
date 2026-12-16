import test from "node:test";
import assert from "node:assert/strict";
import { parseNewsRss, parseGeneratedContent } from "../api/vibe-publications.js";
import { generateStoryVideo } from "../api/video-generation-provider.js";

test("parses recent RSS article titles and HTTPS source links", () => {
  const articles = parseNewsRss(`
    <rss><channel>
      <item>
        <title>Yangilik &amp; texnologiya</title>
        <link>https://news.example/story?id=1&amp;lang=uz</link>
        <pubDate>Tue, 16 Dec 2026 10:00:00 GMT</pubDate>
        <source>News source</source>
      </item>
      <item><title>Invalid source</title><link>http://news.example/no</link></item>
    </channel></rss>
  `);
  assert.deepEqual(articles, [{
    title: "Yangilik & texnologiya",
    url: "https://news.example/story?id=1&lang=uz",
    publishedAt: "Tue, 16 Dec 2026 10:00:00 GMT",
    source: "News source",
  }]);
});

test("rejects malformed, empty, or oversized generated publication text", () => {
  assert.throws(() => parseGeneratedContent("not JSON"), /o‘qib bo‘lmadi/);
  assert.throws(() => parseGeneratedContent('{"caption":"  "}'), /bo‘sh/);
  assert.throws(
    () => parseGeneratedContent(JSON.stringify({ caption: "x".repeat(3501) })),
    /3500 belgidan uzun/
  );
});

test("video provider adapter receives a vertical-story prompt", async () => {
  let request;
  const result = await generateStoryVideo({
    prompt: "Vibe.uz uchun qisqa video",
    adapter: {
      async generate(options) {
        request = options;
        return "https://media.example/story.mp4";
      },
    },
  });
  assert.equal(result, "https://media.example/story.mp4");
  assert.deepEqual(request, {
    prompt: "Vibe.uz uchun qisqa video",
    aspectRatio: "9:16",
  });
});
