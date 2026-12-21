import { doc, serverTimestamp } from 'firebase/firestore';
import { EMPTY_EDIT_SPECS } from '@/src/lib/constants';
import { db, handleFirestoreError, OperationType } from '@/src/lib/firebase';
import { generateId } from '@/src/lib/utils';
import { youtubeService, type ResolvedYouTubeChannel, type YouTubeVideoStat } from '@/src/services/youtubeService';
import type { Channel, VideoPerformance } from '@/src/types/models';
import {
  createTrackedWriteBatch,
  extractPermissionFields,
  extractPermissionSummary,
} from './firestoreDebug';
import { requireUid } from './firestoreHelpers';
import { channelRepo, snapshotRepo, videoRepo } from './repositories';

interface UploadsCursor {
  nextPageToken?: string;
  exhausted: boolean;
}

function getCursorStorageKey(channelId: string, uploadsPlaylistId: string): string {
  return `cs_yt_cursor_${channelId}_${uploadsPlaylistId}`;
}

export function getUploadsCursorStatus(channel: Channel): UploadsCursor {
  const playlistId = channel.uploadsPlaylistId?.trim() || '';
  if (!playlistId) return { exhausted: false };
  try {
    const raw = window.localStorage.getItem(getCursorStorageKey(channel.id, playlistId));
    if (!raw) return { exhausted: false };
    const parsed = JSON.parse(raw) as Partial<UploadsCursor>;
    return {
      nextPageToken: typeof parsed.nextPageToken === 'string' && parsed.nextPageToken ? parsed.nextPageToken : undefined,
      exhausted: parsed.exhausted === true,
    };
  } catch {
    return { exhausted: false };
  }
}

function saveUploadsCursor(channelId: string, uploadsPlaylistId: string, cursor: UploadsCursor): void {
  if (!uploadsPlaylistId) return;
  try {
    window.localStorage.setItem(
      getCursorStorageKey(channelId, uploadsPlaylistId),
      JSON.stringify(cursor)
    );
  } catch {
    // Ignore storage errors (private mode / quota)
  }
}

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

const ALLOWED_LINK_PLATFORMS = new Set([
  'instagram',
  'discord',
  'x',
  'facebook',
  'tiktok',
  'website',
  'email',
]);

function nonNegInt(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

export function buildChannelMetadataPatch(
  resolved: ResolvedYouTubeChannel,
  lastSyncedAt: string,
  fallbackDescription?: string,
  existingChannel?: Pick<Channel, 'name' | 'handle'>
) {
  const safeName =
    (resolved.title || '').trim() ||
    (existingChannel?.name || '').trim() ||
    (resolved.handle || '').trim() ||
    (resolved.youtubeChannelId || '').trim() ||
    'Untitled Channel';
  const safeHandle =
    (resolved.handle || '').trim() ||
    (existingChannel?.handle || '').trim() ||
    (resolved.youtubeChannelId ? `@${resolved.youtubeChannelId.trim()}` : '') ||
    '@channel';
  const subscriberCount = nonNegInt(resolved.subscriberCount);
  const viewCount = nonNegInt(resolved.viewCount);
  const videoCount = nonNegInt(resolved.videoCount);
  const safeAutoLinks = (resolved.autoLinks || [])
    .filter(
      (link) =>
        link &&
        ALLOWED_LINK_PLATFORMS.has(link.type) &&
        typeof link.url === 'string' &&
        link.url.trim().length > 0
    )
    .slice(0, 50)
    .map((link) => ({
      type: link.type,
      url: link.url.trim().slice(0, 500),
    }));

  return {
    name: safeName.slice(0, 100),
    title: safeName.slice(0, 100),
    handle: safeHandle.slice(0, 80),
    youtubeChannelId: (resolved.youtubeChannelId || '').slice(0, 80),
    url: (resolved.url || '').slice(0, 300),
    avatarUrl: (resolved.avatarUrl || '').slice(0, 500),
    bannerUrl: (resolved.bannerUrl || '').slice(0, 1000),
    description: (resolved.description || fallbackDescription || '').slice(0, 5000),
    country: (resolved.country || '').slice(0, 16),
    channelPublishedAt: (resolved.channelPublishedAt || '').slice(0, 64),
    subscriberCount,
    hiddenSubscriberCount: Boolean(resolved.hiddenSubscriberCount),
    viewCount,
    videoCount,
    keywords: (resolved.keywords || '').slice(0, 1000),
    uploadsPlaylistId: (resolved.uploadsPlaylistId || '').slice(0, 128),
    autoLinks: safeAutoLinks,
    stats: {
      subscribers: subscriberCount,
      totalViews: viewCount,
      videoCount,
    },
    lastSyncedAt: lastSyncedAt.slice(0, 64),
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
    buildChannelMetadataPatch(resolved, lastSyncedAt, channel.description, channel)
  );

  return { resolved, lastSyncedAt };
}

async function persistUploadsArray(
  uid: string,
  channelId: string,
  uploads: YouTubeVideoStat[],
  nowIso: string
): Promise<{ importedCount: number; updatedCount: number }> {
  let importedCount = 0;
  let updatedCount = 0;
  if (uploads.length === 0) return { importedCount, updatedCount };

  const existingVideos = await videoRepo.listByChannel(channelId);
  const byYouTubeId = new Map(
    existingVideos
      .filter((v) => Boolean(v.youtubeVideoId))
      .map((v) => [v.youtubeVideoId as string, v])
  );

  const batch = createTrackedWriteBatch(db);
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
      handleFirestoreError(
        error,
        OperationType.WRITE,
        'videos',
        extractPermissionFields(error),
        extractPermissionSummary(error)
      );
    }
  }

  return { importedCount, updatedCount };
}

