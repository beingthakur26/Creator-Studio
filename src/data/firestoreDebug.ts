import {
  doc,
  getDoc,
  Timestamp,
  writeBatch,
  type DocumentReference,
  type Firestore,
  type WriteBatch,
} from 'firebase/firestore';

export type DebugWriteOperation = 'create' | 'update' | 'delete' | 'batch_commit';

export interface FieldDebugMeta {
  type: string;
  length?: number;
  value?: number | boolean | null;
}

export interface PermissionDebugPayload {
  collection: string;
  documentId: string | string[] | null;
  operation: DebugWriteOperation;
  fields: string[];
  fieldDetails: Record<string, FieldDebugMeta>;
  existingKeys?: string[];
  ruleChecksFailed?: string[];
}

export interface TrackedBatchEntry {
  collection: string;
  id: string;
  operation: 'create' | 'update' | 'delete';
  data?: Record<string, unknown> | null;
}

export const PERMISSION_SUMMARY_MARKER = '[permission-debug] ';

function isFirestoreFieldValue(val: object): boolean {
  if ('_methodName' in val && typeof (val as { _methodName?: unknown })._methodName === 'string') {
    return true;
  }
  const ctorName = val.constructor?.name || '';
  return ctorName.endsWith('FieldValueImpl') || ctorName === 'FieldValue';
}

/**
 * Returns non-sensitive type metadata for a field value.
 * Never returns string contents, secrets, or nested text bodies.
 */
export function describeFieldValue(val: unknown): FieldDebugMeta {
  if (val === null) return { type: 'null', value: null };
  if (val === undefined) return { type: 'undefined' };

  const kind = typeof val;
  if (kind === 'string') {
    return { type: 'string', length: (val as string).length };
  }
  if (kind === 'number') {
    return { type: 'number', value: val as number };
  }
  if (kind === 'boolean') {
    return { type: 'boolean', value: val as boolean };
  }
  if (Array.isArray(val)) {
    return { type: 'array', length: val.length };
  }
  if (kind === 'object') {
    const obj = val as object;
    if (obj instanceof Timestamp) return { type: 'timestamp' };
    if (obj instanceof Date) return { type: 'date' };
    if (isFirestoreFieldValue(obj)) return { type: 'FieldValue' };
    return { type: 'object', length: Object.keys(obj).length };
  }
  return { type: kind };
}

export function describeFields(
  data?: Record<string, unknown> | null
): Record<string, FieldDebugMeta> {
  const details: Record<string, FieldDebugMeta> = {};
  if (!data || typeof data !== 'object') return details;
  for (const key of Object.keys(data)) {
    details[key] = describeFieldValue(data[key]);
  }
  return details;
}

export function isPermissionDeniedError(error: unknown): boolean {
  if (!error) return false;
  const code = (error as { code?: unknown } | null)?.code;
  if (code === 'permission-denied') return true;
  const msg = error instanceof Error ? error.message : String(error);
  const lower = msg.toLowerCase();
  return lower.includes('permission-denied') || lower.includes('missing or insufficient permissions');
}

export function buildPermissionSummary(
  collection: string,
  operation: string,
  fields: string[]
): string {
  const fieldText = fields.length > 0 ? fields.join(', ') : '(none)';
  return `Collection: ${collection} · Operation: ${operation} · Fields: ${fieldText}`;
}

