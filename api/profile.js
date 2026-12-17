// Vibe.uz profil API (Vercel). Kalitlar muhit o‘zgaruvchilarida.
// Kerak: SUPABASE_URL, SUPABASE_SERVICE_KEY, BOT_TOKEN
// Jadval: profiles (tg_id text primary key, first text, last text, photo_url text, updated_at timestamptz)
const crypto = require('crypto');

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
const SB = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_KEY;
const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || process.env.BOT_TOKEN;
const hdr = { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' };
const clean = s => String(s || '').trim().slice(0, 40);
const nameOk = s => /^[\p{L}][\p{L}'‘’\- ]{1,39}$/u.test(s);

// Telegram WebApp initData imzosini tekshiradi (rasmiy usul). Qaytaradi: Telegram user yoki null.
function verifyInitData(initData) {
  if (!initData || !BOT_TOKEN) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');
  const dataCheck = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => k + '=' + v).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest();
  const calc = crypto.createHmac('sha256', secret).update(dataCheck).digest('hex');
  if (calc.length !== hash.length || !crypto.timingSafeEqual(Buffer.from(calc), Buffer.from(hash))) return null;
  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Date.now() / 1000 - authDate > 86400) return null; // 24 soatdan eski imzo qabul qilinmaydi
  try { return JSON.parse(params.get('user') || 'null'); } catch (e) { return null; }
}

module.exports = async function handler(req, res) {
  Object.entries(cors).forEach(([k, v]) => res.setHeader(k, v));
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!SB || !KEY) return res.status(503).json({ error: 'Server sozlanmagan' });

  // Hamma uchun ro‘yxat: faqat ism, familiya, rasm. Telegram ID berilmaydi.
  if (req.method === 'GET') {
    const r = await fetch(SB + '/rest/v1/profiles?select=first,last,photo_url&order=updated_at.desc&limit=200', { headers: hdr });
    if (!r.ok) return res.status(502).json({ error: 'Ma’lumot olinmadi' });
    return res.status(200).json({ ok: true, items: await r.json() });
  }

  if (req.method === 'POST') {
    const body = req.body || {};
    // Kimligi faqat Telegram imzosi orqali tasdiqlanadi (client yuborgan ID ishonilmaydi)
    const tgUser = verifyInitData(body.initData);
    if (!tgUser || !tgUser.id) return res.status(401).json({ error: 'Telegram orqali tasdiqlanmagan' });
    const f = clean(body.first), l = clean(body.last);
    if (!nameOk(f) || !nameOk(l)) return res.status(400).json({ error: 'Ism va familiya noto‘g‘ri' });
    let photo = typeof body.photo_url === 'string' && body.photo_url.startsWith('https://') && body.photo_url.length < 300000 ? body.photo_url : null;
    // Telegram Mini App user obyektida photo_url bermaydi. Rasmni Bot API orqali olamiz.
    if (!photo && BOT_TOKEN) {
      try {
        const photosRes = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getUserProfilePhotos?user_id=${tgUser.id}&limit=1`);
        const photosJson = await photosRes.json();
        const fileId = photosJson?.result?.photos?.[0]?.slice(-1)?.[0]?.file_id;
        if (photosJson?.ok && fileId) photo = `/api/profile-photo?user_id=${encodeURIComponent(tgUser.id)}`;
      } catch (e) { console.error('Telegram profil rasmi olinmadi:', e); }
    }
    const row = { tg_id: String(tgUser.id), first: f, last: l, photo_url: photo, updated_at: new Date().toISOString() };
    const r = await fetch(SB + '/rest/v1/profiles?on_conflict=tg_id', {
      method: 'POST',
      headers: { ...hdr, Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(row),
    });
    if (!r.ok) return res.status(502).json({ error: 'Saqlanmadi' });
    return res.status(200).json({ ok: true });
  }

  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Method not allowed' });
};
