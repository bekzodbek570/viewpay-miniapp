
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
      return res.status(500).json({
        error: 'Server sozlamalari yetishmaydi'
      });
    }

    const user = validateInitData(body.initData, botToken);

    if (!user || !user.id) {
      return res.status(401).json({
        error: 'Telegram tekshiruvi xato'
      });
    }

    const p = body.profile || {};
    const age = Number(p.age);
    const gender = String(p.gender || '');
    const lookingFor = String(p.looking_for || 'any');
    const displayName = String(p.display_name || '').trim();
    const city = String(p.city || '').trim();
    const bio = String(p.bio || '').trim();

    if (!Number.isInteger(age) || age < 18 || age > 99) {
      return res.status(400).json({
        error: 'Yosh 18 dan 99 gacha bo‘lishi kerak'
      });
    }

    if (!['male', 'female'].includes(gender)) {
      return res.status(400).json({ error: 'Jinsni tanlang' });
    }

    if (!['any', 'men', 'women'].includes(lookingFor)) {
      return res.status(400).json({ error: 'Qidiruv turini tanlang' });
    }

    if (displayName.length < 2 || displayName.length > 40 ||
        city.length < 2 || city.length > 60 || bio.length > 300) {
      return res.status(400).json({
        error: 'Profil ma’lumotlarini tekshiring'
      });
    }

    const url = supabaseUrl.replace(/\/$/, '') +
      '/rest/v1/dating_profiles?on_conflict=telegram_id';

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=representation'
      },
      body: JSON.stringify({
        telegram_id: String(user.id),
        display_name: displayName,
        age,
        gender,
        city,
        bio,
        looking_for: lookingFor,
        is_active: true
      })
    });

    const result = await response.json();

    if (!response.ok) {
      console.error('Dating profile error:', result);
      return res.status(502).json({
        error: 'Profilni saqlashda xato'
      });
    }

    return res.status(200).json({
      success: true,
      profile: Array.isArray(result) ? result[0] : result
    });

  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Server xatosi' });
  }
};
