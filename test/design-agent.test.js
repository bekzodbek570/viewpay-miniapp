import test from "node:test";
import assert from "node:assert/strict";
import {
  addDesignCss,
  createOrUpdateDesignDraft,
  sanitizeDesignCss,
} from "../api/design-agent.js";

test("accepts ordinary visual CSS", () => {
  assert.equal(
    sanitizeDesignCss("body { color: #fff; background: #111; }"),
    "body { color: #fff; background: #111; }"
  );
  assert.match(
    sanitizeDesignCss("@media (max-width: 600px) { body { padding: 8px; } }"),
    /@media/
  );
});

test("rejects CSS that could load or inject active content", () => {
  for (const css of [
    "body { background: url(https://example.com/a); }",
    "@import 'https://example.com/a.css';",
    "</style><script>alert(1)</script>",
    "body { background: j\\61vascript:alert(1); }",
  ]) {
    assert.throws(() => sanitizeDesignCss(css));
  }
});

test("adds and replaces a single preview style block", () => {
  const first = addDesignCss("<html><head></head><body></body></html>", "body { color: white; }");
  assert.match(first, /<style id="copilot-design-preview">/);

  const second = addDesignCss(first, "body { color: black; }");
  assert.equal((second.match(/copilot-design-preview/g) || []).length, 1);
  assert.match(second, /body \{ color: black; \}/);
  assert.doesNotMatch(second, /color: white/);
});

test("creates a GitHub preview draft without publishing to the base branch", async () => {
  const savedFetch = globalThis.fetch;
  const savedEnv = {
    GITHUB_TOKEN: process.env.GITHUB_TOKEN,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    APP_URL: process.env.APP_URL,
  };
  const baseHtml = "<html><head><style>body { color: black; }</style></head><body></body></html>";
  const requestedUrls = [];

  process.env.GITHUB_TOKEN = "test-github-token";
  process.env.OPENAI_API_KEY = "test-openai-key";
  process.env.APP_URL = "https://preview.example";
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(String(input));
    requestedUrls.push({ url, method: options.method || "GET" });
    let result = {};
    if (url.hostname === "api.openai.com") {
      const requestBody = JSON.parse(options.body);
      const prompt = requestBody.messages.at(-1).content;
      const content = prompt.includes("Classify the admin's latest message")
        ? { kind: "design", answer: "Dizayn so‘rovi aniqlandi", paths: [] }
        : { css: "body { color: white; }" };
      result = { choices: [{ message: { content: JSON.stringify(content) } }] };
    } else if (url.pathname.endsWith("/pulls") && !options.method) {
      result = [];
    } else if (url.pathname.endsWith("/contents/index.html")) {
      result = { encoding: "base64", content: Buffer.from(baseHtml).toString("base64"), sha: "file-sha" };
    } else if (url.pathname.endsWith("/git/ref/heads/main")) {
      result = { object: { sha: "base-sha" } };
    } else if (url.pathname.endsWith("/pulls") && options.method === "POST") {
      result = { number: 42, html_url: "https://github.com/bekzodbek570/viewpay-miniapp/pull/42" };
    }
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    const draft = await createOrUpdateDesignDraft({
      adminId: "8728511614",
      request: "Make the app brighter",
    });
    assert.equal(draft.number, 42);
    assert.match(draft.previewUrl, /design-preview\/42/);
    assert.ok(requestedUrls.some(({ url, method }) =>
      url.pathname.endsWith("/git/refs") && method === "POST"
    ));
    assert.ok(requestedUrls.some(({ url, method }) =>
      url.pathname.endsWith("/contents/index.html") && method === "PUT"
    ));
    assert.ok(requestedUrls.some(({ url, method }) =>
      url.pathname.endsWith("/pulls") && method === "POST"
    ));
  } finally {
    globalThis.fetch = savedFetch;
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("creates a constrained code-change PR for admin approval", async () => {
  const savedFetch = globalThis.fetch;
  const savedEnv = {
    GITHUB_TOKEN: process.env.GITHUB_TOKEN,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  };
  const source = "export default function handler(req, res) { return res.json({ ok: true }); }\n";
  const requestedUrls = [];

  process.env.GITHUB_TOKEN = "test-github-token";
  process.env.OPENAI_API_KEY = "test-openai-key";
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(String(input));
    requestedUrls.push({ url, method: options.method || "GET" });
    let result = {};
    if (url.hostname === "api.openai.com") {
      const prompt = JSON.parse(options.body).messages.at(-1).content;
      const content = prompt.includes("Classify the admin's latest message")
        ? {
            kind: "code",
            answer: "Health tekshiruvi qo‘shiladi.",
            paths: ["api/ai.js"],
          }
        : {
            changes: [{
              path: "api/ai.js",
              edits: [{
                find: "return res.json({ ok: true });",
                replace: "return res.json({ ok: true, status: 'ready' });",
              }],
            }],
          };
      result = { choices: [{ message: { content: JSON.stringify(content) } }] };
    } else if (url.pathname.endsWith("/pulls") && !options.method) {
      result = [];
    } else if (url.pathname.endsWith("/contents/api/ai.js")) {
      result = {
        encoding: "base64",
        content: Buffer.from(source).toString("base64"),
        sha: "file-sha",
      };
    } else if (url.pathname.endsWith("/git/ref/heads/main")) {
      result = { object: { sha: "base-sha" } };
    } else if (url.pathname.endsWith("/pulls") && options.method === "POST") {
      result = {
        number: 43,
        html_url: "https://github.com/bekzodbek570/viewpay-miniapp/pull/43",
      };
    }
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  try {
    const draft = await createOrUpdateDesignDraft({
      adminId: "8728511614",
      request: "Add a health status to the API",
    });
    assert.equal(draft.kind, "code");
    assert.equal(draft.number, 43);
    assert.deepEqual(draft.files, ["api/ai.js"]);
    assert.ok(requestedUrls.some(({ url, method }) =>
      url.pathname.endsWith("/contents/api/ai.js") && method === "PUT"
    ));
    assert.ok(requestedUrls.some(({ url, method }) =>
      url.pathname.endsWith("/pulls") && method === "POST"
    ));
  } finally {
    globalThis.fetch = savedFetch;
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
