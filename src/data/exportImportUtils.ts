/**
 * Pure validation, truncation, and safe Firestore batch-planning helpers for
 * Studio JSON export/import. Zero Firebase runtime dependency so it can be
 * thoroughly unit-tested in Node.
 */

export const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
export const MIN_SHARED_LINK_ID_LEN = 20;

/**
 * Firestore enforces a maximum of 20 get()/getAfter() document lookups per
 * security-rule evaluation of a single WriteBatch/transaction. We cap distinct
 * parent references per batch at 10 (leaving generous headroom) and total
 * writes per batch at 200.
 */
export const MAX_PARENTS_PER_BATCH = 10;
export const MAX_DOCS_PER_BATCH = 200;

export const IMPORT_COLLECTION_ORDER = [
  'channels',
  'videos',
  'scriptVersions',
  'thumbnails',
  'assets',
  'competitors',
  'competitorVideos',
  'channelSnapshots',
  'tasks',
  'activityLogs',
  'channelNotes',
  'importBatches',
  'videoReviews',
  'sharedLinks',
] as const;

export type ImportCollectionName = (typeof IMPORT_COLLECTION_ORDER)[number];

/** Parent FK field checked via getAfter() in firestore.rules on create/update */
const PARENT_LOOKUP_FIELD: Partial<Record<ImportCollectionName, string>> = {
  videos: 'channelId',
  scriptVersions: 'videoId',
  thumbnails: 'videoId',
  competitors: 'channelId',
  competitorVideos: 'competitorId',
  channelSnapshots: 'channelId',
  activityLogs: 'videoId',
  channelNotes: 'channelId',
  importBatches: 'channelId',
  videoReviews: 'videoId',
};

const REQUIRED_NON_EMPTY_STRINGS: Partial<Record<ImportCollectionName, readonly string[]>> = {
  channels: ['name', 'handle'],
  videos: ['channelId', 'title'],
  scriptVersions: ['videoId'],
  thumbnails: ['videoId'],
  assets: ['name'],
  competitors: ['channelId', 'name'],
  competitorVideos: ['competitorId', 'title'],
  channelSnapshots: ['channelId', 'date'],
  tasks: ['title'],
  activityLogs: ['videoId', 'message'],
  channelNotes: ['channelId', 'title'],
  importBatches: ['channelId', 'fileName'],
  videoReviews: ['channelId', 'videoId', 'reviewDate'],
  sharedLinks: ['title'],
};

