// Vibe.uz shikoyat API (Vercel). Kerak: SUPABASE_URL, SUPABASE_SERVICE_KEY, BOT_TOKEN
// Jadval: reports (id bigserial, reporter_id text, target_id text, reason text, note text, created_at timestamptz default now())
const crypto = require('crypto');

const SB = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_KEY;
const BOT_TOKEN = process.env.BOT_TOKEN;
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const hdr = { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' };
const REASONS = ['spam', 'haqorat', 'firibgarlik', 'yolgon_profil', 'boshqa'];

// Telegram WebApp initData imzosini tekshiradi. Qaytaradi: Telegram user yoki null.
function verifyInitData(initData) {
  if (!initData || !BOT_TOKEN) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');
  const check = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => k + '=' + v)
    .join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest();
  const calc = crypto.createHmac('sha256', secret).update(check).digest('hex');
  if (calc.length !== hash.length || !crypto.timingSafeEqual(Buffer.from(calc), Buffer.from(hash))) return null;
  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Date.now() / 1000 - authDate > 86400) return null; // 24 soatdan eski imzo qabul qilinmaydi
  try { return JSON.parse(params.get('user') || 'null'); } catch (e) { return null; }
}

module.exports = async function handler(req, res) {
  Object.entries(cors).forEach(([k, v]) => res.setHeader(k, v));
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!SB || !KEY) return res.status(503).json({ error: 'Server sozlanmagan' });

  const b = req.body || {};
  // Shikoyat beruvchi kimligi Telegram imzosi orqali tasdiqlanadi
  const me = verifyInitData(b.initData);
  if (!me || !me.id) return res.status(401).json({ error: 'Telegram orqali tasdiqlanmagan' });

  const target = String(b.targetId || '').replace(/\D/g, '');
  if (!/^\d{5,15}$/.test(target) || target === String(me.id)) {
    return res.status(400).json({ error: 'Noto‘g‘ri nishon' });
  }
  const reason = REASONS.includes(b.reason) ? b.reason : 'boshqa';
  const note = String(b.note || '').slice(0, 300);

  const r = await fetch(SB + '/rest/v1/reports', {
    method: 'POST',
    headers: { ...hdr, Prefer: 'return=minimal' },
    body: JSON.stringify({ reporter_id: String(me.id), target_id: target, reason, note }),
  });
  if (!r.ok) return res.status(502).json({ error: 'Saqlanmadi' });
  return res.status(200).json({ ok: true });
};