async function persistUploadsBatch(
  uid: string,
  channelId: string,
  uploadsPlaylistId: string,
  maxUploads: number,
  nowIso: string,
  signal?: AbortSignal
): Promise<{ importedCount: number; updatedCount: number }> {
  if (maxUploads <= 50) {
    const page = await youtubeService.fetchUploadsPage(uploadsPlaylistId, {
      maxResults: maxUploads,
      signal,
    });
    saveUploadsCursor(channelId, uploadsPlaylistId, {
      nextPageToken: page.nextPageToken,
      exhausted: !page.nextPageToken,
    });
    return persistUploadsArray(uid, channelId, page.videos, nowIso);
  }
  const uploads = await youtubeService.fetchRecentUploads(uploadsPlaylistId, maxUploads, signal);
  return persistUploadsArray(uid, channelId, uploads, nowIso);
}

export interface LoadMoreUploadsResult {
  importedCount: number;
  updatedCount: number;
  hasMore: boolean;
  nextPageToken?: string;
}

/**
 * Continues loading older uploads from the channel's uploads playlist using pageToken
 * (playlistItems.list -> videos.list in batches of 50) and caches them in Firestore.
 * Never uses search.list.
 */
export async function loadMoreChannelUploads(
  channel: Channel,
  options?: { signal?: AbortSignal }
): Promise<LoadMoreUploadsResult> {
  const uid = requireUid();
  let playlistId = channel.uploadsPlaylistId?.trim() || '';
  const nowIso = new Date().toISOString();

  if (!playlistId) {
    const lookupTarget = getLookupTarget(channel);
    const resolved = await youtubeService.resolveChannelByHandleOrUrl(lookupTarget, options?.signal);
    await channelRepo.update(
      channel.id,
      buildChannelMetadataPatch(resolved, nowIso, channel.description, channel)
    );
    playlistId = resolved.uploadsPlaylistId.trim();
    if (!playlistId) {
      return { importedCount: 0, updatedCount: 0, hasMore: false };
    }
  }

  const saved = getUploadsCursorStatus({ ...channel, uploadsPlaylistId: playlistId });
  if (saved.exhausted) {
    return { importedCount: 0, updatedCount: 0, hasMore: false };
  }

  let pageToken = saved.nextPageToken;
  let totalImported = 0;
  let totalUpdated = 0;
  let pagesFetched = 0;
  const maxPagesPerClick = 5;

  while (pagesFetched < maxPagesPerClick) {
    const page = await youtubeService.fetchUploadsPage(playlistId, {
      pageToken,
      maxResults: 50,
      signal: options?.signal,
    });
    pagesFetched += 1;

    const counts = await persistUploadsArray(uid, channel.id, page.videos, nowIso);
    totalImported += counts.importedCount;
    totalUpdated += counts.updatedCount;
    pageToken = page.nextPageToken;

    saveUploadsCursor(channel.id, playlistId, {
      nextPageToken: pageToken,
      exhausted: !pageToken,
    });

    if (totalImported > 0 || !pageToken) break;
  }

  return {
    importedCount: totalImported,
    updatedCount: totalUpdated,
    hasMore: Boolean(pageToken),
    nextPageToken: pageToken,
  };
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
    buildChannelMetadataPatch(resolved, nowIso, channel.description, channel)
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
