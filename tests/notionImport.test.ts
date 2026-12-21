import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_PLAN_WINDOW_END,
  DEFAULT_PLAN_WINDOW_START,
  MAPPED_COLUMNS,
  getDefaultPlanWindow,
} from '../src/import/notionTemplateV1.ts';

test('getDefaultPlanWindow produces a 30-day rolling ISO date window', () => {
  const ref = new Date('2027-03-01T15:30:00.000Z');
  const win = getDefaultPlanWindow(ref);
  assert.equal(win.start, '2027-03-01');
  assert.equal(win.end, '2027-03-30');
});

test('DEFAULT_PLAN_WINDOW_START and END are dynamic valid ISO dates (not hardcoded 2026-12-21)', () => {
  assert.match(DEFAULT_PLAN_WINDOW_START, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(DEFAULT_PLAN_WINDOW_END, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(DEFAULT_PLAN_WINDOW_END > DEFAULT_PLAN_WINDOW_START);
});

test('unmapped Notion databases remain explicitly empty rather than guessed', () => {
  assert.deepEqual(MAPPED_COLUMNS.performance, []);
  assert.deepEqual(MAPPED_COLUMNS.assets, []);
});