export function logPermissionDenied(input: {
  collection: string;
  documentId: string | string[] | null;
  operation: DebugWriteOperation;
  data?: Record<string, unknown> | null;
  entries?: TrackedBatchEntry[];
  existingKeys?: string[];
  ruleChecksFailed?: string[];
}): { payload: PermissionDebugPayload; summary: string } {
  let collection = input.collection;
  let documentId = input.documentId;
  let operation = input.operation;
  let fieldDetails: Record<string, FieldDebugMeta> = {};

  if (input.entries && input.entries.length > 0) {
    const uniqueCollections = Array.from(new Set(input.entries.map((e) => e.collection)));
    const uniqueOps = Array.from(new Set(input.entries.map((e) => e.operation)));
    collection = uniqueCollections.join(', ');
    documentId =
      input.entries.length === 1 ? input.entries[0].id : input.entries.map((e) => e.id);
    operation = uniqueOps.length === 1 ? uniqueOps[0] : 'batch_commit';

    for (const entry of input.entries) {
      if (!entry.data || typeof entry.data !== 'object') continue;
      for (const [key, val] of Object.entries(entry.data)) {
        const meta = describeFieldValue(val);
        const existing = fieldDetails[key];
        if (!existing) {
          fieldDetails[key] = meta;
        } else if (
          meta.length !== undefined &&
          (existing.length === undefined || meta.length > existing.length)
        ) {
          // Keep largest observed length across batch entries without storing values
          fieldDetails[key] = meta;
        }
      }
    }
  } else {
    fieldDetails = describeFields(input.data);
  }

  const fields = Object.keys(fieldDetails);
  const payload: PermissionDebugPayload = {
    collection,
    documentId,
    operation,
    fields,
    fieldDetails,
    ...(input.existingKeys ? { existingKeys: input.existingKeys } : {}),
    ...(input.ruleChecksFailed ? { ruleChecksFailed: input.ruleChecksFailed } : {}),
  };
  let summary = buildPermissionSummary(collection, operation, fields);
  if (input.ruleChecksFailed && input.ruleChecksFailed.length > 0) {
    summary += ` · Failed checks: ${input.ruleChecksFailed.join('; ')}`;
  }

  console.error('Firestore permission-denied debug:', payload);
  return { payload, summary };
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]+$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;
const AUTO_LINK_TYPES = new Set([
  'instagram',
  'discord',
  'x',
  'facebook',
  'tiktok',
  'website',
  'email',
]);
const BIBLE_DETAIL_MAX: Record<string, number> = {
  tone: 2000,
  scriptStructure: 4000,
  bannedTopics: 2000,
  titleStyle: 2000,
  thumbnailStyle: 2000,
  ctaTemplate: 2000,
  language: 60,
  targetAudience: 2000,
  extraNotes: 15000,
};
const ALLOWED_CHANNEL_UPDATE_KEYS = new Set([
  'name', 'title', 'handle', 'youtubeChannelId', 'url', 'niche', 'language',
  'avatarUrl', 'bannerUrl', 'description', 'country', 'channelPublishedAt',
  'subscriberCount', 'hiddenSubscriberCount', 'viewCount', 'videoCount',
  'keywords', 'uploadsPlaylistId', 'autoLinks', 'manualLinks', 'bible',
  'bibleDetails', 'pillars', 'uploadsPerWeek', 'uploadDays',
  'preferredUploadTime', 'subscriberGoal', 'monthlyUploadsGoal', 'color',
  'status', 'lastSyncedAt', 'weeklyAiReview', 'weeklyAiReviewAt', 'stats',
  'updatedAt',
]);

function checkOptStr(data: Record<string, unknown>, key: string, maxLen: number, failed: string[]) {
  if (!(key in data)) return;
  const v = data[key];
  if (typeof v !== 'string') failed.push(`${key}: expected string, got ${v === null ? 'null' : typeof v}`);
  else if (v.length > maxLen) failed.push(`${key}: len ${v.length} > ${maxLen}`);
}

function checkOptNonNegNum(data: Record<string, unknown>, key: string, failed: string[]) {
  if (!(key in data)) return;
  const v = data[key];
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) {
    failed.push(`${key}: expected non-neg number, got ${v === null ? 'null' : typeof v}`);
  }
}

function checkOptBool(data: Record<string, unknown>, key: string, failed: string[]) {
  if (!(key in data)) return;
  if (typeof data[key] !== 'boolean') {
    failed.push(`${key}: expected boolean, got ${data[key] === null ? 'null' : typeof data[key]}`);
  }
}

/**
 * Reads the existing channel doc (read-only) after a permission-denied update and checks
 * the merged shape against every constraint in firestore.rules `isValidChannel`.
 * Never returns or logs string values, URLs, or text bodies.
 */
