import { EMPTY_CHECKLIST } from '@/src/lib/constants';
import type {
  ActivityLog,
  ActivityType,
  AssetItem,
  Channel,
  ChannelNote,
  ChannelSnapshot,
  Competitor,
  CompetitorVideo,
  ImportBatch,
  PipelineStage,
  ScriptVersion,
  SharedLink,
  StageHistoryEntry,
  StudioTask,
  ThumbnailOption,
  Video,
  VideoReview,
} from '@/src/types/models';
import { deleteField, doc, getDoc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '@/src/lib/firebase';
import { isPermissionDeniedError, logPermissionDenied } from './firestoreDebug';
import {
  createOwnedDoc,
  deleteOwnedDoc,
  getOwnedDoc,
  listByUser,
  listByUserField,
  requireUid,
  updateOwnedDoc,
} from './firestoreHelpers';

export type CreateChannelInput = Omit<Channel, 'id' | 'userId' | 'createdAt' | 'updatedAt'>;
export type UpdateChannelInput = Partial<CreateChannelInput>;

export const channelRepo = {
  list: () => listByUser<Channel>('channels', 50),
  get: (id: string) => getOwnedDoc<Channel>('channels', id),
  create: (input: CreateChannelInput) =>
    createOwnedDoc<Channel>('channels', 'ch', {
      ...input,
      uploadDays: input.uploadDays ?? [],
      autoLinks: input.autoLinks ?? [],
      manualLinks: input.manualLinks ?? [],
      stats: input.stats ?? { subscribers: 0, totalViews: 0, videoCount: 0 },
    }),
  update: (id: string, patch: UpdateChannelInput) =>
    updateOwnedDoc('channels', id, patch as Record<string, unknown>),
  remove: (id: string) => deleteOwnedDoc('channels', id),
};

export type CreateVideoInput = {
  channelId: string;
  title: string;
  hook?: string;
  summary?: string;
  cta?: string;
  angle?: string;
  targetLength?: number;
  format?: Video['format'];
  keywords?: string[];
  referenceUrl?: string;
  score?: number;
  stage?: PipelineStage;
  priority?: Video['priority'];
  publishAt?: string;
  batchTag?: string;
  notes?: string;
  pillar?: string;
  source?: string;
  importBatchId?: string;
  notionHash?: string;
};

export const videoRepo = {
  listAll: () => listByUser<Video>('videos', 300),
  listByChannel: (channelId: string) => listByUserField<Video>('videos', 'channelId', channelId, 200),
  get: (id: string) => getOwnedDoc<Video>('videos', id),
  create: (input: CreateVideoInput) => {
    const keywords = input.keywords
      ? input.keywords
          .map((k) => k.trim())
          .filter(Boolean)
          .slice(0, 50)
      : undefined;
    const targetLength =
      typeof input.targetLength === 'number' && Number.isFinite(input.targetLength)
        ? Math.min(1440, Math.max(0, input.targetLength))
        : undefined;
    const score =
      typeof input.score === 'number' && Number.isFinite(input.score)
        ? Math.min(5, Math.max(1, Math.round(input.score)))
        : undefined;
    const format = input.format === 'long' || input.format === 'short' ? input.format : undefined;

    const nowIso = new Date().toISOString();
    const initialStage = input.stage || 'Idea';

    return createOwnedDoc<Video>('videos', 'vid', {
      channelId: input.channelId,
      title: input.title.trim().slice(0, 200),
      titleOptions: [input.title.trim().slice(0, 200)],
      hook: input.hook?.trim().slice(0, 2000) || '',
      summary: input.summary !== undefined ? input.summary.trim().slice(0, 2000) : undefined,
      cta: input.cta !== undefined ? input.cta.trim().slice(0, 500) : undefined,
      angle: input.angle !== undefined ? input.angle.trim().slice(0, 500) : undefined,
      targetLength,
      format,
      keywords,
      referenceUrl: input.referenceUrl !== undefined ? input.referenceUrl.trim().slice(0, 500) : undefined,
      score,
      stage: initialStage,
      stageChangedAt: nowIso,
      stageHistory: [{ stage: initialStage, at: nowIso }],
      priority: input.priority || 'med',
      publishAt: input.publishAt || '',
      tags: [],
      description: '',
      editNotes: '',
      checklist: { ...EMPTY_CHECKLIST },
      batchTag: input.batchTag || '',
      notes: input.notes || '',
      pillar: input.pillar !== undefined ? input.pillar.trim().slice(0, 60) || undefined : undefined,
      source: input.source !== undefined ? input.source.trim().slice(0, 20) || undefined : undefined,
      importBatchId: input.importBatchId || undefined,
      notionHash: input.notionHash !== undefined ? input.notionHash.trim().slice(0, 64) || undefined : undefined,
    });
  },
  update: (id: string, patch: Partial<Omit<Video, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>) =>
    updateOwnedDoc('videos', id, patch as Record<string, unknown>),
  moveStage: (id: string, stage: PipelineStage, stageHistory?: StageHistoryEntry[]) => {
    const nowIso = new Date().toISOString();
    const patch: Record<string, unknown> = { stage, stageChangedAt: nowIso };
    if (stageHistory) {
      patch.stageHistory = stageHistory.slice(-100);
    }
    return updateOwnedDoc('videos', id, patch);
  },
  remove: (id: string) => deleteOwnedDoc('videos', id),
};

export const scriptRepo = {
  listAll: () => listByUser<ScriptVersion>('scriptVersions', 400),
  listByVideo: async (videoId: string): Promise<ScriptVersion[]> => {
    const rows = await listByUserField<ScriptVersion>('scriptVersions', 'videoId', videoId, 100);
    return rows.sort((a, b) => b.version - a.version);
  },
  create: (input: Omit<ScriptVersion, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) =>
    createOwnedDoc<ScriptVersion>('scriptVersions', 'scr', input as Record<string, unknown>),
  update: (
    id: string,
    patch: Partial<Pick<ScriptVersion, 'body' | 'label' | 'source' | 'importBatchId' | 'notionHash'>>
  ) => updateOwnedDoc('scriptVersions', id, patch as Record<string, unknown>),
  remove: (id: string) => deleteOwnedDoc('scriptVersions', id),
};

export const thumbnailRepo = {
  listAll: () => listByUser<ThumbnailOption>('thumbnails', 300),
  listByVideo: (videoId: string) => listByUserField<ThumbnailOption>('thumbnails', 'videoId', videoId, 50),
  create: (input: Omit<ThumbnailOption, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) =>
    createOwnedDoc<ThumbnailOption>('thumbnails', 'thm', input as Record<string, unknown>),
  update: (
    id: string,
    patch: Partial<
      Pick<
        ThumbnailOption,
        'concept' | 'textOverlay' | 'imageUrl' | 'externalLink' | 'chosen' | 'source' | 'importBatchId'
      >
    >
  ) => updateOwnedDoc('thumbnails', id, patch as Record<string, unknown>),
  remove: (id: string) => deleteOwnedDoc('thumbnails', id),
};

export const assetRepo = {
  listAll: () => listByUser<AssetItem>('assets', 200),
  listByChannel: (channelId: string) => listByUserField<AssetItem>('assets', 'channelId', channelId, 100),
  listByVideo: (videoId: string) => listByUserField<AssetItem>('assets', 'videoId', videoId, 100),
  create: (input: Omit<AssetItem, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) =>
    createOwnedDoc<AssetItem>('assets', 'ast', input as Record<string, unknown>),
  update: (id: string, patch: Partial<Omit<AssetItem, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>) =>
    updateOwnedDoc('assets', id, patch as Record<string, unknown>),
  remove: (id: string) => deleteOwnedDoc('assets', id),
};

export const competitorRepo = {
  listAll: () => listByUser<Competitor>('competitors', 100),
  listByChannel: (channelId: string) => listByUserField<Competitor>('competitors', 'channelId', channelId, 50),
  create: (input: Omit<Competitor, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) =>
    createOwnedDoc<Competitor>('competitors', 'cmp', input as Record<string, unknown>),
  update: (id: string, patch: Partial<Omit<Competitor, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>) =>
    updateOwnedDoc('competitors', id, patch as Record<string, unknown>),
  remove: (id: string) => deleteOwnedDoc('competitors', id),
};

export const competitorVideoRepo = {
  listAll: async (): Promise<CompetitorVideo[]> => {
    const rows = await listByUser<CompetitorVideo>('competitorVideos', 200);
    return rows.sort((a, b) => b.outlierScore - a.outlierScore);
  },
  listByCompetitor: (competitorId: string) =>
    listByUserField<CompetitorVideo>('competitorVideos', 'competitorId', competitorId, 50),
  create: (input: Omit<CompetitorVideo, 'id' | 'userId' | 'createdAt' | 'updatedAt'>, explicitId?: string) =>
    createOwnedDoc<CompetitorVideo>('competitorVideos', 'cv', input as Record<string, unknown>, explicitId),
  update: (
    id: string,
    patch: Partial<
      Pick<
        CompetitorVideo,
        | 'title'
        | 'thumbnailUrl'
        | 'views'
        | 'likes'
        | 'comments'
        | 'engagementRate'
        | 'viewsPerDay'
        | 'medianViews'
        | 'publishedAt'
        | 'outlierScore'
        | 'isOutlier'
        | 'isTrending'
        | 'aiExplanation'
        | 'saved'
      >
    >
  ) => updateOwnedDoc('competitorVideos', id, patch as Record<string, unknown>),
  remove: (id: string) => deleteOwnedDoc('competitorVideos', id),
};

export const snapshotRepo = {
  listAll: () => listByUser<ChannelSnapshot>('channelSnapshots', 400),
  listByChannel: async (channelId: string): Promise<ChannelSnapshot[]> => {
    const rows = await listByUserField<ChannelSnapshot>('channelSnapshots', 'channelId', channelId, 120);
    return rows.sort((a, b) => a.date.localeCompare(b.date));
  },
  create: (input: Omit<ChannelSnapshot, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) =>
    createOwnedDoc<ChannelSnapshot>('channelSnapshots', 'snp', input as Record<string, unknown>),
  upsertDaily: async (
    channelId: string,
    date: string,
    stats: { subscribers: number; totalViews: number; videoCount: number }
  ): Promise<'created' | 'updated'> => {
    const existingForChannel = await listByUserField<ChannelSnapshot>(
      'channelSnapshots',
      'channelId',
      channelId,
      120
    );
    const sameDay = existingForChannel.find((s) => s.date === date);
    if (sameDay) {
      await updateOwnedDoc('channelSnapshots', sameDay.id, {
        date,
        subscribers: Math.max(0, Math.floor(stats.subscribers)),
        totalViews: Math.max(0, Math.floor(stats.totalViews)),
        videoCount: Math.max(0, Math.floor(stats.videoCount)),
      });
      return 'updated';
    }
    const safeId = `snp_${channelId}_${date}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
    await createOwnedDoc<ChannelSnapshot>(
      'channelSnapshots',
      'snp',
      {
        channelId,
        date,
        subscribers: Math.max(0, Math.floor(stats.subscribers)),
        totalViews: Math.max(0, Math.floor(stats.totalViews)),
        videoCount: Math.max(0, Math.floor(stats.videoCount)),
      },
      safeId
    );
    return 'created';
  },
};

export const taskRepo = {
  listAll: () => listByUser<StudioTask>('tasks', 200),
  create: (input: Omit<StudioTask, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) =>
    createOwnedDoc<StudioTask>('tasks', 'tsk', input as Record<string, unknown>),
  update: (id: string, patch: Partial<Omit<StudioTask, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>) =>
    updateOwnedDoc('tasks', id, patch as Record<string, unknown>),
  remove: (id: string) => deleteOwnedDoc('tasks', id),
};

export const activityRepo = {
  listAll: () => listByUser<ActivityLog>('activityLogs', 500),
  listByVideo: async (videoId: string): Promise<ActivityLog[]> => {
    const rows = await listByUserField<ActivityLog>('activityLogs', 'videoId', videoId, 100);
    return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  log: (videoId: string, type: ActivityType, message: string) =>
    createOwnedDoc<ActivityLog>('activityLogs', 'log', {
      videoId,
      type,
      message: message.slice(0, 500),
    }),
};

export const importBatchRepo = {
  listAll: () => listByUser<ImportBatch>('importBatches', 200),
  listByChannel: (channelId: string) =>
    listByUserField<ImportBatch>('importBatches', 'channelId', channelId, 100),
  get: (id: string) => getOwnedDoc<ImportBatch>('importBatches', id),
  create: (input: Omit<ImportBatch, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) =>
    createOwnedDoc<ImportBatch>('importBatches', 'imp', input as Record<string, unknown>),
  update: (
    id: string,
    patch: Partial<Omit<ImportBatch, 'id' | 'userId' | 'channelId' | 'createdAt' | 'updatedAt'>>
  ) => updateOwnedDoc('importBatches', id, patch as Record<string, unknown>),
  remove: (id: string) => deleteOwnedDoc('importBatches', id),
};

export const channelNoteRepo = {
  listAll: () => listByUser<ChannelNote>('channelNotes', 500),
  listByChannel: (channelId: string) =>
    listByUserField<ChannelNote>('channelNotes', 'channelId', channelId, 200),
  listByVideo: (videoId: string) =>
    listByUserField<ChannelNote>('channelNotes', 'videoId', videoId, 100),
  get: (id: string) => getOwnedDoc<ChannelNote>('channelNotes', id),
  create: (input: Omit<ChannelNote, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) =>
    createOwnedDoc<ChannelNote>('channelNotes', 'nte', input as Record<string, unknown>),
  update: (
    id: string,
    patch: Partial<Omit<ChannelNote, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>
  ) => updateOwnedDoc('channelNotes', id, patch as Record<string, unknown>),
  remove: (id: string) => deleteOwnedDoc('channelNotes', id),
};

export const videoReviewRepo = {
  listAll: () => listByUser<VideoReview>('videoReviews', 400),
  listByVideo: (videoId: string) =>
    listByUserField<VideoReview>('videoReviews', 'videoId', videoId, 20),
  listByChannel: (channelId: string) =>
    listByUserField<VideoReview>('videoReviews', 'channelId', channelId, 200),
  create: (input: Omit<VideoReview, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => {
    const safeId = `rev_${input.videoId}_${input.window}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
    return createOwnedDoc<VideoReview>('videoReviews', 'rev', input as Record<string, unknown>, safeId);
  },
  update: async (
    id: string,
    patch: Partial<Omit<VideoReview, 'id' | 'userId' | 'channelId' | 'videoId' | 'window' | 'createdAt' | 'updatedAt'>>,
    clearKeys: string[] = []
  ): Promise<void> => {
    if (clearKeys.length === 0) {
      return updateOwnedDoc('videoReviews', id, patch as Record<string, unknown>);
    }
    requireUid();
    const firestorePatch: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    for (const [k, v] of Object.entries(patch)) {
      if (v !== undefined) firestorePatch[k] = v;
    }
    for (const k of clearKeys) {
      firestorePatch[k] = deleteField();
    }
    try {
      await updateDoc(doc(db, 'videoReviews', id), firestorePatch);
    } catch (error) {
      let summary: string | undefined;
      if (isPermissionDeniedError(error)) {
        summary = logPermissionDenied({
          collection: 'videoReviews',
          documentId: id,
          operation: 'update',
          data: firestorePatch,
        }).summary;
      }
      handleFirestoreError(
        error,
        OperationType.UPDATE,
        `videoReviews/${id}`,
        Object.keys(firestorePatch),
        summary
      );
    }
  },
  remove: (id: string) => deleteOwnedDoc('videoReviews', id),
};

function generateShareToken(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const bytes = new Uint8Array(28);
  crypto.getRandomValues(bytes);
  let out = 'sh_';
  for (let i = 0; i < bytes.length; i += 1) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export const sharedLinkRepo = {
  listAll: () => listByUser<SharedLink>('sharedLinks', 200),
  listByVideo: (videoId: string) =>
    listByUserField<SharedLink>('sharedLinks', 'videoId', videoId, 20),
  getPublic: async (shareId: string): Promise<SharedLink | null> => {
    const snap = await getDoc(doc(db, 'sharedLinks', shareId));
    if (!snap.exists()) return null;
    const raw = snap.data() as Record<string, unknown>;
    const toIso = (val: unknown): string => {
      if (val && typeof (val as { toDate?: () => Date }).toDate === 'function') {
        return (val as { toDate: () => Date }).toDate().toISOString();
      }
      return typeof val === 'string' ? val : new Date().toISOString();
    };
    return {
      ...(raw as unknown as SharedLink),
      id: snap.id,
      createdAt: toIso(raw.createdAt),
      updatedAt: toIso(raw.updatedAt),
    };
  },
  create: (input: Omit<SharedLink, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) =>
    createOwnedDoc<SharedLink>(
      'sharedLinks',
      'sh',
      input as Record<string, unknown>,
      generateShareToken()
    ),
  update: (
    id: string,
    patch: Partial<Omit<SharedLink, 'id' | 'userId' | 'channelId' | 'videoId' | 'createdAt' | 'updatedAt'>>
  ) => updateOwnedDoc('sharedLinks', id, patch as Record<string, unknown>),
  remove: (id: string) => deleteOwnedDoc('sharedLinks', id),
};

