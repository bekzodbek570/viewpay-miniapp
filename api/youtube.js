// Railway/Express YouTube Data API v3 search
// Configure YOUTUBE_API_KEY in Railway service variables.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Faqat POST so‘rovi qabul qilinadi.' });
  }

  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      error: 'YouTube API kaliti sozlanmagan. Railway Variables bo‘limiga YOUTUBE_API_KEY qo‘shing.'
    });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const query = String(body.query || '').trim();
  if (!query) return res.status(400).json({ error: 'Qidiruv so‘zini kiriting.' });

  const maxResults = Math.min(24, Math.max(1, Number(body.maxResults) || 24));
  const allowedOrders = new Set(['relevance', 'date', 'viewCount', 'rating', 'title']);
  const order = allowedOrders.has(body.order) ? body.order : 'relevance';

  const params = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    q: query,
    maxResults: String(maxResults),
    regionCode: String(body.regionCode || 'UZ'),
    relevanceLanguage: String(body.relevanceLanguage || 'uz'),
    order,
    safeSearch: 'moderate',
    key: apiKey
  });
  if (body.embeddable === true) params.set('videoEmbeddable', 'true');

  try {
    const response = await fetch('https://www.googleapis.com/youtube/v3/search?' + params.toString());
    const data = await response.json();
    if (!response.ok) {
      const message = data?.error?.message || 'YouTube Data API so‘rovi bajarilmadi.';
      return res.status(response.status >= 500 ? 502 : response.status).json({ error: message });
    }
    return res.status(200).json({ items: Array.isArray(data.items) ? data.items : [] });
  } catch (error) {
    return res.status(502).json({ error: 'YouTube serveriga ulanib bo‘lmadi. Keyinroq qayta urinib ko‘ring.' });
  }
}
