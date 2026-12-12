// Vibe.uz TV playlist proxy. Configure TV_PLAYLIST_URL in Vercel Environment Variables.
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ error: 'Method not allowed' }); }
  const source = process.env.TV_PLAYLIST_URL;
  if (!source) return res.status(503).json({ error: 'TV_PLAYLIST_URL sozlanmagan' });
  let parsed;
  try { parsed = new URL(source); } catch { return res.status(500).json({ error: 'TV_PLAYLIST_URL noto‘g‘ri URL' }); }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return res.status(400).json({ error: 'Faqat HTTP/HTTPS M3U manbasi qo‘llanadi' });
  try {
    const upstream = await fetch(parsed.toString(), { headers: { Accept: 'application/vnd.apple.mpegurl, audio/x-mpegurl, text/plain, */*' }, signal: AbortSignal.timeout(20000) });
    if (!upstream.ok) return res.status(502).json({ error: 'M3U manbasi javob bermadi (' + upstream.status + ')' });
    const playlist = await upstream.text();
    if (!playlist.trim().startsWith('#EXTM3U')) return res.status(502).json({ error: 'Manba M3U formatida emas yoki bo‘sh' });
    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
    return res.status(200).send(playlist);
  } catch (error) {
    return res.status(502).json({ error: 'M3U manbasiga ulanib bo‘lmadi: ' + (error.message || 'network error') });
  }
};

