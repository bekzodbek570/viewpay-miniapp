import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const backScript = html.match(/function handlePageBack\(\)\{[\s\S]*?hd\.prepend\(b\);\s*\}\)\(\);/)?.[0];
assert.ok(backScript, 'Back button setup missing');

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
