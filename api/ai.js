// Vercel serverless function: Gemini AI for Vibe.uz
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Faqat POST so‘rovi qabul qilinadi.' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'GEMINI_API_KEY Vercel Environment Variables bo‘limida sozlanmagan.' });
  }

  const model = String(process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const messages = Array.isArray(body.messages) ? body.messages.slice(-20) : [];
  const contents = messages
    .filter(m => m && typeof m.content === 'string' && m.content.trim())
    .map(m => ({
      role: m.role === 'assistant' || m.role === 'model' ? 'model' : 'user',
      parts: [{ text: m.content.trim().slice(0, 12000) }]
    }));

  if (!contents.length) return res.status(400).json({ error: 'AI uchun matnli so‘rov yuboring.' });
  if (contents[contents.length - 1].role !== 'user') {
    return res.status(400).json({ error: 'Oxirgi xabar foydalanuvchi so‘rovi bo‘lishi kerak.' });
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  try {
    const upstream = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: 'Sen Vibe.uz platformasining foydali AI yordamchisisan. Foydalanuvchiga aniq, muloyim va imkon qadar o‘zbek tilida javob ber.' }] },
        contents,
        generationConfig: { temperature: 0.7, maxOutputTokens: 2048 }
      })
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const message = data?.error?.message || `Gemini API xatosi: ${upstream.status}`;
      return res.status(upstream.status >= 500 ? 502 : upstream.status).json({ error: message, model });
    }
    const answer = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
    if (!answer) return res.status(502).json({ error: 'Gemini bo‘sh javob qaytardi.', model });
    return res.status(200).json({ answer, model });
  } catch (error) {
    return res.status(502).json({ error: 'Gemini serveriga ulanib bo‘lmadi. Keyinroq qayta urinib ko‘ring.', detail: error.message });
  }
}
