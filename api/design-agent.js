import crypto from "crypto";

const OWNER = process.env.GITHUB_OWNER || "bekzodbek570";
const REPO = process.env.GITHUB_REPO || "viewpay-miniapp";
const BASE = process.env.GITHUB_BASE_BRANCH || "main";
const DESIGN_STYLE_ID = "copilot-design-preview";
const MAX_CSS_LENGTH = 16000;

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

async function callDesignModel(request, currentCss, originalCss) {
  const prompt = [
    "You are a senior UI designer and helpful Uzbek-speaking assistant for the ViewPay Telegram Mini App.",
    "If the user is asking a question, chatting, or requesting a non-visual feature, return kind=reply and answer helpfully in Uzbek. Explain that this bot can currently change visual design only, not add backend features or arbitrary app behavior.",
    "If the user clearly asks for visual changes to the app, return kind=change and provide a polished CSS redesign.",
    "Return only a JSON object with exactly these fields: kind (reply or change), answer (short Uzbek response), css (CSS string; empty for reply).",
    "The CSS is inserted into an HTML style element. Do not output HTML, scripts, imports, URLs, external assets, or @-rules other than safe @media blocks.",
    "Preserve existing functionality, layout interactions, accessibility and mobile responsiveness.",
    "Use existing CSS selectors where possible. Do not hide navigation, account, money, safety, or admin controls.",
    "Keep the whole override concise and within 16000 characters.",
    "Original app stylesheet:",
    originalCss,
    "Current design draft (empty if no draft exists yet):",
    currentCss || "(none)",
    "Administrator's requested change:",
    request,
  ].join("\n\n");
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
            content: "You are a UI design assistant. Always obey the JSON response contract and never return JavaScript or HTML.",
          },
          { role: "user", content: prompt },
        ],
        temperature: 0.4,
        max_tokens: 7000,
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
          maxOutputTokens: 7000,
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
  if (result.kind === "reply" && typeof result.answer === "string" && result.answer.trim()) {
    return { kind: "reply", answer: result.answer.trim().slice(0, 3000) };
  }
  if (result.kind !== "change") {
    throw new Error("AI so‘rov turini aniqlay olmadi; qayta urinib ko‘ring.");
  }
  return {
    kind: "change",
    answer: typeof result.answer === "string" ? result.answer.trim().slice(0, 300) : "",
    css: sanitizeDesignCss(result.css),
  };
}

async function getIndex(branch) {
  return github(repoPath(`/contents/index.html?ref=${encodeURIComponent(branch)}`));
}

async function openDraftForAdmin(adminId) {
  const result = await github(
    repoPath(`/pulls?state=open&base=${encodeURIComponent(BASE)}&per_page=100`)
  );
  return result.find((pr) =>
    pr.head?.ref?.startsWith(`copilot-design-${adminId}-`) &&
    pr.head?.repo?.full_name === `${OWNER}/${REPO}`
  ) || null;
}

export async function createOrUpdateDesignDraft({ adminId, request }) {
  const text = String(request || "").trim();
  if (!text || text.length > 2000) throw new Error("Dizayn so‘rovi 1–2000 belgi bo‘lishi kerak.");
  if (!/^\d{1,20}$/.test(String(adminId))) throw new Error("Admin ID noto‘g‘ri.");

  const existingPr = await openDraftForAdmin(adminId);
  const branch = existingPr?.head?.ref ||
    `copilot-design-${adminId}-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
  let file;
  if (existingPr) {
    file = await getIndex(branch);
  } else {
    file = await getIndex(BASE);
  }

  const html = decodeContent(file);
  const originalCss = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] || "";
  const currentCss = html.match(new RegExp(`<style id="${DESIGN_STYLE_ID}">([\\s\\S]*?)<\\/style>`))?.[1] || "";
  const proposal = await callDesignModel(text, currentCss, originalCss);
  if (proposal.kind === "reply") return proposal;
  const updatedHtml = addDesignCss(html, proposal.css);

  if (!existingPr) {
    const ref = await github(repoPath(`/git/ref/heads/${encodeURIComponent(BASE)}`));
    await github(repoPath("/git/refs"), {
      method: "POST",
      body: JSON.stringify({
        ref: `refs/heads/${branch}`,
        sha: ref.object.sha,
      }),
    });
  }

  await github(repoPath(`/contents/index.html`), {
    method: "PUT",
    body: JSON.stringify({
      message: `Draft design update: ${text.slice(0, 60)}`,
      content: encodeContent(updatedHtml),
      sha: file.sha,
      branch,
    }),
  });

  let pr = existingPr;
  const title = `AI dizayn: ${text.replace(/\s+/g, " ").slice(0, 65)}`;
  const body = [
    "## AI dizayn taklifi",
    "",
    `Admin so‘rovi: ${text}`,
    "",
    "Bu o‘zgarish faqat `index.html` dagi CSS dizayn qatlamini yangilaydi. Preview va admin tasdig‘isiz production’ga chiqarilmaydi.",
    "",
    "Tasdiqlash botdagi `Tasdiqlab chiqarish` tugmasi orqali bajariladi.",
  ].join("\n");
  if (pr) {
    pr = await github(repoPath(`/pulls/${pr.number}`), {
      method: "PATCH",
      body: JSON.stringify({ title, body }),
    });
  } else {
    pr = await github(repoPath("/pulls"), {
      method: "POST",
      body: JSON.stringify({ title, body, head: branch, base: BASE, draft: false }),
    });
  }
  return {
    number: pr.number,
    url: pr.html_url,
    previewUrl: createPreviewUrl(pr.number, process.env.APP_URL ||
      (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : "")),
    summary: text.slice(0, 300),
  };
}

async function getOwnedOpenDraft(number) {
  const pr = await github(repoPath(`/pulls/${number}`));
  if (
    pr.state !== "open" ||
    pr.base?.ref !== BASE ||
    !pr.head?.ref?.startsWith(`copilot-design-${ADMIN_ID}-`) ||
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
  const pr = await getOwnedOpenDraft(number);
  await assertDraftOnlyChangesDesign(pr);
  const result = await github(repoPath(`/pulls/${number}/merge`), {
    method: "PUT",
    body: JSON.stringify({ merge_method: "squash", sha: pr.head.sha }),
  });
  if (!result.merged) throw new Error(result.message || "Dizayn PR merge qilinmadi.");
  return result;
}

export async function closeDesignDraft(number) {
  await getOwnedOpenDraft(number);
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
