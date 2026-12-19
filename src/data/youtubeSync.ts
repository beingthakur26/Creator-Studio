import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { EMPTY_EDIT_SPECS } from '@/src/lib/constants';
import { db, handleFirestoreError, OperationType } from '@/src/lib/firebase';
import { generateId } from '@/src/lib/utils';
import { youtubeService, type ResolvedYouTubeChannel } from '@/src/services/youtubeService';
import type { Channel, VideoPerformance } from '@/src/types/models';
import { requireUid } from './firestoreHelpers';
import { channelRepo, snapshotRepo, videoRepo } from './repositories';

export interface YouTubeSyncSummary {
  resolved: ResolvedYouTubeChannel;
  lastSyncedAt: string;
  importedCount: number;
  updatedCount: number;
  snapshotAction: 'created' | 'updated';
}

function getLocalDateKey(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function mergePerformanceHistory(
  existing: VideoPerformance[] | undefined,
  next: VideoPerformance
): VideoPerformance[] {
  const day = next.capturedAt.slice(0, 10);
  const filtered = (existing || []).filter((p) => p.capturedAt.slice(0, 10) !== day);
  return [...filtered, next].slice(-50);
}

export interface RefreshChannelInfoResult {
  resolved: ResolvedYouTubeChannel;
  lastSyncedAt: string;
}

function getLookupTarget(channel: Channel): string {
  const target = channel.youtubeChannelId?.trim().startsWith('UC')
    ? channel.youtubeChannelId.trim()
    : channel.handle?.trim() || channel.url?.trim() || '';
  if (!target) {
    throw new Error('This channel has no YouTube handle, URL, or channel ID to sync.');
  }
  return target;
}

export function buildChannelMetadataPatch(
  resolved: ResolvedYouTubeChannel,
  lastSyncedAt: string,
  fallbackDescription?: string
) {
  return {
    name: resolved.title.slice(0, 100),
    title: resolved.title.slice(0, 100),
    handle: resolved.handle.slice(0, 80),
    youtubeChannelId: resolved.youtubeChannelId.slice(0, 80),
    url: resolved.url.slice(0, 300),
    avatarUrl: resolved.avatarUrl.slice(0, 500),
    bannerUrl: (resolved.bannerUrl || '').slice(0, 1000),
    description: (resolved.description || fallbackDescription || '').slice(0, 5000),
    country: (resolved.country || '').slice(0, 16),
    channelPublishedAt: (resolved.channelPublishedAt || '').slice(0, 64),
    subscriberCount: resolved.subscriberCount,
    hiddenSubscriberCount: resolved.hiddenSubscriberCount,
    viewCount: resolved.viewCount,
    videoCount: resolved.videoCount,
    keywords: (resolved.keywords || '').slice(0, 1000),
    uploadsPlaylistId: resolved.uploadsPlaylistId.slice(0, 128),
    autoLinks: resolved.autoLinks.slice(0, 50),
    stats: {
      subscribers: resolved.subscriberCount,
      totalViews: resolved.viewCount,
      videoCount: resolved.videoCount,
    },
    lastSyncedAt,
  };
}

/**
 * Refreshes channel metadata from YouTube using a single channels.list call (1 quota unit)
 * and updates lastSyncedAt. Preserves user-managed manualLinks.
 */
export async function refreshChannelInfo(
  channel: Channel,
  options?: { signal?: AbortSignal }
): Promise<RefreshChannelInfoResult> {
  const lookupTarget = getLookupTarget(channel);
  const resolved = await youtubeService.resolveChannelByHandleOrUrl(lookupTarget, options?.signal);
  const lastSyncedAt = new Date().toISOString();

  await channelRepo.update(
    channel.id,
    buildChannelMetadataPatch(resolved, lastSyncedAt, channel.description)
  );

  return { resolved, lastSyncedAt };
}

async function persistUploadsBatch(
  uid: string,
  channelId: string,
  uploadsPlaylistId: string,
  maxUploads: number,
  nowIso: string,
  signal?: AbortSignal
): Promise<{ importedCount: number; updatedCount: number }> {
  let importedCount = 0;
  let updatedCount = 0;

  const uploads = await youtubeService.fetchRecentUploads(uploadsPlaylistId, maxUploads, signal);
  if (uploads.length === 0) return { importedCount, updatedCount };

  const existingVideos = await videoRepo.listByChannel(channelId);
  const byYouTubeId = new Map(
    existingVideos
      .filter((v) => Boolean(v.youtubeVideoId))
      .map((v) => [v.youtubeVideoId as string, v])
  );

  const batch = writeBatch(db);
  let pendingOps = 0;

  for (const upload of uploads) {
    const perf: VideoPerformance = {
      views: upload.views,
      likes: upload.likes,
      comments: upload.comments,
      ctr: 0,
      avgViewDuration: '',
      capturedAt: nowIso,
    };

    const existing = byYouTubeId.get(upload.youtubeVideoId);
    if (existing) {
      const mergedPerf: VideoPerformance = {
        ...perf,
        ctr: existing.performance?.ctr ?? 0,
        avgViewDuration: existing.performance?.avgViewDuration ?? '',
      };
      batch.update(doc(db, 'videos', existing.id), {
        youtubeUrl: (existing.youtubeUrl || upload.youtubeUrl).slice(0, 300),
        thumbnailUrl: (upload.thumbnailUrl || existing.thumbnailUrl || '').slice(0, 1000),
        duration: (upload.duration || existing.duration || '').slice(0, 32),
        performance: mergedPerf,
        performanceHistory: mergePerformanceHistory(existing.performanceHistory, mergedPerf),
        updatedAt: serverTimestamp(),
      });
      updatedCount += 1;
      pendingOps += 1;
    } else {
      const videoId = generateId('vid');
      batch.set(doc(db, 'videos', videoId), {
        userId: uid,
        channelId,
        title: upload.title.slice(0, 200),
        titleOptions: [upload.title.slice(0, 200)],
        hook: '',
        stage: 'Published',
        stageChangedAt: upload.publishedAt || nowIso,
        priority: 'med',
        publishAt: upload.publishedAt || nowIso,
        publishedAt: upload.publishedAt || nowIso,
        youtubeVideoId: upload.youtubeVideoId.slice(0, 64),
        youtubeUrl: upload.youtubeUrl.slice(0, 300),
        thumbnailUrl: (upload.thumbnailUrl || '').slice(0, 1000),
        duration: (upload.duration || '').slice(0, 32),
        tags: upload.tags.slice(0, 50),
        description: upload.description.slice(0, 8000),
        editNotes: '',
        editSpecs: { ...EMPTY_EDIT_SPECS },
        checklist: {
          scriptDone: true,
          thumbnailDone: true,
          videoFileLinked: true,
          titleFinal: true,
          descriptionDone: upload.description.length > 0,
          tagsDone: upload.tags.length > 0,
          uploadScheduled: true,
        },
        driveLink: '',
        batchTag: '',
        notes: '',
        performance: perf,
        performanceHistory: [perf],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      importedCount += 1;
      pendingOps += 1;
    }
  }

  if (pendingOps > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'videos');
    }
  }

  return { importedCount, updatedCount };
}

/**
 * Fetches latest uploads from the channel's uploads playlist (playlistItems.list -> videos.list)
 * and caches them in Firestore without calling channels.list or search.list.
 */
export async function cacheLatestUploads(
  channel: Channel,
  options?: { maxUploads?: number; signal?: AbortSignal }
): Promise<{ importedCount: number; updatedCount: number }> {
  const uid = requireUid();
  if (!channel.uploadsPlaylistId?.trim()) {
    return { importedCount: 0, updatedCount: 0 };
  }
  return persistUploadsBatch(
    uid,
    channel.id,
    channel.uploadsPlaylistId.trim(),
    options?.maxUploads ?? 50,
    new Date().toISOString(),
    options?.signal
  );
}

/**
 * Syncs channel metadata, daily growth snapshot (at most one per channel/day),
 * and optionally imports/refreshes up to the latest 50 uploads via the uploads
 * playlist (playlistItems.list -> videos.list batches of 50).
 */
export async function syncChannelFromYouTube(
  channel: Channel,
  options?: {
    importUploads?: boolean;
    maxUploads?: number;
    preResolved?: ResolvedYouTubeChannel;
    signal?: AbortSignal;
  }
): Promise<YouTubeSyncSummary> {
  const uid = requireUid();
  const lookupTarget = getLookupTarget(channel);

  const resolved =
    options?.preResolved ??
    (await youtubeService.resolveChannelByHandleOrUrl(lookupTarget, options?.signal));

  const now = new Date();
  const nowIso = now.toISOString();
  const todayKey = getLocalDateKey(now);

  await channelRepo.update(
    channel.id,
    buildChannelMetadataPatch(resolved, nowIso, channel.description)
  );

  const snapshotAction = await snapshotRepo.upsertDaily(channel.id, todayKey, {
    subscribers: resolved.subscriberCount,
    totalViews: resolved.viewCount,
    videoCount: resolved.videoCount,
  });

  let importedCount = 0;
  let updatedCount = 0;

  if (options?.importUploads !== false && resolved.uploadsPlaylistId) {
    const counts = await persistUploadsBatch(
      uid,
      channel.id,
      resolved.uploadsPlaylistId,
      options?.maxUploads ?? 50,
      nowIso,
      options?.signal
    );
    importedCount = counts.importedCount;
    updatedCount = counts.updatedCount;
  }

  return {
    resolved,
    lastSyncedAt: nowIso,
    importedCount,
    updatedCount,
    snapshotAction,
  };
}
