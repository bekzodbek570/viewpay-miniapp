
const crypto = require('crypto');

function validateInitData(initData, botToken) {
  const params = new URLSearchParams(initData || '');
  const hash = params.get('hash');
  if (!hash) return null;

  params.delete('hash');

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');

  const secret = crypto
    .createHmac('sha256', 'WebAppData')
    .update(botToken)
    .digest();

  const calculated = crypto
    .createHmac('sha256', secret)
    .update(dataCheckString)
    .digest('hex');

  const a = Buffer.from(calculated, 'hex');
  const b = Buffer.from(hash, 'hex');

  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Math.abs(Date.now() / 1000 - authDate) > 86400) {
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
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey =
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!botToken || !supabaseUrl || !serviceKey) {
    return res.status(500).json({ error: 'Server sozlamalari to‘liq emas' });
  }

  const body = typeof req.body === 'string'
    ? JSON.parse(req.body || '{}')
    : (req.body || {});

  const telegramUser = validateInitData(body.initData, botToken);

  if (!telegramUser || !telegramUser.id) {
    return res.status(401).json({ error: 'Telegram tasdiqlash xatosi' });
  }

  const user = body.user || {};
  const now = new Date().toISOString();

  const record = {
    telegram_id: String(telegramUser.id),
    username: telegramUser.username || null,
    first_name: telegramUser.first_name || null,
    photo_url: user.photo_url || null,
    last_seen_at: now
  };

  const base =
    supabaseUrl.replace(/\/$/, '') +
    '/rest/v1/viewpay_online_presence';

  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json'
  };

  const save = await fetch(base + '?on_conflict=telegram_id', {
    method: 'POST',
    headers: {
      ...headers,
      Prefer: 'resolution=merge-duplicates,return=minimal'
    },
    body: JSON.stringify(record)
  });

  if (!save.ok) {
    return res.status(502).json({
      error: 'Online holatini saqlab bo‘lmadi',
      detail: await save.text()
    });
  }

  const cutoff = new Date(Date.now() - 90000).toISOString();

  const list = await fetch(
    base +
    `?select=telegram_id,username,first_name,photo_url,last_seen_at&last_seen_at=gte.${encodeURIComponent(cutoff)}&order=last_seen_at.desc&limit=40`,
    { headers }
  );

  if (!list.ok) {
    return res.status(502).json({
      error: 'Online ro‘yxatini olishda xato',
      detail: await list.text()
    });
  }

  const users = await list.json();

  return res.status(200).json({
    count: users.length,
    users
  });
};
