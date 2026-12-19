import { EMPTY_CHECKLIST } from '@/src/lib/constants';
import type {
  ActivityLog,
  ActivityType,
  AssetItem,
  Channel,
  ChannelSnapshot,
  Competitor,
  CompetitorVideo,
  PipelineStage,
  ScriptVersion,
  StudioTask,
  ThumbnailOption,
  Video,
} from '@/src/types/models';
import {
  createOwnedDoc,
  deleteOwnedDoc,
  getOwnedDoc,
  listByUser,
  listByUserField,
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
  stage?: PipelineStage;
  priority?: Video['priority'];
  publishAt?: string;
  batchTag?: string;
  notes?: string;
};

export const videoRepo = {
  listAll: () => listByUser<Video>('videos', 300),
  listByChannel: (channelId: string) => listByUserField<Video>('videos', 'channelId', channelId, 200),
  get: (id: string) => getOwnedDoc<Video>('videos', id),
  create: (input: CreateVideoInput) =>
    createOwnedDoc<Video>('videos', 'vid', {
      channelId: input.channelId,
      title: input.title.trim().slice(0, 200),
      titleOptions: [input.title.trim().slice(0, 200)],
      hook: input.hook?.trim() || '',
      stage: input.stage || 'Idea',
      stageChangedAt: new Date().toISOString(),
      priority: input.priority || 'med',
      publishAt: input.publishAt || '',
      tags: [],
      description: '',
      editNotes: '',
      checklist: { ...EMPTY_CHECKLIST },
      batchTag: input.batchTag || '',
      notes: input.notes || '',
    }),
  update: (id: string, patch: Partial<Omit<Video, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>) =>
    updateOwnedDoc('videos', id, patch as Record<string, unknown>),
  moveStage: (id: string, stage: PipelineStage) =>
    updateOwnedDoc('videos', id, { stage, stageChangedAt: new Date().toISOString() }),
  remove: (id: string) => deleteOwnedDoc('videos', id),
};

export const scriptRepo = {
  listByVideo: async (videoId: string): Promise<ScriptVersion[]> => {
    const rows = await listByUserField<ScriptVersion>('scriptVersions', 'videoId', videoId, 100);
    return rows.sort((a, b) => b.version - a.version);
  },
  create: (input: Omit<ScriptVersion, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) =>
    createOwnedDoc<ScriptVersion>('scriptVersions', 'scr', input as Record<string, unknown>),
  update: (id: string, patch: { body?: string; label?: string }) =>
    updateOwnedDoc('scriptVersions', id, patch),
  remove: (id: string) => deleteOwnedDoc('scriptVersions', id),
};

export const thumbnailRepo = {
  listByVideo: (videoId: string) => listByUserField<ThumbnailOption>('thumbnails', 'videoId', videoId, 50),
  create: (input: Omit<ThumbnailOption, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) =>
    createOwnedDoc<ThumbnailOption>('thumbnails', 'thm', input as Record<string, unknown>),
  update: (id: string, patch: Partial<Pick<ThumbnailOption, 'concept' | 'textOverlay' | 'imageUrl' | 'externalLink' | 'chosen'>>) =>
    updateOwnedDoc('thumbnails', id, patch as Record<string, unknown>),
  remove: (id: string) => deleteOwnedDoc('thumbnails', id),
};

export const assetRepo = {
  listAll: () => listByUser<AssetItem>('assets', 200),
  listByChannel: (channelId: string) => listByUserField<AssetItem>('assets', 'channelId', channelId, 100),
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
  update: (id: string, patch: Partial<Pick<CompetitorVideo, 'saved' | 'aiExplanation'>>) =>
    updateOwnedDoc('competitorVideos', id, patch as Record<string, unknown>),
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
