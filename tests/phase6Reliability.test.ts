import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_QUEUED_IDEAS,
  clearQueuedIdeas,
  enqueueIdea,
  flushQueuedIdeasWith,
  getQueuedIdeas,
  getQueuedIdeasCount,
} from '../src/data/offlineQueueCore.ts';
import { formatBoundaryError } from '../src/lib/errorFormatter.ts';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

test('offlineQueue deduplicates matching channel + normalized title entries', () => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: createMemoryStorage(),
    configurable: true,
    writable: true,
  });
  clearQueuedIdeas();

  const first = enqueueIdea({ channelId: 'ch_1', title: 'How   Batteries Fail', hook: 'Cold start' });
  const duplicate = enqueueIdea({ channelId: 'ch_1', title: ' how batteries fail ', hook: 'Ignored' });
  const differentChannel = enqueueIdea({ channelId: 'ch_2', title: 'How Batteries Fail' });

  assert.equal(duplicate.localId, first.localId);
  assert.notEqual(differentChannel.localId, first.localId);
  assert.equal(getQueuedIdeasCount(), 2);
});

test('offlineQueue caps queue size at MAX_QUEUED_IDEAS', () => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: createMemoryStorage(),
    configurable: true,
    writable: true,
  });
  clearQueuedIdeas();

  for (let i = 0; i < MAX_QUEUED_IDEAS + 10; i += 1) {
    enqueueIdea({ channelId: 'ch_cap', title: `Idea number ${i}` });
  }

  const items = getQueuedIdeas();
  assert.equal(items.length, MAX_QUEUED_IDEAS);
  assert.equal(items[0].title, 'Idea number 10');
  assert.equal(items[items.length - 1].title, `Idea number ${MAX_QUEUED_IDEAS + 9}`);
});

test('flushQueuedIdeasWith prevents duplicate concurrent flushes and retains failed items and mid-flush additions', async () => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: createMemoryStorage(),
    configurable: true,
    writable: true,
  });
  clearQueuedIdeas();

  enqueueIdea({ channelId: 'ch_1', title: 'First Idea' });
  enqueueIdea({ channelId: 'ch_1', title: 'Flaky Idea' });

  const calls: string[] = [];
  let addedMidFlush = false;

  const creator = async (payload: { title: string }) => {
    calls.push(payload.title);
    await new Promise((resolve) => setTimeout(resolve, 15));
    if (!addedMidFlush) {
      addedMidFlush = true;
      enqueueIdea({ channelId: 'ch_1', title: 'Mid Flush Idea' });
    }
    if (payload.title === 'Flaky Idea') {
      throw new Error('temporary network failure');
    }
  };

  // Trigger two concurrent flush calls — only one pass should run
  const [firstResult, secondResult] = await Promise.all([
    flushQueuedIdeasWith(creator),
    flushQueuedIdeasWith(creator),
  ]);

  assert.equal(firstResult, 1);
  assert.equal(secondResult, 1);
  assert.deepEqual(calls, ['First Idea', 'Flaky Idea']);

  const remaining = getQueuedIdeas().map((item) => item.title);
  assert.deepEqual(remaining, ['Flaky Idea', 'Mid Flush Idea']);
});

test('formatBoundaryError redacts user email and uid from serialized Firestore errors', () => {
  const raw = JSON.stringify({
    error: 'Missing or insufficient permissions.',
    operationType: 'update',
    path: 'videos/v_123',
    permissionSummary: 'Field editNotes exceeded size limit.',
    authInfo: {
      userId: 'secret_uid_123',
      email: 'private.owner@example.com',
      emailVerified: true,
    },
  });

  const formatted = formatBoundaryError(raw);
  assert.match(formatted.summary, /permission/i);
  assert.equal(formatted.detail, 'Field editNotes exceeded size limit.');
  assert.equal(formatted.summary.includes('private.owner@example.com'), false);
  assert.equal(formatted.summary.includes('secret_uid_123'), false);
  assert.equal(formatted.detail?.includes('private.owner@example.com'), false);
  assert.equal(formatted.detail?.includes('secret_uid_123'), false);
});

test('formatBoundaryError handles stale lazy-chunk errors and blank messages cleanly', () => {
  const chunkErr = formatBoundaryError(
    'TypeError: Failed to fetch dynamically imported module: https://example.com/assets/ChannelAnalyticsTab.js'
  );
  assert.match(chunkErr.summary, /newer version|reload/i);

  const emptyErr = formatBoundaryError('');
  assert.match(emptyErr.summary, /unexpected problem/i);
  assert.equal(emptyErr.detail, null);
});
