import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { get as httpGet } from 'node:http';
import { gunzipSync } from 'node:zlib';
import { createWebSessions, sessionTTL } from '../api/_lib/web-session.js';
import { services,botServices,fastRoutes } from '../web/catalog.js';
import { localDate, phaseAt } from '../web/chorvoq.js';
import { shortcutsFor,directoryPreview } from '../web/directory.js';
import { telegramWebhookSecret } from '../api/telegram-webhook-owner.js';

const token='123:demo-only';
process.env.TELEGRAM_BOT_TOKEN=token;
const host='viewpay-production.up.railway.app';
function signed(userId=12345,age=0){
  const values=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)-age),user:JSON.stringify({id:userId,first_name:'Sinov',username:'testing'})});
  const secret=createHmac('sha256','WebAppData').update(token).digest();
  values.set('hash',createHmac('sha256',secret).update([...values].map(([k,v])=>k+'='+v).join('\n')).digest('hex'));
  return values.toString();
}
function fixture(t,member=async()=>true){
  let time=Date.now();
  const records=new Map(),store={
    get:async k=>records.get(k)||null,
    put:async(k,v)=>{if(records.has(k))return false;records.set(k,v);return true},
    remove:async k=>records.delete(k)
  };
  const make=()=>createWebSessions({member,now:()=>time,openSessions:async()=>({store})});
  let auth=make();
  t.after(()=>auth.close());
  function request(action,body,headers={}){
    const hs={host,origin:'https://'+host,...headers};
    return {method:'POST',path:'/api/'+action,body,params:{action},ip:'127.0.0.1',get:k=>hs[k],is:k=>k==='application/json'};
  }
  function response(){
    return {set(){},code:200,status(n){this.code=n;return this},setHeader(k,v){if(k==='Set-Cookie')this.cookie=v},json(v){this.value=v;return this}};
  }
  async function send(action,body,headers){
    return auth.handle(request(action,body,headers),response());
  }
  async function access(path,marker,cookie,origin='https://'+host){
    const req=request(path,{initData:marker},{cookie,origin}),res=response();
    await auth.middleware(req,res,()=>{res.forwarded=req.body.initData;res.siteViewer=req.siteViewer;res.siteActive=req.siteActive});
    return res;
  }
  return {send,access,records,store,advance:n=>time+=n,restart:()=>{auth.close();auth=make()},account:cookie=>auth.account(request("account",{},{cookie}))};
}

