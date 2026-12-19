import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Script, runInNewContext } from 'node:vm';
import youtubeHandler from '../api/youtube.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const script = html.match(/<script>\s*(const SERIAL_STORE_KEY=[\s\S]*?)<\/script>/)?.[1];
assert.ok(script, 'Seriallar skripti topilmadi');
const youtubeRequest = html.match(/async function requestYouTubeVideos\([\s\S]*?\n\}/)?.[0];
assert.ok(youtubeRequest, 'YouTube so‘rovi topilmadi');
const playerScript = html.match(/function playYouTubeVideo\([\s\S]*?\n\}/)?.[0];
assert.ok(playerScript, 'YouTube pleyeri topilmadi');
const stopPlayerScript = html.match(/function stopActiveVideo\([\s\S]*?\n\}/)?.[0];
const navigationScript = html.match(/go=function\(id\)\{[\s\S]*?\n\};/)?.[0];
assert.ok(stopPlayerScript && navigationScript, 'Navigatsiya kodi topilmadi');

test('all inline classic scripts in the Mini App parse successfully', () => {
  const inlineScripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(([, attrs, source]) => !/\bsrc\s*=/.test(attrs) && source.trim());
  assert.ok(inlineScripts.length);
  for (const [, , source] of inlineScripts) {
    assert.doesNotThrow(() => new Script(source));
  }
});

function element() {
  return {
    children: [], style: {}, dataset: {}, attributes: {}, isConnected:true,
    set innerHTML(value) { this.html = value; this.children = []; },
    get innerHTML() { return this.html || ''; },
    append(...children) { this.children.push(...children.flatMap(n=>n.fragment?n.children:[n])); },
    prepend(...children) { this.children.unshift(...children.flatMap(n=>n.fragment?n.children:[n])); },
    replaceChildren(...children) { this.children=children; },
    setAttribute(name, value) { this.attributes[name] = value; },
    querySelector(selector) { return selector === '.vp-landscape' ? this.landscape : null; },
    querySelectorAll(selector) {
      if (selector === 'iframe') return this.children.flatMap(child => child.children || []).filter(child => child.title === 'YouTube video');
      return [];
    },
    scrollIntoView() {},
  };
}
const feed = html.slice(html.indexOf('function startVideoFeed('),html.indexOf('async function loadCategoryVideos('));
const picks = html.slice(html.indexOf('const seriesPicks='),html.indexOf('let categoryRequest='));
const flush = () => new Promise(resolve=>setImmediate(resolve));
function setup(request, saved = []) {
  const nodes=Object.fromEntries(['serialCategoryTitle','serialResults','serialPlayer','serialStatus','serialMore','nativeSerials'].map(id=>[id,element()]));
  const pages = [];
  const classes = new Set();
  const context = {
    URL, URLSearchParams, AbortController, window:{}, setTimeout(){}, clearTimeout(){},
    document: {
      getElementById: id => nodes[id], addEventListener(){}, removeEventListener(){},
      createDocumentFragment:()=>({...element(),fragment:true}),
      createElement: element,
      body: { classList: { add: name => classes.add(name), remove: name => classes.delete(name) }, style: {} },
    },
    localStorage: { getItem: () => JSON.stringify(saved) },
    fetch:async (url,options)=>{
      assert.equal(url,'/api/youtube');
      const data=await request(JSON.parse(options.body),options.signal);
      return {ok:true,json:async()=>data};
    },
    getTelegramInitData:async()=>{throw Error('Archive unavailable');},
    go: page => pages.push(page),
    toast() {},
  };
  runInNewContext(playerScript+'\n'+feed+'\n'+picks+'\n'+script, context);
  return { context, nodes, pages, classes };
}

function video(title,id='abcdefghijk') {return {id,title};}

test('YouTube requests use the chosen language and preserve existing defaults', async () => {
  const bodies = [];
  const context = {
    tg: undefined,
    fetch: async (url, options) => {
      assert.equal(url, '/api/youtube');
      bodies.push(JSON.parse(options.body));
      return { ok: true, json: async () => ({ items: [] }) };
    },
  };
  runInNewContext(youtubeRequest, context);
  await context.requestYouTubeVideos('kino');
  await context.requestYouTubeVideos('serial', 'relevance', { regionCode: 'RU', relevanceLanguage: 'ru', embeddable: true });
  assert.equal(bodies[0].regionCode, 'UZ');
  assert.equal(bodies[0].relevanceLanguage, 'uz');
  assert.equal(bodies[1].regionCode, 'RU');
  assert.equal(bodies[1].relevanceLanguage, 'ru');
  assert.equal(bodies[0].embeddable, undefined);
  assert.equal(bodies[1].embeddable, true);
});