export async function diagnoseChannelUpdateFailure(
  firestore: Firestore,
  channelId: string,
  patch: Record<string, unknown>,
  uid: string
): Promise<{ existingKeys?: string[]; ruleChecksFailed: string[] }> {
  const failed: string[] = [];
  let existingData: Record<string, unknown> | null = null;
  try {
    const snap = await getDoc(doc(firestore, 'channels', channelId));
    if (!snap.exists()) {
      return { ruleChecksFailed: ['existing doc does not exist'] };
    }
    existingData = snap.data() as Record<string, unknown>;
  } catch {
    return { ruleChecksFailed: ['could not read existing doc for diagnosis'] };
  }

  const existingKeys = Object.keys(existingData);
  const merged: Record<string, unknown> = { ...existingData, ...patch };

  for (const key of Object.keys(patch)) {
    if (!ALLOWED_CHANNEL_UPDATE_KEYS.has(key)) {
      failed.push(`patch.${key}: not in update hasOnly`);
    }
  }
  if (!VALID_ID_RE.test(channelId) || channelId.length > 128) failed.push('channelId: invalid id');
  if (existingData.userId !== uid) failed.push('existing.userId != auth.uid');
  if (!(existingData.createdAt instanceof Timestamp)) {
    failed.push(`existing.createdAt: expected timestamp, got ${existingData.createdAt === null ? 'null' : typeof existingData.createdAt}`);
  }

  if (typeof merged.name !== 'string' || merged.name.length < 1 || merged.name.length > 100) {
    failed.push(`name: invalid (${typeof merged.name})`);
  }
  checkOptStr(merged, 'title', 100, failed);
  if (typeof merged.handle !== 'string' || merged.handle.length < 1 || merged.handle.length > 80) {
    failed.push(`handle: invalid (${typeof merged.handle})`);
  }
  checkOptStr(merged, 'youtubeChannelId', 80, failed);
  checkOptStr(merged, 'url', 300, failed);
  if (typeof merged.niche !== 'string' || merged.niche.length > 120) {
    failed.push(`niche: invalid (${typeof merged.niche}${typeof merged.niche === 'string' ? ` len ${merged.niche.length}` : ''})`);
  }
  if (typeof merged.language !== 'string' || merged.language.length > 40) {
    failed.push(`language: invalid (${typeof merged.language}${typeof merged.language === 'string' ? ` len ${merged.language.length}` : ''})`);
  }
  checkOptStr(merged, 'avatarUrl', 500, failed);
  checkOptStr(merged, 'bannerUrl', 1000, failed);
  checkOptStr(merged, 'description', 5000, failed);
  checkOptStr(merged, 'country', 16, failed);
  checkOptStr(merged, 'channelPublishedAt', 64, failed);
  checkOptNonNegNum(merged, 'subscriberCount', failed);
  checkOptBool(merged, 'hiddenSubscriberCount', failed);
  checkOptNonNegNum(merged, 'viewCount', failed);
  checkOptNonNegNum(merged, 'videoCount', failed);
  checkOptStr(merged, 'keywords', 1000, failed);
  checkOptStr(merged, 'uploadsPlaylistId', 128, failed);
  checkOptStr(merged, 'bible', 15000, failed);
  checkOptStr(merged, 'preferredUploadTime', 32, failed);
  checkOptNonNegNum(merged, 'subscriberGoal', failed);
  checkOptNonNegNum(merged, 'monthlyUploadsGoal', failed);
  checkOptStr(merged, 'lastSyncedAt', 64, failed);
  checkOptStr(merged, 'weeklyAiReview', 8000, failed);
  checkOptStr(merged, 'weeklyAiReviewAt', 64, failed);
  checkOptBool(merged, 'isDemo', failed);

  if (typeof merged.uploadsPerWeek !== 'number' || !Number.isFinite(merged.uploadsPerWeek) || merged.uploadsPerWeek < 0 || merged.uploadsPerWeek > 28) {
    failed.push(`uploadsPerWeek: invalid (${typeof merged.uploadsPerWeek})`);
  }
  if (!Array.isArray(merged.uploadDays) || merged.uploadDays.length > 7 || (merged.uploadDays.length > 0 && typeof merged.uploadDays[0] !== 'string')) {
    failed.push(`uploadDays: invalid (${Array.isArray(merged.uploadDays) ? `len ${merged.uploadDays.length}` : typeof merged.uploadDays})`);
  }
  if (typeof merged.color !== 'string' || merged.color.length < 4 || merged.color.length > 16 || !HEX_COLOR_RE.test(merged.color)) {
    failed.push(`color: invalid (${typeof merged.color}${typeof merged.color === 'string' ? ` len ${merged.color.length}` : ''})`);
  }
  if (typeof merged.status !== 'string' || !['active', 'planned', 'paused'].includes(merged.status)) {
    failed.push(`status: invalid (${typeof merged.status})`);
  }

  if ('autoLinks' in merged) {
    const list = merged.autoLinks;
    if (!Array.isArray(list) || list.length > 50) {
      failed.push(`autoLinks: invalid list (${Array.isArray(list) ? `len ${list.length}` : typeof list})`);
    } else if (list.length > 0) {
      const first = list[0] as Record<string, unknown>;
      const keys = first && typeof first === 'object' ? Object.keys(first) : [];
      if (!first || typeof first !== 'object' || keys.length !== 2 || !keys.includes('type') || !keys.includes('url')) {
        failed.push(`autoLinks[0]: bad keys (${keys.join(',')})`);
      } else {
        if (typeof first.type !== 'string' || !AUTO_LINK_TYPES.has(first.type)) failed.push('autoLinks[0].type: invalid enum');
        if (typeof first.url !== 'string' || first.url.length > 500) failed.push(`autoLinks[0].url: invalid (${typeof first.url}${typeof first.url === 'string' ? ` len ${first.url.length}` : ''})`);
      }
    }
  }

  if ('manualLinks' in merged) {
    const list = merged.manualLinks;
    if (!Array.isArray(list) || list.length > 50) {
      failed.push(`manualLinks: invalid list (${Array.isArray(list) ? `len ${list.length}` : typeof list})`);
    } else if (list.length > 0) {
      const first = list[0] as Record<string, unknown>;
      const keys = first && typeof first === 'object' ? Object.keys(first) : [];
      if (!first || typeof first !== 'object' || keys.length !== 2 || !keys.includes('label') || !keys.includes('url')) {
        failed.push(`manualLinks[0]: bad keys (${keys.join(',')})`);
      } else {
        if (typeof first.label !== 'string' || first.label.length > 100) failed.push(`manualLinks[0].label: invalid (${typeof first.label})`);
        if (typeof first.url !== 'string' || first.url.length > 500) failed.push(`manualLinks[0].url: invalid (${typeof first.url})`);
      }
    }
  }

  if ('bibleDetails' in merged) {
    const bd = merged.bibleDetails;
    if (!bd || typeof bd !== 'object' || Array.isArray(bd)) {
      failed.push(`bibleDetails: expected map, got ${bd === null ? 'null' : typeof bd}`);
    } else {
      const bdRec = bd as Record<string, unknown>;
      for (const k of Object.keys(bdRec)) {
        if (!(k in BIBLE_DETAIL_MAX)) failed.push(`bibleDetails.${k}: unexpected key`);
        else checkOptStr(bdRec, k, BIBLE_DETAIL_MAX[k], failed);
      }
    }
  }

  if ('pillars' in merged) {
    const p = merged.pillars;
    if (!Array.isArray(p) || p.length > 12) {
      failed.push(`pillars: invalid list (${Array.isArray(p) ? `len ${p.length}` : typeof p})`);
    } else {
      p.forEach((item, idx) => {
        if (typeof item !== 'string' || item.length > 60) {
          failed.push(`pillars[${idx}]: invalid (${typeof item}${typeof item === 'string' ? ` len ${item.length}` : ''})`);
        }
      });
    }
  }

  if (!merged.stats || typeof merged.stats !== 'object' || Array.isArray(merged.stats)) {
    failed.push('stats: expected map');
  } else {
    const s = merged.stats as Record<string, unknown>;
    const sk = Object.keys(s);
    for (const req of ['subscribers', 'totalViews', 'videoCount']) {
      if (!(req in s)) failed.push(`stats.${req}: missing`);
      else if (typeof s[req] !== 'number' || !Number.isFinite(s[req] as number) || (s[req] as number) < 0) {
        failed.push(`stats.${req}: invalid number`);
      }
    }
    for (const k of sk) {
      if (!['subscribers', 'totalViews', 'videoCount'].includes(k)) failed.push(`stats.${k}: unexpected key`);
    }
  }

  return { existingKeys, ruleChecksFailed: failed };
}

