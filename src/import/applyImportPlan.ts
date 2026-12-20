import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type DocumentData,
} from 'firebase/firestore';
import {
  attachPermissionSummary,
  createTrackedWriteBatch,
  diagnoseChannelUpdateFailure,
  diagnoseScriptVersionCreateFailure,
  diagnoseVideoCreateFailure,
  isPermissionDeniedError,
  logPermissionDenied,
  type TrackedBatchEntry,
  type TrackedWriteBatch,
} from '@/src/data/firestoreDebug';
import { hydrateEntity, requireUid, stripUndefined } from '@/src/data/firestoreHelpers';
import { EMPTY_CHECKLIST } from '@/src/lib/constants';
import { db } from '@/src/lib/firebase';
import { generateId } from '@/src/lib/utils';
import type {
  Channel,
  ChannelBibleDetails,
  ChannelNote,
  Competitor,
  ImportBatch,
  ImportBatchMergeRecord,
  ScriptVersion,
  Video,
  VideoChecklist,
  VideoResearchLink,
} from '@/src/types/models';
import {
  LIMITS,
  normalizeText,
  normalizeUrlForMatch,
  simpleHash,
  type ImportAction,
  type ImportPlan,
  type ImportPlanItem,
} from './notionTemplateV1';

const MAX_PARENTS_INITIAL = 8;
const MAX_WRITES_PER_BATCH = 100;
const UNDO_DELETE_BATCH_SIZE = 50;
const MAX_MERGED_BEFORE_ENTRIES = 300;
const MAX_BATCH_FILE_NAME_LEN = 200;
const MAX_BATCH_TEMPLATE_VERSION_LEN = 40;
const MAX_BIBLE_EXTRA_NOTES_LEN = 15000;
const MAX_CHANNEL_LANGUAGE_LEN = 40;
const MAX_BIBLE_LANGUAGE_LEN = 60;

const UNDO_DELETE_COLLECTIONS = [
  'videos',
  'scriptVersions',
  'competitors',
  'channelNotes',
  'thumbnails',
  'assets',
] as const;

export interface ApplyProgress {
  phase: 'preparing' | 'applying' | 'finalizing';
  label: string;
  completedItems: number;
  totalItems: number;
  batchSize: number;
}

export interface FailedApplyItem {
  itemId: string;
  title: string;
  destination: ImportPlanItem['destination'];
  reason: string;
}

export interface ApplyImportResult {
  batchId: string;
  fileName: string;
  created: number;
  merged: number;
  skipped: number;
  failed: FailedApplyItem[];
  countsByDestination: Record<string, number>;
  appliedAt: string;
}

export interface ApplyImportOptions {
  channel: Channel;
  plan: ImportPlan;
  selectedIds: Set<string>;
  actionOverrides: Record<string, ImportAction>;
  applyNotionLanguage: boolean;
  fileName: string;
  /** Optional subset of plan item IDs when retrying failed items. */
  onlyItemIds?: Set<string>;
  /** Reuse an existing batch ID when retrying failed items from the same run. */
  existingBatchId?: string;
  onProgress?: (progress: ApplyProgress) => void;
}

export interface UndoProgress {
  phase: 'scanning' | 'deleting' | 'restoring' | 'finalizing';
  label: string;
  done: number;
  total: number;
}

export interface UndoResult {
  batchId: string;
  deletedCount: number;
  restoredCount: number;
  skippedRestoreCount: number;
}

interface WriteOp {
  itemIds: string[];
  titles: string[];
  destinations: ImportPlanItem['destination'][];
  kind: 'created' | 'merged';
  destBucket: string;
  mergeRecord?: ImportBatchMergeRecord;
  execute: (batch: TrackedWriteBatch) => void;
}

interface ParentWriteGroup {
  parentKey: string;
  ops: WriteOp[];
}

function getEffectiveAction(
  item: ImportPlanItem,
  actionOverrides: Record<string, ImportAction>
): ImportAction {
  return actionOverrides[item.id] ?? item.action;
}

function formatErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  return String(err || 'Unknown Firestore error');
}

function isAccessLimitError(err: unknown): boolean {
  const msg = formatErrorMessage(err).toLowerCase();
  const code = (err as { code?: string } | null)?.code?.toLowerCase() || '';
  return (
    msg.includes('maximum number of document access') ||
    msg.includes('too many document access') ||
    msg.includes('too many get') ||
    msg.includes('resource-exhausted') ||
    msg.includes('exceeds the maximum') ||
    code === 'resource-exhausted'
  );
}

function cleanResearchLink(link: VideoResearchLink): Record<string, unknown> | null {
  const id = (link.id || '').trim().slice(0, 128);
  const label = (link.label || '').trim().slice(0, LIMITS.RESEARCH_LABEL_MAX);
  const url = (link.url || '').trim().slice(0, LIMITS.RESEARCH_URL_MAX);
  if (!id || !url) return null;
  const out: Record<string, unknown> = {
    id,
    label: label || url.slice(0, LIMITS.RESEARCH_LABEL_MAX),
    url,
  };
  if (typeof link.note === 'string' && link.note.trim().length > 0) {
    out.note = link.note.trim().slice(0, LIMITS.RESEARCH_NOTE_MAX);
  }
  return out;
}

function cleanResearchLinksArray(links: VideoResearchLink[] | undefined): Record<string, unknown>[] {
  if (!Array.isArray(links) || links.length === 0) return [];
  const seen = new Set<string>();
  const out: Record<string, unknown>[] = [];
  for (const link of links) {
    const cleaned = cleanResearchLink(link);
    if (!cleaned) continue;
    const normUrl = normalizeUrlForMatch(String(cleaned.url));
    if (seen.has(normUrl)) continue;
    seen.add(normUrl);
    out.push(cleaned);
    if (out.length >= LIMITS.RESEARCH_MAX_PER_VIDEO) break;
  }
  return out;
}

function sanitizeForFirestore(value: unknown): unknown {
  if (value === undefined) return null;
  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .filter((v) => v !== undefined)
      .map((v) => sanitizeForFirestore(v));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = sanitizeForFirestore(v);
      }
    }
    return out;
  }
  return null;
}

function appendTextSafely(existing: string | undefined, addition: string, maxLen: number): string {
  const cur = (existing || '').trim();
  const add = addition.trim();
  if (!add) return cur.slice(0, maxLen);
  if (!cur) return add.slice(0, maxLen);
  if (cur.includes(add)) return cur.slice(0, maxLen);
  return `${cur}\n\n${add}`.slice(0, maxLen);
}

function isScriptApprovedOrRecorded(status: string | undefined): boolean {
  const norm = normalizeText(status || '');
  return norm === 'approved' || norm === 'recorded';
}

function computeVideoHash(item: ImportPlanItem): string {
  const vd = item.videoData;
  return simpleHash(
    `${item.sourceDatabase}|${item.sourceName}|${vd?.sourceTopicId || ''}|${vd?.title || ''}|${vd?.hook || ''}|${vd?.angle || ''}`
  ).slice(0, 64);
}

function computeScriptHash(item: ImportPlanItem): string {
  const sd = item.scriptData;
  return simpleHash(
    `${item.sourceDatabase}|${item.sourceName}|${sd?.title || ''}|${sd?.body || ''}`
  ).slice(0, 64);
}

