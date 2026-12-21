import { videoRepo } from './repositories';
import {
  MAX_QUEUED_IDEAS,
  clearQueuedIdeas,
  enqueueIdea,
  flushQueuedIdeasWith,
  getQueuedIdeas,
  getQueuedIdeasCount,
  normalizeQueueTitle,
  saveQueuedIdeas,
} from './offlineQueueCore';

export {
  MAX_QUEUED_IDEAS,
  clearQueuedIdeas,
  enqueueIdea,
  flushQueuedIdeasWith,
  getQueuedIdeas,
  getQueuedIdeasCount,
  normalizeQueueTitle,
  saveQueuedIdeas,
};

export async function flushQueuedIdeas(): Promise<number> {
  return flushQueuedIdeasWith((payload) => videoRepo.create(payload));
}
