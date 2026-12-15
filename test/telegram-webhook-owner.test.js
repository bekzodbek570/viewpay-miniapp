import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isTelegramWebhookOwner,
  TELEGRAM_WEBHOOK_DOMAIN,
  TELEGRAM_WEBHOOK_URL,
} from "../api/telegram-webhook-owner.js";

test("only the chosen Railway domain owns Telegram webhook configuration", () => {
  assert.equal(isTelegramWebhookOwner(TELEGRAM_WEBHOOK_DOMAIN, ""), true);
  assert.equal(isTelegramWebhookOwner("other-service.up.railway.app", TELEGRAM_WEBHOOK_URL), false);
  assert.equal(isTelegramWebhookOwner("", TELEGRAM_WEBHOOK_URL), true);
  assert.equal(isTelegramWebhookOwner("", "https://other-service.up.railway.app"), false);
});