const ALLOWED_FIELDS: Record<ImportCollectionName, ReadonlySet<string>> = {
  channels: new Set([
    'name', 'title', 'handle', 'youtubeChannelId', 'url', 'niche', 'language',
    'avatarUrl', 'bannerUrl', 'description', 'country', 'channelPublishedAt',
    'subscriberCount', 'hiddenSubscriberCount', 'viewCount', 'videoCount',
    'keywords', 'uploadsPlaylistId', 'autoLinks', 'manualLinks', 'bible',
    'bibleDetails', 'pillars', 'uploadsPerWeek', 'uploadDays',
    'preferredUploadTime', 'subscriberGoal', 'monthlyUploadsGoal', 'color',
    'status', 'lastSyncedAt', 'weeklyAiReview', 'weeklyAiReviewAt', 'stats', 'isDemo',
  ]),
  videos: new Set([
    'channelId', 'title', 'titleOptions', 'hook', 'summary', 'cta', 'angle',
    'targetLength', 'format', 'keywords', 'referenceUrl', 'score', 'researchLinks',
    'stage', 'stageChangedAt', 'stageHistory', 'priority', 'publishAt',
    'publishedAt', 'youtubeVideoId', 'youtubeUrl', 'thumbnailUrl', 'duration',
    'tags', 'description', 'editNotes', 'editSpecs', 'checklist', 'driveLink',
    'batchTag', 'notes', 'performance', 'performanceHistory', 'pillar', 'source',
    'importBatchId', 'notionHash', 'isDemo',
  ]),
  scriptVersions: new Set([
    'videoId', 'body', 'version', 'source', 'aiPrompt', 'label',
    'importBatchId', 'notionHash', 'isDemo',
  ]),
  thumbnails: new Set([
    'videoId', 'concept', 'textOverlay', 'imageUrl', 'externalLink', 'chosen',
    'source', 'importBatchId', 'isDemo',
  ]),
  assets: new Set([
    'channelId', 'videoId', 'name', 'type', 'link', 'notes', 'tags',
    'rightsStatus', 'sourceUrl', 'license', 'source', 'importBatchId', 'isDemo',
  ]),
  competitors: new Set([
    'channelId', 'youtubeChannelId', 'handle', 'name', 'url', 'avatarUrl',
    'uploadsPlaylistId', 'subscriberCount', 'hiddenSubscriberCount', 'totalViews',
    'medianViews', 'lastCheckedAt', 'notes', 'watchlist', 'source',
    'importBatchId', 'notionHash', 'isDemo',
  ]),
  competitorVideos: new Set([
    'competitorId', 'youtubeVideoId', 'title', 'thumbnailUrl', 'views', 'likes',
    'comments', 'engagementRate', 'viewsPerDay', 'medianViews', 'publishedAt',
    'outlierScore', 'isOutlier', 'isTrending', 'aiExplanation', 'saved', 'isDemo',
  ]),
  channelSnapshots: new Set([
    'channelId', 'date', 'subscribers', 'totalViews', 'videoCount', 'isDemo',
  ]),
  tasks: new Set(['title', 'channelId', 'videoId', 'dueDate', 'done', 'isDemo']),
  activityLogs: new Set(['videoId', 'type', 'message', 'isDemo']),
  channelNotes: new Set([
    'channelId', 'videoId', 'title', 'body', 'tags', 'source',
    'importBatchId', 'notionHash', 'isDemo',
  ]),
  importBatches: new Set([
    'channelId', 'fileName', 'templateVersion', 'status', 'counts',
    'mergedBefore', 'appliedAt', 'undoneAt', 'isDemo',
  ]),
  videoReviews: new Set([
    'channelId', 'videoId', 'window', 'reviewDate', 'views', 'impressions',
    'ctr', 'avgViewDurationSec', 'avgPercentageViewed', 'watchTimeHours',
    'subscribersGained', 'likes', 'comments', 'shares', 'trafficSourceMix',
    'retentionObservations', 'hypothesis', 'improvementAction', 'isDemo',
  ]),
  sharedLinks: new Set([
    'channelId', 'videoId', 'channelName', 'title', 'stage', 'hook', 'summary',
    'scriptBody', 'editNotes', 'editSpecs', 'thumbnailUrl', 'driveLink',
    'publishAt', 'includeScript', 'includeEditNotes', 'revoked', 'expiresAtMs',
  ]),
};

const STRING_LIMITS: Partial<Record<string, number>> = {
  name: 140,
  title: 240,
  handle: 80,
  youtubeChannelId: 80,
  youtubeVideoId: 64,
  url: 500,
  niche: 120,
  language: 40,
  avatarUrl: 500,
  bannerUrl: 1000,
  description: 8000,
  country: 16,
  channelPublishedAt: 64,
  keywords: 1000,
  uploadsPlaylistId: 128,
  bible: 15000,
  preferredUploadTime: 32,
  color: 16,
  lastSyncedAt: 64,
  weeklyAiReview: 8000,
  weeklyAiReviewAt: 64,
  hook: 2000,
  summary: 2000,
  cta: 500,
  angle: 500,
  referenceUrl: 500,
  stageChangedAt: 64,
  publishAt: 64,
  publishedAt: 64,
  youtubeUrl: 300,
  thumbnailUrl: 1000,
  duration: 32,
  editNotes: 10000,
  driveLink: 500,
  batchTag: 64,
  notes: 10000,
  pillar: 60,
  source: 20,
  notionHash: 64,
  body: 80000,
  aiPrompt: 2000,
  label: 120,
  concept: 1000,
  textOverlay: 200,
  externalLink: 1000,
  link: 1000,
  sourceUrl: 1000,
  license: 500,
  dueDate: 64,
  message: 500,
  fileName: 200,
  templateVersion: 40,
  appliedAt: 64,
  undoneAt: 64,
  trafficSourceMix: 2000,
  retentionObservations: 4000,
  hypothesis: 2000,
  improvementAction: 2000,
  channelName: 120,
  stage: 40,
  scriptBody: 80000,
  date: 32,
  reviewDate: 32,
};

