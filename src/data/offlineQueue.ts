import type { QueuedIdea } from '@/src/types/models';
import { videoRepo } from './repositories';

const QUEUE_KEY = 'cs_offline_idea_queue';

export function getQueuedIdeas(): QueuedIdea[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as QueuedIdea[]) : [];
  } catch {
    return [];
  }
}

export function enqueueIdea(item: Omit<QueuedIdea, 'localId' | 'createdAt'>): QueuedIdea {
  const entry: QueuedIdea = {
    ...item,
    localId: `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
  };
  const next = [...getQueuedIdeas(), entry];
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return entry;
}

export async function flushQueuedIdeas(): Promise<number> {
  const queue = getQueuedIdeas();
  if (queue.length === 0) return 0;

  const remaining: QueuedIdea[] = [];
  let synced = 0;

  for (const item of queue) {
    try {
      await videoRepo.create({
        channelId: item.channelId,
        title: item.title,
        hook: item.hook,
        stage: 'Idea',
        priority: 'med',
      });
      synced += 1;
    } catch {
      remaining.push(item);
    }
  }

  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(remaining));
  } catch {
    // ignore storage errors
  }
  return synced;
}

export function clearQueuedIdeas(): void {
  try {
    localStorage.removeItem(QUEUE_KEY);
  } catch {
    // ignore storage errors
  }
}