function computeCompetitorHash(item: ImportPlanItem): string {
  const cd = item.competitorData;
  return simpleHash(
    `${item.sourceDatabase}|${item.sourceName}|${cd?.url || ''}|${cd?.notes || ''}`
  ).slice(0, 64);
}

function computeNoteHash(item: ImportPlanItem): string {
  const nd = item.noteData;
  return simpleHash(
    `${item.sourceDatabase}|${item.sourceName}|${nd?.title || ''}|${nd?.body || ''}`
  ).slice(0, 64);
}

function isSafeString(val: unknown): val is string {
  return typeof val === 'string' && val.trim().length > 0;
}

function mergeBeforeRecords(
  existing: ImportBatchMergeRecord[],
  incoming: ImportBatchMergeRecord[]
): ImportBatchMergeRecord[] {
  const byKey = new Map<string, ImportBatchMergeRecord>();
  for (const rec of existing) {
    byKey.set(`${rec.collection}/${rec.id}`, rec);
  }
  for (const rec of incoming) {
    const key = `${rec.collection}/${rec.id}`;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, rec);
    } else {
      // Preserve earliest recorded value for each field on retry
      byKey.set(key, {
        collection: rec.collection,
        id: rec.id,
        before: {
          ...rec.before,
          ...prev.before,
        },
      });
    }
  }
  return Array.from(byKey.values()).slice(0, MAX_MERGED_BEFORE_ENTRIES);
}

function cleanTags(tags: string[] | undefined, maxCount = 50): string[] {
  if (!Array.isArray(tags)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    if (typeof raw !== 'string') continue;
    const t = raw.trim();
    if (!t) continue;
    const lower = t.toLowerCase();
    // Explicitly avoid adding the "legacy" tag during Notion import
    if (lower === 'legacy') continue;
    if (seen.has(lower)) continue;
    seen.add(lower);
    out.push(t.slice(0, 60));
    if (out.length >= maxCount) break;
  }
  return out;
}

function getSafeBatchFileName(raw: string): string {
  const cleaned = raw.trim() || 'Notion export';
  return cleaned.slice(0, MAX_BATCH_FILE_NAME_LEN);
}

function getSafeTemplateVersion(raw: string): string {
  const cleaned = raw.trim() || 'kuroframe-v1';
  return cleaned.slice(0, MAX_BATCH_TEMPLATE_VERSION_LEN);
}

function recordCount(counts: Record<string, number>, key: string, delta = 1) {
  counts[key] = (counts[key] || 0) + delta;
}

async function diagnoseAndLogSingleEntry(
  entry: TrackedBatchEntry,
  uid: string
): Promise<string> {
  let existingKeys: string[] | undefined;
  let ruleChecksFailed: string[] | undefined;

  if (entry.collection === 'channels' && entry.operation === 'update' && entry.data) {
    const diag = await diagnoseChannelUpdateFailure(db, entry.id, entry.data, uid);
    existingKeys = diag.existingKeys;
    ruleChecksFailed = diag.ruleChecksFailed;
  } else if (entry.collection === 'videos' && entry.operation === 'create' && entry.data) {
    ruleChecksFailed = diagnoseVideoCreateFailure(entry.id, entry.data, uid);
  } else if (entry.collection === 'scriptVersions' && entry.operation === 'create' && entry.data) {
    ruleChecksFailed = diagnoseScriptVersionCreateFailure(entry.id, entry.data, uid);
  }

  const { summary } = logPermissionDenied({
    collection: entry.collection,
    documentId: entry.id,
    operation: entry.operation,
    data: entry.data,
    existingKeys,
    ruleChecksFailed,
  });
  return summary;
}

/**
 * Commits parent-grouped write operations using batches capped at maxParents distinct
 * parent groups and MAX_WRITES_PER_BATCH writes. On Firestore document-access limit
 * or permission errors, automatically halves maxParents, then isolates a failing
 * parent group's ops sequentially (e.g. video before scriptVersions) so valid writes
 * still succeed and exact rule-check diagnostics are logged for the failing document.
 */
async function commitGroupsWithAutoShrink(
  groups: ParentWriteGroup[],
  totalItems: number,
  startingCompleted: number,
  uid: string,
  onProgress?: (progress: ApplyProgress) => void
): Promise<{
  created: number;
  merged: number;
  failed: FailedApplyItem[];
  countsByDestination: Record<string, number>;
  mergedBefore: ImportBatchMergeRecord[];
  completedItems: number;
}> {
  let maxParents = MAX_PARENTS_INITIAL;
  let index = 0;
  let created = 0;
  let merged = 0;
  let completedItems = startingCompleted;
  const failed: FailedApplyItem[] = [];
  const countsByDestination: Record<string, number> = {};
  const mergedBefore: ImportBatchMergeRecord[] = [];

  const pushOpFailures = (op: WriteOp, reason: string) => {
    for (let i = 0; i < op.itemIds.length; i++) {
      failed.push({
        itemId: op.itemIds[i],
        title: op.titles[i] || op.itemIds[i],
        destination: op.destinations[i] || 'videos',
        reason,
      });
    }
  };

  while (index < groups.length) {
    const chunkGroups: ParentWriteGroup[] = [];
    let writeCount = 0;

    while (index + chunkGroups.length < groups.length && chunkGroups.length < maxParents) {
      const candidate = groups[index + chunkGroups.length];
      if (chunkGroups.length > 0 && writeCount + candidate.ops.length > MAX_WRITES_PER_BATCH) {
        break;
      }
      chunkGroups.push(candidate);
      writeCount += candidate.ops.length;
    }

    const batch = createTrackedWriteBatch(db);
    const chunkOps: WriteOp[] = [];
    for (const grp of chunkGroups) {
      for (const op of grp.ops) {
        op.execute(batch);
        chunkOps.push(op);
      }
    }

    const itemCountInChunk = chunkOps.reduce((sum, op) => sum + op.itemIds.length, 0);
    onProgress?.({
      phase: 'applying',
      label: `Writing ${chunkGroups.length} group${chunkGroups.length === 1 ? '' : 's'} (${chunkOps.length} write${chunkOps.length === 1 ? '' : 's'})…`,
      completedItems,
      totalItems,
      batchSize: maxParents,
    });

    const willRetryOrSplit = chunkGroups.length > 1 || chunkOps.length > 1;
    try {
      await batch.commit({ silent: true });
      for (const op of chunkOps) {
        if (op.kind === 'created') created += 1;
        else merged += 1;
        recordCount(countsByDestination, op.destBucket, 1);
        if (op.mergeRecord) mergedBefore.push(op.mergeRecord);
      }
      index += chunkGroups.length;
      completedItems += itemCountInChunk;
      onProgress?.({
        phase: 'applying',
        label: `Applied ${completedItems} of ${totalItems} item${totalItems === 1 ? '' : 's'}…`,
        completedItems,
        totalItems,
        batchSize: maxParents,
      });
    } catch (err) {
      if (isAccessLimitError(err) && chunkGroups.length > 1) {
        maxParents = Math.max(1, Math.floor(maxParents / 2));
        onProgress?.({
          phase: 'applying',
          label: `Rules lookup limit hit — reducing batch size to ${maxParents} and retrying…`,
          completedItems,
          totalItems,
          batchSize: maxParents,
        });
        continue;
      }

      if (chunkGroups.length > 1) {
        // Isolate the failing group by halving batch size so valid groups still succeed
        maxParents = Math.max(1, Math.floor(maxParents / 2));
        continue;
      }

      if (willRetryOrSplit && chunkOps.length > 1) {
        // Single parent group with multiple ops (e.g. video + scriptVersions) failed.
        // Retry sequentially so the parent doc is written before dependent child ops
        // and any permission-denied error identifies the exact collection & document.
        let parentFailedReason: string | null = null;
        for (let oi = 0; oi < chunkOps.length; oi++) {
          const op = chunkOps[oi];
          if (parentFailedReason && op.destBucket === 'scripts') {
            pushOpFailures(op, `Parent video write failed: ${parentFailedReason}`);
            continue;
          }
          const singleBatch = createTrackedWriteBatch(db);
          op.execute(singleBatch);
          try {
            await singleBatch.commit({ silent: true });
            if (op.kind === 'created') created += 1;
            else merged += 1;
            recordCount(countsByDestination, op.destBucket, 1);
            if (op.mergeRecord) mergedBefore.push(op.mergeRecord);
          } catch (singleErr) {
            let reason = formatErrorMessage(singleErr);
            if (isPermissionDeniedError(singleErr)) {
              const entry = singleBatch.getEntries()[0];
              if (entry) {
                const summary = await diagnoseAndLogSingleEntry(entry, uid);
                reason = formatErrorMessage(attachPermissionSummary(singleErr, summary));
              }
            }
            pushOpFailures(op, reason);
            if (oi === 0 && op.destBucket === 'videos') {
              parentFailedReason = reason;
            }
          }
        }
        index += 1;
        completedItems += itemCountInChunk;
        continue;
      }

      // Single isolated op failed — diagnose and record its items as failed
      let reason = formatErrorMessage(err);
      if (isPermissionDeniedError(err)) {
        const entries = batch.getEntries();
        if (entries.length === 1) {
          const summary = await diagnoseAndLogSingleEntry(entries[0], uid);
          reason = formatErrorMessage(attachPermissionSummary(err, summary));
        } else {
          const { payload, summary } = logPermissionDenied({
            collection: entries[0]?.collection || 'unknown',
            documentId: entries.length === 1 ? entries[0].id : null,
            operation: 'batch_commit',
            entries: [...entries],
          });
          reason = formatErrorMessage(attachPermissionSummary(err, summary, payload.fields));
        }
      }
      for (const op of chunkOps) {
        pushOpFailures(op, reason);
      }
      index += 1;
      completedItems += itemCountInChunk;
    }
  }

  return {
    created,
    merged,
    failed,
    countsByDestination,
    mergedBefore,
    completedItems,
  };
}