const COLLECTION_FIELD_LIMITS: Partial<Record<ImportCollectionName, Record<string, number>>> = {
  channels: { name: 100, title: 100, url: 300, description: 5000 },
  videos: { title: 200, description: 8000 },
  competitors: { name: 140, notes: 2000 },
  competitorVideos: { title: 240, aiExplanation: 4000 },
  tasks: { title: 200 },
  channelNotes: { title: 200, body: 30000 },
  assets: { name: 140, notes: 2000 },
  sharedLinks: { title: 200 },
};

const ARRAY_LIMITS: Record<string, number> = {
  autoLinks: 50,
  manualLinks: 50,
  pillars: 12,
  uploadDays: 7,
  titleOptions: 50,
  keywords: 50,
  researchLinks: 100,
  stageHistory: 100,
  tags: 50,
  performanceHistory: 50,
  mergedBefore: 300,
};

export interface ImportRecordError {
  collection: ImportCollectionName;
  index: number;
  id?: string;
  reason: string;
}

export interface NormalizedImportRecord {
  collection: ImportCollectionName;
  id: string;
  data: Record<string, unknown>;
  parentId?: string;
}

export interface ImportValidationResult {
  validRecords: NormalizedImportRecord[];
  errors: ImportRecordError[];
  byCollection: Record<ImportCollectionName, NormalizedImportRecord[]>;
}

export function isValidFirestoreId(id: unknown): id is string {
  return typeof id === 'string' && VALID_ID_RE.test(id);
}

function getFieldMaxLen(col: ImportCollectionName, key: string): number | undefined {
  return COLLECTION_FIELD_LIMITS[col]?.[key] ?? STRING_LIMITS[key];
}

function generateSafeImportId(col: ImportCollectionName, index: number): string {
  const rand = Math.random().toString(36).slice(2, 10);
  if (col === 'sharedLinks') {
    return `sh_imp_${Date.now()}_${index}_${rand}`.slice(0, 64);
  }
  return `imp_${Date.now()}_${index}_${rand}`.slice(0, 64);
}

function sanitizeRecordData(
  col: ImportCollectionName,
  raw: Record<string, unknown>
): Record<string, unknown> {
  const allowed = ALLOWED_FIELDS[col];
  const out: Record<string, unknown> = {};

  for (const [key, val] of Object.entries(raw)) {
    if (!allowed.has(key) || val === undefined) continue;
    if (typeof val === 'string') {
      const maxLen = getFieldMaxLen(col, key);
      out[key] = maxLen !== undefined ? val.slice(0, maxLen) : val;
    } else if (Array.isArray(val)) {
      const maxItems = ARRAY_LIMITS[key] ?? (col === 'channelNotes' && key === 'tags' ? 20 : 100);
      const effectiveMax = col === 'channelNotes' && key === 'tags' ? 20 : maxItems;
      out[key] = val.slice(0, effectiveMax);
    } else {
      out[key] = val;
    }
  }

  // Ensure safe collection-specific defaults matching firestore.rules required fields
  if (col === 'sharedLinks') {
    out.includeScript = typeof out.includeScript === 'boolean' ? out.includeScript : false;
    out.includeEditNotes = typeof out.includeEditNotes === 'boolean' ? out.includeEditNotes : false;
    out.revoked = typeof out.revoked === 'boolean' ? out.revoked : false;
    out.expiresAtMs =
      typeof out.expiresAtMs === 'number' && Number.isFinite(out.expiresAtMs) && out.expiresAtMs >= 0
        ? Math.floor(out.expiresAtMs)
        : 0;
  }

  if (col === 'channelNotes' && !Array.isArray(out.tags)) {
    out.tags = [];
  }

  return out;
}

