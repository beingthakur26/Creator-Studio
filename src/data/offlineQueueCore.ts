export interface QueuedIdeaItem {
  localId: string;
  channelId: string;
  title: string;
  hook?: string;
  createdAt: string;
}

export const QUEUE_KEY = 'cs_offline_idea_queue';
export const MAX_QUEUED_IDEAS = 50;

let activeFlushPromise: Promise<number> | null = null;

function getStorage(): Storage | null {
  try {
    return typeof globalThis !== 'undefined' && 'localStorage' in globalThis
      ? globalThis.localStorage
      : null;
  } catch {
    return null;
  }
}

export function normalizeQueueTitle(title: string): string {
  return title.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function getQueuedIdeas(): QueuedIdeaItem[] {
  const storage = getStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as QueuedIdeaItem[]) : [];
  } catch {
    return [];
  }
}

export function getQueuedIdeasCount(): number {
  return getQueuedIdeas().length;
}

export function saveQueuedIdeas(items: QueuedIdeaItem[]): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(QUEUE_KEY, JSON.stringify(items.slice(-MAX_QUEUED_IDEAS)));
  } catch {
    // ignore storage quota/privacy errors
  }
}

export function enqueueIdea(
  item: Omit<QueuedIdeaItem, 'localId' | 'createdAt'>
): QueuedIdeaItem {
  const existing = getQueuedIdeas();
  const normalizedTitle = normalizeQueueTitle(item.title);
  const duplicate = existing.find(
    (entry) =>
      entry.channelId === item.channelId && normalizeQueueTitle(entry.title) === normalizedTitle
  );
  if (duplicate) {
    return duplicate;
  }

  const entry: QueuedIdeaItem = {
    ...item,
    title: item.title.trim(),
    localId: `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
  };

  saveQueuedIdeas([...existing, entry].slice(-MAX_QUEUED_IDEAS));
  return entry;
}

/**
 * Flushes queued offline ideas with an in-flight lock so concurrent reconnect
 * events or manual retries cannot create duplicate documents. Also merges
 * against the latest queue state so ideas added mid-flush are preserved.
 */
export async function flushQueuedIdeasWith(
  createIdea: (payload: {
    channelId: string;
    title: string;
    hook?: string;
    stage: 'Idea';
    priority: 'med';
  }) => Promise<unknown>
): Promise<number> {
  if (activeFlushPromise) {
    return activeFlushPromise;
  }

  const run = async (): Promise<number> => {
    const snapshot = getQueuedIdeas();
    if (snapshot.length === 0) return 0;

    const syncedIds = new Set<string>();
    let synced = 0;

    for (const item of snapshot) {
      try {
        await createIdea({
          channelId: item.channelId,
          title: item.title,
          hook: item.hook,
          stage: 'Idea',
          priority: 'med',
        });
        syncedIds.add(item.localId);
        synced += 1;
      } catch {
        // Keep failed items queued for the next retry
      }
    }

    const latest = getQueuedIdeas();
    saveQueuedIdeas(latest.filter((entry) => !syncedIds.has(entry.localId)));
    return synced;
  };

  activeFlushPromise = run().finally(() => {
    activeFlushPromise = null;
  });

  return activeFlushPromise;
}

export function clearQueuedIdeas(): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(QUEUE_KEY);
  } catch {
    // ignore storage errors
  }
}
