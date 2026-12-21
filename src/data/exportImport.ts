import {
  activityRepo,
  assetRepo,
  channelNoteRepo,
  channelRepo,
  competitorRepo,
  competitorVideoRepo,
  importBatchRepo,
  scriptRepo,
  sharedLinkRepo,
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
import {
  IMPORT_COLLECTION_ORDER,
  planSafeImportBatches,
  validateAndNormalizeImportBundle,
  type ImportCollectionName,
  type ImportRecordError,
} from './exportImportUtils';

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
  sharedLinks?: unknown[];
}

export interface StudioImportReport {
  importedCount: number;
  skippedCount: number;
  errors: ImportRecordError[];
  byCollection: Record<ImportCollectionName, number>;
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
    sharedLinks,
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
    sharedLinkRepo.listAll(),
  ]);

  return {
    exportedAt: new Date().toISOString(),
    version: 5,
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
    sharedLinks,
  };
}

export async function importDataFromJsonDetailed(
  bundle: Partial<StudioExportBundle>
): Promise<StudioImportReport> {
  const uid = requireUid();
  const validation = validateAndNormalizeImportBundle(bundle as Record<string, unknown>);
  const errors: ImportRecordError[] = [...validation.errors];
  const byCollection = {} as Record<ImportCollectionName, number>;
  let importedCount = 0;

  for (const col of IMPORT_COLLECTION_ORDER) {
    byCollection[col] = 0;
    const records = validation.byCollection[col];
    if (!records || records.length === 0) continue;

    const batches = planSafeImportBatches(records);
    for (const chunk of batches) {
      const batch = createTrackedWriteBatch(db);
      for (const rec of chunk) {
        batch.set(doc(db, col, rec.id), {
          ...stripUndefined(rec.data),
          userId: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
        byCollection[col] += chunk.length;
        importedCount += chunk.length;
      } catch (batchErr) {
        // Isolate failing records so valid records in the same chunk are preserved
        for (const rec of chunk) {
          const single = createTrackedWriteBatch(db);
          single.set(doc(db, col, rec.id), {
            ...stripUndefined(rec.data),
            userId: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          try {
            await single.commit();
            byCollection[col] += 1;
            importedCount += 1;
          } catch (itemErr) {
            const msg = itemErr instanceof Error ? itemErr.message : String(batchErr);
            errors.push({
              collection: col,
              index: -1,
              id: rec.id,
              reason: msg.slice(0, 220),
            });
          }
        }
      }
    }
  }

  return {
    importedCount,
    skippedCount: errors.length,
    errors,
    byCollection,
  };
}

export async function importDataFromJson(bundle: Partial<StudioExportBundle>): Promise<number> {
  const report = await importDataFromJsonDetailed(bundle);
  return report.importedCount;
}