export function validateAndNormalizeImportBundle(
  bundle: Record<string, unknown>
): ImportValidationResult {
  const validRecords: NormalizedImportRecord[] = [];
  const errors: ImportRecordError[] = [];
  const byCollection = {} as Record<ImportCollectionName, NormalizedImportRecord[]>;

  for (const col of IMPORT_COLLECTION_ORDER) {
    byCollection[col] = [];
    const items = bundle[col];
    if (items === undefined) continue;
    if (!Array.isArray(items)) {
      errors.push({ collection: col, index: -1, reason: `Expected "${col}" to be an array.` });
      continue;
    }

    const requiredStrings = REQUIRED_NON_EMPTY_STRINGS[col] ?? [];
    const parentField = PARENT_LOOKUP_FIELD[col];

    for (let i = 0; i < items.length; i += 1) {
      const raw = items[i];
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        errors.push({ collection: col, index: i, reason: 'Record must be a plain object.' });
        continue;
      }

      const rec = raw as Record<string, unknown>;
      const rawId = rec.id;
      let id: string;

      if (rawId === undefined || rawId === '') {
        if (col === 'sharedLinks') {
          errors.push({
            collection: col,
            index: i,
            reason: 'sharedLinks record is missing a valid token ID (>= 20 chars).',
          });
          continue;
        }
        id = generateSafeImportId(col, i);
      } else if (!isValidFirestoreId(rawId)) {
        errors.push({
          collection: col,
          index: i,
          id: String(rawId).slice(0, 64),
          reason: 'Invalid document ID (must match ^[a-zA-Z0-9_-]{1,128}$).',
        });
        continue;
      } else if (col === 'sharedLinks' && rawId.length < MIN_SHARED_LINK_ID_LEN) {
        errors.push({
          collection: col,
          index: i,
          id: rawId,
          reason: `sharedLinks ID must be at least ${MIN_SHARED_LINK_ID_LEN} characters.`,
        });
        continue;
      } else {
        id = rawId;
      }

      const data = sanitizeRecordData(col, rec);

      let missingField: string | null = null;
      for (const req of requiredStrings) {
        const val = data[req];
        if (typeof val !== 'string' || val.trim().length === 0) {
          missingField = req;
          break;
        }
      }
      if (missingField) {
        errors.push({
          collection: col,
          index: i,
          id,
          reason: `Missing or empty required field "${missingField}".`,
        });
        continue;
      }

      let parentId: string | undefined;
      if (parentField) {
        const pVal = data[parentField];
        if (!isValidFirestoreId(pVal)) {
          errors.push({
            collection: col,
            index: i,
            id,
            reason: `Invalid parent reference "${parentField}".`,
          });
          continue;
        }
        parentId = pVal;
      }

      // Guard optional ID references if present
      if (data.channelId !== undefined && data.channelId !== '' && !isValidFirestoreId(data.channelId)) {
        errors.push({ collection: col, index: i, id, reason: 'Invalid optional "channelId".' });
        continue;
      }
      if (data.videoId !== undefined && data.videoId !== null && data.videoId !== '' && !isValidFirestoreId(data.videoId)) {
        errors.push({ collection: col, index: i, id, reason: 'Invalid optional "videoId".' });
        continue;
      }

      const normalized: NormalizedImportRecord = { collection: col, id, data, parentId };
      validRecords.push(normalized);
      byCollection[col].push(normalized);
    }
  }

  return { validRecords, errors, byCollection };
}

/**
 * Splits a single collection's normalized records into Firestore WriteBatch
 * chunks that respect BOTH total doc count and distinct parent lookup count
 * (preventing Firestore's 20 get()/getAfter() rule lookup limit error).
 */
export function planSafeImportBatches(
  records: NormalizedImportRecord[],
  options?: { maxParentsPerBatch?: number; maxDocsPerBatch?: number }
): NormalizedImportRecord[][] {
  const maxParents = Math.max(1, options?.maxParentsPerBatch ?? MAX_PARENTS_PER_BATCH);
  const maxDocs = Math.max(1, options?.maxDocsPerBatch ?? MAX_DOCS_PER_BATCH);

  const batches: NormalizedImportRecord[][] = [];
  let current: NormalizedImportRecord[] = [];
  let currentParents = new Set<string>();

  for (const record of records) {
    const needsNewParent = Boolean(record.parentId && !currentParents.has(record.parentId));
    const wouldExceedDocs = current.length >= maxDocs;
    const wouldExceedParents = needsNewParent && currentParents.size >= maxParents;

    if (current.length > 0 && (wouldExceedDocs || wouldExceedParents)) {
      batches.push(current);
      current = [];
      currentParents = new Set<string>();
    }

    current.push(record);
    if (record.parentId) {
      currentParents.add(record.parentId);
    }
  }

  if (current.length > 0) {
    batches.push(current);
  }

  return batches;
}
