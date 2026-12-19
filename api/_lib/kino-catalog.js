// Fixed public sources. Only this server keeps upstream tokens and the API key.
const minute = 60_000;
const day = 1440 * minute;
const PAGE = 36;
const catalog = {
  uzbek: {
    popular: 'uzbek kino', recent: "o'zbek film",
    channels: ['UCoZFpq-IbJ70KUzoorS09wQ', 'UCZWkcTIGDg5gHyafm2M4Pig'], // Uzbekkino, UzbekFilmsHD
  },
  translated: {
    popular: 'tarjima kino uzbek tilida', recent: 'tarjima kinolar uzbek tilida',
    channels: ['UCTLbc0FZpD2qeGx_a-wCkJg', 'UCT3ck1xaM-XL0i4gCHm9tUg'], // Turk Kinosi, Tarjima Kino
  },
  cartoon: {
    popular: "multfilm o'zbek tilida", recent: 'uzbek multfilm',
    channels: ['UC-wrA-QvS7dwDO-bZZzDmPw', 'UCQaFTylY4x5TR8ItU3lR3PA'], // Bek va Lola, Dono & Momomo
  },
  'serial-uz': {
    region: 'UZ', language: 'uz', popular: "o'zbek seriali qism", recent: 'milliy serial qism',
    // Uzbek serial, Milliy TV, MY5, Sevimli TV
    channels: ['UCg895grM3xMVuRdLY1tdeVQ','UC3HJv6JriejmABDHWi9OCjA','UCnALvkOlLDYqNoeNguy2AcQ','UC647stBCZxmi6ua_4mZxr7g'],
  },
  'serial-tr': {
    region: 'TR', language: 'tr', popular: 'türk dizileri 1. bölüm', recent: 'dizi yeni bölüm full',
    // TRT 1, Kanal D, atv, Türk Tv Dizileri, Kiralık Aşk
    channels: ['UCvFudBDDILdDljN4VIZ4Msw','UCFoe1tg8MuHjRzmqXtV816A','UCUVZ7T_kwkxDOGFcDlFI-hg','UCJzad3LyzEYkgt0344l65iQ','UCNIr3_nBs6ba2BS5076rSaQ'],
  },
  'serial-ru': {
    region: 'RU', language: 'ru', popular: 'русские сериалы все серии', recent: 'русский сериал серия',
    // Epic Media, СТС, Русское, Сериалы для души
    channels: ['UC608azSGWiQYi5ImYgOZgdg','UCdmauIL-k-djcct-yMrf82A','UCl0lW3ojU3ERRNwu3fSIiUQ','UC_M8lS1G5fSmRo9s1bLM1Lw'],
  },
  // These two sections never use open-ended search.
  english: { channels: ['UCLsooMJoIpl_7ux2jvdPB-Q'] },
  masha: { channels: ['UCu59yAFE8fM0sVNTipR4edw'] },
};
export const isCategory = key => typeof key === 'string' && Object.hasOwn(catalog, key);
export const seriesKeys = Object.keys(catalog).filter(key => key.startsWith('serial-'));

function seconds(value) {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(value);
  return match ? 3600 * Number(match[1] || 0) + 60 * Number(match[2] || 0) + Number(match[3] || 0) : 0;
}

function episode(language, rawTitle, duration) {
  // Match numbered episodes and full-season collections, not programme promos.
  const text = rawTitle.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
    .replace(/ı/g,'i').replace(/[^a-z0-9а-яқғҳ]+/gu,' ').trim();
  if (duration < 900 || /fragman|ozet|on izleme|sahne|ilk \d+ dakika|treyler|anons|qisqacha|lavha|konsert|shou|yangiliklar|анонс|пересказ|нарезк|новости|фрагмент|превью|ток шоу/.test(text)) return false;
  if (language === 'uz') return /(?:\d+\s*(?:qism|кисм|қисм)|(?:qism|кисм|қисм)\s*\d+|barcha qismlar|hamma qismlar|барча [кқ]исм)/.test(text);
  if (language === 'tr') return /(?:\d+\s*bolum|bolum\s*\d+|tum bolumler|tek parca|yeni bolum)/.test(text);
  return /(?:\d+\s*(?:я )?сери[яи]|сери[яи]\s*\d+|все серии|все сезоны|\d+ сезон|сезон \d+|сериал.+подряд)/.test(text);
}

