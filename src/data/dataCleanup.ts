import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  startAfter,
  where,
  type DocumentData,
  type DocumentReference,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '@/src/lib/firebase';
import {
  createTrackedWriteBatch,
  extractPermissionFields,
  extractPermissionSummary,
} from './firestoreDebug';
import { requireUid } from './firestoreHelpers';
import { clearQueuedIdeas } from './offlineQueue';

/**
 * All user-owned Firestore collections ordered child-first so dependent
 * records are removed before parent records.
 */
export const ALL_COLLECTIONS_DELETE_ORDER = [
  'sharedLinks',
  'activityLogs',
  'scriptVersions',
  'thumbnails',
  'videoReviews',
  'competitorVideos',
  'channelSnapshots',
  'tasks',
  'assets',
  'channelNotes',
  'importBatches',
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
    sharedLinks: 0,
    activityLogs: 0,
    scriptVersions: 0,
    thumbnails: 0,
    videoReviews: 0,
    competitorVideos: 0,
    channelSnapshots: 0,
    tasks: 0,
    assets: 0,
    channelNotes: 0,
    importBatches: 0,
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
    const batch = createTrackedWriteBatch(db);
    for (const ref of chunk) {
      batch.delete(ref);
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        colName,
        extractPermissionFields(error),
        extractPermissionSummary(error)
      );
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

      const batch = createTrackedWriteBatch(db);
      for (const docSnap of snap.docs) {
        batch.delete(docSnap.ref);
      }
      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(
          error,
          OperationType.DELETE,
          colName,
          extractPermissionFields(error),
          extractPermissionSummary(error)
        );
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

  // Track demo channel/video IDs first so linked sharedLinks (which do not carry isDemo)
  // can be removed without leaving orphaned public snapshots.
  const demoChannelIds = new Set<string>();
  const demoVideoIds = new Set<string>();

  const scanOrder: StudioCollectionName[] = [
    ...ALL_COLLECTIONS_DELETE_ORDER.filter((c) => c !== 'sharedLinks'),
  ];

  const collectDemoRefs = async (colName: StudioCollectionName) => {
    const refsToDelete: DocumentReference<DocumentData>[] = [];
    let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;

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
        const data = docSnap.data();
        if (isDemoDocument(docSnap.id, data)) {
          refsToDelete.push(docSnap.ref);
          if (colName === 'channels') demoChannelIds.add(docSnap.id);
          if (colName === 'videos') demoVideoIds.add(docSnap.id);
        }
      }

      lastDoc = snap.docs[snap.docs.length - 1];
      if (snap.size < BATCH_SIZE) break;
    }

    return refsToDelete;
  };

  const pendingByCol = new Map<StudioCollectionName, DocumentReference<DocumentData>[]>();
  for (const colName of scanOrder) {
    pendingByCol.set(colName, await collectDemoRefs(colName));
  }

  // Match sharedLinks belonging to demo channels, demo videos, or demo_ ID prefix
  const sharedLinkRefs: DocumentReference<DocumentData>[] = [];
  let lastShareDoc: QueryDocumentSnapshot<DocumentData> | null = null;
  for (let page = 0; page < MAX_PAGES_PER_COLLECTION; page += 1) {
    const q: Query<DocumentData> = lastShareDoc
      ? query(
          collection(db, 'sharedLinks'),
          where('userId', '==', uid),
          startAfter(lastShareDoc),
          limit(BATCH_SIZE)
        )
      : query(collection(db, 'sharedLinks'), where('userId', '==', uid), limit(BATCH_SIZE));
    let snap: QuerySnapshot<DocumentData>;
    try {
      snap = await getDocs(q);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'sharedLinks');
    }
    if (snap.empty) break;
    for (const docSnap of snap.docs) {
      const data = docSnap.data();
      const chId = typeof data.channelId === 'string' ? data.channelId : '';
      const vidId = typeof data.videoId === 'string' ? data.videoId : '';
      if (
        isDemoDocument(docSnap.id, data) ||
        (chId && demoChannelIds.has(chId)) ||
        (vidId && demoVideoIds.has(vidId))
      ) {
        sharedLinkRefs.push(docSnap.ref);
      }
    }
    lastShareDoc = snap.docs[snap.docs.length - 1];
    if (snap.size < BATCH_SIZE) break;
  }
  pendingByCol.set('sharedLinks', sharedLinkRefs);

  for (const colName of ALL_COLLECTIONS_DELETE_ORDER) {
    const refsToDelete = pendingByCol.get(colName) ?? [];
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

async function queryRefsByFieldValue(
  colName: StudioCollectionName,
  uid: string,
  field: string,
  value: string
): Promise<DocumentReference<DocumentData>[]> {
  const refs: DocumentReference<DocumentData>[] = [];
  let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;
  for (let page = 0; page < MAX_PAGES_PER_COLLECTION; page += 1) {
    const q: Query<DocumentData> = lastDoc
      ? query(
          collection(db, colName),
          where('userId', '==', uid),
          where(field, '==', value),
          startAfter(lastDoc),
          limit(BATCH_SIZE)
        )
      : query(
          collection(db, colName),
          where('userId', '==', uid),
          where(field, '==', value),
          limit(BATCH_SIZE)
        );
    let snap: QuerySnapshot<DocumentData>;
    try {
      snap = await getDocs(q);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colName);
    }
    if (snap.empty) break;
    for (const d of snap.docs) refs.push(d.ref);
    lastDoc = snap.docs[snap.docs.length - 1];
    if (snap.size < BATCH_SIZE) break;
  }
  return refs;
}

