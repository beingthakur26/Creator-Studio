import {
  assetRepo,
  channelRepo,
  competitorRepo,
  competitorVideoRepo,
  snapshotRepo,
  taskRepo,
  videoRepo,
} from './repositories';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '@/src/lib/firebase';
import { requireUid, stripUndefined } from './firestoreHelpers';

export interface StudioExportBundle {
  exportedAt: string;
  version: number;
  channels: unknown[];
  videos: unknown[];
  assets: unknown[];
  competitors: unknown[];
  competitorVideos: unknown[];
  channelSnapshots: unknown[];
  tasks: unknown[];
}

export async function exportAllDataAsJson(): Promise<StudioExportBundle> {
  const [channels, videos, assets, competitors, competitorVideos, channelSnapshots, tasks] =
    await Promise.all([
      channelRepo.list(),
      videoRepo.listAll(),
      assetRepo.listAll(),
      competitorRepo.listAll(),
      competitorVideoRepo.listAll(),
      snapshotRepo.listAll(),
      taskRepo.listAll(),
    ]);

  return {
    exportedAt: new Date().toISOString(),
    version: 1,
    channels,
    videos,
    assets,
    competitors,
    competitorVideos,
    channelSnapshots,
    tasks,
  };
}

export async function importDataFromJson(bundle: Partial<StudioExportBundle>): Promise<number> {
  const uid = requireUid();
  let count = 0;

  const writeGroup = async (collectionName: string, items: unknown[] | undefined) => {
    if (!Array.isArray(items) || items.length === 0) return;
    // Chunk into batches of 400 to respect Firestore batch limit (500)
    for (let i = 0; i < items.length; i += 400) {
      const batch = writeBatch(db);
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
  await writeGroup('assets', bundle.assets);
  await writeGroup('competitors', bundle.competitors);
  await writeGroup('competitorVideos', bundle.competitorVideos);
  await writeGroup('channelSnapshots', bundle.channelSnapshots);
  await writeGroup('tasks', bundle.tasks);

  return count;
}
