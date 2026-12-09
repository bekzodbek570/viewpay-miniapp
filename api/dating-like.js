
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

    const targetId = String(body.target_id || '');
    const myId = String(user.id);

    if (!targetId || targetId === myId) {
      return res.status(400).json({ error: 'Profil ID noto‘g‘ri' });
    }

    const base = supabaseUrl.replace(/\/$/, '') + '/rest/v1';
    const headers = {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json'
    };

    const targetResponse = await fetch(
      `${base}/dating_profiles?telegram_id=eq.${encodeURIComponent(targetId)}&is_active=eq.true&select=telegram_id`,
      { headers }
    );

    if (!targetResponse.ok) {
      return res.status(502).json({ error: 'Profilni tekshirishda xato' });
    }

    const targetProfiles = await targetResponse.json();

    if (!targetProfiles.length) {
      return res.status(404).json({ error: 'Profil topilmadi' });
    }

    const likeResponse = await fetch(`${base}/dating_likes`, {
      method: 'POST',
      headers: {
        ...headers,
        Prefer: 'resolution=ignore-duplicates,return=minimal'
      },
      body: JSON.stringify({
        from_user: myId,
        to_user: targetId
      })
    });

    if (!likeResponse.ok) {
      console.error(await likeResponse.text());
      return res.status(502).json({ error: 'Like saqlanmadi' });
    }

    const first = myId < targetId ? myId : targetId;
    const second = myId < targetId ? targetId : myId;

    const matchResponse = await fetch(
      `${base}/dating_matches?user_one=eq.${encodeURIComponent(first)}&user_two=eq.${encodeURIComponent(second)}&select=id`,
      { headers }
    );

    if (!matchResponse.ok) {
      return res.status(502).json({ error: 'Match tekshiruvida xato' });
    }

    const matches = await matchResponse.json();

    return res.status(200).json({
      success: true,
      matched: matches.length > 0,
      match: matches[0] || null,
      message: matches.length > 0
        ? 'Tabriklaymiz! Sizda Match bor!'
        : 'Like yuborildi'
    });

  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Server xatosi' });
  }
};
