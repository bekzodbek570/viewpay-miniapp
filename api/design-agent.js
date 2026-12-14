import crypto from "crypto";

const OWNER = process.env.GITHUB_OWNER || "bekzodbek570";
const REPO = process.env.GITHUB_REPO || "viewpay-miniapp";
const BASE = process.env.GITHUB_BASE_BRANCH || "main";
const ADMIN_ID = "8728511614";
const DESIGN_STYLE_ID = "copilot-design-preview";
const MAX_CSS_LENGTH = 16000;
const MAX_CODE_FILES = 8;
const MAX_CODE_FILE_SIZE = 500000;
const MAX_CODE_TOTAL_SIZE = 650000;
const CODE_PATH_ALLOWLIST =
  /^(?:server\.js|api\/(?!(?:design-agent|channel-agent|admin|me|withdraw)\.js$)[a-z0-9._-]+\.js|(?:index|admin|reels)\.html|(?:dating-profile|tv|sw)\.js)$/i;

function githubHeaders() {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error("Railway sozlamalarida GITHUB_TOKEN yo‘q.");
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

async function github(path, options = {}) {
  const response = await fetch(`https://api.github.com${path}`, {
    ...options,
    headers: { ...githubHeaders(), ...options.headers },
    signal: AbortSignal.timeout(20000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(result.message || `GitHub API xatosi (${response.status}).`);
  }
  return result;
}

function repoPath(path) {
  return `/repos/${OWNER}/${REPO}${path}`;
}

function decodeContent(file) {
  if (file.encoding !== "base64" || typeof file.content !== "string") {
    throw new Error("GitHub fayl tarkibini o‘qib bo‘lmadi.");
  }
  return Buffer.from(file.content, "base64").toString("utf8");
}

function encodeContent(content) {
  return Buffer.from(content, "utf8").toString("base64");
}

export function sanitizeDesignCss(value) {
  let css = String(value || "").trim();
  css = css.replace(/^```(?:css)?\s*/i, "").replace(/\s*```$/, "").trim();
  if (css.length < 8 || css.length > MAX_CSS_LENGTH) {
    throw new Error("AI taklif qilgan CSS bo‘sh yoki juda katta.");
  }
  if (
    /[<>\\]/.test(css) ||
    /\b(?:url|expression|behavior|javascript)\s*\(/i.test(css) ||
    /-moz-binding/i.test(css)
  ) {
    throw new Error("AI taklifida ruxsat etilmagan CSS bor; xavfsizlik uchun o‘zgarish bekor qilindi.");
  }
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "").trim();
  const withoutMedia = withoutComments.replace(
    /@media\s+[^{]+\{(?:[^{}]*\{[^{}]*\}\s*)+\}/gi,
    ""
  );
  const invalidRemainder = withoutMedia.replace(/[^{}]*\{[^{}]*\}/g, "").trim();
  if (invalidRemainder) {
    throw new Error("AI yaroqli CSS qoidalarini qaytarmadi.");
  }
  return css;
}

export function addDesignCss(html, css) {
  const safeCss = sanitizeDesignCss(css);
  const styleTag = `<style id="${DESIGN_STYLE_ID}">\n${safeCss}\n</style>`;
  const existing = new RegExp(`<style id="${DESIGN_STYLE_ID}">[\\s\\S]*?<\\/style>`);
  if (existing.test(html)) return html.replace(existing, styleTag);
  if (!html.includes("</head>")) throw new Error("index.html ichida </head> topilmadi.");
  return html.replace("</head>", `${styleTag}\n</head>`);
}

function validPreviewSignature(number, expires, signature) {
  const token = process.env.GITHUB_TOKEN;
  if (!token || !/^\d+$/.test(String(number)) || !/^\d+$/.test(String(expires))) return false;
  const expiry = Number(expires);
  if (expiry < Math.floor(Date.now() / 1000) || expiry > Math.floor(Date.now() / 1000) + 86400) return false;
  const expected = crypto
    .createHmac("sha256", token)
    .update(`${number}:${expires}`)
    .digest();
  const provided = Buffer.from(String(signature || ""), "hex");
  return provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
}

export function createPreviewUrl(number, appUrl) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error("Railway sozlamalarida GITHUB_TOKEN yo‘q.");
  if (!String(appUrl || "").trim()) {
    throw new Error("Railway sozlamalarida APP_URL yoki RAILWAY_PUBLIC_DOMAIN yo‘q.");
  }
  const expires = String(Math.floor(Date.now() / 1000) + 86400);
  const signature = crypto
    .createHmac("sha256", token)
    .update(`${number}:${expires}`)
    .digest("hex");
  return `${String(appUrl).replace(/\/+$/, "")}/design-preview/${number}?expires=${expires}&sig=${signature}`;
}

async function callJsonModel(prompt, { maxTokens = 7000 } = {}) {
  const openAiKey = process.env.OPENAI_API_KEY;
  let output = "";

  if (openAiKey) {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${openAiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.OPENAI_DESIGN_MODEL || "gpt-4.1-mini",
        messages: [
          {
            role: "system",
            content: "You are a private software assistant. Follow the user's task and always return valid JSON matching the requested schema. Never expose secrets.",
          },
          { role: "user", content: prompt },
        ],
        temperature: 0.4,
        max_tokens: maxTokens,
        response_format: { type: "json_object" },
      }),
      signal: AbortSignal.timeout(60000),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error?.message || `OpenAI API xatosi (${response.status}).`);
    }
    output = data.choices?.[0]?.message?.content || "";
  } else {
    const geminiKey = process.env.GEMINI_API_KEY;
    if (!geminiKey) {
      throw new Error("Railway sozlamalarida OPENAI_API_KEY yo‘q.");
    }
    const endpoint = new URL(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(process.env.GEMINI_MODEL || "gemini-2.5-flash")}:generateContent`
    );
    endpoint.searchParams.set("key", geminiKey);
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: maxTokens,
          responseMimeType: "application/json",
        },
      }),
      signal: AbortSignal.timeout(60000),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error?.message || `Gemini API xatosi (${response.status}).`);
    }
    output = (data.candidates?.[0]?.content?.parts || [])
      .map((part) => part.text || "")
      .join("\n");
  }
  if (!output) throw new Error("AI bo‘sh javob qaytardi.");
  let result;
  try {
    result = JSON.parse(output);
  } catch {
    throw new Error("AI javobini o‘qib bo‘lmadi; qayta urinib ko‘ring.");
  }
  return result;
}

async function getIndex(branch) {
  return github(repoPath(`/contents/index.html?ref=${encodeURIComponent(branch)}`));
}

async function openDraftForAdmin(adminId, kind) {
  const result = await github(
    repoPath(`/pulls?state=open&base=${encodeURIComponent(BASE)}&per_page=100`)
  );
  return result.find((pr) =>
    pr.head?.ref?.startsWith(`copilot-${kind}-${adminId}-`) &&
    pr.head?.repo?.full_name === `${OWNER}/${REPO}`
  ) || null;
}

function appPublicUrl() {
  return process.env.APP_URL ||
    (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : "");
}

function assertCodePath(path) {
  if (
    typeof path !== "string" ||
    !CODE_PATH_ALLOWLIST.test(path) ||
    path.includes("..") ||
    path.startsWith("/")
  ) {
    throw new Error(`AI so‘ragan faylga o‘zgartirishga ruxsat yo‘q: ${path}`);
  }
}

async function getCodeFile(path, ref) {
  assertCodePath(path);
  return github(repoPath(`/contents/${path}?ref=${encodeURIComponent(ref)}`));
}

function createBranchName(kind, adminId) {
  return `copilot-${kind}-${adminId}-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
}

async function createPullRequest({ kind, adminId, request, changes, existingPr = null }) {
  const branch = existingPr?.head?.ref || createBranchName(kind, adminId);
  if (!existingPr) {
    const ref = await github(repoPath(`/git/ref/heads/${encodeURIComponent(BASE)}`));
    await github(repoPath("/git/refs"), {
      method: "POST",
      body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: ref.object.sha }),
    });
  }

  for (const change of changes) {
    if (kind === "design") {
      if (change.path !== "index.html") throw new Error("Dizayn drafti faqat index.html o‘zgartirishi mumkin.");
    } else {
      assertCodePath(change.path);
    }
    const prior = kind === "design"
      ? await getIndex(branch)
      : await getCodeFile(change.path, branch);
    await github(repoPath(`/contents/${change.path}`), {
      method: "PUT",
      body: JSON.stringify({
        message: `AI ${kind} update: ${String(request).slice(0, 55)}`,
        content: encodeContent(change.content),
        sha: prior.sha,
        branch,
      }),
    });
  }

  const title = `${kind === "design" ? "AI dizayn" : "AI kod"}: ${request.replace(/\s+/g, " ").slice(0, 65)}`;
  const body = [
    `## AI ${kind === "design" ? "dizayn" : "kod"} taklifi`,
    "",
    `Admin so‘rovi: ${request}`,
    "",
    `O‘zgartirilgan fayllar: ${changes.map((change) => `\`${change.path}\``).join(", ")}`,
    "",
    "Production faqat admin Telegram botidagi tasdiqlash tugmasi bosilgandan keyin o‘zgaradi.",
  ].join("\n");
  const pr = existingPr
    ? await github(repoPath(`/pulls/${existingPr.number}`), {
        method: "PATCH",
        body: JSON.stringify({ title, body }),
      })
    : await github(repoPath("/pulls"), {
        method: "POST",
        body: JSON.stringify({ title, body, head: branch, base: BASE, draft: false }),
      });
  return { number: pr.number, url: pr.html_url, branch };
}

function buildPlannerPrompt(request, history, fileManifest) {
  return [
    "You are the private Uzbek-speaking AI project assistant for the ViewPay Telegram bot and Mini App.",
    "Classify the admin's latest message. For normal conversation/questions, return kind=reply and answer naturally in Uzbek.",
    "For visual appearance changes, return kind=design.",
    "For a feature, bug fix, bot behavior, or code change, return kind=code and select only existing relevant files from the provided allowlist. Select at most 8 files, and never select a file not in the list.",
    "Only change this app's code. Do not access personal Telegram chats; you only see messages sent directly to this bot.",
    "Do not suggest changing secrets, permissions, billing, destructive database operations, authentication, payment or withdrawal rules, package manifests, dependencies, deployment infrastructure, protected source files or GitHub workflows. Explain limitations in Uzbek instead.",
    "Return JSON only: {kind:'reply'|'design'|'code', answer:string, paths:string[]}. For reply/design paths must be [].",
    "Available code files:",
    JSON.stringify(fileManifest),
    "Recent conversation:",
    JSON.stringify(history.slice(-8)),
    "Admin's latest message:",
    request,
  ].join("\n\n");
}

async function buildCodeChanges(request, paths, history, files) {
  if (!paths.length || paths.length > MAX_CODE_FILES) {
    throw new Error("AI kod o‘zgarishi uchun ruxsatli fayllarni aniqlamadi.");
  }
  const contents = [];
  let totalChars = 0;
  for (const path of paths) {
    assertCodePath(path);
    const file = await getCodeFile(path, BASE);
    if (file.encoding !== "base64" || typeof file.content !== "string") {
      throw new Error(`Fayl mazmunini o‘qib bo‘lmadi: ${path}`);
    }
    const content = decodeContent(file);
    if (content.length > MAX_CODE_FILE_SIZE) {
      throw new Error(`${path} AI tahriri uchun juda katta.`);
    }
    totalChars += content.length;
    contents.push({ path, content });
  }
  if (totalChars > MAX_CODE_TOTAL_SIZE) {
    throw new Error("Tanlangan fayllar AI tahriri uchun jami juda katta.");
  }

  const result = await callJsonModel([
    "Modify only the supplied existing app source files to implement the admin's requested feature or fix.",
    "Return JSON only: {changes:[{path:string,edits:[{find:string,replace:string}]}]}.",
    "Each find must be a non-empty exact substring occurring exactly once in that file. Keep edits focused; do not replace whole files.",
    "Do not add dependencies, secrets, eval/Function, child processes, shell commands, new external network destinations, or destructive database operations.",
    "Do not alter authentication, authorization, admin IDs, token checks, payment/withdrawal rules, safety checks, or protected files.",
    "Preserve existing behavior and use existing project patterns. Keep each file's edits in order.",
    "Recent conversation:",
    JSON.stringify(history.slice(-8)),
    "Admin request:",
    request,
    "Selected source files:",
    JSON.stringify(contents),
  ].join("\n\n"), { maxTokens: 9000 });
  if (!Array.isArray(result.changes) || result.changes.length !== contents.length) {
    throw new Error("AI kod tahrirlari kutilgan formatda emas.");
  }

  const changed = [];
  for (const source of contents) {
    const proposal = result.changes.find((item) => item.path === source.path);
    if (!proposal || !Array.isArray(proposal.edits) || proposal.edits.length < 1 || proposal.edits.length > 8) {
      throw new Error(`${source.path} uchun AI tahrirlari noto‘g‘ri.`);
    }
    let updated = source.content;
    for (const edit of proposal.edits) {
      if (typeof edit.find !== "string" || !edit.find || typeof edit.replace !== "string") {
        throw new Error(`${source.path} ichidagi AI patch noto‘g‘ri.`);
      }
      const first = updated.indexOf(edit.find);
      if (first < 0 || updated.indexOf(edit.find, first + edit.find.length) >= 0) {
        throw new Error(`${source.path} ichida patch mos kelmadi yoki bir nechta joyga mos tushdi.`);
      }
      updated = updated.slice(0, first) + edit.replace + updated.slice(first + edit.find.length);
    }
    if (updated === source.content || updated.length > MAX_CODE_FILE_SIZE) {
      throw new Error(`${source.path} uchun o‘zgarish bo‘sh yoki juda katta.`);
    }
    changed.push({ path: source.path, content: updated });
  }
  return changed;
}

export async function createOrUpdateDesignDraft({ adminId, request, history = [] }) {
  const text = String(request || "").trim();
  if (!text || text.length > 2000) throw new Error("So‘rov 1–2000 belgi bo‘lishi kerak.");
  if (!/^\d{1,20}$/.test(String(adminId))) throw new Error("Admin ID noto‘g‘ri.");

  const fileManifest = [
    "server.js",
    "api/ai-chat.js",
    "api/ai.js",
    "api/dating.js",
    "api/online.js",
    "api/profile.js",
    "api/report.js",
    "api/stories.js",
    "api/track.js",
    "api/vibe-chat.js",
    "api/webhook.js",
    "api/youtube-cron.js",
    "api/youtube.js",
    "index.html",
    "admin.html",
    "reels.html",
    "dating-profile.js",
    "tv.js",
    "sw.js",
  ];
  const plan = await callJsonModel(buildPlannerPrompt(text, history, fileManifest), { maxTokens: 1200 });
  if (plan.kind === "reply" && typeof plan.answer === "string" && plan.answer.trim()) {
    return { kind: "reply", answer: plan.answer.trim().slice(0, 3000) };
  }
  if (plan.kind !== "design" && plan.kind !== "code") {
    throw new Error("AI so‘rov turini aniqlay olmadi; qayta yozib ko‘ring.");
  }
  const kind = plan.kind;

  if (kind === "code") {
    const paths = [...new Set(plan.paths || [])];
    for (const path of paths) {
      assertCodePath(path);
      if (!fileManifest.includes(path)) {
        throw new Error(`AI so‘ragan fayl mavjud loyiha ro‘yxatida yo‘q: ${path}`);
      }
    }
    const changes = await buildCodeChanges(text, paths, history);
    const pr = await createPullRequest({ kind, adminId, request: text, changes });
    return {
      kind,
      number: pr.number,
      url: pr.url,
      answer: plan.answer || "Kod o‘zgarishi tayyorlandi.",
      summary: text.slice(0, 300),
      files: changes.map((change) => change.path),
    };
  }

  const existingPr = await openDraftForAdmin(adminId, kind);
  const branch = existingPr?.head?.ref || createBranchName(kind, adminId);
  const file = existingPr ? await getIndex(branch) : await getIndex(BASE);
  const html = decodeContent(file);
  const originalCss = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] || "";
  const currentCss = html.match(new RegExp(`<style id="${DESIGN_STYLE_ID}">([\\s\\S]*?)<\\/style>`))?.[1] || "";
  const design = await callJsonModel([
    "Create a polished visual redesign for ViewPay Telegram Mini App.",
    "Return JSON only: {css:string}. Return only safe CSS, no HTML, script, @import, URLs, external assets, or hiding controls.",
    "Preserve functionality, layout interactions, accessibility and mobile responsiveness.",
    "Original stylesheet:", originalCss,
    "Current design draft:", currentCss || "(none)",
    "Admin request:", text,
  ].join("\n\n"));
  const updatedHtml = addDesignCss(html, design.css);
  const pr = await createPullRequest({
    kind,
    adminId,
    request: text,
    changes: [{ path: "index.html", content: updatedHtml }],
    existingPr,
  });
  return {
    kind,
    number: pr.number,
    url: pr.url,
    previewUrl: createPreviewUrl(pr.number, appPublicUrl()),
    answer: design.answer || "Dizayn o‘zgarishi tayyorlandi.",
    summary: text.slice(0, 300),
  };
}

async function getOwnedOpenDraft(number, kind = "design") {
  const pr = await github(repoPath(`/pulls/${number}`));
  if (
    pr.state !== "open" ||
    pr.base?.ref !== BASE ||
    !pr.head?.ref?.startsWith(`copilot-${kind}-${ADMIN_ID}-`) ||
    pr.head?.repo?.full_name !== `${OWNER}/${REPO}`
  ) {
    throw new Error("Bu ochiq AI dizayn drafti topilmadi yoki ruxsat yo‘q.");
  }
  return pr;
}

async function assertDraftOnlyChangesDesign(pr) {
  const files = await github(repoPath(`/pulls/${pr.number}/files?per_page=100`));
  if (files.length !== 1 || files[0].filename !== "index.html") {
    throw new Error("Tasdiqlash bekor qilindi: draft faqat index.html dizaynini o‘zgartirishi kerak.");
  }
  const [baseFile, headFile] = await Promise.all([
    getIndex(BASE),
    getIndex(pr.head.sha),
  ]);
  const stripDesignCss = (html) =>
    html.replace(new RegExp(`<style id="${DESIGN_STYLE_ID}">[\\s\\S]*?<\\/style>`, "g"), "");
  const baseHtml = decodeContent(baseFile);
  const headHtml = decodeContent(headFile);
  if (
    (headHtml.match(new RegExp(`<style id="${DESIGN_STYLE_ID}">`, "g")) || []).length !== 1 ||
    stripDesignCss(baseHtml) !== stripDesignCss(headHtml)
  ) {
    throw new Error("Tasdiqlash bekor qilindi: draftda ruxsat etilmagan kod o‘zgarishi bor.");
  }
  const css = headHtml.match(new RegExp(`<style id="${DESIGN_STYLE_ID}">([\\s\\S]*?)<\\/style>`))?.[1];
  sanitizeDesignCss(css);
}

export async function mergeDesignDraft(number) {
  const pr = await getOwnedOpenDraft(number, "design");
  await assertDraftOnlyChangesDesign(pr);
  await assertPassingAssistantChecks(pr.head.sha);
  const result = await github(repoPath(`/pulls/${number}/merge`), {
    method: "PUT",
    body: JSON.stringify({ merge_method: "squash", sha: pr.head.sha }),
  });
  if (!result.merged) throw new Error(result.message || "Dizayn PR merge qilinmadi.");
  return result;
}

export async function closeDesignDraft(number) {
  await getOwnedOpenDraft(number, "design");
  return github(repoPath(`/pulls/${number}`), {
    method: "PATCH",
    body: JSON.stringify({ state: "closed" }),
  });
}

async function assertCodeDraft(pr) {
  const files = await github(repoPath(`/pulls/${pr.number}/files?per_page=100`));
  if (
    files.length < 1 ||
    files.length > MAX_CODE_FILES ||
    files.some((file) => !CODE_PATH_ALLOWLIST.test(file.filename) || file.status !== "modified")
  ) {
    throw new Error("Tasdiqlash bekor qilindi: kod draftida ruxsat etilmagan fayl o‘zgarishi bor.");
  }
}

async function assertPassingAssistantChecks(sha) {
  const checks = await github(
    repoPath(`/commits/${encodeURIComponent(sha)}/check-runs?filter=latest`)
  );
  const validation = (checks.check_runs || []).find(
    (check) => check.name === "validate" && check.app?.slug === "github-actions"
  );
  if (validation?.status !== "completed" || validation.conclusion !== "success") {
    throw new Error(
      "AI o‘zgarishini chiqarish uchun GitHub’dagi AI assistant validation tekshiruvi muvaffaqiyatli tugashi kerak."
    );
  }
}

export async function mergeCodeDraft(number) {
  const pr = await getOwnedOpenDraft(number, "code");
  await assertCodeDraft(pr);
  await assertPassingAssistantChecks(pr.head.sha);
  const result = await github(repoPath(`/pulls/${number}/merge`), {
    method: "PUT",
    body: JSON.stringify({ merge_method: "squash", sha: pr.head.sha }),
  });
  if (!result.merged) throw new Error(result.message || "Kod PR merge qilinmadi.");
  return result;
}

export async function closeCodeDraft(number) {
  await getOwnedOpenDraft(number, "code");
  return github(repoPath(`/pulls/${number}`), {
    method: "PATCH",
    body: JSON.stringify({ state: "closed" }),
  });
}

export async function getDesignPreview(number, expires, signature) {
  if (!validPreviewSignature(number, expires, signature)) {
    throw new Error("Preview havolasi noto‘g‘ri yoki muddati tugagan.");
  }
  const pr = await github(repoPath(`/pulls/${number}`));
  if (
    pr.base?.ref !== BASE ||
    !pr.head?.ref?.startsWith(`copilot-design-${ADMIN_ID}-`) ||
    pr.head?.repo?.full_name !== `${OWNER}/${REPO}`
  ) {
    throw new Error("Bu preview uchun ruxsat yo‘q.");
  }
  await assertDraftOnlyChangesDesign(pr);
  const file = await getIndex(pr.head.sha);
  return decodeContent(file);
}