const VIDEO_STAGES = new Set([
  'Idea', 'Approved', 'Researching', 'Scripting', 'Script Done',
  'Production', 'Editing', 'Ready', 'Scheduled', 'Published', 'Analyzed',
]);
const VIDEO_PRIORITIES = new Set(['low', 'med', 'high']);
const VIDEO_FORMATS = new Set(['long', 'short']);
const SCRIPT_SOURCES = new Set(['manual', 'ai', 'import', 'notion']);
const CHECKLIST_KEYS = [
  'scriptDone', 'thumbnailDone', 'videoFileLinked', 'titleFinal',
  'descriptionDone', 'tagsDone', 'uploadScheduled',
];
const VIDEO_CREATE_REQUIRED = [
  'userId', 'channelId', 'title', 'titleOptions', 'stage',
  'priority', 'tags', 'checklist', 'createdAt', 'updatedAt',
];
const VIDEO_CREATE_ALLOWED = new Set([
  'userId', 'channelId', 'title', 'titleOptions', 'hook', 'summary', 'cta',
  'angle', 'targetLength', 'format', 'keywords', 'referenceUrl', 'score',
  'researchLinks', 'stage', 'stageChangedAt', 'stageHistory', 'priority',
  'publishAt', 'publishedAt', 'youtubeVideoId', 'youtubeUrl', 'thumbnailUrl',
  'duration', 'tags', 'description', 'editNotes', 'editSpecs', 'checklist',
  'driveLink', 'batchTag', 'notes', 'performance', 'performanceHistory',
  'pillar', 'source', 'importBatchId', 'notionHash', 'isDemo',
  'createdAt', 'updatedAt',
]);
const SCRIPT_CREATE_REQUIRED = [
  'userId', 'videoId', 'body', 'version', 'source', 'createdAt', 'updatedAt',
];
const SCRIPT_CREATE_ALLOWED = new Set([
  'userId', 'videoId', 'body', 'version', 'source', 'aiPrompt', 'label',
  'importBatchId', 'notionHash', 'isDemo', 'createdAt', 'updatedAt',
]);

