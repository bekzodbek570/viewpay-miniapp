import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const backScript = html.match(/function handlePageBack\(\)\{[\s\S]*?hd\.prepend\(b\);\s*\}\)\(\);/)?.[0];
assert.ok(backScript, 'Back button setup missing');

test('AI buttons stay in place while the list loads, fails and recovers', async () => {
  const buttons = new Map();
  const grid = {
    dataset: {},
    append(button) { buttons.set(button.className.split(' ')[1], button); },
    querySelector(selector) { return buttons.get(selector.slice(1)); },
  };
  const notice = { hidden: true };
  const context = {
    document: {
      querySelector: () => grid,
      getElementById: id => id === 'aiCatalogNotice' ? notice : {},
      createElement: () => ({ dataset: {}, style: {}, querySelector: () => ({}) }),
      addEventListener() {},
    },
    window: { addEventListener() {} },
    AI_CHAT_URL: '/api/ai-chat', AbortController, setTimeout, clearTimeout,
    fetch: async () => new Response(null, { status: 502 }),
  };
  const setup = html.slice(html.indexOf('const AI_PROVIDERS='), html.indexOf('function aiOpenPanel(key)'));
  runInNewContext(setup, context);
  const available = () => [...buttons.values()].map(button => !button.disabled);
  assert.deepEqual([...buttons.keys()], ['ai-deepseek', 'ai-gpt', 'ai-flash']);
  assert.deepEqual(available(), [true, false, false]);
  await context.aiLoadModels(false);
  assert.equal(notice.hidden, false);
  assert.equal(buttons.get('ai-gpt').dataset.state, 'error');
  context.fetch = async () => Response.json({ experiential: ['flash'] });
  await context.aiLoadModels(false);
  assert.deepEqual(available(), [true, false, true]);
  assert.equal(notice.hidden, false);
  context.fetch = async () => Response.json({ experiential: ['gpt', 'flash'] });
  await context.aiLoadModels(false);
  assert.deepEqual(available(), [true, true, true]);
  assert.equal(notice.hidden, true);
});

test('header and Telegram back buttons leave an AI chat before leaving the model list', () => {
  let headerBack, telegramBack, visible = false;
  const page = { id: 'ai' };
  const context = {
    aiCurrent: null,
    aiClosePanel() { context.aiCurrent = null; },
    go(id) { page.id = id; },
    document: {
      getElementById() { return null; },
      querySelector(selector) { return selector === 'header' ? { prepend() {} } : page; },
      createElement() {
        return { setAttribute() {}, addEventListener(event, fn) { if (event === 'click') headerBack = fn; } };
      },
    },
    tg: { BackButton: {
      onClick(fn) { telegramBack = fn; },
      offClick(fn) { assert.equal(fn, telegramBack); telegramBack = null; },
      show() { visible = true; },
      hide() { visible = false; },
    } },
  };
  runInNewContext(backScript, context);
  context.setAiTelegramBack(true);
  assert.equal(visible, true);
  for (const back of [headerBack, telegramBack]) {
    page.id = 'ai';
    context.aiCurrent = 'flash';
    back();
    assert.equal(context.aiCurrent, null);
    assert.equal(page.id, 'ai');
    back();
    assert.equal(page.id, 'home');
  }
  context.setAiTelegramBack(false);
  assert.equal(telegramBack, null);
  assert.equal(visible, false);
});
