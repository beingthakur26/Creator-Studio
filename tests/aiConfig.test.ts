import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_GEMINI_MODEL,
  resolveGeminiModel,
  resolveGroqModel,
  validateJsonAgainstSchema,
} from '../api/ai.ts';

test('resolveGeminiModel falls back to safe default when request and env are empty', () => {
  assert.equal(resolveGeminiModel('', ''), DEFAULT_GEMINI_MODEL);
  assert.equal(resolveGeminiModel(undefined, undefined), DEFAULT_GEMINI_MODEL);
});

test('resolveGeminiModel respects valid MODEL_DEFAULT and rejects unknown client model', () => {
  assert.equal(resolveGeminiModel('', 'gemini-helium'), 'gemini-helium');
  assert.equal(resolveGeminiModel('gemini-helium', 'gemini-helium'), 'gemini-helium');
  assert.equal(resolveGeminiModel('gemini-3.5-flash-lite', 'gemini-helium'), 'gemini-3.5-flash-lite');
  assert.equal(resolveGeminiModel('gpt-99-untrusted', 'gemini-helium'), null);
});

test('resolveGroqModel never accepts empty or Gemini model IDs', () => {
  assert.equal(resolveGroqModel(undefined), null);
  assert.equal(resolveGroqModel(''), null);
  assert.equal(resolveGroqModel('gemini-helium'), null);
  assert.equal(resolveGroqModel('GEMINI-3.5-flash-lite'), null);
  assert.equal(resolveGroqModel('llama-3.3-70b-versatile'), 'llama-3.3-70b-versatile');
});

test('validateJsonAgainstSchema checks object shape, required keys, and property types', () => {
  const schema = {
    type: 'object',
    required: ['items'],
    properties: {
      items: { type: 'array' },
      note: { type: 'string' },
    },
  };
  assert.equal(validateJsonAgainstSchema({ items: ['a'], note: 'ok' }, schema).valid, true);
  assert.equal(validateJsonAgainstSchema([], schema).valid, false);
  assert.equal(validateJsonAgainstSchema({}, schema).valid, false);
  assert.equal(validateJsonAgainstSchema({ items: 'not-an-array' }, schema).valid, false);
  assert.equal(validateJsonAgainstSchema({ items: [], note: 123 }, schema).valid, false);
});