function checkOptId(data: Record<string, unknown>, key: string, failed: string[]) {
  if (!(key in data)) return;
  const v = data[key];
  if (typeof v !== 'string') {
    failed.push(`${key}: expected string, got ${v === null ? 'null' : typeof v}`);
  } else if (v.length > 0 && (v.length > 128 || !VALID_ID_RE.test(v))) {
    failed.push(`${key}: invalid id (len ${v.length})`);
  }
}

function checkBoundedStrList(
  data: Record<string, unknown>,
  key: string,
  maxLen: number,
  failed: string[]
) {
  const v = data[key];
  if (!Array.isArray(v) || v.length > maxLen) {
    failed.push(`${key}: invalid list (${Array.isArray(v) ? `len ${v.length}` : typeof v})`);
  } else if (v.length > 0 && typeof v[0] !== 'string') {
    failed.push(`${key}[0]: expected string, got ${typeof v[0]}`);
  }
}

/**
 * Checks a proposed `videos` create payload against `firestore.rules` `isValidVideo`
 * and `allow create` constraints without ever logging string contents.
 */
export function diagnoseVideoCreateFailure(
  videoId: string,
  data: Record<string, unknown>,
  uid: string
): string[] {
  const failed: string[] = [];
  if (!VALID_ID_RE.test(videoId) || videoId.length > 128) failed.push('videoId: invalid id');
  for (const key of VIDEO_CREATE_REQUIRED) {
    if (!(key in data)) failed.push(`${key}: missing required field`);
  }
  for (const key of Object.keys(data)) {
    if (!VIDEO_CREATE_ALLOWED.has(key)) failed.push(`${key}: not in create hasOnly`);
  }
  if (data.userId !== uid) failed.push('userId != auth.uid');
  if (typeof data.channelId !== 'string' || !VALID_ID_RE.test(data.channelId) || data.channelId.length > 128) {
    failed.push(`channelId: invalid id (${typeof data.channelId})`);
  }
  if (typeof data.title !== 'string' || data.title.length < 1 || data.title.length > 200) {
    failed.push(`title: invalid (${typeof data.title}${typeof data.title === 'string' ? ` len ${data.title.length}` : ''})`);
  }
  if ('titleOptions' in data) checkBoundedStrList(data, 'titleOptions', 50, failed);
  checkOptStr(data, 'hook', 2000, failed);
  checkOptStr(data, 'summary', 2000, failed);
  checkOptStr(data, 'cta', 500, failed);
  checkOptStr(data, 'angle', 500, failed);
  if ('targetLength' in data) {
    const tl = data.targetLength;
    if (typeof tl !== 'number' || !Number.isFinite(tl) || tl < 0 || tl > 1440) {
      failed.push(`targetLength: invalid (${typeof tl})`);
    }
  }
  if ('format' in data && (typeof data.format !== 'string' || !VIDEO_FORMATS.has(data.format))) {
    failed.push(`format: invalid enum (${typeof data.format})`);
  }
  if ('keywords' in data) checkBoundedStrList(data, 'keywords', 50, failed);
  checkOptStr(data, 'referenceUrl', 500, failed);
  if ('score' in data) {
    const sc = data.score;
    if (typeof sc !== 'number' || !Number.isFinite(sc) || sc < 1 || sc > 5) {
      failed.push(`score: invalid (${typeof sc})`);
    }
  }
  if ('researchLinks' in data) {
    const rl = data.researchLinks;
    if (!Array.isArray(rl) || rl.length > 100) {
      failed.push(`researchLinks: invalid list (${Array.isArray(rl) ? `len ${rl.length}` : typeof rl})`);
    } else if (rl.length > 0) {
      const first = rl[0] as Record<string, unknown>;
      if (!first || typeof first !== 'object' || Array.isArray(first)) {
        failed.push('researchLinks[0]: expected map');
      } else {
        const keys = Object.keys(first);
        for (const req of ['id', 'label', 'url']) {
          if (!(req in first)) failed.push(`researchLinks[0].${req}: missing`);
        }
        for (const k of keys) {
          if (!['id', 'label', 'url', 'note'].includes(k)) failed.push(`researchLinks[0].${k}: unexpected key`);
        }
        if (typeof first.id !== 'string' || first.id.length < 1 || first.id.length > 128) failed.push('researchLinks[0].id: invalid');
        checkOptStr(first, 'label', 160, failed);
        checkOptStr(first, 'url', 1000, failed);
        checkOptStr(first, 'note', 1000, failed);
      }
    }
  }
  if (typeof data.stage !== 'string' || !VIDEO_STAGES.has(data.stage)) {
    failed.push(`stage: invalid enum (${typeof data.stage}${typeof data.stage === 'string' ? ` len ${data.stage.length}` : ''})`);
  }
  checkOptStr(data, 'stageChangedAt', 64, failed);
  if ('stageHistory' in data) {
    const sh = data.stageHistory;
    if (!Array.isArray(sh) || sh.length > 100) {
      failed.push(`stageHistory: invalid list (${Array.isArray(sh) ? `len ${sh.length}` : typeof sh})`);
    } else if (sh.length > 0) {
      const first = sh[0] as Record<string, unknown>;
      if (!first || typeof first !== 'object' || Array.isArray(first)) {
        failed.push('stageHistory[0]: expected map');
      } else {
        const keys = Object.keys(first);
        if (keys.length !== 2 || !keys.includes('stage') || !keys.includes('at')) {
          failed.push(`stageHistory[0]: bad keys (${keys.join(',')})`);
        }
        if (typeof first.stage !== 'string' || !VIDEO_STAGES.has(first.stage)) {
          failed.push('stageHistory[0].stage: invalid enum');
        }
        if (typeof first.at !== 'string' || first.at.length > 64) {
          failed.push('stageHistory[0].at: invalid');
        }
      }
    }
  }
  if (typeof data.priority !== 'string' || !VIDEO_PRIORITIES.has(data.priority)) {
    failed.push(`priority: invalid enum (${typeof data.priority})`);
  }
  checkOptStr(data, 'publishAt', 64, failed);
  checkOptStr(data, 'publishedAt', 64, failed);
  checkOptStr(data, 'youtubeVideoId', 64, failed);
  checkOptStr(data, 'youtubeUrl', 300, failed);
  checkOptStr(data, 'thumbnailUrl', 1000, failed);
  checkOptStr(data, 'duration', 32, failed);
  if ('tags' in data) checkBoundedStrList(data, 'tags', 50, failed);
  checkOptStr(data, 'description', 8000, failed);
  checkOptStr(data, 'editNotes', 10000, failed);
  if ('editSpecs' in data && (!data.editSpecs || typeof data.editSpecs !== 'object' || Array.isArray(data.editSpecs))) {
    failed.push('editSpecs: expected map');
  }
  if (!data.checklist || typeof data.checklist !== 'object' || Array.isArray(data.checklist)) {
    failed.push('checklist: expected map');
  } else {
    const c = data.checklist as Record<string, unknown>;
    const keys = Object.keys(c);
    for (const req of CHECKLIST_KEYS) {
      if (!(req in c)) failed.push(`checklist.${req}: missing`);
      else if (typeof c[req] !== 'boolean') failed.push(`checklist.${req}: expected bool`);
    }
    for (const k of keys) {
      if (!CHECKLIST_KEYS.includes(k)) failed.push(`checklist.${k}: unexpected key`);
    }
  }
  checkOptStr(data, 'driveLink', 500, failed);
  checkOptStr(data, 'batchTag', 64, failed);
  checkOptStr(data, 'notes', 10000, failed);
  if ('performance' in data && (!data.performance || typeof data.performance !== 'object' || Array.isArray(data.performance))) {
    failed.push('performance: expected map');
  }
  if ('performanceHistory' in data && (!Array.isArray(data.performanceHistory) || data.performanceHistory.length > 50)) {
    failed.push('performanceHistory: invalid list');
  }
  checkOptStr(data, 'pillar', 60, failed);
  checkOptStr(data, 'source', 20, failed);
  checkOptId(data, 'importBatchId', failed);
  checkOptStr(data, 'notionHash', 64, failed);
  checkOptBool(data, 'isDemo', failed);
  return failed;
}

