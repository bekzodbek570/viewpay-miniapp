import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import aiHandler from "../api/ai.js";
import aiChatHandler from "../api/ai-chat.js";

const BOT_TOKEN = "endpoint-test-bot-token";

let testAccount=12344;
function initData(id=++testAccount) {
  const params = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000)),
    user: JSON.stringify({ id, first_name: "Test" }),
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

const testModels = ["gpt-6-luna:free", "deepseek-flash-latest:free", "deepseek-v4.1-flash-1017"];
function withExperiential(t, fetcher, getCatalog = () => testModels) {
  const keys = ["TELEGRAM_BOT_TOKEN", "EXPERIENTIAL_API_KEY", "EXPLABS_API_KEY"];
  const saved = new Map(keys.map(key => [key, process.env[key]]));
  const oldFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = oldFetch;
    for (const [name, value] of saved) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  process.env.TELEGRAM_BOT_TOKEN = BOT_TOKEN;
  process.env.EXPERIENTIAL_API_KEY = "local-experiential-test-" + crypto.randomUUID();
  delete process.env.EXPLABS_API_KEY;
  globalThis.fetch = async (url, opts) => {
    if (url !== "https://api.experientiallabs.ai/v1/models") return fetcher(url, opts);
    const ids = await getCatalog(opts);
    return new Response(JSON.stringify({ data: ids.map(id => ({ id })) }));
  };
  return async (params = {}, method = "POST") => {
    const res = response();
    await aiChatHandler({
      method,
      body: { initData: initData(), message: "Salom", provider: "gpt", ...params },
    }, res);
    return res;
  };
}

test("the legacy Telegram deployment uses only the main chat route for its list and authenticated messages", async t => {
  const savedFetch = globalThis.fetch;
  const env = {
    RAILWAY_PUBLIC_DOMAIN: "viewpay-miniapp-production-5c19f623.up.railway.app",
    TELEGRAM_BOT_TOKEN: BOT_TOKEN,
    EXPERIENTIAL_API_KEY: "",
    EXPLABS_API_KEY: "",
    DEEPSEEK_API_KEY: "",
  };
  for (const [key, value] of Object.entries(env)) {
    const old = process.env[key];
    t.after(() => { if (old === undefined) delete process.env[key]; else process.env[key] = old; });
    process.env[key] = value;
  }
  t.after(() => { globalThis.fetch = savedFetch; });
  const calls = [];
  globalThis.fetch = async (url, opts) => {
    calls.push({ url, opts });
    return opts.method === "GET"
      ? Response.json({ experiential: ["gpt", "flash", "other"], extra: "ignore" })
      : Response.json({ reply: "Tayyor", extra: "ignore" });
  };
  async function request(method, body) {
    const res = response();
    await aiChatHandler({ method, body, headers: { authorization: "ignore", host: "invalid" } }, res);
    return res;
  }
  const menu = await request("GET");
  assert.deepEqual(menu.body, { experiential: ["gpt", "flash"] });
  assert.equal(menu.headers["Cache-Control"], "no-store");
  assert.equal((await request("POST", { initData: "invalid" })).code, 401);
  const signed = initData();
  assert.equal((await request("POST", { initData: signed, message: "x", provider: "claude" })).code, 400);
  assert.equal(calls.length, 1);
  for (const provider of ["deepseek", "gpt", "flash"]) {
    const res = await request("POST", { initData: signed, message: "Salom", provider, url: "ignore", model: "ignore" });
    assert.deepEqual(res.body, { reply: "Tayyor" });
    const { opts } = calls.at(-1);
    assert.deepEqual(JSON.parse(opts.body), { provider, initData: signed, message: "Salom", history: [] });
    assert.deepEqual(opts.headers, { "Content-Type": "application/json" });
  }
  for (const { url, opts } of calls) {
    assert.equal(url, "https://viewpay-production.up.railway.app/api/ai-chat");
    assert.equal(opts.redirect, "error");
  }
  globalThis.fetch = async () => Response.json({ error: "Limit tugadi" }, { status: 429 });
  assert.equal((await request("POST", { initData: signed, message: "x", provider: "flash" })).code, 429);
  globalThis.fetch = async () => { throw new Error("sensitive upstream message"); };
  const failed = await request("GET");
  assert.equal(failed.code, 502);
  assert.doesNotMatch(failed.body.error, /sensitive/);
  process.env.RAILWAY_PUBLIC_DOMAIN = "viewpay-production.up.railway.app";
  assert.deepEqual((await request("GET")).body, { experiential: [] });
});

