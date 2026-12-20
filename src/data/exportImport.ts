import {
  activityRepo,
  assetRepo,
  channelNoteRepo,
  channelRepo,
  competitorRepo,
  competitorVideoRepo,
  importBatchRepo,
  scriptRepo,
  snapshotRepo,
  taskRepo,
  thumbnailRepo,
  videoRepo,
  videoReviewRepo,
} from './repositories';
import { doc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/src/lib/firebase';
import { createTrackedWriteBatch } from './firestoreDebug';
import { requireUid, stripUndefined } from './firestoreHelpers';

export interface StudioExportBundle {
  exportedAt: string;
  version: number;
  channels: unknown[];
  videos: unknown[];
  scriptVersions?: unknown[];
  thumbnails?: unknown[];
  assets: unknown[];
  competitors: unknown[];
  competitorVideos: unknown[];
  channelSnapshots: unknown[];
  tasks: unknown[];
  activityLogs?: unknown[];
  channelNotes?: unknown[];
  importBatches?: unknown[];
  videoReviews?: unknown[];
}

export async function exportAllDataAsJson(): Promise<StudioExportBundle> {
  const [
    channels,
    videos,
    scriptVersions,
    thumbnails,
    assets,
    competitors,
    competitorVideos,
    channelSnapshots,
    tasks,
    activityLogs,
    channelNotes,
    importBatches,
    videoReviews,
  ] = await Promise.all([
    channelRepo.list(),
    videoRepo.listAll(),
    scriptRepo.listAll(),
    thumbnailRepo.listAll(),
    assetRepo.listAll(),
    competitorRepo.listAll(),
    competitorVideoRepo.listAll(),
    snapshotRepo.listAll(),
    taskRepo.listAll(),
    activityRepo.listAll(),
    channelNoteRepo.listAll(),
    importBatchRepo.listAll(),
    videoReviewRepo.listAll(),
  ]);

  return {
    exportedAt: new Date().toISOString(),
    version: 4,
    channels,
    videos,
    scriptVersions,
    thumbnails,
    assets,
    competitors,
    competitorVideos,
    channelSnapshots,
    tasks,
    activityLogs,
    channelNotes,
    importBatches,
    videoReviews,
  };
}

export async function importDataFromJson(bundle: Partial<StudioExportBundle>): Promise<number> {
  const uid = requireUid();
  let count = 0;

  const writeGroup = async (collectionName: string, items: unknown[] | undefined) => {
    if (!Array.isArray(items) || items.length === 0) return;
    // Chunk into batches of 400 to respect Firestore batch limit (500)
    for (let i = 0; i < items.length; i += 400) {
      const batch = createTrackedWriteBatch(db);
      const chunk = items.slice(i, i + 400);
      for (const raw of chunk) {
        if (!raw || typeof raw !== 'object') continue;
        const record = raw as Record<string, unknown>;
        const id = typeof record.id === 'string' && record.id.length > 0
          ? record.id
          : `imp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const { id: _id, createdAt: _c, updatedAt: _u, userId: _uid, ...rest } = record;
        batch.set(doc(db, collectionName, id), {
          ...stripUndefined(rest),
          userId: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        count += 1;
      }
      await batch.commit();
    }
  };

  await writeGroup('channels', bundle.channels);
  await writeGroup('videos', bundle.videos);
  await writeGroup('scriptVersions', bundle.scriptVersions);
  await writeGroup('thumbnails', bundle.thumbnails);
  await writeGroup('assets', bundle.assets);
  await writeGroup('competitors', bundle.competitors);
  await writeGroup('competitorVideos', bundle.competitorVideos);
  await writeGroup('channelSnapshots', bundle.channelSnapshots);
  await writeGroup('tasks', bundle.tasks);
  await writeGroup('activityLogs', bundle.activityLogs);
  await writeGroup('channelNotes', bundle.channelNotes);
  await writeGroup('importBatches', bundle.importBatches);
  await writeGroup('videoReviews', bundle.videoReviews);

  return count;
}