test('categories open their own page and play the selected video inside it', async () => {
  const requests = [];
  const { context, nodes, pages, classes } = setup(async body => {
    requests.push(body);
    return {items:[video('<Turk serial>')],cursor:'abcdefghijk'};
  });
  context.serialSetCategory('tr');
  await flush();
  assert.deepEqual(requests,[{category:'serial-tr',cursor:''}]);
  assert.equal(nodes.serialCategoryTitle.textContent, '🇹🇷 Turk seriallari');
  assert.deepEqual(pages, ['serialCategoryPage']);
  const card = nodes.serialResults.children[0];
  assert.equal(card.children[1].children[0].textContent, '<Turk serial>');
  card.onclick();
  const frame = nodes.serialPlayer.children[0].children[0];
  assert.match(frame.src, /^https:\/\/www\.youtube\.com\/embed\/abcdefghijk\?/);
  assert.equal(nodes.serialPlayer.style.display, 'block');
  assert.equal(classes.has('video-active'), true);
  await nodes.serialMore.onclick();
  assert.equal(requests[1].cursor,'abcdefghijk');
  assert.equal(nodes.serialResults.children.filter(c=>c.children[1].children[0].textContent==='<Turk serial>').length,1);
  assert.equal(nodes.serialPlayer.children[0].children[0],frame);
});

test('YouTube API filters for embeddable videos only when requested', async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.YOUTUBE_API_KEY;
  const requests = [];
  process.env.YOUTUBE_API_KEY = 'test-key';
  globalThis.fetch = async url => {
    requests.push(new URL(url));
    return { ok: true, json: async () => ({ items: [] }) };
  };
  const response = () => ({
    setHeader() {},
    status() { return this; },
    json(value) { this.value = value; return this; },
  });
  try {
    await youtubeHandler({ method: 'POST', body: { query: 'serial', embeddable: true } }, response());
    await youtubeHandler({ method: 'POST', body: { query: 'kino' } }, response());
    assert.equal(requests[0].searchParams.get('videoEmbeddable'), 'true');
    assert.equal(requests[1].searchParams.has('videoEmbeddable'), false);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.YOUTUBE_API_KEY;
    else process.env.YOUTUBE_API_KEY = originalKey;
  }
});

test('leaving a serial category stops the embedded player', async () => {
  const { context, nodes, pages, classes } = setup(async () => ({items:[video('Serial')]}));
  context.serialSetCategory('uz');
  await new Promise(resolve => setImmediate(resolve));
  nodes.serialResults.children[0].onclick();
  const frame = nodes.serialPlayer.children[0].children[0];
  nodes.serialPlayer.landscape = {};
  context.document.body.style.overflow = 'hidden';
  context.document.body.classList.toggle = () => {};
  context.document.querySelector = () => ({ id: 'serialCategoryPage' });
  context.originalGo = page => pages.push(page);
  context.datingSetWizardLock = () => {};
  context.screen = { orientation: { unlock() {} } };
  runInNewContext(stopPlayerScript + '\n' + navigationScript, context);
  context.go('serials');
  assert.equal(pages.at(-1), 'serials');
  assert.equal(frame.src, 'about:blank');
  assert.equal(nodes.serialPlayer.style.display, 'none');
  assert.equal(nodes.serialPlayer.children.length, 0);
  assert.equal(context.document.body.style.overflow, '');
  assert.equal(classes.has('video-active'), false);
});

test('older responses do not replace a more recently selected category', async () => {
  const pending = [];
  const { context, nodes } = setup((body,signal) => new Promise(resolve => {
    pending.push({ category: body.category, resolve,signal });
  }));
  context.serialSetCategory('uz');
  context.serialSetCategory('ru');
  assert.equal(pending[0].signal.aborted,true);
  pending[1].resolve({items:[video('Rus serial')]});
  await new Promise(resolve => setImmediate(resolve));
  pending[0].resolve({items:[video('Eski natija')]});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(nodes.serialCategoryTitle.textContent, '🇷🇺 Rus seriallari');
  assert.equal(nodes.serialResults.children[0].children[1].children[0].textContent, 'Rus serial');
});

test('reports YouTube errors and keeps previously saved serials visible', async () => {
  const saved = [{ title: 'Saqlangan serial', category: 'uz', url: 'https://youtu.be/abcdefghijk' }];
  let tries=0;
  const { context, nodes } = setup(async () => {
    if(!tries++)throw Error('API kaliti sozlanmagan');
    return {items:[video('Yangi serial','another0001')]};
  }, saved);
  context.serialRender();
  await flush();
  assert.match(nodes.serialStatus.textContent,/Yangilab bo‘lmadi/);
  assert.equal(nodes.serialMore.hidden,false);
  assert.equal(nodes.serialMore.textContent,'Qayta urinish');
  assert.equal(nodes.serialResults.children[0].children[1].children[0].textContent, 'Saqlangan serial');
  await nodes.serialMore.onclick();
  assert.equal(nodes.serialResults.children[0].children[1].children[0].textContent, 'Yangi serial');
  assert.equal(nodes.serialMore.hidden,true);
});

test('serial upload control and signing route are removed but archived episodes remain readable',()=>{
  const section=html.split('id="serialCategoryPage"')[1].split('</section>')[0];
  const server=readFileSync(new URL('../server.js',import.meta.url),'utf8');
  const route=server.slice(server.indexOf('app.post("/api/serial-media"'),server.indexOf('app.post("/api/youtube"'));
  assert.doesNotMatch(section,/type="file"|Serial yuklash|nativeForm/);
  assert.doesNotMatch(script,/prepare|nativeForm|uploadState/);
  assert.doesNotMatch(route,/prepare|createSignedUploadUrl|createBucket/);
  assert.match(route,/files.list/);
  assert.match(route,/files.createSignedUrl/);
});
