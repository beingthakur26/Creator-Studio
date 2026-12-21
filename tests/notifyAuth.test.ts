import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canUseServerWebhookSecrets,
  validateDiscordWebhookUrl,
} from '../api/notify.ts';

test('validateDiscordWebhookUrl allows only https Discord webhook URLs without credentials', () => {
  assert.ok(validateDiscordWebhookUrl('https://discord.com/api/webhooks/123/abc'));
  assert.ok(validateDiscordWebhookUrl('https://ptb.discord.com/api/webhooks/123/abc'));
  assert.equal(validateDiscordWebhookUrl('http://discord.com/api/webhooks/123/abc'), null);
  assert.equal(validateDiscordWebhookUrl('https://127.0.0.1/api/webhooks/123/abc'), null);
  assert.equal(validateDiscordWebhookUrl('https://evil.com/api/webhooks/123/abc'), null);
  assert.equal(validateDiscordWebhookUrl('https://discord.com/other/path'), null);
  assert.equal(validateDiscordWebhookUrl('https://user:pass@discord.com/api/webhooks/123/abc'), null);
});

test('canUseServerWebhookSecrets fails closed when ALLOWED_EMAILS is unset or blank', () => {
  assert.equal(canUseServerWebhookSecrets(undefined), false);
  assert.equal(canUseServerWebhookSecrets(''), false);
  assert.equal(canUseServerWebhookSecrets(' , , '), false);
  assert.equal(canUseServerWebhookSecrets('owner@example.com'), true);
});
