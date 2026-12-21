import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ALL_COLLECTIONS_DELETE_ORDER,
  isDemoDocument,
} from '../src/data/dataCleanup.ts';

test('ALL_COLLECTIONS_DELETE_ORDER includes sharedLinks before videos and channels', () => {
  assert.equal(ALL_COLLECTIONS_DELETE_ORDER.length, 14);
  const shareIdx = ALL_COLLECTIONS_DELETE_ORDER.indexOf('sharedLinks');
  const videoIdx = ALL_COLLECTIONS_DELETE_ORDER.indexOf('videos');
  const channelIdx = ALL_COLLECTIONS_DELETE_ORDER.indexOf('channels');
  assert.ok(shareIdx >= 0);
  assert.ok(shareIdx < videoIdx);
  assert.ok(videoIdx < channelIdx);
});

test('isDemoDocument matches isDemo flag and legacy demo_ prefix', () => {
  assert.equal(isDemoDocument('vid_123', { isDemo: true }), true);
  assert.equal(isDemoDocument('demo_vid_123', {}), true);
  assert.equal(isDemoDocument('vid_123', { isDemo: false }), false);
});
