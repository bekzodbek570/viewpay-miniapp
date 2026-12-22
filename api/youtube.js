import {allowVideo,tooMany} from './_lib/request-security.js';
import { createKinoCatalog, isCategory, seriesKeys } from './_lib/kino-catalog.js';
import { TELEGRAM_WEBHOOK_DOMAIN } from './telegram-webhook-owner.js';

const catalogPage = createKinoCatalog();

// Warm the same pages used by both Mini App addresses, even between visits.
// Only the primary service polls; never send Telegram messages for releases.
export function startSerialUpdates() {
  if (!process.env.YOUTUBE_API_KEY || process.env.RAILWAY_PUBLIC_DOMAIN !== TELEGRAM_WEBHOOK_DOMAIN) return;
  const tick = async () => {
    for (const key of seriesKeys) {
      try { await catalogPage(key); }
      catch { console.warn('[Seriallar] Katalogni yangilab bo‘lmadi', key); }
    }
    setTimeout(tick, 15 * 60_000).unref();
  };
  void tick();
}

async function categoryPage(body, res) {
  const { category, cursor = '' } = body;
  if (!isCategory(category) || typeof cursor !== 'string' || (cursor && !/^[\w-]{11}$/.test(cursor))) {
    return res.status(400).json({ error: 'Kino bo‘limi yoki sahifa noto‘g‘ri.' });
  }
  try {
    // Both Mini App URLs share one catalog. Never forward a viewer's Telegram
    // identity, headers, arbitrary query, or the upstream API key.
    if (process.env.RAILWAY_PUBLIC_DOMAIN === 'viewpay-miniapp-production-5c19f623.up.railway.app') {
      const source = await fetch('https://' + TELEGRAM_WEBHOOK_DOMAIN + '/api/youtube', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category, cursor }), redirect: 'error', signal: AbortSignal.timeout(18000),
      });
      if (!source.ok) throw new Error('Catalog unavailable');
      return res.status(200).json(await source.json());
    }
    if (!process.env.YOUTUBE_API_KEY) throw new Error('Unavailable');
    return res.status(200).json(await catalogPage(category, cursor));
  } catch {
    return res.status(503).json({ error: 'Katalogni hozir yangilab bo‘lmadi.' });
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Faqat POST so‘rovi qabul qilinadi.' });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  if (Object.hasOwn(body, 'category')) return categoryPage(body, res);
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: 'YouTube API kaliti sozlanmagan. Railway Variables bo‘limiga YOUTUBE_API_KEY qo‘shing.'
    });
  }

  const query = typeof body.query==='string'?body.query.trim():'';
  if (!query || query.length>180) return res.status(400).json({ error: 'Qidiruv so‘zini kiriting.' });

  const maxResults = Math.min(50, Math.max(1, Math.trunc(Number(body.maxResults)) || 24));
  const allowedOrders = new Set(['relevance', 'date', 'viewCount', 'rating', 'title']);
  const order = allowedOrders.has(body.order) ? body.order : 'relevance';

  const params = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    q: query,
    maxResults: String(maxResults),
    regionCode: /^[A-Z]{2}$/.test(body.regionCode||'')?body.regionCode:'UZ',
    relevanceLanguage: /^[a-z]{2,3}(?:-[A-Z]{2})?$/.test(body.relevanceLanguage||'')?body.relevanceLanguage:'uz',
    order,
    safeSearch: 'moderate',
    key: apiKey
  });
  if (body.embeddable === true) params.set('videoEmbeddable', 'true');
  if (body.pageToken) {
    if (typeof body.pageToken !== 'string' || body.pageToken.length > 1024) {
      return res.status(400).json({ error: 'Sahifa noto‘g‘ri.' });
    }
    params.set('pageToken', body.pageToken);
  }

  if(!allowVideo(req))return tooMany(res);
  try {
    const response = await fetch('https://www.googleapis.com/youtube/v3/search?' + params.toString(), { signal: AbortSignal.timeout(9000) });
    const data = await response.json();
    if (!response.ok) {
      const message = 'YouTube qidiruvi hozir ishlamayapti. Keyinroq qayta urinib ko‘ring.';
      return res.status(response.status >= 500 ? 502 : response.status).json({ error: message });
    }
    return res.status(200).json({ items: Array.isArray(data.items) ? data.items : [], nextPageToken: data.nextPageToken || '' });
  } catch (error) {
    return res.status(502).json({ error: 'YouTube serveriga ulanib bo‘lmadi. Keyinroq qayta urinib ko‘ring.' });
  }
}
