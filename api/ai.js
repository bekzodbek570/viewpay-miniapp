// Vercel serverless endpoint. Keep provider API keys in Vercel Environment Variables.
module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  try {
    const { provider, message, history = [] } = req.body || {};
    const allowed = ["gemini", "gpt", "claude"];
    if (!allowed.includes(provider)) return res.status(400).json({ error: "Noto‘g‘ri AI tanlandi." });
    if (typeof message !== "string" || !message.trim() || message.length > 12000)
      return res.status(400).json({ error: "Xabar bo‘sh yoki juda uzun." });
    const cleanHistory = Array.isArray(history) ? history.slice(-20).map(x => ({
      role: x.role === "assistant" ? "assistant" : "user",
      content: String(x.content || "").slice(0, 12000)
    })) : [];
    let reply = "";
    if (provider === "gpt") {
      if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY sozlanmagan.");
      const messages = [...cleanHistory, { role: "user", content: message }];
      const r = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: "gpt-4.1-mini", messages, temperature: 0.7 })
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error?.message || "OpenAI API xatosi.");
      reply = d.choices?.[0]?.message?.content || "";
    } else if (provider === "claude") {
      if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY sozlanmagan.");
      const messages = [...cleanHistory, { role: "user", content: message }].map(x => ({ role: x.role, content: x.content }));
      const r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model: "claude-sonnet-5-5", max_tokens: 2048, messages })
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error?.message || "Claude API xatosi.");
      reply = (d.content || []).filter(x => x.type === "text").map(x => x.text).join("\n");
    } else {
      if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY sozlanmagan.");
      const contents = [...cleanHistory, { role: "user", content: message }].map(x => ({
        role: x.role === "assistant" ? "model" : "user",
        parts: [{ text: x.content }]
      }));
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents, generationConfig: { temperature: 0.7, maxOutputTokens: 2048 } })
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error?.message || "Gemini API xatosi.");
      reply = (d.candidates?.[0]?.content?.parts || []).map(x => x.text || "").join("\n");
    }
    if (!reply) throw new Error("AI bo‘sh javob qaytardi.");
    return res.status(200).json({ reply });
  } catch (e) {
    return res.status(500).json({ error: e.message || "Server xatosi." });
  }
};