test("the provider list reports only configured free models and never discloses a key", async t => {
  let calls = 0;
  let lookups = 0;
  const chat = withExperiential(t, async () => { calls++; }, opts => {
    lookups++;
    assert.equal(opts.headers.Authorization, "Bearer " + (process.env.EXPERIENTIAL_API_KEY.trim() || process.env.EXPLABS_API_KEY));
    return testModels;
  });
  const list = await chat({}, "GET");
  assert.deepEqual(list.body, { experiential: ["gpt", "flash"] });
  assert.equal(list.headers["Cache-Control"], "no-store");
  process.env.EXPERIENTIAL_API_KEY = "  ";
  assert.deepEqual((await chat({}, "GET")).body, { experiential: [] });
  assert.equal((await chat()).code, 503);
  assert.equal(lookups, 1);
  process.env.EXPLABS_API_KEY = "local-alias-key";
  assert.deepEqual((await chat({}, "GET")).body, list.body);
  assert.equal(lookups, 2);
  assert.equal(calls, 0);
});

test("Experiential uses only free routes, keeps history, and forwards no Telegram credentials", async t => {
  const requests = [];
  const chat = withExperiential(t, async (url, opts) => {
    requests.push({ url, opts, body: JSON.parse(opts.body) });
    return new Response(JSON.stringify({ choices: [{ message: { content: " Salom! " } }] }));
  });
  const history = [{ role: "user", content: "Ismim Ali", ignore: "private" }];
  const gpt = await chat({ model: "expensive", history });
  assert.deepEqual(gpt.body, { reply: "Salom!" });
  const image = "data:image/png;base64,aW1hZ2U=";
  const flash = await chat({ provider: "flash", attachment: { kind: "image", data: image } });
  assert.deepEqual(flash.body, { reply: "Salom!" });
  assert.equal(requests.length, 2);
  assert.deepEqual(requests.map(r => r.body.model), ["gpt-6-luna:free", "deepseek-flash-latest:free"]);
  assert.deepEqual(requests[0].body.messages, [
    { role: "user", content: "Ismim Ali" }, { role: "user", content: "Salom" },
  ]);
  assert.equal(requests[1].body.messages[0].content[1].image_url.url, image);
  for (const { url, opts } of requests) {
    assert.equal(url, "https://api.experientiallabs.ai/v1/chat/completions");
    assert.equal(opts.headers.Authorization, "Bearer " + process.env.EXPERIENTIAL_API_KEY);
    assert.equal(opts.redirect, "error");
    assert.doesNotMatch(opts.body, /initData|auth_date|local-experiential-test|private/);
  }
});

test("selects only a listed free Flash snapshot and shares concurrent catalog lookups", async t => {
  const calls = [];
  let lookups = 0;
  const chat = withExperiential(t, async (_url, opts) => {
    calls.push(JSON.parse(opts.body).model);
    return new Response(JSON.stringify({ choices: [{ message: { content: "Salom" } }] }));
  }, () => {
    lookups++;
    return ["gpt-6-luna", "deepseek-flash-latest", "unknown:free", "deepseek-v4.1-flash-1214:free"];
  });
  const [menu, flash] = await Promise.all([chat({}, "GET"), chat({ provider: "flash" })]);
  assert.deepEqual(menu.body.experiential, ["flash"]);
  assert.equal(flash.code, 200);
  assert.equal((await chat({ provider: "gpt" })).code, 503);
  assert.equal(lookups, 1);
  assert.deepEqual(calls, ["deepseek-v4.1-flash-1214:free"]);
});