/**
 * Checks a proposed `scriptVersions` create payload against `firestore.rules`
 * `isValidScriptVersion` and `allow create` constraints without ever logging body text.
 */
export function diagnoseScriptVersionCreateFailure(
  versionId: string,
  data: Record<string, unknown>,
  uid: string
): string[] {
  const failed: string[] = [];
  if (!VALID_ID_RE.test(versionId) || versionId.length > 128) failed.push('versionId: invalid id');
  for (const key of SCRIPT_CREATE_REQUIRED) {
    if (!(key in data)) failed.push(`${key}: missing required field`);
  }
  for (const key of Object.keys(data)) {
    if (!SCRIPT_CREATE_ALLOWED.has(key)) failed.push(`${key}: not in create hasOnly`);
  }
  if (data.userId !== uid) failed.push('userId != auth.uid');
  if (typeof data.videoId !== 'string' || !VALID_ID_RE.test(data.videoId) || data.videoId.length > 128) {
    failed.push(`videoId: invalid id (${typeof data.videoId})`);
  }
  if (typeof data.body !== 'string' || data.body.length > 80000) {
    failed.push(`body: invalid (${typeof data.body}${typeof data.body === 'string' ? ` len ${data.body.length}` : ''})`);
  }
  if (typeof data.version !== 'number' || !Number.isFinite(data.version) || data.version < 1) {
    failed.push(`version: invalid (${typeof data.version})`);
  }
  if (typeof data.source !== 'string' || !SCRIPT_SOURCES.has(data.source)) {
    failed.push(`source: invalid enum (${typeof data.source})`);
  }
  checkOptStr(data, 'aiPrompt', 2000, failed);
  checkOptStr(data, 'label', 120, failed);
  checkOptId(data, 'importBatchId', failed);
  checkOptStr(data, 'notionHash', 64, failed);
  checkOptBool(data, 'isDemo', failed);
  return failed;
}

