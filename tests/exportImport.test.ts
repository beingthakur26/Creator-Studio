import assert from 'node:assert/strict';
import test from 'node:test';
import {
  IMPORT_COLLECTION_ORDER,
  MAX_PARENTS_PER_BATCH,
  isValidFirestoreId,
  planSafeImportBatches,
  validateAndNormalizeImportBundle,
} from '../src/data/exportImportUtils.ts';

test('IMPORT_COLLECTION_ORDER includes all 14 collections including sharedLinks', () => {
  assert.equal(IMPORT_COLLECTION_ORDER.length, 14);
  assert.ok(IMPORT_COLLECTION_ORDER.includes('sharedLinks'));
  assert.ok(IMPORT_COLLECTION_ORDER.includes('videoReviews'));
});

test('isValidFirestoreId enforces safe characters and length bounds', () => {
  assert.equal(isValidFirestoreId('vid_abc-123'), true);
  assert.equal(isValidFirestoreId(''), false);
  assert.equal(isValidFirestoreId('bad/id'), false);
  assert.equal(isValidFirestoreId('a'.repeat(129)), false);
});

test('validateAndNormalizeImportBundle preserves valid records, truncates fields, and reports invalid ones', () => {
  const validShareId = 'sh_validToken12345678901234';
  const result = validateAndNormalizeImportBundle({
    channels: [
      { id: 'ch_1', name: 'x'.repeat(150), handle: '@studio', extraBadField: 'strip-me' },
      { id: 'bad/id', name: 'Nope', handle: '@nope' },
      { id: 'ch_missing', name: '', handle: '@empty' },
    ],
    sharedLinks: [
      { id: validShareId, title: 'Editor Cut', includeScript: true, revoked: false, expiresAtMs: 0 },
      { id: 'short_id', title: 'Too short' },
    ],
  });

  assert.equal(result.byCollection.channels.length, 1);
  assert.equal((result.byCollection.channels[0].data.name as string).length, 100);
  assert.equal('extraBadField' in result.byCollection.channels[0].data, false);
  assert.equal(result.byCollection.sharedLinks.length, 1);
  assert.equal(result.byCollection.sharedLinks[0].id, validShareId);
  assert.equal(result.errors.length, 3);
});

test('planSafeImportBatches keeps distinct parent lookups safely below Firestore 20 getAfter() limit', () => {
  const scripts = Array.from({ length: 35 }, (_, i) => ({
    collection: 'scriptVersions' as const,
    id: `scr_${i}`,
    parentId: `vid_${i}`,
    data: { videoId: `vid_${i}`, body: 'hello', version: 1, source: 'manual' },
  }));

  const batches = planSafeImportBatches(scripts);
  assert.equal(batches.length, 4); // 10 + 10 + 10 + 5

  for (const batch of batches) {
    const uniqueParents = new Set(batch.map((r) => r.parentId));
    assert.ok(uniqueParents.size <= MAX_PARENTS_PER_BATCH);
    assert.ok(uniqueParents.size < 20);
  }
});
