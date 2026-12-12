// Vercel serverless function for Gemini AI.
// Set GEMINI_API_KEY in Vercel Project Settings > Environment Variables.
// Optional: set GEMINI_MODEL (defaults to gemini-2.5-flash).

const MAX_MESSAGES = 20;
const MAX_TEXT_LENGTH = 12000;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Faqat POST so‘rovi qabul qilinadi.' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'Gemini API kaliti sozlanmagan. Vercel Environment Variables bo‘limiga GEMINI_API_KEY qo‘shing.' });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const incoming = Array.isArray(body.messages) ? body.messages.slice(-MAX_MESSAGES) : [];
  const contents = incoming
    .filter(m => m && ['user', 'assistant', 'model'].includes(m.role) && typeof m.content === 'string')
    .map(m => ({
      role: m.role === 'assistant' ? 'model' : m.role,
      parts: [{ text: m.content.trim().slice(0, MAX_TEXT_LENGTH) }]
    }))
    .filter(m => m.parts[0].text.length > 0);

  if (!contents.length || contents[contents.length - 1].role !== 'user') {
    return res.status(400).json({ error: 'Savol matnini yuboring.' });
  }

  const model = String(process.env.GEMINI_MODEL || 'gemini-2.5-flash').replace(/[^a-zA-Z0-9._-]/g, '');
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

  try {
    const upstream = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: 'Sen Vibe.uz ilovasining yordamchi AI assistentisan. Foydalanuvchiga odobli, aniq va foydali javob ber. Foydalanuvchi o‘zbekcha yozsa, o‘zbekcha javob ber.' }]
        },
        contents,
        generationConfig: { temperature: 0.7, maxOutputTokens: 2048 }
      })
    });

    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const message = data?.error?.message || 'Gemini API so‘rovni bajara olmadi.';
      const status = upstream.status === 429 ? 429 : (upstream.status >= 500 ? 502 : 400);
      return res.status(status).json({ error: message });
    }

    const answer = (data?.candidates?.[0]?.content?.parts || [])
      .map(part => typeof part.text === 'string' ? part.text : '')
      .join('\n').trim();

    if (!answer) return res.status(502).json({ error: 'Gemini javob qaytarmadi. Boshqa savol bilan urinib ko‘ring.' });
    return res.status(200).json({ answer, model });
  } catch (error) {
    return res.status(502).json({ error: 'Gemini serveriga ulanib bo‘lmadi. Keyinroq qayta urinib ko‘ring.' });
  }
}
