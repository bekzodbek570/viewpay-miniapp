import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  addDesignCss,
  createOrUpdateDesignDraft,
  mergeCodeDraft,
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
    DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY,
    APP_URL: process.env.APP_URL,
  };
  const baseHtml = "<html><head><style>body { color: black; }</style></head><body></body></html>";
  const requestedUrls = [];

  process.env.GITHUB_TOKEN = "test-github-token";
  process.env.DEEPSEEK_API_KEY = "test-deepseek-key";
  process.env.APP_URL = "https://preview.example";
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(String(input));
    requestedUrls.push({ url, method: options.method || "GET" });
    let result = {};
    if (url.hostname === "api.deepseek.com") {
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
    DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY,
  };
  const source = "export default function handler(req, res) { return res.json({ ok: true }); }\n";
  const requestedUrls = [];

  process.env.GITHUB_TOKEN = "test-github-token";
  process.env.DEEPSEEK_API_KEY = "test-deepseek-key";
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(String(input));
    requestedUrls.push({ url, method: options.method || "GET" });
    let result = {};
    if (url.hostname === "api.deepseek.com") {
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

async function withCodeProposal(proposal, run, sources = {
  "api/ai.js": "const label = 'old';\n",
  "api/online.js": "const status = 'online';\n",
}) {
  const savedFetch = globalThis.fetch;
  const savedEnv = {
    GITHUB_TOKEN: process.env.GITHUB_TOKEN,
    DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY,
  };
  const writes = [];
  process.env.GITHUB_TOKEN = "test-github-token";
  process.env.DEEPSEEK_API_KEY = "test-deepseek-key";
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(String(input));
    const method = options.method || "GET";
    let result = {};
    if (url.hostname === "api.deepseek.com") {
      const prompt = JSON.parse(options.body).messages.at(-1).content;
      const content = prompt.includes("Classify the admin's latest message")
        ? JSON.stringify({ kind: "code", answer: "Tayyor", paths: Object.keys(sources) })
        : typeof proposal === "string" ? proposal : JSON.stringify(proposal);
      result = { choices: [{ message: { content } }] };
    } else {
      if (method !== "GET") writes.push({ path: url.pathname, method, body: JSON.parse(options.body) });
      const sourcePath = Object.keys(sources).find((path) => url.pathname.endsWith(`/contents/${path}`));
      if (sourcePath) {
        result = { encoding: "base64", content: Buffer.from(sources[sourcePath]).toString("base64"), sha: "sha" };
      } else if (url.pathname.endsWith("/git/ref/heads/main")) {
        result = { object: { sha: "base-sha" } };
      } else if (url.pathname.endsWith("/pulls") && method === "POST") {
        result = { number: 123, html_url: "https://github.com/example/example/pull/123" };
      }
    }
    return new Response(JSON.stringify(result), { status: 200 });
  };
  try {
    await run(() => createOrUpdateDesignDraft({
      adminId: "8728511614",
      request: "Update the label",
    }), writes);
  } finally {
    globalThis.fetch = savedFetch;
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("accepts a change to only one of several selected files", async () => {
  await withCodeProposal({
    changes: [{ path: "api/ai.js", edits: [{ find: "'old'", replace: "'new'" }] }],
  }, async (create, writes) => {
    const draft = await create();
    assert.deepEqual(draft.files, ["api/ai.js"]);
    const fileWrites = writes.filter(({ method }) => method === "PUT");
    assert.equal(fileWrites.length, 1);
    assert.match(fileWrites[0].path, /\/contents\/api\/ai\.js$/);
    assert.equal(Buffer.from(fileWrites[0].body.content, "base64").toString(), "const label = 'new';\n");
  });
});

test("rejects malformed or unsafe proposals before creating a branch", async () => {
  const valid = { path: "api/ai.js", edits: [{ find: "'old'", replace: "'new'" }] };
  const invalid = [
    "not-json",
    null,
    [],
    {},
    { changes: [] },
    { changes: [null] },
    { changes: [{ ...valid, path: "api/ai-chat.js" }] },
    { changes: [valid, valid] },
    { changes: [{ ...valid, edits: [null] }] },
    { changes: [{ ...valid, edits: [{ find: "'missing'", replace: "x" }] }] },
    { changes: [{ ...valid, edits: [{ find: "'old'", replace: "'old'" }] }] },
  ];
  for (const proposal of invalid) {
    await withCodeProposal(proposal, async (create, writes) => {
      await assert.rejects(create(), (error) => {
        assert.ok(error instanceof Error);
        assert.doesNotMatch(error.message, /Cannot read|is not iterable|TypeError/);
        return true;
      });
      assert.deepEqual(writes, []);
    });
  }
});

test("rejects overlapping occurrences of a patch find string", async () => {
  await withCodeProposal({
    changes: [{ path: "api/ai.js", edits: [{ find: "aa", replace: "b" }] }],
  }, async (create, writes) => {
    await assert.rejects(create(), /patch mos kelmadi yoki bir nechta/);
    assert.deepEqual(writes, []);
  }, { "api/ai.js": "aaa" });
});

test("supports a large Mini App source file in a code-change PR", async () => {
  const savedFetch = globalThis.fetch;
  const savedEnv = {
    GITHUB_TOKEN: process.env.GITHUB_TOKEN,
    DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY,
  };
  const source = `<!doctype html>\n${"<!-- layout -->\n".repeat(2200)}<p>Original label</p>\n`;
  const requestedUrls = [];

  process.env.GITHUB_TOKEN = "test-github-token";
  process.env.DEEPSEEK_API_KEY = "test-deepseek-key";
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(String(input));
    requestedUrls.push({ url, method: options.method || "GET" });
    let result = {};
    if (url.hostname === "api.deepseek.com") {
      const prompt = JSON.parse(options.body).messages.at(-1).content;
      const content = prompt.includes("Classify the admin's latest message")
        ? {
            kind: "code",
            answer: "Mini App matni yangilanadi.",
            paths: ["index.html"],
          }
        : {
            changes: [{
              path: "index.html",
              edits: [{
                find: "<p>Original label</p>",
                replace: "<p>Updated label</p>",
              }],
            }],
          };
      result = { choices: [{ message: { content: JSON.stringify(content) } }] };
    } else if (url.pathname.endsWith("/pulls") && !options.method) {
      result = [];
    } else if (url.pathname.endsWith("/contents/index.html")) {
      result = {
        encoding: "base64",
        content: Buffer.from(source).toString("base64"),
        sha: "html-sha",
      };
    } else if (url.pathname.endsWith("/git/ref/heads/main")) {
      result = { object: { sha: "base-sha" } };
    } else if (url.pathname.endsWith("/pulls") && options.method === "POST") {
      result = {
        number: 44,
        html_url: "https://github.com/bekzodbek570/viewpay-miniapp/pull/44",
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
      request: "Update the Mini App label",
    });
    assert.equal(draft.kind, "code");
    assert.deepEqual(draft.files, ["index.html"]);
    assert.ok(requestedUrls.some(({ url, method }) =>
      url.pathname.endsWith("/contents/index.html") && method === "PUT"
    ));
  } finally {
    globalThis.fetch = savedFetch;
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("refuses to merge an AI code PR unless the validation check passed", async () => {
  const savedFetch = globalThis.fetch;
  const savedToken = process.env.GITHUB_TOKEN;
  const requests = [];
  let checkConclusion = "failure";
  process.env.GITHUB_TOKEN = "test-github-token";
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(String(input));
    requests.push({ url, method: options.method || "GET" });
    let result;
    if (url.pathname.endsWith("/pulls/45/merge")) {
      result = { merged: true };
    } else if (url.pathname.endsWith("/pulls/45")) {
      result = {
          state: "open",
          base: { ref: "main" },
          head: {
            ref: "copilot-code-8728511614-test",
            sha: "test-head-sha",
            repo: { full_name: "bekzodbek570/viewpay-miniapp" },
          },
        };
    } else if (url.pathname.endsWith("/files")) {
      result = [{ filename: "api/ai.js", status: "modified" }];
    } else {
      result = {
        check_runs: [{
          name: "validate",
          status: "completed",
          conclusion: checkConclusion,
          app: { slug: "github-actions" },
        }],
      };
    }
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });

  };

  try {
    await assert.rejects(mergeCodeDraft(45), /validation tekshiruvi muvaffaqiyatli/);
    assert.ok(!requests.some(({ url, method }) =>
      url.pathname.endsWith("/pulls/45/merge") && method === "PUT"
    ));
    checkConclusion = "success";
    await mergeCodeDraft(45);
    assert.ok(requests.some(({ url, method }) =>
      url.pathname.endsWith("/pulls/45/merge") && method === "PUT"
    ));
  } finally {
    globalThis.fetch = savedFetch;
    if (savedToken === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = savedToken;
  }
});

test("blocks AI auto-merge of DeepSeek credentials and Telegram authentication helpers", async () => {
  const savedFetch = globalThis.fetch;
  const savedToken = process.env.GITHUB_TOKEN;
  let filename;
  let merged = false;
  process.env.GITHUB_TOKEN = "test-github-token";
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/merge")) merged = true;
    const data = url.pathname.endsWith("/files")
      ? [{ filename, status: "modified" }]
      : {
          state: "open",
          base: { ref: "main" },
          head: {
            ref: "copilot-code-8728511614-test",
            sha: "test-head-sha",
            repo: { full_name: "bekzodbek570/viewpay-miniapp" },
          },
        };
    return new Response(JSON.stringify(data), { status: 200 });
  };
  try {
    for (filename of ["api/deepseek.js", "api/telegram-auth.js"]) {
      await assert.rejects(mergeCodeDraft(45), /ruxsat etilmagan fayl/);
    }
    assert.equal(merged, false);
    const workflow = await readFile(new URL("../.github/workflows/ai-assistant-auto-merge.yml", import.meta.url), "utf8");
    const match = workflow.match(/const codePath = \/(.+)\/i;/);
    assert.ok(match, "auto-merge workflow allowlist not found");
    const allowlist = new RegExp(match[1], "i");
    assert.equal(allowlist.test("api/ai.js"), true);
    assert.equal(allowlist.test("api/deepseek.js"), false);
    assert.equal(allowlist.test("api/telegram-auth.js"), false);
  } finally {
    globalThis.fetch = savedFetch;
    if (savedToken === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = savedToken;
  }
});
