// Only the configured catalogue is fetched by Railway. Media requests go
// from the viewer to the broadcaster, including any regional restrictions.
import { gzipSync } from 'node:zlib';
import { isIP } from 'node:net';

const directory = 'https://iptv-org.github.io/iptv/index.m3u';
const starters = [
  ['Euronews Russian','FR','News','https://cdn-euronews.akamaized.net/live/eds/euronews-ru/25071/index.m3u8'],
  ['Astrahan.Ru Sport','RU','Sports','https://streaming.astrakhan.ru/astrakhanrusporthd/playlist.m3u8'],
  ['Real Madrid TV English','ES','Sports','https://rmtv.akamaized.net/hls/live/2043154/rmtv-en-web/master.m3u8'],
  ['TRT Haber','TR','News','https://tv-trthaber.medya.trt.com.tr/master.m3u8'],
  ['DW','DE','News','https://dwamdstream110.akamaized.net/hls/live/2017971/dwstream110/master.m3u8'],
  ['Al Jazeera English','QA','News','https://live-hls-apps-aje-fa.getaj.net/AJE/index.m3u8'],
].map(([name,country,group,url])=>({name,country,group,url}));

function region(info, name, group) {
  const explicit = info.match(/\btvg-country="([a-z]{2})\b/i)?.[1];
  const suffix = info.match(/\btvg-id="[^"]*?\.([a-z]{2})(?:@|")/i)?.[1];
  if (explicit || suffix) return (explicit || suffix).toUpperCase().replace(/^UK$/, 'GB');
  if (/uzbek|o.?zbek|uzreport|sevimli|milliy|ўзбек/i.test(name+' '+group)) return 'UZ';
  if (/russia|rossiya|россия|первый|матч/i.test(name+' '+group)) return 'RU';
  return 'ZZ';
}

export function parseChannels(body, publicFeed = false) {
  if (!body.trimStart().startsWith('#EXTM3U') || /^#EXT-X-(?:STREAM-INF|TARGETDURATION):/m.test(body)) return [];
  const found = new Map();
  let info;
  for (const raw of body.split('\n')) {
    const line=raw.trim();
    if (line.startsWith('#EXTINF:')) { info=line; continue; }
    if (!info || !line) continue;
    if (line.startsWith('#')) {
      if (/^#(?:EXTVLCOPT|KODIPROP|EXTHTTP):/i.test(line)) info=null;
      continue;
    }
    const meta=info;
    info=null;
    if (!/^https:\/\//i.test(line) || line.length>2048 || /[|\s]/.test(line)) continue;
    let u;
    try { u=new URL(line); } catch { continue; }
    if (u.username || u.password || isIP(u.hostname) || !/\.[a-z]{2,}\.?$/i.test(u.hostname)
        || /\.(?:internal|localhost|local|lan)\.?$/i.test(u.hostname)) continue;
    if (publicFeed && (!/\.m3u8$/i.test(u.pathname) || u.port || /\b(?:http-user-agent|http-referrer)=|\[Geo-blocked\]|\[Offline\]/i.test(meta))) continue;
    const name=meta.match(/^(?:[^",]|"[^"]*")*,(.*)$/)?.[1]?.trim().slice(0,125);
    if (!name) continue;
    const group=(meta.match(/\bgroup-title="([^"]*)"/i)?.[1]||'').slice(0,80);
    if (/\b(?:adult|xxx|nsfw|erotic|porn)\b|18\+/i.test(name+' '+group)) continue;
    const country=region(meta,name,group);
    if (!found.has(u.href)) found.set(u.href,{name,country,group,url:u.href});
  }
  return [...found.values()];
}

async function download(source,fetchList) {
  if (!/^https?:\/\//i.test(source)) throw Error('Invalid TV source');
  const r=await fetchList(source,{signal:AbortSignal.timeout(8500),headers:{Accept:'application/vnd.apple.mpegurl, audio/x-mpegurl, text/plain, */*'}});
  if (!r.ok || !r.body) throw Error('TV source unavailable');
  const chunks=[];
  let size=0;
  for await (const chunk of r.body) {
    size+=chunk.length;
    if (size>8*1024*1024) throw Error('TV catalogue too large');
    chunks.push(chunk);
  }
  const channels=parseChannels(Buffer.concat(chunks).toString('utf8'),source===directory);
  if (!channels.length) throw Error('Empty catalogue');
  if(source!==directory) return channels;
  const pinned=new Set(starters.map(c=>c.url));
  const others=channels.filter(c=>!pinned.has(c.url));
  // Keep the regional feeds near the top.
  const preferred=c=>/^Moskva 24\b/i.test(c.name)||/^QazSport\b/i.test(c.name);
  return [...starters,...others.filter(preferred),...others.filter(c=>!preferred(c))];
}

function encode(channels,mode) {
  const text='#EXTM3U\n'+channels.map(c=>'#EXTINF:-1 tvg-country="'+c.country+'" group-title="'+c.group+'",'+c.name+'\n'+c.url+'\n').join('');
  const bytes=Buffer.from(text);
  return {bytes,gzip:gzipSync(bytes,{level:4}),mode};
}

export function createTvHandler({source=process.env.TV_PLAYLIST_URL?.trim()||directory,fetchList=fetch,now=Date.now}={}) {
  let cached, expires=0, pending, lastGood=0;
  async function refresh(){
    try{
      cached=encode(await download(source,fetchList),source===directory?'public':'provider');
      lastGood=now();
      expires=lastGood+5*60_000;
    } catch {
      cached=cached && now()-lastGood<3_600_000 ? {...cached,mode:'stale'} : encode(starters,'backup');
      expires=now()+45_000;
    } finally { pending=null; }
  }
  return async (_req,res)=>{
    if (!cached || now()>=expires) await (pending??=refresh());
    res.set('Content-Type','application/vnd.apple.mpegurl; charset=utf-8');
    res.set('Cache-Control',cached.mode==='public'?'public, max-age=120':'private, no-store');
    res.set('X-TV-List',cached.mode);
    res.vary('Accept-Encoding');
    if (_req.acceptsEncodings('gzip','identity')==='gzip') {
      res.set('Content-Encoding','gzip');
      return res.send(cached.gzip);
    }
    return res.send(cached.bytes);
  };
}