test('Browser users open the site while Telegram launches and refresh links keep the original bot',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const code=html.match(/<script>\s*(const initialTgData[\s\S]+?)<\/script>/)[1];
  function route(path,params=null,bridge=false){
    let target='bot';
    const window={TelegramWebviewProxy:bridge};window.top=window;
    const url=new URL(path,'https://'+host);
    url.replace=x=>{target=x};
    runInNewContext(code,{URLSearchParams,window,location:url,sessionStorage:{getItem:()=>JSON.stringify(params)}});
    return target;
  }
  assert.equal(route('/'),'/sayt');
  for(const path of ['/bot','/?launch=123','/#tgWebAppVersion=9.0','/#tgWebAppData=signed','/sayt/music'])assert.equal(route(path),'bot');
  assert.equal(route('/',{tgWebAppData:'launch'}),'bot');
  assert.equal(route('/',null,true),'bot');
});
test('Chorvoq reflects device-local time at every boundary and across midnight',()=>{
  for(const [h,m,id] of [[0,0,'night'],[5,59,'night'],[6,0,'day'],[17,59,'day'],[18,0,'dusk'],[20,59,'dusk'],[21,0,'night'],[23,59,'night']]){
    assert.equal(phaseAt(new Date(2026,11,20,h,m)).id,id);
  }
  assert.equal(localDate(new Date(2026,11,20,23,59)),'Yakshanba, 20 dekabr');
  assert.equal(localDate(new Date(2026,11,20,24,0)),'Dushanba, 21 dekabr');
});
test('Quick access accepts four unique services and recovers from outdated preferences',()=>{
  const defaults=['ai','talaba','tv','music'];
  for(const bad of [null,{},[],['tv','music'],['ai','ai','tv','music'],['ai','unknown','tv','music']]){
    assert.deepEqual(shortcutsFor(bad),defaults);
  }
  const custom=['books','talaba','tv','music'];
  const result=shortcutsFor(custom);
  assert.deepEqual(result,custom);
  assert.notEqual(result,custom);
});
test('Every service has a unique route and an icon',()=>{
  const symbols=readFileSync(new URL('../web/symbols.svg',import.meta.url),'utf8');
  assert.ok(services.length>=20);
  assert.equal(new Set(services.map(s=>s[0])).size,services.length);
  for(const [id,title] of services){
    assert.ok(symbols.includes('id="'+id+'"'));
    assert.ok(title);
  }
});
test('Kino opens the same feeds directly on the website and in Telegram',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const script=[
    html.match(/let activeVideoCategory=[\s\S]*?\n\};/)[0],
    html.match(/function openVideoCategory\([\s\S]*?\n\}/)[0],
    html.match(/const uzbekFilmShelf=[\s\S]*?let categoryRequest=0;/)[0],
    html.match(/async function loadCategoryVideos\([\s\S]*?\n\}/)[0],
  ].join('\n');
  const categories=['translated','uzbek','cartoon','english','masha'];
  for(const window of [{},{VIBE_WEB:{id:'videos'}}]){
    const feeds=[],pages=[];
    const node=()=>({style:{},append(){},prepend(){}});
    const context={
      window,document:{getElementById:node,createElement:node},
      go:id=>pages.push(id),stopActiveVideo(){},stopKinoFeed(){},renderYouTubeVideos(){},
      startKinoFeed:(key,box,initial)=>feeds.push([key,initial.length]),
    };
    runInNewContext(script,context);
    for(const key of categories)context.openVideoCategory(key);
    assert.deepEqual(pages,categories.map(()=>'videoCategory'));
    assert.deepEqual(feeds.map(([key])=>key),categories);
    assert.ok(feeds.every(([,count])=>count>0));
  }
});
test('Browser sign-in requires a fresh, verified account and channel membership',async t=>{
  const {send}=fixture(t,async uid=>uid===12345);
  assert.equal((await send('code',{initData:'user=12345'})).code,401);
  assert.equal((await send('code',{initData:signed(12345,210)})).code,401);
  assert.equal((await send('code',{initData:signed(12346)})).code,403);
  assert.equal((await send('code',{initData:signed()},{origin:'https://example.org'})).code,403);
  const initData=signed();
  const answer=await send('code',{initData});
  assert.equal(answer.value.seconds,120);
  assert.equal((await send('code',{initData})).code,409);
});
test('The web cookie and request key are bound together. Login is one-use and logout revokes both',async t=>{
  const {send,access}=fixture(t);
  const initData=signed();
  const {code}=(await send('code',{initData})).value;
  const res=await send('login',{code:code.toLowerCase().match(/.{4}/g).join(' ')});
  assert.equal(res.code,200);
  assert.doesNotMatch(JSON.stringify(res.value),/auth_date|hash=/);
  // Lax permits the top-level provider redirect; JSON writes still require same origin and the request key.
  assert.match(res.cookie,/; Secure; HttpOnly; SameSite=Lax/);
  const cookie=res.cookie.split(';')[0];
  const key=res.value.account.initData;
  assert.equal(res.value.account.initDataUnsafe.user.id,12345);
  assert.equal((await send('login',{code})).code,401);
  assert.equal((await access('ai-chat',key,'')).code,401);
  assert.equal((await access('me','site:wrong',cookie)).code,401);
  assert.equal((await access('me',key,cookie,'https://example.org')).code,403);
  assert.equal((await access('webhook',key,cookie)).code,403);
  assert.equal((await access('me',key,cookie)).forwarded,initData);
  assert.equal((await access('ai-chat',key,cookie)).forwarded,initData);
  assert.equal((await access('life',key,cookie)).forwarded,initData);
  assert.equal((await access('me',initData,'')).forwarded,initData);
  const prefs=await access('site-preferences',key,cookie);
  assert.equal(prefs.siteViewer.id,12345);
  assert.equal(prefs.forwarded,undefined);
  assert.equal((await access('site-preferences',key,'')).code,401);
  assert.equal((await access('site-preferences',key,cookie,'https://example.org')).code,403);
  assert.equal((await access('site-preferences',initData,cookie)).siteViewer,undefined);
  for(const endpoint of ['site-premium','site-premium-file']){
    const paid=await access(endpoint,key,cookie);
    assert.equal(paid.siteViewer.id,12345);
    assert.equal(paid.forwarded,undefined);
    assert.equal((await access(endpoint,key,'')).code,401);
    assert.equal((await access(endpoint,key,cookie,'https://example.org')).code,403);
    assert.equal((await access(endpoint,initData,cookie)).siteViewer,undefined);
  }
  const timeline=await access('site-feed',key,cookie);
  assert.equal(timeline.siteViewer.id,12345);
  assert.equal(timeline.forwarded,undefined);
  assert.equal(timeline.siteActive(),true);
  assert.equal((await access('site-feed',key,'')).code,401);
  assert.equal((await access('site-feed',key,cookie,'https://example.org')).code,403);
  assert.equal((await access('site-feed',initData,cookie)).siteViewer,undefined);
  const direct=await access('vibe-chat',key,cookie);
  assert.equal(direct.siteViewer.id,12345);
  assert.equal(direct.forwarded,undefined);
  assert.equal(direct.siteActive(cookie),true);
  assert.equal(direct.siteActive('unrelated=123'),false);
  assert.equal((await access('vibe-chat',initData,cookie)).siteViewer,undefined);
  assert.equal((await access('vibe-chat',key,'')).code,401);
  assert.equal((await send('logout',{key},{cookie})).code,200);
  assert.equal(direct.siteActive(),false);
  assert.equal(prefs.siteActive(),false);
  assert.equal(timeline.siteActive(),false);
  assert.equal((await access('me',key,cookie)).code,401);
});
test('Codes expire in two minutes and web sessions expire independently',async t=>{
  const {send,advance,access}=fixture(t);
  const a=await send('code',{initData:signed()});
  const b=await send('code',{initData:signed(12346)});
  const res=await send('login',{code:b.value.code});
  advance(120001);
  assert.equal((await send('login',{code:a.value.code})).code,401);
  advance(sessionTTL);
  assert.equal((await access('me',res.value.account.initData,res.cookie)).code,401);
});
test('A durable session survives server restart, keeps native access and revokes across restarts',async t=>{
  const {send,access,advance,restart,records,account}=fixture(t);
  const initData=signed(),{code}=(await send('code',{initData})).value;
  const login=await send('login',{code}),cookie=login.cookie.split(';')[0],key=login.value.account.initData;
  assert.match(login.cookie,/Max-Age=2592000/);
  const encrypted=JSON.stringify([...records]);assert.ok(!encrypted.includes(key)&&!encrypted.includes(initData)&&!encrypted.includes(cookie.split('=')[1]));
  restart();
  assert.equal((await account(cookie)).initData,key);
  assert.equal((await access('vibe-chat',key,cookie)).siteViewer.id,12345);
  advance(86400001);
  assert.equal((await account(cookie)).standalone,true);
  assert.equal((await access('vibe-chat',key,cookie)).siteViewer.id,12345);
  assert.equal((await access('profile',key,cookie)).siteViewer.id,12345);
  assert.equal((await access('ai-chat',key,cookie)).code,403);
  const direct=await access('vibe-chat',key,cookie);
  assert.equal((await send('logout',{key:'site:wrong'},{cookie})).code,403);
  assert.equal((await send('logout',{key},{cookie})).code,200);
  assert.equal(direct.siteActive(),false);
  restart();
  assert.equal(await account(cookie),null);
  assert.equal((await access('vibe-chat',key,cookie)).code,401);
  assert.equal(records.size,0);
});
test('Overlapping requests share only an in-flight authoritative session read',async t=>{
  const {send,account,store}=fixture(t),code=(await send('code',{initData:signed()})).value.code;
  const login=await send('login',{code}),cookie=login.cookie.split(';')[0];
  const old=store.get;let reads=0,release;
  store.get=async k=>{reads++;await new Promise(r=>release=r);return old(k)};
  const first=account(cookie),second=account(cookie);await new Promise(r=>setImmediate(r));assert.equal(reads,1);
  release();assert.deepEqual(await first,await second);
  const third=account(cookie);await new Promise(r=>setImmediate(r));assert.equal(reads,2);release();assert.ok(await third);
});
test('Signed website HTML is compressed separately for each account and never cached; only versioned public images are immutable',async t=>{
  const {default:express}=await import('express'),{installPortal}=await import('../api/_lib/web-portal.js');
  const {send,store}=fixture(t);
  const one=await send('login',{code:(await send('code',{initData:signed(12345)})).value.code});
  const two=await send('login',{code:(await send('code',{initData:signed(12346)})).value.code});
  const app=express();installPortal(app,{openSessions:async()=>({store})});
  const srv=app.listen(0,'127.0.0.1');t.after(()=>srv.close());
  await new Promise(resolve=>srv.once('listening',resolve));
  function get(path,encoding='gzip',cookie=''){
    return new Promise((resolve,reject)=>httpGet({hostname:'127.0.0.1',port:srv.address().port,path,headers:{'accept-encoding':encoding,cookie}},res=>{
      const chunks=[];res.on('data',x=>chunks.push(x));res.on('end',()=>resolve({headers:res.headers,code:res.statusCode,body:Buffer.concat(chunks)}));
    }).on('error',reject));
  }
  const cookie1=one.cookie.split(';')[0],cookie2=two.cookie.split(';')[0];
  const [a,b,plain,guest]=await Promise.all([get('/sayt/call','gzip',cookie1),get('/sayt/call','gzip',cookie2),get('/sayt/call','identity',cookie1),get('/sayt/call')]);
  assert.equal(a.headers['content-encoding'],'gzip');assert.match(a.headers['cache-control'],/private, no-store/);
  assert.ok(a.body.length<plain.body.length*.4);
  const content=gunzipSync(a.body).toString();assert.equal(content,plain.body.toString());assert.ok(content.includes(one.value.account.initData));assert.ok(!content.includes(two.value.account.initData));
  assert.ok(gunzipSync(b.body).toString().includes(two.value.account.initData));assert.ok(!gunzipSync(guest.body).toString().includes(one.value.account.initData));
  const css=await get('/web/theme.css','identity'),versioned=css.body.toString().match(/\/web\/chorvoq-mobile.webp\?v=[a-f0-9]{20}/)[0];
  const img=await get(versioned,'identity');assert.equal(img.code,200);assert.match(img.headers['cache-control'],/public, max-age=31536000, immutable/);
  assert.ok(img.body.length<readFileSync(new URL('../web/chorvoq.webp',import.meta.url)).length*.5);
  assert.equal((await get('/web/chorvoq-mobile.webp','identity')).headers['cache-control'],'no-cache');
  console.log('Private HTML: '+plain.body.length+' bytes -> '+a.body.length+' bytes; mobile scene '+img.body.length+' bytes');
});
test('Only an explicit private bot link offers the website login button',async t=>{
  const {default:webhook}=await import('../api/webhook.js');
  const sent=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    sent.push(JSON.parse(options.body));
    return Response.json({ok:true,result:{message_id:1}});
  });
  const call=async(type)=>{
    await webhook({method:'POST',headers:{'x-telegram-bot-api-secret-token':telegramWebhookSecret(token)},
      body:{message:{text:'/start website',from:{id:12345},chat:{id:12345,type}}}},
      {status(code){assert.equal(code,200);return this},send(){}});
  };
  await call('private');
  assert.equal(sent[0].reply_markup.inline_keyboard[0][0].web_app.url,'https://'+host+'/sayt-kod');
  assert.ok(sent[0].text.includes('VibeGo')&&sent[0].text.includes('https://'+host+'/sayt'));
  assert.doesNotMatch(sent[0].text,/vibe(?:go)?\.uz/i);
  await call('group');
  assert.equal(sent.at(-1).reply_markup,undefined);
});