/**
 * Attaches the short summary onto a thrown error while preserving its Firestore error code.
 */
export function attachPermissionSummary(error: unknown, summary: string, fields?: string[]): unknown {
  if (error instanceof Error) {
    if (!error.message.includes(PERMISSION_SUMMARY_MARKER)) {
      error.message = `${error.message}\n${PERMISSION_SUMMARY_MARKER}${summary}`;
    }
    const annotated = error as Error & { permissionSummary?: string; permissionFields?: string[] };
    annotated.permissionSummary = summary;
    if (fields) annotated.permissionFields = fields;
    return annotated;
  }
  const wrapped = new Error(`${String(error)}\n${PERMISSION_SUMMARY_MARKER}${summary}`) as Error & {
    permissionSummary?: string;
    permissionFields?: string[];
  };
  wrapped.permissionSummary = summary;
  if (fields) wrapped.permissionFields = fields;
  return wrapped;
}

export function extractPermissionSummary(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const direct = (error as { permissionSummary?: unknown }).permissionSummary;
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  if (error instanceof Error) {
    const idx = error.message.indexOf(PERMISSION_SUMMARY_MARKER);
    if (idx !== -1) {
      return error.message.slice(idx + PERMISSION_SUMMARY_MARKER.length).trim();
    }
  }
  return undefined;
}

