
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

    const gender = String(body.gender || '');
    const city = String(body.city || '').trim();

    if (gender && !['male', 'female', 'any'].includes(gender)) {
      return res.status(400).json({ error: 'Jins filtri xato' });
    }

    const base = supabaseUrl.replace(/\/$/, '') +
      '/rest/v1/dating_profiles';

    const params = new URLSearchParams({
      select: 'telegram_id,display_name,age,gender,city,bio,looking_for',
      is_active: 'eq.true',
      telegram_id: `neq.${user.id}`,
      order: 'created_at.desc',
      limit: '30'
    });

    if (gender === 'male' || gender === 'female') {
      params.set('gender', `eq.${gender}`);
    }

    if (city) {
      params.set('city', `ilike.*${city.replace(/[,*()]/g, '')}*`);
    }

    const response = await fetch(`${base}?${params}`, {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`
      }
    });

    if (!response.ok) {
      console.error(await response.text());
      return res.status(502).json({ error: 'Profillarni olishda xato' });
    }

    const profiles = await response.json();

    return res.status(200).json({
      success: true,
      count: profiles.length,
      profiles
    });

  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Server xatosi' });
  }
};