test('Telegram and the website share one directory while preserving native launch, authentication and service navigation',async t=>{
  const {default:express}=await import('express');
  const {installPortal}=await import('../api/_lib/web-portal.js');
  const app=express();
  installPortal(app);
  const srv=app.listen(0,'127.0.0.1');
  t.after(()=>srv.close());
  await new Promise(resolve=>srv.once('listening',resolve));
  const port=srv.address().port;
  const get=(path,encoding='gzip')=>fetch('http://127.0.0.1:'+port+path,{headers:{'accept-encoding':encoding}});
  const directory=readFileSync(new URL('../web/directory.html',import.meta.url),'utf8');
  const bot=await (await get('/bot')).text();
  const website=await (await get('/sayt')).text();
  await t.test('The new website host opens /sayt without moving the Railway bot or forwarding visitors off-site',async()=>{
    const request=(domain,path)=>new Promise((resolve,reject)=>{
      httpGet({hostname:'127.0.0.1',port,path,headers:{host:domain}},res=>{
        res.resume();
        resolve([res.statusCode,res.headers.location]);
      }).on('error',reject);
    });
    for(const domain of ['vibego.uz','www.vibego.uz']){
      assert.deepEqual(await request(domain,'/'),[302,'/sayt']);
      assert.deepEqual(await request(domain,'/sayt'),[200,undefined]);
      assert.deepEqual(await request(domain,'/bot'),[200,undefined]);
    }
    assert.deepEqual(await request(host,'/?launch=123'),[200,undefined]);
    assert.deepEqual(await request(host,'/'),[200,undefined]);
  });
  await t.test('VibeGo uses one wordmark and keeps sign-in on the active site',async()=>{
    const wordmark=readFileSync(new URL('../web/brand.html',import.meta.url),'utf8').trim();
    assert.ok(wordmark.includes('VibeGo<em>.uz</em>'));
    for(const html of [bot,website,await (await get('/sayt/videos')).text()]){
      assert.ok(html.includes('aria-label="VibeGo.uz bosh sahifa"'));
      assert.equal(html.split(wordmark).length,2);
      // Canonical, OG and structured-data URLs identify the public site for search engines; they are not navigation.
      const navigable=html.replace(/<link rel="canonical"[^>]*>/gi,'').replace(/<meta property="og:(?:url|image)"[^>]*>/gi,'').replace(/<script type="application\/ld\+json">[^<]*<\/script>/gi,'');
      assert.ok(!/Vibe\.uz|https?:\/\/(?:www\.)?vibego\.uz/i.test(navigable));
    }
    assert.ok(website.includes('<title>VibeGo.uz — Hammasi bir joyda!</title>'));
    assert.ok(website.includes('VibeGo.uz saytiga kirish'));
    assert.ok(website.includes('href="/sayt" aria-label="VibeGo.uz bosh sahifa"'));
    const code=await (await get('/sayt-kod')).text();
    assert.ok(code.includes('VibeGo.uz')&&code.includes('<strong>'+host+'/sayt</strong>'));
    const manifest=JSON.parse(readFileSync(new URL('../manifest.json',import.meta.url),'utf8'));
    assert.equal(manifest.name,'VibeGo.uz');
    assert.equal(manifest.start_url,'/');
  });
  await t.test('Kino opens with the same banner and six categories on both surfaces',async()=>{
    const webKino=await (await get('/sayt/videos')).text();
    const menu=page=>page.match(/<section [^>]*id="videos"[^>]*>([\s\S]*?)<\/section>/)?.[1];
    assert.ok(webKino.includes('id="wLogin"')&&webKino.includes('id="wBack"'));
    assert.equal(menu(webKino),menu(bot));
    assert.match(menu(webKino),/^\s*<div [^>]*id="knAds"/);
    assert.deepEqual([...menu(webKino).matchAll(/openVideoCategory\('(\w+)'\)/g)].map(m=>m[1]),
      ['translated','uzbek','cartoon','youtube','english','masha']);
    for(const page of [webKino,bot]){
      // Check the scripts too. The old shelf was inserted after page load.
      assert.ok(!/cinemaShelf|Boshqa filmlar|Barcha videolar|Insoniy tashvishlar|Tabaluga/.test(page));
    }
  });
  assert.equal(await (await get('/','identity')).text(),bot);
  for(const entry of [bot,website]){
    assert.ok(entry.includes(entry===website?directoryPreview(directory):directory));
    assert.equal(entry.match(/id="wGrid"/g).length,1);
    for(const id of ['wHero','wScene','wTimeDialog','wShortcuts','wEditDialog']){
      assert.ok(entry.includes('id="'+id+'"'));
    }
    assert.equal(entry.includes('id="wQuery"'),entry===bot);
    if(entry===website)assert.match(entry,/rel="modulepreload" href="\/web\/v\/[a-f0-9]{20}\/directory.js"/);
    else assert.ok(entry.includes('rel="modulepreload" href="/web/directory.js"'));
    if(entry===website){assert.match(entry.slice(0,entry.indexOf('</head>')),/<link rel="stylesheet" href="\/web\/v\/[a-f0-9]{20}\/app.css" data-vibe-style>/);assert.match(entry,/id="wHomeSurface" class="page active"/);}
    else assert.ok(entry.includes('rel="stylesheet" href="/web/theme.css"'));
    assert.ok(!entry.includes('<!--web:brand-->'));
  }
  await t.test('Premium and V Coin belong only to website profiles',async()=>{
    const page=await (await get('/sayt/premium')).text();
    assert.match(page,/id="wpPlans"/);
    assert.match(page,/id="wpTasks"/);
    assert.match(page,/id="wpConfirm"/);
    assert.doesNotMatch(page,/botDirectory|telegram-web-app\.js|wpCredit/);
    const settings=await (await get('/sayt/settings')).text();
    assert.match(settings,/href="\/sayt\/premium" id="wsPremium"/);
    assert.doesNotMatch(bot,/wpPlans|wWallet|wsPremium|site-premium|premium\.(css|js)|sayt\/premium/);
    for(const name of ['premium.js','premium.css','premium-files.js'])assert.equal((await get('/web/'+name)).status,200);
    assert.equal((await get('/web/premium.html')).status,404);
  });
  await t.test('Public feed is linked only in the website navigation',async()=>{
    const feed=await (await get('/sayt/feed')).text();
    assert.match(website,/href="\/sayt\/feed#new"/);
    assert.match(website,/id="wFeed"/);
    assert.match(feed,/id="wfPanel"/);
    assert.match(feed,/id="wfEditor"/);
    assert.doesNotMatch(feed,/telegram-web-app\.js|botDirectory|id="wGrid"/);
    assert.doesNotMatch(bot,/wMobileNav|wfPanel|wFeed|feed\.(css|js)|sayt\/feed/);
    for(const name of ['feed.js','feed.css'])assert.equal((await get('/web/'+name)).status,200);
    assert.equal((await get('/web/feed.html')).status,404);
  });
  await t.test('Website settings and photo controls are isolated from the Telegram Mini App',async()=>{
    const page=await (await get('/sayt/settings')).text();
    assert.match(page,/id="wsUpload"/);
    assert.match(page,/id="wsAccent"/);
    assert.match(page,/id="wsOrder"/);
    assert.doesNotMatch(website,/id="wSettings"/);
    assert.match(website,/href="\/sayt\/settings#profile"/);
    assert.doesNotMatch(page,/telegram-web-app\.js|id="botDirectory"/);
    assert.doesNotMatch(bot,/wSettings|wsUpload|wsOrder|personal\.(css|js)|settings\.css/);
    for(const name of ['preference-model.js','personal.css','personal.js','settings.js','settings.css']){
      assert.equal((await get('/web/'+name)).status,200);
    }
    assert.equal((await get('/web/settings.html')).status,404);
  });
  assert.ok(bot.includes('src="https://telegram.org/js/telegram-web-app.js"'));
  assert.ok(bot.includes('src="/web/bot.js"'));
  assert.ok(bot.includes('id="botProfile"'));
  assert.ok(!bot.includes('id="wLoginForm"'));
  assert.ok(!bot.includes('src="/web/portal.js"'));
  assert.ok(website.includes('id="wLoginForm"'));
  assert.ok(!website.includes('src="/web/bot.js"'));
  assert.ok(!website.includes('telegram-web-app.js'));
  for(const asset of ['registration.js','registration.css','birth-date.js','chorvoq.js','chorvoq.webp','menu-icons.webp','directory.js','bot.js','catalog.js','bot.css','theme.css','symbols.svg','city.svg','dictionary.js','dictionary.css','school.js','practice.js','learning-ui.js','guide.js','learning.css','life-game.js','life.js','life.css','life-art.js','tv.css','tv.js']){
    assert.equal((await get('/web/'+asset)).status,200);
  }
  assert.equal((await get('/web/bot.html')).status,404);
  const native=[...bot.matchAll(/data-bot-service="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(native.length,new Set(native).size);
  assert.doesNotMatch(bot,/vqOpenDialog|Vibe Qo‘ng‘iroq|vqCall|call_incoming|vibe-chat|data-bot-service="call"/);
  assert.equal(botServices.some(([id])=>id==='call'),false);
  assert.equal(services.some(([id])=>id==='call'),true);
  assert.equal((await get('/sayt/call')).status,200);
  assert.deepEqual(shortcutsFor(['books','tv','call','ai'],true),['books','tv','talaba','ai']);
  assert.deepEqual(shortcutsFor(['books','tv','call','ai']),['books','tv','call','ai']);
  assert.deepEqual(botServices.map(([key])=>key).filter(key=>!native.includes(key)),['videos','serials','stories','reels']);
  const pages=Array.from(bot.matchAll(/<section [^>]+>/g),m=>m[0]).filter(tag=>tag.includes('class="page"'));
  for(const id of ['videos','serials','stories','reels']){
    assert.ok(pages.some(tag=>tag.includes('id="'+id+'"')),id);
  }
  const school=await (await get('/bot?section=school')).text();
  const life=await (await get('/bot?section=life')).text();
  assert.ok(life.includes('/web/life.js') && !/vpAge|id="dating"|botDirectory/.test(life));
  assert.ok(school.includes('/web/school.js'));
  assert.ok(!/vpAge|id="dating"|id="reels"|botDirectory/.test(school));
  for(const id of ['ai','games','music','dictionary','school','guide','life','tv']){
    const response=await get('/sayt/'+id);
    assert.equal(response.headers.get('content-encoding'),'gzip');
    assert.ok(Number(response.headers.get('content-length'))<170000);
    const html=await response.text();
    assert.ok(html.includes('class="page active" id="'+id+'"'));
    assert.match(html,/rel="modulepreload" href="\/web\/v\/[a-f0-9]{20}\/services.js"/);
    assert.ok(!html.includes('src="https://telegram.org/js/telegram-web-app.js"'));
    assert.ok(!html.includes('src="/web/bot.js"'));
    assert.ok(!html.includes('id="botDirectory"'));
    assert.equal(await (await get('/sayt/'+id,'identity')).text(),html);
  }
  for(const id of fastRoutes){
    const html=await (await get('/sayt/'+id)).text();
    assert.match(html,/"shell":true/);
    assert.ok(html.includes('id="wHomeSurface"'));
    const head=html.slice(0,html.indexOf('</head>'));
    assert.match(head,/<link rel="stylesheet" href="\/web\/v\/[a-f0-9]{20}\/app.css" data-vibe-style>/);
    assert.ok(!html.slice(html.indexOf('<body')).includes('<style id="site-theme.css">'));
  }
  for(const id of ['call','feed','premium','settings']){
    const html=await (await get('/sayt/'+id)).text();
    assert.match(html,/"shell":false/);
  }
  // The standalone cold start receives only markup and styles. The shared
  // public runtime is versioned, compressed and cacheable independent of
  // identity; old/made-up build URLs cannot be served with current bytes.
  const runtime=website.match(/<script src="(\/web\/v\/[a-f0-9]{20}\/runtime-0.js)"><\/script>/)?.[1];
  assert.ok(runtime);
  const runtimeRes=await get(runtime);
  assert.match(runtimeRes.headers.get('cache-control'),/public, max-age=31536000, immutable/);
  assert.equal(runtimeRes.headers.get('content-encoding'),'gzip');
  assert.match(await runtimeRes.text(),/let tg=window.VIBE_WEB/);
  const badVersion=runtime.replace(/\/v\/[a-f0-9]{20}\//,'/v/00000000000000000000/');
  assert.equal((await get(badVersion)).status,404);
  assert.ok(Number((await get('/sayt')).headers.get('content-length'))<45000);
  const style=website.match(/<link rel="stylesheet" href="(\/web\/v\/[a-f0-9]{20}\/app.css)" data-vibe-style>/)?.[1];
  const styleRes=await get(style);assert.match(styleRes.headers.get('cache-control'),/public, max-age=31536000, immutable/);assert.match(styleRes.headers.get('content-type'),/text\/css/);assert.match(await styleRes.text(),/#webTop/);
  assert.equal((await get('/sayt/missing')).status,404);
});

test('Private connection preview is protected by the real website session and Russian address',async t=>{
  const {default:express}=await import('express'),{installPortal}=await import('../api/_lib/web-portal.js');
  const {send,store}=fixture(t);
  const admin=await send('login',{code:(await send('code',{initData:signed(8728511614)})).value.code});
  const normal=await send('login',{code:(await send('code',{initData:signed(12345)})).value.code});
  const app=express();installPortal(app,{openSessions:async()=>({store})});
  const srv=app.listen(0,'127.0.0.1');t.after(()=>srv.close());
  await new Promise(resolve=>srv.once('listening',resolve));
  async function check(cookie,ip){
    const headers={'x-real-ip':ip};
    if(cookie)headers.cookie=cookie.split(';')[0];
    const response=await fetch('http://127.0.0.1:'+srv.address().port+'/api/site-connection-region',{headers});
    assert.match(response.headers.get('cache-control'),/private, no-store/);
    const data=await response.json();assert.deepEqual(Object.keys(data),['allowed']);
    return data.allowed;
  }
  assert.equal(await check(admin.cookie,'77.88.8.8'),true);
  assert.equal(await check(admin.cookie,'8.8.8.8'),false);
  assert.equal(await check(admin.cookie,'213.230.64.1'),false);
  assert.equal(await check(normal.cookie,'77.88.8.8'),false);
  assert.equal(await check('','77.88.8.8'),false);
});
