import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const script = html.match(/<script>\s*(const SERIAL_STORE_KEY=[\s\S]*?)<\/script>/)?.[1];
assert.ok(script, 'Seriallar skripti topilmadi');
const youtubeRequest = html.match(/async function requestYouTubeVideos\([\s\S]*?\n\}/)?.[0];
assert.ok(youtubeRequest, 'YouTube so‘rovi topilmadi');

function element() {
  return {
    children: [], style: {}, dataset: {}, attributes: {},
    set innerHTML(value) { this.html = value; this.children = []; },
    get innerHTML() { return this.html || ''; },
    append(...children) { this.children.push(...children); },
    setAttribute(name, value) { this.attributes[name] = value; },
    scrollIntoView() {},
  };
}

function setup(request, saved = []) {
  const nodes = {
    serialCategoryTitle: element(),
    serialResults: element(),
    serialNewPromo: element(),
  };
  const buttons = ['uz', 'tr', 'ru'].map(category => {
    const button = element();
    button.dataset.serialCategory = category;
    return button;
  });
  const opened = [];
  const context = {
    URL,
    document: {
      getElementById: id => nodes[id],
      querySelectorAll: () => buttons,
      createElement: element,
    },
    localStorage: { getItem: () => JSON.stringify(saved) },
    requestYouTubeVideos: request,
    window: { Telegram: { WebApp: { openLink: url => opened.push(url) } } },
    toast() {},
  };
  runInNewContext(script, context);
  return { context, nodes, buttons, opened };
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
  await context.requestYouTubeVideos('serial', 'relevance', { regionCode: 'RU', relevanceLanguage: 'ru' });
  assert.equal(bodies[0].regionCode, 'UZ');
  assert.equal(bodies[0].relevanceLanguage, 'uz');
  assert.equal(bodies[1].regionCode, 'RU');
  assert.equal(bodies[1].relevanceLanguage, 'ru');
});

test('categories load matching YouTube results and open selected video', async () => {
  const requests = [];
  const { context, nodes, buttons, opened } = setup(async (query, order, options) => {
    requests.push({ query, order, region: options.regionCode, language: options.relevanceLanguage });
    return [video('<Turk serial>')];
  });
  context.serialSetCategory('tr');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests[0].region, 'TR');
  assert.equal(requests[0].language, 'tr');
  assert.match(requests[0].query, /dizileri/);
  assert.equal(nodes.serialCategoryTitle.textContent, '🇹🇷 Turk seriallari');
  assert.equal(buttons[1].attributes['aria-pressed'], 'true');
  const card = nodes.serialResults.children[0];
  assert.equal(card.children[1].children[0].textContent, '<Turk serial>');
  card.onclick();
  assert.deepEqual(opened, ['https://www.youtube.com/watch?v=abcdefghijk']);
  await context.serialRender();
  assert.equal(requests.length, 1);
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