function relevant(key, video) {
  const { snippet: info, contentDetails: details, status } = video;
  if (!info?.title || !details || status?.privacyStatus !== 'public' || !status.embeddable ||
      status.uploadStatus !== 'processed' || info.liveBroadcastContent !== 'none' ||
      details.contentRating?.ytRating === 'ytAgeRestricted') return false;
  const region = details.regionRestriction;
  if (region?.blocked?.includes('UZ') || (region?.allowed && !region.allowed.includes('UZ'))) return false;
  const title = info.title.toLowerCase().replace(/['‘’ʻʼ`]/g,'').replace(/[^a-z0-9а-яёқғҳў]+/gu,' ').trim();
  if (/trailer|treyler|treller|трейлер|тизер|teaser|#?shorts|shar[hx]|шар[ҳх]|обзор|recap|anons|анонс|insoniy tashvishlar|инсоний ташвишлар|tabaluga|табалуга/.test(title)) return false;
  const trusted = catalog[key].channels.includes(info.channelId);
  const duration = seconds(details.duration);
  if (catalog[key].language) return episode(catalog[key].language, info.title, duration);
  if (key === 'masha' || key === 'english') return trusted && duration >= 60;
  const cartoon = /multfil[mn]|multik|мульт|multserial|cartoon|animatsiya|мултфил/.test(title);
  if (key === 'cartoon') return duration >= 90 && (trusted || cartoon) &&
    !/18 plus|horror|ужас|qorqinchli|jangari|боевик|hentai/.test(title);
  if (duration < 1200 || cartoon || /serial|сериал|(?:\d+\s*(?:qism|қисм|серия))|konsert|концерт|podcast|подкаст/.test(title)) return false;
  if (trusted) return true;
  const dubbed = /tarjima|таржима|dubl[ay]|дубля|hind (?:film|kino)|ҳинд кино|хинд кино|turk (?:film|kino)|koreys|xorijiy|uzbek tilida|ozbek tilida|[уў]збек тилида/.test(title);
  if (key === 'translated') return dubbed;
  return !dubbed && /kino|film|кино|фильм|филм|milliy/.test(title);
}

// Keep only the fields used for a card. YouTube descriptions are not stored.
function card({ id, snippet, contentDetails }) {
  const { title, channelTitle, thumbnails, publishedAt } = snippet;
  return { id, title, channelTitle, publishedAt, duration: contentDetails.duration,
    thumbnail: thumbnails?.medium?.url || thumbnails?.high?.url || 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg' };
}

function sources(key) {
  const cfg = catalog[key];
  const feeds = cfg.channels.map(channel => ({
    // Upload playlists are paged independently of the search quota.
    playlistId: 'UU' + channel.slice(2), interval: 15 * minute,
  }));
  if (cfg.popular) feeds.push(
    { q: cfg.popular, order: 'relevance', interval: day },
    { q: cfg.recent, order: 'date', interval: (cfg.language ? 240 : 120) * minute },
  );
  return feeds;
}

export function createKinoCatalog({ now = Date.now, request = (...args) => fetch(...args) } = {}) {
  const shared = new Map();
  async function youtube(method, params) {
    const url = new URL('https://www.googleapis.com/youtube/v3/' + method);
    url.search = new URLSearchParams({ ...params, key: process.env.YOUTUBE_API_KEY });
    const res = await request(url.href, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error('YouTube ' + res.status);
    const data = await res.json();
    if (!Array.isArray(data.items)) throw new Error('YouTube response');
    return data;
  }

  async function read(key, source, older) {
    const params = { maxResults: '50' };
    if (older) params.pageToken = source.next;
    const data = source.playlistId
      ? await youtube('playlistItems', { ...params, playlistId: source.playlistId, part: 'contentDetails' })
      : await youtube('search', { ...params, part: 'snippet', type: 'video', regionCode: catalog[key].region || 'UZ',
        relevanceLanguage: catalog[key].language || 'uz', videoEmbeddable: 'true', videoSyndicated: 'true',
        q: source.q, order: source.order, safeSearch: key === 'cartoon' ? 'strict' : 'moderate',
        ...(key === 'cartoon' ? {} : { videoDuration: 'long' }) });
    const ids = data.items.map(item => item.contentDetails?.videoId || item.id?.videoId)
      .filter(id => typeof id === 'string' && /^[\w-]{11}$/.test(id));
    return { source, ids, next: data.nextPageToken || '' };
  }

  async function update(key, state, older) {
    const feeds = state.feeds.filter(f => !(f.retry > now()) && (older ? f.next : !(f.due > now())));
    if (!feeds.length) return;
    const pages = [];
    await Promise.all(feeds.map(async source => {
      try { pages.push(await read(key, source, older)); }
      catch (err) {
        // A search limit must not take down the independent channel lists.
        source.retry = now() + (/403|429/.test(err.message) ? 60 : 2) * minute;
      }
    }));
    if (!pages.length) return;
    const ids = [...new Set(pages.flatMap(p => p.ids))].filter(id => !state.seen.has(id));
    const batches = [];
    for (let i = 0; i < ids.length; i += 50) {
      batches.push(youtube('videos', { part: 'snippet,contentDetails,status', id: ids.slice(i, i + 50).join(',') }));
    }
    let details;
    try { details = (await Promise.all(batches)).flatMap(b => b.items); }
    catch {
      for (const { source } of pages) source.retry = now() + 2 * minute;
      return; // Do not advance a page that could not be validated.
    }
    const fresh = details.filter(v => relevant(key, v)).map(card)
      .sort((a,b) => b.publishedAt.localeCompare(a.publishedAt) || a.id.localeCompare(b.id));
    if (older) state.items.push(...fresh);
    else state.items.unshift(...fresh);
    // A scheduled premiere may already be in the upload playlist. Check it
    // again after release instead of losing the episode for the whole day.
    for (const v of details) {
      if (v.snippet?.liveBroadcastContent === 'none' && v.status?.uploadStatus === 'processed') state.seen.add(v.id);
    }
    for (const { source, next } of pages) {
      if (!older) source.due = now() + source.interval;
      // Refreshing the top must never reset a user's position in older uploads.
      if (older || source.next === undefined) source.next = older && next === source.next ? '' : next;
    }
  }

  // One in-flight load per category for all viewers, even on a cold start.
  async function sync(key, state, older) {
    if (state.loading) return state.loading;
    state.loading = update(key, state, older).finally(() => { state.loading = null; });
    await state.loading;
  }

  return async function page(key, after = '') {
    if (!isCategory(key)) throw new Error('Unknown category');
    let state = shared.get(key);
    if (!state || now() >= state.expires) {
      state = { feeds: sources(key), seen: new Set(), items: [], expires: now() + day };
      shared.set(key, state);
    }
    if (!after || !state.items.length) await sync(key, state, false);
    // The last video ID is a stable cursor when new uploads arrive at the front.
    // Unknown cursors after a restart safely resume from the first shared page.
    const start = after ? state.items.findIndex(v => v.id === after) + 1 : 0;
    for (let i = 0; i < 2 && state.items.length < start + PAGE && state.feeds.some(f => f.next); i++) {
      await sync(key, state, true);
    }
    const items = state.items.slice(start, start + PAGE);
    const more = start + items.length < state.items.length || state.feeds.some(f => f.next);
    const retry = state.feeds.some(f => f.retry > now());
    if (!items.length && (more || retry)) throw new Error('Catalog temporarily unavailable');
    return { items, cursor: items.length && more ? items.at(-1).id : '', retry: !!(retry && !more) };
  };
}