export async function listImportBatchesForChannel(channelId: string): Promise<ImportBatch[]> {
  const uid = requireUid();
  const q = query(
    collection(db, 'importBatches'),
    where('userId', '==', uid),
    where('channelId', '==', channelId),
    limit(100)
  );
  const snap = await getDocs(q);
  const rows = snap.docs.map((d) => hydrateEntity<ImportBatch>(d.id, d.data()));
  rows.sort((a, b) => {
    const aTime = a.appliedAt || a.createdAt || '';
    const bTime = b.appliedAt || b.createdAt || '';
    return bTime.localeCompare(aTime);
  });
  return rows;
}

export async function applyImportPlan(options: ApplyImportOptions): Promise<ApplyImportResult> {
  const uid = requireUid();
  const {
    channel,
    plan,
    selectedIds,
    actionOverrides,
    applyNotionLanguage,
    fileName,
    onlyItemIds,
    existingBatchId,
    onProgress,
  } = options;

  const candidateItems = plan.items.filter((item) => {
    if (!selectedIds.has(item.id)) return false;
    if (onlyItemIds && !onlyItemIds.has(item.id)) return false;
    if (item.blockingError) return false;
    return getEffectiveAction(item, actionOverrides) !== 'skip';
  });

  const totalItems = candidateItems.length;
  onProgress?.({
    phase: 'preparing',
    label: 'Loading existing channel records for idempotency and merges…',
    completedItems: 0,
    totalItems,
    batchSize: MAX_PARENTS_INITIAL,
  });

  // Fetch fresh snapshots scoped by userId (and channelId where present)
  const [freshChannelSnap, videosSnap, competitorsSnap, notesSnap, scriptsSnap] = await Promise.all([
    getDoc(doc(db, 'channels', channel.id)),
    getDocs(
      query(
        collection(db, 'videos'),
        where('userId', '==', uid),
        where('channelId', '==', channel.id),
        limit(1000)
      )
    ),
    getDocs(
      query(
        collection(db, 'competitors'),
        where('userId', '==', uid),
        where('channelId', '==', channel.id),
        limit(1000)
      )
    ),
    getDocs(
      query(
        collection(db, 'channelNotes'),
        where('userId', '==', uid),
        where('channelId', '==', channel.id),
        limit(1000)
      )
    ),
    getDocs(query(collection(db, 'scriptVersions'), where('userId', '==', uid), limit(1500))),
  ]);

  const freshChannel: Channel = freshChannelSnap.exists()
    ? hydrateEntity<Channel>(freshChannelSnap.id, freshChannelSnap.data())
    : channel;

  const existingVideos = videosSnap.docs.map((d) => hydrateEntity<Video>(d.id, d.data()));
  const existingVideoById = new Map(existingVideos.map((v) => [v.id, v]));
  const existingVideoHashes = new Map<string, Video>();
  for (const v of existingVideos) {
    if (isSafeString(v.notionHash)) existingVideoHashes.set(v.notionHash, v);
  }

  const existingCompetitors = competitorsSnap.docs.map((d) =>
    hydrateEntity<Competitor>(d.id, d.data())
  );
  const existingCompetitorHashes = new Set<string>();
  const existingCompetitorUrls = new Set<string>();
  for (const c of existingCompetitors) {
    if (isSafeString(c.notionHash)) existingCompetitorHashes.add(c.notionHash);
    if (isSafeString(c.url)) existingCompetitorUrls.add(normalizeUrlForMatch(c.url));
  }

  const existingNotes = notesSnap.docs.map((d) => hydrateEntity<ChannelNote>(d.id, d.data()));
  const existingNoteHashes = new Set<string>();
  for (const n of existingNotes) {
    if (isSafeString(n.notionHash)) existingNoteHashes.add(n.notionHash);
  }

  const allUserScripts = scriptsSnap.docs.map((d) => hydrateEntity<ScriptVersion>(d.id, d.data()));
  const existingScriptHashes = new Set<string>();
  const maxVersionByVideoId = new Map<string, number>();
  for (const sc of allUserScripts) {
    if (existingVideoById.has(sc.videoId) && isSafeString(sc.notionHash)) {
      existingScriptHashes.add(sc.notionHash);
    }
    const curMax = maxVersionByVideoId.get(sc.videoId) || 0;
    if (typeof sc.version === 'number' && sc.version > curMax) {
      maxVersionByVideoId.set(sc.videoId, sc.version);
    }
  }

  // Step 1: Create importBatches doc first (or load existing on retry)
  const batchId = existingBatchId || generateId('imp');
  const safeFileName = getSafeBatchFileName(fileName);
  const safeTemplateVersion = getSafeTemplateVersion(plan.templateVersion);

  let priorMergedBefore: ImportBatchMergeRecord[] = [];
  let priorCounts: Record<string, number> = {};

  if (existingBatchId) {
    const existingBatchSnap = await getDoc(doc(db, 'importBatches', existingBatchId));
    if (existingBatchSnap.exists()) {
      const data = existingBatchSnap.data() as DocumentData;
      priorMergedBefore = Array.isArray(data.mergedBefore)
        ? (data.mergedBefore as ImportBatchMergeRecord[])
        : [];
      priorCounts =
        data.counts && typeof data.counts === 'object'
          ? { ...(data.counts as Record<string, number>) }
          : {};
    }
  } else {
    const batchPayload: Record<string, unknown> = {
      userId: uid,
      channelId: freshChannel.id,
      fileName: safeFileName,
      templateVersion: safeTemplateVersion,
      status: 'applied',
      counts: {},
      mergedBefore: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'importBatches', batchId), batchPayload);
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        const { payload, summary } = logPermissionDenied({
          collection: 'importBatches',
          documentId: batchId,
          operation: 'create',
          data: batchPayload,
        });
        throw attachPermissionSummary(error, summary, payload.fields);
      }
      throw error;
    }
  }

  let skipped = 0;
  let completedItems = 0;
  let totalCreated = 0;
  let totalMerged = 0;
  const totalFailed: FailedApplyItem[] = [];
  const totalCountsByDest: Record<string, number> = { ...priorCounts };
  let collectedMergedBefore: ImportBatchMergeRecord[] = [...priorMergedBefore];

  const flushBatchSnapshot = async (finalStatusDate?: string) => {
    const finalCounts: Record<string, number> = {
      ...totalCountsByDest,
      created: (priorCounts.created || 0) + totalCreated,
      merged: (priorCounts.merged || 0) + totalMerged,
      skipped: (priorCounts.skipped || 0) + skipped,
      failed: totalFailed.length,
    };
    const updatePayload: Record<string, unknown> = {
      status: 'applied',
      counts: finalCounts,
      mergedBefore: collectedMergedBefore.slice(0, MAX_MERGED_BEFORE_ENTRIES),
      updatedAt: serverTimestamp(),
    };
    if (finalStatusDate) {
      updatePayload.appliedAt = finalStatusDate;
    }
    try {
      await updateDoc(doc(db, 'importBatches', batchId), updatePayload);
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        const { payload, summary } = logPermissionDenied({
          collection: 'importBatches',
          documentId: batchId,
          operation: 'update',
          data: updatePayload,
        });
        throw attachPermissionSummary(error, summary, payload.fields);
      }
      throw error;
    }
  };

  try {

  // Partition checked items by destination
  const channelItems = candidateItems.filter((i) => i.destination === 'channel_settings');
  const videoItems = candidateItems.filter((i) => i.destination === 'videos' && i.videoData);
  const researchItems = candidateItems.filter(
    (i) => i.destination === 'research_links' && i.researchLinkData
  );
  const scriptItems = candidateItems.filter((i) => i.destination === 'scripts' && i.scriptData);
  const competitorItems = candidateItems.filter(
    (i) => i.destination === 'competitors' && i.competitorData
  );
  const noteItems = candidateItems.filter((i) => i.destination === 'channel_notes' && i.noteData);

  // Also map all plan video keys -> video title/existing id for lookups even if unchecked
  const planVideoItemByKey = new Map<string, ImportPlanItem>();
  for (const item of plan.items) {
    if (item.destination === 'videos' && item.videoData) {
      planVideoItemByKey.set(item.videoData.key, item);
    }
  }

  // -------------------------------------------------------------------------
  // Step 2: CHANNEL SETTINGS (write order #1)
  // -------------------------------------------------------------------------
  const channelGroups: ParentWriteGroup[] = [];
  for (const item of channelItems) {
    const fields = item.channelFields || [];
    const patch: Record<string, unknown> = {};
    const before: Record<string, unknown> = {};

    const curBible: ChannelBibleDetails = freshChannel.bibleDetails
      ? { ...freshChannel.bibleDetails }
      : {};
    let nextBible: ChannelBibleDetails | null = null;
    const ensureNextBible = () => {
      if (!nextBible) nextBible = { ...curBible };
      return nextBible;
    };

    for (const fp of fields) {
      if (fp.field === 'pillars' && fp.mode === 'fill') {
        const curPillars = Array.isArray(freshChannel.pillars) ? freshChannel.pillars : [];
        if (curPillars.length === 0 && fp.proposedValue.trim()) {
          const parsedPillars = fp.proposedValue
            .split(',')
            .map((p) => p.trim().slice(0, LIMITS.CHANNEL_PILLAR_LEN_MAX))
            .filter(Boolean)
            .slice(0, LIMITS.CHANNEL_PILLARS_MAX);
          if (parsedPillars.length > 0) {
            before.pillars = Array.isArray(freshChannel.pillars) ? [...freshChannel.pillars] : null;
            patch.pillars = parsedPillars;
          }
        }
      } else if (fp.field === 'bibleDetails.language') {
        const curBibleLang = (curBible.language || '').trim();
        const curTopLang = (freshChannel.language || '').trim();
        const proposed = fp.proposedValue.trim();
        if (!proposed) continue;

        const shouldSet =
          fp.mode === 'fill'
            ? !curBibleLang && !curTopLang
            : fp.mode === 'overwrite'
            ? applyNotionLanguage
            : false;

        if (shouldSet) {
          const b = ensureNextBible();
          b.language = proposed.slice(0, MAX_BIBLE_LANGUAGE_LEN);
          const nextTopLang = proposed.slice(0, MAX_CHANNEL_LANGUAGE_LEN);
          if (curTopLang !== nextTopLang) {
            before.language = freshChannel.language || '';
            patch.language = nextTopLang;
          }
        }
      } else if (fp.field === 'bibleDetails.targetAudience' && fp.mode === 'fill') {
        if (!(curBible.targetAudience || '').trim() && fp.proposedValue.trim()) {
          ensureNextBible().targetAudience = fp.proposedValue.trim().slice(0, 2000);
        }
      } else if (fp.field === 'bibleDetails.thumbnailStyle' && fp.mode === 'fill') {
        if (!(curBible.thumbnailStyle || '').trim() && fp.proposedValue.trim()) {
          ensureNextBible().thumbnailStyle = fp.proposedValue.trim().slice(0, 2000);
        }
      } else if (fp.field === 'bibleDetails.extraNotes' && fp.proposedValue.trim()) {
        const existingExtra = (curBible.extraNotes || '').trim();
        const addition = fp.proposedValue.trim();
        if (!existingExtra.includes(addition)) {
          ensureNextBible().extraNotes = appendTextSafely(
            existingExtra,
            addition,
            MAX_BIBLE_EXTRA_NOTES_LEN
          );
        }
      }
    }

    if (nextBible) {
      before.bibleDetails = freshChannel.bibleDetails
        ? (sanitizeForFirestore(freshChannel.bibleDetails) as Record<string, unknown>)
        : null;
      patch.bibleDetails = sanitizeForFirestore(nextBible);
    }

    if (Object.keys(patch).length === 0) {
      skipped += 1;
      completedItems += 1;
      continue;
    }

    channelGroups.push({
      parentKey: `channel:${freshChannel.id}`,
      ops: [
        {
          itemIds: [item.id],
          titles: [item.title],
          destinations: ['channel_settings'],
          kind: 'merged',
          destBucket: 'channelSettings',
          mergeRecord: {
            collection: 'channels',
            id: freshChannel.id,
            before,
          },
          execute: (batch) => {
            batch.update(doc(db, 'channels', freshChannel.id), {
              ...patch,
              updatedAt: serverTimestamp(),
            });
          },
        },
      ],
    });
  }

  if (channelGroups.length > 0) {
    const res = await commitGroupsWithAutoShrink(
      channelGroups,
      totalItems,
      completedItems,
      uid,
      onProgress
    );
    totalCreated += res.created;
    totalMerged += res.merged;
    totalFailed.push(...res.failed);
    completedItems = res.completedItems;
    for (const [k, v] of Object.entries(res.countsByDestination)) {
      recordCount(totalCountsByDest, k, v);
    }
    collectedMergedBefore = mergeBeforeRecords(collectedMergedBefore, res.mergedBefore);
  }

  // -------------------------------------------------------------------------
  // Step 3: VIDEOS + RESEARCH LINKS + SCRIPT VERSIONS (write order #2, #3, #4)
  // Bundle each video with its scripts in the SAME parent group.
  // -------------------------------------------------------------------------
  const resolvedVideoIdByPlanKey = new Map<string, string>();
  const videoWritePlanByTargetId = new Map<
    string,
    {
      targetVideoId: string;
      isNew: boolean;
      existingVideo?: Video;
      videoItem?: ImportPlanItem;
      checkedResearchLinks: VideoResearchLink[];
      researchItems: ImportPlanItem[];
      scripts: ImportPlanItem[];
    }
  >();

  // 3a. Process selected video items
  const seenVideoHashes = new Set<string>();
  for (const item of videoItems) {
    const vd = item.videoData!;
    const vHash = computeVideoHash(item);

    // Idempotency check by notionHash (existing Firestore docs or earlier in this batch)
    const alreadyImported = existingVideoHashes.get(vHash);
    if (alreadyImported || seenVideoHashes.has(vHash)) {
      if (alreadyImported) resolvedVideoIdByPlanKey.set(vd.key, alreadyImported.id);
      skipped += 1;
      completedItems += 1;
      continue;
    }
    seenVideoHashes.add(vHash);

    const action = getEffectiveAction(item, actionOverrides);
    const matchedExisting =
      action === 'merge' && vd.matchedExistingVideoId
        ? existingVideoById.get(vd.matchedExistingVideoId)
        : undefined;

    if (action === 'merge' && matchedExisting) {
      resolvedVideoIdByPlanKey.set(vd.key, matchedExisting.id);
      videoWritePlanByTargetId.set(matchedExisting.id, {
        targetVideoId: matchedExisting.id,
        isNew: false,
        existingVideo: matchedExisting,
        videoItem: item,
        checkedResearchLinks: [],
        researchItems: [],
        scripts: [],
      });
    } else {
      const newId = generateId('vid');
      resolvedVideoIdByPlanKey.set(vd.key, newId);
      videoWritePlanByTargetId.set(newId, {
        targetVideoId: newId,
        isNew: true,
        videoItem: item,
        checkedResearchLinks: [],
        researchItems: [],
        scripts: [],
      });
    }
  }

  // Also allow linking scripts/research to already-imported videos (same notionHash)
  for (const item of plan.items) {
    if (item.destination !== 'videos' || !item.videoData) continue;
    const vd = item.videoData;
    if (resolvedVideoIdByPlanKey.has(vd.key)) continue;
    const vHash = computeVideoHash(item);
    const alreadyImported = existingVideoHashes.get(vHash);
    if (alreadyImported) {
      resolvedVideoIdByPlanKey.set(vd.key, alreadyImported.id);
    } else if (vd.matchedExistingVideoId && existingVideoById.has(vd.matchedExistingVideoId)) {
      resolvedVideoIdByPlanKey.set(vd.key, vd.matchedExistingVideoId);
    }
  }

  // 3b. Attach ONLY checked research_links items
  for (const rItem of researchItems) {
    const rd = rItem.researchLinkData!;
    const targetVideoId = resolvedVideoIdByPlanKey.get(rd.videoKey);
    if (!targetVideoId) {
      const planV = planVideoItemByKey.get(rd.videoKey);
      totalFailed.push({
        itemId: rItem.id,
        title: rItem.title,
        destination: 'research_links',
        reason: `Target video "${planV?.title || rd.videoTitle}" was not imported or does not exist.`,
      });
      completedItems += 1;
      continue;
    }

    let bucket = videoWritePlanByTargetId.get(targetVideoId);
    if (!bucket) {
      const existingVid = existingVideoById.get(targetVideoId);
      if (!existingVid) {
        totalFailed.push({
          itemId: rItem.id,
          title: rItem.title,
          destination: 'research_links',
          reason: `Target video "${rd.videoTitle}" could not be found.`,
        });
        completedItems += 1;
        continue;
      }
      bucket = {
        targetVideoId,
        isNew: false,
        existingVideo: existingVid,
        checkedResearchLinks: [],
        researchItems: [],
        scripts: [],
      };
      videoWritePlanByTargetId.set(targetVideoId, bucket);
    }
    bucket.checkedResearchLinks.push(rd.link);
    bucket.researchItems.push(rItem);
  }

  // 3c. Attach checked script items (with idempotency check by notionHash)
  const seenScriptHashes = new Set<string>();
  for (const sItem of scriptItems) {
    const sd = sItem.scriptData!;
    const sHash = computeScriptHash(sItem);

    if (existingScriptHashes.has(sHash) || seenScriptHashes.has(sHash)) {
      skipped += 1;
      completedItems += 1;
      continue;
    }
    seenScriptHashes.add(sHash);

    let targetVideoId: string | null = null;
    if (sd.linkedVideoKind === 'existing' && sd.existingVideoId) {
      targetVideoId = existingVideoById.has(sd.existingVideoId) ? sd.existingVideoId : null;
    } else if (sd.linkedVideoKind === 'plan' && sd.videoKey) {
      targetVideoId = resolvedVideoIdByPlanKey.get(sd.videoKey) || null;
    }

    if (!targetVideoId) {
      totalFailed.push({
        itemId: sItem.id,
        title: sItem.title,
        destination: 'scripts',
        reason: sd.videoTitle
          ? `Linked video "${sd.videoTitle}" was not imported or does not exist.`
          : 'No linked video selected for this script. Choose a linked video and retry.',
      });
      completedItems += 1;
      continue;
    }

    let bucket = videoWritePlanByTargetId.get(targetVideoId);
    if (!bucket) {
      const existingVid = existingVideoById.get(targetVideoId);
      if (!existingVid) {
        totalFailed.push({
          itemId: sItem.id,
          title: sItem.title,
          destination: 'scripts',
          reason: `Linked video "${sd.videoTitle || targetVideoId}" could not be found.`,
        });
        completedItems += 1;
        continue;
      }
      bucket = {
        targetVideoId,
        isNew: false,
        existingVideo: existingVid,
        checkedResearchLinks: [],
        researchItems: [],
        scripts: [],
      };
      videoWritePlanByTargetId.set(targetVideoId, bucket);
    }
    bucket.scripts.push(sItem);
  }

  // 3d. Build parent-grouped write ops for videos + scripts
  const videoAndScriptGroups: ParentWriteGroup[] = [];
  const nowIso = new Date().toISOString();

  for (const bucket of videoWritePlanByTargetId.values()) {
    const ops: WriteOp[] = [];
    const hasApprovedOrRecordedScript = bucket.scripts.some((si) =>
      isScriptApprovedOrRecorded(si.scriptData?.scriptStatus)
    );

    if (bucket.isNew && bucket.videoItem?.videoData) {
      const item = bucket.videoItem;
      const vd = bucket.videoItem.videoData;
      const vHash = computeVideoHash(item);

      const checklist: VideoChecklist = {
        ...EMPTY_CHECKLIST,
        scriptDone: hasApprovedOrRecordedScript,
      };

      const cleanedLinks = cleanResearchLinksArray(bucket.checkedResearchLinks);
      const videoDoc: Record<string, unknown> = {
        userId: uid,
        channelId: freshChannel.id,
        title: vd.title.trim().slice(0, LIMITS.VIDEO_TITLE_MAX) || 'Untitled video',
        titleOptions: [],
        stage: vd.stage,
        stageChangedAt: nowIso,
        stageHistory: [{ stage: vd.stage, at: nowIso }],
        priority: vd.priority,
        tags: cleanTags(vd.tags),
        checklist,
        source: 'notion',
        importBatchId: batchId,
        notionHash: vHash,
      };

      if (isSafeString(vd.hook)) videoDoc.hook = vd.hook.trim().slice(0, LIMITS.VIDEO_HOOK_MAX);
      if (isSafeString(vd.angle)) videoDoc.angle = vd.angle.trim().slice(0, LIMITS.VIDEO_ANGLE_MAX);
      if (isSafeString(vd.pillar)) videoDoc.pillar = vd.pillar.trim().slice(0, LIMITS.VIDEO_PILLAR_MAX);
      if (isSafeString(vd.batchTag)) videoDoc.batchTag = vd.batchTag.trim().slice(0, 64);
      if (vd.format === 'long' || vd.format === 'short') videoDoc.format = vd.format;
      if (typeof vd.targetLength === 'number' && vd.targetLength >= 0 && vd.targetLength <= 1440) {
        videoDoc.targetLength = vd.targetLength;
      }
      if (isSafeString(vd.referenceUrl)) videoDoc.referenceUrl = vd.referenceUrl.trim().slice(0, 500);
      if (isSafeString(vd.publishAt)) videoDoc.publishAt = vd.publishAt.trim().slice(0, 64);
      if (isSafeString(vd.publishedAt)) videoDoc.publishedAt = vd.publishedAt.trim().slice(0, 64);
      if (isSafeString(vd.youtubeUrl)) videoDoc.youtubeUrl = vd.youtubeUrl.trim().slice(0, 300);
      if (isSafeString(vd.notes)) videoDoc.notes = vd.notes.trim().slice(0, LIMITS.VIDEO_NOTES_MAX);
      if (isSafeString(vd.editNotes)) videoDoc.editNotes = vd.editNotes.trim().slice(0, LIMITS.VIDEO_EDIT_NOTES_MAX);
      if (cleanedLinks.length > 0) videoDoc.researchLinks = cleanedLinks;

      const attachedItemIds = [item.id, ...bucket.researchItems.map((r) => r.id)];
      const attachedTitles = [item.title, ...bucket.researchItems.map((r) => r.title)];
      const attachedDests: ImportPlanItem['destination'][] = [
        'videos',
        ...bucket.researchItems.map(() => 'research_links' as const),
      ];

      ops.push({
        itemIds: attachedItemIds,
        titles: attachedTitles,
        destinations: attachedDests,
        kind: 'created',
        destBucket: 'videos',
        execute: (batch) => {
          batch.set(doc(db, 'videos', bucket.targetVideoId), {
            ...stripUndefined(videoDoc),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        },
      });
    } else if (bucket.existingVideo) {
      const ex = bucket.existingVideo;
      const patch: Record<string, unknown> = {};
      const before: Record<string, unknown> = {};

      const setIfEmpty = (
        field: keyof Video,
        value: unknown,
        maxStrLen?: number
      ) => {
        const cur = ex[field];
        const isEmpty =
          cur === undefined ||
          cur === null ||
          (typeof cur === 'string' && cur.trim().length === 0) ||
          (Array.isArray(cur) && cur.length === 0);
        if (!isEmpty) return;

        if (typeof value === 'string') {
          const trimmed = value.trim();
          if (!trimmed) return;
          before[field] = cur === undefined ? null : cur;
          patch[field] = maxStrLen ? trimmed.slice(0, maxStrLen) : trimmed;
        } else if (typeof value === 'number' && Number.isFinite(value)) {
          before[field] = cur === undefined ? null : cur;
          patch[field] = value;
        }
      };

      const itemIdsForUpdate: string[] = [];
      const titlesForUpdate: string[] = [];
      const destsForUpdate: ImportPlanItem['destination'][] = [];

      if (bucket.videoItem?.videoData) {
        const vd = bucket.videoItem.videoData;
        const vHash = computeVideoHash(bucket.videoItem);

        setIfEmpty('hook', vd.hook, LIMITS.VIDEO_HOOK_MAX);
        setIfEmpty('angle', vd.angle, LIMITS.VIDEO_ANGLE_MAX);
        setIfEmpty('pillar', vd.pillar, LIMITS.VIDEO_PILLAR_MAX);
        setIfEmpty('batchTag', vd.batchTag, 64);
        if (vd.format === 'long' || vd.format === 'short') {
          setIfEmpty('format', vd.format);
        }
        if (typeof vd.targetLength === 'number' && vd.targetLength >= 0 && vd.targetLength <= 1440) {
          setIfEmpty('targetLength', vd.targetLength);
        }
        setIfEmpty('referenceUrl', vd.referenceUrl, 500);
        setIfEmpty('publishAt', vd.publishAt, 64);
        setIfEmpty('publishedAt', vd.publishedAt, 64);
        setIfEmpty('youtubeUrl', vd.youtubeUrl, 300);

        if (isSafeString(vd.notes)) {
          const nextNotes = appendTextSafely(ex.notes, vd.notes, LIMITS.VIDEO_NOTES_MAX);
          if (nextNotes !== (ex.notes || '').trim()) {
            before.notes = ex.notes === undefined ? null : ex.notes;
            patch.notes = nextNotes;
          }
        }
        if (isSafeString(vd.editNotes)) {
          const nextEditNotes = appendTextSafely(
            ex.editNotes,
            vd.editNotes,
            LIMITS.VIDEO_EDIT_NOTES_MAX
          );
          if (nextEditNotes !== (ex.editNotes || '').trim()) {
            before.editNotes = ex.editNotes === undefined ? null : ex.editNotes;
            patch.editNotes = nextEditNotes;
          }
        }

        // Merge tags without removing existing tags or adding "legacy"
        const incomingTags = cleanTags(vd.tags);
        if (incomingTags.length > 0) {
          const existingTags = Array.isArray(ex.tags) ? ex.tags : [];
          const existingLower = new Set(existingTags.map((t) => t.toLowerCase()));
          const additions = incomingTags.filter((t) => !existingLower.has(t.toLowerCase()));
          if (additions.length > 0) {
            before.tags = [...existingTags];
            patch.tags = [...existingTags, ...additions].slice(0, 50);
          }
        }

        // Store notionHash on merged video for idempotency if not already set.
        // Do NOT set importBatchId on merged existing videos so Undo restores fields
        // instead of deleting a pre-existing video document.
        if (!isSafeString(ex.notionHash)) {
          before.notionHash = ex.notionHash === undefined ? null : ex.notionHash;
          patch.notionHash = vHash;
        }

        itemIdsForUpdate.push(bucket.videoItem.id);
        titlesForUpdate.push(bucket.videoItem.title);
        destsForUpdate.push('videos');
      }

      // Merge checked research links (dedupe by URL, max 100)
      if (bucket.checkedResearchLinks.length > 0) {
        const curLinks = Array.isArray(ex.researchLinks) ? ex.researchLinks : [];
        const existingUrls = new Set(curLinks.map((l) => normalizeUrlForMatch(l.url)));
        const mergedLinks = cleanResearchLinksArray([
          ...curLinks,
          ...bucket.checkedResearchLinks,
        ]);
        const addedAny = bucket.checkedResearchLinks.some(
          (l) => l.url && !existingUrls.has(normalizeUrlForMatch(l.url))
        );
        if (addedAny && mergedLinks.length > 0) {
          before.researchLinks = Array.isArray(ex.researchLinks)
            ? (sanitizeForFirestore(ex.researchLinks) as unknown[])
            : null;
          patch.researchLinks = mergedLinks;
        }
        for (const rItem of bucket.researchItems) {
          itemIdsForUpdate.push(rItem.id);
          titlesForUpdate.push(rItem.title);
          destsForUpdate.push('research_links');
        }
      }

      // Flip checklist.scriptDone to true if an approved/recorded script was attached
      if (hasApprovedOrRecordedScript && ex.checklist && !ex.checklist.scriptDone) {
        before.checklist = sanitizeForFirestore(ex.checklist);
        patch.checklist = {
          ...ex.checklist,
          scriptDone: true,
        };
      }

      if (Object.keys(patch).length > 0) {
        ops.push({
          itemIds: itemIdsForUpdate.length > 0 ? itemIdsForUpdate : [],
          titles: titlesForUpdate.length > 0 ? titlesForUpdate : [],
          destinations: destsForUpdate.length > 0 ? destsForUpdate : [],
          kind: 'merged',
          destBucket: bucket.videoItem ? 'videos' : 'researchLinks',
          mergeRecord: {
            collection: 'videos',
            id: ex.id,
            before,
          },
          execute: (batch) => {
            batch.update(doc(db, 'videos', ex.id), {
              ...stripUndefined(patch),
              updatedAt: serverTimestamp(),
            });
          },
        });
      } else if (itemIdsForUpdate.length > 0) {
        // Nothing changed on merge (already populated / duplicate research URLs)
        skipped += itemIdsForUpdate.length;
        completedItems += itemIdsForUpdate.length;
      }
    }

    // Order scripts so chosen "latest" in any duplicate group gets the HIGHEST version number
    if (bucket.scripts.length > 0) {
      const sortedScripts = [...bucket.scripts].sort((a, b) => {
        const aLatest = a.scriptData?.isChosenLatest ? 1 : 0;
        const bLatest = b.scriptData?.isChosenLatest ? 1 : 0;
        if (aLatest !== bLatest) return aLatest - bLatest;
        return a.title.localeCompare(b.title);
      });

      let nextVersion = (maxVersionByVideoId.get(bucket.targetVideoId) || 0) + 1;
      for (const sItem of sortedScripts) {
        const sd = sItem.scriptData!;
        const sHash = computeScriptHash(sItem);
        const scriptId = generateId('scr');
        const versionNum = nextVersion++;

        // NOTE: scriptVersions schema has NO channelId field in firestore.rules
        const scriptDoc: Record<string, unknown> = {
          userId: uid,
          videoId: bucket.targetVideoId,
          body: (sd.body || '').slice(0, LIMITS.SCRIPT_BODY_MAX),
          version: versionNum,
          source: 'notion',
          label: (sd.label || sd.title || `Imported v${versionNum}`).slice(0, 120),
          importBatchId: batchId,
          notionHash: sHash,
        };

        ops.push({
          itemIds: [sItem.id],
          titles: [sItem.title],
          destinations: ['scripts'],
          kind: 'created',
          destBucket: 'scripts',
          execute: (batch) => {
            batch.set(doc(db, 'scriptVersions', scriptId), {
              ...scriptDoc,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          },
        });
      }
      maxVersionByVideoId.set(bucket.targetVideoId, nextVersion - 1);
    }

    if (ops.length > 0) {
      videoAndScriptGroups.push({
        parentKey: `video:${bucket.targetVideoId}`,
        ops,
      });
    }
  }

  if (videoAndScriptGroups.length > 0) {
    const res = await commitGroupsWithAutoShrink(
      videoAndScriptGroups,
      totalItems,
      completedItems,
      uid,
      onProgress
    );
    totalCreated += res.created;
    totalMerged += res.merged;
    totalFailed.push(...res.failed);
    completedItems = res.completedItems;
    for (const [k, v] of Object.entries(res.countsByDestination)) {
      recordCount(totalCountsByDest, k, v);
    }
    collectedMergedBefore = mergeBeforeRecords(collectedMergedBefore, res.mergedBefore);
  }

  // -------------------------------------------------------------------------
  // Step 4: COMPETITORS (write order #5)
  // -------------------------------------------------------------------------
  const competitorGroups: ParentWriteGroup[] = [];
  for (const item of competitorItems) {
    const cd = item.competitorData!;
    const cHash = computeCompetitorHash(item);
    const normUrl = cd.url ? normalizeUrlForMatch(cd.url) : '';

    if (existingCompetitorHashes.has(cHash) || (normUrl && existingCompetitorUrls.has(normUrl))) {
      skipped += 1;
      completedItems += 1;
      continue;
    }

    existingCompetitorHashes.add(cHash);
    if (normUrl) existingCompetitorUrls.add(normUrl);

    const compId = generateId('cmp');
    const compDoc: Record<string, unknown> = {
      userId: uid,
      channelId: freshChannel.id,
      name: cd.name.trim().slice(0, 140) || 'Competitor',
      url: (cd.url || '').trim().slice(0, 500),
      subscriberCount: 0,
      medianViews: 0,
      watchlist: Boolean(cd.watchlist),
      source: 'notion',
      importBatchId: batchId,
      notionHash: cHash,
    };
    if (isSafeString(cd.notes)) {
      compDoc.notes = cd.notes.trim().slice(0, LIMITS.COMPETITOR_NOTES_MAX);
    }

    competitorGroups.push({
      parentKey: `comp:${compId}`,
      ops: [
        {
          itemIds: [item.id],
          titles: [item.title],
          destinations: ['competitors'],
          kind: 'created',
          destBucket: 'competitors',
          execute: (batch) => {
            batch.set(doc(db, 'competitors', compId), {
              ...compDoc,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          },
        },
      ],
    });
  }

  if (competitorGroups.length > 0) {
    const res = await commitGroupsWithAutoShrink(
      competitorGroups,
      totalItems,
      completedItems,
      uid,
      onProgress
    );
    totalCreated += res.created;
    totalMerged += res.merged;
    totalFailed.push(...res.failed);
    completedItems = res.completedItems;
    for (const [k, v] of Object.entries(res.countsByDestination)) {
      recordCount(totalCountsByDest, k, v);
    }
    collectedMergedBefore = mergeBeforeRecords(collectedMergedBefore, res.mergedBefore);
  }

  // -------------------------------------------------------------------------
  // Step 5: CHANNEL NOTES (write order #6)
  // -------------------------------------------------------------------------
  const noteGroups: ParentWriteGroup[] = [];
  for (const item of noteItems) {
    const nd = item.noteData!;
    const nHash = computeNoteHash(item);

    if (existingNoteHashes.has(nHash)) {
      skipped += 1;
      completedItems += 1;
      continue;
    }
    existingNoteHashes.add(nHash);

    const noteId = generateId('note');
    const noteDoc: Record<string, unknown> = {
      userId: uid,
      channelId: freshChannel.id,
      title: nd.title.trim().slice(0, LIMITS.CHANNEL_NOTE_TITLE_MAX) || 'Imported note',
      body: (nd.body || '').slice(0, LIMITS.CHANNEL_NOTE_BODY_MAX),
      tags: cleanTags(nd.tags, 20),
      source: 'notion',
      importBatchId: batchId,
      notionHash: nHash,
    };

    noteGroups.push({
      parentKey: `note:${noteId}`,
      ops: [
        {
          itemIds: [item.id],
          titles: [item.title],
          destinations: ['channel_notes'],
          kind: 'created',
          destBucket: 'channelNotes',
          execute: (batch) => {
            batch.set(doc(db, 'channelNotes', noteId), {
              ...noteDoc,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          },
        },
      ],
    });
  }

  if (noteGroups.length > 0) {
    const res = await commitGroupsWithAutoShrink(
      noteGroups,
      totalItems,
      completedItems,
      uid,
      onProgress
    );
    totalCreated += res.created;
    totalMerged += res.merged;
    totalFailed.push(...res.failed);
    completedItems = res.completedItems;
    for (const [k, v] of Object.entries(res.countsByDestination)) {
      recordCount(totalCountsByDest, k, v);
    }
    collectedMergedBefore = mergeBeforeRecords(collectedMergedBefore, res.mergedBefore);
  }

  // Count research links that were folded into video creates/merges in this run
  const failedIds = new Set(totalFailed.map((f) => f.itemId));
  const standaloneResearchVideoIds = new Set<string>();
  for (const bucket of videoWritePlanByTargetId.values()) {
    if (!bucket.videoItem && bucket.researchItems.length > 0) {
      for (const r of bucket.researchItems) standaloneResearchVideoIds.add(r.id);
    }
  }
  const foldedResearchSucceeded = researchItems.filter(
    (ri) => !failedIds.has(ri.id) && !standaloneResearchVideoIds.has(ri.id)
  ).length;
  if (foldedResearchSucceeded > 0) {
    recordCount(totalCountsByDest, 'researchLinks', foldedResearchSucceeded);
  }

  // Step 6: Finalize importBatches document
  onProgress?.({
    phase: 'finalizing',
    label: 'Saving import batch history…',
    completedItems: totalItems,
    totalItems,
    batchSize: MAX_PARENTS_INITIAL,
  });

  const appliedAt = new Date().toISOString();
  await flushBatchSnapshot(appliedAt);

  return {
    batchId,
    fileName: safeFileName,
    created: totalCreated,
    merged: totalMerged,
    skipped,
    failed: totalFailed,
    countsByDestination: totalCountsByDest,
    appliedAt,
  };
  } catch (err) {
    // Preserve partial progress & mergedBefore snapshots so Undo can still revert succeeded writes
    try {
      await flushBatchSnapshot(new Date().toISOString());
    } catch {
      // Keep original error if snapshot flush also fails
    }
    throw err;
  }
}

export async function undoImportBatch(
  batch: ImportBatch,
  onProgress?: (progress: UndoProgress) => void
): Promise<UndoResult> {
  const uid = requireUid();

  onProgress?.({
    phase: 'scanning',
    label: 'Finding documents created by this import…',
    done: 0,
    total: UNDO_DELETE_COLLECTIONS.length,
  });

  const docsToDelete: { collectionName: string; id: string }[] = [];
  let scanned = 0;

  for (const colName of UNDO_DELETE_COLLECTIONS) {
    const q = query(
      collection(db, colName),
      where('userId', '==', uid),
      where('importBatchId', '==', batch.id),
      limit(1000)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      docsToDelete.push({ collectionName: colName, id: d.id });
    }
    scanned += 1;
    onProgress?.({
      phase: 'scanning',
      label: `Scanned ${colName}…`,
      done: scanned,
      total: UNDO_DELETE_COLLECTIONS.length,
    });
  }

  // Delete created docs in small batches
  let deletedCount = 0;
  for (let i = 0; i < docsToDelete.length; i += UNDO_DELETE_BATCH_SIZE) {
    const chunk = docsToDelete.slice(i, i + UNDO_DELETE_BATCH_SIZE);
    const wb = createTrackedWriteBatch(db);
    for (const entry of chunk) {
      wb.delete(doc(db, entry.collectionName, entry.id));
    }
    await wb.commit();
    deletedCount += chunk.length;
    onProgress?.({
      phase: 'deleting',
      label: `Deleted ${deletedCount} of ${docsToDelete.length} imported document${docsToDelete.length === 1 ? '' : 's'}…`,
      done: deletedCount,
      total: docsToDelete.length,
    });
  }

  // Restore saved pre-merge snapshots (skip docs that no longer exist)
  const deletedSet = new Set(docsToDelete.map((d) => `${d.collectionName}/${d.id}`));
  const mergeRecords = Array.isArray(batch.mergedBefore) ? batch.mergedBefore : [];
  let restoredCount = 0;
  let skippedRestoreCount = 0;

  for (let i = 0; i < mergeRecords.length; i++) {
    const rec = mergeRecords[i];
    if (!rec?.collection || !rec?.id || !rec.before || typeof rec.before !== 'object') {
      skippedRestoreCount += 1;
      continue;
    }
    if (deletedSet.has(`${rec.collection}/${rec.id}`)) {
      skippedRestoreCount += 1;
      continue;
    }

    onProgress?.({
      phase: 'restoring',
      label: `Restoring ${rec.collection} record ${i + 1} of ${mergeRecords.length}…`,
      done: i + 1,
      total: mergeRecords.length,
    });

    const ref = doc(db, rec.collection, rec.id);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      skippedRestoreCount += 1;
      continue;
    }

    const restorePatch: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    for (const [key, val] of Object.entries(rec.before)) {
      restorePatch[key] = val === null ? deleteField() : val;
    }
    try {
      await updateDoc(ref, restorePatch);
    } catch (error) {
      if (isPermissionDeniedError(error)) {
        const { payload, summary } = logPermissionDenied({
          collection: rec.collection,
          documentId: rec.id,
          operation: 'update',
          data: restorePatch,
        });
        throw attachPermissionSummary(error, summary, payload.fields);
      }
      throw error;
    }
    restoredCount += 1;
  }

  onProgress?.({
    phase: 'finalizing',
    label: 'Marking import batch as undone…',
    done: 1,
    total: 1,
  });

  const undoPayload: Record<string, unknown> = {
    status: 'undone',
    undoneAt: new Date().toISOString(),
    updatedAt: serverTimestamp(),
  };
  try {
    await updateDoc(doc(db, 'importBatches', batch.id), undoPayload);
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      const { payload, summary } = logPermissionDenied({
        collection: 'importBatches',
        documentId: batch.id,
        operation: 'update',
        data: undoPayload,
      });
      throw attachPermissionSummary(error, summary, payload.fields);
    }
    throw error;
  }

  return {
    batchId: batch.id,
    deletedCount,
    restoredCount,
    skippedRestoreCount,
  };
}
