
const crypto = require('crypto');

function validateInitData(initData, botToken) {
  const params = new URLSearchParams(initData || '');
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');

  const check = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`).join('\n');

  const secret = crypto.createHmac('sha256', 'WebAppData')
    .update(botToken).digest();
  const calculated = crypto.createHmac('sha256', secret)
    .update(check).digest('hex');

  const a = Buffer.from(calculated, 'hex');
  const b = Buffer.from(hash, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  const authDate = Number(params.get('auth_date') || 0);
  const now = Date.now() / 1000;
  if (!authDate || now - authDate > 86400 || authDate > now + 60) return null;

  try { return JSON.parse(params.get('user') || 'null'); }
  catch { return null; }
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'POST kerak' });
  }

  try {
    const body = typeof req.body === 'string'
      ? JSON.parse(req.body || '{}') : (req.body || {});

    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    const supabaseUrl = process.env.SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SECRET_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!botToken || !supabaseUrl || !serviceKey) {
      return res.status(500).json({ error: 'Server sozlamalari yetishmaydi' });
    }

    const user = validateInitData(body.initData, botToken);
    if (!user?.id) {
      return res.status(401).json({ error: 'Telegram tekshiruvi xato' });
    }

    const base = supabaseUrl.replace(/\/$/, '') + '/rest/v1';
    const headers = {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`
    };
    const id = String(user.id);

    const r = await fetch(
      `${base}/dating_matches?or=(user_one.eq.${encodeURIComponent(id)},user_two.eq.${encodeURIComponent(id)})&select=id,user_one,user_two&order=created_at.desc&limit=100`,
      { headers }
    );

    if (!r.ok) {
      console.error(await r.text());
      return res.status(502).json({ error: 'Matchlarni olishda xato' });
    }

    const rows = await r.json();
    if (!rows.length) {
      return res.status(200).json({ success: true, matches: [] });
    }

    const otherIds = [...new Set(rows.map(m =>
      String(m.user_one) === id ? String(m.user_two) : String(m.user_one)
    ))];

    const inList = '(' + otherIds.map(x =>
      `"${x.replace(/"/g, '')}"`
    ).join(',') + ')';

    const p = await fetch(
      `${base}/dating_profiles?telegram_id=in.${encodeURIComponent(inList)}&select=telegram_id,display_name,age,gender,city,bio`,
      { headers }
    );

    if (!p.ok) {
      console.error(await p.text());
      return res.status(502).json({ error: 'Profil ma’lumotlarini olishda xato' });
    }

    const profiles = await p.json();
    const byId = new Map(profiles.map(x => [String(x.telegram_id), x]));

    const matches = rows.map(m => {
      const otherId = String(m.user_one) === id
        ? String(m.user_two) : String(m.user_one);
      return { id: m.id, other_profile: byId.get(otherId) || null };
    }).filter(m => m.other_profile);

    return res.status(200).json({ success: true, matches });

  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Server xatosi' });
  }
};
