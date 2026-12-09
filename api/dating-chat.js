const crypto = require('crypto');

function validateInitData(initData, botToken) {
  const params = new URLSearchParams(initData || '');
  const hash = params.get('hash');
  if (!hash) return null;

  params.delete('hash');

  const checkString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');

  const secret = crypto.createHmac('sha256', 'WebAppData')
    .update(botToken).digest();

  const calculated = crypto.createHmac('sha256', secret)
    .update(checkString).digest('hex');

  const a = Buffer.from(calculated, 'hex');
  const b = Buffer.from(hash, 'hex');

  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  const authDate = Number(params.get('auth_date') || 0);
  const now = Date.now() / 1000;

  if (!authDate || now - authDate > 86400 || authDate > now + 60) {
    return null;
  }

  try {
    return JSON.parse(params.get('user') || 'null');
  } catch {
    return null;
  }
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'POST kerak' });
  }

  try {
    const body = typeof req.body === 'string'
      ? JSON.parse(req.body || '{}')
      : (req.body || {});

    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const supabaseUrl = process.env.SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SECRET_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!botToken || !supabaseUrl || !serviceKey) {
      return res.status(500).json({ error: 'Server sozlamalari yetishmaydi' });
    }

    const user = validateInitData(body.initData, botToken);

    if (!user || !user.id) {
      return res.status(401).json({ error: 'Telegram tekshiruvi xato' });
    }

    const myId = String(user.id);
    const matchId = String(body.match_id || '');
    const message = String(body.message || '').trim();

    if (!matchId) {
      return res.status(400).json({ error: 'Match ID kerak' });
    }

    if (message.length > 2000) {
      return res.status(400).json({ error: 'Xabar juda uzun' });
    }

    const base = supabaseUrl.replace(/\/$/, '') + '/rest/v1';
    const headers = {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json'
    };

    const matchResponse = await fetch(
      `${base}/dating_matches?id=eq.${encodeURIComponent(matchId)}&select=id,user_one,user_two`,
      { headers }
    );

    if (!matchResponse.ok) {
      return res.status(502).json({ error: 'Matchni tekshirishda xato' });
    }

    const matches = await matchResponse.json();
    const match = matches[0];

    if (!match || (match.user_one !== myId && match.user_two !== myId)) {
      return res.status(403).json({ error: 'Bu suhbatga ruxsatingiz yo‘q' });
    }

    const otherId = match.user_one === myId
      ? match.user_two
      : match.user_one;

    if (message) {
      const saveResponse = await fetch(`${base}/dating_messages`, {
        method: 'POST',
        headers: {
          ...headers,
          Prefer: 'return=representation'
        },
        body: JSON.stringify({
          match_id: matchId,
          sender_id: myId,
          receiver_id: otherId,
          message
        })
      });

      if (!saveResponse.ok) {
        console.error(await saveResponse.text());
        return res.status(502).json({ error: 'Xabar yuborilmadi' });
      }
    }

    const messagesResponse = await fetch(
      `${base}/dating_messages?match_id=eq.${encodeURIComponent(matchId)}&select=id,sender_id,receiver_id,message,created_at&order=created_at.asc&limit=100`,
      { headers }
    );

    if (!messagesResponse.ok) {
      return res.status(502).json({ error: 'Xabarlarni olishda xato' });
    }

    const messages = await messagesResponse.json();

    return res.status(200).json({
      success: true,
      messages
    });

  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Server xatosi' });
  }
};