test("a catalog error never authorizes a paid route or exposes the upstream message", async t => {
  let calls = 0;
  const chat = withExperiential(t, async () => { calls++; }, () => {
    throw new Error("local-experiential-test");
  });
  for (const method of ["GET", "POST"]) {
    const res = await chat({}, method);
    assert.equal(res.code, 502);
    assert.doesNotMatch(JSON.stringify(res.body), /local-experiential-test/);
  }
  assert.equal(calls, 0);
});

test("invalid Telegram data, arbitrary providers and gateway audio cannot trigger an upstream call", async t => {
  let calls = 0;
  const chat = withExperiential(t, async () => { calls++; }, () => { calls++; return []; });
  assert.equal((await chat({ initData: "invalid" })).code, 401);
  assert.equal((await chat({ provider: "constructor" })).code, 400);
  assert.equal((await chat({ provider: "claude" })).code, 400);
  assert.equal((await chat({ provider: "gpt-6-luna" })).code, 400);
  assert.equal((await chat({ attachment: { kind: "audio", data: "data:audio/ogg;base64,YQ==" } })).code, 400);
  assert.equal(calls, 0);
});

test("Experiential quota, verification, key and transport errors stop without paid fallback or leaking credentials", async t => {
  const failures = [
    [429, "free_limit_reached", 429, /Bepul limit/],
    [403, "free_tier_requires_payment", 503, /kartani tasdiqlash/],
    [403, "model_not_granted", 503, /bepul kirish/],
    [401, "invalid_api_key", 503, /kalitini/],
    [0, "offline", 502, /javob bermadi/],
    [200, "empty", 502, /javob bermadi/],
  ];
  let calls = 0;
  const chat = withExperiential(t, async () => {
    const [status, code] = failures[calls++];
    if (!status) throw new Error("local-experiential-test");
    if (status === 200) return new Response("{}");
    return new Response(JSON.stringify({ error: { code, message: "local-experiential-test" } }), { status });
  });
  for (const [, , expected, message] of failures) {
    const result = await chat();
    assert.equal(result.code, expected);
    assert.match(result.body.error, message);
    assert.doesNotMatch(JSON.stringify(result.body), /local-experiential-test/);
  }
  assert.equal(calls, failures.length);
});

test('AI repeated requests from the same verified account are stopped before provider calls',async t=>{
  const savedFetch=globalThis.fetch, savedToken=process.env.TELEGRAM_BOT_TOKEN, savedKey=process.env.DEEPSEEK_API_KEY;
  t.after(()=>{globalThis.fetch=savedFetch;for(const [k,v] of [['TELEGRAM_BOT_TOKEN',savedToken],['DEEPSEEK_API_KEY',savedKey]])if(v===undefined)delete process.env[k];else process.env[k]=v;});
  process.env.TELEGRAM_BOT_TOKEN=BOT_TOKEN;process.env.DEEPSEEK_API_KEY='test-limit-key';
  let count=0;globalThis.fetch=async()=>{ count++;return Response.json({choices:[{message:{content:'ok'}}]}); };
  const id=90000001;
  for(let i=0;i<16;i++){
    const res=response();
    await aiHandler({method:'POST',body:{initData:initData(id),messages:[{role:'user',content:'test'}]}},res);
    assert.equal(res.code,i===15?429:200);
  }
  assert.equal(count,15);
  const other=response();
  await aiHandler({method:'POST',body:{initData:initData(id+1),messages:[{role:'user',content:'test'}]}},other);
  assert.equal(other.code,200);assert.equal(count,16);
});
