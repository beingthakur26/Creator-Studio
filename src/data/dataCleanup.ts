import {
  collection,
  getDocs,
  limit,
  query,
  startAfter,
  where,
  writeBatch,
  type DocumentData,
  type DocumentReference,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '@/src/lib/firebase';
import { requireUid } from './firestoreHelpers';
import { clearQueuedIdeas } from './offlineQueue';

/**
 * All user-owned Firestore collections ordered child-first so dependent
 * records are removed before parent records.
 */
export const ALL_COLLECTIONS_DELETE_ORDER = [
  'activityLogs',
  'scriptVersions',
  'thumbnails',
  'competitorVideos',
  'channelSnapshots',
  'tasks',
  'assets',
  'competitors',
  'videos',
  'channels',
] as const;

export type StudioCollectionName = (typeof ALL_COLLECTIONS_DELETE_ORDER)[number];

export interface CleanupProgress {
  collection: StudioCollectionName;
  deletedSoFar: number;
}

export interface CleanupResult {
  totalDeleted: number;
  countsByCollection: Record<StudioCollectionName, number>;
}

const BATCH_SIZE = 400;
const MAX_PAGES_PER_COLLECTION = 50;

/**
 * Matches documents tagged with `isDemo: true` as well as legacy demo records
 * seeded before `isDemo` was introduced (all used the `demo_` ID prefix).
 */
export function isDemoDocument(id: string, data: DocumentData): boolean {
  return data.isDemo === true || id.startsWith('demo_');
}

function emptyCounts(): Record<StudioCollectionName, number> {
  return {
    activityLogs: 0,
    scriptVersions: 0,
    thumbnails: 0,
    competitorVideos: 0,
    channelSnapshots: 0,
    tasks: 0,
    assets: 0,
    competitors: 0,
    videos: 0,
    channels: 0,
  };
}

async function commitRefDeletes(
  colName: StudioCollectionName,
  refs: DocumentReference<DocumentData>[],
  onChunk?: (count: number) => void
): Promise<void> {
  for (let i = 0; i < refs.length; i += BATCH_SIZE) {
    const chunk = refs.slice(i, i + BATCH_SIZE);
    const batch = writeBatch(db);
    for (const ref of chunk) {
      batch.delete(ref);
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, colName);
    }
    onChunk?.(chunk.length);
  }
}

export async function deleteAllUserData(
  onProgress?: (progress: CleanupProgress) => void
): Promise<CleanupResult> {
  const uid = requireUid();
  const counts = emptyCounts();
  let totalDeleted = 0;

  for (const colName of ALL_COLLECTIONS_DELETE_ORDER) {
    for (let page = 0; page < MAX_PAGES_PER_COLLECTION; page += 1) {
      let snap;
      try {
        snap = await getDocs(
          query(collection(db, colName), where('userId', '==', uid), limit(BATCH_SIZE))
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, colName);
      }

      if (snap.empty) break;

      const batch = writeBatch(db);
      for (const docSnap of snap.docs) {
        batch.delete(docSnap.ref);
      }
      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, colName);
      }

      counts[colName] += snap.size;
      totalDeleted += snap.size;
      onProgress?.({ collection: colName, deletedSoFar: totalDeleted });

      if (snap.size < BATCH_SIZE) break;
    }
  }

  clearQueuedIdeas();
  return { totalDeleted, countsByCollection: counts };
}

export async function deleteDemoData(
  onProgress?: (progress: CleanupProgress) => void
): Promise<CleanupResult> {
  const uid = requireUid();
  const counts = emptyCounts();
  let totalDeleted = 0;

  for (const colName of ALL_COLLECTIONS_DELETE_ORDER) {
    const refsToDelete: DocumentReference<DocumentData>[] = [];
    let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;

    // Collect matching refs first so deleting never shifts pagination cursors
    for (let page = 0; page < MAX_PAGES_PER_COLLECTION; page += 1) {
      const q: Query<DocumentData> = lastDoc
        ? query(
            collection(db, colName),
            where('userId', '==', uid),
            startAfter(lastDoc),
            limit(BATCH_SIZE)
          )
        : query(collection(db, colName), where('userId', '==', uid), limit(BATCH_SIZE));

      let snap: QuerySnapshot<DocumentData>;
      try {
        snap = await getDocs(q);
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, colName);
      }

      if (snap.empty) break;

      for (const docSnap of snap.docs) {
        if (isDemoDocument(docSnap.id, docSnap.data())) {
          refsToDelete.push(docSnap.ref);
        }
      }

      lastDoc = snap.docs[snap.docs.length - 1];
      if (snap.size < BATCH_SIZE) break;
    }

    if (refsToDelete.length > 0) {
      await commitRefDeletes(colName, refsToDelete, (chunkCount) => {
        counts[colName] += chunkCount;
        totalDeleted += chunkCount;
        onProgress?.({ collection: colName, deletedSoFar: totalDeleted });
      });
    }
  }

  return { totalDeleted, countsByCollection: counts };
}