export function extractPermissionFields(error: unknown): string[] | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const raw = (error as { permissionFields?: unknown }).permissionFields;
  if (Array.isArray(raw) && raw.every((x) => typeof x === 'string')) {
    return raw;
  }
  return undefined;
}

export class TrackedWriteBatch {
  private readonly batch: WriteBatch;
  private readonly entries: TrackedBatchEntry[] = [];

  constructor(firestore: Firestore) {
    this.batch = writeBatch(firestore);
  }

  getEntries(): readonly TrackedBatchEntry[] {
    return this.entries;
  }

  set(ref: DocumentReference, data: Record<string, unknown>): this {
    this.entries.push({
      collection: ref.parent.id,
      id: ref.id,
      operation: 'create',
      data,
    });
    this.batch.set(ref, data);
    return this;
  }

  update(ref: DocumentReference, data: Record<string, unknown>): this {
    this.entries.push({
      collection: ref.parent.id,
      id: ref.id,
      operation: 'update',
      data,
    });
    this.batch.update(ref, data);
    return this;
  }

  delete(ref: DocumentReference): this {
    this.entries.push({
      collection: ref.parent.id,
      id: ref.id,
      operation: 'delete',
    });
    this.batch.delete(ref);
    return this;
  }

  async commit(opts?: { silent?: boolean }): Promise<void> {
    try {
      await this.batch.commit();
    } catch (error) {
      if (isPermissionDeniedError(error) && !opts?.silent) {
        const { payload, summary } = logPermissionDenied({
          collection: this.entries[0]?.collection || 'unknown',
          documentId: this.entries.length === 1 ? this.entries[0].id : null,
          operation: 'batch_commit',
          entries: this.entries,
        });
        throw attachPermissionSummary(error, summary, payload.fields);
      }
      throw error;
    }
  }
}

export function createTrackedWriteBatch(firestore: Firestore): TrackedWriteBatch {
  return new TrackedWriteBatch(firestore);
}
