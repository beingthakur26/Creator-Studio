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
  const lookupTarget =
    channel.youtubeChannelId?.trim().startsWith('UC')
      ? channel.youtubeChannelId.trim()
      : channel.handle?.trim() || channel.url?.trim() || '';

  if (!lookupTarget) {
    throw new Error('This channel has no YouTube handle, URL, or channel ID to sync.');
  }

  const resolved =
    options?.preResolved ??
    (await youtubeService.resolveChannelByHandleOrUrl(lookupTarget, options?.signal));

  const now = new Date();
  const nowIso = now.toISOString();
  const todayKey = getLocalDateKey(now);

  await channelRepo.update(channel.id, {
    name: resolved.title.slice(0, 100),
    handle: resolved.handle.slice(0, 80),
    youtubeChannelId: resolved.youtubeChannelId.slice(0, 80),
    url: resolved.url.slice(0, 300),
    avatarUrl: resolved.avatarUrl.slice(0, 500),
    bannerUrl: (resolved.bannerUrl || '').slice(0, 500),
    description: (resolved.description || channel.description || '').slice(0, 2000),
    stats: {
      subscribers: resolved.subscriberCount,
      totalViews: resolved.totalViews,
      videoCount: resolved.videoCount,
    },
    lastSyncedAt: nowIso,
  });

  const snapshotAction = await snapshotRepo.upsertDaily(channel.id, todayKey, {
    subscribers: resolved.subscriberCount,
    totalViews: resolved.totalViews,
    videoCount: resolved.videoCount,
  });

  let importedCount = 0;
  let updatedCount = 0;

  if (options?.importUploads !== false && resolved.uploadsPlaylistId) {
    const uploads = await youtubeService.fetchRecentUploads(
      resolved.uploadsPlaylistId,
      options?.maxUploads ?? 50,
      options?.signal
    );

    if (uploads.length > 0) {
      const existingVideos = await videoRepo.listByChannel(channel.id);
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
            channelId: channel.id,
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
    }
  }

  return {
    resolved,
    lastSyncedAt: nowIso,
    importedCount,
    updatedCount,
    snapshotAction,
  };
}
