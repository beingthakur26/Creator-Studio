import assert from 'node:assert/strict';
import test from 'node:test';
import { buildChannelMetadataPatch } from '../src/data/youtubeSync.ts';
import { shouldRecordQuotaUsage } from '../src/services/youtubeService.ts';

test('shouldRecordQuotaUsage only counts 2xx responses', () => {
  assert.equal(shouldRecordQuotaUsage(200), true);
  assert.equal(shouldRecordQuotaUsage(204), true);
  assert.equal(shouldRecordQuotaUsage(400), false);
  assert.equal(shouldRecordQuotaUsage(403), false);
  assert.equal(shouldRecordQuotaUsage(404), false);
  assert.equal(shouldRecordQuotaUsage(429), false);
  assert.equal(shouldRecordQuotaUsage(500), false);
});

test('buildChannelMetadataPatch guards empty name/handle, clamps stats, and sanitizes autoLinks', () => {
  const patch = buildChannelMetadataPatch(
    {
      youtubeChannelId: 'UC1234567890123456789012',
      title: '   ',
      handle: '',
      url: 'https://youtube.com/channel/UC123',
      avatarUrl: '',
      bannerUrl: '',
      description: '',
      country: 'US',
      channelPublishedAt: '2020-01-01T00:00:00Z',
      subscriberCount: -42,
      hiddenSubscriberCount: false,
      viewCount: 1234.9,
      totalViews: 1234.9,
      videoCount: Number.NaN,
      keywords: '',
      uploadsPlaylistId: 'UU123',
      autoLinks: [
        { type: 'instagram', url: 'https://instagram.com/test' },
        { type: 'invalid_type' as never, url: 'https://evil.example' },
        { type: 'website', url: '   ' },
      ],
    },
    '2026-12-20T00:00:00.000Z',
    'fallback desc',
    { name: 'Existing Name', handle: '@existing' }
  );

  assert.equal(patch.name, 'Existing Name');
  assert.equal(patch.handle, '@existing');
  assert.equal(patch.subscriberCount, 0);
  assert.equal(patch.viewCount, 1234);
  assert.equal(patch.videoCount, 0);
  assert.equal(patch.stats.subscribers, 0);
  assert.equal(patch.autoLinks.length, 1);
  assert.equal(patch.autoLinks[0].type, 'instagram');
  assert.equal(patch.description, 'fallback desc');
});