async function queryRefsByInField(
  colName: StudioCollectionName,
  uid: string,
  field: string,
  values: string[]
): Promise<DocumentReference<DocumentData>[]> {
  const refs: DocumentReference<DocumentData>[] = [];
  const seen = new Set<string>();
  const IN_CHUNK = 30;
  for (let i = 0; i < values.length; i += IN_CHUNK) {
    const chunk = values.slice(i, i + IN_CHUNK);
    if (chunk.length === 0) continue;
    let lastDoc: QueryDocumentSnapshot<DocumentData> | null = null;
    for (let page = 0; page < MAX_PAGES_PER_COLLECTION; page += 1) {
      const q: Query<DocumentData> = lastDoc
        ? query(
            collection(db, colName),
            where('userId', '==', uid),
            where(field, 'in', chunk),
            startAfter(lastDoc),
            limit(BATCH_SIZE)
          )
        : query(
            collection(db, colName),
            where('userId', '==', uid),
            where(field, 'in', chunk),
            limit(BATCH_SIZE)
          );
      let snap: QuerySnapshot<DocumentData>;
      try {
        snap = await getDocs(q);
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, colName);
      }
      if (snap.empty) break;
      for (const d of snap.docs) {
        if (!seen.has(d.id)) {
          seen.add(d.id);
          refs.push(d.ref);
        }
      }
      lastDoc = snap.docs[snap.docs.length - 1];
      if (snap.size < BATCH_SIZE) break;
    }
  }
  return refs;
}

/**
 * Deletes a channel and all related records across:
 * activityLogs, scriptVersions, thumbnails, competitorVideos,
 * channelSnapshots, tasks, assets, channelNotes, importBatches,
 * competitors, videos, and channels.
 */
export async function deleteChannelWithRelatedData(
  channelId: string,
  onProgress?: (progress: CleanupProgress) => void
): Promise<CleanupResult> {
  const uid = requireUid();
  const counts = emptyCounts();
  let totalDeleted = 0;

  const commitGroup = async (
    colName: StudioCollectionName,
    refs: DocumentReference<DocumentData>[]
  ) => {
    if (refs.length === 0) return;
    await commitRefDeletes(colName, refs, (chunkCount) => {
      counts[colName] += chunkCount;
      totalDeleted += chunkCount;
      onProgress?.({ collection: colName, deletedSoFar: totalDeleted });
    });
  };

  // Collect direct child refs first so we can resolve grandchild IDs
  const [
    videoRefs,
    competitorRefs,
    channelAssetRefs,
    channelShareRefs,
    snapshotRefs,
    taskRefs,
    noteRefs,
    importBatchRefs,
  ] = await Promise.all([
    queryRefsByFieldValue('videos', uid, 'channelId', channelId),
    queryRefsByFieldValue('competitors', uid, 'channelId', channelId),
    queryRefsByFieldValue('assets', uid, 'channelId', channelId),
    queryRefsByFieldValue('sharedLinks', uid, 'channelId', channelId),
    queryRefsByFieldValue('channelSnapshots', uid, 'channelId', channelId),
    queryRefsByFieldValue('tasks', uid, 'channelId', channelId),
    queryRefsByFieldValue('channelNotes', uid, 'channelId', channelId),
    queryRefsByFieldValue('importBatches', uid, 'channelId', channelId),
  ]);

  const videoIds = videoRefs.map((r) => r.id);
  const competitorIds = competitorRefs.map((r) => r.id);

  const [
    activityRefs,
    scriptRefs,
    thumbnailRefs,
    reviewRefs,
    videoAssetRefs,
    videoShareRefs,
    compVideoRefs,
  ] = await Promise.all([
    queryRefsByInField('activityLogs', uid, 'videoId', videoIds),
    queryRefsByInField('scriptVersions', uid, 'videoId', videoIds),
    queryRefsByInField('thumbnails', uid, 'videoId', videoIds),
    queryRefsByInField('videoReviews', uid, 'videoId', videoIds),
    queryRefsByInField('assets', uid, 'videoId', videoIds),
    queryRefsByInField('sharedLinks', uid, 'videoId', videoIds),
    queryRefsByInField('competitorVideos', uid, 'competitorId', competitorIds),
  ]);

  // Deduplicate assets and sharedLinks collected by channelId and by videoId
  const assetRefMap = new Map<string, DocumentReference<DocumentData>>();
  for (const r of channelAssetRefs) assetRefMap.set(r.id, r);
  for (const r of videoAssetRefs) assetRefMap.set(r.id, r);

  const shareRefMap = new Map<string, DocumentReference<DocumentData>>();
  for (const r of channelShareRefs) shareRefMap.set(r.id, r);
  for (const r of videoShareRefs) shareRefMap.set(r.id, r);

  // Child-first batched deletes
  await commitGroup('sharedLinks', Array.from(shareRefMap.values()));
  await commitGroup('activityLogs', activityRefs);
  await commitGroup('scriptVersions', scriptRefs);
  await commitGroup('thumbnails', thumbnailRefs);
  await commitGroup('videoReviews', reviewRefs);
  await commitGroup('competitorVideos', compVideoRefs);
  await commitGroup('channelSnapshots', snapshotRefs);
  await commitGroup('tasks', taskRefs);
  await commitGroup('assets', Array.from(assetRefMap.values()));
  await commitGroup('channelNotes', noteRefs);
  await commitGroup('importBatches', importBatchRefs);
  await commitGroup('competitors', competitorRefs);
  await commitGroup('videos', videoRefs);
  await commitGroup('channels', [doc(db, 'channels', channelId)]);

  return { totalDeleted, countsByCollection: counts };
}

