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
    children: [], style: {}, dataset: {}, attributes: {},
    set innerHTML(value) { this.html = value; this.children = []; },
    get innerHTML() { return this.html || ''; },
    append(...children) { this.children.push(...children); },
    setAttribute(name, value) { this.attributes[name] = value; },
    querySelector(selector) { return selector === '.vp-landscape' ? this.landscape : null; },
    querySelectorAll(selector) {
      if (selector === 'iframe') return this.children.flatMap(child => child.children || []).filter(child => child.title === 'YouTube video');
      return [];
    },
    scrollIntoView() {},
  };
}

function setup(request, saved = []) {
  const nodes = {
    serialCategoryTitle: element(),
    serialResults: element(),
    serialPlayer: element(),
  };
  const pages = [];
  const classes = new Set();
  const context = {
    URL,
    document: {
      getElementById: id => nodes[id],
      createElement: element,
      body: { classList: { add: name => classes.add(name), remove: name => classes.delete(name) }, style: {} },
    },
    localStorage: { getItem: () => JSON.stringify(saved) },
    requestYouTubeVideos: request,
    go: page => pages.push(page),
    toast() {},
  };
  runInNewContext(playerScript, context);
  runInNewContext(script, context);
  return { context, nodes, pages, classes };
}

function video(title, id = 'abcdefghijk') {
  return { id: { videoId: id }, snippet: { title } };
}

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
  const { context, nodes, pages, classes } = setup(async (query, order, options) => {
    requests.push({ query, order, region: options.regionCode, language: options.relevanceLanguage, embeddable: options.embeddable });
    return [video('<Turk serial>')];
  });
  context.serialSetCategory('tr');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests[0].region, 'TR');
  assert.equal(requests[0].language, 'tr');
  assert.equal(requests[0].embeddable, true);
  assert.match(requests[0].query, /dizileri/);
  assert.equal(nodes.serialCategoryTitle.textContent, '🇹🇷 Turk seriallari');
  assert.deepEqual(pages, ['serialCategoryPage']);
  const card = nodes.serialResults.children[0];
  assert.equal(card.children[1].children[0].textContent, '<Turk serial>');
  card.onclick();
  const frame = nodes.serialPlayer.children[0].children[0];
  assert.match(frame.src, /^https:\/\/www\.youtube-nocookie\.com\/embed\/abcdefghijk\?/);
  assert.equal(nodes.serialPlayer.style.display, 'block');
  assert.equal(classes.has('video-active'), true);
  await context.serialRender();
  assert.equal(requests.length, 1);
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
  const { context, nodes, pages, classes } = setup(async () => [video('Serial')]);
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
  const { context, nodes } = setup((query, order, options) => new Promise(resolve => {
    pending.push({ region: options.regionCode, resolve });
  }));
  context.serialSetCategory('uz');
  context.serialSetCategory('ru');
  pending[1].resolve([video('Rus serial')]);
  await new Promise(resolve => setImmediate(resolve));
  pending[0].resolve([video('Eski natija')]);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(nodes.serialCategoryTitle.textContent, '🇷🇺 Rus seriallari');
  assert.equal(nodes.serialResults.children[0].children[1].children[0].textContent, 'Rus serial');
});

test('reports YouTube errors and keeps previously saved serials visible', async () => {
  const saved = [{ title: 'Saqlangan serial', category: 'uz', url: 'https://youtu.be/abcdefghijk' }];
  const { context, nodes } = setup(async () => { throw Error('API kaliti sozlanmagan'); }, saved);
  await context.serialRender();
  assert.match(nodes.serialResults.innerHTML, /API kaliti sozlanmagan/);
  assert.match(nodes.serialResults.innerHTML, /Qayta urinish/);
  assert.equal(nodes.serialResults.children[0].children[1].children[0].textContent, 'Saqlangan serial');
});
